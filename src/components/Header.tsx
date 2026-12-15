"use client";

import Link from "next/link";
import { BarChart3, BookOpen, HelpCircle, LogIn, Trophy, Volume2, VolumeX } from "lucide-react";
import { SignOutButton } from "@/components/sign-out-button";

interface HeaderProps {
  muted: boolean;
  onToggleMute: () => void;
  onOpenTutorial: () => void;
  user: { name: string; email: string } | null;
}

export function Header({ muted, onToggleMute, onOpenTutorial, user }: HeaderProps) {
  return (
    <header className="flex w-full shrink-0 items-center justify-between gap-1.5 border-b border-[#dfd3c2] pb-1.5">
      <div className="flex min-w-0 items-center gap-1.5">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#9e3b24] font-serif text-xs font-bold text-[#f4ede2] shadow-xs">
          LP
        </div>
        <h1 className="truncate font-serif text-sm leading-tight font-bold tracking-tight text-[#231e1a] sm:text-base">
          Letterpress Lock
        </h1>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <Link
          href="/stats"
          data-testid="stats-link"
          aria-label="Player Stats"
          title="Stats"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#d6c9b8] bg-[#faf5ec] text-[#3d352e] transition hover:bg-[#efe6d8] active:scale-95"
        >
          <BarChart3 className="h-3.5 w-3.5 text-[#9e3b24]" />
        </Link>

        <Link
          href="/leaderboard"
          data-testid="leaderboard-link"
          aria-label="Leaderboard"
          title="Leaderboard"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#d6c9b8] bg-[#faf5ec] text-[#3d352e] transition hover:bg-[#efe6d8] active:scale-95"
        >
          <Trophy className="h-3.5 w-3.5 text-[#b87b22]" />
        </Link>

        <button
          type="button"
          data-testid="tutorial-button"
          onClick={onOpenTutorial}
          aria-label="How to play tutorial"
          title="How to Play"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#d6c9b8] bg-[#faf5ec] text-[#3d352e] transition hover:bg-[#efe6d8] active:scale-95"
        >
          <HelpCircle className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? "Unmute sound effects" : "Mute sound effects"}
          title={muted ? "Unmute" : "Mute"}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#d6c9b8] bg-[#faf5ec] text-[#3d352e] transition hover:bg-[#efe6d8] active:scale-95"
        >
          {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
        </button>

        {user ? (
          <>
            <Link
              href="/ledger"
              aria-label="Open Press Ledger"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#d6c9b8] bg-[#faf5ec] px-2 text-[11px] font-semibold text-[#231e1a] transition hover:bg-[#efe6d8] active:scale-95"
            >
              <BookOpen className="h-3.5 w-3.5 text-[#9e3b24]" />
              <span className="hidden sm:inline">Ledger</span>
            </Link>
            <SignOutButton className="inline-flex h-8 items-center rounded-lg border border-[#d6c9b8] bg-[#faf5ec] px-2 text-[11px] font-semibold text-[#6e6053] transition hover:bg-[#efe6d8] active:scale-95" />
          </>
        ) : (
          <Link
            href="/auth"
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#d6c9b8] bg-[#faf5ec] px-2 text-[11px] font-semibold text-[#231e1a] transition hover:bg-[#efe6d8] active:scale-95"
          >
            <LogIn className="h-3.5 w-3.5 text-[#9e3b24]" />
            <span>Sign in</span>
          </Link>
        )}
      </div>
    </header>
  );
}
