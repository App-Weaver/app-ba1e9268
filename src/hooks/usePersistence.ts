"use client";

import { useCallback, useEffect, useState } from "react";
import { computeGolfMedal, countLockedTiles, generateShareGrid } from "@/engine/engine";
import { generateBoard } from "@/engine/generator";
import type { GameState } from "@/engine/types";
import {
  EMPTY_META_STATS,
  type CompletedRunSummary,
  type GolfMedal,
  type PressMetaStats,
} from "@/lib/mastery";

const META_KEY = "letterpress_lock_meta_v1";
const RUN_PREFIX = "letterpress_lock_run_v1:";
const PLAYER_NAME_KEY = "letterpress_lock_player_name_v1";
const AUTO_POSTED_KEY = "letterpress_lock_lb_posted_v1";

function readAutoPostedMap(): Record<string, string> {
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

function saveAutoPostedEntry(runKey: string, playerName: string): void {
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

export function readLocalMeta(): PressMetaStats {
  if (typeof window === "undefined") return EMPTY_META_STATS;
  try {
    const raw = window.localStorage.getItem(META_KEY);
    if (!raw) return EMPTY_META_STATS;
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

export function getRunKey(state: GameState): string {
  return `${state.mode}:${state.seed}:${state.status}:${state.score}`;
}

export function usePersistence(isSignedIn: boolean) {
  const [metaStats, setMetaStats] = useState<PressMetaStats>(EMPTY_META_STATS);
  const [recordedKeys, setRecordedKeys] = useState<Set<string>>(() => new Set());
  const [autoPostedRuns, setAutoPostedRuns] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setMetaStats(readLocalMeta());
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
      const medal = computeGolfMedal(state.slidesUsed, state.parSlides);
      const medalRank: Record<GolfMedal, number> = { gold: 3, silver: 2, bronze: 1 };

      setMetaStats((prev) => {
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
          status: state.status === "full_press" ? "full_press" : "proof_sheet",
          score: state.score,
          slidesUsed: state.slidesUsed,
          parSlides: state.parSlides,
          lockedTiles,
          intersections: state.totalIntersections,
          medal,
          completedAt: new Date().toISOString(),
        };

        const next: PressMetaStats = {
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
          window.localStorage.setItem(META_KEY, JSON.stringify(next));
        } catch {
          // Ignore storage errors
        }
        return next;
      });

      if (isDaily && !state.seed.startsWith("test-")) {
        const savedName = loadSavedPlayerName().trim();
        const existingPosted = readAutoPostedMap();
        if (savedName.length > 0 && !existingPosted[runKey]) {
          saveAutoPostedEntry(runKey, savedName);
          setAutoPostedRuns((prev) => ({ ...prev, [runKey]: savedName }));
          void fetch("/api/leaderboard", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              playerName: savedName,
              seed: state.seed,
              mode: "daily",
              difficulty: state.difficulty ?? "journeyman",
              medal,
              score: state.score,
              slidesUsed: state.slidesUsed,
              parSlides: state.parSlides,
              lockedTiles,
              intersections: state.totalIntersections,
            }),
          }).catch(() => {});
        }
      }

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
    autoPostedRuns,
    recordCompletedRun,
  };
}
