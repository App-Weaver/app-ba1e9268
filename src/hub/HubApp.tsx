"use client";

import { useCallback, useMemo, useState } from "react";
import { LeaderboardView } from "@/components/LeaderboardView";
import { LetterpressGame } from "@/components/LetterpressGame";
import { SettingsView } from "@/components/SettingsView";
import { StatsView } from "@/components/StatsView";
import { ThemeInit } from "@/components/theme-init";
import { hasHubApiBackend } from "@/lib/hub-bridge";
import { HubNavigationProvider } from "./navigation";

interface ParsedRoute {
  pathname: string;
  search: URLSearchParams;
}

function parseHref(href: string): ParsedRoute {
  const [rawPath = "/", rawQuery = ""] = href.split("?");
  const normalized = rawPath === "/ledger" ? "/stats" : rawPath || "/";
  return {
    pathname: normalized,
    search: new URLSearchParams(rawQuery),
  };
}

function HubUnavailableNotice({
  title,
  message,
  onBack,
}: {
  title: string;
  message: string;
  onBack: () => void;
}) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
      <div className="w-full rounded-2xl border border-[#dfd3c2] bg-[#faf5ec] p-6 shadow-xs">
        <h1 className="font-serif text-lg font-bold text-[#231e1a]">{title}</h1>
        <p className="mt-2 text-sm text-[#5e5145]">{message}</p>
        <button
          type="button"
          onClick={onBack}
          className="mt-5 inline-flex items-center justify-center rounded-xl bg-[#9e3b24] px-4 py-2 text-sm font-semibold text-[#f4ede2] transition hover:opacity-90"
        >
          Back to Board
        </button>
      </div>
    </main>
  );
}

export function HubApp() {
  const [route, setRoute] = useState<ParsedRoute>(() => {
    const initialSearch =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search)
        : new URLSearchParams();
    return { pathname: "/", search: initialSearch };
  });

  const navigate = useCallback((href: string) => {
    setRoute(parseHref(href));
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0 });
    }
  }, []);

  const seedParam = useMemo(() => route.search.get("seed"), [route.search]);
  const archiveParam = useMemo(() => route.search.get("archive"), [route.search]);

  return (
    <HubNavigationProvider value={navigate}>
      <ThemeInit />
      {route.pathname === "/stats" ? (
        <StatsView isSignedIn={false} user={null} cloudRuns={[]} dbConfigured={false} />
      ) : route.pathname === "/settings" ? (
        <SettingsView user={null} />
      ) : route.pathname === "/leaderboard" ? (
        hasHubApiBackend() ? (
          <LeaderboardView defaultPlayerName="" />
        ) : (
          <HubUnavailableNotice
            title="Public Leaderboard Unavailable Offline"
            message="Public daily leaderboards require the web backend. Your local scores, medals, and streaks remain saved in Stats on this device."
            onBack={() => navigate("/")}
          />
        )
      ) : route.pathname === "/auth" ? (
        <HubUnavailableNotice
          title="Local Play Mode"
          message="Cloud account sign-in is only available on the web version. Your progress and stats are saved locally on this device."
          onBack={() => navigate("/")}
        />
      ) : (
        <LetterpressGame
          key={`${seedParam ?? ""}:${archiveParam ?? ""}`}
          initialSeed={seedParam}
          initialArchiveDate={archiveParam}
          user={null}
        />
      )}
    </HubNavigationProvider>
  );
}
