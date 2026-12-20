import type { GameState } from "@/engine/types";
import type { CompletedRunSummary, PerModeMetaStats } from "@/lib/mastery";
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
  status: GameProgressStatus;
  summaryNote?: string;
  metrics?: GameProgressMetrics;
  updatedAt: string;
}

export interface PressRunSummaryInput {
  seed: string;
  mode: string;
  status: string;
  score: number;
  lockedTiles: number;
  updatedAt: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function collectHubDailyProgress(reports: GameProgressReport[]): ProgressMutation[] {
  return reports.flatMap((report) => {
    if (report?.status !== "solved") return [];
    const [label, scoreText] = typeof report.summaryNote === "string" ? report.summaryNote.split(" · ", 2) : [];
    const medal = report.metrics?.medal ?? label;
    const status = medal === "Full Press" ? "full_press" : medal === "Proof Sheet" ? "proof_sheet" : undefined;
    const legacyPlaceholder = status === "full_press" && report.metrics?.score === 0 && report.metrics?.moves === 0;
    const parsed = parseProgressMutation({
      type: "field", baseRevision: 0,
      field: { scope: "hubDaily", key: report.date, value: {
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

export type RecoveredDailyRun = HubDailySummary & { seed: string; completedAt: string };

export function readRecoveredDailyRuns(mutations: ProgressMutation[]): RecoveredDailyRun[] {
  const detailedDates = new Set(mutations.flatMap((mutation) =>
    mutation.type === "completion" && mutation.summary.mode === "daily" ? [mutation.summary.seed] : []));
  return mutations.flatMap((mutation) => {
    if (mutation.type !== "field" || mutation.field.scope !== "hubDaily" || detailedDates.has(mutation.field.key)) return [];
    return [{ ...mutation.field.value, seed: mutation.field.key, completedAt: mutation.field.value.updatedAt }];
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

  const bestByDate = new Map<string, PressRunSummaryInput>();

  for (const run of runs) {
    if (run.mode !== "daily" || !DATE_RE.test(run.seed) || run.seed < cutoff) {
      continue;
    }
    const existing = bestByDate.get(run.seed);
    if (!existing) {
      bestByDate.set(run.seed, run);
      continue;
    }
    const runFull = run.status === "full_press";
    const existingFull = existing.status === "full_press";
    const better =
      (runFull && !existingFull) ||
      (runFull === existingFull && run.score > existing.score) ||
      (runFull === existingFull && run.score === existing.score && run.updatedAt > existing.updatedAt);

    if (better) {
      bestByDate.set(run.seed, {
        ...run,
        updatedAt: run.updatedAt > existing.updatedAt ? run.updatedAt : existing.updatedAt,
      });
    } else if (run.updatedAt > existing.updatedAt) {
      bestByDate.set(run.seed, { ...existing, updatedAt: run.updatedAt });
    }
  }

  return Array.from(bestByDate.values())
    .sort((a, b) => b.seed.localeCompare(a.seed))
    .map((run) => ({
      date: run.seed,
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
  const seenRecentDates = new Set<string>();

  const collectRuns = (recent: CompletedRunSummary[]) => {
    for (const r of recent) {
      if (r.mode !== "daily" || !DATE_RE.test(r.seed)) continue;
      seenRecentDates.add(r.seed);
      runs.push({
        seed: r.seed,
        mode: r.mode,
        status: r.status,
        score: r.score,
        lockedTiles: r.lockedTiles,
        updatedAt: r.completedAt || new Date().toISOString(),
      });
    }
  };

  collectRuns(modeStats.standard.recentRuns);
  collectRuns(modeStats.impossible.recentRuns);

  const allCompletedSeeds = new Set<string>([
    ...modeStats.standard.completedDailySeeds,
    ...modeStats.impossible.completedDailySeeds,
  ]);
  const reports = buildDailyReportsFromRuns(runs, { days, referenceDate });
  for (const seed of allCompletedSeeds) {
    if (!DATE_RE.test(seed) || seed < cutoff || seenRecentDates.has(seed)) continue;
    reports.push({
      date: seed,
      status: "solved",
      updatedAt: `${seed}T12:00:00.000Z`,
    });
  }

  return reports.sort((a, b) => b.date.localeCompare(a.date));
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
