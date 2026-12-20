"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LeaderboardView } from "@/components/LeaderboardView";
import { LetterpressGame } from "@/components/LetterpressGame";
import { SettingsView } from "@/components/SettingsView";
import { StatsView, type CloudLedgerRun } from "@/components/StatsView";
import { ThemeInit } from "@/components/theme-init";
import { ProgressSync } from "@/components/ProgressSync";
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
  const embedded = useMemo(() => isEmbeddedInHub(), []);
  const [authResolved, setAuthResolved] = useState(!embedded);
  const [cloudLedger, setCloudLedger] = useState<{ userId: string; runs: CloudLedgerRun[] } | null>(null);
  const [dbConfigured, setDbConfigured] = useState(false);
  const bridgeRef = useRef<ReturnType<typeof createHubBridge> | null>(null);

  useEffect(() => {
    let active = true;
    let pushedAuth = false;
    const bridge = createHubBridge({
      onAuthChange(session) {
        if (!active) return;
        pushedAuth = true;
        setHubAuthToken(session?.accessToken ?? null);
        setHubSession(session);
        setAuthResolved(true);
      },
    });
    bridgeRef.current = bridge;

    void bridge
      .getAuthSession()
      .then((session) => {
        if (!active) return;
        if (!pushedAuth) {
          setHubAuthToken(session?.accessToken ?? null);
          setHubSession(session);
        }
      })
      .finally(() => {
        if (active) setAuthResolved(true);
      });

    return () => {
      active = false;
      bridge.destroy();
      bridgeRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (route.pathname !== "/stats" || !hubSession || !hasHubApiBackend()) {
      return;
    }
    let active = true;
    void fetch("/api/runs")
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as { runs?: CloudLedgerRun[]; dbConfigured?: boolean };
      })
      .then((data) => {
        if (!active || !data) return;
        setCloudLedger({ userId: hubSession.user.id, runs: Array.isArray(data.runs) ? data.runs : [] });
        setDbConfigured(Boolean(data.dbConfigured));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [route.pathname, hubSession]);

  const navigate = useCallback((href: string) => {
    setRoute(parseHref(href));
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0 });
    }
  }, []);

  const seedParam = useMemo(() => route.search.get("seed"), [route.search]);
  const archiveParam = useMemo(() => route.search.get("archive"), [route.search]);
  const variantParam = route.search.get("variant");
  const hubUser = hubSession
    ? { name: hubSession.user.name, email: hubSession.user.email }
    : null;

  if (!authResolved) {
    return null;
  }

  return (
    <HubNavigationProvider value={navigate}>
      <ProgressSync identity={hubSession ? `firebase:${hubSession.user.id}` : null} token={hubSession?.accessToken} hubUserId={hubSession?.user.id ?? null}>
      <ThemeInit />
      {route.pathname === "/stats" ? (
        <StatsView
          isSignedIn={Boolean(hubUser)}
          user={hubUser}
          cloudRuns={cloudLedger?.userId === hubSession?.user.id ? cloudLedger?.runs : []}
          dbConfigured={dbConfigured || hasHubApiBackend()}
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
          key={`${seedParam ?? ""}:${archiveParam ?? ""}:${variantParam ?? ""}`}
          initialSeed={seedParam}
          initialArchiveDate={archiveParam}
          initialArchiveVariant={variantParam}
          user={hubUser}
        />
      )}
      </ProgressSync>
    </HubNavigationProvider>
  );
}
