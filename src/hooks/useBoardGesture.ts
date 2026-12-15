"use client";

import { useCallback, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { BOARD_SIZE, type Axis, type Grid } from "@/engine/types";

const AXIS_LOCK_THRESHOLD_PX = 8;

export interface ActiveDragState {
  readonly axis: Axis;
  readonly laneIndex: number;
  readonly offsetPx: number;
  readonly detentSteps: number;
  readonly cellPitchPx: number;
}

interface GestureOptions {
  grid: Grid;
  canSlide: boolean;
  onCommitSlide: (axis: Axis, index: number, delta: number) => void;
  onTapTile: (r: number, c: number) => void;
  onDetentTick: () => void;
}

interface InternalPointer {
  pointerId: number;
  startX: number;
  startY: number;
  startR: number;
  startC: number;
  lockedAxis: Axis | null;
  lastDetent: number;
  cellPitchPx: number;
}

export function useBoardGesture({
  grid,
  canSlide,
  onCommitSlide,
  onTapTile,
  onDetentTick,
}: GestureOptions) {
  const boardRef = useRef<HTMLDivElement | null>(null);
  const pointerRef = useRef<InternalPointer | null>(null);
  const [dragState, setDragState] = useState<ActiveDragState | null>(null);

  const measureCellPitch = useCallback((): number => {
    const el = boardRef.current;
    if (!el) return 64;
    const rect = el.getBoundingClientRect();
    // 5 cells spanning inner frame width
    return Math.max(40, (rect.width - 16) / BOARD_SIZE);
  }, []);

  const handleTilePointerDown = useCallback(
    (r: number, c: number, event: ReactPointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0 && event.pointerType === "mouse") return;
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Ignore if capture not supported
      }

      pointerRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        startR: r,
        startC: c,
        lockedAxis: null,
        lastDetent: 0,
        cellPitchPx: measureCellPitch(),
      };
    },
    [measureCellPitch],
  );

  const handleTilePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      const p = pointerRef.current;
      if (!p || p.pointerId !== event.pointerId) return;
      if (!canSlide) return;

      const dx = event.clientX - p.startX;
      const dy = event.clientY - p.startY;

      if (!p.lockedAxis) {
        if (Math.hypot(dx, dy) < AXIS_LOCK_THRESHOLD_PX) {
          return;
        }
        p.lockedAxis = Math.abs(dx) >= Math.abs(dy) ? "row" : "col";
      }

      const laneIndex = p.lockedAxis === "row" ? p.startR : p.startC;

      // Count unlocked tiles in this lane
      let unlockedCount = 0;
      for (let i = 0; i < BOARD_SIZE; i++) {
        const tile = p.lockedAxis === "row" ? grid[laneIndex][i] : grid[i][laneIndex];
        if (!tile.locked) unlockedCount++;
      }
      if (unlockedCount < 2) {
        setDragState(null);
        return;
      }

      const rawOffset = p.lockedAxis === "row" ? dx : dy;
      const detentSteps = Math.round(rawOffset / p.cellPitchPx);

      if (detentSteps !== p.lastDetent) {
        p.lastDetent = detentSteps;
        onDetentTick();
      }

      setDragState({
        axis: p.lockedAxis,
        laneIndex,
        offsetPx: rawOffset,
        detentSteps,
        cellPitchPx: p.cellPitchPx,
      });
    },
    [canSlide, grid, onDetentTick],
  );

  const finishPointer = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>, cancelled: boolean) => {
      const p = pointerRef.current;
      if (!p || p.pointerId !== event.pointerId) return;
      pointerRef.current = null;

      try {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      } catch {
        // Ignore
      }

      setDragState(null);

      if (cancelled) return;

      if (!p.lockedAxis) {
        onTapTile(p.startR, p.startC);
        return;
      }

      if (!canSlide) return;

      const rawOffset =
        p.lockedAxis === "row" ? event.clientX - p.startX : event.clientY - p.startY;
      const detentSteps = Math.round(rawOffset / p.cellPitchPx);
      const laneIndex = p.lockedAxis === "row" ? p.startR : p.startC;

      // Returning to origin before release (detentSteps === 0) cancels cleanly with 0 slide cost
      if (detentSteps !== 0) {
        onCommitSlide(p.lockedAxis, laneIndex, detentSteps);
      }
    },
    [canSlide, onCommitSlide, onTapTile],
  );

  const handleTilePointerUp = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => finishPointer(event, false),
    [finishPointer],
  );

  const handleTilePointerCancel = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => finishPointer(event, true),
    [finishPointer],
  );

  return {
    boardRef,
    dragState,
    handleTilePointerDown,
    handleTilePointerMove,
    handleTilePointerUp,
    handleTilePointerCancel,
  };
}
