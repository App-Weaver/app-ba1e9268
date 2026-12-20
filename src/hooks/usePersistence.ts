"use client";

import { useCallback, useMemo } from "react";
import { useProgressVersion } from "@/components/ProgressSync";
import { generateShareGrid } from "@/engine/engine";
import type { GameState, GameVariant } from "@/engine/types";
import { activeProgressScope, browserProgress, progressValues, readProgressField, saveProgressField } from "@/lib/browser-progress";
import type { CompletedRunSummary } from "@/lib/mastery";
import { completionSummary } from "@/lib/progress-migration";
import { deriveStats } from "@/lib/progress-stats";
import { readRecoveredDailyRuns } from "@/lib/hub-progress";

export function readAutoPostedMap(): Record<string, string> {
  return Object.fromEntries(progressValues().flatMap((mutation) =>
    mutation.type === "field" && mutation.field.scope === "receipt" ? [[mutation.field.key, mutation.field.value]] : []));
}

export function saveAutoPostedEntry(runKey: string, playerName: string, scope = activeProgressScope()) {
  saveProgressField({ scope: "receipt", key: runKey, value: playerName }, scope);
}

export function loadSavedPlayerName() {
  return readProgressField("preference", "playerName") ?? "";
}

export function savePlayerName(name: string) {
  saveProgressField({ scope: "preference", key: "playerName", value: name.trim().slice(0, 24) });
}

export function loadActivePracticeSeed(variant: GameVariant) {
  return browserProgress()?.getPracticeSeed(activeProgressScope(), variant) ?? null;
}

export function loadSavedGame(seed: string, mode: GameState["mode"], variant: GameVariant = "standard"): GameState | null {
  if (seed.startsWith("test-")) return null;
  const mutation = browserProgress()?.getCheckpoint(activeProgressScope(), seed, mode, variant);
  return mutation ? mutation.snapshot as unknown as GameState : null;
}

export function saveGameProgress(state: GameState, fromRecovery: boolean) {
  if (state.seed.startsWith("test-")) return;
  if (state.mode === "daily" && state.status === "playing" && state.history.length === 0 &&
      state.slidesUsed === 0 && state.stampedWords.length === 0 && state.nudgesUsed === 0 &&
      !loadSavedGame(state.seed, state.mode, state.variant)) return;
  browserProgress()?.enqueue(activeProgressScope(), { type: "checkpoint", baseRevision: 0, snapshot: state }, fromRecovery);
  if (state.mode === "practice") saveProgressField({ scope: "practice", key: state.variant, value: state.seed });
}

export function loadRecoverableGames(): GameState[] {
  const profile = browserProgress()?.read(activeProgressScope());
  return Object.values(profile?.recoveries ?? {}).flatMap((mutation) =>
    mutation.type === "checkpoint" ? [mutation.snapshot as unknown as GameState] : []);
}

export function readLocalMeta(variant: GameVariant = "standard") {
  const mutations = browserProgress()?.history(activeProgressScope()) ?? [];
  return deriveStats(
    mutations.flatMap((mutation) => mutation.type === "completion" && mutation.summary.variant === variant ? [mutation.summary] : []),
    mutations.flatMap((mutation) => mutation.type === "field" && mutation.field.scope === "legacyBaseline" &&
      mutation.field.value.variant === variant ? [mutation.field.value] : []),
  );
}

export function readAllModeMeta() {
  return { standard: readLocalMeta("standard"), impossible: readLocalMeta("impossible") };
}

export function readLocalRecoveredRuns() {
  return readRecoveredDailyRuns(browserProgress()?.history(activeProgressScope()) ?? []);
}

export function getRunKey(state: GameState): string {
  return `${state.mode}:${state.variant}:${state.seed}:${state.status}:${state.score}`;
}

export function getCompletedRunKey(run: CompletedRunSummary): string {
  return `${run.mode}:${run.variant}:${run.seed}:${run.status}:${run.score}`;
}

export function usePersistence(isSignedIn: boolean) {
  const version = useProgressVersion();
  const { modeStats, autoPostedRuns } = useMemo(() => {
    void version;
    return { modeStats: readAllModeMeta(), autoPostedRuns: readAutoPostedMap() };
  }, [version]);

  const recordCompletedRun = useCallback((state: GameState) => {
    const summary = completionSummary(state);
    if (!summary) return;
    const scope = activeProgressScope();
    if (state.seed.startsWith("test-") && scope !== "guest") return;
    if (!browserProgress()?.enqueue(scope, { type: "completion", summary })) return;
    if (state.seed.startsWith("test-")) return;
    const runKey = getRunKey(state);
    const savedName = loadSavedPlayerName().trim();
    if (state.mode === "daily" && savedName && !readAutoPostedMap()[runKey]) {
      void fetch("/api/leaderboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerName: savedName,
          seed: summary.seed,
          mode: summary.mode,
          difficulty: summary.variant,
          medal: summary.medal,
          score: summary.score,
          slidesUsed: summary.slidesUsed,
          parSlides: summary.parSlides,
          lockedTiles: summary.lockedTiles,
          intersections: summary.intersections,
        }),
      }).then((res) => {
        if (res.ok) saveAutoPostedEntry(runKey, savedName, scope);
      }).catch(() => {});
    }
    if (isSignedIn) {
      void fetch("/api/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seed: state.seed,
          mode: state.mode,
          difficulty: state.variant,
          status: state.status,
          lockedTiles: summary.lockedTiles,
          slidesRemaining: state.slidesRemaining,
          parSlides: state.parSlides,
          score: state.score,
          intersections: state.totalIntersections,
          shareGrid: generateShareGrid(state.grid),
          stampedWords: state.stampedWords.map((w) => w.word),
        }),
      }).catch(() => {});
    }
  }, [isSignedIn]);

  return {
    modeStats, totalRunsAllModes: modeStats.standard.totalRuns + modeStats.impossible.totalRuns,
    autoPostedRuns, recordCompletedRun,
  };
}
