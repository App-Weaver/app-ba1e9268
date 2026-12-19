"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LeaderboardView } from "@/components/LeaderboardView";
import { LetterpressGame } from "@/components/LetterpressGame";
import { SettingsView } from "@/components/SettingsView";
import { StatsView } from "@/components/StatsView";
import { ThemeInit } from "@/components/theme-init";
import {
  createHubBridge,
  hasHubApiBackend,
  isEmbeddedInHub,
  setHubAuthToken,
  type HubAuthSession,
} from "@/lib/hub-bridge";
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
  secondaryAction,
}: {
  title: string;
  message: string;
  onBack: () => void;
  secondaryAction?: { label: string; onClick: () => void };
}) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
      <div className="w-full rounded-2xl border border-[#dfd3c2] bg-[#faf5ec] p-6 shadow-xs">
        <h1 className="font-serif text-lg font-bold text-[#231e1a]">{title}</h1>
        <p className="mt-2 text-sm text-[#5e5145]">{message}</p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          {secondaryAction && (
            <button
              type="button"
              onClick={secondaryAction.onClick}
              className="inline-flex items-center justify-center rounded-xl border border-[#dfd3c2] px-4 py-2 text-sm font-semibold text-[#231e1a] transition hover:opacity-90"
            >
              {secondaryAction.label}
            </button>
          )}
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center justify-center rounded-xl bg-[#9e3b24] px-4 py-2 text-sm font-semibold text-[#f4ede2] transition hover:opacity-90"
          >
            Back to Board
          </button>
        </div>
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
  const [hubSession, setHubSession] = useState<HubAuthSession | null>(null);
  const bridgeRef = useRef<ReturnType<typeof createHubBridge> | null>(null);

  useEffect(() => {
    let active = true;
    const bridge = createHubBridge({
      onAuthChange(session) {
        if (!active) return;
        setHubAuthToken(session?.accessToken ?? null);
        setHubSession(session);
      },
    });
    bridgeRef.current = bridge;

    void bridge.getAuthSession().then((session) => {
      if (!active) return;
      setHubAuthToken(session?.accessToken ?? null);
      setHubSession(session);
    });

    return () => {
      active = false;
      bridge.destroy();
      bridgeRef.current = null;
    };
  }, []);

  const navigate = useCallback((href: string) => {
    setRoute(parseHref(href));
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0 });
    }
  }, []);

  const seedParam = useMemo(() => route.search.get("seed"), [route.search]);
  const archiveParam = useMemo(() => route.search.get("archive"), [route.search]);
  const embedded = useMemo(() => isEmbeddedInHub(), []);
  const hubUser = hubSession
    ? { name: hubSession.user.name, email: hubSession.user.email }
    : null;

  return (
    <HubNavigationProvider value={navigate}>
      <ThemeInit />
      {route.pathname === "/stats" ? (
        <StatsView
          isSignedIn={Boolean(hubUser)}
          user={hubUser}
          cloudRuns={[]}
          dbConfigured={hasHubApiBackend()}
        />
      ) : route.pathname === "/settings" ? (
        <SettingsView user={hubUser} />
      ) : route.pathname === "/leaderboard" ? (
        hasHubApiBackend() ? (
          <LeaderboardView defaultPlayerName={hubUser?.name || hubUser?.email || ""} />
        ) : (
          <HubUnavailableNotice
            title="Public Leaderboard Unavailable Offline"
            message="Public daily leaderboards require the web backend. Your local scores, medals, and streaks remain saved in Stats on this device."
            onBack={() => navigate("/")}
          />
        )
      ) : route.pathname === "/auth" ? (
        <HubUnavailableNotice
          title={hubUser ? `Signed in as ${hubUser.name || hubUser.email}` : "Game Hub Account"}
          message={
            hubUser
              ? "Your Game Hub account is automatically syncing your Letterpress runs. Manage your account from the Game Hub lobby."
              : "Sign in from the Game Hub lobby to sync your Letterpress runs and leaderboard identity across devices."
          }
          onBack={() => navigate("/")}
          secondaryAction={
            embedded
              ? {
                  label: "Open Game Hub Lobby",
                  onClick: () => bridgeRef.current?.exitToHub(),
                }
              : undefined
          }
        />
      ) : (
        <LetterpressGame
          key={`${seedParam ?? ""}:${archiveParam ?? ""}`}
          initialSeed={seedParam}
          initialArchiveDate={archiveParam}
          user={hubUser}
        />
      )}
    </HubNavigationProvider>
  );
}
