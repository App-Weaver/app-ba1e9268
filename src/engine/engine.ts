import { skipWrapGrid } from "./skipWrap";
import {
  BOARD_SIZE,
  FULL_PRESS_BONUS,
  UNUSED_SLIDE_BONUS,
  type Axis,
  type Coord,
  type GameState,
  type GameStatus,
  type GeneratedBoard,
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

function createSnapshot(state: GameState): HistorySnapshot {
  return {
    grid: state.grid,
    score: state.score,
    slidesRemaining: state.slidesRemaining,
    slidesUsed: state.slidesUsed,
    status: state.status,
    stampedWords: state.stampedWords,
    totalIntersections: state.totalIntersections,
  };
}

export function createGameState(
  board: GeneratedBoard,
  mode: "daily" | "practice" = "daily",
): GameState {
  const validWords = findValidWords(board.grid);
  const lockedCount = countLockedTiles(board.grid);
  const status =
    lockedCount === BOARD_SIZE * BOARD_SIZE
      ? "full_press"
      : board.parSlides <= 0
        ? validWords.length > 0
          ? "final_stamp"
          : "proof_sheet"
        : "playing";

  return {
    seed: board.seed,
    mode,
    grid: board.grid,
    solutionGrid: board.solutionGrid,
    parSlides: board.parSlides,
    slidesRemaining: board.parSlides,
    slidesUsed: 0,
    score: 0,
    status,
    validWords,
    stampedWords: [],
    totalIntersections: 0,
    history: [],
    fullPressBonus: 0,
    unusedSlidesBonus: 0,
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
  if (state.status !== "playing" || state.slidesRemaining <= 0) {
    return { state, moved: false };
  }

  const wrapped = skipWrapGrid(state.grid, axis, index, delta);
  if (!wrapped.moved) {
    return { state, moved: false };
  }

  const nextSlidesRemaining = state.slidesRemaining - 1;
  const nextValidWords = findValidWords(wrapped.grid);
  const nextStatus =
    nextSlidesRemaining === 0
      ? nextValidWords.length > 0
        ? "final_stamp"
        : "proof_sheet"
      : "playing";

  return {
    moved: true,
    state: {
      ...state,
      grid: wrapped.grid,
      slidesRemaining: nextSlidesRemaining,
      slidesUsed: state.slidesUsed + 1,
      status: nextStatus,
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

  const check = validateSelection(state.grid, coords);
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

  const lockedCount = countLockedTiles(nextGrid);
  const nextValidWords = findValidWords(nextGrid);

  // Reward players with +1 bonus slide for stamping a 5-letter word or brass cross-lock while playing
  const earnsBonusSlide =
    state.status === "playing" &&
    lockedCount < BOARD_SIZE * BOARD_SIZE &&
    (validWord.word.length >= 5 || validWord.multiplier >= 2);

  const record: StampedWordRecord = {
    word: validWord.word,
    axis: validWord.axis,
    coords: validWord.coords,
    multiplier: validWord.multiplier,
    points: validWord.totalPoints,
    bonusSlideAwarded: earnsBonusSlide,
  };

  let nextStatus: GameStatus = state.status;
  let fullPressBonus = state.fullPressBonus;
  let unusedSlidesBonus = state.unusedSlidesBonus;
  let nextScore = state.score + validWord.totalPoints;
  const nextSlidesRemaining = earnsBonusSlide ? state.slidesRemaining + 1 : state.slidesRemaining;

  if (lockedCount === BOARD_SIZE * BOARD_SIZE) {
    nextStatus = "full_press";
    fullPressBonus = FULL_PRESS_BONUS;
    unusedSlidesBonus = state.slidesRemaining * UNUSED_SLIDE_BONUS;
    nextScore += fullPressBonus + unusedSlidesBonus;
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
      slidesRemaining: nextSlidesRemaining,
      status: nextStatus,
      validWords: nextValidWords,
      stampedWords: [...state.stampedWords, record],
      totalIntersections: state.totalIntersections + addedIntersections,
      history: [...state.history, createSnapshot(state)],
      fullPressBonus,
      unusedSlidesBonus,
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
    history: [...state.history, createSnapshot(state)],
  };
}

export function undoMove(state: GameState): GameState {
  if (state.history.length === 0) {
    return state;
  }
  const previous = state.history[state.history.length - 1];
  const nextHistory = state.history.slice(0, -1);

  return {
    ...state,
    grid: previous.grid,
    score: previous.score,
    slidesRemaining: previous.slidesRemaining,
    slidesUsed: previous.slidesUsed,
    status: previous.status,
    validWords: findValidWords(previous.grid),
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
  const label = state.mode === "daily" ? `Daily Press ${state.seed}` : `Practice #${state.seed}`;
  const headline =
    state.status === "full_press"
      ? `Letterpress Lock — ${label} (Full Press!)`
      : `Letterpress Lock — ${label}`;
  const stats = `${locked}/25 locked • ${state.slidesRemaining}/${state.parSlides} slides left • ${state.score} pts`;
  return `${headline}\n${stats}\n\n${generateShareGrid(state.grid)}`;
}
