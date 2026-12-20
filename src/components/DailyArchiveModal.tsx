"use client";

import { useMemo, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight, X } from "lucide-react";
import { getLocalDateSeed } from "@/engine/generator";
import type { GolfMedal } from "@/lib/mastery";

interface DailyArchiveModalProps {
  activeSeed: string;
  completedDailySeeds: readonly string[];
  recoveredDailySeeds: readonly string[];
  dailyMedals: Readonly<Record<string, GolfMedal>>;
  onSelectDate: (dateSeed: string) => void;
  onClose: () => void;
}

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"] as const;

function parseDateSeed(seed: string): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(seed);
  if (!m) return null;
  return { year: Number(m[1]), month: Number(m[2]) - 1, day: Number(m[3]) };
}

function formatDateSeed(year: number, month: number, day: number): string {
  const mm = String(month + 1).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return `${year}-${mm}-${dd}`;
}

export function DailyArchiveModal({
  activeSeed,
  completedDailySeeds,
  recoveredDailySeeds,
  dailyMedals,
  onSelectDate,
  onClose,
}: DailyArchiveModalProps) {
  const todaySeed = useMemo(() => getLocalDateSeed(), []);
  const todayParts = useMemo(
    () => parseDateSeed(todaySeed) ?? { year: 2026, month: 11, day: 15 },
    [todaySeed],
  );
  const initialParts = parseDateSeed(activeSeed) ?? todayParts;

  const [viewYear, setViewYear] = useState(initialParts.year);
  const [viewMonth, setViewMonth] = useState(initialParts.month);

  const completedSet = useMemo(() => new Set(completedDailySeeds), [completedDailySeeds]);
  const recoveredSet = useMemo(() => new Set(recoveredDailySeeds), [recoveredDailySeeds]);

  const monthLabel = useMemo(() => {
    const d = new Date(viewYear, viewMonth, 1);
    return d.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  }, [viewYear, viewMonth]);

  const canGoNext =
    viewYear < todayParts.year || (viewYear === todayParts.year && viewMonth < todayParts.month);

  function goPrevMonth() {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function goNextMonth() {
    if (!canGoNext) return;
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  const cells = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const result: ({ day: number; seed: string; isFuture: boolean } | null)[] = [];
    for (let i = 0; i < firstWeekday; i++) {
      result.push(null);
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const seed = formatDateSeed(viewYear, viewMonth, day);
      result.push({ day, seed, isFuture: seed > todaySeed });
    }
    return result;
  }, [viewYear, viewMonth, todaySeed]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Daily Puzzle Archive"
      data-testid="archive-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1a1511]/70 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="animate-sheet-in relative w-full max-w-sm rounded-2xl border-2 border-[#cbbca8] bg-[#faf5ec] p-5 text-[#231e1a] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Archive"
          className="absolute top-3 right-3 flex h-9 w-9 items-center justify-center rounded-lg text-[#6e6053] transition hover:bg-[#ece2d2]"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-[0.16em] text-[#9e3b24] uppercase">
          <Calendar className="h-3.5 w-3.5" />
          <span>Daily Archive</span>
        </div>
        <h2 className="mt-0.5 font-serif text-xl font-bold tracking-tight">
          Play Past Daily Presses
        </h2>
        <p className="mt-0.5 text-[11px] text-[#6d5f52]">
          Pick any past date to play or replay its deterministic 5×5 board.
        </p>

        {/* Month Navigation */}
        <div className="mt-3 flex items-center justify-between rounded-xl border border-[#dfd3c2] bg-[#f3eadc] px-2 py-1.5">
          <button
            type="button"
            data-testid="archive-prev-month"
            onClick={goPrevMonth}
            aria-label="Previous month"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#231e1a] transition hover:bg-[#e5dac9] active:scale-95"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="font-serif text-sm font-bold text-[#231e1a]">{monthLabel}</span>
          <button
            type="button"
            data-testid="archive-next-month"
            onClick={goNextMonth}
            disabled={!canGoNext}
            aria-label="Next month"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#231e1a] transition hover:bg-[#e5dac9] active:scale-95 disabled:opacity-30"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {/* Weekday Headers */}
        <div className="mt-2.5 grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-[#7c6d5f] uppercase">
          {WEEKDAYS.map((w) => (
            <div key={w} className="py-0.5">
              {w}
            </div>
          ))}
        </div>

        {/* Calendar Grid */}
        <div className="mt-1 grid grid-cols-7 gap-1">
          {cells.map((cell, idx) => {
            if (!cell) {
              return <div key={`empty-${idx}`} className="h-10" />;
            }
            const isSelected = cell.seed === activeSeed;
            const isToday = cell.seed === todaySeed;
            const medal = dailyMedals[cell.seed];
            const isRecovered = !medal && !completedSet.has(cell.seed) && recoveredSet.has(cell.seed);
            const isDone = Boolean(medal) || completedSet.has(cell.seed) || isRecovered;
            const dotClass =
              medal === "gold"
                ? "bg-[#d49a3a]"
                : medal === "silver"
                  ? "bg-[#8a8f98]"
                  : medal === "bronze"
                    ? "bg-[#b06b3b]"
                    : "bg-[#9e3b24]";

            return (
              <button
                key={cell.seed}
                type="button"
                data-testid={`archive-day-${cell.seed}`}
                disabled={cell.isFuture}
                onClick={() => onSelectDate(cell.seed)}
                className={`relative flex h-10 flex-col items-center justify-center rounded-xl border text-xs font-semibold transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-30 ${
                  isSelected
                    ? "border-[#9e3b24] bg-[#9e3b24] text-white shadow-xs"
                    : isToday
                      ? "border-[#231e1a] bg-[#231e1a]/10 text-[#231e1a] hover:bg-[#e7dccb]"
                      : "border-[#e5dac9] bg-white/80 text-[#231e1a] hover:bg-[#efe6d8]"
                }`}
              >
                <span>{cell.day}</span>
                {isDone && (
                  <span
                    aria-label={medal ? `${medal} medal` : isRecovered ? "Completed in The Margin (difficulty not recorded)" : "Completed"}
                    className={`mt-0.5 h-1.5 w-1.5 rounded-full ${
                      isSelected ? "bg-[#f4ede2]" : dotClass
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Legend + Jump to Today */}
        <div className="mt-3 flex items-center justify-between text-[10px] text-[#6d5f52]">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#d49a3a]" /> Gold
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#8a8f98]" /> Silver
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#b06b3b]" /> Bronze
            </span>
          </div>
          <button
            type="button"
            onClick={() => onSelectDate(todaySeed)}
            className="font-bold text-[#9e3b24] hover:underline"
          >
            Jump to Today
          </button>
        </div>
      </div>
    </div>
  );
}
