import { skipWrapGrid } from "./skipWrap";
import {
  BOARD_SIZE,
  NUDGE_SCORE_PENALTY,
  PAR_BONUS_AT_PAR,
  PAR_BONUS_MAX,
  PAR_BONUS_PER_SLIDE,
  type Axis,
  type Coord,
  type GameState,
  type GameStatus,
  type GameVariant,
  type GeneratedBoard,
  type GolfMedal,
  type Grid,
  type HistorySnapshot,
  type StampedWordRecord,
  type Tile,
} from "./types";
import { findValidWords, validateSelection } from "./validator";

export function countLockedTiles(grid: Grid): number {
  let count = 0;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (grid[r][c].locked) count++;
    }
  }
  return count;
}

export function computeParBonus(
  slidesUsed: number,
  parSlides: number,
  isFullPress = true,
): number {
  if (!isFullPress) return 0;
  return Math.min(
    PAR_BONUS_MAX,
    Math.max(0, PAR_BONUS_AT_PAR + (parSlides - slidesUsed) * PAR_BONUS_PER_SLIDE),
  );
}

function createSnapshot(state: GameState): HistorySnapshot {
  return {
    grid: state.grid,
    score: state.score,
    slidesRemaining: state.slidesRemaining,
    slidesUsed: state.slidesUsed,
    status: state.status,
    stampedWords: state.stampedWords,
    totalIntersections: state.totalIntersections,
    stampCombo: state.stampCombo,
    baseScoreTotal: state.baseScoreTotal,
    crossBonusTotal: state.crossBonusTotal,
    comboBonusTotal: state.comboBonusTotal,
    nudgesUsed: state.nudgesUsed ?? 0,
  };
}

export function computeGolfMedal(slidesUsed: number, parSlides: number): GolfMedal {
  if (slidesUsed <= parSlides) return "gold";
  if (slidesUsed <= parSlides + 5) return "silver";
  return "bronze";
}

export function formatParDelta(slidesUsed: number, parSlides: number): string {
  const diff = slidesUsed - parSlides;
  if (diff < 0) return `${Math.abs(diff)} Under Par`;
  if (diff === 0) return "Even Par";
  return `Par +${diff}`;
}

export function createGameState(
  board: GeneratedBoard,
  mode: "daily" | "practice" = "daily",
  variantOverride?: GameVariant,
): GameState {
  const variant: GameVariant = variantOverride ?? board.variant ?? "standard";
  const validWords = findValidWords(board.grid, variant, board.solutionGrid, 0);
  const lockedCount = countLockedTiles(board.grid);
  const status: GameStatus =
    lockedCount === BOARD_SIZE * BOARD_SIZE ? "full_press" : "playing";

  return {
    seed: board.seed,
    mode,
    variant,
    difficulty: board.difficulty,
    grid: board.grid,
    initialGrid: board.grid,
    inverseMoves: board.inverseMoves,
    solutionGrid: board.solutionGrid,
    parSlides: board.parSlides,
    slidesRemaining: board.parSlides,
    slidesUsed: 0,
    score: 0,
    status,
    validWords,
    stampedWords: [],
    totalIntersections: 0,
    stampCombo: 0,
    nudgesUsed: 0,
    revealedClueKeys: [],
    baseScoreTotal: 0,
    crossBonusTotal: 0,
    comboBonusTotal: 0,
    parBonus: 0,
    history: [],
    fullPressBonus: 0,
    unusedSlidesBonus: 0,
  };
}

export function recordNudgeUsed(state: GameState): GameState {
  if (state.variant !== "standard") return state;
  return {
    ...state,
    nudgesUsed: (state.nudgesUsed ?? 0) + 1,
    score: state.score - NUDGE_SCORE_PENALTY,
  };
}

export function revealClue(state: GameState, clueKey: string): GameState {
  if (state.variant !== "standard") return state;
  const existing = state.revealedClueKeys ?? [];
  if (existing.includes(clueKey)) return state;
  const nextRevealed = [...existing, clueKey];
  return {
    ...state,
    revealedClueKeys: nextRevealed,
    validWords: findValidWords(
      state.grid,
      state.variant,
      state.solutionGrid,
      state.stampCombo,
      nextRevealed,
    ),
  };
}

export interface SlideActionResult {
  readonly state: GameState;
  readonly moved: boolean;
}

export function applySlide(
  state: GameState,
  axis: Axis,
  index: number,
  delta: number,
): SlideActionResult {
  // Golf Scoring (Par): players may slide as much as they want while playing—never hit a hard wall!
  if (state.status !== "playing") {
    return { state, moved: false };
  }

  const wrapped = skipWrapGrid(state.grid, axis, index, delta);
  if (!wrapped.moved) {
    return { state, moved: false };
  }

  const nextSlidesUsed = state.slidesUsed + 1;
  const nextSlidesRemaining = Math.max(0, state.parSlides - nextSlidesUsed);
  // Any valid slide resets the consecutive stamp combo burst counter to 0
  const nextValidWords = findValidWords(
    wrapped.grid,
    state.variant,
    state.solutionGrid,
    0,
    state.revealedClueKeys,
  );

  return {
    moved: true,
    state: {
      ...state,
      grid: wrapped.grid,
      slidesRemaining: nextSlidesRemaining,
      slidesUsed: nextSlidesUsed,
      stampCombo: 0,
      status: "playing",
      validWords: nextValidWords,
      history: [...state.history, createSnapshot(state)],
    },
  };
}

export interface StampActionResult {
  readonly state: GameState;
  readonly stamped: boolean;
  readonly reason?: string;
  readonly record?: StampedWordRecord;
}

export function stampWord(
  state: GameState,
  coords: readonly Coord[],
): StampActionResult {
  if (state.status !== "playing" && state.status !== "final_stamp") {
    return { state, stamped: false, reason: "Puzzle is already complete." };
  }

  const check = validateSelection(
    state.grid,
    coords,
    state.variant,
    state.solutionGrid,
    state.stampCombo,
    state.revealedClueKeys,
  );
  if (!check.valid) {
    return { state, stamped: false, reason: check.reason };
  }

  const { word: validWord } = check;
  const coordSet = new Set(coords.map((pt) => `${pt.r},${pt.c}`));
  const perpAxis: Axis = validWord.axis === "row" ? "col" : "row";

  let addedIntersections = 0;

  const nextGrid: Tile[][] = state.grid.map((row, r) =>
    row.map((tile, c) => {
      if (!coordSet.has(`${r},${c}`)) return tile;

      const isPerpCross = tile.locked && tile.lockedAxes.includes(perpAxis);
      if (isPerpCross) {
        addedIntersections++;
      }

      const nextAxes = tile.lockedAxes.includes(validWord.axis)
        ? tile.lockedAxes
        : [...tile.lockedAxes, validWord.axis];

      return {
        ...tile,
        locked: true,
        intersections: isPerpCross ? tile.intersections + 1 : tile.intersections,
        lockedAxes: nextAxes,
      };
    }),
  );

  const nextCombo = state.stampCombo + 1;
  const lockedCount = countLockedTiles(nextGrid);
  const nextValidWords = findValidWords(
    nextGrid,
    state.variant,
    state.solutionGrid,
    nextCombo,
    state.revealedClueKeys,
  );

  const record: StampedWordRecord = {
    word: validWord.word,
    axis: validWord.axis,
    coords: validWord.coords,
    multiplier: validWord.multiplier,
    basePoints: validWord.basePoints,
    crossStampBonus: validWord.crossStampBonus,
    comboBonus: validWord.comboBonus,
    comboCount: nextCombo,
    perpendicularCrossCount: validWord.perpendicularCrossCount,
    points: validWord.totalPoints,
    clueLabel: validWord.clueLabel,
    revealedPenalty: validWord.revealedPenalty,
  };

  let nextStatus: GameStatus = state.status;
  let parBonus = state.parBonus;
  const nextBaseScoreTotal = state.baseScoreTotal + validWord.basePoints;
  const nextCrossBonusTotal = state.crossBonusTotal + validWord.crossStampBonus;
  const nextComboBonusTotal = state.comboBonusTotal + validWord.comboBonus;
  let nextScore = state.score + validWord.totalPoints;

  if (lockedCount === BOARD_SIZE * BOARD_SIZE) {
    nextStatus = "full_press";
    parBonus = computeParBonus(state.slidesUsed, state.parSlides, true);
    nextScore += parBonus;
  } else if (state.status === "final_stamp" && nextValidWords.length === 0) {
    nextStatus = "proof_sheet";
  }

  return {
    stamped: true,
    record,
    state: {
      ...state,
      grid: nextGrid,
      score: nextScore,
      status: nextStatus,
      validWords: nextValidWords,
      stampedWords: [...state.stampedWords, record],
      totalIntersections: state.totalIntersections + addedIntersections,
      stampCombo: nextCombo,
      baseScoreTotal: nextBaseScoreTotal,
      crossBonusTotal: nextCrossBonusTotal,
      comboBonusTotal: nextComboBonusTotal,
      parBonus,
      history: [...state.history, createSnapshot(state)],
      fullPressBonus: parBonus,
      unusedSlidesBonus: 0,
    },
  };
}

export function finishProofSheet(state: GameState): GameState {
  if (state.status === "full_press" || state.status === "proof_sheet") {
    return state;
  }
  return {
    ...state,
    status: "proof_sheet",
    parBonus: 0,
    fullPressBonus: 0,
    unusedSlidesBonus: 0,
    history: [...state.history, createSnapshot(state)],
  };
}

export function undoMove(state: GameState): GameState {
  if (state.history.length === 0) {
    return state;
  }
  const previous = state.history[state.history.length - 1];
  const nextHistory = state.history.slice(0, -1);

  const extraNudgesSinceSnapshot = Math.max(
    0,
    (state.nudgesUsed ?? 0) - (previous.nudgesUsed ?? 0),
  );

  return {
    ...state,
    grid: previous.grid,
    score: previous.score - extraNudgesSinceSnapshot * NUDGE_SCORE_PENALTY,
    slidesRemaining: previous.slidesRemaining,
    slidesUsed: previous.slidesUsed,
    status: previous.status,
    stampCombo: previous.stampCombo,
    baseScoreTotal: previous.baseScoreTotal,
    crossBonusTotal: previous.crossBonusTotal,
    comboBonusTotal: previous.comboBonusTotal,
    parBonus: 0,
    validWords: findValidWords(
      previous.grid,
      state.variant,
      state.solutionGrid,
      previous.stampCombo,
      state.revealedClueKeys,
    ),
    stampedWords: previous.stampedWords,
    totalIntersections: previous.totalIntersections,
    history: nextHistory,
    fullPressBonus: 0,
    unusedSlidesBonus: 0,
  };
}

export function generateShareGrid(grid: Grid): string {
  return grid
    .map((row) =>
      row
        .map((tile) => {
          if (!tile.locked) return "⬜";
          if (tile.intersections > 0) return "🟨";
          return "⬛";
        })
        .join(""),
    )
    .join("\n");
}

export function generateShareText(state: GameState): string {
  const locked = countLockedTiles(state.grid);
  const variantLabel = state.variant === "impossible" ? "Impossible" : "Standard";
  const label =
    state.mode === "daily"
      ? `Daily ${variantLabel} ${state.seed}`
      : `Practice ${variantLabel} #${state.seed}`;
  const medal = computeGolfMedal(state.slidesUsed, state.parSlides);
  const medalLabel =
    medal === "gold" ? "Gold Stamp" : medal === "silver" ? "Silver Stamp" : "Bronze Stamp";
  const headline =
    state.status === "full_press"
      ? `Letterpress Lock — ${label} (${medalLabel}!)`
      : `Letterpress Lock — ${label}`;
  const stats = `${locked}/25 locked • ${state.slidesUsed} slides (Par ${state.parSlides}) • ${state.score} pts`;
  return `${headline}\n${stats}\n\n${generateShareGrid(state.grid)}`;
}
