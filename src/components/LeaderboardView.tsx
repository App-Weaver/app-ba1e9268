"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, BarChart3, Calendar, Send, Trophy } from "lucide-react";
import { getLocalDateSeed } from "@/engine/generator";
import type { GameVariant } from "@/engine/types";
import {
  getCompletedRunKey,
  loadSavedPlayerName,
  readAutoPostedMap,
  readLocalMeta,
  saveAutoPostedEntry,
  savePlayerName,
} from "@/hooks/usePersistence";
import { limitTopScoresPerPlayer, type LeaderboardEntry } from "@/lib/leaderboard";
import type { CompletedRunSummary, GolfMedal } from "@/lib/mastery";
import { activeProgressScope } from "@/lib/browser-progress";
import { useProgressVersion } from "./ProgressSync";

interface LeaderboardViewProps {
  defaultPlayerName: string;
}

type LeaderboardScope = "all" | "daily" | "practice";

function medalStyle(medal: GolfMedal): string {
  if (medal === "gold") return "bg-[#d49a3a]/20 text-[#7d5111] border-[#d49a3a]/40";
  if (medal === "silver") return "bg-[#8a8f98]/20 text-[#3e434b] border-[#8a8f98]/40";
  return "bg-[#b06b3b]/20 text-[#6e3d1c] border-[#b06b3b]/40";
}

export function LeaderboardView({ defaultPlayerName }: LeaderboardViewProps) {
  const todaySeed = useMemo(() => getLocalDateSeed(), []);
  const [scope, setScope] = useState<LeaderboardScope>("all");
  const [variant, setVariant] = useState<GameVariant>("standard");
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [playerName, setPlayerName] = useState("");
  const [localRuns, setLocalRuns] = useState<CompletedRunSummary[]>([]);
  const [postedRuns, setPostedRuns] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitMessage, setSubmitMessage] = useState<string | null>(null);
  const version = useProgressVersion();
  const savedName = loadSavedPlayerName() || defaultPlayerName;

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setLocalRuns(readLocalMeta(variant).recentRuns);
      setPostedRuns(readAutoPostedMap());
    });
    return () => {
      active = false;
    };
  }, [version, variant]);

  useEffect(() => {
    queueMicrotask(() => setPlayerName(savedName));
  }, [savedName]);

  const loadEntries = useCallback(
    async (targetScope: LeaderboardScope, targetVariant: GameVariant): Promise<LeaderboardEntry[]> => {
      const params = new URLSearchParams({ scope: targetScope, variant: targetVariant });
      if (targetScope === "daily") {
        params.set("seed", todaySeed);
      }
      const res = await fetch(`/api/leaderboard?${params.toString()}`, { cache: "no-store" });
      const data = (await res.json().catch(() => null)) as
        | { ok: true; entries: LeaderboardEntry[] }
        | null;
      return data?.ok ? limitTopScoresPerPlayer(data.entries) : [];
    },
    [todaySeed],
  );

  useEffect(() => {
    let active = true;
    loadEntries(scope, variant)
      .then((rows) => {
        if (!active) return;
        setEntries(rows);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setEntries([]);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [scope, variant, loadEntries]);

  const bestLocalRun = useMemo(() => {
    if (localRuns.length === 0) return null;
    return [...localRuns].sort((a, b) => b.score - a.score || a.slidesUsed - b.slidesUsed)[0];
  }, [localRuns]);

  const bestLocalRunKey = useMemo(
    () => (bestLocalRun ? getCompletedRunKey(bestLocalRun) : null),
    [bestLocalRun],
  );
  const bestRunPostedAs = bestLocalRunKey ? postedRuns[bestLocalRunKey] ?? null : null;

  async function handleQuickSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = playerName.trim();
    if (!trimmed) {
      setSubmitMessage("Enter your name first (no login required).");
      return;
    }
    if (!bestLocalRun || bestRunPostedAs) {
      savePlayerName(trimmed);
      setSubmitMessage(
        bestRunPostedAs
          ? `Saved as ${trimmed}! Your best run is already on the leaderboard.`
          : `Saved as ${trimmed}! Future Daily puzzles will auto-post.`,
      );
      return;
    }
    setSubmitting(true);
    const ownerScope = activeProgressScope();
    setSubmitMessage(null);
    savePlayerName(trimmed);
    try {
      const res = await fetch("/api/leaderboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerName: trimmed,
          seed: bestLocalRun.seed,
          mode: bestLocalRun.mode,
          difficulty: variant,
          medal: bestLocalRun.medal,
          score: bestLocalRun.score,
          slidesUsed: bestLocalRun.slidesUsed,
          parSlides: bestLocalRun.parSlides,
          lockedTiles: bestLocalRun.lockedTiles,
          intersections: bestLocalRun.intersections,
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | { ok: true; duplicate?: boolean }
        | { ok: false; message?: string }
        | null;
      if (data?.ok) {
        if (bestLocalRunKey) {
          saveAutoPostedEntry(bestLocalRunKey, trimmed, ownerScope);
          setPostedRuns((prev) => ({ ...prev, [bestLocalRunKey]: trimmed }));
        }
        setSubmitMessage(
          data.duplicate
            ? `Already posted ${bestLocalRun.score} pts as ${trimmed}.`
            : `Posted ${bestLocalRun.score} pts as ${trimmed}!`,
        );
        const refreshed = await loadEntries(scope, variant);
        setEntries(refreshed);
      } else {
        setSubmitMessage(data?.message ?? "Could not post score.");
      }
    } catch {
      setSubmitMessage("Could not reach the leaderboard.");
    } finally {
      setSubmitting(false);
    }
  }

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

        <Link
          href="/stats"
          className="inline-flex h-9 items-center gap-1 rounded-xl border border-[#d6c9b8] bg-[#faf5ec] px-3 text-xs font-semibold text-[#231e1a] transition hover:bg-[#efe6d8] active:scale-95"
        >
          <BarChart3 className="h-3.5 w-3.5 text-[#9e3b24]" />
          <span>Stats</span>
        </Link>
      </div>

      <header className="mt-4">
        <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-[0.16em] text-[#9e3b24] uppercase">
          <Trophy className="h-3.5 w-3.5 text-[#b87b22]" />
          <span>Public Leaderboard</span>
        </div>
        <h1 className="mt-0.5 font-serif text-2xl font-bold tracking-tight">Top Pressmen</h1>
        <p className="mt-0.5 text-xs text-[#6d5f52]">
          Shows up to the top 3 scores per player. Enter your name to post a run — no login required.
        </p>
      </header>

      {/* Quick Post Best Run Card */}
      <form
        onSubmit={(e) => void handleQuickSubmit(e)}
        className="mt-4 rounded-2xl border border-[#dfd3c2] bg-[#faf5ec] p-3.5 shadow-2xs"
      >
        <div className="flex items-center justify-between text-xs font-bold text-[#4a3e33]">
          <span>Post Your Best Local Run</span>
          {bestLocalRun && (
            <span className="font-mono text-[11px] text-[#9e3b24]">
              {bestLocalRun.score} pts ({bestLocalRun.slidesUsed}/{bestLocalRun.parSlides})
            </span>
          )}
        </div>
        <div className="mt-2 flex items-center gap-2">
          <input
            type="text"
            data-testid="leaderboard-name-input"
            value={playerName}
            onChange={(e) => setPlayerName(e.target.value)}
            maxLength={24}
            placeholder="Your display name"
            className="min-w-0 flex-1 rounded-xl border border-[#d6c9b8] bg-white px-3 py-2 text-xs text-[#231e1a] outline-none focus:border-[#9e3b24]"
          />
          <button
            type="submit"
            data-testid="leaderboard-post-button"
            disabled={submitting}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-[#9e3b24] px-3.5 text-xs font-bold text-white transition hover:bg-[#87311d] active:scale-95 disabled:opacity-45"
          >
            <Send className="h-3.5 w-3.5" />
            <span>
              {submitting ? "Posting…" : bestLocalRun && !bestRunPostedAs ? "Post" : "Save Name"}
            </span>
          </button>
        </div>
        {bestRunPostedAs && (
          <p className="mt-1.5 text-[11px] text-[#7c6d5f]">
            Best local run already posted as {bestRunPostedAs}.
          </p>
        )}
        {!bestLocalRun && (
          <p className="mt-1.5 text-[11px] text-[#7c6d5f]">
            Save your name now and future Daily puzzles will auto-post when you finish.
          </p>
        )}
        {submitMessage && (
          <p className="mt-1.5 text-[11px] font-semibold text-[#2d6a3e]">{submitMessage}</p>
        )}
      </form>

      {/* Scope Filter Tabs */}
      <div
        role="tablist"
        aria-label="Leaderboard scope"
        className="mt-4 grid grid-cols-3 gap-1 rounded-xl border border-[#dfd3c2] bg-[#efe6d8] p-1"
      >
        {(
          [
            { id: "all", label: "All-Time" },
            { id: "daily", label: "Today's Daily" },
            { id: "practice", label: "Practice" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={scope === tab.id}
            data-testid={`leaderboard-tab-${tab.id}`}
            onClick={() => setScope(tab.id)}
            className={`rounded-lg py-1.5 text-xs font-bold transition active:scale-[0.98] ${
              scope === tab.id
                ? "bg-[#231e1a] text-[#f4ede2] shadow-2xs"
                : "text-[#5e5145] hover:bg-[#e5dac9]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Mode Filter Tabs (Standard / Impossible) under each leaderboard list */}
      <div
        role="tablist"
        aria-label="Leaderboard game mode"
        className="mt-2 grid grid-cols-2 gap-1 rounded-xl border border-[#dfd3c2] bg-[#faf5ec] p-1"
      >
        {(
          [
            { id: "standard", label: "Standard" },
            { id: "impossible", label: "Impossible" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={variant === tab.id}
            data-testid={`leaderboard-variant-${tab.id}`}
            onClick={() => {
              setLoading(true);
              setVariant(tab.id);
            }}
            className={`rounded-lg py-1.5 text-xs font-bold transition active:scale-[0.98] ${
              variant === tab.id
                ? tab.id === "impossible"
                  ? "bg-[#9e3b24] text-white shadow-2xs"
                  : "bg-[#231e1a] text-[#f4ede2] shadow-2xs"
                : "text-[#5e5145] hover:bg-[#efe6d8]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Rankings List */}
      <section className="mt-3" data-testid="leaderboard-list">
        {loading ? (
          <div className="rounded-2xl border border-[#dfd3c2] bg-[#faf5ec] p-6 text-center text-xs text-[#6d5f52]">
            Loading rankings…
          </div>
        ) : entries.length === 0 ? (
          <div className="rounded-2xl border border-[#dfd3c2] bg-[#faf5ec] p-6 text-center text-xs text-[#6d5f52]">
            No entries yet for this board. Finish a run and enter your name to claim #1!
          </div>
        ) : (
          <ol className="space-y-2">
            {entries.map((entry, idx) => {
              const rank = idx + 1;
              const isDateSeed = /^\d{4}-\d{2}-\d{2}$/.test(entry.seed);
              return (
                <li
                  key={entry.id}
                  data-testid={`leaderboard-row-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#dfd3c2] bg-[#faf5ec] px-3 py-2.5 text-xs shadow-2xs"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-bold ${
                        rank === 1
                          ? "bg-[#d49a3a] text-[#231e1a]"
                          : rank === 2
                            ? "bg-[#c7cbd1] text-[#231e1a]"
                            : rank === 3
                              ? "bg-[#c9875b] text-white"
                              : "bg-[#ebe2d5] text-[#5e5145]"
                      }`}
                    >
                      {rank}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-bold text-[#231e1a]">
                          {entry.playerName}
                        </span>
                        <span
                          className={`shrink-0 rounded-full border px-1.5 py-0.2 text-[9px] font-bold uppercase ${medalStyle(entry.medal)}`}
                        >
                          {entry.medal}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#6d5f52]">
                        <span>
                          {entry.slidesUsed}/{entry.parSlides} slides
                        </span>
                        <span>·</span>
                        {isDateSeed ? (
                          <Link
                            href={`/?archive=${entry.seed}`}
                            className="inline-flex items-center gap-0.5 font-mono text-[10px] text-[#9e3b24] hover:underline"
                          >
                            <Calendar className="h-2.5 w-2.5" />
                            {entry.seed}
                          </Link>
                        ) : (
                          <span className="truncate font-mono text-[10px]">{entry.mode}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    <div className="font-mono text-base font-bold text-[#9e3b24]">
                      {entry.score}
                    </div>
                    <div className="text-[10px] font-semibold text-[#766658] uppercase">pts</div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </main>
  );
}
