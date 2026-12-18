"use client";

import { Award, Calculator, Flame, Grid2x2Check, Trophy, X } from "lucide-react";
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
        className="animate-sheet-in flex max-h-[86dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[#d6c9b8] bg-[#faf5ec] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#e3d7c6] px-4 py-3">
          <div className="flex items-center gap-2">
            <Calculator className="h-4 w-4 text-[#9e3b24]" />
            <div>
              <h2 className="text-sm font-extrabold tracking-tight text-[#231e1a]">
                How Scoring Works
              </h2>
              <p className="text-[11px] text-[#6d5f52]">
                Currently playing:{" "}
                <span className="font-bold text-[#9e3b24]">
                  {isImpossible ? "Impossible · Open Dictionary" : "Standard · Clues"}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            data-testid="scoring-close-button"
            onClick={onClose}
            aria-label="Close scoring guide"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#d6c9b8] bg-white text-[#5e5145] transition hover:bg-[#efe6d8] active:scale-95"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3 text-xs text-[#3a3027]">
          {/* 1. Base Word Points */}
          <section className="rounded-xl border border-[#e3d7c6] bg-white p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-extrabold tracking-wider text-[#231e1a] uppercase">
              <Award className="h-3.5 w-3.5 text-[#9e3b24]" />
              <span>1. Base Word Points</span>
            </div>
            <div className="mt-2 space-y-1.5">
              <div
                className={`rounded-lg border px-2.5 py-2 ${
                  !isImpossible
                    ? "border-[#9e3b24]/40 bg-[#faf5ec]"
                    : "border-[#ece2d2] bg-[#fcf9f4]"
                }`}
              >
                <div className="flex items-center justify-between font-bold text-[#231e1a]">
                  <span>Standard Mode (Clues)</span>
                  <span className="font-mono text-[#9e3b24]">+100 / word</span>
                </div>
                <p className="mt-0.5 text-[11px] text-[#5e5145]">
                  Every stamped clue word awards +100 base points when locked on its matching row or column.
                </p>
              </div>

              <div
                className={`rounded-lg border px-2.5 py-2 ${
                  isImpossible
                    ? "border-[#9e3b24]/40 bg-[#faf5ec]"
                    : "border-[#ece2d2] bg-[#fcf9f4]"
                }`}
              >
                <div className="font-bold text-[#231e1a]">
                  Impossible Mode (3–5 Letter Dictionary)
                </div>
                <p className="mt-0.5 text-[11px] text-[#5e5145]">
                  Stamp any 3, 4, or 5 letter English word across or down (2-letter words are not allowed):
                </p>
                <div className="mt-1.5 grid grid-cols-3 gap-1.5 text-center font-mono text-[11px]">
                  <div className="rounded-md border border-[#e3d7c6] bg-white py-1">
                    <div className="font-bold text-[#231e1a]">+100</div>
                    <div className="text-[10px] text-[#7c6d5f]">3 Letters</div>
                  </div>
                  <div className="rounded-md border border-[#e3d7c6] bg-white py-1">
                    <div className="font-bold text-[#231e1a]">+200</div>
                    <div className="text-[10px] text-[#7c6d5f]">4 Letters</div>
                  </div>
                  <div className="rounded-md border border-[#e3d7c6] bg-white py-1">
                    <div className="font-bold text-[#9e3b24]">+400</div>
                    <div className="text-[10px] text-[#7c6d5f]">5 Letters</div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* 2. Escalating Cross-Stamp Bonus */}
          <section className="rounded-xl border border-[#e3d7c6] bg-white p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-extrabold tracking-wider text-[#231e1a] uppercase">
              <Grid2x2Check className="h-3.5 w-3.5 text-[#b87b22]" />
              <span>2. Cross-Stamp Bonus</span>
            </div>
            <p className="mt-1 text-[11px] leading-snug text-[#5e5145]">
              Crossing already-locked perpendicular tiles earns escalating bonus points. Extending along the same axis does not count as a cross-stamp.
            </p>
            <div className="mt-2 grid grid-cols-6 gap-1 text-center font-mono text-[10px]">
              {CROSS_STAMP_BONUSES.map((pts, count) => (
                <div
                  key={count}
                  className="rounded-md border border-[#e3d7c6] bg-[#faf5ec] py-1"
                >
                  <div className="font-extrabold text-[#231e1a]">+{pts}</div>
                  <div className="text-[9px] text-[#7c6d5f]">{count}×</div>
                </div>
              ))}
            </div>
          </section>

          {/* 3. Combo Bonus */}
          <section className="rounded-xl border border-[#e3d7c6] bg-white p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-extrabold tracking-wider text-[#231e1a] uppercase">
              <Flame className="h-3.5 w-3.5 text-[#9e3b24]" />
              <span>3. Combo Bonus</span>
            </div>
            <p className="mt-1 text-[11px] leading-snug text-[#5e5145]">
              Stamp multiple words back-to-back without sliding in between: your 1st stamp earns{" "}
              <span className="font-mono font-bold text-[#231e1a]">+0</span>, and the 2nd stamp and every consecutive stamp after earns{" "}
              <span className="font-mono font-bold text-[#9e3b24]">+100</span> each. Any valid slide resets the combo.
            </p>
          </section>

          {/* 4. End-of-Game Par Bonus */}
          <section className="rounded-xl border border-[#e3d7c6] bg-white p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-extrabold tracking-wider text-[#231e1a] uppercase">
              <Trophy className="h-3.5 w-3.5 text-[#b87b22]" />
              <span>4. Full Press Par Bonus</span>
            </div>
            <p className="mt-1 text-[11px] leading-snug text-[#5e5145]">
              Locking all 25 tiles awards{" "}
              <span className="font-mono font-bold text-[#231e1a]">+500</span> at Par,{" "}
              <span className="font-mono font-bold text-[#2c6b4f]">+100</span> for each slide under Par (capped at{" "}
              <span className="font-mono font-bold text-[#2c6b4f]">+1,000</span>), and{" "}
              <span className="font-mono font-bold text-[#9e3b24]">−100</span> for each slide over Par (floored at{" "}
              <span className="font-mono font-bold text-[#231e1a]">0</span> — never subtracts earned word points). Finishing early with unlocked tiles earns 0 Par Bonus.
            </p>
          </section>
        </div>

        <div className="border-t border-[#e3d7c6] px-4 py-2.5">
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#231e1a] px-4 text-xs font-bold text-[#f4ede2] transition hover:bg-[#352e28] active:scale-[0.98]"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
