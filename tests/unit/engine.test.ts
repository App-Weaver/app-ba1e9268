import { describe, expect, it } from "vitest";
import {
  applySlide,
  computeGolfMedal,
  computeParBonus,
  countLockedTiles,
  createGameState,
  finishProofSheet,
  generateShareGrid,
  recordNudgeUsed,
  revealClue,
  stampWord,
  undoMove,
} from "@/engine/engine";
import { generateBoard, getSolutionClues } from "@/engine/generator";
import { skipWrapGrid } from "@/engine/skipWrap";
import {
  DEFAULT_PAR_SLIDES,
  NUDGE_SCORE_PENALTY,
  type Axis,
  type GeneratedBoard,
  type Tile,
} from "@/engine/types";
import {
  computeBasePoints,
  computeComboBonus,
  computeCrossStampBonus,
  findBestNudge,
  findValidWords,
  validateSelection,
} from "@/engine/validator";

function makeGrid(
  rows: readonly string[],
  lockedMask?: readonly (readonly boolean[])[],
  lockedAxesMask?: readonly (readonly (readonly Axis[])[])[],
): Tile[][] {
  return rows.map((row, r) =>
    row.split("").map((letter, c) => {
      const locked = lockedMask ? Boolean(lockedMask[r][c]) : false;
      const lockedAxes = lockedAxesMask ? lockedAxesMask[r][c] : locked ? (["row"] as const) : [];
      return {
        id: `t-${r}-${c}`,
        letter,
        locked,
        intersections: 0,
        lockedAxes,
      };
    }),
  );
}

function makeCustomBoard(
  rows: readonly string[],
  parSlides = DEFAULT_PAR_SLIDES,
  lockedMask?: readonly (readonly boolean[])[],
): GeneratedBoard {
  return {
    seed: "unit-custom",
    grid: makeGrid(rows, lockedMask),
    solutionGrid: rows.map((r) => r.split("")),
    parSlides,
    scrambleMoves: [],
    inverseMoves: [],
  };
}

describe("Skip-Wrap Sliding Engine", () => {
  it("wraps right, left, up, and down around pinned locked tiles without negative modulo bugs", () => {
    const grid = makeGrid(
      ["ABCDE", "FGHIJ", "KLMNO", "PQRST", "UVWXY"],
      [
        [false, true, false, true, false], // unlocked slots in row 0: 0(A), 2(C), 4(E)
        [false, false, false, false, false],
        [true, false, false, false, false], // col 0 locked at r=2 (K)
        [false, false, false, false, false],
        [false, false, false, false, false],
      ],
    );

    // Slide row 0 right by +1: A->slot2, C->slot4, E->slot0; B(slot1) and D(slot3) stay pinned
    const right = skipWrapGrid(grid, "row", 0, 1);
    expect(right.moved).toBe(true);
    expect(right.grid[0].map((t) => t.letter).join("")).toBe("EBADC");
    expect(right.grid[0][1].letter).toBe("B");
    expect(right.grid[0][3].letter).toBe("D");

    // Slide row 0 left by -1 (negative delta): restores ABCDE
    const left = skipWrapGrid(right.grid, "row", 0, -1);
    expect(left.moved).toBe(true);
    expect(left.grid[0].map((t) => t.letter).join("")).toBe("ABCDE");

    // Large negative delta (-7 on 3 unlocked tiles => -1 mod 3 => +2): A->slot4, C->slot0, E->slot2
    const bigNeg = skipWrapGrid(grid, "row", 0, -7);
    expect(bigNeg.moved).toBe(true);
    expect(bigNeg.grid[0].map((t) => t.letter).join("")).toBe("CBEDA");

    // Slide col 0 down by +1: unlocked in col 0 are r=0(A), r=1(F), r=3(P), r=4(U); r=2(K) stays pinned
    const down = skipWrapGrid(grid, "col", 0, 1);
    expect(down.moved).toBe(true);
    expect(down.grid.map((r) => r[0].letter).join("")).toBe("UAKFP");
    expect(down.grid[2][0].letter).toBe("K");

    // Slide col 0 up by -1: restores AFKPU
    const up = skipWrapGrid(down.grid, "col", 0, -1);
    expect(up.moved).toBe(true);
    expect(up.grid.map((r) => r[0].letter).join("")).toBe("AFKPU");

    // Input grid must never be mutated
    expect(grid[0].map((t) => t.letter).join("")).toBe("ABCDE");
  });

  it("charges 1 slide for multi-space drags and 0 slides for full cycles, <2 unlocked, or all-locked lanes", () => {
    const board = makeCustomBoard(
      ["ABCDE", "FGHIJ", "KLMNO", "PQRST", "UVWXY"],
      10,
      [
        [false, false, false, false, false], // 5 unlocked
        [true, true, true, true, false], // 1 unlocked (<2)
        [true, true, true, true, true], // 0 unlocked (all locked)
        [false, false, false, false, false],
        [false, false, false, false, false],
      ],
    );
    const state0 = createGameState(board);

    // Multi-space drag (+3) costs exactly 1 slide
    const multi = applySlide(state0, "row", 0, 3);
    expect(multi.moved).toBe(true);
    expect(multi.state.slidesRemaining).toBe(9);
    expect(multi.state.history).toHaveLength(1);

    // Full-cycle wrap (+5 on 5 unlocked tiles) costs 0 slides and does not mutate history
    const fullCycle = applySlide(multi.state, "row", 0, 5);
    expect(fullCycle.moved).toBe(false);
    expect(fullCycle.state.slidesRemaining).toBe(9);
    expect(fullCycle.state.history).toHaveLength(1);

    // Lane with < 2 unlocked tiles costs 0 slides
    const oneUnlocked = applySlide(multi.state, "row", 1, 1);
    expect(oneUnlocked.moved).toBe(false);
    expect(oneUnlocked.state.slidesRemaining).toBe(9);

    // All-locked lane costs 0 slides
    const allLocked = applySlide(multi.state, "row", 2, 1);
    expect(allLocked.moved).toBe(false);
    expect(allLocked.state.slidesRemaining).toBe(9);
  });
});

describe("Word Validation, No Auto-Locking, Intersections & Same-Axis Extensions", () => {
  it("never auto-locks valid words after a slide and rejects invalid selections in Impossible mode", () => {
    // Slide row 0 right by 1 to form CRANE from RANEC
    const board = makeCustomBoard(["RANEC", "XXXXX", "YYYYY", "ZZZZZ", "QQQQQ"]);
    const state0 = createGameState(board, "practice", "impossible");
    const slid = applySlide(state0, "row", 0, 1).state;

    expect(slid.grid[0].map((t) => t.letter).join("")).toBe("CRANE");
    expect(slid.validWords.some((w) => w.word === "CRANE")).toBe(true);
    // No auto-locking!
    expect(countLockedTiles(slid.grid)).toBe(0);

    // Reject <2 letters and non-dictionary 2-letter pairs
    expect(validateSelection(slid.grid, [{ r: 0, c: 0 }], "impossible").valid).toBe(false);
    expect(validateSelection(slid.grid, [{ r: 0, c: 0 }, { r: 0, c: 1 }], "impossible").valid).toBe(
      false,
    );

    // Reject diagonal
    expect(
      validateSelection(
        slid.grid,
        [
          { r: 0, c: 0 },
          { r: 1, c: 1 },
          { r: 2, c: 2 },
        ],
        "impossible",
      ).valid,
    ).toBe(false);

    // Reject reverse order (right-to-left)
    expect(
      validateSelection(
        slid.grid,
        [
          { r: 0, c: 4 },
          { r: 0, c: 3 },
          { r: 0, c: 2 },
          { r: 0, c: 1 },
          { r: 0, c: 0 },
        ],
        "impossible",
      ).valid,
    ).toBe(false);

    // Reject non-dictionary string
    expect(
      validateSelection(
        slid.grid,
        [
          { r: 1, c: 0 },
          { r: 1, c: 1 },
          { r: 1, c: 2 },
        ],
        "impossible",
      ).valid,
    ).toBe(false);

    // Manually stamp CRANE -> succeeds (5-letter Impossible base = 400 pts)
    const stamped = stampWord(slid, [
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 0, c: 2 },
      { r: 0, c: 3 },
      { r: 0, c: 4 },
    ]);
    expect(stamped.stamped).toBe(true);
    expect(stamped.record?.basePoints).toBe(400);
    expect(stamped.record?.points).toBe(400);
    expect(countLockedTiles(stamped.state.grid)).toBe(5);

    // Reject already 100% locked word
    const duplicate = stampWord(stamped.state, [
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 0, c: 2 },
      { r: 0, c: 3 },
      { r: 0, c: 4 },
    ]);
    expect(duplicate.stamped).toBe(false);
  });

  it("rejects 2-letter words (AT, IN, ON, TO, UP, OR) in Impossible mode (3–5 letters only)", () => {
    const board = makeCustomBoard(
      ["ATXXX", "INYYY", "ONZZZ", "TOQQQ", "UPORV"],
      DEFAULT_PAR_SLIDES,
      [
        [true, false, true, true, true],
        [true, true, true, true, true],
        [true, true, true, true, true],
        [true, true, true, true, true],
        [true, true, true, true, true],
      ],
    );
    const state0 = createGameState(board, "practice", "impossible");
    expect(state0.validWords.some((w) => w.word === "AT")).toBe(false);

    // 2-letter word AT must be rejected in Impossible mode
    const res = stampWord(state0, [
      { r: 0, c: 0 },
      { r: 0, c: 1 },
    ]);
    expect(res.stamped).toBe(false);
    expect(res.state.status).toBe("playing");
  });

  it("awards escalating Cross-Stamp Bonus on perpendicular locks and +0 on same-axis extensions (CART -> CARTS)", () => {
    // Row 0: CARTS
    // Row 2: TRACE
    // Col 0: C A T S Z -> CATS (r=0..3, c=0) crosses Row 0 and Row 2 perpendicularly!
    const board = makeCustomBoard([
      "CARTS",
      "AXXXX",
      "TRACE",
      "SYYYY",
      "ZZZZZ",
    ]);
    let state = createGameState(board, "practice", "impossible");

    // 1. Stamp horizontal CART (r=0, c=0..3) -> 4L base (200), 0 cross (+0), 1st stamp combo (+0) = 200
    const cartRes = stampWord(state, [
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 0, c: 2 },
      { r: 0, c: 3 },
    ]);
    expect(cartRes.stamped).toBe(true);
    expect(cartRes.record?.basePoints).toBe(200);
    expect(cartRes.record?.crossStampBonus).toBe(0);
    expect(cartRes.record?.comboBonus).toBe(0);
    expect(cartRes.record?.points).toBe(200);
    state = cartRes.state;

    // 2. Extend along SAME AXIS: CART + S -> CARTS (r=0, c=0..4)
    // Valid, locks S, Cross-Stamp Bonus MUST be +0 (no same-axis farming), Combo Bonus = +100 (2nd consecutive stamp)
    const cartsRes = stampWord(state, [
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 0, c: 2 },
      { r: 0, c: 3 },
      { r: 0, c: 4 },
    ]);
    expect(cartsRes.stamped).toBe(true);
    expect(cartsRes.record?.basePoints).toBe(400);
    expect(cartsRes.record?.crossStampBonus).toBe(0);
    expect(cartsRes.record?.comboBonus).toBe(100);
    expect(cartsRes.record?.points).toBe(500);
    expect(cartsRes.state.grid[0][4].locked).toBe(true);
    expect(cartsRes.state.grid[0][0].intersections).toBe(0);
    state = cartsRes.state;

    // 3. Stamp horizontal TRACE (r=2, c=0..4) -> 5L base (400), 0 cross (+0), 3rd stamp combo (+100) = 500
    const traceRes = stampWord(state, [
      { r: 2, c: 0 },
      { r: 2, c: 1 },
      { r: 2, c: 2 },
      { r: 2, c: 3 },
      { r: 2, c: 4 },
    ]);
    expect(traceRes.stamped).toBe(true);
    expect(traceRes.record?.comboBonus).toBe(100);
    state = traceRes.state;

    // 4. Stamp vertical CATS (r=0..3, c=0) crossing BOTH Row 0 (C) and Row 2 (T) perpendicularly -> +150 Cross-Stamp!
    const catsRes = stampWord(state, [
      { r: 0, c: 0 },
      { r: 1, c: 0 },
      { r: 2, c: 0 },
      { r: 3, c: 0 },
    ]);
    expect(catsRes.stamped).toBe(true);
    expect(catsRes.record?.basePoints).toBe(200);
    expect(catsRes.record?.perpendicularCrossCount).toBe(2);
    expect(catsRes.record?.crossStampBonus).toBe(150);
    expect(catsRes.record?.comboBonus).toBe(100);
    expect(catsRes.record?.points).toBe(450);
    expect(catsRes.state.grid[0][0].intersections).toBe(1);
    expect(catsRes.state.grid[2][0].intersections).toBe(1);

    // 5. Verify 1 perpendicular cross gives +50:
    // Undo CATS, undo TRACE, then stamp vertical CATS crossing only Row 0 -> +50 Cross-Stamp + 100 Combo!
    const undone = undoMove(undoMove(catsRes.state));
    const singleCross = stampWord(undone, [
      { r: 0, c: 0 },
      { r: 1, c: 0 },
      { r: 2, c: 0 },
      { r: 3, c: 0 },
    ]);
    expect(singleCross.stamped).toBe(true);
    expect(singleCross.record?.perpendicularCrossCount).toBe(1);
    expect(singleCross.record?.crossStampBonus).toBe(50);
    expect(singleCross.record?.comboBonus).toBe(100);
    expect(singleCross.record?.points).toBe(350);
  });

  it("enforces Standard mode clue-only exact-track locking, +100 base score, and 2-nudge cap", () => {
    const solutionRows = ["CRANE", "SLATE", "TRACE", "PLATE", "BOARD"];
    const solutionGrid = solutionRows.map((r) => r.split(""));
    // Put SLATE on row 0 (wrong track! SLATE belongs on row 1) and CRANE on row 1 (wrong track!)
    // Also put valid non-clue word CARTS on row 2
    const board: GeneratedBoard = {
      ...makeCustomBoard(["SLATE", "CRANE", "CARTS", "PLATE", "BOARD"]),
      solutionGrid,
      variant: "standard",
    };
    let state = createGameState(board, "practice", "standard");

    // Non-clue word CARTS on row 2 must NOT glint or stamp
    expect(state.validWords.some((w) => w.word === "CARTS")).toBe(false);
    expect(
      stampWord(state, [
        { r: 2, c: 0 },
        { r: 2, c: 1 },
        { r: 2, c: 2 },
        { r: 2, c: 3 },
        { r: 2, c: 4 },
      ]).stamped,
    ).toBe(false);

    // Clue word SLATE on WRONG track (row 0 instead of row 1) must NOT glint or stamp
    expect(state.validWords.some((w) => w.word === "SLATE")).toBe(false);
    expect(
      stampWord(state, [
        { r: 0, c: 0 },
        { r: 0, c: 1 },
        { r: 0, c: 2 },
        { r: 0, c: 3 },
        { r: 0, c: 4 },
      ]).stamped,
    ).toBe(false);

    // Clue word PLATE on its EXACT track (row 3 -> 4A) DOES glint and stamps for +100 base!
    expect(state.validWords.some((w) => w.word === "PLATE" && w.clueLabel === "4A")).toBe(true);
    const plateRes = stampWord(state, [
      { r: 3, c: 0 },
      { r: 3, c: 1 },
      { r: 3, c: 2 },
      { r: 3, c: 3 },
      { r: 3, c: 4 },
    ]);
    expect(plateRes.stamped).toBe(true);
    expect(plateRes.record?.basePoints).toBe(100);
    expect(plateRes.record?.clueLabel).toBe("4A");
    state = plateRes.state;

    // 2nd consecutive stamp (BOARD on row 4 -> 5A) earns +100 base + +100 Combo Bonus = 200!
    const boardRes = stampWord(state, [
      { r: 4, c: 0 },
      { r: 4, c: 1 },
      { r: 4, c: 2 },
      { r: 4, c: 3 },
      { r: 4, c: 4 },
    ]);
    expect(boardRes.stamped).toBe(true);
    expect(boardRes.record?.basePoints).toBe(100);
    expect(boardRes.record?.comboBonus).toBe(100);
    expect(boardRes.record?.points).toBe(200);
    state = boardRes.state;

    // Any valid slide resets the combo counter back to 0
    const slid = applySlide(state, "row", 0, 1);
    expect(slid.moved).toBe(true);
    expect(slid.state.stampCombo).toBe(0);

    // Nudges are unlimited and subtract 50 pts each
    const baseScoreBeforeNudges = slid.state.score;
    const n1 = recordNudgeUsed(slid.state);
    const n2 = recordNudgeUsed(n1);
    const n3 = recordNudgeUsed(n2);
    expect(n1.nudgesUsed).toBe(1);
    expect(n2.nudgesUsed).toBe(2);
    expect(n3.nudgesUsed).toBe(3);
    expect(n1.score).toBe(baseScoreBeforeNudges - NUDGE_SCORE_PENALTY);
    expect(n3.score).toBe(baseScoreBeforeNudges - 3 * NUDGE_SCORE_PENALTY);

    // Revealing a clue does not consume a nudge and awards 0 pts when that clue is stamped
    const freshForReveal = createGameState(board, "practice", "standard");
    const revealed = revealClue(freshForReveal, "across-4");
    expect(revealed.nudgesUsed).toBe(0);
    const revealedPlateRes = stampWord(revealed, [
      { r: 3, c: 0 },
      { r: 3, c: 1 },
      { r: 3, c: 2 },
      { r: 3, c: 3 },
      { r: 3, c: 4 },
    ]);
    expect(revealedPlateRes.stamped).toBe(true);
    expect(revealedPlateRes.record?.revealedPenalty).toBe(true);
    expect(revealedPlateRes.record?.points).toBe(0);
    expect(revealedPlateRes.state.score).toBe(0);
  });

  it("computes exact Cross-Stamp, Combo, Base, and Par Bonus formulas", () => {
    expect([0, 1, 2, 3, 4, 5].map(computeCrossStampBonus)).toEqual([0, 50, 150, 300, 500, 750]);
    expect(computeComboBonus(0)).toBe(0);
    expect(computeComboBonus(1)).toBe(100);
    expect(computeComboBonus(4)).toBe(100);
    expect([2, 3, 4, 5].map((len) => computeBasePoints(len, "impossible"))).toEqual([
      0, 100, 200, 400,
    ]);
    expect([2, 3, 4, 5].map((len) => computeBasePoints(len, "standard"))).toEqual([
      100, 100, 100, 100,
    ]);

    // Par Bonus: 500 at Par, +100 per slide under Par (capped at 1000), -100 per slide over Par, floored at 0
    expect(computeParBonus(15, 15, true)).toBe(500);
    expect(computeParBonus(12, 15, true)).toBe(800);
    expect(computeParBonus(10, 15, true)).toBe(1000);
    expect(computeParBonus(5, 15, true)).toBe(1000);
    expect(computeParBonus(0, 30, true)).toBe(1000);
    expect(computeParBonus(18, 15, true)).toBe(200);
    expect(computeParBonus(25, 15, true)).toBe(0);
    // Partial completion always earns 0 Par Bonus
    expect(computeParBonus(5, 15, false)).toBe(0);
  });
});

describe("Lifecycle: Undo, Final Stamp Grace Period, Full Press & Share Grid", () => {
  it("restores full state on undo across slides and stamps", () => {
    const board = makeCustomBoard(["RANEC", "SLATE", "XXXXX", "YYYYY", "ZZZZZ"], 5);
    const s0 = createGameState(board, "practice", "impossible");
    const s1 = applySlide(s0, "row", 0, 1).state;
    const s2 = stampWord(s1, [
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 0, c: 2 },
      { r: 0, c: 3 },
      { r: 0, c: 4 },
    ]).state;

    expect(s2.score).toBe(400);
    expect(s2.baseScoreTotal).toBe(400);
    expect(s2.stampCombo).toBe(1);
    expect(s2.slidesUsed).toBe(1);
    expect(s2.slidesRemaining).toBe(4);
    expect(countLockedTiles(s2.grid)).toBe(5);

    const backToS1 = undoMove(s2);
    expect(backToS1.score).toBe(0);
    expect(backToS1.baseScoreTotal).toBe(0);
    expect(backToS1.stampCombo).toBe(0);
    expect(backToS1.slidesUsed).toBe(1);
    expect(backToS1.slidesRemaining).toBe(4);
    expect(countLockedTiles(backToS1.grid)).toBe(0);
    expect(backToS1.grid[0].map((t) => t.letter).join("")).toBe("CRANE");

    const backToS0 = undoMove(backToS1);
    expect(backToS0.slidesUsed).toBe(0);
    expect(backToS0.slidesRemaining).toBe(5);
    expect(backToS0.grid[0].map((t) => t.letter).join("")).toBe("RANEC");
    expect(backToS0.history).toHaveLength(0);
  });

  it("uses Golf Scoring (Par): allows unlimited slides past Par and awards Gold, Silver, or Bronze Stamp", () => {
    const board = makeCustomBoard(["RANEC", "XXXXX", "YYYYY", "ZZZZZ", "QQQQQ"], 1);
    let state = createGameState(board);

    // Slide 1 (At Par -> Gold)
    state = applySlide(state, "row", 0, 1).state;
    expect(state.slidesUsed).toBe(1);
    expect(state.status).toBe("playing");
    expect(computeGolfMedal(state.slidesUsed, state.parSlides)).toBe("gold");

    // Slide 2 (Par + 1 -> Silver, NEVER blocked!)
    const overPar = applySlide(state, "row", 0, 1);
    expect(overPar.moved).toBe(true);
    expect(overPar.state.slidesUsed).toBe(2);
    expect(overPar.state.status).toBe("playing");
    expect(computeGolfMedal(overPar.state.slidesUsed, overPar.state.parSlides)).toBe("silver");

    // Slide to Par + 6 -> Bronze, still playable!
    let s = overPar.state;
    for (let i = 0; i < 5; i++) {
      const next = applySlide(s, "row", 0, 1);
      expect(next.moved).toBe(true);
      s = next.state;
    }
    expect(s.slidesUsed).toBe(7);
    expect(s.status).toBe("playing");
    expect(computeGolfMedal(s.slidesUsed, s.parSlides)).toBe("bronze");

    // Explicit finishProofSheet still works anytime
    const finished = finishProofSheet(s);
    expect(finished.status).toBe("proof_sheet");
  });

  it("triggers immediate full_press and awards end-of-game Par Bonus when locking 25th tile", () => {
    const board = generateBoard("test-near-finish", { variant: "standard" });
    const s0 = createGameState(board, "practice", "standard");
    expect(countLockedTiles(s0.grid)).toBe(20);
    expect(s0.slidesRemaining).toBe(1);

    const res = stampWord(s0, [
      { r: 4, c: 0 },
      { r: 4, c: 1 },
      { r: 4, c: 2 },
      { r: 4, c: 3 },
      { r: 4, c: 4 },
    ]);
    expect(res.stamped).toBe(true);
    expect(res.state.status).toBe("full_press");
    // 0 slides used vs Par 1 -> 1 slide under Par -> 500 + 100 = 600 Par Bonus
    expect(res.state.parBonus).toBe(600);
    expect(res.state.baseScoreTotal).toBe(100);
    expect(res.state.score).toBe(100 + 600);

    const emojiGrid = generateShareGrid(res.state.grid);
    const lines = emojiGrid.split("\n");
    expect(lines).toHaveLength(5);
    expect(emojiGrid).toContain("🟨");
    expect(emojiGrid).toContain("⬛");

    // Partial early finish yields 0 Par Bonus
    const partial = finishProofSheet(s0);
    expect(partial.status).toBe("proof_sheet");
    expect(partial.parBonus).toBe(0);
  });
});

describe("Deterministic Daily Board Generator", () => {
  it("produces identical boards for identical seeds, preserves letter multisets, and is solvable within parSlides", () => {
    const seed = "2026-12-14";
    const b1 = generateBoard(seed);
    const b2 = generateBoard(seed);

    // Deterministic output
    expect(b1.solutionGrid).toEqual(b2.solutionGrid);
    expect(b1.grid.map((r) => r.map((t) => t.letter))).toEqual(
      b2.grid.map((r) => r.map((t) => t.letter)),
    );
    expect(b1.scrambleMoves).toEqual(b2.scrambleMoves);
    expect(b1.scrambleMoves.length).toBeGreaterThanOrEqual(5);
    expect(b1.scrambleMoves.length).toBeLessThanOrEqual(7);
    expect(b1.inverseMoves.length).toBeLessThanOrEqual(b1.parSlides);

    // Starts with 3–5 pre-locked Riveted anchor tiles matching the solution grid
    const rivetedTiles = b1.grid.flat().filter((t) => t.riveted);
    expect(rivetedTiles.length).toBeGreaterThanOrEqual(3);
    expect(rivetedTiles.length).toBeLessThanOrEqual(5);
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        const tile = b1.grid[r][c];
        if (tile.riveted) {
          expect(tile.locked).toBe(true);
          expect(tile.letter).toBe(b1.solutionGrid[r][c]);
        }
      }
    }

    // Exact letter multiset preservation
    const sortLetters = (letters: string[]) => [...letters].sort().join("");
    const startLetters = b1.grid.flat().map((t) => t.letter);
    const solLetters = b1.solutionGrid.flat();
    expect(sortLetters(startLetters)).toBe(sortLetters(solLetters));

    // Starting grid must differ from solution grid
    const startStr = b1.grid.map((r) => r.map((t) => t.letter).join("")).join("/");
    const solStr = b1.solutionGrid.map((r) => r.join("")).join("/");
    expect(startStr).not.toBe(solStr);

    // Replay inverse scramble sequence -> restores exact solution grid within parSlides
    let state = createGameState(b1);
    for (const move of b1.inverseMoves) {
      const res = applySlide(state, move.axis, move.index, move.delta);
      expect(res.moved).toBe(true);
      state = res.state;
    }

    const solvedLetters = state.grid.map((r) => r.map((t) => t.letter));
    expect(solvedLetters).toEqual(b1.solutionGrid);

    // Verify every single tile in the solution grid belongs to at least one valid word
    const solvedWords = findValidWords(state.grid);
    const covered = new Set<string>();
    for (const w of solvedWords) {
      for (const pt of w.coords) {
        covered.add(`${pt.r},${pt.c}`);
      }
    }
    expect(covered.size).toBe(25);
  });

  it("finds a 1-slide Nudge hint that aligns a valid word", () => {
    const board = makeCustomBoard(["RANEC", "XXXXX", "YYYYY", "ZZZZZ", "QQQQQ"]);
    const nudge = findBestNudge(board.grid);
    expect(nudge).not.toBeNull();
    expect(nudge?.axis).toBe("row");
    expect(nudge?.index).toBe(0);
    expect(nudge?.delta).toBe(1);
    expect(nudge?.word).toBe("CRANE");
  });

  it("supports Practice Difficulty Presets (Apprentice, Journeyman, Master) with distinct anchors, scrambles, and Par", () => {
    const apprentice = generateBoard("preset-seed-1", { difficulty: "apprentice" });
    const journeyman = generateBoard("preset-seed-1", { difficulty: "journeyman" });
    const master = generateBoard("preset-seed-1", { difficulty: "master" });

    // Apprentice: 5 Riveted anchors, 4 scramble moves, Par = 3x optimal slides (12)
    expect(apprentice.grid.flat().filter((t) => t.riveted).length).toBe(5);
    expect(apprentice.scrambleMoves.length).toBe(4);
    expect(apprentice.parSlides).toBe(apprentice.inverseMoves.length * 3);

    // Journeyman: 3-5 Riveted anchors, 5-7 scramble moves, Par = 3x optimal slides (15-21)
    const jRivets = journeyman.grid.flat().filter((t) => t.riveted).length;
    expect(jRivets).toBeGreaterThanOrEqual(3);
    expect(jRivets).toBeLessThanOrEqual(5);
    expect(journeyman.scrambleMoves.length).toBeGreaterThanOrEqual(5);
    expect(journeyman.scrambleMoves.length).toBeLessThanOrEqual(7);
    expect(journeyman.parSlides).toBe(journeyman.inverseMoves.length * 3);

    // Master: 0 Riveted anchors (un-riveted), 8-10 scramble moves, Par = 3x optimal slides (24-30)
    expect(master.grid.flat().filter((t) => t.riveted).length).toBe(0);
    expect(master.scrambleMoves.length).toBeGreaterThanOrEqual(8);
    expect(master.scrambleMoves.length).toBeLessThanOrEqual(10);
    expect(master.parSlides).toBe(master.inverseMoves.length * 3);

    // Different puzzles can have different Par values (3x their optimal slides)
    const seenPars = new Set(
      Array.from({ length: 12 }, (_, i) => generateBoard(`par-check-${i}`).parSlides),
    );
    expect(seenPars.size).toBeGreaterThan(1);
  });

  it("provides crossword-style definitions for every intended solution word", () => {
    const board = generateBoard("2026-12-15");
    const clues = getSolutionClues(board.solutionGrid);
    expect(clues.length).toBeGreaterThanOrEqual(5);
    for (const clue of clues) {
      expect(clue.word).toHaveLength(5);
      expect(clue.definition.length).toBeGreaterThan(5);
      expect(clue.definition).not.toContain("Valid 5-letter English word");
    }
  });

  it("starts Impossible mode with 0 pre-stamped tiles and Standard mode with Journeyman anchors", () => {
    const std = generateBoard("2026-12-18", { variant: "standard" });
    const imp = generateBoard("2026-12-18", { variant: "impossible" });
    expect(std.parSlides).toBe(std.inverseMoves.length * 3);
    expect(imp.parSlides).toBe(imp.inverseMoves.length * 3);
    expect(std.solutionGrid).toEqual(imp.solutionGrid);
    const stdRivets = std.grid.flat().filter((t) => t.riveted).length;
    expect(stdRivets).toBeGreaterThanOrEqual(3);
    expect(stdRivets).toBeLessThanOrEqual(5);
    expect(imp.grid.flat().filter((t) => t.locked).length).toBe(0);
    expect(imp.grid.flat().filter((t) => t.riveted).length).toBe(0);
  });
});
