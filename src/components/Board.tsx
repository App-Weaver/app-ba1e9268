"use client";

import type { PointerEvent as ReactPointerEvent, RefObject } from "react";
import { positiveMod } from "@/engine/skipWrap";
import { BOARD_SIZE, type Coord, type Grid, type NudgeHint, type ValidWord } from "@/engine/types";
import type { ActiveDragState } from "@/hooks/useBoardGesture";
import { ParticleBurst, type BurstEvent } from "./ParticleBurst";
import { Tile, type TileReplaySlide } from "./Tile";

export interface ReplaySlideAnimation {
  axis: "row" | "col";
  index: number;
  delta: number;
  durationMs: number;
}

interface BoardProps {
  boardRef: RefObject<HTMLDivElement | null>;
  grid: Grid;
  validWords: readonly ValidWord[];
  selectedCoords: readonly Coord[];
  recentlyStampedKeys: ReadonlySet<string>;
  dragState: ActiveDragState | null;
  nudgeHint: NudgeHint | null;
  replayAnimation?: ReplaySlideAnimation | null;
  isReplaying?: boolean;
  showTrackNumerals?: boolean;
  shakeLevel: "none" | "sm" | "lg";
  bursts: readonly BurstEvent[];
  onTilePointerDown: (r: number, c: number, e: ReactPointerEvent<HTMLButtonElement>) => void;
  onTilePointerMove: (e: ReactPointerEvent<HTMLButtonElement>) => void;
  onTilePointerUp: (e: ReactPointerEvent<HTMLButtonElement>) => void;
  onTilePointerCancel: (e: ReactPointerEvent<HTMLButtonElement>) => void;
}

/**
 * Computes visual wrap-around pixel translation for an unlocked tile in the actively dragged lane
 * so the player sees Skip-Wrap looping smoothly around board edges and underneath locked tiles.
 */
function computeWrapOffset(
  grid: Grid,
  drag: ActiveDragState | null,
  r: number,
  c: number,
): { tx: number; ty: number; inLane: boolean } {
  if (!drag) return { tx: 0, ty: 0, inLane: false };
  const inLane =
    (drag.axis === "row" && r === drag.laneIndex) ||
    (drag.axis === "col" && c === drag.laneIndex);
  if (!inLane) return { tx: 0, ty: 0, inLane: false };

  const tile = grid[r][c];
  if (tile.locked) return { tx: 0, ty: 0, inLane: true };

  // Collect unlocked slot positions in this lane
  const unlockedSlots: number[] = [];
  for (let i = 0; i < BOARD_SIZE; i++) {
    const t = drag.axis === "row" ? grid[drag.laneIndex][i] : grid[i][drag.laneIndex];
    if (!t.locked) unlockedSlots.push(i);
  }
  const len = unlockedSlots.length;
  if (len < 2) return { tx: 0, ty: 0, inLane: false };

  const currentSlot = drag.axis === "row" ? c : r;
  const unlockedIdx = unlockedSlots.indexOf(currentSlot);
  if (unlockedIdx === -1) return { tx: 0, ty: 0, inLane: false };

  // Fractional step progress along unlocked slots
  const stepFloat = drag.offsetPx / drag.cellPitchPx;
  const wholeSteps = Math.floor(stepFloat);
  const frac = stepFloat - wholeSteps;

  const fromSlot = unlockedSlots[positiveMod(unlockedIdx + wholeSteps, len)];
  const toSlot = unlockedSlots[positiveMod(unlockedIdx + wholeSteps + 1, len)];

  // Interpolate between fromSlot and toSlot; clamp wrap jump smoothly
  let targetSlotPos: number;
  if (Math.abs(toSlot - fromSlot) <= BOARD_SIZE - 1) {
    targetSlotPos = fromSlot + (toSlot - fromSlot) * frac;
  } else {
    targetSlotPos = fromSlot;
  }

  const deltaPx = (targetSlotPos - currentSlot) * drag.cellPitchPx;
  return drag.axis === "row"
    ? { tx: deltaPx, ty: 0, inLane: true }
    : { tx: 0, ty: deltaPx, inLane: true };
}

/**
 * Computes per-tile Skip-Wrap cell displacement for an animated replay slide.
 */
function computeReplayTileAnimation(
  grid: Grid,
  anim: ReplaySlideAnimation | null | undefined,
  r: number,
  c: number,
): TileReplaySlide | null {
  if (!anim) return null;
  const inLane =
    (anim.axis === "row" && r === anim.index) ||
    (anim.axis === "col" && c === anim.index);
  if (!inLane) return null;

  const tile = grid[r][c];
  if (tile.locked) return null;

  const unlockedSlots: number[] = [];
  for (let i = 0; i < BOARD_SIZE; i++) {
    const t = anim.axis === "row" ? grid[anim.index][i] : grid[i][anim.index];
    if (!t.locked) unlockedSlots.push(i);
  }
  const len = unlockedSlots.length;
  if (len < 2) return null;

  const currentSlot = anim.axis === "row" ? c : r;
  const unlockedIdx = unlockedSlots.indexOf(currentSlot);
  if (unlockedIdx === -1) return null;

  const destSlot = unlockedSlots[positiveMod(unlockedIdx + anim.delta, len)];
  const slotDelta = destSlot - currentSlot;
  if (slotDelta === 0) return null;

  const isWrapping = Math.sign(slotDelta) !== Math.sign(anim.delta);
  return anim.axis === "row"
    ? { dxCells: slotDelta, dyCells: 0, durationMs: anim.durationMs, isWrapping }
    : { dxCells: 0, dyCells: slotDelta, durationMs: anim.durationMs, isWrapping };
}

export function Board({
  boardRef,
  grid,
  validWords,
  selectedCoords,
  recentlyStampedKeys,
  dragState,
  nudgeHint,
  replayAnimation = null,
  isReplaying = false,
  showTrackNumerals = true,
  shakeLevel,
  bursts,
  onTilePointerDown,
  onTilePointerMove,
  onTilePointerUp,
  onTilePointerCancel,
}: BoardProps) {
  const hintKeys = new Set<string>();
  for (const vw of validWords) {
    for (const pt of vw.coords) {
      hintKeys.add(`${pt.r},${pt.c}`);
    }
  }

  const selectedKeys = new Set(selectedCoords.map((pt) => `${pt.r},${pt.c}`));

  const shakeClass =
    shakeLevel === "lg"
      ? "animate-shake-lg"
      : shakeLevel === "sm"
        ? "animate-shake-sm"
        : "";

  return (
    <div
      ref={boardRef}
      data-testid="letterpress-board"
      className={`relative mx-auto aspect-square w-full max-w-[min(312px,38dvh)] touch-none select-none rounded-2xl border-[3px] border-[#3d352e] bg-[#231e1a] p-2 shadow-[0_10px_24px_rgba(35,30,26,0.24),inset_0_2px_8px_rgba(0,0,0,0.65)] lg:max-w-[min(450px,54dvh)] lg:rounded-3xl lg:p-3 ${shakeClass}`}
    >
      {/* Decorative cast-iron corner rivets */}
      <span aria-hidden="true" className="absolute top-1.5 left-1.5 h-1.5 w-1.5 rounded-full bg-[#52483f] lg:top-2 lg:left-2" />
      <span aria-hidden="true" className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-[#52483f] lg:top-2 lg:right-2" />
      <span aria-hidden="true" className="absolute bottom-1.5 left-1.5 h-1.5 w-1.5 rounded-full bg-[#52483f] lg:bottom-2 lg:left-2" />
      <span aria-hidden="true" className="absolute right-1.5 bottom-1.5 h-1.5 w-1.5 rounded-full bg-[#52483f] lg:right-2 lg:bottom-2" />

      {/* Frame track numerals (Standard mode only; hidden in Impossible mode) */}
      {showTrackNumerals && (
        <>
          <div
            aria-hidden="true"
            data-testid="frame-track-numerals-top"
            className="pointer-events-none absolute top-[1px] right-3 left-3 grid grid-cols-5 text-center font-mono text-[8px] leading-none font-bold text-[#c7b8a1]/80 lg:top-[2px] lg:right-4 lg:left-4 lg:text-[9px]"
          >
            <span>1</span>
            <span>2</span>
            <span>3</span>
            <span>4</span>
            <span>5</span>
          </div>
          <div
            aria-hidden="true"
            data-testid="frame-track-numerals-left"
            className="pointer-events-none absolute top-3 bottom-3 left-[2px] grid grid-rows-5 items-center font-mono text-[8px] leading-none font-bold text-[#c7b8a1]/80 lg:top-4 lg:bottom-4 lg:left-[3px] lg:text-[9px]"
          >
            <span>1</span>
            <span>2</span>
            <span>3</span>
            <span>4</span>
            <span>5</span>
          </div>
        </>
      )}

      {/* 5x5 recessed metal frame */}
      <div className="relative grid h-full w-full grid-cols-5 grid-rows-5 gap-1.5 overflow-hidden rounded-xl bg-[#181411] p-1.5 shadow-[inset_0_2px_8px_rgba(0,0,0,0.85)] [--board-gap:6px] lg:gap-2 lg:rounded-2xl lg:p-2 lg:[--board-gap:8px]">
        {/* Diegetic brass lane highlight when Nudge is active */}
        {nudgeHint && (
          <div
            aria-hidden="true"
            data-testid="nudge-lane-highlight"
            className="pointer-events-none absolute z-0 rounded-lg border-2 border-[#e3ab44]/85 bg-[#e3ab44]/15 transition-all duration-200"
            style={
              nudgeHint.axis === "row"
                ? {
                    left: "4px",
                    right: "4px",
                    top: `calc(${nudgeHint.index * 20}% + 3px)`,
                    height: "calc(20% - 6px)",
                  }
                : {
                    top: "4px",
                    bottom: "4px",
                    left: `calc(${nudgeHint.index * 20}% + 3px)`,
                    width: "calc(20% - 6px)",
                  }
            }
          />
        )}
        {grid.map((row, r) =>
          row.map((tile, c) => {
            const key = `${r},${c}`;
            const { tx, ty, inLane } = computeWrapOffset(grid, dragState, r, c);
            const replaySlide = computeReplayTileAnimation(grid, replayAnimation, r, c);
            return (
              <Tile
                key={tile.id}
                tile={tile}
                r={r}
                c={c}
                isValidHint={hintKeys.has(key)}
                isSelected={selectedKeys.has(key)}
                justStamped={recentlyStampedKeys.has(key)}
                dragTranslateX={tx}
                dragTranslateY={ty}
                isDraggingLane={inLane}
                replaySlide={replaySlide}
                disableRestTransition={isReplaying}
                onPointerDown={onTilePointerDown}
                onPointerMove={onTilePointerMove}
                onPointerUp={onTilePointerUp}
                onPointerCancel={onTilePointerCancel}
              />
            );
          }),
        )}
      </div>

      <ParticleBurst bursts={bursts} />
    </div>
  );
}
