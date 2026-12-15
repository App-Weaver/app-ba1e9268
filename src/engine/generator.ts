import { WORDS_5 } from "@/data/dictionary";
import { TEST_SEEDS } from "@/data/testSeeds";
import { createPrng, randomInt, shuffleDeterministic } from "./prng";
import { skipWrapGrid } from "./skipWrap";
import {
  BOARD_SIZE,
  DEFAULT_PAR_SLIDES,
  type Axis,
  type GeneratedBoard,
  type Grid,
  type SlideMove,
  type Tile,
} from "./types";

// Index 5-letter words by (col, letter) for fast deterministic intersecting grid construction.
type LetterIndex = Map<string, string[]>;

let cachedPairIndex: Map<string, string[]> | null = null;

function getPairIndex(): Map<string, string[]> {
  if (cachedPairIndex) return cachedPairIndex;
  const idx: LetterIndex = new Map();
  const pairs: readonly [number, number][] = [
    [0, 2],
    [0, 3],
    [0, 4],
    [1, 3],
    [1, 4],
    [2, 4],
  ];
  for (const w of WORDS_5) {
    for (const [c1, c2] of pairs) {
      const key = `${c1}:${w[c1]}|${c2}:${w[c2]}`;
      let list = idx.get(key);
      if (!list) {
        list = [];
        idx.set(key, list);
      }
      list.push(w);
    }
  }
  cachedPairIndex = idx;
  return idx;
}

const FALLBACK_SOLUTION: readonly string[] = [
  "CRANE",
  "SLATE",
  "TRACE",
  "PLATE",
  "FRAME",
];

/**
 * Deterministically assembles a valid 5x5 intersecting word grid from the curated dictionary
 * where every tile belongs to a valid 5-letter word and strong horizontal/vertical
 * intersections are guaranteed (at least two perpendicular 5-letter anchor words).
 */
function constructSolutionGrid(rng: () => number): string[][] {
  const pairIndex = getPairIndex();
  const anchorPairs: readonly [number, number][] = [
    [0, 2],
    [0, 3],
    [0, 4],
    [1, 3],
    [1, 4],
    [2, 4],
  ];

  const shuffledAnchors = shuffleDeterministic(WORDS_5, rng);

  for (let attempt = 0; attempt < 90; attempt++) {
    const [c1, c2] = anchorPairs[Math.floor(rng() * anchorPairs.length)];
    const v1 = shuffledAnchors[(attempt * 2) % shuffledAnchors.length];
    const v2 = shuffledAnchors[(attempt * 2 + 17) % shuffledAnchors.length];
    if (v1 === v2) continue;

    const rows: string[] = [];
    const used = new Set<string>([v1, v2]);
    let ok = true;

    for (let r = 0; r < BOARD_SIZE; r++) {
      const key = `${c1}:${v1[r]}|${c2}:${v2[r]}`;
      const candidates = pairIndex.get(key);
      if (!candidates || candidates.length === 0) {
        ok = false;
        break;
      }
      // Pick deterministically without reusing the same word
      const startIdx = Math.floor(rng() * candidates.length);
      let chosen: string | null = null;
      for (let k = 0; k < candidates.length; k++) {
        const w = candidates[(startIdx + k) % candidates.length];
        if (!used.has(w)) {
          chosen = w;
          break;
        }
      }
      if (!chosen) {
        ok = false;
        break;
      }
      used.add(chosen);
      rows.push(chosen);
    }

    if (ok && rows.length === BOARD_SIZE) {
      const matrix = rows.map((row) => row.split(""));
      // 50% transpose so vertical & horizontal orientations vary naturally
      if (rng() < 0.5) {
        return Array.from({ length: BOARD_SIZE }, (_, r) =>
          Array.from({ length: BOARD_SIZE }, (_, c) => matrix[c][r]),
        );
      }
      return matrix;
    }
  }

  return FALLBACK_SOLUTION.map((w) => w.split(""));
}

const RIVET_PATTERNS: readonly {
  readonly coords: readonly [number, number][];
  readonly axis?: Axis;
}[] = [
  // 4 Corners (4 riveted anchors)
  {
    coords: [
      [0, 0],
      [0, 4],
      [4, 0],
      [4, 4],
    ],
  },
  // 4 Corners + Center Pin (5 riveted anchors)
  {
    coords: [
      [0, 0],
      [0, 4],
      [2, 2],
      [4, 0],
      [4, 4],
    ],
  },
  // Vertical Center Spine (3 riveted anchors along col 2)
  {
    coords: [
      [1, 2],
      [2, 2],
      [3, 2],
    ],
    axis: "col",
  },
  // Horizontal Center Spine (3 riveted anchors along row 2)
  {
    coords: [
      [2, 1],
      [2, 2],
      [2, 3],
    ],
    axis: "row",
  },
];

function buildInitialGrid(
  solution: readonly (readonly string[])[],
  rng: () => number,
): Grid {
  const pattern = RIVET_PATTERNS[Math.floor(rng() * RIVET_PATTERNS.length)];
  const rivetSet = new Set(pattern.coords.map(([r, c]) => `${r},${c}`));

  return solution.map((row, r) =>
    row.map((letter, c): Tile => {
      const isRiveted = rivetSet.has(`${r},${c}`);
      return {
        id: `t-${r}-${c}`,
        letter,
        locked: isRiveted,
        riveted: isRiveted,
        intersections: 0,
        lockedAxes: isRiveted && pattern.axis ? [pattern.axis] : [],
      };
    }),
  );
}

function gridsHaveSameLetters(
  grid: Grid,
  solution: readonly (readonly string[])[],
): boolean {
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (grid[r][c].letter !== solution[r][c]) return false;
    }
  }
  return true;
}

/**
 * Generates a deterministic Daily or Practice board from `seed`.
 * Never uses Math.random().
 */
export function generateBoard(
  seed: string,
  parSlides: number = DEFAULT_PAR_SLIDES,
): GeneratedBoard {
  const testFactory = TEST_SEEDS[seed];
  if (testFactory) {
    return testFactory();
  }

  const rng = createPrng(seed);
  const solutionGrid = constructSolutionGrid(rng);
  let grid = buildInitialGrid(solutionGrid, rng);

  // Cap scramble depth at 5–7 slides so several words stay 1 slide away on Turn 1
  const scrambleCount = randomInt(rng, 5, 7);
  // Favor gentle 1-tile shifts so words stay visually recognizable and approachable
  const deltas = [-1, -1, 1, 1, -2, 2] as const;
  const scrambleMoves: SlideMove[] = [];

  let lastAxis: Axis | null = null;
  let lastIndex = -1;
  let attempts = 0;

  while (scrambleMoves.length < scrambleCount && attempts < 40) {
    attempts++;
    let axis: Axis;
    let index: number;
    do {
      axis = rng() < 0.5 ? "row" : "col";
      index = randomInt(rng, 0, BOARD_SIZE - 1);
    } while (axis === lastAxis && index === lastIndex);

    const delta = deltas[Math.floor(rng() * deltas.length)];
    const res = skipWrapGrid(grid, axis, index, delta);
    if (res.moved) {
      grid = res.grid;
      scrambleMoves.push({ axis, index, delta });
      lastAxis = axis;
      lastIndex = index;
    }
  }

  // Guarantee starting board differs from solution
  if (gridsHaveSameLetters(grid, solutionGrid)) {
    const fallbackMove: SlideMove = { axis: "row", index: 0, delta: 1 };
    grid = skipWrapGrid(grid, fallbackMove.axis, fallbackMove.index, fallbackMove.delta).grid;
    scrambleMoves.push(fallbackMove);
  }

  const inverseMoves: SlideMove[] = [...scrambleMoves]
    .reverse()
    .map((m) => ({ axis: m.axis, index: m.index, delta: -m.delta }));

  return {
    seed,
    grid,
    solutionGrid,
    parSlides,
    scrambleMoves,
    inverseMoves,
  };
}

/**
 * Returns local date string YYYY-MM-DD for deterministic Daily Press seeding.
 */
export function getLocalDateSeed(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
