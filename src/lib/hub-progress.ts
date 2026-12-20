import type { GameState, GameVariant } from "@/engine/types";
import type { PerModeMetaStats } from "@/lib/mastery";
import { parseProgressMutation, type HubDailySummary, type ProgressMutation } from "@/lib/progress";

export type GameProgressStatus = "unplayed" | "in-progress" | "solved";

export interface GameProgressMetrics {
  solveSeconds?: number;
  score?: number;
  hintsUsed?: number;
  moves?: number;
  medal?: string;
}

export interface GameProgressReport {
  date: string;
  puzzleId?: string;
  status: GameProgressStatus;
  summaryNote?: string;
  metrics?: GameProgressMetrics;
  updatedAt: string;
}

export interface PressRunSummaryInput {
  seed: string;
  variant?: GameVariant;
  mode: string;
  status: string;
  score: number;
  lockedTiles: number;
  updatedAt: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const variants = ["standard", "impossible"] as const;

export function collectHubDailyProgress(reports: GameProgressReport[]): ProgressMutation[] {
  return reports.flatMap((report) => {
    if (report?.status !== "solved" || typeof report.date !== "string" || !DATE_RE.test(report.date)) return [];
    const [label, scoreText] = typeof report.summaryNote === "string" ? report.summaryNote.split(" · ", 2) : [];
    const medal = report.metrics?.medal ?? label;
    const status = medal === "Full Press" ? "full_press" : medal === "Proof Sheet" ? "proof_sheet" : undefined;
    const legacyPlaceholder = status === "full_press" && report.metrics?.score === 0 && report.metrics?.moves === 0;
    const key = report.puzzleId === "standard" || report.puzzleId === "impossible"
      ? `${report.date}:${report.puzzleId}` : report.date;
    const parsed = parseProgressMutation({
      type: "field", baseRevision: 0,
      field: { scope: "hubDaily", key, value: {
        updatedAt: report.updatedAt,
        ...(legacyPlaceholder ? {} : {
          status,
          score: report.metrics?.score ?? (status && scoreText && /^-?\d+$/.test(scoreText) ? Number(scoreText) : undefined),
          lockedTiles: report.metrics?.moves,
        }),
      } },
    });
    return parsed ? [parsed] : [];
  });
}

export type RecoveredDailyRun = HubDailySummary & { seed: string; variant?: GameVariant; completedAt: string };

export function readRecoveredDailyRuns(mutations: ProgressMutation[]): RecoveredDailyRun[] {
  const detailedDates = new Set<string>();
  const detailedVariantKeys = new Set<string>();
  for (const mutation of mutations) {
    if (mutation.type !== "completion" || mutation.summary.mode !== "daily") continue;
    const { seed, variant } = mutation.summary;
    detailedDates.add(seed);
    detailedVariantKeys.add(`${seed}:${variant}`);
  }
  return mutations.flatMap((mutation) => {
    if (mutation.type !== "field" || mutation.field.scope !== "hubDaily") return [];
    const { key, value } = mutation.field;
    const [seed, variant] = key.split(":");
    const run = { ...value, seed, completedAt: value.updatedAt };
    if (variant === "standard" || variant === "impossible") {
      return detailedVariantKeys.has(key) ? [] : [{ ...run, variant }];
    }
    return detailedDates.has(seed) ? [] : [run];
  });
}

function getCutoffDateStr(days: number, referenceDate: Date): string {
  const clamped = Math.max(1, Math.min(60, Math.floor(days)));
  const cutoff = new Date(
    Date.UTC(
      referenceDate.getUTCFullYear(),
      referenceDate.getUTCMonth(),
      referenceDate.getUTCDate() - (clamped - 1),
    ),
  );
  const y = cutoff.getUTCFullYear();
  const m = String(cutoff.getUTCMonth() + 1).padStart(2, "0");
  const d = String(cutoff.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatRunSummaryNote(status: string, score: number): string {
  const label = status === "full_press" ? "Full Press" : "Proof Sheet";
  return score !== 0 ? `${label} · ${score}` : label;
}

export function buildDailyReportsFromRuns(
  runs: PressRunSummaryInput[],
  options?: { days?: number; referenceDate?: Date },
): GameProgressReport[] {
  const days = options?.days ?? 14;
  const referenceDate = options?.referenceDate ?? new Date();
  const cutoff = getCutoffDateStr(days + 1, referenceDate);

  const bestByPuzzle = new Map<string, PressRunSummaryInput & { variant: GameVariant }>();

  for (const run of runs) {
    if (run.mode !== "daily" || !DATE_RE.test(run.seed) || run.seed < cutoff) {
      continue;
    }
    const variant = run.variant ?? "standard";
    const key = `${run.seed}:${variant}`;
    const existing = bestByPuzzle.get(key);
    if (!existing) {
      bestByPuzzle.set(key, { ...run, variant });
      continue;
    }
    const runFull = run.status === "full_press";
    const existingFull = existing.status === "full_press";
    const better =
      (runFull && !existingFull) ||
      (runFull === existingFull && run.score > existing.score) ||
      (runFull === existingFull && run.score === existing.score && run.updatedAt > existing.updatedAt);

    if (better) {
      bestByPuzzle.set(key, {
        ...run,
        variant,
        updatedAt: run.updatedAt > existing.updatedAt ? run.updatedAt : existing.updatedAt,
      });
    } else if (run.updatedAt > existing.updatedAt) {
      bestByPuzzle.set(key, { ...existing, updatedAt: run.updatedAt });
    }
  }

  return Array.from(bestByPuzzle.values())
    .sort((a, b) => b.seed.localeCompare(a.seed) || a.variant.localeCompare(b.variant))
    .map((run) => ({
      date: run.seed,
      puzzleId: run.variant,
      status: "solved" as const,
      summaryNote: formatRunSummaryNote(run.status, run.score),
      metrics: {
        score: run.score,
        moves: run.lockedTiles,
        medal: run.status === "full_press" ? "Full Press" : "Proof Sheet",
      },
      updatedAt: run.updatedAt,
    }));
}

export function buildDailyReportsFromLocalMeta(
  modeStats: PerModeMetaStats,
  options?: { days?: number; referenceDate?: Date },
): GameProgressReport[] {
  const days = options?.days ?? 14;
  const referenceDate = options?.referenceDate ?? new Date();
  const cutoff = getCutoffDateStr(days + 1, referenceDate);

  const runs: PressRunSummaryInput[] = [];
  const seenRecentKeys = new Set<string>();

  for (const variant of variants) {
    for (const r of modeStats[variant].recentRuns) {
      if (r.mode !== "daily" || !DATE_RE.test(r.seed)) continue;
      seenRecentKeys.add(`${variant}:${r.seed}`);
      runs.push({
        seed: r.seed,
        variant,
        mode: r.mode,
        status: r.status,
        score: r.score,
        lockedTiles: r.lockedTiles,
        updatedAt: r.completedAt || new Date().toISOString(),
      });
    }
  }

  const reports = buildDailyReportsFromRuns(runs, { days, referenceDate });
  for (const variant of variants) {
    for (const seed of new Set(modeStats[variant].completedDailySeeds)) {
      if (!DATE_RE.test(seed) || seed < cutoff || seenRecentKeys.has(`${variant}:${seed}`)) continue;
      reports.push({
        date: seed,
        puzzleId: variant,
        status: "solved",
        updatedAt: `${seed}T12:00:00.000Z`,
      });
    }
  }

  return reports.sort((a, b) => b.date.localeCompare(a.date) || (a.puzzleId ?? "").localeCompare(b.puzzleId ?? ""));
}

export function buildRunProgressReport(
  state: GameState,
  lockedTiles: number,
): GameProgressReport | null {
  if (state.mode !== "daily" || !DATE_RE.test(state.seed)) {
    return null;
  }
  if (state.status !== "full_press" && state.status !== "proof_sheet") {
    return null;
  }
  return {
    date: state.seed,
    puzzleId: state.variant,
    status: "solved",
    summaryNote: formatRunSummaryNote(state.status, state.score),
    metrics: {
      score: state.score,
      moves: lockedTiles,
      medal: state.status === "full_press" ? "Full Press" : "Proof Sheet",
    },
    updatedAt: new Date().toISOString(),
  };
}
