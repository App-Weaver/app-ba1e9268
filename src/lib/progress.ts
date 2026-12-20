import { BOARD_SIZE, type GameState, type GameVariant } from "@/engine/types";
import type { CompletedRunSummary, PressMetaStats } from "@/lib/mastery";
import { isValidThemeId, type ThemeId } from "@/lib/theme";

export type ProgressCollection = "checkpoints" | "recoveries" | "completions" | "fields";

type BoardKey = [GameState["mode"], GameVariant, string];
type Completion = CompletedRunSummary & { variant: GameVariant };
export const baselineCounters = [
  "totalRuns", "totalFullPresses", "totalTilesLocked", "totalIntersections",
  "goldMedals", "silverMedals", "bronzeMedals", "totalSlidesUsed", "totalParSlides",
] as const satisfies readonly (keyof PressMetaStats)[];

export type LegacyBaseline = Pick<PressMetaStats,
  typeof baselineCounters[number] | "bestScore" | "completedDailySeeds" | "dailyMedals"
> & { variant: GameVariant };

export type HubDailySummary = {
  updatedAt: string;
  status?: "full_press" | "proof_sheet";
  score?: number;
  lockedTiles?: number;
};

export type ProgressField =
  | { scope: "practice"; key: GameVariant; value: string | null }
  | { scope: "receipt"; key: string; value: string }
  | { scope: "preference"; key: "muted" | "tutorialSeen"; value: boolean }
  | { scope: "preference"; key: "theme"; value: ThemeId }
  | { scope: "preference"; key: "playerName"; value: string }
  | { scope: "legacyBaseline"; key: string; value: LegacyBaseline }
  | { scope: "hubDaily"; key: string; value: HubDailySummary };

export type ProgressMutation =
  | { type: "checkpoint"; key: BoardKey; baseRevision: number; snapshot: Record<string, unknown>; rank: number; score: number }
  | { type: "completion"; key: [...BoardKey, Completion["status"], number]; summary: Completion }
  | { type: "field"; baseRevision: number; field: ProgressField };

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function integer(value: unknown, min = 0, max = 2_147_483_647): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

function seed(value: unknown): value is string {
  return typeof value === "string" && value.length >= 1 && value.length <= 64 && !value.includes("\0");
}

function variant(value: unknown): value is GameVariant {
  return value === "standard" || value === "impossible";
}

function boardKey(value: Record<string, unknown>): BoardKey | null {
  const { mode, variant: gameVariant, seed: gameSeed } = value;
  return (mode === "daily" || mode === "practice") && variant(gameVariant) && seed(gameSeed)
    ? [mode, gameVariant, gameSeed] : null;
}

function grid(value: unknown, cell: (item: unknown) => boolean): boolean {
  return Array.isArray(value) && value.length === BOARD_SIZE &&
    value.every((row) => Array.isArray(row) && row.length === BOARD_SIZE && row.every(cell));
}

function tile(value: unknown): boolean {
  return record(value) && typeof value.id === "string" && typeof value.letter === "string" &&
    typeof value.locked === "boolean" && integer(value.intersections) &&
    Array.isArray(value.lockedAxes) && value.lockedAxes.every((axis) => axis === "row" || axis === "col");
}

function gameStatus(value: unknown): value is GameState["status"] {
  return value === "playing" || value === "final_stamp" || value === "full_press" || value === "proof_sheet";
}

function slideCounts(value: Record<string, unknown>): boolean {
  return integer(value.slidesUsed) && integer(value.slidesRemaining);
}

function historySnapshot(value: unknown): boolean {
  return record(value) && grid(value.grid, tile) && gameStatus(value.status) &&
    integer(value.score, -2_147_483_648) && slideCounts(value) &&
    Array.isArray(value.stampedWords) && integer(value.totalIntersections) &&
    integer(value.stampCombo) && integer(value.baseScoreTotal) &&
    integer(value.crossBonusTotal) && integer(value.comboBonusTotal) &&
    (value.nudgesUsed === undefined || integer(value.nudgesUsed));
}

function parseBaseline(value: unknown): value is LegacyBaseline {
  return record(value) && variant(value.variant) &&
    baselineCounters.every((key) => integer(value[key])) && integer(value.bestScore) &&
    Array.isArray(value.completedDailySeeds) && value.completedDailySeeds.every(seed) &&
    record(value.dailyMedals) && Object.entries(value.dailyMedals).every(([key, medal]) =>
      seed(key) && (medal === "gold" || medal === "silver" || medal === "bronze"));
}

function parseField(value: unknown): ProgressField | null {
  if (!record(value)) return null;
  const { scope, key } = value;
  const field = value.value;
  if (scope === "hubDaily" && typeof key === "string" && /^\d{4}-\d{2}-\d{2}(?::(?:standard|impossible))?$/.test(key)) {
    const [dateKey] = key.split(":");
    const date = new Date(dateKey);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== dateKey || !record(field)) return null;
    const { updatedAt, status, score, lockedTiles } = field;
    if (typeof updatedAt !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(updatedAt) ||
        !Number.isFinite(Date.parse(updatedAt)) ||
        (status !== undefined && status !== "full_press" && status !== "proof_sheet") ||
        (score !== undefined && !integer(score, -2_147_483_648)) ||
        (lockedTiles !== undefined && !integer(lockedTiles, 0, BOARD_SIZE ** 2))) return null;
    return { scope, key, value: { updatedAt, ...(status !== undefined && { status }),
      ...(score !== undefined && { score }), ...(lockedTiles !== undefined && { lockedTiles }) } };
  }
  if (scope === "legacyBaseline" && seed(key) && parseBaseline(field)) {
    const { variant, bestScore, completedDailySeeds, dailyMedals } = field;
    const counters = Object.fromEntries(baselineCounters.map((counter) => [counter, field[counter]]));
    return { scope, key, value: { ...counters, variant, bestScore, completedDailySeeds, dailyMedals } as LegacyBaseline };
  }
  if (scope === "practice" && variant(key) && (field === null || seed(field))) {
    return { scope, key, value: field };
  }
  if (scope === "receipt" && typeof key === "string" && key.length > 0 && key.length <= 160 &&
      !key.includes("\0") && typeof field === "string" && field.length > 0 && field.length <= 24 && !field.includes("\0")) {
    return { scope, key, value: field };
  }
  if (scope === "preference") {
    if ((key === "muted" || key === "tutorialSeen") && typeof field === "boolean") {
      return { scope, key, value: field };
    }
    if (key === "theme" && typeof field === "string" && isValidThemeId(field)) {
      return { scope, key, value: field };
    }
    if (key === "playerName" && typeof field === "string" && field.length <= 24 && !field.includes("\0")) {
      return { scope, key, value: field };
    }
  }
  return null;
}

export function parseProgressMutation(value: unknown): ProgressMutation | null {
  if (!record(value)) return null;

  if (value.type === "checkpoint" && integer(value.baseRevision) && record(value.snapshot)) {
    const snapshot = value.snapshot;
    const key = boardKey(snapshot);
    const { status, score } = snapshot;
    if (!key || !gameStatus(status) || !integer(score, -2_147_483_648) ||
        !integer(snapshot.parSlides, 1) || !slideCounts(snapshot) ||
        !grid(snapshot.grid, tile) || !grid(snapshot.initialGrid, tile) ||
        !grid(snapshot.solutionGrid, (letter) => typeof letter === "string") ||
        !Array.isArray(snapshot.inverseMoves) || !Array.isArray(snapshot.validWords) ||
        !Array.isArray(snapshot.stampedWords) || !Array.isArray(snapshot.history) ||
        !snapshot.history.every(historySnapshot)) return null;
    const rank = status === "full_press" ? 2 : status === "proof_sheet" ? 1 : 0;
    return { type: value.type, key, baseRevision: value.baseRevision, snapshot, rank, score };
  }

  if (value.type === "completion" && record(value.summary)) {
    const key = boardKey(value.summary);
    const { status, score, slidesUsed, parSlides, lockedTiles, intersections, medal, completedAt } = value.summary;
    if (!key || (status !== "full_press" && status !== "proof_sheet") ||
        !integer(score, -2_147_483_648) || !integer(slidesUsed) || !integer(parSlides, 1) ||
        !integer(lockedTiles, 0, BOARD_SIZE ** 2) || !integer(intersections) ||
        (medal !== "gold" && medal !== "silver" && medal !== "bronze") ||
        typeof completedAt !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(completedAt) ||
        !Number.isFinite(Date.parse(completedAt))) return null;
    const [mode, gameVariant, gameSeed] = key;
    const summary: Completion = { mode, variant: gameVariant, seed: gameSeed, status, score, slidesUsed, parSlides, lockedTiles, intersections, medal, completedAt };
    return { type: value.type, key: [...key, status, score], summary };
  }

  if (value.type === "field" && integer(value.baseRevision)) {
    const field = parseField(value.field);
    if (field) return { type: value.type, baseRevision: value.baseRevision, field };
  }
  return null;
}
