"use client";

import { Award, Calculator, Flame, Grid2x2Check, MinusCircle, Trophy, X } from "lucide-react";
import { CROSS_STAMP_BONUSES, type GameVariant } from "@/engine/types";

interface ScoringModalProps {
  variant: GameVariant;
  onClose: () => void;
}

export function ScoringModal({ variant, onClose }: ScoringModalProps) {
  const isImpossible = variant === "impossible";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="How Scoring Works"
      data-testid="scoring-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="animate-sheet-in flex max-h-[86dvh] w-full max-w-sm flex-col overflow-hidden rounded-2xl border border-[#d6c9b8] bg-[#faf5ec] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#e3d7c6] px-4 py-3">
          <div className="flex items-center gap-2">
            <Calculator className="h-4 w-4 text-[#9e3b24]" />
            <h2 className="text-sm font-extrabold tracking-tight text-[#231e1a]">Scoring</h2>
            <span className="rounded-full border border-[#d6c9b8] bg-[#efe6d8] px-2 py-0.5 text-[10px] font-bold uppercase text-[#5e5145]">
              {isImpossible ? "Impossible" : "Standard"}
            </span>
          </div>
          <button
            type="button"
            data-testid="scoring-close-button"
            onClick={onClose}
            aria-label="Close scoring guide"
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#d6c9b8] bg-white text-[#5e5145] transition hover:bg-[#efe6d8] active:scale-95"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto px-4 py-3 text-xs text-[#3a3027]">
          {/* Base Words */}
          <section className="rounded-xl border border-[#e3d7c6] bg-white p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-bold text-[#231e1a]">
                <Award className="h-3.5 w-3.5 text-[#9e3b24]" />
                <span>Words</span>
              </div>
              {!isImpossible && (
                <span className="font-mono text-xs font-extrabold text-[#9e3b24]">+100 / word</span>
              )}
            </div>
            {isImpossible ? (
              <div className="mt-2 grid grid-cols-3 gap-1.5 text-center font-mono text-[11px]">
                <div className="rounded-lg border border-[#e3d7c6] bg-[#faf5ec] py-1.5">
                  <div className="font-extrabold text-[#231e1a]">+100</div>
                  <div className="text-[10px] text-[#7c6d5f]">3 Letters</div>
                </div>
                <div className="rounded-lg border border-[#e3d7c6] bg-[#faf5ec] py-1.5">
                  <div className="font-extrabold text-[#231e1a]">+200</div>
                  <div className="text-[10px] text-[#7c6d5f]">4 Letters</div>
                </div>
                <div className="rounded-lg border border-[#e3d7c6] bg-[#faf5ec] py-1.5">
                  <div className="font-extrabold text-[#9e3b24]">+400</div>
                  <div className="text-[10px] text-[#7c6d5f]">5 Letters</div>
                </div>
              </div>
            ) : (
              <p className="mt-1 text-[11px] text-[#6d5f52]">
                Each aligned clue word stamped into place.
              </p>
            )}
          </section>

          {/* Cross-Stamp Bonus */}
          <section className="rounded-xl border border-[#e3d7c6] bg-white p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-bold text-[#231e1a]">
                <Grid2x2Check className="h-3.5 w-3.5 text-[#b87b22]" />
                <span>Cross-Stamp Bonus</span>
              </div>
              <span className="text-[10px] text-[#6d5f52]">Perpendicular crosses</span>
            </div>
            <div className="mt-2 grid grid-cols-5 gap-1 text-center font-mono text-[10px]">
              {CROSS_STAMP_BONUSES.slice(1).map((pts, idx) => (
                <div
                  key={idx + 1}
                  className="rounded-lg border border-[#e3d7c6] bg-[#faf5ec] py-1.5"
                >
                  <div className="font-extrabold text-[#231e1a]">+{pts}</div>
                  <div className="text-[9px] text-[#7c6d5f]">{idx + 1}×</div>
                </div>
              ))}
            </div>
          </section>

          {/* Combo Bonus */}
          <section className="flex items-center justify-between gap-3 rounded-xl border border-[#e3d7c6] bg-white p-3">
            <div>
              <div className="flex items-center gap-1.5 font-bold text-[#231e1a]">
                <Flame className="h-3.5 w-3.5 text-[#9e3b24]" />
                <span>Combo Bonus</span>
              </div>
              <p className="mt-0.5 text-[11px] text-[#6d5f52]">
                2nd+ stamp in a row without sliding
              </p>
            </div>
            <span className="shrink-0 font-mono text-xs font-extrabold text-[#9e3b24]">
              +100 each
            </span>
          </section>

          {/* Full Press Par Bonus */}
          <section className="rounded-xl border border-[#e3d7c6] bg-white p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-bold text-[#231e1a]">
                <Trophy className="h-3.5 w-3.5 text-[#b87b22]" />
                <span>Full Press Par Bonus</span>
              </div>
              <span className="text-[10px] text-[#6d5f52]">All 25 tiles</span>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-1.5 text-center font-mono text-[10px]">
              <div className="rounded-lg border border-[#e3d7c6] bg-[#faf5ec] px-1 py-1.5">
                <div className="font-extrabold text-[#231e1a]">+500</div>
                <div className="text-[9px] text-[#7c6d5f]">At Par</div>
              </div>
              <div className="rounded-lg border border-[#e3d7c6] bg-[#faf5ec] px-1 py-1.5">
                <div className="font-extrabold text-[#2c6b4f]">+100 / slide</div>
                <div className="text-[9px] text-[#7c6d5f]">Under (max +1.5k)</div>
              </div>
              <div className="rounded-lg border border-[#e3d7c6] bg-[#faf5ec] px-1 py-1.5">
                <div className="font-extrabold text-[#9e3b24]">−100 / slide</div>
                <div className="text-[9px] text-[#7c6d5f]">Over (min 0)</div>
              </div>
            </div>
          </section>

          {/* Deductions (Standard mode) */}
          {!isImpossible && (
            <section className="flex items-center justify-between gap-2 rounded-xl border border-[#e3d7c6] bg-white px-3 py-2.5 text-[11px]">
              <span className="flex items-center gap-1.5 font-bold text-[#231e1a]">
                <MinusCircle className="h-3.5 w-3.5 text-[#b91c1c]" />
                <span>Hints</span>
              </span>
              <span className="font-mono font-semibold text-[#5e5145]">
                Nudge <span className="text-[#b91c1c]">−50</span> · Reveal{" "}
                <span className="text-[#9e3b24]">0 pts</span>
              </span>
            </section>
          )}
        </div>

        <div className="border-t border-[#e3d7c6] px-4 py-2.5">
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[42px] w-full items-center justify-center rounded-xl bg-[#231e1a] px-4 text-xs font-bold text-[#f4ede2] transition hover:bg-[#352e28] active:scale-[0.98]"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
