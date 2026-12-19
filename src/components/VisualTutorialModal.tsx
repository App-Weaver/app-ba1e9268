"use client";

import { useRef, useState } from "react";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Flame,
  Minus,
  Plus,
  Sparkles,
  Stamp,
  Trophy,
  X,
} from "lucide-react";
import { computeGolfMedal, computeParBonus } from "@/engine/engine";
import { positiveMod } from "@/engine/skipWrap";

interface VisualTutorialModalProps {
  onClose: () => void;
}

const TOTAL_STEPS = 5;
const SLIDE_LETTERS = ["A", "B", "C", "E"] as const;
const DEMO_UNLOCKED_SLOTS = [0, 1, 3, 4] as const;
const DEMO_PAR = 15;

function computeDemoTileOffset(slotIdx: number, dragDx: number, cellPitchPx: number): number {
  if (dragDx === 0 || cellPitchPx <= 0) return 0;
  const unlockedIdx = DEMO_UNLOCKED_SLOTS.indexOf(slotIdx as (typeof DEMO_UNLOCKED_SLOTS)[number]);
  if (unlockedIdx === -1) return 0;

  const len = DEMO_UNLOCKED_SLOTS.length;
  const stepFloat = dragDx / cellPitchPx;
  const wholeSteps = Math.floor(stepFloat);
  const frac = stepFloat - wholeSteps;

  const fromSlot = DEMO_UNLOCKED_SLOTS[positiveMod(unlockedIdx + wholeSteps, len)];
  const toSlot = DEMO_UNLOCKED_SLOTS[positiveMod(unlockedIdx + wholeSteps + 1, len)];

  // Smoothly interpolate between consecutive unlocked slots (gliding underneath the locked pin at index 2)
  const targetSlotPos =
    Math.abs(toSlot - fromSlot) <= 4 ? fromSlot + (toSlot - fromSlot) * frac : fromSlot;

  return (targetSlotPos - slotIdx) * cellPitchPx;
}

function buildDemoRail(offset: number) {
  const n = SLIDE_LETTERS.length;
  const shift = ((offset % n) + n) % n;
  const rotated = SLIDE_LETTERS.map((_, i) => SLIDE_LETTERS[(i - shift + n) % n]);
  return [
    { l: rotated[0], locked: false },
    { l: rotated[1], locked: false },
    { l: "X", locked: true },
    { l: rotated[2], locked: false },
    { l: rotated[3], locked: false },
  ];
}

export function VisualTutorialModal({ onClose }: VisualTutorialModalProps) {
  const [step, setStep] = useState(0);

  // Step 1: Real draggable Skip-Wrap rail
  const [slideOffset, setSlideOffset] = useState(0);
  const [dragDx, setDragDx] = useState(0);
  const [isDraggingRail, setIsDraggingRail] = useState(false);
  const [railPitchPx, setRailPitchPx] = useState(54);
  const railRef = useRef<HTMLDivElement | null>(null);
  const dragStartXRef = useRef<number | null>(null);
  const activePointerIdRef = useRef<number | null>(null);

  // Step 2: Stamp demo
  const [demoStamped, setDemoStamped] = useState(false);

  // Step 3: Interactive Cross-Stamp bonus demo
  const [demoCrossStamped, setDemoCrossStamped] = useState(false);

  // Step 4: Interactive Combo bonus demo (0 -> 1 -> 2 stamps)
  const [demoComboStep, setDemoComboStep] = useState<0 | 1 | 2>(0);

  // Step 5: Interactive Par bonus simulator
  const [demoParSlides, setDemoParSlides] = useState(DEMO_PAR);

  function goToStep(next: number) {
    setStep(next);
    setSlideOffset(0);
    setDragDx(0);
    setIsDraggingRail(false);
    dragStartXRef.current = null;
    activePointerIdRef.current = null;
    setDemoStamped(false);
    setDemoCrossStamped(false);
    setDemoComboStep(0);
    setDemoParSlides(DEMO_PAR);
  }

  function handleRailPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    dragStartXRef.current = e.clientX;
    activePointerIdRef.current = e.pointerId;
    setIsDraggingRail(true);
    setDragDx(0);
    const width = railRef.current?.getBoundingClientRect().width;
    if (width && width > 0) {
      setRailPitchPx(width / 5);
    }
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors in synthetic tests
    }
  }

  function handleRailPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (activePointerIdRef.current !== e.pointerId || dragStartXRef.current === null) return;
    setDragDx(e.clientX - dragStartXRef.current);
  }

  function handleRailPointerEnd(e: React.PointerEvent<HTMLDivElement>) {
    if (activePointerIdRef.current !== e.pointerId || dragStartXRef.current === null) return;
    const dx = e.clientX - dragStartXRef.current;
    const pitch = railPitchPx > 0 ? railPitchPx : 54;
    const steps = Math.round(dx / pitch);
    if (steps !== 0) {
      setSlideOffset((prev) => prev + steps);
    }
    dragStartXRef.current = null;
    activePointerIdRef.current = null;
    setIsDraggingRail(false);
    setDragDx(0);
  }

  const demoRail = buildDemoRail(slideOffset);
  const demoMedal = computeGolfMedal(demoParSlides, DEMO_PAR);
  const demoParBonus = computeParBonus(demoParSlides, DEMO_PAR, true);
  const demoParDelta = demoParSlides - DEMO_PAR;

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
        className="animate-sheet-in relative max-h-[90dvh] w-full max-w-sm overflow-y-auto rounded-2xl border-2 border-[#cbbca8] bg-[#faf5ec] p-5 text-[#231e1a] shadow-2xl"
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

        {/* Step 1: Skip-Wrap Sliding (Real draggable example!) */}
        {step === 0 && (
          <div className="mt-2 flex flex-col gap-3">
            <h2 className="font-serif text-xl font-bold tracking-tight">
              1. Slide &amp; Skip-Wrap
            </h2>

            {/* Interactive 1x5 Cast-Iron Demo Rail */}
            <div className="rounded-xl border-2 border-[#3d352e] bg-[#231e1a] p-3 shadow-inner">
              <div className="mb-2 flex items-center justify-between text-[10px] font-semibold tracking-wider text-[#b7aa9b] uppercase">
                <span>
                  {slideOffset === 0
                    ? "Drag row left or right"
                    : slideOffset > 0
                      ? `Wrapped right (+${slideOffset})`
                      : `Wrapped left (${slideOffset})`}
                </span>
                <span className="text-[#d49a3a]">Pin stays fixed</span>
              </div>
              <div
                ref={railRef}
                data-testid="tutorial-slide-rail"
                onPointerDown={handleRailPointerDown}
                onPointerMove={handleRailPointerMove}
                onPointerUp={handleRailPointerEnd}
                onPointerCancel={handleRailPointerEnd}
                className="relative grid cursor-grab touch-none grid-cols-5 gap-1.5 overflow-hidden rounded-lg bg-[#181411] p-1.5 select-none active:cursor-grabbing"
              >
                {demoRail.map((item, idx) => {
                  const tx = item.locked ? 0 : computeDemoTileOffset(idx, dragDx, railPitchPx);
                  return (
                    <div
                      key={`${idx}-${item.locked ? "pin" : item.l}`}
                      style={
                        item.locked || tx === 0
                          ? undefined
                          : { transform: `translate3d(${tx}px, 0, 0)` }
                      }
                      className={`relative flex aspect-square items-center justify-center rounded-md font-serif text-lg font-bold ${
                        isDraggingRail ? "" : "transition-transform duration-150 ease-out"
                      } ${
                        item.locked
                          ? "z-10 border border-[#4a4139] bg-gradient-to-b from-[#332d28] to-[#26211d] text-[#f2eadf] shadow-[inset_0_2px_5px_rgba(0,0,0,0.75)]"
                          : "z-0 border border-[#c7bfb2] bg-gradient-to-b from-[#f3efe8] to-[#dcd5c9] text-[#211c18] shadow-[0_3px_0_#9b9387]"
                      }`}
                    >
                      {item.l}
                      {item.locked && (
                        <span
                          aria-hidden="true"
                          className="absolute right-1 bottom-1 h-1.5 w-1.5 rounded-full bg-[#8c8175]"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
              <button
                type="button"
                data-testid="tutorial-try-slide"
                onClick={() => setSlideOffset((v) => v + 1)}
                className="mt-2.5 flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#352e28] text-xs font-semibold text-[#f4ede2] transition hover:bg-[#463d35] active:scale-[0.98]"
              >
                <ArrowRight className="h-3.5 w-3.5 text-[#d49a3a]" />
                <span>Slide Right (+1) or Drag Tiles</span>
              </button>
            </div>

            <p className="text-xs leading-relaxed text-[#5e5145]">
              <strong className="text-[#231e1a]">Standard</strong> boards start with pre-locked{" "}
              <strong className="text-[#231e1a]">Riveted</strong> anchor tiles. Drag any row or
              column—unlocked tiles wrap around edges and glide{" "}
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
                    +100 pts
                  </span>
                )}
              </div>
              <div className="grid grid-cols-5 gap-1.5 rounded-lg bg-[#181411] p-1.5">
                {["C", "R", "A", "N", "E"].map((letter, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setDemoStamped((v) => !v)}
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
                  </button>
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
              Words never auto-lock. Tap any word with glowing letters (left-to-right or
              top-to-bottom), then press <strong className="text-[#231e1a]">Stamp</strong>.
            </p>
          </div>
        )}

        {/* Step 3: Interactive Cross-Stamp Bonus */}
        {step === 2 && (
          <div className="mt-2 flex flex-col gap-3">
            <h2 className="font-serif text-xl font-bold tracking-tight">
              3. Cross-Stamp Bonus
            </h2>

            <div className="rounded-xl border-2 border-[#3d352e] bg-[#231e1a] p-3 shadow-inner">
              <div className="mb-2 flex items-center justify-between text-[10px] font-semibold tracking-wider text-[#b7aa9b] uppercase">
                <span>
                  {demoCrossStamped ? "Brass Cross Locked!" : "CAT crosses locked BAR"}
                </span>
                {demoCrossStamped ? (
                  <span className="rounded bg-[#d49a3a]/25 px-1.5 py-0.5 text-[#f2c66d]">
                    +100 · +50 Cross
                  </span>
                ) : (
                  <span className="text-[#e39b88]">1× Cross Preview</span>
                )}
              </div>

              <div className="mx-auto grid w-36 grid-cols-3 gap-1.5 rounded-lg bg-[#181411] p-1.5">
                {[
                  { l: "", type: "empty" },
                  { l: "B", type: "locked" },
                  { l: "", type: "empty" },
                  { l: "C", type: demoCrossStamped ? "locked" : "selected" },
                  { l: "A", type: demoCrossStamped ? "brass" : "cross-preview" },
                  { l: "T", type: demoCrossStamped ? "locked" : "selected" },
                  { l: "", type: "empty" },
                  { l: "R", type: "locked" },
                  { l: "", type: "empty" },
                ].map((cell, idx) =>
                  cell.type === "empty" ? (
                    <div key={idx} className="aspect-square rounded-md bg-[#221d19]/60" />
                  ) : (
                    <div
                      key={idx}
                      className={`relative flex aspect-square items-center justify-center rounded-md font-serif text-lg font-bold transition-all duration-300 ${
                        cell.type === "brass"
                          ? "animate-ink-stamp border-2 border-[#d49a3a] bg-gradient-to-b from-[#3b3228] to-[#26201a] text-[#f7e7c4] shadow-[0_0_10px_rgba(212,154,58,0.45)]"
                          : cell.type === "cross-preview"
                            ? "border-2 border-[#9e3b24] bg-gradient-to-b from-[#3b3228] to-[#26201a] text-[#f7e7c4] shadow-[0_0_10px_rgba(158,59,36,0.45)]"
                            : cell.type === "selected"
                              ? "border-2 border-[#9e3b24] bg-gradient-to-b from-[#fffaf1] to-[#f0e3cf] text-[#231e1a]"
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
                      {cell.type === "cross-preview" && (
                        <span
                          aria-hidden="true"
                          className="absolute right-1 bottom-1 h-2 w-2 rounded-full bg-[#9e3b24]"
                        />
                      )}
                    </div>
                  ),
                )}
              </div>

              <button
                type="button"
                data-testid="tutorial-try-cross"
                onClick={() => setDemoCrossStamped((v) => !v)}
                className="mt-2.5 flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#9e3b24] text-xs font-bold text-white transition hover:bg-[#87311d] active:scale-[0.98]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>
                  {demoCrossStamped ? "Reset Cross Demo" : "Stamp CAT (+50 Cross Bonus)"}
                </span>
              </button>
            </div>

            <p className="text-xs leading-relaxed text-[#5e5145]">
              Crossing perpendicular locked tiles awards escalating bonuses:{" "}
              <strong className="font-mono text-[#231e1a]">+50, +150, +300, +500, +750</strong> for
              1×–5× crosses!
            </p>
          </div>
        )}

        {/* Step 4: Interactive Combo Bonus */}
        {step === 3 && (
          <div className="mt-2 flex flex-col gap-3">
            <h2 className="font-serif text-xl font-bold tracking-tight">
              4. Back-to-Back Combo Bonus
            </h2>

            <div className="rounded-xl border-2 border-[#3d352e] bg-[#231e1a] p-3 shadow-inner">
              <div className="mb-2 flex items-center justify-between text-[10px] font-semibold tracking-wider text-[#b7aa9b] uppercase">
                <span className="inline-flex items-center gap-1">
                  <Flame className="h-3 w-3 text-[#d49a3a]" />
                  {demoComboStep === 0
                    ? "Stamp 2 words in a row"
                    : demoComboStep === 1
                      ? "1× Stamped — Combo Armed!"
                      : "2× Combo! +100 Bonus Earned"}
                </span>
                <span className="font-mono text-[#f2c66d]">
                  {demoComboStep === 0 ? "0 pts" : demoComboStep === 1 ? "+100 pts" : "+300 pts"}
                </span>
              </div>

              <div className="space-y-1.5">
                {[
                  { word: "CRANE", stamped: demoComboStep >= 1, badge: "+100 Word" },
                  {
                    word: "SLATE",
                    stamped: demoComboStep >= 2,
                    badge: "+100 Word · +100 Combo",
                  },
                ].map((row) => (
                  <div
                    key={row.word}
                    className={`flex items-center justify-between rounded-lg border px-2.5 py-2 transition-all duration-300 ${
                      row.stamped
                        ? "border-[#4a4139] bg-[#2d2621] text-[#f2eadf]"
                        : "border-[#d49a3a]/60 bg-[#181411] text-[#f4ede2]"
                    }`}
                  >
                    <span className="font-serif text-sm font-bold tracking-[0.2em]">
                      {row.word}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                        row.stamped
                          ? "bg-[#d49a3a]/25 text-[#f2c66d]"
                          : "bg-[#352e28] text-[#b7aa9b]"
                      }`}
                    >
                      {row.stamped ? row.badge : "Ready"}
                    </span>
                  </div>
                ))}
              </div>

              <button
                type="button"
                data-testid="tutorial-try-combo"
                onClick={() =>
                  setDemoComboStep((prev) => (prev === 0 ? 1 : prev === 1 ? 2 : 0))
                }
                className="mt-2.5 flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#9e3b24] text-xs font-bold text-white transition hover:bg-[#87311d] active:scale-[0.98]"
              >
                <Flame className="h-3.5 w-3.5" />
                <span>
                  {demoComboStep === 0
                    ? "1. Stamp CRANE (+100)"
                    : demoComboStep === 1
                      ? "2. Stamp SLATE (+100 + 100 Combo)"
                      : "Reset Combo Demo"}
                </span>
              </button>
            </div>

            <p className="text-xs leading-relaxed text-[#5e5145]">
              Stamp multiple words without sliding in between: your 2nd consecutive stamp and every
              one after adds <strong className="font-mono text-[#9e3b24]">+100 Combo</strong>.
              Sliding resets the streak.
            </p>
          </div>
        )}

        {/* Step 5: Interactive Par Bonus & Golf Medals */}
        {step === 4 && (
          <div className="mt-2 flex flex-col gap-3">
            <h2 className="font-serif text-xl font-bold tracking-tight">
              5. Par Bonus &amp; Medals
            </h2>

            <div className="rounded-xl border-2 border-[#3d352e] bg-[#231e1a] p-3 text-[#f4ede2] shadow-inner">
              <div className="flex items-center justify-between text-[10px] font-semibold tracking-wider text-[#b7aa9b] uppercase">
                <span className="inline-flex items-center gap-1">
                  <Trophy className="h-3 w-3 text-[#d49a3a]" />
                  Par {DEMO_PAR} Simulator
                </span>
                <span
                  data-testid="tutorial-par-medal"
                  className={`rounded-full px-2 py-0.5 font-bold ${
                    demoMedal === "gold"
                      ? "bg-[#d49a3a]/25 text-[#f2c66d]"
                      : demoMedal === "silver"
                        ? "bg-[#a6adb8]/25 text-[#d8dde6]"
                        : "bg-[#b06b3b]/30 text-[#e9b188]"
                  }`}
                >
                  {demoMedal === "gold"
                    ? "Gold Stamp"
                    : demoMedal === "silver"
                      ? "Silver Stamp"
                      : "Bronze Stamp"}
                </span>
              </div>

              <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg bg-[#181411] p-2">
                <button
                  type="button"
                  data-testid="tutorial-par-minus"
                  onClick={() => setDemoParSlides((s) => Math.max(5, s - 1))}
                  aria-label="Fewer slides"
                  className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#352e28] text-[#f4ede2] transition hover:bg-[#463d35] active:scale-95"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <div className="text-center">
                  <div className="font-mono text-base font-bold">
                    {demoParSlides} slides{" "}
                    <span className="text-xs font-normal text-[#b7aa9b]">
                      ({demoParDelta === 0 ? "Even" : demoParDelta > 0 ? `+${demoParDelta}` : demoParDelta})
                    </span>
                  </div>
                  <div
                    data-testid="tutorial-par-bonus"
                    className="font-mono text-xs font-bold text-[#f2c66d]"
                  >
                    Par Bonus: +{demoParBonus} pts
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="tutorial-par-plus"
                  onClick={() => setDemoParSlides((s) => Math.min(25, s + 1))}
                  aria-label="More slides"
                  className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#352e28] text-[#f4ede2] transition hover:bg-[#463d35] active:scale-95"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-[#5e5145]">
              Lock all 25 tiles for <strong className="font-mono text-[#231e1a]">+500</strong> at
              Par, <strong className="font-mono text-[#2c6b4f]">+100</strong> per slide under Par
              (max <strong className="font-mono text-[#2c6b4f]">+1,500</strong>), and{" "}
              <strong className="font-mono text-[#9e3b24]">−100</strong> per slide over Par
              (floored at 0). Finish ≤ Par for <strong className="text-[#231e1a]">Gold</strong>,
              Par+5 for <strong className="text-[#231e1a]">Silver</strong>, or anytime for{" "}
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
