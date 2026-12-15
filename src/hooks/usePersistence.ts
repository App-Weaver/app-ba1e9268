"use client";

import { useCallback, useEffect, useState } from "react";
import { countLockedTiles, generateShareGrid } from "@/engine/engine";
import { generateBoard } from "@/engine/generator";
import type { GameState } from "@/engine/types";
import { EMPTY_META_STATS, type PressMetaStats } from "@/lib/mastery";

const META_KEY = "letterpress_lock_meta_v1";
const RUN_PREFIX = "letterpress_lock_run_v1:";

export function loadSavedGame(seed: string, mode: "daily" | "practice"): GameState | null {
  if (typeof window === "undefined") return null;
  // Never restore stale saved state for deterministic test seeds
  if (seed.startsWith("test-")) return null;
  try {
    const raw = window.localStorage.getItem(`${RUN_PREFIX}${mode}:${seed}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GameState;
    if (parsed && parsed.seed === seed && Array.isArray(parsed.grid) && parsed.grid.length === 5) {
      if (!Array.isArray(parsed.initialGrid) || !Array.isArray(parsed.inverseMoves)) {
        const fresh = generateBoard(seed, { difficulty: parsed.difficulty });
        return {
          ...parsed,
          initialGrid: fresh.grid,
          inverseMoves: fresh.inverseMoves,
        };
      }
      return parsed;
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
    window.localStorage.setItem(`${RUN_PREFIX}${state.mode}:${state.seed}`, JSON.stringify(state));
  } catch {
    // Ignore quota errors
  }
}

function readLocalMeta(): PressMetaStats {
  if (typeof window === "undefined") return EMPTY_META_STATS;
  try {
    const raw = window.localStorage.getItem(META_KEY);
    if (!raw) return EMPTY_META_STATS;
    const parsed = JSON.parse(raw) as Partial<PressMetaStats>;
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
    };
  } catch {
    return EMPTY_META_STATS;
  }
}

export function usePersistence(isSignedIn: boolean) {
  const [metaStats, setMetaStats] = useState<PressMetaStats>(EMPTY_META_STATS);
  const [recordedKeys, setRecordedKeys] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setMetaStats(readLocalMeta());
    });
    return () => {
      active = false;
    };
  }, []);

  const recordCompletedRun = useCallback(
    (state: GameState) => {
      if (state.status !== "full_press" && state.status !== "proof_sheet") return;
      const runKey = `${state.mode}:${state.seed}:${state.status}:${state.score}`;
      if (recordedKeys.has(runKey)) return;

      setRecordedKeys((prev) => new Set(prev).add(runKey));

      const lockedTiles = countLockedTiles(state.grid);
      const isDaily = state.mode === "daily";

      setMetaStats((prev) => {
        const alreadyCompletedDaily = isDaily && prev.completedDailySeeds.includes(state.seed);
        const nextDailySeeds =
          isDaily && !alreadyCompletedDaily
            ? [...prev.completedDailySeeds, state.seed]
            : prev.completedDailySeeds;

        const next: PressMetaStats = {
          totalRuns: prev.totalRuns + 1,
          totalDailiesCompleted: nextDailySeeds.length,
          totalFullPresses: prev.totalFullPresses + (state.status === "full_press" ? 1 : 0),
          totalTilesLocked: prev.totalTilesLocked + lockedTiles,
          totalIntersections: prev.totalIntersections + state.totalIntersections,
          bestScore: Math.max(prev.bestScore, state.score),
          completedDailySeeds: nextDailySeeds,
        };

        try {
          window.localStorage.setItem(META_KEY, JSON.stringify(next));
        } catch {
          // Ignore storage errors
        }
        return next;
      });

      if (isSignedIn && !state.seed.startsWith("test-")) {
        void fetch("/api/runs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            seed: state.seed,
            mode: state.mode,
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

  return {
    metaStats,
    recordCompletedRun,
  };
}
