import { computeGolfMedal, countLockedTiles } from "@/engine/engine";
import { generateBoard } from "@/engine/generator";
import type { GameState, GameVariant } from "@/engine/types";
import { findValidWords } from "@/engine/validator";
import type { CompletedRunSummary, PressMetaStats } from "@/lib/mastery";
import { parseProgressMutation, type ProgressMutation } from "@/lib/progress";
import { legacyBaseline } from "@/lib/progress-stats";
import { THEME_STORAGE_KEY } from "@/lib/theme";

const runPrefix = "letterpress_lock_run_v1:";
export const legacyPracticeKey = (variant: GameVariant) => `letterpress_lock_active_practice_v1:${variant}`;
const variants = ["standard", "impossible"] as const;
const oldMetaKey = "letterpress_lock_meta_v1";
export const preferenceKeys = {
  playerName: "letterpress_lock_player_name_v1",
  muted: "letterpress_lock_muted_v1",
  tutorialSeen: "letterpress_lock_tutorial_seen_v1",
  theme: THEME_STORAGE_KEY,
};

function json(raw: string | null): unknown {
  try { return raw === null ? null : JSON.parse(raw); } catch { return null; }
}

export function restoreGame(parsed: Partial<GameState>, seed: string, mode: GameState["mode"], variant: GameVariant) {
  if (!parsed || parsed.seed !== seed || !Array.isArray(parsed.grid) || parsed.grid.length !== 5) return null;
  const fresh = !parsed.initialGrid || !parsed.inverseMoves || !parsed.solutionGrid
    ? generateBoard(seed, { difficulty: parsed.difficulty, variant }) : null;
  const solutionGrid = parsed.solutionGrid ?? fresh!.solutionGrid;
  const stampCombo = Number(parsed.stampCombo) || 0;
  return {
    ...parsed as GameState,
    mode, variant, solutionGrid, stampCombo,
    initialGrid: parsed.initialGrid ?? fresh!.grid,
    inverseMoves: parsed.inverseMoves ?? fresh!.inverseMoves,
    validWords: findValidWords(parsed.grid, variant, solutionGrid, stampCombo),
    nudgesUsed: Number(parsed.nudgesUsed) || 0,
    baseScoreTotal: Number(parsed.baseScoreTotal) || 0,
    crossBonusTotal: Number(parsed.crossBonusTotal) || 0,
    comboBonusTotal: Number(parsed.comboBonusTotal) || 0,
    parBonus: Number(parsed.parBonus) || 0,
    history: (parsed.history ?? []).map((entry) => ({
      ...entry,
      stampCombo: Number(entry.stampCombo) || 0,
      baseScoreTotal: Number(entry.baseScoreTotal) || 0,
      crossBonusTotal: Number(entry.crossBonusTotal) || 0,
      comboBonusTotal: Number(entry.comboBonusTotal) || 0,
    })),
  };
}

export function readLegacyCheckpoint(storage: Storage, seed: string, mode: GameState["mode"], variant: GameVariant) {
  const keys = [`${runPrefix}${mode}:${variant}:${seed}`];
  if (variant === "standard") keys.push(`${runPrefix}${mode}:${seed}`);
  for (const key of keys) {
    try {
      const snapshot = restoreGame(json(storage.getItem(key)) as Partial<GameState>, seed, mode, variant);
      if (!snapshot) continue;
      const mutation = parseProgressMutation({ type: "checkpoint", baseRevision: 0, snapshot });
      if (mutation?.type === "checkpoint") return mutation;
    } catch {
      // Try the older Standard key if the namespaced save could not be read.
    }
  }
}

export function completionSummary(state: GameState): CompletedRunSummary | null {
  if (state.status !== "full_press" && state.status !== "proof_sheet") return null;
  return {
    seed: state.seed, mode: state.mode, variant: state.variant, status: state.status,
    score: state.score, slidesUsed: state.slidesUsed, parSlides: state.parSlides,
    lockedTiles: countLockedTiles(state.grid), intersections: state.totalIntersections,
    medal: computeGolfMedal(state.slidesUsed, state.parSlides),
    completedAt: new Date().toISOString(),
  };
}

export function collectLegacyProgress(storage: Storage, sourceId: string, imported: Record<string, string> = {}) {
  const source: Record<string, string> = {};
  const mutations: ProgressMutation[] = [];
  const read = (key: string) => Object.hasOwn(imported, key) ? null : storage.getItem(key);
  const keep = (key: string, raw: string | null) => { if (raw !== null) source[key] = raw; };
  const add = (input: unknown) => {
    const mutation = parseProgressMutation(input);
    if (mutation) mutations.push(mutation);
    return mutation;
  };
  const field = (value: unknown) => add({ type: "field", baseRevision: 0, field: value });
  const completedBoards: CompletedRunSummary[] = [];
  const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i))
    .filter((key): key is string => Boolean(key?.startsWith(runPrefix) && !Object.hasOwn(imported, key!)))
    .sort((a, b) => Number(/:(standard|impossible):/.test(b)) - Number(/:(standard|impossible):/.test(a)));
  for (const key of keys) {
    const match = /^(daily|practice):(?:(standard|impossible):)?(.+)$/.exec(key.slice(runPrefix.length));
    if (!match) continue;
    const [, mode, variant = "standard", seed] = match as unknown as [string, GameState["mode"], GameVariant | undefined, string];
    if (seed.startsWith("test-")) continue;
    const raw = read(key);
    try {
      const snapshot = restoreGame(json(raw) as Partial<GameState>, seed, mode, variant);
      if (!snapshot) continue;
      if (add({ type: "checkpoint", baseRevision: 0, snapshot })) {
        keep(key, raw);
        const summary = completionSummary(snapshot);
        if (summary) completedBoards.push(summary);
      }
    } catch {
      // An unreadable save is left where it was.
    }
  }
  for (const variant of variants) {
    const pointerKey = legacyPracticeKey(variant);
    const pointer = read(pointerKey);
    if (pointer && field({ scope: "practice", key: variant, value: pointer })) keep(pointerKey, pointer);
    const key = `letterpress_lock_meta_v2:${variant}`;
    const rawV2 = read(key);
    const rawV1 = variant === "standard" ? read(oldMetaKey) : null;
    const meta = json(rawV2 ?? rawV1) as Partial<PressMetaStats> | null;
    const byKey = new Map<string, CompletedRunSummary>();
    const addRun = (summary: CompletedRunSummary) => {
      if (!summary || typeof summary.seed !== "string" || summary.seed.startsWith("test-")) return;
      const mutation = parseProgressMutation({ type: "completion", summary: { ...summary, variant } });
      if (mutation?.type === "completion") byKey.set(JSON.stringify(mutation.key), mutation.summary);
    };
    for (const run of completedBoards) if (run.variant === variant) addRun(run);
    if (Array.isArray(meta?.recentRuns)) meta.recentRuns.forEach(addRun);
    const runs = [...byKey.values()];
    runs.forEach((summary) => add({ type: "completion", summary }));
    if (meta && field({ scope: "legacyBaseline", key: `${sourceId}-${variant}`, value: legacyBaseline(variant, meta, runs) })) {
      keep(key, rawV2);
      keep(oldMetaKey, rawV1);
    }
  }
  for (const [key, storageKey] of Object.entries(preferenceKeys)) {
    const raw = read(storageKey);
    if (raw !== null && field({ scope: "preference", key, value: key === "muted" || key === "tutorialSeen" ? raw === "1" : raw })) keep(storageKey, raw);
  }
  const receiptsKey = "letterpress_lock_lb_posted_v1";
  const rawReceipts = read(receiptsKey);
  const receipts = json(rawReceipts);
  if (receipts && typeof receipts === "object" && Object.entries(receipts)
    .map(([key, value]) => field({ scope: "receipt", key, value })).every(Boolean)) keep(receiptsKey, rawReceipts);
  return { source, mutations };
}
