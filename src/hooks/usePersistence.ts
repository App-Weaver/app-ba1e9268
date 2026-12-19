"use client";

import { useCallback, useEffect, useState } from "react";
import { computeGolfMedal, countLockedTiles, generateShareGrid } from "@/engine/engine";
import { generateBoard } from "@/engine/generator";
import type { GameState, GameVariant } from "@/engine/types";
import { findValidWords } from "@/engine/validator";
import {
  EMPTY_META_STATS,
  EMPTY_PER_MODE_STATS,
  type CompletedRunSummary,
  type GolfMedal,
  type PerModeMetaStats,
  type PressMetaStats,
} from "@/lib/mastery";

const LEGACY_META_KEY = "letterpress_lock_meta_v1";
const META_V2_PREFIX = "letterpress_lock_meta_v2:";
const RUN_PREFIX = "letterpress_lock_run_v1:";
const ACTIVE_PRACTICE_PREFIX = "letterpress_lock_active_practice_v1:";
const PLAYER_NAME_KEY = "letterpress_lock_player_name_v1";
const AUTO_POSTED_KEY = "letterpress_lock_lb_posted_v1";

export function readAutoPostedMap(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(AUTO_POSTED_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function saveAutoPostedEntry(runKey: string, playerName: string): void {
  if (typeof window === "undefined") return;
  try {
    const map = readAutoPostedMap();
    map[runKey] = playerName;
    window.localStorage.setItem(AUTO_POSTED_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

export function loadSavedPlayerName(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(PLAYER_NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

export function savePlayerName(name: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PLAYER_NAME_KEY, name.trim().slice(0, 24));
  } catch {
    // Ignore storage errors
  }
}

export function loadActivePracticeSeed(variant: GameVariant): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(`${ACTIVE_PRACTICE_PREFIX}${variant}`) || null;
  } catch {
    return null;
  }
}

export function loadSavedGame(
  seed: string,
  mode: "daily" | "practice",
  variant: GameVariant = "standard",
): GameState | null {
  if (typeof window === "undefined") return null;
  // Never restore stale saved state for deterministic test seeds
  if (seed.startsWith("test-")) return null;
  try {
    let raw = window.localStorage.getItem(`${RUN_PREFIX}${mode}:${variant}:${seed}`);
    if (!raw && variant === "standard") {
      raw = window.localStorage.getItem(`${RUN_PREFIX}${mode}:${seed}`);
    }
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GameState>;
    if (parsed && parsed.seed === seed && Array.isArray(parsed.grid) && parsed.grid.length === 5) {
      const resolvedVariant: GameVariant = parsed.variant ?? variant;
      const stampCombo = Number(parsed.stampCombo) || 0;
      const nudgesUsed = Number(parsed.nudgesUsed) || 0;
      const baseScoreTotal = Number(parsed.baseScoreTotal) || 0;
      const crossBonusTotal = Number(parsed.crossBonusTotal) || 0;
      const comboBonusTotal = Number(parsed.comboBonusTotal) || 0;
      const parBonus = Number(parsed.parBonus) || 0;

      let initialGrid = parsed.initialGrid;
      let inverseMoves = parsed.inverseMoves;
      let solutionGrid = parsed.solutionGrid;

      if (
        !Array.isArray(initialGrid) ||
        !Array.isArray(inverseMoves) ||
        !Array.isArray(solutionGrid)
      ) {
        const fresh = generateBoard(seed, { difficulty: parsed.difficulty, variant: resolvedVariant });
        initialGrid = initialGrid ?? fresh.grid;
        inverseMoves = inverseMoves ?? fresh.inverseMoves;
        solutionGrid = solutionGrid ?? fresh.solutionGrid;
      }

      const validWords = findValidWords(parsed.grid, resolvedVariant, solutionGrid, stampCombo);

      return {
        ...(parsed as GameState),
        variant: resolvedVariant,
        initialGrid,
        inverseMoves,
        solutionGrid,
        validWords,
        stampCombo,
        nudgesUsed,
        baseScoreTotal,
        crossBonusTotal,
        comboBonusTotal,
        parBonus,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveGameProgress(state: GameState): void {
  if (typeof window === "undefined") return;
  if (state.seed.startsWith("test-")) return;
  try {
    window.localStorage.setItem(
      `${RUN_PREFIX}${state.mode}:${state.variant}:${state.seed}`,
      JSON.stringify(state),
    );
    if (state.mode === "practice") {
      window.localStorage.setItem(`${ACTIVE_PRACTICE_PREFIX}${state.variant}`, state.seed);
    }
  } catch {
    // Ignore quota errors
  }
}

function parseMetaStats(raw: string | null): PressMetaStats {
  if (!raw) return EMPTY_META_STATS;
  try {
    const parsed = JSON.parse(raw) as Partial<PressMetaStats>;
    const rawDailyMedals =
      parsed.dailyMedals && typeof parsed.dailyMedals === "object"
        ? (parsed.dailyMedals as Record<string, GolfMedal>)
        : {};
    const rawRecent = Array.isArray(parsed.recentRuns)
      ? (parsed.recentRuns as CompletedRunSummary[])
      : [];
    return {
      totalRuns: Number(parsed.totalRuns) || 0,
      totalDailiesCompleted: Number(parsed.totalDailiesCompleted) || 0,
      totalFullPresses: Number(parsed.totalFullPresses) || 0,
      totalTilesLocked: Number(parsed.totalTilesLocked) || 0,
      totalIntersections: Number(parsed.totalIntersections) || 0,
      bestScore: Number(parsed.bestScore) || 0,
      completedDailySeeds: Array.isArray(parsed.completedDailySeeds)
        ? parsed.completedDailySeeds.filter((s): s is string => typeof s === "string")
        : [],
      goldMedals: Number(parsed.goldMedals) || 0,
      silverMedals: Number(parsed.silverMedals) || 0,
      bronzeMedals: Number(parsed.bronzeMedals) || 0,
      totalSlidesUsed: Number(parsed.totalSlidesUsed) || 0,
      totalParSlides: Number(parsed.totalParSlides) || 0,
      dailyMedals: rawDailyMedals,
      recentRuns: rawRecent,
    };
  } catch {
    return EMPTY_META_STATS;
  }
}

export function readLocalMeta(variant: GameVariant = "standard"): PressMetaStats {
  if (typeof window === "undefined") return EMPTY_META_STATS;
  try {
    const raw = window.localStorage.getItem(`${META_V2_PREFIX}${variant}`);
    if (raw) return parseMetaStats(raw);
    if (variant === "standard") {
      return parseMetaStats(window.localStorage.getItem(LEGACY_META_KEY));
    }
    return EMPTY_META_STATS;
  } catch {
    return EMPTY_META_STATS;
  }
}

export function readAllModeMeta(): PerModeMetaStats {
  return {
    standard: readLocalMeta("standard"),
    impossible: readLocalMeta("impossible"),
  };
}

export function getRunKey(state: GameState): string {
  return `${state.mode}:${state.variant}:${state.seed}:${state.status}:${state.score}`;
}

export function getCompletedRunKey(run: CompletedRunSummary): string {
  return `${run.mode}:${run.variant}:${run.seed}:${run.status}:${run.score}`;
}

export function usePersistence(isSignedIn: boolean) {
  const [modeStats, setModeStats] = useState<PerModeMetaStats>(EMPTY_PER_MODE_STATS);
  const [recordedKeys, setRecordedKeys] = useState<Set<string>>(() => new Set());
  const [autoPostedRuns, setAutoPostedRuns] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setModeStats(readAllModeMeta());
      setAutoPostedRuns(readAutoPostedMap());
    });
    return () => {
      active = false;
    };
  }, []);

  const recordCompletedRun = useCallback(
    (state: GameState) => {
      if (state.status !== "full_press" && state.status !== "proof_sheet") return;
      const runKey = getRunKey(state);
      if (recordedKeys.has(runKey)) return;

      setRecordedKeys((prev) => new Set(prev).add(runKey));

      const lockedTiles = countLockedTiles(state.grid);
      const isDaily = state.mode === "daily";
      const variant: GameVariant = state.variant ?? "standard";
      const medal = computeGolfMedal(state.slidesUsed, state.parSlides);
      const medalRank: Record<GolfMedal, number> = { gold: 3, silver: 2, bronze: 1 };

      setModeStats((prevAll) => {
        const prev = prevAll[variant];
        const alreadyCompletedDaily = isDaily && prev.completedDailySeeds.includes(state.seed);
        const nextDailySeeds =
          isDaily && !alreadyCompletedDaily
            ? [...prev.completedDailySeeds, state.seed]
            : prev.completedDailySeeds;

        const nextDailyMedals = { ...prev.dailyMedals };
        if (isDaily) {
          const existing = nextDailyMedals[state.seed];
          if (!existing || medalRank[medal] > medalRank[existing]) {
            nextDailyMedals[state.seed] = medal;
          }
        }

        const summary: CompletedRunSummary = {
          seed: state.seed,
          mode: state.mode,
          variant,
          status: state.status === "full_press" ? "full_press" : "proof_sheet",
          score: state.score,
          slidesUsed: state.slidesUsed,
          parSlides: state.parSlides,
          lockedTiles,
          intersections: state.totalIntersections,
          medal,
          completedAt: new Date().toISOString(),
        };

        const nextModeStats: PressMetaStats = {
          totalRuns: prev.totalRuns + 1,
          totalDailiesCompleted: nextDailySeeds.length,
          totalFullPresses: prev.totalFullPresses + (state.status === "full_press" ? 1 : 0),
          totalTilesLocked: prev.totalTilesLocked + lockedTiles,
          totalIntersections: prev.totalIntersections + state.totalIntersections,
          bestScore: Math.max(prev.bestScore, state.score),
          completedDailySeeds: nextDailySeeds,
          goldMedals: prev.goldMedals + (medal === "gold" ? 1 : 0),
          silverMedals: prev.silverMedals + (medal === "silver" ? 1 : 0),
          bronzeMedals: prev.bronzeMedals + (medal === "bronze" ? 1 : 0),
          totalSlidesUsed: prev.totalSlidesUsed + state.slidesUsed,
          totalParSlides: prev.totalParSlides + state.parSlides,
          dailyMedals: nextDailyMedals,
          recentRuns: [summary, ...prev.recentRuns].slice(0, 25),
        };

        try {
          window.localStorage.setItem(`${META_V2_PREFIX}${variant}`, JSON.stringify(nextModeStats));
          if (variant === "standard") {
            window.localStorage.setItem(LEGACY_META_KEY, JSON.stringify(nextModeStats));
          }
        } catch {
          // Ignore storage errors
        }

        return {
          ...prevAll,
          [variant]: nextModeStats,
        };
      });

      if (isDaily && !state.seed.startsWith("test-")) {
        const savedName = loadSavedPlayerName().trim();
        const existingPosted = readAutoPostedMap();
        if (savedName.length > 0 && !existingPosted[runKey]) {
          void fetch("/api/leaderboard", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              playerName: savedName,
              seed: state.seed,
              mode: "daily",
              difficulty: variant,
              medal,
              score: state.score,
              slidesUsed: state.slidesUsed,
              parSlides: state.parSlides,
              lockedTiles,
              intersections: state.totalIntersections,
            }),
          })
            .then((res) => {
              if (!res.ok) return;
              saveAutoPostedEntry(runKey, savedName);
              setAutoPostedRuns((prev) => ({ ...prev, [runKey]: savedName }));
            })
            .catch(() => {});
        }
      }

      if (isSignedIn && !state.seed.startsWith("test-")) {
        void fetch("/api/runs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            seed: state.seed,
            mode: state.mode,
            difficulty: variant,
            status: state.status,
            lockedTiles,
            slidesRemaining: state.slidesRemaining,
            parSlides: state.parSlides,
            score: state.score,
            intersections: state.totalIntersections,
            shareGrid: generateShareGrid(state.grid),
            stampedWords: state.stampedWords.map((w) => w.word),
          }),
        }).catch(() => {});
      }
    },
    [isSignedIn, recordedKeys],
  );

  const totalRunsAllModes = modeStats.standard.totalRuns + modeStats.impossible.totalRuns;

  return {
    modeStats,
    metaStats: modeStats.standard,
    totalRunsAllModes,
    autoPostedRuns,
    recordCompletedRun,
  };
}
