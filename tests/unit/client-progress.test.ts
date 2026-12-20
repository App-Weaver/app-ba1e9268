import { describe, expect, it, vi } from "vitest";
import { createGameState, finishProofSheet, recordNudgeUsed } from "@/engine/engine";
import { generateBoard } from "@/engine/generator";
import { createProgressStore, guestScope, progressPrefix } from "@/lib/client-progress";
import { buildDailyReportsFromLocalMeta, buildRunProgressReport, collectHubDailyProgress, readRecoveredDailyRuns, type GameProgressReport } from "@/lib/hub-progress";
import { EMPTY_PER_MODE_STATS } from "@/lib/mastery";
import { completionSummary } from "@/lib/progress-migration";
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
  it("recovers legacy date-only solves without treating old transfer placeholders as results", () => {
    const seed = "2026-12-18";
    const updatedAt = seed + "T12:00:00.000Z";
    const [report] = buildDailyReportsFromLocalMeta({
      ...EMPTY_PER_MODE_STATS,
      standard: { ...EMPTY_PER_MODE_STATS.standard, completedDailySeeds: [seed] },
    }, { referenceDate: new Date(updatedAt) });
    expect(report).toEqual({ date: seed, puzzleId: "standard", status: "solved", updatedAt });
    expect(readRecoveredDailyRuns(collectHubDailyProgress([report])))
      .toEqual([{ seed, variant: "standard", updatedAt, completedAt: updatedAt }]);
    const legacyReport: GameProgressReport = { date: seed, status: "solved", updatedAt };
    const oldTransfer: GameProgressReport = { ...legacyReport, summaryNote: "Full Press",
      metrics: { score: 0, moves: 0, medal: "Full Press" } };
    for (const input of [legacyReport, oldTransfer]) {
      expect(readRecoveredDailyRuns(collectHubDailyProgress([input]))).toEqual([{ seed, updatedAt, completedAt: updatedAt }]);
    }
    const proofSheet: GameProgressReport = { ...oldTransfer, summaryNote: "Proof Sheet",
      metrics: { score: 0, moves: 0, medal: "Proof Sheet" } };
    expect(readRecoveredDailyRuns(collectHubDailyProgress([proofSheet])))
      .toEqual([expect.objectContaining({ status: "proof_sheet", score: 0, lockedTiles: 0 })]);
  });

  it("recovers a negative-score Proof Sheet even when the hub only preserves its score in the note", () => {
    const seed = "2026-12-18";
    const state = finishProofSheet(recordNudgeUsed(createGameState(generateBoard(seed))));
    expect(state.score).toBeLessThan(0);
    const report = buildRunProgressReport(state, 0)!;
    const expected = { seed, status: "proof_sheet", score: state.score, lockedTiles: 0 };
    expect(readRecoveredDailyRuns(collectHubDailyProgress([report]))).toEqual([expect.objectContaining(expected)]);
    expect(readRecoveredDailyRuns(collectHubDailyProgress([{ ...report, metrics: { moves: 0 } }])))
      .toEqual([expect.objectContaining(expected)]);
  });

  it("recovers solved Margin days, persists and syncs them once, and prefers detailed runs when available", async () => {
    const disk = new MemoryStorage();
    const store = createProgressStore(disk);
    const seed = "2026-12-18";
    const updatedAt = "2026-12-19T12:00:00.000Z";
    const report: GameProgressReport = { date: seed, updatedAt, status: "solved", summaryNote: "Proof Sheet · 840" };
    const [summary] = collectHubDailyProgress([
      report,
      { ...report, date: "2026-12-17", status: "in-progress" },
      { ...report, date: "2026-02-31" },
    ]);
    expect(collectHubDailyProgress([{ ...report, date: "2026-02-31" }])).toEqual([]);
    expect(store.enqueue(account, summary)).toBe(true);
    expect(store.enqueue(account, summary)).toBe(false);
    expect(store.enqueue(account, collectHubDailyProgress([{ ...report, updatedAt: "2026-12-18T12:00:00.000Z" }])[0])).toBe(false);
    const reopened = createProgressStore(disk);
    expect(readRecoveredDailyRuns(reopened.history(account))).toEqual([
      { seed, updatedAt, completedAt: updatedAt, status: "proof_sheet", score: 840 },
    ]);
    expect(readRecoveredDailyRuns(reopened.history(other))).toEqual([]);
    const saved = { scope: "hubDaily", key: seed, value: { updatedAt, status: "proof_sheet", score: 840 } };
    const request = vi.fn<typeof fetch>(async (_url, init) => init?.method === "POST"
      ? Response.json({ outcome: "saved", item: { revision: 1, value: saved } }) : blank());
    await reopened.sync(account, request);
    expect(JSON.parse(String(request.mock.calls.at(-1)?.[1]?.body))).toMatchObject({ expectedOwner: account, field: saved });
    expect(reopened.read(account).pending).toEqual({});

    const fresh = createProgressStore(new MemoryStorage());
    await fresh.sync(account, async (url) => String(url).includes("includeHubDaily=1")
      ? Response.json({ owner: account, nextCursor: null, items: [{ revision: 1, value: saved }] }) : blank());
    expect(readRecoveredDailyRuns(fresh.history(account))).toHaveLength(1);
    const detailed = completionSummary(finishProofSheet(createGameState(generateBoard(seed, { difficulty: "journeyman" }))));
    expect(fresh.enqueue(account, { type: "completion", summary: detailed })).toBe(true);
    expect(readRecoveredDailyRuns(fresh.history(account))).toEqual([]);
  });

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

  it("switches a verified Firebase link to Neon without sending old queued saves", async () => {
    const disk = new MemoryStorage();
    const scope = "firebase:margin-account";
    let store = createProgressStore(disk);
    await store.sync(scope, async () => blank(scope));
    store.enqueue(scope, field(muted));
    const oldProfile = store.read(scope);
    store = createProgressStore(disk);

    const request = vi.fn<typeof fetch>(async () => Response.json({
      owner: account, linkedFrom: "firebase:different-account", items: [], nextCursor: null,
    }));
    await store.sync(scope, request);
    expect(request).toHaveBeenCalledOnce();
    expect(store.read(scope)).toEqual(oldProfile);

    request.mockClear().mockImplementation(async (_url, init) => init?.method === "POST"
      ? Response.json({ outcome: "owner_mismatch", owner: account }, { status: 409 })
      : Response.json({ owner: account, linkedFrom: scope, items: [], nextCursor: null }));
    await store.sync(scope, request, undefined, false);
    const writes = () => request.mock.calls.filter(([, init]) => init?.method === "POST");
    expect(writes()).toHaveLength(1);
    expect(JSON.parse(String(writes()[0]?.[1]?.body)).expectedOwner).toBe(scope);
    expect(store.read(scope).owner).toBe(account);
    expect(store.values(scope)).toEqual([]);
    expect(JSON.parse(disk.getItem("letterpress_progress_unlinked_v1:" + scope)!)).toEqual(oldProfile);

    store = createProgressStore(disk);
    store.enqueue(scope, field({ ...muted, value: false }));
    request.mockImplementation(async (_url, init) => init?.method === "POST"
      ? Response.json({ outcome: "saved", item: { revision: 1, value: { ...muted, value: false } } })
      : blank(account));
    await store.sync(scope, request);
    expect(JSON.parse(String(writes()[1]?.[1]?.body)).expectedOwner).toBe(account);
    expect(store.read(scope).pending).toEqual({});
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

  it("keeps later edits to a recovery stale against the newer unfinished canonical board", async () => {
    const store = createProgressStore(new MemoryStorage());
    const snapshot = createGameState(generateBoard("2026-12-21"));
    const canonical = { ...snapshot, slidesUsed: 2 };
    const edits = [3, 4].map((slidesUsed) => ({ ...snapshot, slidesUsed }));
    const request = vi.fn<typeof fetch>(async (input, init) => {
      const item = { value: canonical, revision: 2 };
      if (init?.method === "POST") {
        const body = JSON.parse(String(init.body));
        return Response.json(body.baseRevision === item.revision
          ? { outcome: "saved", item: { value: body.snapshot, revision: 3 } }
          : { outcome: "recovered", item });
      }
      if (String(input).includes("checkpoints")) return Response.json({ owner: account, items: [item], nextCursor: null });
      return blank();
    });
    await store.sync(account, request);
    for (const edit of edits) {
      expect(store.enqueue(account, { type: "checkpoint", baseRevision: 0, snapshot: edit }, true)).toBe(true);
      await store.sync(account, request, undefined, false);
      expect(store.values(account)[0]).toMatchObject({ snapshot: canonical });
    }
    expect(Object.values(store.read(account).recoveries)).toMatchObject(edits.map((edit) => ({ snapshot: edit })));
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

  it("reads unmigrated guest boards and the active practice pointer when storage is full", async () => {
    const disk = new MemoryStorage();
    const daily = createGameState(generateBoard("2026-12-21"));
    const practice = createGameState(generateBoard("practice-save", { variant: "impossible" }), "practice");
    const dailyKey = `letterpress_lock_run_v1:daily:${daily.seed}`;
    disk.setItem(dailyKey, JSON.stringify({ ...daily, variant: undefined }));
    disk.setItem(`letterpress_lock_run_v1:practice:impossible:${practice.seed}`, JSON.stringify(practice));
    disk.setItem("letterpress_lock_active_practice_v1:impossible", practice.seed);
    const setItem = disk.setItem.bind(disk);
    const quota = vi.spyOn(disk, "setItem").mockImplementation((key, value) => {
      if (key.startsWith(progressPrefix)) throw new DOMException("Storage full", "QuotaExceededError");
      setItem(key, value);
    });
    const store = createProgressStore(disk);
    const { source, mutations } = collectLegacyProgress(disk, "source");
    store.importLegacy(source, mutations);
    expect(store.read(guestScope).pending).toEqual({});
    expect(store.getCheckpoint(guestScope, daily.seed, "daily", "standard")?.snapshot).toMatchObject({ seed: daily.seed });
    expect(store.getCheckpoint(guestScope, daily.seed, "daily", "impossible")).toBeUndefined();
    expect(store.getCheckpoint(guestScope, practice.seed, "practice", "impossible")?.snapshot).toMatchObject({ seed: practice.seed });
    expect(store.getPracticeSeed(guestScope, "impossible")).toBe(practice.seed);
    expect(store.getCheckpoint(account, daily.seed, "daily", "standard")).toBeUndefined();
    expect(store.getPracticeSeed(account, "impossible")).toBeNull();
    expect(disk.getItem(dailyKey)).not.toBeNull();

    quota.mockRestore();
    store.importLegacy(source, mutations);
    await store.sync(account, async () => blank());
    expect(store.claim(account, account)).toBe(true);
    expect(store.getCheckpoint(guestScope, daily.seed, "daily", "standard")).toBeUndefined();
    expect(store.getPracticeSeed(guestScope, "impossible")).toBeNull();
  });

  it("displays legacy history when the guest profile cannot be written and transfers it only on explicit claim", async () => {
    const disk = new MemoryStorage();
    const seed = "2026-12-21";
    const raw = JSON.stringify({
      totalRuns: 2,
      completedDailySeeds: ["2026-12-20", seed],
      dailyMedals: { [seed]: "gold" },
      recentRuns: [{
        seed, mode: "daily", status: "full_press", score: 400, slidesUsed: 5,
        parSlides: 10, lockedTiles: 25, intersections: 1, medal: "gold",
        completedAt: `${seed}T12:00:00.000Z`,
      }],
    });
    const key = "letterpress_lock_meta_v1";
    disk.setItem(key, raw);
    const { source, mutations } = collectLegacyProgress(disk, "source");
    const store = createProgressStore(disk);
    const completion = mutations.find((mutation) => mutation.type === "completion")!;
    expect(completion).toBeDefined();
    expect(store.enqueue(guestScope, completion)).toBe(true);
    const quota = vi.spyOn(disk, "setItem").mockImplementation(() => {
      throw new DOMException("Storage full", "QuotaExceededError");
    });
    store.importLegacy(source, mutations);
    const history = store.history(guestScope);
    expect(history.filter((mutation) => mutation.type === "completion")).toEqual([completion]);
    expect(history).toContainEqual(expect.objectContaining({
      field: expect.objectContaining({
        scope: "legacyBaseline", value: expect.objectContaining({ completedDailySeeds: ["2026-12-20"] }),
      }),
    }));
    expect(store.history(account)).toEqual([]);
    expect(store.values(guestScope)).toEqual([completion]);
    expect(disk.getItem(key)).toBe(raw);

    quota.mockRestore();
    await store.sync(account, async () => blank());
    expect(store.history(account)).toEqual([]);
    const setItem = disk.setItem.bind(disk);
    const accountQuota = vi.spyOn(disk, "setItem").mockImplementation((key, value) => {
      if (key === progressPrefix + account) throw new DOMException("Storage full", "QuotaExceededError");
      setItem(key, value);
    });
    expect(store.claim(account, account)).toBe(false);
    expect(store.isClaimPending(account)).toBe(true);
    accountQuota.mockRestore();

    const reloaded = createProgressStore(disk);
    reloaded.importLegacy(source, mutations);
    expect(reloaded.history(account)).toEqual([]);
    expect(reloaded.history(guestScope)).toEqual([completion]);
    expect(reloaded.claim(account, account)).toBe(true);
    expect(reloaded.history(guestScope)).toEqual([]);
    expect(createProgressStore(disk).history(account)).toEqual(expect.arrayContaining(mutations));
    expect(disk.getItem(key)).toBe(raw);
  });
});
