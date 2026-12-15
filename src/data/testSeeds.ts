import {
  DEFAULT_PAR_SLIDES,
  type Axis,
  type GeneratedBoard,
  type Tile,
} from "@/engine/types";

function makeGridFromStrings(
  rows: readonly string[],
  lockMask?: readonly (readonly boolean[])[],
  intersectionMask?: readonly (readonly number[])[],
): Tile[][] {
  return rows.map((rowStr, r) =>
    rowStr.split("").map((letter, c) => {
      const locked = lockMask ? Boolean(lockMask[r][c]) : false;
      const intersections = intersectionMask ? intersectionMask[r][c] : 0;
      const lockedAxes: Axis[] = locked
        ? intersections > 0
          ? ["row", "col"]
          : ["row"]
        : [];
      return {
        id: `t-${r}-${c}`,
        letter,
        locked,
        intersections,
        lockedAxes,
      };
    }),
  );
}

const FIXED_SOLUTION = [
  ["C", "R", "A", "N", "E"],
  ["S", "L", "A", "T", "E"],
  ["T", "R", "A", "C", "E"],
  ["P", "L", "A", "T", "E"],
  ["B", "O", "A", "R", "D"],
] as const;

export const TEST_SEEDS: Readonly<Record<string, () => GeneratedBoard>> = {
  "test-fixed-board": () => ({
    seed: "test-fixed-board",
    grid: makeGridFromStrings(["NECRA", "ATESL", "CETRA", "TEPLA", "RDBOA"]),
    solutionGrid: FIXED_SOLUTION,
    parSlides: DEFAULT_PAR_SLIDES,
    scrambleMoves: [
      { axis: "row", index: 0, delta: 2 },
      { axis: "row", index: 1, delta: -2 },
      { axis: "row", index: 2, delta: 2 },
      { axis: "row", index: 3, delta: 2 },
      { axis: "row", index: 4, delta: 2 },
    ],
    inverseMoves: [
      { axis: "row", index: 4, delta: -2 },
      { axis: "row", index: 3, delta: -2 },
      { axis: "row", index: 2, delta: -2 },
      { axis: "row", index: 1, delta: 2 },
      { axis: "row", index: 0, delta: -2 },
    ],
  }),

  "test-word-ready": () => ({
    seed: "test-word-ready",
    grid: makeGridFromStrings(["CRANE", "LATES", "RACET", "LATEP", "OARDB"]),
    solutionGrid: FIXED_SOLUTION,
    parSlides: DEFAULT_PAR_SLIDES,
    scrambleMoves: [
      { axis: "row", index: 1, delta: -1 },
      { axis: "row", index: 2, delta: -1 },
      { axis: "row", index: 3, delta: -1 },
      { axis: "row", index: 4, delta: -1 },
    ],
    inverseMoves: [
      { axis: "row", index: 4, delta: 1 },
      { axis: "row", index: 3, delta: 1 },
      { axis: "row", index: 2, delta: 1 },
      { axis: "row", index: 1, delta: 1 },
    ],
  }),

  "test-near-finish": () => ({
    seed: "test-near-finish",
    grid: makeGridFromStrings(
      ["SLATE", "TRACE", "PLATE", "BOARD", "CRANE"],
      [
        [true, true, true, true, true],
        [true, true, true, true, true],
        [true, true, true, true, true],
        [true, true, true, true, true],
        [false, false, false, false, false],
      ],
      [
        [1, 0, 0, 0, 0],
        [1, 0, 0, 0, 0],
        [0, 0, 1, 0, 0],
        [0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0],
      ],
    ),
    solutionGrid: [
      ["S", "L", "A", "T", "E"],
      ["T", "R", "A", "C", "E"],
      ["P", "L", "A", "T", "E"],
      ["B", "O", "A", "R", "D"],
      ["C", "R", "A", "N", "E"],
    ],
    parSlides: 1,
    scrambleMoves: [],
    inverseMoves: [],
  }),

  "test-replay-ready": () => ({
    seed: "test-replay-ready",
    grid: makeGridFromStrings(
      ["SLATE", "TRACE", "PLATE", "BOARD", "RANEC"],
      [
        [true, true, true, true, true],
        [true, true, true, true, true],
        [true, true, true, true, true],
        [true, true, true, true, true],
        [false, false, false, false, false],
      ],
    ),
    solutionGrid: [
      ["S", "L", "A", "T", "E"],
      ["T", "R", "A", "C", "E"],
      ["P", "L", "A", "T", "E"],
      ["B", "O", "A", "R", "D"],
      ["C", "R", "A", "N", "E"],
    ],
    parSlides: 2,
    scrambleMoves: [{ axis: "row", index: 4, delta: -1 }],
    inverseMoves: [{ axis: "row", index: 4, delta: 1 }],
  }),
};
