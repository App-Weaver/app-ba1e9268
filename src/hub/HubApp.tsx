"use client";

import { useCallback, useMemo, useState } from "react";
import { LeaderboardView } from "@/components/LeaderboardView";
import { LetterpressGame } from "@/components/LetterpressGame";
import { SettingsView } from "@/components/SettingsView";
import { StatsView } from "@/components/StatsView";
import { ThemeInit } from "@/components/theme-init";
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
        <LeaderboardView defaultPlayerName="" />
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
