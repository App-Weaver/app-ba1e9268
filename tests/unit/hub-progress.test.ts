import { describe, expect, it } from "vitest";
import { createGameState, finishProofSheet } from "@/engine/engine";
import { generateBoard } from "@/engine/generator";
import {
  buildDailyReportsFromLocalMeta, buildDailyReportsFromRuns, buildRunProgressReport,
  collectHubDailyProgress, readRecoveredDailyRuns, type GameProgressReport, type PressRunSummaryInput,
} from "@/lib/hub-progress";
import { EMPTY_PER_MODE_STATS, type CompletedRunSummary } from "@/lib/mastery";
import { parseProgressMutation } from "@/lib/progress";

const seed = "2026-12-18";
const olderSeed = "2026-12-17";
const updatedAt = `${seed}T12:00:00.000Z`;
const options = { referenceDate: new Date(updatedAt) };
const completion = {
  seed, variant: "standard", mode: "daily", status: "proof_sheet", score: 800, slidesUsed: 5,
  parSlides: 10, lockedTiles: 12, intersections: 2, medal: "silver", completedAt: updatedAt,
} satisfies CompletedRunSummary;

describe("Letterpress hub daily reports", () => {
  it("keeps each variant's best run and sorts by date and puzzle ID", () => {
    const standard: PressRunSummaryInput = { seed, mode: "daily", status: "full_press", score: 800, lockedTiles: 25, updatedAt };
    const impossible = { ...standard, variant: "impossible", status: "proof_sheet", score: 900, lockedTiles: 12 } as const;
    const later = `${seed}T13:00:00.000Z`;
    expect(buildDailyReportsFromRuns([
      { ...impossible, seed: olderSeed }, standard, impossible,
      { ...standard, variant: "standard", status: "proof_sheet", score: 1000, updatedAt: later },
      { ...impossible, score: 600 }, { ...standard, mode: "practice" }, { ...standard, seed: "2026-11-01" },
    ], options)).toEqual([
      { date: seed, puzzleId: "impossible", status: "solved", summaryNote: "Proof Sheet · 900",
        metrics: { score: 900, moves: 12, medal: "Proof Sheet" }, updatedAt },
      { date: seed, puzzleId: "standard", status: "solved", summaryNote: "Full Press · 800",
        metrics: { score: 800, moves: 25, medal: "Full Press" }, updatedAt: later },
      expect.objectContaining({ date: olderSeed, puzzleId: "impossible" }),
    ]);
    expect(buildDailyReportsFromRuns([{ ...standard, seed: "invalid" }], options)).toEqual([]);
  });

  it("uses local details and completed-seed fallbacks independently per variant", () => {
    const reports = buildDailyReportsFromLocalMeta({
      standard: { ...EMPTY_PER_MODE_STATS.standard, recentRuns: [completion],
        completedDailySeeds: [seed, olderSeed] },
      impossible: { ...EMPTY_PER_MODE_STATS.impossible, recentRuns: [{ ...completion, seed: olderSeed, score: 950 }],
        completedDailySeeds: [seed, olderSeed, seed, "not-a-date"] },
    }, options);
    expect(reports).toEqual([
      { date: seed, puzzleId: "impossible", status: "solved", updatedAt },
      expect.objectContaining({ date: seed, puzzleId: "standard", metrics: expect.objectContaining({ score: 800 }) }),
      expect.objectContaining({ date: olderSeed, puzzleId: "impossible", metrics: expect.objectContaining({ score: 950 }) }),
      { date: olderSeed, puzzleId: "standard", status: "solved", updatedAt: `${olderSeed}T12:00:00.000Z` },
    ]);
    expect(buildDailyReportsFromLocalMeta(EMPTY_PER_MODE_STATS, options)).toEqual([]);
  });

  it.each(["standard", "impossible"] as const)("reports a finished %s puzzle only when daily", (variant) => {
    const state = createGameState(generateBoard(seed, { variant }));
    const finished = finishProofSheet(state);
    expect(buildRunProgressReport(finished, 12)).toMatchObject({
      date: seed, puzzleId: variant, status: "solved", metrics: { moves: 12 },
    });
    expect(buildRunProgressReport(state, 12)).toBeNull();
    expect(buildRunProgressReport({ ...finished, mode: "practice" }, 12)).toBeNull();
    expect(buildRunProgressReport({ ...finished, seed: "invalid" }, 12)).toBeNull();
  });
});

describe("hub daily progress recovery", () => {
  it("stores both variants and legacy keys, and suppresses only matching detailed dailies", () => {
    const report: GameProgressReport = { date: seed, status: "solved", updatedAt };
    const collected = collectHubDailyProgress([
      { ...report, puzzleId: "standard" }, { ...report, puzzleId: "impossible" }, report,
      { ...report, date: "2026-02-31", puzzleId: "standard" }, { ...report, status: "in-progress" },
    ]);
    expect(collected).toEqual([seed + ":standard", seed + ":impossible", seed].map((key) => ({
      type: "field", baseRevision: 0, field: { scope: "hubDaily", key, value: { updatedAt } },
    })));

    const detailed = parseProgressMutation({ type: "completion", summary: completion })!;
    const practice = parseProgressMutation({ type: "completion", summary: { ...completion, mode: "practice" } })!;
    const impossible = parseProgressMutation({ type: "completion", summary: { ...completion, variant: "impossible" } })!;
    const recovered = { seed, updatedAt, completedAt: updatedAt };
    expect(readRecoveredDailyRuns(collected)).toEqual([
      { ...recovered, variant: "standard" }, { ...recovered, variant: "impossible" }, recovered,
    ]);
    expect(readRecoveredDailyRuns([...collected, practice])).toHaveLength(3);
    expect(readRecoveredDailyRuns([...collected, detailed])).toEqual([{ ...recovered, variant: "impossible" }]);
    expect(readRecoveredDailyRuns([...collected, impossible])).toEqual([{ ...recovered, variant: "standard" }]);
    expect(readRecoveredDailyRuns([...collected, detailed, impossible])).toEqual([]);
  });

  it.each(["2026-02-31:standard", "2026-02-31", seed + ":expert", seed + ":standard:impossible"])(
    "rejects an invalid recovery key %s", (key) => {
      expect(parseProgressMutation({
        type: "field", baseRevision: 0, field: { scope: "hubDaily", key, value: { updatedAt } },
      })).toBeNull();
    },
  );
});
