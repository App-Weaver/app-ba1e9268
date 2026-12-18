"use client";

import { useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, Sparkles, Stamp, X } from "lucide-react";

interface VisualTutorialModalProps {
  onClose: () => void;
}

const TOTAL_STEPS = 3;

export function VisualTutorialModal({ onClose }: VisualTutorialModalProps) {
  const [step, setStep] = useState(0);
  const [demoSlid, setDemoSlid] = useState(false);
  const [demoStamped, setDemoStamped] = useState(false);

  function goToStep(next: number) {
    setStep(next);
    setDemoSlid(false);
    setDemoStamped(false);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="How to Play Letterpress Lock"
      data-testid="visual-tutorial-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1a1511]/70 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="animate-sheet-in relative w-full max-w-sm rounded-2xl border-2 border-[#cbbca8] bg-[#faf5ec] p-5 text-[#231e1a] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-bold tracking-[0.18em] text-[#9e3b24] uppercase">
            Quick Guide · {step + 1}/{TOTAL_STEPS}
          </p>
          <button
            type="button"
            data-testid="tutorial-close-button"
            onClick={onClose}
            aria-label="Close tutorial"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#6e6053] transition hover:bg-[#ece2d2] active:scale-95"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Step 1: Skip-Wrap Sliding */}
        {step === 0 && (
          <div className="mt-2 flex flex-col gap-3">
            <h2 className="font-serif text-xl font-bold tracking-tight">
              1. Slide &amp; Skip-Wrap
            </h2>

            {/* Interactive 1x5 Cast-Iron Demo Rail */}
            <div className="rounded-xl border-2 border-[#3d352e] bg-[#231e1a] p-3 shadow-inner">
              <div className="mb-2 flex items-center justify-between text-[10px] font-semibold tracking-wider text-[#b7aa9b] uppercase">
                <span>{demoSlid ? "Wrapped right (+1)" : "Row with 1 locked pin"}</span>
                <span className="text-[#d49a3a]">Pin stays fixed</span>
              </div>
              <div className="grid grid-cols-5 gap-1.5 rounded-lg bg-[#181411] p-1.5">
                {(demoSlid
                  ? [
                      { l: "E", locked: false },
                      { l: "A", locked: false },
                      { l: "X", locked: true },
                      { l: "B", locked: false },
                      { l: "C", locked: false },
                    ]
                  : [
                      { l: "A", locked: false },
                      { l: "B", locked: false },
                      { l: "X", locked: true },
                      { l: "C", locked: false },
                      { l: "E", locked: false },
                    ]
                ).map((item, idx) => (
                  <div
                    key={`${item.l}-${idx}`}
                    className={`flex aspect-square items-center justify-center rounded-md font-serif text-lg font-bold transition-all duration-300 ${
                      item.locked
                        ? "border border-[#4a4139] bg-gradient-to-b from-[#332d28] to-[#26211d] text-[#f2eadf] shadow-[inset_0_2px_5px_rgba(0,0,0,0.75)]"
                        : "border border-[#c7bfb2] bg-gradient-to-b from-[#f3efe8] to-[#dcd5c9] text-[#211c18] shadow-[0_3px_0_#9b9387]"
                    }`}
                  >
                    {item.l}
                  </div>
                ))}
              </div>
              <button
                type="button"
                data-testid="tutorial-try-slide"
                onClick={() => setDemoSlid((v) => !v)}
                className="mt-2.5 flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#352e28] text-xs font-semibold text-[#f4ede2] transition hover:bg-[#463d35] active:scale-[0.98]"
              >
                <ArrowRight className="h-3.5 w-3.5 text-[#d49a3a]" />
                <span>{demoSlid ? "Reset Slide Demo" : "Try Skip-Wrap Slide →"}</span>
              </button>
            </div>

            <p className="text-xs leading-relaxed text-[#5e5145]">
              Every board starts with 3–5 pre-locked <strong className="text-[#231e1a]">Riveted</strong>{" "}
              anchor tiles. Drag any row or column—unlocked tiles wrap around edges and glide{" "}
              <strong className="text-[#231e1a]">underneath</strong> locked pins.
            </p>
          </div>
        )}

        {/* Step 2: Glowing Letters & Manual Stamping */}
        {step === 1 && (
          <div className="mt-2 flex flex-col gap-3">
            <h2 className="font-serif text-xl font-bold tracking-tight">
              2. Spot Glowing Letters &amp; Stamp
            </h2>

            <div className="rounded-xl border-2 border-[#3d352e] bg-[#231e1a] p-3 shadow-inner">
              <div className="mb-2 flex items-center justify-between text-[10px] font-semibold tracking-wider text-[#b7aa9b] uppercase">
                <span>{demoStamped ? "Stamped & Locked!" : "Valid word has glowing letters"}</span>
                {demoStamped && (
                  <span className="rounded bg-[#d49a3a]/25 px-1.5 py-0.5 text-[#f2c66d]">
                    +100 pts · +1 slide
                  </span>
                )}
              </div>
              <div className="grid grid-cols-5 gap-1.5 rounded-lg bg-[#181411] p-1.5">
                {["C", "R", "A", "N", "E"].map((letter, idx) => (
                  <div
                    key={idx}
                    className={`relative flex aspect-square items-center justify-center rounded-md font-serif text-lg font-bold transition-all duration-300 ${
                      demoStamped
                        ? "animate-ink-stamp border border-[#4a4139] bg-gradient-to-b from-[#332d28] to-[#26211d] text-[#f2eadf] shadow-[inset_0_2px_5px_rgba(0,0,0,0.75)]"
                        : "tile-glint border border-[#d49a3a] bg-gradient-to-b from-[#faf6ef] to-[#e6ddd0] text-[#1f1a17]"
                    }`}
                  >
                    {letter}
                    {!demoStamped && (
                      <span
                        aria-hidden="true"
                        className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-[#d49a3a]"
                      />
                    )}
                  </div>
                ))}
              </div>
              <button
                type="button"
                data-testid="tutorial-try-stamp"
                onClick={() => setDemoStamped((v) => !v)}
                className="mt-2.5 flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#9e3b24] text-xs font-bold text-white transition hover:bg-[#87311d] active:scale-[0.98]"
              >
                <Stamp className="h-3.5 w-3.5" />
                <span>{demoStamped ? "Reset Stamp Demo" : "Tap to Stamp CRANE"}</span>
              </button>
            </div>

            <p className="text-xs leading-relaxed text-[#5e5145]">
              Words never auto-lock. Tap any 3–5 letter word with glowing letters (left-to-right or
              top-to-bottom), then press <strong className="text-[#231e1a]">Stamp</strong>.
            </p>
          </div>
        )}

        {/* Step 3: Brass Intersections & Full Press */}
        {step === 2 && (
          <div className="mt-2 flex flex-col gap-3">
            <h2 className="font-serif text-xl font-bold tracking-tight">
              3. Cross-Lock for Brass 2×–3×
            </h2>

            <div className="rounded-xl border-2 border-[#3d352e] bg-[#231e1a] p-3 shadow-inner">
              <div className="mx-auto grid w-36 grid-cols-3 gap-1.5 rounded-lg bg-[#181411] p-1.5">
                {[
                  { l: "", type: "empty" },
                  { l: "B", type: "locked" },
                  { l: "", type: "empty" },
                  { l: "C", type: "locked" },
                  { l: "A", type: "brass" },
                  { l: "T", type: "locked" },
                  { l: "", type: "empty" },
                  { l: "R", type: "locked" },
                  { l: "", type: "empty" },
                ].map((cell, idx) =>
                  cell.type === "empty" ? (
                    <div key={idx} className="aspect-square rounded-md bg-[#221d19]/60" />
                  ) : (
                    <div
                      key={idx}
                      className={`relative flex aspect-square items-center justify-center rounded-md font-serif text-lg font-bold ${
                        cell.type === "brass"
                          ? "border-2 border-[#d49a3a] bg-gradient-to-b from-[#3b3228] to-[#26201a] text-[#f7e7c4] shadow-[0_0_10px_rgba(212,154,58,0.45)]"
                          : "border border-[#4a4139] bg-gradient-to-b from-[#332d28] to-[#26211d] text-[#f2eadf]"
                      }`}
                    >
                      {cell.l}
                      {cell.type === "brass" && (
                        <span
                          aria-hidden="true"
                          className="absolute right-1 bottom-1 h-2 w-2 rounded-full bg-[#e3ab44]"
                        />
                      )}
                    </div>
                  ),
                )}
              </div>

              <div className="mt-2.5 flex items-center justify-center gap-3 text-[11px] text-[#e5dac9]">
                <span className="inline-flex items-center gap-1">
                  <Sparkles className="h-3 w-3 text-[#d49a3a]" />
                  Golf Par: Gold · Silver · Bronze Stamp
                </span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5 text-center text-[10px] font-semibold text-[#5e5145]">
              <div className="rounded-lg border border-[#dfd3c2] bg-white/70 py-1.5">
                ⬜ Unlocked
              </div>
              <div className="rounded-lg border border-[#dfd3c2] bg-white/70 py-1.5">
                ⬛ Locked
              </div>
              <div className="rounded-lg border border-[#dfd3c2] bg-white/70 py-1.5">
                🟨 Brass Cross
              </div>
            </div>

            <p className="text-xs leading-relaxed text-[#5e5145]">
              Slide as much as you need—finish under Par for a{" "}
              <strong className="text-[#231e1a]">Gold Stamp</strong>, within Par+5 for{" "}
              <strong className="text-[#231e1a]">Silver</strong>, or complete anytime for{" "}
              <strong className="text-[#231e1a]">Bronze</strong>!
            </p>
          </div>
        )}

        {/* Step dots + navigation */}
        <div className="mt-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            {Array.from({ length: TOTAL_STEPS }).map((_, i) => (
              <button
                key={i}
                type="button"
                tabIndex={-1}
                onClick={() => goToStep(i)}
                className={`h-2 rounded-full transition-all ${
                  i === step ? "w-5 bg-[#9e3b24]" : "w-2 bg-[#d6c9b8]"
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            {step > 0 && (
              <button
                type="button"
                onClick={() => goToStep(step - 1)}
                className="flex min-h-[44px] items-center gap-1 rounded-xl border border-[#d6c9b8] bg-[#faf5ec] px-3 text-xs font-semibold text-[#231e1a] transition hover:bg-[#efe6d8] active:scale-95"
              >
                <ChevronLeft className="h-4 w-4" />
                Back
              </button>
            )}

            {step < TOTAL_STEPS - 1 ? (
              <button
                type="button"
                data-testid="tutorial-next-button"
                onClick={() => goToStep(step + 1)}
                className="flex min-h-[44px] items-center gap-1 rounded-xl bg-[#9e3b24] px-4 text-xs font-bold text-white transition hover:bg-[#87311d] active:scale-95"
              >
                Next
                <ChevronRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                data-testid="tutorial-done-button"
                onClick={onClose}
                className="flex min-h-[44px] items-center gap-1 rounded-xl bg-[#9e3b24] px-4 text-xs font-bold text-white transition hover:bg-[#87311d] active:scale-95"
              >
                Start Playing
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
