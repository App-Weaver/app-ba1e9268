"use client";

import Link from "next/link";
import { BookOpen, BookText, HelpCircle, LogIn, Volume2, VolumeX } from "lucide-react";
import { SignOutButton } from "@/components/sign-out-button";

interface HeaderProps {
  mode: "daily" | "practice";
  seed: string;
  muted: boolean;
  onToggleMute: () => void;
  onOpenClues: () => void;
  onOpenTutorial: () => void;
  onSwitchMode: (mode: "daily" | "practice") => void;
  user: { name: string; email: string } | null;
}

export function Header({
  mode,
  seed,
  muted,
  onToggleMute,
  onOpenClues,
  onOpenTutorial,
  onSwitchMode,
  user,
}: HeaderProps) {
  return (
    <header className="flex w-full items-center justify-between gap-2 border-b border-[#dfd3c2] pb-2">
      <div className="flex min-w-0 items-center gap-2">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#9e3b24] font-serif text-sm font-bold text-[#f4ede2] shadow-xs">
          LP
        </div>
        <div className="min-w-0">
          <h1 className="truncate font-serif text-base leading-tight font-bold tracking-tight text-[#231e1a]">
            Letterpress Lock
          </h1>
          <div className="flex items-center gap-1.5 text-[11px] text-[#766658]">
            <button
              type="button"
              onClick={() => onSwitchMode("daily")}
              className={`rounded px-1.5 py-0.5 font-semibold transition ${
                mode === "daily"
                  ? "bg-[#231e1a] text-[#f4ede2]"
                  : "hover:bg-[#e5dac9] text-[#6d5f52]"
              }`}
            >
              Daily
            </button>
            <button
              type="button"
              onClick={() => onSwitchMode("practice")}
              className={`rounded px-1.5 py-0.5 font-semibold transition ${
                mode === "practice"
                  ? "bg-[#231e1a] text-[#f4ede2]"
                  : "hover:bg-[#e5dac9] text-[#6d5f52]"
              }`}
            >
              Practice
            </button>
            <span className="hidden truncate font-mono text-[10px] sm:inline">#{seed}</span>
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          data-testid="clues-button"
          onClick={onOpenClues}
          aria-label="Crossword word definitions"
          title="Crossword Clues"
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#d6c9b8] bg-[#faf5ec] text-[#9e3b24] transition hover:bg-[#efe6d8] active:scale-95"
        >
          <BookText className="h-4 w-4" />
        </button>

        <button
          type="button"
          data-testid="tutorial-button"
          onClick={onOpenTutorial}
          aria-label="How to play tutorial"
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#d6c9b8] bg-[#faf5ec] text-[#3d352e] transition hover:bg-[#efe6d8] active:scale-95"
        >
          <HelpCircle className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? "Unmute sound effects" : "Mute sound effects"}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#d6c9b8] bg-[#faf5ec] text-[#3d352e] transition hover:bg-[#efe6d8] active:scale-95"
        >
          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>

        {user ? (
          <>
            <Link
              href="/ledger"
              aria-label="Open Press Ledger"
              className="inline-flex h-10 items-center gap-1 rounded-xl border border-[#d6c9b8] bg-[#faf5ec] px-2.5 text-xs font-semibold text-[#231e1a] transition hover:bg-[#efe6d8] active:scale-95"
            >
              <BookOpen className="h-3.5 w-3.5 text-[#9e3b24]" />
              <span>Ledger</span>
            </Link>
            <SignOutButton className="inline-flex h-10 items-center rounded-xl border border-[#d6c9b8] bg-[#faf5ec] px-2.5 text-xs font-semibold text-[#6e6053] transition hover:bg-[#efe6d8] active:scale-95" />
          </>
        ) : (
          <Link
            href="/auth"
            className="inline-flex h-10 items-center gap-1 rounded-xl border border-[#d6c9b8] bg-[#faf5ec] px-2.5 text-xs font-semibold text-[#231e1a] transition hover:bg-[#efe6d8] active:scale-95"
          >
            <LogIn className="h-3.5 w-3.5 text-[#9e3b24]" />
            <span>Sign in</span>
          </Link>
        )}
      </div>
    </header>
  );
}
