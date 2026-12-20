import type { GameVariant } from "@/engine/types";
import { EMPTY_META_STATS, type CompletedRunSummary, type GolfMedal, type PressMetaStats } from "@/lib/mastery";
import { baselineCounters, type LegacyBaseline } from "@/lib/progress";

const medalRank: Record<GolfMedal, number> = { gold: 3, silver: 2, bronze: 1 };

export function deriveStats(completions: CompletedRunSummary[], baselines: LegacyBaseline[] = []): PressMetaStats {
  const stats = { ...EMPTY_META_STATS, dailyMedals: {} as Record<string, GolfMedal> };
  const days = new Set<string>();
  const mergeMedal = (seed: string, medal: GolfMedal) => {
    if (medalRank[medal] > (medalRank[stats.dailyMedals[seed]] ?? 0)) stats.dailyMedals[seed] = medal;
  };
  for (const baseline of baselines) {
    // Old lifetime counts from two devices can overlap, with no run IDs to distinguish them.
    for (const key of baselineCounters) stats[key] = Math.max(stats[key], baseline[key]);
    stats.bestScore = Math.max(stats.bestScore, baseline.bestScore);
    baseline.completedDailySeeds.forEach((seed) => days.add(seed));
    Object.entries(baseline.dailyMedals).forEach(([seed, medal]) => mergeMedal(seed, medal));
  }
  for (const run of completions) {
    stats.totalRuns++;
    if (run.status === "full_press") stats.totalFullPresses++;
    stats.totalTilesLocked += run.lockedTiles;
    stats.totalIntersections += run.intersections;
    stats.totalSlidesUsed += run.slidesUsed;
    stats.totalParSlides += run.parSlides;
    stats.bestScore = Math.max(stats.bestScore, run.score);
    if (run.medal === "gold") stats.goldMedals++;
    if (run.medal === "silver") stats.silverMedals++;
    if (run.medal === "bronze") stats.bronzeMedals++;
    if (run.mode === "daily") {
      days.add(run.seed);
      mergeMedal(run.seed, run.medal);
    }
  }
  stats.completedDailySeeds = [...days].sort();
  stats.totalDailiesCompleted = days.size;
  stats.recentRuns = [...completions].sort((a, b) => b.completedAt.localeCompare(a.completedAt)).slice(0, 25);
  return stats;
}

export function legacyBaseline(variant: GameVariant, raw: Partial<PressMetaStats>, runs: CompletedRunSummary[]): LegacyBaseline {
  const accounted = deriveStats(runs);
  const baseline = {
    variant,
    bestScore: Math.max(0, Math.min(2_147_483_647, Math.trunc(Number(raw.bestScore) || 0))),
    completedDailySeeds: (Array.isArray(raw.completedDailySeeds) ? raw.completedDailySeeds : [])
      .filter((seed) => typeof seed === "string" && /^\d{4}-\d{2}-\d{2}$/.test(seed) && !accounted.completedDailySeeds.includes(seed)),
    dailyMedals: Object.fromEntries(Object.entries(raw.dailyMedals ?? {})
      .filter(([seed, medal]) => /^\d{4}-\d{2}-\d{2}$/.test(seed) && medalRank[medal] > (medalRank[accounted.dailyMedals[seed]] ?? 0))),
  } as LegacyBaseline;
  for (const key of baselineCounters) {
    baseline[key] = Math.max(0, Math.min(2_147_483_647, Math.trunc(Number(raw[key]) || 0) - accounted[key]));
  }
  return baseline;
}
