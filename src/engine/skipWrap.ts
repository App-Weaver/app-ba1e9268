import { BOARD_SIZE, type Axis, type Grid, type Tile } from "./types";

export function positiveMod(n: number, len: number): number {
  return ((n % len) + len) % len;
}

export interface SkipWrapResult {
  readonly grid: Grid;
  readonly moved: boolean;
  readonly effectiveDelta: number;
  readonly unlockedCount: number;
}

/**
 * Pure immutable Skip-Wrap shift on a single row or column.
 * - Extracts unlocked tiles along the lane.
 * - Rotates them cyclically by `delta` using safe positive modulo.
 * - Writes them back into the unlocked slots while locked tiles remain pinned.
 * - Returns `moved: false` with the original grid when < 2 unlocked tiles or full-cycle wrap.
 */
export function skipWrapGrid(
  grid: Grid,
  axis: Axis,
  index: number,
  delta: number,
): SkipWrapResult {
  if (index < 0 || index >= BOARD_SIZE || !Number.isInteger(delta)) {
    return { grid, moved: false, effectiveDelta: 0, unlockedCount: 0 };
  }

  const unlockedSlots: number[] = [];
  const unlockedTiles: Tile[] = [];

  for (let i = 0; i < BOARD_SIZE; i++) {
    const tile = axis === "row" ? grid[index][i] : grid[i][index];
    if (!tile.locked) {
      unlockedSlots.push(i);
      unlockedTiles.push(tile);
    }
  }

  const len = unlockedTiles.length;
  if (len < 2) {
    return { grid, moved: false, effectiveDelta: 0, unlockedCount: len };
  }

  const shift = positiveMod(delta, len);
  if (shift === 0) {
    return { grid, moved: false, effectiveDelta: 0, unlockedCount: len };
  }

  // Tile at unlocked index `i` moves to unlocked index `(i + shift) % len`.
  const rotated: Tile[] = new Array<Tile>(len);
  for (let i = 0; i < len; i++) {
    rotated[positiveMod(i + shift, len)] = unlockedTiles[i];
  }

  const slotToTile = new Map<number, Tile>();
  for (let i = 0; i < len; i++) {
    slotToTile.set(unlockedSlots[i], rotated[i]);
  }

  const nextGrid: Tile[][] = grid.map((row, r) =>
    row.map((tile, c) => {
      if (axis === "row" && r === index) {
        return slotToTile.get(c) ?? tile;
      }
      if (axis === "col" && c === index) {
        return slotToTile.get(r) ?? tile;
      }
      return tile;
    }),
  );

  return {
    grid: nextGrid,
    moved: true,
    effectiveDelta: shift,
    unlockedCount: len,
  };
}
