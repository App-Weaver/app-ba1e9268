import { isValidDictionaryWord } from "@/data/dictionary";
import { skipWrapGrid } from "./skipWrap";
import {
  BOARD_SIZE,
  type Axis,
  type Coord,
  type Grid,
  type NudgeHint,
  type Tile,
  type ValidWord,
} from "./types";

export function computeIntersectionMultiplier(perpendicularCrossCount: number): number {
  if (perpendicularCrossCount >= 2) return 3;
  if (perpendicularCrossCount === 1) return 2;
  return 1;
}

export function computeBasePoints(wordLength: number): number {
  if (wordLength >= 5) return 100;
  if (wordLength === 4) return 60;
  if (wordLength === 3) return 30;
  return 15;
}

function buildValidWord(grid: Grid, axis: Axis, coords: readonly Coord[]): ValidWord {
  const perpAxis: Axis = axis === "row" ? "col" : "row";
  let word = "";
  let unlockedCount = 0;
  let perpendicularCrossCount = 0;

  for (const { r, c } of coords) {
    const tile: Tile = grid[r][c];
    word += tile.letter;
    if (!tile.locked) {
      unlockedCount++;
    } else if (tile.lockedAxes.includes(perpAxis)) {
      perpendicularCrossCount++;
    }
  }

  const multiplier = computeIntersectionMultiplier(perpendicularCrossCount);
  const basePoints = computeBasePoints(word.length);
  const totalPoints = basePoints * multiplier;

  return {
    word,
    axis,
    coords,
    unlockedCount,
    perpendicularCrossCount,
    multiplier,
    basePoints,
    totalPoints,
  };
}

/**
 * Finds all currently formed valid 2-5 letter words (left-to-right or top-to-bottom)
 * that contain at least 1 unlocked tile.
 */
export function findValidWords(grid: Grid): ValidWord[] {
  const results: ValidWord[] = [];

  // Horizontal (left-to-right)
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let start = 0; start <= BOARD_SIZE - 2; start++) {
      for (let len = 2; len <= BOARD_SIZE - start; len++) {
        let word = "";
        let hasUnlocked = false;
        const coords: Coord[] = [];
        for (let k = 0; k < len; k++) {
          const tile = grid[r][start + k];
          word += tile.letter;
          if (!tile.locked) hasUnlocked = true;
          coords.push({ r, c: start + k });
        }
        if (hasUnlocked && isValidDictionaryWord(word)) {
          results.push(buildValidWord(grid, "row", coords));
        }
      }
    }
  }

  // Vertical (top-to-bottom)
  for (let c = 0; c < BOARD_SIZE; c++) {
    for (let start = 0; start <= BOARD_SIZE - 2; start++) {
      for (let len = 2; len <= BOARD_SIZE - start; len++) {
        let word = "";
        let hasUnlocked = false;
        const coords: Coord[] = [];
        for (let k = 0; k < len; k++) {
          const tile = grid[start + k][c];
          word += tile.letter;
          if (!tile.locked) hasUnlocked = true;
          coords.push({ r: start + k, c });
        }
        if (hasUnlocked && isValidDictionaryWord(word)) {
          results.push(buildValidWord(grid, "col", coords));
        }
      }
    }
  }

  // Prefer higher total points, then longer words, then reading order
  results.sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    if (b.word.length !== a.word.length) return b.word.length - a.word.length;
    if (a.coords[0].r !== b.coords[0].r) return a.coords[0].r - b.coords[0].r;
    if (a.coords[0].c !== b.coords[0].c) return a.coords[0].c - b.coords[0].c;
    return a.axis.localeCompare(b.axis);
  });

  return results;
}

export type ValidationResult =
  | { readonly valid: true; readonly word: ValidWord }
  | { readonly valid: false; readonly reason: string };

/**
 * Validates a manual tile selection for stamping.
 * Rejects <2 or >5 letters, diagonals, reverse order, non-contiguous paths,
 * non-dictionary words, and already 100% locked words.
 */
export function validateSelection(grid: Grid, coords: readonly Coord[]): ValidationResult {
  if (coords.length < 2 || coords.length > 5) {
    return { valid: false, reason: "Select 2 to 5 contiguous tiles." };
  }

  for (const { r, c } of coords) {
    if (
      !Number.isInteger(r) ||
      !Number.isInteger(c) ||
      r < 0 ||
      r >= BOARD_SIZE ||
      c < 0 ||
      c >= BOARD_SIZE
    ) {
      return { valid: false, reason: "Selection out of bounds." };
    }
  }

  const sameRow = coords.every((pt) => pt.r === coords[0].r);
  const sameCol = coords.every((pt) => pt.c === coords[0].c);

  if (!sameRow && !sameCol) {
    return { valid: false, reason: "Words must lie in a straight row or column." };
  }

  let axis: Axis;
  if (sameRow) {
    axis = "row";
    for (let i = 1; i < coords.length; i++) {
      if (coords[i].c !== coords[i - 1].c + 1) {
        return { valid: false, reason: "Horizontal words must read strictly left-to-right." };
      }
    }
  } else {
    axis = "col";
    for (let i = 1; i < coords.length; i++) {
      if (coords[i].r !== coords[i - 1].r + 1) {
        return { valid: false, reason: "Vertical words must read strictly top-to-bottom." };
      }
    }
  }

  const candidate = buildValidWord(grid, axis, coords);
  if (!isValidDictionaryWord(candidate.word)) {
    return { valid: false, reason: `"${candidate.word}" is not in the dictionary.` };
  }

  if (candidate.unlockedCount === 0) {
    return { valid: false, reason: `"${candidate.word}" is already locked.` };
  }

  return { valid: true, word: candidate };
}

/**
 * Finds the best single Skip-Wrap slide that aligns a new valid word on the board.
 * Prefers 1-tile shifts and longer / higher-scoring words so players can spot moves easily.
 */
export function findBestNudge(grid: Grid): NudgeHint | null {
  const existingKeys = new Set(
    findValidWords(grid).map(
      (w) => `${w.word}:${w.axis}:${w.coords[0].r},${w.coords[0].c}`,
    ),
  );

  let best: (NudgeHint & { rank: number }) | null = null;
  const axes: readonly Axis[] = ["row", "col"];
  const deltas = [1, -1, 2, -2] as const;

  for (const axis of axes) {
    for (let index = 0; index < BOARD_SIZE; index++) {
      for (const delta of deltas) {
        const res = skipWrapGrid(grid, axis, index, delta);
        if (!res.moved) continue;
        const candidates = findValidWords(res.grid);
        for (const cand of candidates) {
          const key = `${cand.word}:${cand.axis}:${cand.coords[0].r},${cand.coords[0].c}`;
          if (existingKeys.has(key)) continue;
          const singleStepBonus = Math.abs(delta) === 1 ? 60 : 0;
          const rank = cand.totalPoints + cand.unlockedCount * 15 + singleStepBonus;
          if (!best || rank > best.rank) {
            best = { axis, index, delta, word: cand.word, rank };
          }
        }
      }
    }
  }

  if (!best) return null;
  return {
    axis: best.axis,
    index: best.index,
    delta: best.delta,
    word: best.word,
  };
}
