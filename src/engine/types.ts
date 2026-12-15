export type Axis = "row" | "col";

export interface Coord {
  readonly r: number;
  readonly c: number;
}

export interface Tile {
  readonly id: string;
  readonly letter: string;
  readonly locked: boolean;
  readonly riveted?: boolean;
  readonly intersections: number;
  readonly lockedAxes: readonly Axis[];
}

export type Grid = readonly (readonly Tile[])[];

export type GameStatus = "playing" | "final_stamp" | "full_press" | "proof_sheet";

export type GolfMedal = "gold" | "silver" | "bronze";

export interface SlideMove {
  readonly axis: Axis;
  readonly index: number;
  readonly delta: number;
}

export interface ValidWord {
  readonly word: string;
  readonly axis: Axis;
  readonly coords: readonly Coord[];
  readonly unlockedCount: number;
  readonly perpendicularCrossCount: number;
  readonly multiplier: number;
  readonly basePoints: number;
  readonly totalPoints: number;
}

export interface StampedWordRecord {
  readonly word: string;
  readonly axis: Axis;
  readonly coords: readonly Coord[];
  readonly multiplier: number;
  readonly points: number;
  readonly bonusSlideAwarded?: boolean;
}

export interface NudgeHint {
  readonly axis: Axis;
  readonly index: number;
  readonly delta: number;
  readonly word: string;
}

export interface HistorySnapshot {
  readonly grid: Grid;
  readonly score: number;
  readonly slidesRemaining: number;
  readonly slidesUsed: number;
  readonly status: GameStatus;
  readonly stampedWords: readonly StampedWordRecord[];
  readonly totalIntersections: number;
}

export interface GameState {
  readonly seed: string;
  readonly mode: "daily" | "practice";
  readonly grid: Grid;
  readonly solutionGrid: readonly (readonly string[])[];
  readonly parSlides: number;
  readonly slidesRemaining: number;
  readonly slidesUsed: number;
  readonly score: number;
  readonly status: GameStatus;
  readonly validWords: readonly ValidWord[];
  readonly stampedWords: readonly StampedWordRecord[];
  readonly totalIntersections: number;
  readonly history: readonly HistorySnapshot[];
  readonly fullPressBonus: number;
  readonly unusedSlidesBonus: number;
}

export interface GeneratedBoard {
  readonly seed: string;
  readonly grid: Grid;
  readonly solutionGrid: readonly (readonly string[])[];
  readonly parSlides: number;
  readonly scrambleMoves: readonly SlideMove[];
  readonly inverseMoves: readonly SlideMove[];
}

export const BOARD_SIZE = 5;
export const DEFAULT_PAR_SLIDES = 15;
export const FULL_PRESS_BONUS = 500;
export const UNUSED_SLIDE_BONUS = 40;
