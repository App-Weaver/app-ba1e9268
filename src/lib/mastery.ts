import type { GameVariant } from "@/engine/types";

export type GolfMedal = "gold" | "silver" | "bronze";

export interface CompletedRunSummary {
  seed: string;
  mode: "daily" | "practice";
  variant?: GameVariant;
  status: "full_press" | "proof_sheet";
  score: number;
  slidesUsed: number;
  parSlides: number;
  lockedTiles: number;
  intersections: number;
  medal: GolfMedal;
  completedAt: string;
}

export type PerModeMetaStats = Record<GameVariant, PressMetaStats>;

export interface PressMetaStats {
  totalRuns: number;
  totalDailiesCompleted: number;
  totalFullPresses: number;
  totalTilesLocked: number;
  totalIntersections: number;
  bestScore: number;
  completedDailySeeds: string[];
  goldMedals: number;
  silverMedals: number;
  bronzeMedals: number;
  totalSlidesUsed: number;
  totalParSlides: number;
  dailyMedals: Record<string, GolfMedal>;
  recentRuns: CompletedRunSummary[];
}

export const EMPTY_META_STATS: PressMetaStats = {
  totalRuns: 0,
  totalDailiesCompleted: 0,
  totalFullPresses: 0,
  totalTilesLocked: 0,
  totalIntersections: 0,
  bestScore: 0,
  completedDailySeeds: [],
  goldMedals: 0,
  silverMedals: 0,
  bronzeMedals: 0,
  totalSlidesUsed: 0,
  totalParSlides: 0,
  dailyMedals: {},
  recentRuns: [],
};

export const EMPTY_PER_MODE_STATS: PerModeMetaStats = {
  standard: EMPTY_META_STATS,
  impossible: EMPTY_META_STATS,
};

export interface MasteryTier {
  id: string;
  title: string;
  minTiles: number;
  minFullPresses: number;
  minIntersections: number;
}

export const MASTERY_TIERS: readonly MasteryTier[] = [
  { id: "apprentice", title: "Apprentice", minTiles: 0, minFullPresses: 0, minIntersections: 0 },
  { id: "typesetter", title: "Typesetter", minTiles: 25, minFullPresses: 0, minIntersections: 1 },
  { id: "journeyman", title: "Journeyman", minTiles: 75, minFullPresses: 1, minIntersections: 4 },
  { id: "compositor", title: "Compositor", minTiles: 175, minFullPresses: 3, minIntersections: 10 },
  { id: "master", title: "Master Printer", minTiles: 350, minFullPresses: 6, minIntersections: 20 },
  { id: "grand", title: "Grand Pressman", minTiles: 750, minFullPresses: 12, minIntersections: 40 },
];

export function getCurrentTier(stats: PressMetaStats): MasteryTier {
  let current = MASTERY_TIERS[0];
  for (const tier of MASTERY_TIERS) {
    if (
      stats.totalTilesLocked >= tier.minTiles &&
      stats.totalFullPresses >= tier.minFullPresses &&
      stats.totalIntersections >= tier.minIntersections
    ) {
      current = tier;
    }
  }
  return current;
}

export interface UpcomingMilestone {
  tierTitle: string;
  label: string;
  current: number;
  target: number;
  percent: number;
  remainingText: string;
}

/**
 * Surfaces the single closest upcoming unlock/milestone for Unfinished Momentum.
 */
export function getClosestMilestone(stats: PressMetaStats): UpcomingMilestone {
  const currentTier = getCurrentTier(stats);
  const currentIdx = MASTERY_TIERS.findIndex((t) => t.id === currentTier.id);
  const nextTier = MASTERY_TIERS[currentIdx + 1];

  if (!nextTier) {
    const nextHundred = Math.ceil((stats.totalTilesLocked + 1) / 100) * 100;
    const pct = Math.min(99, Math.round((stats.totalTilesLocked / nextHundred) * 100));
    return {
      tierTitle: currentTier.title,
      label: `${nextHundred} Lifetime Tiles Locked`,
      current: stats.totalTilesLocked,
      target: nextHundred,
      percent: pct,
      remainingText: `${nextHundred - stats.totalTilesLocked} tiles to next century mark`,
    };
  }

  const candidates: UpcomingMilestone[] = [];

  if (stats.totalTilesLocked < nextTier.minTiles) {
    const rem = nextTier.minTiles - stats.totalTilesLocked;
    candidates.push({
      tierTitle: nextTier.title,
      label: `Unlock ${nextTier.title} (${nextTier.minTiles} tiles)`,
      current: stats.totalTilesLocked,
      target: nextTier.minTiles,
      percent: Math.round((stats.totalTilesLocked / nextTier.minTiles) * 100),
      remainingText: `${rem} more ${rem === 1 ? "tile" : "tiles"} to unlock ${nextTier.title}`,
    });
  }

  if (nextTier.minIntersections > 0 && stats.totalIntersections < nextTier.minIntersections) {
    const rem = nextTier.minIntersections - stats.totalIntersections;
    candidates.push({
      tierTitle: nextTier.title,
      label: `Unlock ${nextTier.title} (${nextTier.minIntersections} brass crosses)`,
      current: stats.totalIntersections,
      target: nextTier.minIntersections,
      percent: Math.round((stats.totalIntersections / nextTier.minIntersections) * 100),
      remainingText: `${rem} more brass ${rem === 1 ? "intersection" : "intersections"} for ${nextTier.title}`,
    });
  }

  if (nextTier.minFullPresses > 0 && stats.totalFullPresses < nextTier.minFullPresses) {
    const rem = nextTier.minFullPresses - stats.totalFullPresses;
    candidates.push({
      tierTitle: nextTier.title,
      label: `Unlock ${nextTier.title} (${nextTier.minFullPresses} Full Presses)`,
      current: stats.totalFullPresses,
      target: nextTier.minFullPresses,
      percent: Math.round((stats.totalFullPresses / nextTier.minFullPresses) * 100),
      remainingText: `${rem} more Full ${rem === 1 ? "Press" : "Presses"} for ${nextTier.title}`,
    });
  }

  // Pick the closest (highest completion percentage)
  candidates.sort((a, b) => b.percent - a.percent);
  return (
    candidates[0] ?? {
      tierTitle: nextTier.title,
      label: `Unlock ${nextTier.title}`,
      current: stats.totalTilesLocked,
      target: Math.max(1, nextTier.minTiles),
      percent: 100,
      remainingText: `Ready to promote to ${nextTier.title}`,
    }
  );
}
