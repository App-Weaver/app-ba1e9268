import { randomUUID } from "node:crypto";
import { neon, neonConfig } from "@neondatabase/serverless";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGameState } from "@/engine/engine";
import { generateBoard } from "@/engine/generator";
import { parseProgressMutation } from "@/lib/progress";
import { ensureProgressSchema, readProgress, saveProgress } from "@/lib/progress-store";

const databaseUrl = process.env.LETTERPRESS_TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)("progress store (Postgres)", () => {
  const owners = [`test:${randomUUID()}`, `test:${randomUUID()}`];
  if (process.env.LETTERPRESS_TEST_DATABASE_ENDPOINT) {
    neonConfig.fetchEndpoint = process.env.LETTERPRESS_TEST_DATABASE_ENDPOINT;
  }
  const sql = databaseUrl ? neon(databaseUrl) : null!;
  const state = createGameState(generateBoard("test-progress"));

  function save(owner: string, value: unknown) {
    const mutation = parseProgressMutation(value);
    if (!mutation) throw new Error("Invalid test progress mutation");
    return saveProgress(sql, owner, mutation);
  }

  function checkpoint(owner: string, baseRevision: number, snapshot = state) {
    return save(owner, { type: "checkpoint", baseRevision, snapshot });
  }

  beforeAll(async () => { await ensureProgressSchema(sql); });
  afterAll(async () => {
    await sql`DELETE FROM letterpress_progress_items WHERE owner = ANY(${owners}::text[])`;
  });

  it("preserves stale unfinished boards and makes replays idempotent", async () => {
    const [owner, otherOwner] = owners;
    const main = { ...state, slidesUsed: 1 };
    const other = { ...state, slidesUsed: 2 };
    await checkpoint(owner, 0);
    expect(await checkpoint(owner, 1, main)).toMatchObject({ outcome: "saved", item: { revision: 2 } });
    for (let i = 0; i < 2; i += 1) {
      expect(await checkpoint(owner, 1, other)).toEqual({
        outcome: "recovered", item: { value: main, revision: 2 },
      });
    }
    expect(await checkpoint(owner, 1, main)).toMatchObject({ outcome: "saved", item: { revision: 2 } });
    expect((await readProgress(sql, owner, "recoveries", "0")).items).toEqual([{ value: other, revision: 1 }]);
    expect((await readProgress(sql, otherOwner, "checkpoints", "0")).items).toEqual([]);
  });

  it("ranks finished boards by status and score and resolves ties independent of write order", async () => {
    const [owner, otherOwner] = owners;
    const playing = { ...state, seed: "test-finish" };
    const proof = { ...playing, status: "proof_sheet" as const, score: 5000 };
    const full = { ...playing, status: "full_press" as const, score: 1000 };
    const better = { ...full, score: 2000 };
    const tied = { ...better, slidesUsed: 1 };
    await checkpoint(owner, 0, playing);
    expect(await checkpoint(owner, 0, proof)).toMatchObject({ outcome: "saved", item: { value: proof, revision: 2 } });
    expect((await readProgress(sql, owner, "recoveries", "0")).items).toContainEqual({ value: playing, revision: 1 });
    expect(await checkpoint(owner, 0, full)).toMatchObject({ outcome: "saved", item: { value: full, revision: 3 } });
    expect(await checkpoint(owner, 3, proof)).toMatchObject({ outcome: "superseded", item: { value: full, revision: 3 } });
    expect(await checkpoint(owner, 0, better)).toMatchObject({ outcome: "saved", item: { value: better, revision: 4 } });
    expect(await checkpoint(owner, 4, full)).toMatchObject({ outcome: "superseded", item: { value: better, revision: 4 } });

    const forward = await checkpoint(owner, 0, tied);
    await checkpoint(otherOwner, 0, tied);
    const reverse = await checkpoint(otherOwner, 0, better);
    expect(forward.item?.value).toEqual(reverse.item?.value);
  });

  it("stores distinct completions once and edits preferences, pointers and receipts independently", async () => {
    const [owner] = owners;
    const summary = {
      seed: state.seed, mode: state.mode, variant: state.variant, status: "full_press", score: 1500,
      slidesUsed: 15, parSlides: 15, lockedTiles: 25, intersections: 3, medal: "gold",
      completedAt: "2026-12-19T00:00:00.000Z",
    };
    await save(owner, { type: "completion", summary });
    await save(owner, { type: "completion", summary: { ...summary, completedAt: "2026-12-20T00:00:00.000Z" } });
    expect((await readProgress(sql, owner, "completions", "0")).items).toEqual([{ revision: 1, value: summary }]);

    const edit = (scope: string, key: string, value: unknown, baseRevision = 0) =>
      save(owner, { type: "field", baseRevision, field: { scope, key, value } });
    await edit("preference", "muted", true);
    await edit("preference", "theme", "parchment");
    await edit("practice", "standard", "standard-practice");
    await edit("practice", "impossible", "impossible-practice");
    await edit("receipt", "daily:standard:test-progress:full_press:1500", "Gutenberg");
    expect(await edit("preference", "muted", false, 1)).toMatchObject({ outcome: "saved", item: { revision: 2 } });
    expect(await edit("preference", "muted", true, 1)).toMatchObject({ outcome: "conflict", item: { revision: 2 } });
    expect(await edit("preference", "muted", false, 1)).toMatchObject({ outcome: "saved", item: { revision: 2 } });
    expect(await edit("practice", "standard", null, 1)).toMatchObject({ outcome: "saved", item: { revision: 2 } });
    expect((await readProgress(sql, owner, "fields", "0")).items.map(({ revision }) => revision)).toEqual([2, 1, 2, 1, 1]);
  });
});
