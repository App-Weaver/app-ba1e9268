"use client";

import { useState } from "react";
import Link from "next/link";
import { Award, BookText, Check, Copy, Play, RefreshCw, Sparkles, Trophy, X } from "lucide-react";
import {
  computeGolfMedal,
  countLockedTiles,
  formatParDelta,
  generateShareGrid,
  generateShareText,
} from "@/engine/engine";
import { NUDGE_SCORE_PENALTY, type GameState } from "@/engine/types";
import { loadSavedPlayerName, savePlayerName } from "@/hooks/usePersistence";
import { getClosestMilestone, getCurrentTier, type PressMetaStats } from "@/lib/mastery";

interface ProofSheetModalProps {
  state: GameState;
  metaStats: PressMetaStats;
  defaultPlayerName?: string;
  autoPostedAs?: string | null;
  onStartReplay: () => void;
  onOpenClues: () => void;
  onClose: () => void;
  onPlayAgain: () => void;
}

export function ProofSheetModal({
  state,
  metaStats,
  defaultPlayerName,
  autoPostedAs,
  onStartReplay,
  onOpenClues,
  onClose,
  onPlayAgain,
}: ProofSheetModalProps) {
  const [copied, setCopied] = useState(false);
  const [critique, setCritique] = useState<string | null>(null);
  const [critiqueLoading, setCritiqueLoading] = useState(false);
  const [playerName, setPlayerName] = useState(
    () => loadSavedPlayerName() || defaultPlayerName || "",
  );
  const [lbSubmitting, setLbSubmitting] = useState(false);
  const [lbSubmitted, setLbSubmitted] = useState(false);
  const [lbError, setLbError] = useState<string | null>(null);

  const lockedCount = countLockedTiles(state.grid);
  const isFullPress = state.status === "full_press";
  const medal = computeGolfMedal(state.slidesUsed, state.parSlides);
  const parDelta = formatParDelta(state.slidesUsed, state.parSlides);
  const medalMeta =
    medal === "gold"
      ? {
          label: "Gold Stamp",
          badgeClass: "bg-[#d49a3a]/20 text-[#7d5111] border-[#d49a3a]/50",
        }
      : medal === "silver"
        ? {
            label: "Silver Stamp",
            badgeClass: "bg-[#8a8f98]/20 text-[#3e434b] border-[#8a8f98]/50",
          }
        : {
            label: "Bronze Stamp",
            badgeClass: "bg-[#b06b3b]/20 text-[#6e3d1c] border-[#b06b3b]/50",
          };
  const shareGrid = generateShareGrid(state.grid);
  const shareText = generateShareText(state);
  const tier = getCurrentTier(metaStats);
  const milestone = getClosestMilestone(metaStats);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  async function handleCritique() {
    setCritiqueLoading(true);
    try {
      const res = await fetch("/api/ai/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "critique",
          seed: state.seed,
          lockedTiles: lockedCount,
          slidesRemaining: state.slidesRemaining,
          score: state.score,
          intersections: state.totalIntersections,
          stampedWords: state.stampedWords.map((w) => w.word),
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | { ok: true; output: string }
        | { ok: false; message: string }
        | null;
      if (data?.ok) {
        setCritique(data.output);
      } else {
        setCritique(data?.message ?? "AI critique is currently unavailable.");
      }
    } catch {
      setCritique("Could not reach the AI printshop reviewer.");
    } finally {
      setCritiqueLoading(false);
    }
  }

  async function handleSubmitLeaderboard(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = playerName.trim();
    if (!trimmed) {
      setLbError("Enter a name to join the leaderboard.");
      return;
    }
    setLbSubmitting(true);
    setLbError(null);
    savePlayerName(trimmed);
    try {
      const res = await fetch("/api/leaderboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerName: trimmed,
          seed: state.seed,
          mode: state.mode,
          difficulty: state.variant,
          medal,
          score: state.score,
          slidesUsed: state.slidesUsed,
          parSlides: state.parSlides,
          lockedTiles: lockedCount,
          intersections: state.totalIntersections,
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | { ok: true }
        | { ok: false; message?: string }
        | null;
      if (data?.ok) {
        setLbSubmitted(true);
      } else {
        setLbError(data?.message ?? "Could not post score.");
      }
    } catch {
      setLbError("Could not reach the leaderboard.");
    } finally {
      setLbSubmitting(false);
    }
  }

  const remainingUnlocked = 25 - lockedCount;
  const diagnosticNote = isFullPress
    ? `Full Press completed in ${state.slidesUsed} ${state.slidesUsed === 1 ? "slide" : "slides"} (${parDelta}) — ${medalMeta.label}!`
    : `Proof sheet printed early with ${remainingUnlocked} unlocked ${remainingUnlocked === 1 ? "tile" : "tiles"}.`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Proof Sheet Summary"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1a1511]/70 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="animate-sheet-in relative max-h-[90dvh] w-full max-w-sm overflow-y-auto rounded-2xl border-2 border-[#cbbca8] bg-[#faf5ec] p-5 text-[#231e1a] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Proof Sheet"
          className="absolute top-3 right-3 flex h-9 w-9 items-center justify-center rounded-lg text-[#6e6053] transition hover:bg-[#ece2d2]"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex flex-wrap items-center gap-1.5">
          <p className="text-[11px] font-bold tracking-[0.18em] text-[#9e3b24] uppercase">
            {isFullPress ? "Full Press Edition" : "Proof Sheet"}
          </p>
          <span className="rounded-full border border-[#d6c9b8] bg-[#efe6d8] px-2 py-0.5 text-[10px] font-bold uppercase text-[#5e5145]">
            {state.variant === "impossible" ? "Impossible" : "Standard"}
          </span>
          {isFullPress && (
            <span
              data-testid="proof-medal"
              className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${medalMeta.badgeClass}`}
            >
              {medalMeta.label}
            </span>
          )}
        </div>
        <h2 className="mt-0.5 font-serif text-2xl font-bold tracking-tight">
          {lockedCount}/25 Tiles Locked
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-[#5e5145]">{diagnosticNote}</p>

        {/* Core run stats */}
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl border border-[#dfd3c2] bg-white/75 p-2">
            <div className="font-mono text-lg font-bold text-[#231e1a]">{state.score}</div>
            <div className="text-[10px] font-semibold tracking-wide text-[#766658] uppercase">
              Score
            </div>
          </div>
          <div className="rounded-xl border border-[#dfd3c2] bg-white/75 p-2">
            <div className="font-mono text-lg font-bold text-[#231e1a]">
              {state.slidesUsed}
              <span className="text-xs font-normal text-[#766658]">/{state.parSlides}</span>
            </div>
            <div className="text-[10px] font-semibold tracking-wide text-[#766658] uppercase">
              Slides (Par)
            </div>
          </div>
          <div className="rounded-xl border border-[#dfd3c2] bg-white/75 p-2">
            <div className="font-mono text-lg font-bold text-[#b87b22]">
              {state.totalIntersections}
            </div>
            <div className="text-[10px] font-semibold tracking-wide text-[#766658] uppercase">
              Brass Cross
            </div>
          </div>
        </div>

        {/* Itemized Score Breakdown */}
        <div
          data-testid="proof-score-breakdown"
          className="mt-2.5 rounded-xl border border-[#dfd3c2] bg-white/80 p-2.5 text-xs"
        >
          <p className="text-[10px] font-bold tracking-[0.14em] text-[#766658] uppercase">
            Score Breakdown
          </p>
          <dl className="mt-1.5 space-y-1">
            <div className="flex items-center justify-between text-[#4a3e33]">
              <dt>
                Base Words ({state.stampedWords.length})
              </dt>
              <dd className="font-mono font-semibold">+{state.baseScoreTotal}</dd>
            </div>
            <div className="flex items-center justify-between text-[#4a3e33]">
              <dt>Cross-Stamp Bonuses</dt>
              <dd className="font-mono font-semibold text-[#b87b22]">+{state.crossBonusTotal}</dd>
            </div>
            <div className="flex items-center justify-between text-[#4a3e33]">
              <dt>Combo Bonuses</dt>
              <dd className="font-mono font-semibold text-[#9e3b24]">+{state.comboBonusTotal}</dd>
            </div>
            <div className="flex items-center justify-between text-[#4a3e33]">
              <dt>
                Par Bonus {isFullPress ? `(${parDelta})` : "(Partial)"}
              </dt>
              <dd className="font-mono font-semibold">+{state.parBonus}</dd>
            </div>
            {(state.nudgesUsed ?? 0) > 0 && (
              <div
                data-testid="proof-nudge-penalty"
                className="flex items-center justify-between text-[#b91c1c]"
              >
                <dt>Nudges ({state.nudgesUsed}×)</dt>
                <dd className="font-mono font-semibold">
                  -{state.nudgesUsed * NUDGE_SCORE_PENALTY}
                </dd>
              </div>
            )}
            <div className="flex items-center justify-between border-t border-[#e7dccb] pt-1 font-bold text-[#231e1a]">
              <dt>Total Score</dt>
              <dd className="font-mono">{state.score}</dd>
            </div>
          </dl>
        </div>

        {/* Spoiler-free 5x5 emoji proof grid */}
        <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-[#dfd3c2] bg-[#f3eadc] p-3">
          <pre
            data-testid="share-preview"
            className="font-mono text-base leading-[1.2] tracking-wider select-all"
          >
            {shareGrid}
          </pre>
          <div className="flex flex-1 flex-col gap-1.5">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#231e1a] px-3 text-xs font-bold text-[#f4ede2] transition hover:bg-[#372f29] active:scale-[0.98]"
            >
              {copied ? <Check className="h-4 w-4 text-[#d49a3a]" /> : <Copy className="h-4 w-4" />}
              <span>{copied ? "Copied!" : "Copy Proof"}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCritique()}
              disabled={critiqueLoading}
              className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#d6c9b8] bg-[#faf5ec] px-3 text-xs font-semibold text-[#231e1a] transition hover:bg-[#efe6d8] active:scale-[0.98] disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#9e3b24]" />
              <span>{critiqueLoading ? "Reviewing…" : "AI Review"}</span>
            </button>
          </div>
        </div>

        {/* Post-Run Solution Replay & Crossword Definitions */}
        <div
          className={`mt-2.5 grid gap-2 ${state.variant === "standard" ? "grid-cols-2" : "grid-cols-1"}`}
        >
          <button
            type="button"
            data-testid="replay-solution-button"
            onClick={onStartReplay}
            disabled={state.inverseMoves.length === 0}
            className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#d6c9b8] bg-[#faf5ec] px-2.5 text-xs font-semibold text-[#231e1a] transition hover:bg-[#efe6d8] active:scale-[0.98] disabled:opacity-45"
          >
            <Play className="h-3.5 w-3.5 text-[#9e3b24]" />
            <span>Replay Solution</span>
          </button>
          {state.variant === "standard" && (
            <button
              type="button"
              data-testid="proof-clues-button"
              onClick={onOpenClues}
              className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#d6c9b8] bg-[#faf5ec] px-2.5 text-xs font-semibold text-[#231e1a] transition hover:bg-[#efe6d8] active:scale-[0.98]"
            >
              <BookText className="h-3.5 w-3.5 text-[#b87b22]" />
              <span>Word Clues</span>
            </button>
          )}
        </div>

        {critique && (
          <p className="mt-2.5 rounded-xl border border-[#dfd3c2] bg-white/80 p-2.5 text-xs leading-relaxed text-[#3d352e]">
            {critique}
          </p>
        )}

        {/* Post to Public Leaderboard (name only, no login required) */}
        <form
          onSubmit={(e) => void handleSubmitLeaderboard(e)}
          className="mt-2.5 rounded-xl border border-[#dfd3c2] bg-white/80 p-2.5"
        >
          <div className="flex items-center justify-between text-[11px] font-bold text-[#4a3e33]">
            <span className="inline-flex items-center gap-1">
              <Trophy className="h-3.5 w-3.5 text-[#b87b22]" />
              Post to Leaderboard
            </span>
            <Link href="/leaderboard" className="text-[10px] font-semibold text-[#9e3b24] hover:underline">
              View Board →
            </Link>
          </div>
          {autoPostedAs || lbSubmitted ? (
            <p
              data-testid="leaderboard-submitted-msg"
              className="mt-1.5 text-xs font-semibold text-[#2d6a3e]"
            >
              {autoPostedAs
                ? `Auto-posted as ${autoPostedAs}!`
                : `Posted as ${playerName.trim()}!`}
            </p>
          ) : (
            <div className="mt-1.5 flex items-center gap-1.5">
              <input
                type="text"
                data-testid="proof-leaderboard-name"
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                maxLength={24}
                placeholder="Your name (no login needed)"
                className="min-w-0 flex-1 rounded-lg border border-[#d6c9b8] bg-[#faf5ec] px-2.5 py-1.5 text-xs text-[#231e1a] outline-none focus:border-[#9e3b24]"
              />
              <button
                type="submit"
                data-testid="proof-leaderboard-submit"
                disabled={lbSubmitting}
                className="shrink-0 rounded-lg bg-[#231e1a] px-3 py-1.5 text-xs font-bold text-[#f4ede2] transition hover:bg-[#352e28] active:scale-95 disabled:opacity-50"
              >
                {lbSubmitting ? "…" : "Post"}
              </button>
            </div>
          )}
          {lbError && <p className="mt-1 text-[11px] text-[#9e3b24]">{lbError}</p>}
        </form>

        {/* Meta-loop Unfinished Momentum milestone */}
        <div className="mt-3 rounded-xl border border-[#dfd3c2] bg-[#f3eadc] p-3">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[#4a3e33]">
            <span className="inline-flex items-center gap-1">
              <Award className="h-3.5 w-3.5 text-[#9e3b24]" />
              {tier.title}
            </span>
            <span>{milestone.percent}%</span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#dcd0be]">
            <div
              className="h-full rounded-full bg-[#9e3b24] transition-all duration-500"
              style={{ width: `${Math.max(5, milestone.percent)}%` }}
            />
          </div>
          <p className="mt-1 text-[11px] text-[#6d5f52]">{milestone.remainingText}</p>
        </div>

        <button
          type="button"
          data-testid="play-again-button"
          onClick={() => onPlayAgain()}
          className="mt-3 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#9e3b24] px-4 text-sm font-bold text-white shadow-sm transition hover:bg-[#87311d] active:scale-[0.98]"
        >
          <RefreshCw className="h-4 w-4" />
          <span>Play Again ({state.variant === "impossible" ? "Impossible" : "Standard"})</span>
        </button>
      </div>
    </div>
  );
}
