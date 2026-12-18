"use client";

import { useState } from "react";
import { Calculator, Flag, Lightbulb, Printer, RefreshCw, Sparkles, Stamp, Undo2, X } from "lucide-react";
import type { GameStatus, GameVariant, ValidWord } from "@/engine/types";

interface StampBarProps {
  status: GameStatus;
  variant: GameVariant;
  lockedCount: number;
  slidesUsed: number;
  parSlides: number;
  stampCombo: number;
  selectedWord: ValidWord | null;
  selectedLetters: string;
  validWordsCount: number;
  canUndo: boolean;
  nudgeMessage: string | null;
  feedbackText: string | null;
  aiTip: string | null;
  aiLoading: boolean;
  onStamp: () => void;
  onClearSelection: () => void;
  onUndo: () => void;
  onOpenScoring: () => void;
  onFinishProofSheet: () => void;
  onNudge: () => void;
  onDismissNudge: () => void;
  onRequestAiTip: () => void;
  onNewPractice: () => void;
  onOpenProofSheet: () => void;
}

export function StampBar({
  status,
  variant,
  lockedCount,
  slidesUsed,
  parSlides,
  stampCombo,
  selectedWord,
  selectedLetters,
  validWordsCount,
  canUndo,
  nudgeMessage,
  feedbackText,
  aiTip,
  aiLoading,
  onStamp,
  onClearSelection,
  onUndo,
  onOpenScoring,
  onFinishProofSheet,
  onNudge,
  onDismissNudge,
  onRequestAiTip,
  onNewPractice,
  onOpenProofSheet,
}: StampBarProps) {
  const [confirmingFinish, setConfirmingFinish] = useState(false);
  const isComplete = status === "full_press" || status === "proof_sheet";
  const isImpossible = variant === "impossible";
  const showStandardEarlyPrint = !isImpossible && (status === "final_stamp" || slidesUsed >= parSlides);

  return (
    <section className="order-5 mt-auto flex w-full shrink-0 flex-col gap-1.5 lg:order-none lg:mt-0 lg:gap-2">
      {/* Confirmation bar for early Finish Proof Sheet in Impossible mode */}
      {confirmingFinish && !isComplete && (
        <div
          role="alertdialog"
          aria-label="Confirm finish proof sheet"
          data-testid="finish-confirm-bar"
          className="animate-notice-in flex items-center justify-between gap-2 rounded-xl border border-[#9e3b24]/40 bg-[#faf5ec] px-3 py-1.5 text-xs text-[#231e1a] shadow-xs"
        >
          <span className="leading-snug">
            Finish early with <strong>{lockedCount}/25</strong> locked? (0 Par Bonus)
          </span>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              data-testid="finish-confirm-cancel"
              onClick={() => setConfirmingFinish(false)}
              className="rounded-lg border border-[#d6c9b8] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#5e5145] hover:bg-[#efe6d8]"
            >
              Cancel
            </button>
            <button
              type="button"
              data-testid="finish-confirm-yes"
              onClick={() => {
                setConfirmingFinish(false);
                onFinishProofSheet();
              }}
              className="rounded-lg bg-[#9e3b24] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#87311d]"
            >
              Finish
            </button>
          </div>
        </div>
      )}

      {/* Persistent nudge output banner — stays visible until the user dismisses it */}
      {!confirmingFinish && nudgeMessage && (
        <div
          role="status"
          data-testid="nudge-output-banner"
          className="animate-notice-in flex items-center justify-between gap-2 rounded-xl border border-[#d49a3a]/60 bg-[#fdf6e7] px-3 py-1.5 text-xs font-medium text-[#3a2c1c] shadow-xs"
        >
          <span className="flex min-w-0 items-center gap-1.5 leading-snug">
            <Lightbulb className="h-3.5 w-3.5 shrink-0 text-[#b4761c]" />
            <span>{nudgeMessage}</span>
          </span>
          <button
            type="button"
            data-testid="nudge-output-dismiss"
            onClick={onDismissNudge}
            aria-label="Dismiss nudge"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#6b563c] transition hover:bg-[#efe1c2] hover:text-[#231e1a] active:scale-95"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Compact inline feedback or AI tip banner */}
      {!confirmingFinish && !nudgeMessage && !selectedWord && (feedbackText || aiTip) && (
        <div
          role="status"
          className="animate-notice-in flex items-center justify-between gap-2 rounded-xl border border-[#d6c9b8] bg-[#faf5ec] px-3 py-1 text-xs text-[#4a3e33]"
        >
          <span className="line-clamp-2">{feedbackText ?? aiTip}</span>
        </div>
      )}

      {/* Primary Stamp / Final-Stamp row */}
      <div className="relative flex items-center gap-1.5">
        {isComplete ? (
          <>
            <button
              type="button"
              onClick={onOpenProofSheet}
              className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#231e1a] px-4 text-sm font-bold text-[#f4ede2] shadow-sm transition hover:bg-[#352e28] active:scale-[0.98]"
            >
              <Printer className="h-4 w-4 text-[#d49a3a]" />
              View Proof Sheet
            </button>
            <button
              type="button"
              onClick={onNewPractice}
              className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#9e3b24] px-4 text-sm font-bold text-white shadow-sm transition hover:bg-[#87311d] active:scale-[0.98]"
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
              className={`flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl px-3.5 py-1.5 text-sm font-bold shadow-sm transition active:scale-[0.98] ${
                selectedWord
                  ? "bg-[#9e3b24] text-white hover:bg-[#87311d]"
                  : "border border-[#d6c9b8] bg-[#ebe2d5] text-[#7c6d5f]"
              }`}
            >
              <Stamp className="h-4 w-4 shrink-0" />
              {selectedWord ? (
                <span className="flex min-w-0 flex-col items-center leading-tight">
                  <span className="flex items-center gap-1.5">
                    <span>Stamp {selectedWord.word}</span>
                    <span className="rounded bg-white/20 px-1.5 py-0.5 font-mono text-xs font-extrabold text-white">
                      +{selectedWord.totalPoints}
                    </span>
                  </span>
                  <span
                    data-testid="stamp-button-bonuses"
                    className="mt-0.5 flex flex-wrap items-center justify-center gap-x-1.5 font-mono text-[10px] font-semibold text-white/90"
                  >
                    {selectedWord.revealedPenalty ? (
                      <span>Revealed clue · 0 pts</span>
                    ) : (
                      <>
                        <span>Word +{selectedWord.basePoints}</span>
                        {selectedWord.crossStampBonus > 0 && (
                          <span>
                            · Cross ({selectedWord.perpendicularCrossCount}×) +{selectedWord.crossStampBonus}
                          </span>
                        )}
                        {selectedWord.comboBonus > 0 && (
                          <span>
                            · Combo ({stampCombo + 1}×) +{selectedWord.comboBonus}
                          </span>
                        )}
                      </>
                    )}
                  </span>
                </span>
              ) : selectedLetters.length > 0 ? (
                <span className="truncate">
                  {selectedLetters} — {isImpossible ? "select 3–5 letter word" : "select an aligned clue"}
                </span>
              ) : (
                <span className="truncate">
                  {validWordsCount > 0
                    ? `${validWordsCount} aligned ${validWordsCount === 1 ? (isImpossible ? "word" : "clue") : isImpossible ? "words" : "clues"} • Tap glowing letters`
                    : isImpossible
                      ? "Slide rows or columns to form words"
                      : "Slide rows or columns to align clues"}
                </span>
              )}
            </button>

            {showStandardEarlyPrint && (
              <button
                type="button"
                data-testid="finish-proof-sheet"
                onClick={onFinishProofSheet}
                className="flex min-h-[48px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#231e1a] px-3.5 text-xs font-bold text-[#f4ede2] shadow-sm transition hover:bg-[#352e28] active:scale-[0.98]"
              >
                <Printer className="h-4 w-4 text-[#d49a3a]" />
                <span>Print</span>
              </button>
            )}

            {selectedLetters.length > 0 && !showStandardEarlyPrint && (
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
          data-testid="scoring-button"
          onClick={onOpenScoring}
          className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-[#d6c9b8] bg-[#faf5ec] px-2 text-xs font-semibold text-[#231e1a] transition hover:bg-[#efe6d8] active:scale-95"
        >
          <Calculator className="h-3.5 w-3.5 text-[#b87b22]" />
          <span>Scoring</span>
        </button>

        {isImpossible ? (
          <button
            type="button"
            data-testid="finish-proof-sheet"
            onClick={() => setConfirmingFinish((prev) => !prev)}
            disabled={isComplete}
            className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-[#d6c9b8] bg-[#faf5ec] px-2 text-xs font-semibold text-[#231e1a] transition hover:bg-[#efe6d8] active:scale-95 disabled:opacity-40"
          >
            <Flag className="h-3.5 w-3.5 text-[#9e3b24]" />
            <span>Finish</span>
          </button>
        ) : (
          <button
            type="button"
            data-testid="nudge-button"
            onClick={onNudge}
            disabled={isComplete}
            title="Get a nudge (-50 pts)"
            className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-[#d6c9b8] bg-[#faf5ec] px-2 text-xs font-semibold text-[#231e1a] transition hover:bg-[#efe6d8] active:scale-95 disabled:opacity-40"
          >
            <Lightbulb className="h-3.5 w-3.5 text-[#b87b22]" />
            <span>Nudge</span>
          </button>
        )}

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
