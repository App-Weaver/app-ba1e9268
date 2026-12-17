"use client";

import Link from "next/link";
import { BarChart3, HelpCircle, Settings, Trophy, Volume2, VolumeX } from "lucide-react";

interface HeaderProps {
  muted: boolean;
  onToggleMute: () => void;
  onOpenTutorial: () => void;
}

export function Header({ muted, onToggleMute, onOpenTutorial }: HeaderProps) {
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
        <Link
          href="/stats"
          data-testid="stats-link"
          aria-label="Stats and Press Ledger"
          title="Stats & Ledger"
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

        <Link
          href="/settings"
          data-testid="settings-link"
          aria-label="Settings"
          title="Settings"
          className="flex h-8 w-8 items-center justify-center gap-1.5 rounded-lg border border-[#d6c9b8] bg-[#faf5ec] text-[#3d352e] transition hover:bg-[#efe6d8] active:scale-95 lg:h-9 lg:w-auto lg:px-3 lg:text-xs lg:font-semibold"
        >
          <Settings className="h-3.5 w-3.5 text-[#5e5145]" />
          <span className="hidden lg:inline">Settings</span>
        </Link>
      </div>
    </header>
  );
}
