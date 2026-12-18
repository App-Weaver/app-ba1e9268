import { isValidDictionaryWord } from "@/data/dictionary";
import { skipWrapGrid } from "./skipWrap";
import {
  BOARD_SIZE,
  COMBO_STAMP_BONUS,
  CROSS_STAMP_BONUSES,
  type Axis,
  type Coord,
  type GameVariant,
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

export function computeCrossStampBonus(perpendicularCrossCount: number): number {
  const idx = Math.min(CROSS_STAMP_BONUSES.length - 1, Math.max(0, perpendicularCrossCount));
  return CROSS_STAMP_BONUSES[idx];
}

export function computeComboBonus(currentCombo: number): number {
  return currentCombo >= 1 ? COMBO_STAMP_BONUS : 0;
}

export function computeBasePoints(
  wordLength: number,
  variant: GameVariant = "impossible",
): number {
  if (variant === "standard") return 100;
  if (wordLength >= 5) return 400;
  if (wordLength === 4) return 200;
  if (wordLength === 3) return 100;
  return 0;
}

function clueLabelToKey(clueLabel?: string): string | null {
  if (!clueLabel) return null;
  const match = /^(\d+)([AD])$/.exec(clueLabel);
  if (!match) return null;
  return `${match[2] === "A" ? "across" : "down"}-${match[1]}`;
}

function buildValidWord(
  grid: Grid,
  axis: Axis,
  coords: readonly Coord[],
  variant: GameVariant = "impossible",
  stampCombo = 0,
  clueLabel?: string,
  revealedClueKeys?: readonly string[],
): ValidWord {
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

  const clueKey = clueLabelToKey(clueLabel);
  const revealedPenalty = Boolean(
    variant === "standard" && clueKey && revealedClueKeys?.includes(clueKey),
  );

  const multiplier = computeIntersectionMultiplier(perpendicularCrossCount);
  const basePoints = revealedPenalty ? 0 : computeBasePoints(word.length, variant);
  const crossStampBonus = revealedPenalty ? 0 : computeCrossStampBonus(perpendicularCrossCount);
  const comboBonus = revealedPenalty ? 0 : computeComboBonus(stampCombo);
  const totalPoints = basePoints + crossStampBonus + comboBonus;

  return {
    word,
    axis,
    coords,
    unlockedCount,
    perpendicularCrossCount,
    multiplier,
    basePoints,
    crossStampBonus,
    comboBonus,
    totalPoints,
    clueLabel,
    revealedPenalty,
  };
}

/**
 * Finds all currently stampable words on the board:
 * - In Standard mode (with solutionGrid): ONLY unsolved clue words aligned on their exact row/col track.
 * - In Impossible mode: any valid 3-5 letter horizontal (L->R) or vertical (T->B) dictionary word
 *   containing at least 1 unlocked tile.
 */
export function findValidWords(
  grid: Grid,
  variant: GameVariant = "impossible",
  solutionGrid?: readonly (readonly string[])[],
  stampCombo = 0,
  revealedClueKeys?: readonly string[],
): ValidWord[] {
  const results: ValidWord[] = [];

  if (variant === "standard" && solutionGrid && solutionGrid.length === BOARD_SIZE) {
    const targets = getSolutionTargets(solutionGrid);
    for (const target of targets) {
      let matches = true;
      let hasUnlocked = false;
      for (let i = 0; i < BOARD_SIZE; i++) {
        const { r, c } = target.coords[i];
        const tile = grid[r][c];
        if (tile.letter !== target.word[i]) {
          matches = false;
          break;
        }
        if (!tile.locked) hasUnlocked = true;
      }
      if (matches && hasUnlocked) {
        results.push(
          buildValidWord(
            grid,
            target.axis,
            target.coords,
            "standard",
            stampCombo,
            target.clueLabel,
            revealedClueKeys,
          ),
        );
      }
    }
  } else {
    // Horizontal (left-to-right), 3 to 5 letters
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let start = 0; start <= BOARD_SIZE - 3; start++) {
        for (let len = 3; len <= BOARD_SIZE - start; len++) {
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
            results.push(buildValidWord(grid, "row", coords, variant, stampCombo));
          }
        }
      }
    }

    // Vertical (top-to-bottom), 3 to 5 letters
    for (let c = 0; c < BOARD_SIZE; c++) {
      for (let start = 0; start <= BOARD_SIZE - 3; start++) {
        for (let len = 3; len <= BOARD_SIZE - start; len++) {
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
            results.push(buildValidWord(grid, "col", coords, variant, stampCombo));
          }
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
 * - In Standard mode: requires exact-track match against an unsolved clue's word, axis, and row/col.
 * - In Impossible mode: accepts any contiguous 3-5 letter L->R or T->B dictionary word with >= 1 unlocked tile.
 */
export function validateSelection(
  grid: Grid,
  coords: readonly Coord[],
  variant: GameVariant = "impossible",
  solutionGrid?: readonly (readonly string[])[],
  stampCombo = 0,
  revealedClueKeys?: readonly string[],
): ValidationResult {
  if (coords.length < 3 || coords.length > 5) {
    return { valid: false, reason: "Select 3 to 5 contiguous tiles." };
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

  if (variant === "standard" && solutionGrid && solutionGrid.length === BOARD_SIZE) {
    const laneIndex = axis === "row" ? coords[0].r : coords[0].c;
    const targets = getSolutionTargets(solutionGrid);
    const matchingTarget = targets.find(
      (t) =>
        t.axis === axis &&
        t.index === laneIndex &&
        coords.length === BOARD_SIZE &&
        coords[0].r === t.coords[0].r &&
        coords[0].c === t.coords[0].c,
    );

    const candidate = buildValidWord(
      grid,
      axis,
      coords,
      "standard",
      stampCombo,
      matchingTarget?.clueLabel,
      revealedClueKeys,
    );

    if (!matchingTarget || candidate.word !== matchingTarget.word) {
      return {
        valid: false,
        reason: "Standard mode only locks words matching a clue on its exact row or column.",
      };
    }

    if (candidate.unlockedCount === 0) {
      return { valid: false, reason: `"${candidate.word}" is already locked.` };
    }

    return { valid: true, word: candidate };
  }

  const candidate = buildValidWord(grid, axis, coords, variant, stampCombo);
  if (!isValidDictionaryWord(candidate.word)) {
    return { valid: false, reason: `"${candidate.word}" is not in the dictionary.` };
  }

  if (candidate.unlockedCount === 0) {
    return { valid: false, reason: `"${candidate.word}" is already locked.` };
  }

  return { valid: true, word: candidate };
}

export interface SolutionWordTarget {
  readonly clueLabel: string;
  readonly axis: Axis;
  readonly index: number;
  readonly word: string;
  readonly coords: readonly Coord[];
}

function getSolutionTargets(solutionGrid?: readonly (readonly string[])[]): SolutionWordTarget[] {
  if (!solutionGrid || solutionGrid.length !== BOARD_SIZE) return [];
  const targets: SolutionWordTarget[] = [];

  for (let r = 0; r < BOARD_SIZE; r++) {
    const word = solutionGrid[r]?.join("") ?? "";
    if (word.length === BOARD_SIZE && isValidDictionaryWord(word)) {
      targets.push({
        clueLabel: `${r + 1}A`,
        axis: "row",
        index: r,
        word,
        coords: Array.from({ length: BOARD_SIZE }, (_, c) => ({ r, c })),
      });
    }
  }

  for (let c = 0; c < BOARD_SIZE; c++) {
    const word = solutionGrid.map((row) => row[c] ?? "").join("");
    if (word.length === BOARD_SIZE && isValidDictionaryWord(word)) {
      targets.push({
        clueLabel: `${c + 1}D`,
        axis: "col",
        index: c,
        word,
        coords: Array.from({ length: BOARD_SIZE }, (_, r) => ({ r, c })),
      });
    }
  }

  return targets;
}

/**
 * Checks whether any intended solution word (whose definition is shown in the Definitions panel)
 * is already aligned at its target row or column with at least 1 unlocked tile ready to stamp.
 */
export function findAlignedSolutionWord(
  grid: Grid,
  solutionGrid?: readonly (readonly string[])[],
  stampCombo = 0,
): { word: ValidWord; clueLabel: string } | null {
  const targets = getSolutionTargets(solutionGrid);
  for (const target of targets) {
    let matches = true;
    let hasUnlocked = false;
    for (let i = 0; i < BOARD_SIZE; i++) {
      const { r, c } = target.coords[i];
      const tile = grid[r][c];
      if (tile.letter !== target.word[i]) {
        matches = false;
        break;
      }
      if (!tile.locked) hasUnlocked = true;
    }
    if (matches && hasUnlocked) {
      return {
        word: buildValidWord(grid, target.axis, target.coords, "standard", stampCombo, target.clueLabel),
        clueLabel: target.clueLabel,
      };
    }
  }
  return null;
}

function countSolutionMatches(grid: Grid, solutionGrid: readonly (readonly string[])[]): number {
  let count = 0;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (grid[r][c].letter === solutionGrid[r][c]) {
        count++;
      }
    }
  }
  return count;
}

/**
 * Finds the best single Skip-Wrap slide that helps the player form the intended solution words
 * whose definitions are shown in the Definitions panel:
 * 1. First prefers any 1-slide move that completes an intended solution word (1A-5A / 1D-5D).
 * 2. Next prefers the slide that moves the most unlocked tiles into their intended solution positions.
 * 3. Falls back to general dictionary word alignment if no solution grid is supplied.
 */
export function findBestNudge(
  grid: Grid,
  solutionGrid?: readonly (readonly string[])[],
): NudgeHint | null {
  const axes: readonly Axis[] = ["row", "col"];
  const deltas = [1, -1, 2, -2] as const;
  const targets = getSolutionTargets(solutionGrid);

  if (targets.length > 0 && solutionGrid) {
    // 1. Look for a slide that immediately aligns a defined solution word
    const alreadyAligned = new Set<string>();
    for (const target of targets) {
      if (target.coords.every((pt, i) => grid[pt.r][pt.c].letter === target.word[i])) {
        alreadyAligned.add(target.clueLabel);
      }
    }

    let bestComplete: (NudgeHint & { rank: number }) | null = null;
    const baseMatches = countSolutionMatches(grid, solutionGrid);
    let bestProgress: (NudgeHint & { rank: number }) | null = null;

    for (const axis of axes) {
      for (let index = 0; index < BOARD_SIZE; index++) {
        for (const delta of deltas) {
          const res = skipWrapGrid(grid, axis, index, delta);
          if (!res.moved) continue;
          const singleStepBonus = Math.abs(delta) === 1 ? 40 : 0;

          // Check if this slide completes any defined solution word
          for (const target of targets) {
            if (alreadyAligned.has(target.clueLabel)) continue;
            let matches = true;
            let unlockedInTarget = 0;
            for (let i = 0; i < BOARD_SIZE; i++) {
              const { r, c } = target.coords[i];
              const tile = res.grid[r][c];
              if (tile.letter !== target.word[i]) {
                matches = false;
                break;
              }
              if (!tile.locked) unlockedInTarget++;
            }
            if (matches && unlockedInTarget > 0) {
              const rank = 500 + unlockedInTarget * 25 + singleStepBonus;
              if (!bestComplete || rank > bestComplete.rank) {
                bestComplete = {
                  axis,
                  index,
                  delta,
                  word: target.word,
                  clueLabel: target.clueLabel,
                  completesClue: true,
                  rank,
                };
              }
            }
          }

          // Track slides that move unlocked tiles closer to defined solution words
          const nextMatches = countSolutionMatches(res.grid, solutionGrid);
          const gain = nextMatches - baseMatches;
          if (gain > 0) {
            // Find the incomplete defined word that gained the most matched letters
            let topTarget = targets[0];
            let topTargetScore = -1;
            for (const target of targets) {
              let before = 0;
              let after = 0;
              let unlocked = 0;
              for (let i = 0; i < BOARD_SIZE; i++) {
                const { r, c } = target.coords[i];
                if (grid[r][c].letter === target.word[i]) before++;
                if (res.grid[r][c].letter === target.word[i]) after++;
                if (!res.grid[r][c].locked) unlocked++;
              }
              if (unlocked === 0 || after <= before) continue;
              const score = (after - before) * 20 + after * 5;
              if (score > topTargetScore) {
                topTargetScore = score;
                topTarget = target;
              }
            }

            const rank = gain * 50 + Math.max(0, topTargetScore) + singleStepBonus;
            if (!bestProgress || rank > bestProgress.rank) {
              bestProgress = {
                axis,
                index,
                delta,
                word: topTarget.word,
                clueLabel: topTarget.clueLabel,
                completesClue: false,
                rank,
              };
            }
          }
        }
      }
    }

    if (bestComplete) {
      return {
        axis: bestComplete.axis,
        index: bestComplete.index,
        delta: bestComplete.delta,
        word: bestComplete.word,
        clueLabel: bestComplete.clueLabel,
        completesClue: true,
      };
    }

    if (bestProgress) {
      return {
        axis: bestProgress.axis,
        index: bestProgress.index,
        delta: bestProgress.delta,
        word: bestProgress.word,
        clueLabel: bestProgress.clueLabel,
        completesClue: false,
      };
    }
  }

  // General fallback: find any 1-slide alignment of a valid dictionary word
  const existingKeys = new Set(
    findValidWords(grid).map(
      (w) => `${w.word}:${w.axis}:${w.coords[0].r},${w.coords[0].c}`,
    ),
  );

  let best: (NudgeHint & { rank: number }) | null = null;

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
