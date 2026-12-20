"use client";

import type { PointerEvent as ReactPointerEvent } from "react";
import type { Tile as TileModel } from "@/engine/types";

export interface TileReplaySlide {
  dxCells: number;
  dyCells: number;
  durationMs: number;
  isWrapping: boolean;
}

interface TileProps {
  tile: TileModel;
  r: number;
  c: number;
  isValidHint: boolean;
  isSelected: boolean;
  isCrossPreview?: boolean;
  justStamped: boolean;
  dragTranslateX: number;
  dragTranslateY: number;
  isDraggingLane: boolean;
  replaySlide?: TileReplaySlide | null;
  disableRestTransition?: boolean;
  onPointerDown: (r: number, c: number, e: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerMove: (e: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerUp: (e: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerCancel: (e: ReactPointerEvent<HTMLButtonElement>) => void;
}

export function Tile({
  tile,
  r,
  c,
  isValidHint,
  isSelected,
  isCrossPreview = false,
  justStamped,
  dragTranslateX,
  dragTranslateY,
  isDraggingLane,
  replaySlide = null,
  disableRestTransition = false,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
}: TileProps) {
  const isCrossPreviewLocked = tile.locked && isCrossPreview;
  const isBrass = tile.locked && tile.intersections > 0;
  const isRiveted = Boolean(tile.riveted);
  const isSelectedRiveted = tile.locked && isRiveted && isSelected;
  const isSlidingTile = isDraggingLane && !tile.locked;
  const isReplaySliding = Boolean(replaySlide) && !tile.locked;

  // Unlocked tiles glide UNDERNEATH pinned locked tiles during Skip-Wrap drag or replay
  const zIndexClass = tile.locked
    ? "z-20"
    : isReplaySliding && replaySlide?.isWrapping
      ? "z-[5]"
      : isSlidingTile || isReplaySliding
        ? "z-10"
        : isSelected
          ? "z-15"
          : "z-10";

  const transformStyle = isSlidingTile
    ? {
        transform: `translate3d(${dragTranslateX}px, ${dragTranslateY}px, 0)`,
        transition: "none",
      }
    : isReplaySliding && replaySlide
      ? {
          transform: `translate3d(calc(${replaySlide.dxCells} * (100% + var(--board-gap, 6px))), calc(${replaySlide.dyCells} * (100% + var(--board-gap, 6px))), 0)`,
          transition: `transform ${replaySlide.durationMs}ms cubic-bezier(0.22, 1, 0.36, 1), opacity ${replaySlide.durationMs}ms ease`,
          opacity: replaySlide.isWrapping ? 0.8 : 1,
        }
      : {
          transform: isSelected && !tile.locked ? "translate3d(0, -2px, 0) scale(1.03)" : "translate3d(0, 0, 0)",
          transition: disableRestTransition
            ? "none"
            : "transform 190ms cubic-bezier(0.22, 1, 0.36, 1)",
        };

  const surfaceClass = tile.locked
    ? isCrossPreviewLocked || isSelectedRiveted
      ? "bg-gradient-to-b from-[#3b3228] to-[#26201a] text-[#f7e7c4] border-2 border-[#9e3b24] shadow-[inset_0_2px_6px_rgba(0,0,0,0.65),0_0_0_1px_rgba(158,59,36,0.4)]"
      : isBrass
        ? "bg-gradient-to-b from-[#3b3228] to-[#26201a] text-[#f7e7c4] border-2 border-[#d49a3a] shadow-[inset_0_2px_6px_rgba(0,0,0,0.65),0_0_0_1px_rgba(212,154,58,0.35)]"
        : "bg-gradient-to-b from-[#332d28] to-[#26211d] text-[#f2eadf] border border-[#4a4139] shadow-[inset_0_2px_6px_rgba(0,0,0,0.7)]"
    : isSelected
      ? "bg-gradient-to-b from-[#fffaf2] to-[#f0e0ca] text-[#9e3b24] border-2 border-[#9e3b24] shadow-[0_4px_0_#7d2c19,0_0_0_2px_rgba(158,59,36,0.28)]"
      : isValidHint
        ? "bg-gradient-to-b from-[#faf6ef] to-[#e6ddd0] text-[#1f1a17] border border-[#d49a3a] tile-glint"
        : "bg-gradient-to-b from-[#f3efe8] to-[#dcd5c9] text-[#211c18] border border-[#c7bfb2] shadow-[0_4px_0_#9b9387,inset_0_1px_0_rgba(255,255,255,0.8)]";

  return (
    <button
      type="button"
      data-testid={`tile-${r}-${c}`}
      data-locked={tile.locked ? "true" : "false"}
      data-riveted={isRiveted ? "true" : "false"}
      data-valid-word-hint={isValidHint ? "true" : "false"}
      data-selected={isSelected ? "true" : "false"}
      data-cross-preview={isCrossPreview ? "true" : "false"}
      data-replay-sliding={isReplaySliding ? "true" : "false"}
      aria-label={`Row ${r + 1} column ${c + 1}, letter ${tile.letter}${isRiveted ? ", riveted anchor" : tile.locked ? ", locked" : ""}${isValidHint ? ", part of valid word" : ""}`}
      onPointerDown={(e) => onPointerDown(r, c, e)}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      style={transformStyle}
      className={`relative flex aspect-square w-full select-none items-center justify-center rounded-lg font-serif text-[min(clamp(1.35rem,6vw,1.85rem),11cqi)] font-bold tracking-tight touch-none focus-visible:ring-2 focus-visible:ring-[#d49a3a] focus-visible:outline-none lg:rounded-xl lg:text-[min(2rem,11cqi)] xl:text-[min(2.35rem,11cqi)] 2xl:rounded-2xl 2xl:text-[min(3rem,11cqi)] 3xl:text-[min(3.75rem,11cqi)] ${tile.locked ? "cursor-pointer" : "cursor-grab active:cursor-grabbing"} ${zIndexClass} ${surfaceClass} ${justStamped ? "animate-ink-stamp" : ""}`}
    >
      <span className="leading-none">{tile.letter}</span>

      {/* Subtle glint dot on valid-word unlocked tiles */}
      {isValidHint && !tile.locked && !isSelected && (
        <span
          aria-hidden="true"
          className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-[#d49a3a]"
        />
      )}

      {/* Stud indicator on perpendicular intersections (brown preview when selected, yellow once stamped) */}
      {(isCrossPreviewLocked || isBrass) && (
        <span
          aria-hidden="true"
          data-testid={isCrossPreviewLocked ? `tile-cross-dot-${r}-${c}` : undefined}
          className={
            isCrossPreviewLocked
              ? "absolute right-1 bottom-1 h-2 w-2 rounded-full bg-[#9e3b24] shadow-[0_0_4px_rgba(158,59,36,0.85)]"
              : "absolute right-1 bottom-1 h-2 w-2 rounded-full bg-[#e3ab44] shadow-[0_0_4px_rgba(227,171,68,0.85)]"
          }
        />
      )}

      {/* Four corner rivets on pre-locked Riveted anchor tiles (hidden when highlighted as a cross letter) */}
      {isRiveted && !isCrossPreviewLocked && (
        <>
          <span aria-hidden="true" className="absolute top-1 left-1 h-1 w-1 rounded-full bg-[#9a8d7e]" />
          <span aria-hidden="true" className="absolute top-1 right-1 h-1 w-1 rounded-full bg-[#9a8d7e]" />
          <span aria-hidden="true" className="absolute bottom-1 left-1 h-1 w-1 rounded-full bg-[#9a8d7e]" />
          {!isBrass && (
            <span aria-hidden="true" className="absolute right-1 bottom-1 h-1 w-1 rounded-full bg-[#9a8d7e]" />
          )}
        </>
      )}

      {/* Flush lock notch on standard locked tiles */}
      {tile.locked && !isBrass && !isRiveted && (
        <span
          aria-hidden="true"
          className="absolute right-1 bottom-1 h-1.5 w-1.5 rounded-full bg-[#6d6258]"
        />
      )}
    </button>
  );
}
