"use client";

import { useState } from "react";
import { BookText, Eye, EyeOff, X } from "lucide-react";
import { getSolutionClues } from "@/engine/generator";
import type { GameState, SolutionClue } from "@/engine/types";

interface SolutionCluesModalProps {
  state: GameState;
  unlockedClueKeys: ReadonlySet<string>;
  onRequestRevealClue: (clue: SolutionClue) => void;
  onClose: () => void;
}

export function SolutionCluesModal({
  state,
  unlockedClueKeys,
  onRequestRevealClue,
  onClose,
}: SolutionCluesModalProps) {
  const isComplete = state.status === "full_press" || state.status === "proof_sheet";
  const [hiddenUnlockedKeys, setHiddenUnlockedKeys] = useState<Set<string>>(() => new Set());

  const clues = getSolutionClues(state.solutionGrid);
  const acrossClues = clues.filter((c) => c.direction === "across");
  const downClues = clues.filter((c) => c.direction === "down");

  function toggleReveal(clue: SolutionClue) {
    const key = `${clue.direction}-${clue.index}`;
    if (!unlockedClueKeys.has(key)) {
      onRequestRevealClue(clue);
      return;
    }
    setHiddenUnlockedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function formatProgressMask(clue: SolutionClue): string {
    const chars: string[] = [];
    for (let i = 0; i < 5; i++) {
      const tile =
        clue.direction === "across"
          ? state.grid[clue.index - 1]?.[i]
          : state.grid[i]?.[clue.index - 1];
      if (tile?.locked && tile.letter === clue.word[i]) {
        chars.push(tile.letter);
      } else {
        chars.push("_");
      }
    }
    return chars.join(" ");
  }

  function renderClueGroup(title: string, items: readonly SolutionClue[]) {
    if (items.length === 0) return null;
    return (
      <div>
        <h3 className="text-[11px] font-bold tracking-[0.14em] text-[#9e3b24] uppercase">
          {title}
        </h3>
        <ul className="mt-1.5 space-y-1.5">
          {items.map((clue) => {
            const key = `${clue.direction}-${clue.index}`;
            const isUnlocked = unlockedClueKeys.has(key);
            const showWord = isComplete || (isUnlocked && !hiddenUnlockedKeys.has(key));
            return (
              <li
                key={key}
                data-testid={`clue-item-${key}`}
                className="flex items-start justify-between gap-2 rounded-xl border border-[#dfd3c2] bg-white/80 px-3 py-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[11px] font-bold text-[#7c6d5f]">
                      {clue.index}
                      {clue.direction === "across" ? "A" : "D"}
                    </span>
                    <span className="font-mono text-[11px] font-bold tracking-widest text-[#231e1a]">
                      {showWord ? clue.word : formatProgressMask(clue)}
                    </span>
                    {isUnlocked && !isComplete && (
                      <span className="rounded bg-[#9e3b24]/10 px-1 py-0.2 font-mono text-[9px] font-bold text-[#9e3b24]">
                        0 pts
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 leading-snug text-[#4a3e33]">{clue.definition}</p>
                </div>
                {!isComplete && (
                  <button
                    type="button"
                    data-testid={`modal-clue-peek-${key}`}
                    onClick={() => toggleReveal(clue)}
                    title={
                      showWord
                        ? "Hide answer"
                        : isUnlocked
                          ? "Show answer"
                          : "Reveal answer (0 pts for this word)"
                    }
                    aria-label={
                      showWord
                        ? `Hide ${key} answer`
                        : isUnlocked
                          ? `Show ${key} answer`
                          : `Reveal ${key} answer`
                    }
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#dfd3c2] bg-[#faf5ec] text-[#6e6053] transition hover:bg-[#efe6d8] active:scale-95"
                  >
                    {showWord ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Crossword Clues & Definitions"
      data-testid="clues-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1a1511]/70 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="animate-sheet-in relative flex max-h-[82dvh] w-full max-w-sm flex-col rounded-2xl border-2 border-[#cbbca8] bg-[#faf5ec] p-5 text-[#231e1a] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Clues"
          className="absolute top-3 right-3 flex h-9 w-9 items-center justify-center rounded-lg text-[#6e6053] transition hover:bg-[#ece2d2]"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-[0.16em] text-[#9e3b24] uppercase">
          <BookText className="h-3.5 w-3.5" />
          <span>Crossword Clues</span>
        </div>
        <h2 className="mt-0.5 font-serif text-xl font-bold tracking-tight">
          Solution Word Definitions
        </h2>
        <p className="mt-0.5 text-[11px] text-[#6d5f52]">
          {isComplete
            ? "Intended 5-letter words for this press board."
            : "Clues for the intended solution words. Tap the eye icon to reveal (revealed words award 0 pts)."}
        </p>

        <div className="mt-3 flex-1 space-y-3 overflow-y-auto pr-0.5">
          {renderClueGroup("Across (Rows)", acrossClues)}
          {renderClueGroup("Down (Columns)", downClues)}
        </div>

        <button
          type="button"
          data-testid="clues-close-button"
          onClick={onClose}
          className="mt-4 flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#231e1a] px-4 text-xs font-bold text-[#f4ede2] transition hover:bg-[#352e28] active:scale-[0.98]"
        >
          Back to Board
        </button>
      </div>
    </div>
  );
}
