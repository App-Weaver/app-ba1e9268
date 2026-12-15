import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { skipWrapGrid } from "@/engine/skipWrap";
import { BOARD_SIZE, type Axis, type Grid, type Tile } from "@/engine/types";

const gridArb = fc
  .array(
    fc.array(
      fc.record({
        letter: fc.constantFrom(..."ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("")),
        locked: fc.boolean(),
      }),
      { minLength: BOARD_SIZE, maxLength: BOARD_SIZE },
    ),
    { minLength: BOARD_SIZE, maxLength: BOARD_SIZE },
  )
  .map((rows): Grid =>
    rows.map((row, r) =>
      row.map(
        (cell, c): Tile => ({
          id: `t-${r}-${c}`,
          letter: cell.letter,
          locked: cell.locked,
          intersections: 0,
          lockedAxes: cell.locked ? ["row"] : [],
        }),
      ),
    ),
  );

const axisArb: fc.Arbitrary<Axis> = fc.constantFrom("row", "col");
const indexArb = fc.integer({ min: 0, max: BOARD_SIZE - 1 });
const deltaArb = fc.integer({ min: -20, max: 20 });

describe("Skip-Wrap Property-Based Invariants (500 randomized runs)", () => {
  it("keeps locked tiles pinned, is strictly invertible (+delta then -delta), and conserves all tile IDs", () => {
    fc.assert(
      fc.property(gridArb, axisArb, indexArb, deltaArb, (grid, axis, index, delta) => {
        const originalIds = grid
          .flat()
          .map((t) => t.id)
          .sort();

        const forward = skipWrapGrid(grid, axis, index, delta);

        // (a) Locked tiles never change coordinates
        for (let r = 0; r < BOARD_SIZE; r++) {
          for (let c = 0; c < BOARD_SIZE; c++) {
            if (grid[r][c].locked) {
              expect(forward.grid[r][c]).toEqual(grid[r][c]);
            }
          }
        }

        // (c) Tile IDs are strictly conserved after forward slide
        const forwardIds = forward.grid
          .flat()
          .map((t) => t.id)
          .sort();
        expect(forwardIds).toEqual(originalIds);

        // (b) Sliding +delta then -delta restores the exact starting grid
        const backward = skipWrapGrid(forward.grid, axis, index, -delta);
        for (let r = 0; r < BOARD_SIZE; r++) {
          for (let c = 0; c < BOARD_SIZE; c++) {
            expect(backward.grid[r][c].id).toBe(grid[r][c].id);
            expect(backward.grid[r][c].letter).toBe(grid[r][c].letter);
            expect(backward.grid[r][c].locked).toBe(grid[r][c].locked);
          }
        }
      }),
      { numRuns: 500 },
    );
  });
});
