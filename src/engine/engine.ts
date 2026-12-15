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
): GameState {
  const validWords = findValidWords(board.grid);
  const lockedCount = countLockedTiles(board.grid);
  const status: GameStatus =
    lockedCount === BOARD_SIZE * BOARD_SIZE ? "full_press" : "playing";

  return {
    seed: board.seed,
    mode,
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
  const nextValidWords = findValidWords(wrapped.grid);

  return {
    moved: true,
    state: {
      ...state,
      grid: wrapped.grid,
      slidesRemaining: nextSlidesRemaining,
      slidesUsed: nextSlidesUsed,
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

  const record: StampedWordRecord = {
    word: validWord.word,
    axis: validWord.axis,
    coords: validWord.coords,
    multiplier: validWord.multiplier,
    points: validWord.totalPoints,
  };

  let nextStatus: GameStatus = state.status;
  let fullPressBonus = state.fullPressBonus;
  let unusedSlidesBonus = state.unusedSlidesBonus;
  let nextScore = state.score + validWord.totalPoints;

  if (lockedCount === BOARD_SIZE * BOARD_SIZE) {
    nextStatus = "full_press";
    fullPressBonus = FULL_PRESS_BONUS;
    unusedSlidesBonus = Math.max(0, state.parSlides - state.slidesUsed) * UNUSED_SLIDE_BONUS;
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
