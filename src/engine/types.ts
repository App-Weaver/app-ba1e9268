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

export type GameVariant = "standard" | "impossible";

export type GolfMedal = "gold" | "silver" | "bronze";

export type PracticeDifficulty = "apprentice" | "journeyman" | "master";

export interface DifficultyPreset {
  readonly id: PracticeDifficulty;
  readonly label: string;
  readonly scrambleMin: number;
  readonly scrambleMax: number;
  readonly parSlides: number;
  readonly description: string;
}

export const DIFFICULTY_PRESETS: Readonly<Record<PracticeDifficulty, DifficultyPreset>> = {
  apprentice: {
    id: "apprentice",
    label: "Apprentice",
    scrambleMin: 4,
    scrambleMax: 4,
    parSlides: 12,
    description: "4-move scramble · 5 Riveted anchors · Par 3× optimal",
  },
  journeyman: {
    id: "journeyman",
    label: "Journeyman",
    scrambleMin: 5,
    scrambleMax: 7,
    parSlides: 18,
    description: "5–7 move scramble · 3–5 Riveted anchors · Par 3× optimal",
  },
  master: {
    id: "master",
    label: "Master",
    scrambleMin: 8,
    scrambleMax: 10,
    parSlides: 27,
    description: "8–10 move scramble · Un-riveted · Par 3× optimal",
  },
};

export interface SolutionClue {
  readonly direction: "across" | "down";
  readonly index: number;
  readonly word: string;
  readonly definition: string;
}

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
  readonly crossStampBonus: number;
  readonly comboBonus: number;
  readonly totalPoints: number;
  readonly clueLabel?: string;
  readonly revealedPenalty?: boolean;
}

export interface StampedWordRecord {
  readonly word: string;
  readonly axis: Axis;
  readonly coords: readonly Coord[];
  readonly multiplier: number;
  readonly basePoints: number;
  readonly crossStampBonus: number;
  readonly comboBonus: number;
  readonly comboCount: number;
  readonly perpendicularCrossCount: number;
  readonly points: number;
  readonly clueLabel?: string;
  readonly revealedPenalty?: boolean;
  readonly bonusSlideAwarded?: boolean;
}

export interface NudgeHint {
  readonly axis: Axis;
  readonly index: number;
  readonly delta: number;
  readonly word: string;
  readonly clueLabel?: string;
  readonly completesClue?: boolean;
}

export interface HistorySnapshot {
  readonly grid: Grid;
  readonly score: number;
  readonly slidesRemaining: number;
  readonly slidesUsed: number;
  readonly status: GameStatus;
  readonly stampedWords: readonly StampedWordRecord[];
  readonly totalIntersections: number;
  readonly stampCombo: number;
  readonly baseScoreTotal: number;
  readonly crossBonusTotal: number;
  readonly comboBonusTotal: number;
  readonly nudgesUsed?: number;
}

export interface GameState {
  readonly seed: string;
  readonly mode: "daily" | "practice";
  readonly variant: GameVariant;
  readonly difficulty?: PracticeDifficulty;
  readonly grid: Grid;
  readonly initialGrid: Grid;
  readonly inverseMoves: readonly SlideMove[];
  readonly solutionGrid: readonly (readonly string[])[];
  readonly parSlides: number;
  readonly slidesRemaining: number;
  readonly slidesUsed: number;
  readonly score: number;
  readonly status: GameStatus;
  readonly validWords: readonly ValidWord[];
  readonly stampedWords: readonly StampedWordRecord[];
  readonly totalIntersections: number;
  readonly stampCombo: number;
  readonly nudgesUsed: number;
  readonly revealedClueKeys?: readonly string[];
  readonly baseScoreTotal: number;
  readonly crossBonusTotal: number;
  readonly comboBonusTotal: number;
  readonly parBonus: number;
  readonly history: readonly HistorySnapshot[];
  readonly fullPressBonus: number;
  readonly unusedSlidesBonus: number;
}

export interface GeneratedBoard {
  readonly seed: string;
  readonly variant?: GameVariant;
  readonly difficulty?: PracticeDifficulty;
  readonly grid: Grid;
  readonly solutionGrid: readonly (readonly string[])[];
  readonly parSlides: number;
  readonly scrambleMoves: readonly SlideMove[];
  readonly inverseMoves: readonly SlideMove[];
}

export const BOARD_SIZE = 5;
export const DEFAULT_PAR_SLIDES = 15;
export const MAX_STANDARD_NUDGES = 2;
export const NUDGE_SCORE_PENALTY = 50;
export const PAR_BONUS_AT_PAR = 500;
export const PAR_BONUS_PER_SLIDE = 100;
export const PAR_BONUS_MAX = 1000;
export const COMBO_STAMP_BONUS = 100;
export const CROSS_STAMP_BONUSES = [0, 50, 150, 300, 500, 750] as const;
export const FULL_PRESS_BONUS = 500;
export const UNUSED_SLIDE_BONUS = 100;
