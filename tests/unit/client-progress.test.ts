import { describe, expect, it, vi } from "vitest";
import { createGameState, finishProofSheet } from "@/engine/engine";
import { generateBoard } from "@/engine/generator";
import { createProgressStore, guestScope } from "@/lib/client-progress";
import { collectLegacyProgress } from "@/lib/progress-migration";
import { deriveStats } from "@/lib/progress-stats";

class MemoryStorage implements Storage {
  readonly data = new Map<string, string>();
  get length() { return this.data.size; }
  clear() { this.data.clear(); }
  getItem(key: string) { return this.data.get(key) ?? null; }
  key(index: number) { return [...this.data.keys()][index] ?? null; }
  removeItem(key: string) { this.data.delete(key); }
  setItem(key: string, value: string) { this.data.set(key, value); }
}

const account = "neon:account";
const other = "neon:other";
const muted = { scope: "preference", key: "muted", value: true };
const field = (value: unknown) => ({ type: "field", baseRevision: 0, field: value });
const blank = (owner = account) => Response.json({ owner, items: [], nextCursor: null });

describe("offline progress client", () => {
  it("persists pending changes across reload and retains them on owner mismatch", async () => {
    const disk = new MemoryStorage();
    createProgressStore(disk).enqueue(account, field(muted));
    const store = createProgressStore(disk);
    const request = vi.fn<typeof fetch>(async (_url, init) => init?.method === "POST"
      ? Response.json({ outcome: "owner_mismatch", owner: other }, { status: 409 }) : blank());
    await store.sync(account, request);
    expect(JSON.parse(String(request.mock.calls.at(-1)?.[1]?.body))).toMatchObject({
      expectedOwner: account, field: muted,
    });
    expect(store.values(account)).toHaveLength(1);
    expect(store.values(other)).toEqual([]);
    expect(Object.keys(store.read(account).pending)).toHaveLength(1);
    request.mockImplementation(async (_url, init) => init?.method === "POST"
      ? Response.json({ outcome: "saved", item: { revision: 1, value: muted } }) : blank());
    await store.sync(account, request);
    expect(store.read(account).pending).toEqual({});
    expect(store.values(account)).toHaveLength(1);
  });

  it("does not merge a page for a different account, or send any writes", async () => {
    const store = createProgressStore(new MemoryStorage());
    store.enqueue(account, field(muted));
    const request = vi.fn<typeof fetch>(async () => Response.json({
      owner: other, nextCursor: null, items: [{ revision: 1, value: muted }],
    }));
    await store.sync(account, request);
    expect(request).toHaveBeenCalledOnce();
    expect(store.read(account).items).toEqual({});
    expect(store.values(other)).toEqual([]);
  });

  it("retains an oversized practice checkpoint and its pointer without blocking unrelated edits", async () => {
    const store = createProgressStore(new MemoryStorage());
    const board = createGameState(generateBoard("2026-12-21"), "practice");
    const undo = {
      grid: board.grid, status: board.status, score: board.score, slidesUsed: board.slidesUsed,
      slidesRemaining: board.slidesRemaining, stampedWords: board.stampedWords,
      totalIntersections: board.totalIntersections, stampCombo: board.stampCombo,
      baseScoreTotal: board.baseScoreTotal, crossBonusTotal: board.crossBonusTotal,
      comboBonusTotal: board.comboBonusTotal,
    };
    const snapshot = { ...board, history: Array(600).fill(undo) };
    const pointer = { scope: "practice", key: board.variant, value: board.seed };
    expect(store.enqueue(account, field(pointer))).toBe(true);
    expect(store.enqueue(account, { type: "checkpoint", baseRevision: 0, snapshot })).toBe(true);
    expect(store.enqueue(account, field(muted))).toBe(true);
    const request = vi.fn<typeof fetch>(async (_url, init) => {
      if (init?.method !== "POST") return blank();
      const body = JSON.parse(String(init.body));
      if (new TextEncoder().encode(String(init.body)).byteLength > 1024 * 1024) {
        return Response.json({ error: "Progress payload exceeds 1 MiB." }, { status: 413 });
      }
      return Response.json({ outcome: "saved", item: { revision: 1, value: body.field ?? body.snapshot } });
    });
    await store.sync(account, request);
    expect(Object.values(store.read(account).pending).map(({ mutation }) => mutation.type)).toEqual(["field", "checkpoint"]);
    expect(request.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(2);

    expect(store.enqueue(account, { type: "checkpoint", baseRevision: 0, snapshot: board })).toBe(true);
    request.mockClear();
    await store.sync(account, request);
    expect(request.mock.calls.flatMap(([, init]) => init?.method === "POST" ? [JSON.parse(String(init.body)).type] : []))
      .toEqual(["checkpoint", "field"]);
    expect(store.read(account).pending).toEqual({});
  });

  it("retains the original checkpoint revision through a pull and sends the exact conflict for recovery", async () => {
    const store = createProgressStore(new MemoryStorage());
    const snapshot = createGameState(generateBoard("2026-12-21"));
    const remote = { ...snapshot, slidesUsed: 1 };
    const local = { ...snapshot, slidesUsed: 2 };
    let revision = 1;
    const request = vi.fn<typeof fetch>(async (input, init) => {
      if (init?.method === "POST") {
        expect(JSON.parse(String(init.body))).toMatchObject({ snapshot: local, baseRevision: 1, expectedOwner: account });
        return Response.json({ outcome: "recovered", item: { revision: 2, value: remote } });
      }
      return String(input).includes("checkpoints")
        ? Response.json({ owner: account, items: [{ revision, value: revision === 1 ? snapshot : remote }], nextCursor: null })
        : blank();
    });
    await store.sync(account, request);
    store.enqueue(account, { type: "checkpoint", baseRevision: 0, snapshot: local });
    revision = 2;
    await store.sync(account, request);
    expect(store.values(account)[0]).toMatchObject({ snapshot: remote });
    expect(Object.values(store.read(account).recoveries)[0]).toMatchObject({ snapshot: local });
    expect(store.read(account).pending).toEqual({});
  });

  it("claims guest data only once, never sends it to a different owner, and retires legacy keys only after acknowledgement", async () => {
    const disk = new MemoryStorage();
    const key = "letterpress_lock_muted_v1";
    disk.setItem(key, "1");
    const store = createProgressStore(disk);
    const imported = collectLegacyProgress(disk, "source");
    store.importLegacy(imported.source, imported.mutations);
    await store.sync(account, async () => blank());
    expect(store.values(account)).toEqual([]);
    expect(store.claim(account, other)).toBe(false);
    expect(store.claim(account, account)).toBe(true);
    await store.sync(other, async () => blank(other));
    expect(store.claim(other, other)).toBe(false);
    expect(store.values(guestScope)).toEqual([]);
    await store.sync(account, async (_input, init) => init?.method === "POST"
      ? Response.json({ outcome: "owner_mismatch", owner: other }, { status: 409 }) : blank());
    expect(disk.getItem(key)).toBe("1");
    await store.sync(account, async (_input, init) => init?.method === "POST"
      ? Response.json({ outcome: "saved", item: { value: muted, revision: 1 } }) : blank());
    expect(disk.getItem(key)).toBeNull();
    expect(store.claim(other, other)).toBe(false);
  });

  it("migrates legacy Standard runs and keeps only unmatched lifetime counts", () => {
    const disk = new MemoryStorage();
    const state = finishProofSheet(createGameState(generateBoard("2026-12-21")));
    const legacyKey = "letterpress_lock_run_v1:daily:2026-12-21";
    disk.setItem(legacyKey, JSON.stringify({ ...state, variant: undefined }));
    disk.setItem("letterpress_lock_meta_v1", JSON.stringify({
      totalRuns: 6, completedDailySeeds: ["2026-12-20", state.seed], bestScore: 400,
    }));
    const { source, mutations } = collectLegacyProgress(disk, "source");
    expect(source).toHaveProperty(legacyKey);
    const runs = mutations.flatMap((mutation) => mutation.type === "completion" ? [mutation.summary] : []);
    const baselines = mutations.flatMap((mutation) => mutation.type === "field" &&
      mutation.field.scope === "legacyBaseline" ? [mutation.field.value] : []);
    expect(runs).toHaveLength(1);
    expect(baselines).toMatchObject([{ totalRuns: 5, variant: "standard", completedDailySeeds: ["2026-12-20"] }]);
    expect(deriveStats(runs, baselines)).toMatchObject({
      totalRuns: 6, bestScore: 400, completedDailySeeds: ["2026-12-20", "2026-12-21"],
    });
  });
});
