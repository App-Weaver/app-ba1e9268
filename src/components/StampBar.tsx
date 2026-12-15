"use client";

import { Check, Lightbulb, Printer, RefreshCw, Sparkles, Stamp, Undo2 } from "lucide-react";
import type { GameStatus, ValidWord } from "@/engine/types";

interface StampBarProps {
  status: GameStatus;
  selectedWord: ValidWord | null;
  selectedLetters: string;
  validWordsCount: number;
  canUndo: boolean;
  feedbackText: string | null;
  aiTip: string | null;
  aiLoading: boolean;
  onStamp: () => void;
  onClearSelection: () => void;
  onUndo: () => void;
  onCycleWord: () => void;
  onFinishProofSheet: () => void;
  onNudge: () => void;
  onRequestAiTip: () => void;
  onNewPractice: () => void;
  onOpenProofSheet: () => void;
}

export function StampBar({
  status,
  selectedWord,
  selectedLetters,
  validWordsCount,
  canUndo,
  feedbackText,
  aiTip,
  aiLoading,
  onStamp,
  onClearSelection,
  onUndo,
  onCycleWord,
  onFinishProofSheet,
  onNudge,
  onRequestAiTip,
  onNewPractice,
  onOpenProofSheet,
}: StampBarProps) {
  const isComplete = status === "full_press" || status === "proof_sheet";
  const isFinalStamp = status === "final_stamp";

  return (
    <section className="flex w-full flex-col gap-2">
      {/* Compact inline feedback or AI tip banner */}
      {(feedbackText || aiTip) && (
        <div
          role="status"
          className="animate-notice-in flex items-center justify-between gap-2 rounded-xl border border-[#d6c9b8] bg-[#faf5ec] px-3 py-1.5 text-xs text-[#4a3e33]"
        >
          <span className="line-clamp-2">{feedbackText ?? aiTip}</span>
        </div>
      )}

      {/* Primary Stamp / Final-Stamp row */}
      <div className="flex items-center gap-2">
        {isComplete ? (
          <>
            <button
              type="button"
              onClick={onOpenProofSheet}
              className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#231e1a] px-4 text-sm font-bold text-[#f4ede2] shadow-sm transition hover:bg-[#352e28] active:scale-[0.98]"
            >
              <Printer className="h-4 w-4 text-[#d49a3a]" />
              View Proof Sheet
            </button>
            <button
              type="button"
              onClick={onNewPractice}
              className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#9e3b24] px-4 text-sm font-bold text-white shadow-sm transition hover:bg-[#87311d] active:scale-[0.98]"
            >
              <RefreshCw className="h-4 w-4" />
              Play Again
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              data-testid="stamp-word-button"
              onClick={onStamp}
              disabled={!selectedWord}
              className={`flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold shadow-sm transition active:scale-[0.98] ${
                selectedWord
                  ? "bg-[#9e3b24] text-white hover:bg-[#87311d]"
                  : "border border-[#d6c9b8] bg-[#ebe2d5] text-[#7c6d5f]"
              }`}
            >
              <Stamp className="h-4 w-4 shrink-0" />
              {selectedWord ? (
                <span className="flex items-center gap-1.5 truncate">
                  <span>Stamp {selectedWord.word}</span>
                  {selectedWord.multiplier > 1 && (
                    <span className="rounded bg-[#d49a3a] px-1.5 py-0.5 text-[11px] font-extrabold text-[#231e1a]">
                      {selectedWord.multiplier}×
                    </span>
                  )}
                  {(selectedWord.word.length >= 5 || selectedWord.multiplier >= 2) &&
                    status === "playing" && (
                      <span className="rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-bold">
                        +1 slide
                      </span>
                    )}
                  <span className="font-mono text-xs opacity-90">+{selectedWord.totalPoints}</span>
                </span>
              ) : selectedLetters.length > 0 ? (
                <span className="truncate">
                  {selectedLetters} — select 3–5 letter word
                </span>
              ) : (
                <span className="truncate">
                  {validWordsCount > 0
                    ? `${validWordsCount} aligned ${validWordsCount === 1 ? "word" : "words"} • Tap glint`
                    : "Slide rows or columns to form words"}
                </span>
              )}
            </button>

            {isFinalStamp && (
              <button
                type="button"
                data-testid="finish-proof-sheet"
                onClick={onFinishProofSheet}
                className="flex min-h-[48px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#231e1a] px-3.5 text-xs font-bold text-[#f4ede2] shadow-sm transition hover:bg-[#352e28] active:scale-[0.98]"
              >
                <Printer className="h-4 w-4 text-[#d49a3a]" />
                <span>Print Proof Sheet</span>
              </button>
            )}

            {selectedLetters.length > 0 && !isFinalStamp && (
              <button
                type="button"
                onClick={onClearSelection}
                aria-label="Clear selection"
                className="flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-xl border border-[#d6c9b8] bg-[#faf5ec] text-xs font-semibold text-[#6e6053] transition hover:bg-[#efe6d8] active:scale-95"
              >
                Clear
              </button>
            )}
          </>
        )}
      </div>

      {/* Bottom one-thumb action controls (>= 44px height) */}
      <div className="grid grid-cols-4 gap-1.5">
        <button
          type="button"
          data-testid="undo-button"
          onClick={onUndo}
          disabled={!canUndo}
          className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-[#d6c9b8] bg-[#faf5ec] px-2 text-xs font-semibold text-[#231e1a] transition hover:bg-[#efe6d8] active:scale-95 disabled:opacity-40"
        >
          <Undo2 className="h-3.5 w-3.5" />
          <span>Undo</span>
        </button>

        <button
          type="button"
          data-testid="cycle-word-button"
          onClick={onCycleWord}
          disabled={validWordsCount === 0 || isComplete}
          className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-[#d6c9b8] bg-[#faf5ec] px-2 text-xs font-semibold text-[#231e1a] transition hover:bg-[#efe6d8] active:scale-95 disabled:opacity-40"
        >
          <Check className="h-3.5 w-3.5 text-[#b87b22]" />
          <span>Words ({validWordsCount})</span>
        </button>

        <button
          type="button"
          data-testid="nudge-button"
          onClick={onNudge}
          disabled={isComplete}
          className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-[#d6c9b8] bg-[#faf5ec] px-2 text-xs font-semibold text-[#231e1a] transition hover:bg-[#efe6d8] active:scale-95 disabled:opacity-40"
        >
          <Lightbulb className="h-3.5 w-3.5 text-[#b87b22]" />
          <span>Nudge</span>
        </button>

        <button
          type="button"
          onClick={onRequestAiTip}
          disabled={aiLoading || isComplete}
          className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-[#d6c9b8] bg-[#faf5ec] px-2 text-xs font-semibold text-[#231e1a] transition hover:bg-[#efe6d8] active:scale-95 disabled:opacity-40"
        >
          <Sparkles className="h-3.5 w-3.5 text-[#9e3b24]" />
          <span>{aiLoading ? "…" : "AI Tip"}</span>
        </button>
      </div>
    </section>
  );
}
