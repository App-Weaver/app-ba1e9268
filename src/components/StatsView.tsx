"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Award,
  BarChart3,
  BookOpen,
  Calendar,
  Check,
  Loader2,
  LogIn,
  Send,
  Settings,
  Trophy,
} from "lucide-react";
import { computeGolfMedal } from "@/engine/engine";
import { useProgressVersion } from "./ProgressSync";
import type { GameVariant } from "@/engine/types";
import {
  loadSavedPlayerName,
  readAllModeMeta,
  readLocalRecoveredRuns,
  savePlayerName,
} from "@/hooks/usePersistence";
import {
  EMPTY_PER_MODE_STATS,
  getClosestMilestone,
  getCurrentTier,
  type GolfMedal,
  type PerModeMetaStats,
} from "@/lib/mastery";
import { buildDailyReportsFromLocalMeta, type RecoveredDailyRun } from "@/lib/hub-progress";
import { HubTransferCard } from "./HubTransferCard";

export interface CloudLedgerRun {
  id: number;
  seed: string;
  mode: "daily" | "practice";
  difficulty?: "standard" | "impossible";
  status: "full_press" | "proof_sheet";
  locked_tiles: number;
  slides_remaining: number;
  par_slides: number;
  score: number;
  intersections: number;
  share_grid: string;
  updated_at: string;
}

interface StatsViewProps {
  isSignedIn: boolean;
  user?: { name: string; email: string } | null;
  cloudRuns?: CloudLedgerRun[];
  dbConfigured?: boolean;
}

function medalBadge(medal: GolfMedal): { label: string; cls: string } {
  if (medal === "gold") {
    return { label: "Gold", cls: "bg-[#d49a3a]/20 text-[#7d5111] border-[#d49a3a]/40" };
  }
  if (medal === "silver") {
    return { label: "Silver", cls: "bg-[#8a8f98]/20 text-[#3e434b] border-[#8a8f98]/40" };
  }
  return { label: "Bronze", cls: "bg-[#b06b3b]/20 text-[#6e3d1c] border-[#b06b3b]/40" };
}

export function StatsView({
  isSignedIn,
  user = null,
  cloudRuns = [],
  dbConfigured = false,
}: StatsViewProps) {
  const [allStats, setAllStats] = useState<PerModeMetaStats>(EMPTY_PER_MODE_STATS);
  const [recoveredRuns, setRecoveredRuns] = useState<RecoveredDailyRun[]>([]);
  const [selectedVariant, setSelectedVariant] = useState<GameVariant>("standard");
  const [ledgerPlayerName, setLedgerPlayerName] = useState("");
  const [postingRunId, setPostingRunId] = useState<number | null>(null);
  const [postedRunIds, setPostedRunIds] = useState<Record<number, string>>({});
  const [postErrorByRunId, setPostErrorByRunId] = useState<Record<number, string>>({});
  const progressVersion = useProgressVersion();
  const savedPlayerName = loadSavedPlayerName();

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setAllStats(readAllModeMeta());
      setRecoveredRuns(readLocalRecoveredRuns());
    });
    return () => {
      active = false;
    };
  }, [progressVersion]);

  useEffect(() => {
    queueMicrotask(() => setLedgerPlayerName(savedPlayerName || user?.name?.trim() || ""));
  }, [savedPlayerName, user?.name]);

  async function handlePostLedgerRun(run: CloudLedgerRun) {
    const name = ledgerPlayerName.trim().slice(0, 24);
    if (!name) {
      setPostErrorByRunId((prev) => ({
        ...prev,
        [run.id]: "Enter a display name above before posting.",
      }));
      return;
    }

    setPostingRunId(run.id);
    setPostErrorByRunId((prev) => {
      const next = { ...prev };
      delete next[run.id];
      return next;
    });

    savePlayerName(name);
    const slidesUsed = Math.max(0, run.par_slides - run.slides_remaining);
    const medal = computeGolfMedal(slidesUsed, run.par_slides);

    try {
      const res = await fetch("/api/leaderboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerName: name,
          seed: run.seed,
          mode: run.mode,
          difficulty: run.difficulty === "impossible" ? "impossible" : "standard",
          medal,
          score: run.score,
          slidesUsed,
          parSlides: run.par_slides,
          lockedTiles: run.locked_tiles,
          intersections: run.intersections,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; message?: string };
      if (!res.ok || !data.ok) {
        setPostErrorByRunId((prev) => ({
          ...prev,
          [run.id]: data.message || "Could not post to leaderboard.",
        }));
      } else {
        setPostedRunIds((prev) => ({ ...prev, [run.id]: name }));
      }
    } catch {
      setPostErrorByRunId((prev) => ({
        ...prev,
        [run.id]: "Network error posting to leaderboard.",
      }));
    } finally {
      setPostingRunId(null);
    }
  }

  const stats = allStats[selectedVariant];
  const recentRuns = [
    ...stats.recentRuns,
    ...recoveredRuns.filter((run) => run.variant === undefined || run.variant === selectedVariant),
  ]
    .sort((a, b) => b.completedAt.localeCompare(a.completedAt))
    .slice(0, 12);

  const tier = getCurrentTier(stats);
  const milestone = getClosestMilestone(stats);
  const fullPressRate =
    stats.totalRuns > 0 ? Math.round((stats.totalFullPresses / stats.totalRuns) * 100) : 0;
  const avgVsPar =
    stats.totalRuns > 0
      ? ((stats.totalSlidesUsed - stats.totalParSlides) / stats.totalRuns).toFixed(1)
      : "—";
  const avgVsParFormatted =
    avgVsPar === "—" ? "—" : Number(avgVsPar) > 0 ? `+${avgVsPar}` : avgVsPar;

  const totalMedals = Math.max(1, stats.goldMedals + stats.silverMedals + stats.bronzeMedals);

  return (
    <main className="mx-auto min-h-dvh w-full max-w-md px-4 py-5 text-[#231e1a] lg:max-w-3xl lg:px-8 lg:py-8 2xl:max-w-5xl 2xl:py-12 3xl:max-w-6xl">
      <div className="flex items-center justify-between gap-2 border-b border-[#dfd3c2] pb-3">
        <Link
          href="/"
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#d6c9b8] bg-[#faf5ec] px-3 text-xs font-semibold text-[#231e1a] transition hover:bg-[#efe6d8] active:scale-95"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Board</span>
        </Link>

        <div className="flex items-center gap-1.5">
          <Link
            href="/leaderboard"
            className="inline-flex h-9 items-center gap-1 rounded-xl border border-[#d6c9b8] bg-[#faf5ec] px-3 text-xs font-semibold text-[#231e1a] transition hover:bg-[#efe6d8] active:scale-95"
          >
            <Trophy className="h-3.5 w-3.5 text-[#b87b22]" />
            <span>Leaderboard</span>
          </Link>
          <Link
            href="/settings"
            className="inline-flex h-9 items-center gap-1 rounded-xl border border-[#d6c9b8] bg-[#faf5ec] px-3 text-xs font-semibold text-[#231e1a] transition hover:bg-[#efe6d8] active:scale-95"
          >
            <Settings className="h-3.5 w-3.5 text-[#5e5145]" />
            <span>Settings</span>
          </Link>
        </div>
      </div>

      <header className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-[0.16em] text-[#9e3b24] uppercase">
            <BarChart3 className="h-3.5 w-3.5" />
            <span>Stats & Press Ledger</span>
          </div>
          <h1 className="mt-0.5 font-serif text-2xl font-bold tracking-tight">Your Press Career</h1>
        </div>

        <div
          role="tablist"
          aria-label="Stats game mode"
          className="grid grid-cols-2 gap-1 rounded-xl border border-[#dfd3c2] bg-[#efe6d8] p-1 sm:w-64"
        >
          <button
            type="button"
            role="tab"
            data-testid="stats-tab-standard"
            aria-selected={selectedVariant === "standard"}
            onClick={() => setSelectedVariant("standard")}
            className={`rounded-lg py-1.5 text-xs font-bold transition active:scale-[0.98] ${
              selectedVariant === "standard"
                ? "bg-[#231e1a] text-[#f4ede2] shadow-2xs"
                : "text-[#5e5145] hover:bg-[#e5dac9]"
            }`}
          >
            Standard ({allStats.standard.totalRuns})
          </button>
          <button
            type="button"
            role="tab"
            data-testid="stats-tab-impossible"
            aria-selected={selectedVariant === "impossible"}
            onClick={() => setSelectedVariant("impossible")}
            className={`rounded-lg py-1.5 text-xs font-bold transition active:scale-[0.98] ${
              selectedVariant === "impossible"
                ? "bg-[#9e3b24] text-white shadow-2xs"
                : "text-[#5e5145] hover:bg-[#e5dac9]"
            }`}
          >
            Impossible ({allStats.impossible.totalRuns})
          </button>
        </div>
      </header>

      {/* Mastery Rank Card */}
      <section className="mt-4 rounded-2xl border border-[#dfd3c2] bg-[#faf5ec] p-4 shadow-2xs">
        <div className="flex items-center justify-between text-xs font-bold text-[#4a3e33]">
          <span className="inline-flex items-center gap-1.5">
            <Award className="h-4 w-4 text-[#9e3b24]" />
            {tier.title}
          </span>
          <span className="font-mono text-[#9e3b24]">{milestone.percent}%</span>
        </div>
        <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-[#e3d7c6]">
          <div
            className="h-full rounded-full bg-[#9e3b24] transition-all duration-500"
            style={{ width: `${Math.max(4, milestone.percent)}%` }}
          />
        </div>
        <p className="mt-1.5 text-xs text-[#6d5f52]">{milestone.remainingText}</p>
      </section>

      {/* Key KPI Grid */}
      <section
        aria-label="Key statistics"
        data-testid="stats-kpi-grid"
        className="mt-3 grid grid-cols-3 gap-2 text-center"
      >
        <div className="rounded-xl border border-[#dfd3c2] bg-[#faf5ec] p-3">
          <div data-testid="stats-total-runs" className="font-mono text-xl font-bold">
            {stats.totalRuns}
          </div>
          <div className="text-[10px] font-semibold tracking-wide text-[#766658] uppercase">
            Runs
          </div>
        </div>
        <div className="rounded-xl border border-[#dfd3c2] bg-[#faf5ec] p-3">
          <div className="font-mono text-xl font-bold">{fullPressRate}%</div>
          <div className="text-[10px] font-semibold tracking-wide text-[#766658] uppercase">
            Full Press
          </div>
        </div>
        <div className="rounded-xl border border-[#dfd3c2] bg-[#faf5ec] p-3">
          <div data-testid="stats-best-score" className="font-mono text-xl font-bold text-[#9e3b24]">
            {stats.bestScore}
          </div>
          <div className="text-[10px] font-semibold tracking-wide text-[#766658] uppercase">
            Best Score
          </div>
        </div>
        <div className="rounded-xl border border-[#dfd3c2] bg-[#faf5ec] p-3">
          <div className="font-mono text-xl font-bold">{avgVsParFormatted}</div>
          <div className="text-[10px] font-semibold tracking-wide text-[#766658] uppercase">
            Avg vs Par
          </div>
        </div>
        <div className="rounded-xl border border-[#dfd3c2] bg-[#faf5ec] p-3">
          <div className="font-mono text-xl font-bold text-[#b87b22]">
            {stats.totalIntersections}
          </div>
          <div className="text-[10px] font-semibold tracking-wide text-[#766658] uppercase">
            Brass Cross
          </div>
        </div>
        <div className="rounded-xl border border-[#dfd3c2] bg-[#faf5ec] p-3">
          <div className="font-mono text-xl font-bold">{stats.totalDailiesCompleted}</div>
          <div className="text-[10px] font-semibold tracking-wide text-[#766658] uppercase">
            Dailies
          </div>
        </div>
      </section>

      {/* Golf Stamp Medals Breakdown */}
      <section className="mt-3 rounded-2xl border border-[#dfd3c2] bg-[#faf5ec] p-4 shadow-2xs">
        <h2 className="text-xs font-bold tracking-wider text-[#5e5145] uppercase">
          Golf Stamp Medals
        </h2>
        <div className="mt-2.5 space-y-2">
          {(
            [
              { label: "Gold (≤ Par)", count: stats.goldMedals, bar: "bg-[#d49a3a]" },
              { label: "Silver (Par +1–5)", count: stats.silverMedals, bar: "bg-[#8a8f98]" },
              { label: "Bronze (Completed)", count: stats.bronzeMedals, bar: "bg-[#b06b3b]" },
            ] as const
          ).map((row) => (
            <div key={row.label} className="flex items-center gap-2 text-xs">
              <span className="w-32 shrink-0 font-semibold text-[#4a3e33]">{row.label}</span>
              <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-[#e8dece]">
                <div
                  className={`h-full rounded-full ${row.bar} transition-all duration-500`}
                  style={{ width: `${row.count > 0 ? Math.max(8, (row.count / totalMedals) * 100) : 0}%` }}
                />
              </div>
              <span className="w-6 text-right font-mono font-bold text-[#231e1a]">{row.count}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Recent Runs */}
      <section className="mt-4">
        <h2 className="text-xs font-bold tracking-wider text-[#5e5145] uppercase">Recent Runs</h2>
        {recentRuns.length === 0 ? (
          <div className="mt-2 rounded-2xl border border-[#dfd3c2] bg-[#faf5ec] p-5 text-center text-xs text-[#6d5f52]">
            Complete a Daily or Practice puzzle to see your run history here.
          </div>
        ) : (
          <ul className="mt-2 space-y-2">
            {recentRuns.map((run, idx) => {
              const badge = "medal" in run ? medalBadge(run.medal) : null;
              const isDateSeed = /^\d{4}-\d{2}-\d{2}$/.test(run.seed);
              return (
                <li
                  key={`${run.seed}-${run.completedAt}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#dfd3c2] bg-[#faf5ec] px-3 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-bold text-[#231e1a]">{run.seed}</span>
                      {badge ? (
                        <span className={`rounded-full border px-1.5 py-0.2 text-[10px] font-bold uppercase ${badge.cls}`}>
                          {badge.label}
                        </span>
                      ) : (
                        <span className="text-[10px] text-[#6d5f52]">
                          The Margin{run.variant === undefined ? " · Difficulty not recorded" : ""}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#6d5f52]">
                      {"slidesUsed" in run
                        ? `${run.score} pts · ${run.slidesUsed}/${run.parSlides} slides · ${run.lockedTiles}/25`
                        : [
                            run.status === "full_press" ? "Full Press" : run.status === "proof_sheet" ? "Proof Sheet" : "Solved",
                            run.score !== undefined && `${run.score} pts`,
                            run.lockedTiles !== undefined && `${run.lockedTiles}/25`,
                          ].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  {isDateSeed && (
                    <Link
                      href={`/?archive=${run.seed}${selectedVariant === "impossible" ? "&variant=impossible" : ""}`}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#d6c9b8] bg-white px-2.5 py-1 text-[11px] font-bold text-[#231e1a] transition hover:bg-[#efe6d8]"
                    >
                      <Calendar className="h-3 w-3 text-[#9e3b24]" />
                      <span>Replay</span>
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      {/* Cloud Press Ledger (Synced Proof Sheets) */}
      <section data-testid="cloud-ledger-section" className="mt-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-[#5e5145] uppercase">
            <BookOpen className="h-3.5 w-3.5 text-[#9e3b24]" />
            <span>Synced Press Ledger</span>
          </h2>
          {isSignedIn && user && (
            <span className="max-w-[180px] truncate text-[11px] text-[#6d5f52]">
              {user.name || user.email}
            </span>
          )}
        </div>

        {!isSignedIn ? (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#dfd3c2] bg-[#faf5ec] p-4">
            <p className="max-w-md text-xs text-[#5e5145]">
              Sign in from Settings to archive and sync your Proof Sheets to the Cloud Press Ledger
              across devices.
            </p>
            <Link
              href="/auth?redirect=/stats"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#9e3b24] px-3.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#87311d] active:scale-95"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>Sign in</span>
            </Link>
          </div>
        ) : !dbConfigured ? (
          <p className="mt-2 rounded-2xl border border-[#dfd3c2] bg-[#faf5ec] p-4 text-xs text-[#6d5f52]">
            Cloud ledger database is not configured yet. Your local stats and runs are still saved
            on this device.
          </p>
        ) : cloudRuns.length === 0 ? (
          <p className="mt-2 rounded-2xl border border-[#dfd3c2] bg-[#faf5ec] p-4 text-xs text-[#6d5f52]">
            Complete a Daily Press or Practice board while signed in to archive your synced proof
            sheets here.
          </p>
        ) : (
          <div className="mt-2 flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#dfd3c2] bg-[#faf5ec] px-3 py-2 text-xs">
              <label
                htmlFor="ledger-leaderboard-name"
                className="font-semibold text-[#5e5145]"
              >
                Leaderboard name
              </label>
              <input
                id="ledger-leaderboard-name"
                data-testid="ledger-player-name-input"
                type="text"
                maxLength={24}
                value={ledgerPlayerName}
                onChange={(e) => {
                  setLedgerPlayerName(e.target.value);
                  if (e.target.value.trim()) {
                    savePlayerName(e.target.value);
                  }
                }}
                placeholder="Your name (1–24 chars)"
                className="h-8 w-44 rounded-lg border border-[#d6c9b8] bg-white px-2.5 text-xs font-semibold text-[#231e1a] outline-none transition focus:border-[#9e3b24]"
              />
            </div>

            {cloudRuns.map((run) => {
              const isPosting = postingRunId === run.id;
              const postedAs = postedRunIds[run.id];
              const postError = postErrorByRunId[run.id];

              return (
                <article
                  key={run.id}
                  data-testid={`cloud-ledger-run-${run.id}`}
                  className="flex flex-col gap-2 rounded-xl border border-[#dfd3c2] bg-[#faf5ec] p-3 shadow-2xs"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-[#231e1a]">
                          {run.mode === "daily" ? `Daily ${run.seed}` : `Practice #${run.seed}`}
                        </span>
                        {run.status === "full_press" && (
                          <span className="rounded-full bg-[#b87b22]/15 px-2 py-0.5 text-[10px] font-bold text-[#8a5810]">
                            FULL PRESS
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#6d5f52]">
                        {run.locked_tiles}/25 locked · {run.slides_remaining}/{run.par_slides} slides left ·{" "}
                        <strong className="text-[#231e1a]">{run.score} pts</strong>
                      </p>
                    </div>
                    <pre className="shrink-0 font-mono text-[10px] leading-[1.15] select-none">
                      {run.share_grid}
                    </pre>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e8dece] pt-2">
                    {postedAs ? (
                      <div className="flex w-full items-center justify-between gap-2 text-[11px]">
                        <span
                          data-testid={`ledger-posted-${run.id}`}
                          className="inline-flex items-center gap-1 font-semibold text-[#2c6b4f]"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>Posted to leaderboard as {postedAs}</span>
                        </span>
                        <Link
                          href="/leaderboard"
                          className="font-bold text-[#9e3b24] underline-offset-2 hover:underline"
                        >
                          View
                        </Link>
                      </div>
                    ) : (
                      <>
                        {postError ? (
                          <span className="text-[11px] font-medium text-[#b91c1c]">{postError}</span>
                        ) : (
                          <span className="text-[11px] text-[#7c6d5f]">
                            Share this synced run on the public leaderboard
                          </span>
                        )}
                        <button
                          type="button"
                          data-testid={`ledger-post-${run.id}`}
                          disabled={isPosting}
                          onClick={() => handlePostLedgerRun(run)}
                          className="inline-flex min-h-[32px] shrink-0 items-center gap-1.5 rounded-lg border border-[#d6c9b8] bg-white px-2.5 text-[11px] font-bold text-[#231e1a] shadow-2xs transition hover:bg-[#efe6d8] active:scale-95 disabled:opacity-50"
                        >
                          {isPosting ? (
                            <Loader2 className="h-3 w-3 animate-spin text-[#9e3b24]" />
                          ) : (
                            <Send className="h-3 w-3 text-[#9e3b24]" />
                          )}
                          <span>{isPosting ? "Posting…" : "Post to Leaderboard"}</span>
                        </button>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <HubTransferCard reports={buildDailyReportsFromLocalMeta(allStats, { days: 60 })} />
    </main>
  );
}
