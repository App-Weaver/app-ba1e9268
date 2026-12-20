"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BarChart3,
  Check,
  Download,
  HelpCircle,
  LogIn,
  Palette,
  Settings,
  Smartphone,
  Trophy,
  User,
  Volume2,
  VolumeX,
} from "lucide-react";
import { SignOutButton } from "@/components/sign-out-button";
import { loadSavedPlayerName, savePlayerName } from "@/hooks/usePersistence";
import { usePwaInstall } from "@/hooks/usePwaInstall";
import { applyTheme, loadSavedTheme, THEME_OPTIONS, type ThemeId } from "@/lib/theme";

const MUTE_STORAGE_KEY = "letterpress_lock_muted_v1";
const TUTORIAL_SEEN_KEY = "letterpress_lock_tutorial_seen_v1";

interface SettingsViewProps {
  user: { name: string; email: string } | null;
}

export function SettingsView({ user }: SettingsViewProps) {
  const { canInstall, isStandalone, promptInstall } = usePwaInstall();
  const [theme, setTheme] = useState<ThemeId>("parchment");
  const [muted, setMuted] = useState(false);
  const [playerName, setPlayerName] = useState("");
  const [nameSaved, setNameSaved] = useState(false);
  const [tutorialReset, setTutorialReset] = useState(false);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setTheme(loadSavedTheme());
      setPlayerName(loadSavedPlayerName() || user?.name || "");
      try {
        setMuted(window.localStorage.getItem(MUTE_STORAGE_KEY) === "1");
      } catch {
        // Ignore storage errors
      }
    });
    return () => {
      active = false;
    };
  }, [user?.name]);

  function handleSelectTheme(next: ThemeId) {
    setTheme(next);
    applyTheme(next);
  }

  function handleToggleMute() {
    setMuted((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(MUTE_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }

  function handleSaveName(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = playerName.trim().slice(0, 24);
    savePlayerName(trimmed);
    setPlayerName(trimmed);
    setNameSaved(true);
    window.setTimeout(() => setNameSaved(false), 2000);
  }

  function handleResetTutorial() {
    try {
      window.localStorage.removeItem(TUTORIAL_SEEN_KEY);
    } catch {
      // Ignore storage errors
    }
    setTutorialReset(true);
    window.setTimeout(() => setTutorialReset(false), 2500);
  }

  return (
    <main className="mx-auto min-h-dvh w-full max-w-md px-4 py-5 text-[#231e1a] lg:max-w-2xl lg:px-8 lg:py-8 2xl:max-w-4xl 2xl:py-12">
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
            href="/stats"
            className="inline-flex h-9 items-center gap-1 rounded-xl border border-[#d6c9b8] bg-[#faf5ec] px-3 text-xs font-semibold text-[#231e1a] transition hover:bg-[#efe6d8] active:scale-95"
          >
            <BarChart3 className="h-3.5 w-3.5 text-[#9e3b24]" />
            <span>Stats</span>
          </Link>
          <Link
            href="/leaderboard"
            className="inline-flex h-9 items-center gap-1 rounded-xl border border-[#d6c9b8] bg-[#faf5ec] px-3 text-xs font-semibold text-[#231e1a] transition hover:bg-[#efe6d8] active:scale-95"
          >
            <Trophy className="h-3.5 w-3.5 text-[#b87b22]" />
            <span>Leaderboard</span>
          </Link>
        </div>
      </div>

      <header className="mt-4">
        <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-[0.16em] text-[#9e3b24] uppercase">
          <Settings className="h-3.5 w-3.5" />
          <span>Settings</span>
        </div>
        <h1 className="mt-0.5 font-serif text-2xl font-bold tracking-tight">
          Press Preferences
        </h1>
      </header>

      <div className="mt-4 flex flex-col gap-3.5">
        {/* Account Section */}
        <section className="rounded-2xl border border-[#dfd3c2] bg-[#faf5ec] p-4 shadow-2xs">
          <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-[#5e5145] uppercase">
            <User className="h-3.5 w-3.5 text-[#9e3b24]" />
            <span>Account & Cloud Sync</span>
          </div>

          {user ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-[#231e1a]">
                  {user.name || "Signed-in Pressman"}
                </p>
                <p className="truncate text-xs text-[#6d5f52]">{user.email}</p>
              </div>
              <SignOutButton className="inline-flex min-h-[40px] items-center rounded-xl border border-[#d6c9b8] bg-white px-3.5 text-xs font-bold text-[#231e1a] transition hover:bg-[#efe6d8] active:scale-95" />
            </div>
          ) : (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="max-w-xs text-xs text-[#5e5145]">
                Sign in with email or Google to sync your Press Ledger across devices and unlock AI
                compositor tips.
              </p>
              <Link
                href="/auth?redirect=/settings"
                data-testid="settings-signin-link"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#9e3b24] px-4 text-xs font-bold text-white shadow-xs transition hover:bg-[#87311d] active:scale-95"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Sign in</span>
              </Link>
            </div>
          )}
        </section>

        {/* Color Themes Section */}
        <section className="rounded-2xl border border-[#dfd3c2] bg-[#faf5ec] p-4 shadow-2xs">
          <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-[#5e5145] uppercase">
            <Palette className="h-3.5 w-3.5 text-[#9e3b24]" />
            <span>Color Theme</span>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {THEME_OPTIONS.map((opt) => {
              const selected = theme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`theme-option-${opt.id}`}
                  aria-pressed={selected}
                  onClick={() => handleSelectTheme(opt.id)}
                  className={`flex items-start justify-between gap-2 rounded-xl border p-3 text-left transition active:scale-[0.98] ${
                    selected
                      ? "border-[#9e3b24] bg-white ring-2 ring-[#9e3b24]/25"
                      : "border-[#dfd3c2] bg-white/70 hover:bg-white"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-[#231e1a]">{opt.name}</span>
                      {selected && <Check className="h-3.5 w-3.5 text-[#9e3b24]" />}
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug text-[#6d5f52]">
                      {opt.description}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1 pt-0.5">
                    {opt.swatches.map((hex) => (
                      <span
                        key={hex}
                        aria-hidden="true"
                        className="h-4 w-4 rounded-full border border-black/15"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Install App (PWA) Section */}
        <section className="rounded-2xl border border-[#dfd3c2] bg-[#faf5ec] p-4 shadow-2xs">
          <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-[#5e5145] uppercase">
            <Smartphone className="h-3.5 w-3.5 text-[#9e3b24]" />
            <span>Install App</span>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              {isStandalone ? (
                <p className="text-xs font-semibold text-[#245943]">
                  Letterpress Lock is installed and running in standalone app mode.
                </p>
              ) : canInstall ? (
                <p className="text-xs text-[#5e5145]">
                  Install Letterpress Lock on your device for full-screen play and offline support.
                </p>
              ) : (
                <p className="text-xs text-[#5e5145]">
                  Install as an app for offline play: on iOS tap <strong>Share → Add to Home Screen</strong>,
                  or use your browser&apos;s <strong>Install App</strong> option in the address bar.
                </p>
              )}
            </div>

            {!isStandalone && (
              <button
                type="button"
                data-testid="settings-install-button"
                onClick={() => void promptInstall()}
                disabled={!canInstall}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-[#231e1a] px-4 text-xs font-bold text-[#f4ede2] shadow-xs transition hover:bg-[#352e28] active:scale-95 disabled:opacity-45"
              >
                <Download className="h-3.5 w-3.5 text-[#d49a3a]" />
                <span>{canInstall ? "Install App" : "Use Browser Menu"}</span>
              </button>
            )}
          </div>
        </section>

        {/* Leaderboard Display Name & Audio / Tutorial */}
        <section className="rounded-2xl border border-[#dfd3c2] bg-[#faf5ec] p-4 shadow-2xs">
          <div className="text-xs font-bold tracking-wider text-[#5e5145] uppercase">
            Gameplay & Profile
          </div>

          <form onSubmit={handleSaveName} className="mt-3 flex flex-col gap-1.5">
            <label htmlFor="settings-player-name" className="text-xs font-semibold text-[#231e1a]">
              Leaderboard Display Name (auto-posts Daily runs)
            </label>
            <div className="flex gap-2">
              <input
                id="settings-player-name"
                type="text"
                maxLength={24}
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder="Enter your name"
                className="min-h-[40px] flex-1 rounded-xl border border-[#d6c9b8] bg-white px-3 text-xs text-[#231e1a] placeholder:text-[#8a7a6b] focus:border-[#9e3b24] focus:outline-none"
              />
              <button
                type="submit"
                className="min-h-[40px] rounded-xl bg-[#231e1a] px-4 text-xs font-bold text-[#f4ede2] transition hover:bg-[#352e28] active:scale-95"
              >
                {nameSaved ? "Saved!" : "Save"}
              </button>
            </div>
          </form>

          <div className="mt-3.5 flex flex-col gap-2 border-t border-[#e8dece] pt-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-[#231e1a]">Sound Effects & Haptics</p>
                <p className="text-[11px] text-[#6d5f52]">
                  Tactile detent clicks, stamp thuds, and brass chimes.
                </p>
              </div>
              <button
                type="button"
                data-testid="settings-sound-toggle"
                onClick={handleToggleMute}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#d6c9b8] bg-white px-3 text-xs font-bold text-[#231e1a] transition hover:bg-[#efe6d8] active:scale-95"
              >
                {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5 text-[#9e3b24]" />}
                <span>{muted ? "Muted" : "On"}</span>
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <div>
                <p className="text-xs font-semibold text-[#231e1a]">Interactive Tutorial</p>
                <p className="text-[11px] text-[#6d5f52]">
                  Replay the guided intro next time you open the board.
                </p>
              </div>
              <button
                type="button"
                onClick={handleResetTutorial}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#d6c9b8] bg-white px-3 text-xs font-bold text-[#231e1a] transition hover:bg-[#efe6d8] active:scale-95"
              >
                <HelpCircle className="h-3.5 w-3.5 text-[#9e3b24]" />
                <span>{tutorialReset ? "Reset!" : "Show Again"}</span>
              </button>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
