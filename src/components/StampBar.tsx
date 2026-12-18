"use client";

import { useState, type CSSProperties } from "react";
import { Calculator, Flag, Lightbulb, Printer, RefreshCw, Sparkles, Stamp, Undo2 } from "lucide-react";
import type { GameStatus, GameVariant, ValidWord } from "@/engine/types";

export interface StampScoreFloater {
  readonly id: number;
  readonly label: string;
  readonly points: number;
  readonly tone: "word" | "cross" | "combo" | "par";
  readonly offsetX: number;
  readonly delayMs: number;
}

interface StampBarProps {
  status: GameStatus;
  variant: GameVariant;
  lockedCount: number;
  slidesUsed: number;
  parSlides: number;
  stampCombo: number;
  nudgesRemaining: number;
  selectedWord: ValidWord | null;
  selectedLetters: string;
  validWordsCount: number;
  canUndo: boolean;
  feedbackText: string | null;
  aiTip: string | null;
  aiLoading: boolean;
  scoreFloaters: readonly StampScoreFloater[];
  onStamp: () => void;
  onClearSelection: () => void;
  onUndo: () => void;
  onOpenScoring: () => void;
  onFinishProofSheet: () => void;
  onNudge: () => void;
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
  nudgesRemaining,
  selectedWord,
  selectedLetters,
  validWordsCount,
  canUndo,
  feedbackText,
  aiTip,
  aiLoading,
  scoreFloaters,
  onStamp,
  onClearSelection,
  onUndo,
  onOpenScoring,
  onFinishProofSheet,
  onNudge,
  onRequestAiTip,
  onNewPractice,
  onOpenProofSheet,
}: StampBarProps) {
  const [confirmingFinish, setConfirmingFinish] = useState(false);
  const isComplete = status === "full_press" || status === "proof_sheet";
  const isImpossible = variant === "impossible";
  const showStandardEarlyPrint = !isImpossible && (status === "final_stamp" || slidesUsed >= parSlides);

  return (
    <section className="order-5 flex w-full shrink-0 flex-col gap-1.5 lg:order-none lg:gap-2">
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

      {/* Expanded pre-stamp bonus breakdown so players clearly see word + bonuses before stamping */}
      {!confirmingFinish && !isComplete && selectedWord && (
        <div
          data-testid="pre-stamp-bonus-preview"
          className="animate-notice-in flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-[#d49a3a]/50 bg-[#faf5ec] px-3 py-1.5 text-[11px] text-[#3a3027] shadow-2xs"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-md border border-[#dfd3c2] bg-white px-1.5 py-0.5 font-semibold text-[#231e1a]">
              Word <span className="font-mono">+{selectedWord.basePoints}</span>
            </span>
            {selectedWord.crossStampBonus > 0 && (
              <span className="rounded-md bg-[#d49a3a]/25 px-1.5 py-0.5 font-bold text-[#7a4f0a]">
                Cross-Stamp ({selectedWord.perpendicularCrossCount}×){" "}
                <span className="font-mono">+{selectedWord.crossStampBonus}</span>
              </span>
            )}
            {selectedWord.comboBonus > 0 && (
              <span className="rounded-md bg-[#9e3b24]/15 px-1.5 py-0.5 font-bold text-[#9e3b24]">
                Combo ({stampCombo + 1} in a row){" "}
                <span className="font-mono">+{selectedWord.comboBonus}</span>
              </span>
            )}
          </div>
          <span className="font-mono text-xs font-extrabold text-[#9e3b24]">
            Total +{selectedWord.totalPoints}
          </span>
        </div>
      )}

      {/* Compact inline feedback or AI tip banner */}
      {!confirmingFinish && !selectedWord && (feedbackText || aiTip) && (
        <div
          role="status"
          className="animate-notice-in flex items-center justify-between gap-2 rounded-xl border border-[#d6c9b8] bg-[#faf5ec] px-3 py-1 text-xs text-[#4a3e33]"
        >
          <span className="line-clamp-2">{feedbackText ?? aiTip}</span>
        </div>
      )}

      {/* Primary Stamp / Final-Stamp row with animated +x score floaters */}
      <div className="relative flex items-center gap-1.5">
        {scoreFloaters.length > 0 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-full z-30 flex justify-center"
          >
            {scoreFloaters.map((floater) => {
              const toneClass =
                floater.tone === "cross"
                  ? "border-[#b87b22] bg-[#d49a3a] text-[#231e1a]"
                  : floater.tone === "combo"
                    ? "border-[#87311d] bg-[#9e3b24] text-white"
                    : floater.tone === "par"
                      ? "border-[#2c6b4f] bg-[#2c6b4f] text-white"
                      : "border-[#3d352e] bg-[#231e1a] text-[#f4ede2]";
              return (
                <span
                  key={floater.id}
                  data-testid="stamp-score-floater"
                  style={
                    {
                      "--fx": `${floater.offsetX}px`,
                      animationDelay: `${floater.delayMs}ms`,
                    } as CSSProperties
                  }
                  className={`animate-score-float absolute bottom-0 whitespace-nowrap rounded-full border px-2.5 py-0.5 font-mono text-xs font-extrabold shadow-md ${toneClass}`}
                >
                  +{floater.points} {floater.label}
                </span>
              );
            })}
          </div>
        )}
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
              className={`flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-3.5 text-sm font-bold shadow-sm transition active:scale-[0.98] ${
                selectedWord
                  ? "bg-[#9e3b24] text-white hover:bg-[#87311d]"
                  : "border border-[#d6c9b8] bg-[#ebe2d5] text-[#7c6d5f]"
              }`}
            >
              <Stamp className="h-4 w-4 shrink-0" />
              {selectedWord ? (
                <span className="flex items-center gap-1.5 truncate">
                  <span>Stamp {selectedWord.word}</span>
                  <span className="rounded bg-white/20 px-1.5 py-0.5 font-mono text-xs font-extrabold text-white">
                    +{selectedWord.totalPoints}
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
            disabled={isComplete || nudgesRemaining <= 0}
            className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-[#d6c9b8] bg-[#faf5ec] px-2 text-xs font-semibold text-[#231e1a] transition hover:bg-[#efe6d8] active:scale-95 disabled:opacity-40"
          >
            <Lightbulb className="h-3.5 w-3.5 text-[#b87b22]" />
            <span>Nudge ({nudgesRemaining})</span>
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
