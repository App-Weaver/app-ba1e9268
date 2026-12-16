"use client";

import Link from "next/link";
import { BarChart3, BookOpen, Download, HelpCircle, LogIn, Trophy, Volume2, VolumeX } from "lucide-react";
import { SignOutButton } from "@/components/sign-out-button";
import { usePwaInstall } from "@/hooks/usePwaInstall";

interface HeaderProps {
  muted: boolean;
  onToggleMute: () => void;
  onOpenTutorial: () => void;
  user: { name: string; email: string } | null;
}

export function Header({ muted, onToggleMute, onOpenTutorial, user }: HeaderProps) {
  const { canInstall, promptInstall } = usePwaInstall();

  return (
    <header className="flex w-full shrink-0 items-center justify-between gap-1.5 border-b border-[#dfd3c2] pb-1.5 lg:pb-3">
      <div className="flex min-w-0 items-center gap-1.5 lg:gap-2.5">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#9e3b24] font-serif text-xs font-bold text-[#f4ede2] shadow-xs lg:h-9 lg:w-9 lg:rounded-xl lg:text-sm">
          LP
        </div>
        <div className="min-w-0">
          <h1 className="truncate font-serif text-sm leading-tight font-bold tracking-tight text-[#231e1a] sm:text-base lg:text-xl">
            Letterpress Lock
          </h1>
          <p className="hidden text-[11px] text-[#7c6d5f] lg:block">
            5×5 Skip-Wrap Word-Sliding Press
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1 lg:gap-1.5">
        {canInstall && (
          <button
            type="button"
            data-testid="pwa-install-button"
            onClick={() => void promptInstall()}
            aria-label="Install Letterpress Lock app"
            title="Install App"
            className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#9e3b24] px-2 text-[11px] font-bold text-white shadow-xs transition hover:bg-[#87311d] active:scale-95 lg:h-9 lg:px-3 lg:text-xs"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Install</span>
          </button>
        )}

        <Link
          href="/stats"
          data-testid="stats-link"
          aria-label="Player Stats"
          title="Stats"
          className="flex h-8 w-8 items-center justify-center gap-1.5 rounded-lg border border-[#d6c9b8] bg-[#faf5ec] text-[#3d352e] transition hover:bg-[#efe6d8] active:scale-95 lg:h-9 lg:w-auto lg:px-3 lg:text-xs lg:font-semibold"
        >
          <BarChart3 className="h-3.5 w-3.5 text-[#9e3b24]" />
          <span className="hidden lg:inline">Stats</span>
        </Link>

        <Link
          href="/leaderboard"
          data-testid="leaderboard-link"
          aria-label="Leaderboard"
          title="Leaderboard"
          className="flex h-8 w-8 items-center justify-center gap-1.5 rounded-lg border border-[#d6c9b8] bg-[#faf5ec] text-[#3d352e] transition hover:bg-[#efe6d8] active:scale-95 lg:h-9 lg:w-auto lg:px-3 lg:text-xs lg:font-semibold"
        >
          <Trophy className="h-3.5 w-3.5 text-[#b87b22]" />
          <span className="hidden lg:inline">Leaderboard</span>
        </Link>

        <button
          type="button"
          data-testid="tutorial-button"
          onClick={onOpenTutorial}
          aria-label="How to play tutorial"
          title="How to Play"
          className="flex h-8 w-8 items-center justify-center gap-1.5 rounded-lg border border-[#d6c9b8] bg-[#faf5ec] text-[#3d352e] transition hover:bg-[#efe6d8] active:scale-95 lg:h-9 lg:w-auto lg:px-3 lg:text-xs lg:font-semibold"
        >
          <HelpCircle className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">How to Play</span>
        </button>

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? "Unmute sound effects" : "Mute sound effects"}
          title={muted ? "Unmute" : "Mute"}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#d6c9b8] bg-[#faf5ec] text-[#3d352e] transition hover:bg-[#efe6d8] active:scale-95 lg:h-9 lg:w-9"
        >
          {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
        </button>

        {user ? (
          <>
            <Link
              href="/ledger"
              aria-label="Open Press Ledger"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#d6c9b8] bg-[#faf5ec] px-2 text-[11px] font-semibold text-[#231e1a] transition hover:bg-[#efe6d8] active:scale-95 lg:h-9 lg:px-3 lg:text-xs"
            >
              <BookOpen className="h-3.5 w-3.5 text-[#9e3b24]" />
              <span className="hidden sm:inline">Ledger</span>
            </Link>
            <SignOutButton className="inline-flex h-8 items-center rounded-lg border border-[#d6c9b8] bg-[#faf5ec] px-2 text-[11px] font-semibold text-[#6e6053] transition hover:bg-[#efe6d8] active:scale-95 lg:h-9 lg:px-3 lg:text-xs" />
          </>
        ) : (
          <Link
            href="/auth"
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#d6c9b8] bg-[#faf5ec] px-2 text-[11px] font-semibold text-[#231e1a] transition hover:bg-[#efe6d8] active:scale-95 lg:h-9 lg:px-3 lg:text-xs"
          >
            <LogIn className="h-3.5 w-3.5 text-[#9e3b24]" />
            <span>Sign in</span>
          </Link>
        )}
      </div>
    </header>
  );
}
