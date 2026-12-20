"use client";

import { Fragment, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { activateProgress, activeProgressScope, browserProgress, notifyProgress, progressVersion, subscribeProgress } from "@/lib/browser-progress";
import { guestScope, progressPrefix } from "@/lib/client-progress";
import { createHubBridge, hasHubApiBackend } from "@/lib/hub-bridge";
import { collectHubDailyProgress } from "@/lib/hub-progress";

export function useProgressVersion() {
  return useSyncExternalStore(subscribeProgress, progressVersion, () => 0);
}

export function ProgressSync({ identity, token, hubUserId, children }: {
  identity: string | null;
  token?: string;
  hubUserId?: string | null;
  children: ReactNode;
}) {
  const scope = identity ?? guestScope;
  const [activeScope, setActiveScope] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  useProgressVersion();
  const store = browserProgress();
  const owner = activeScope === scope ? store?.read(scope).owner : undefined;
  const offerClaim = Boolean(identity && owner && (store?.canClaim() || store?.isClaimPending(scope)) && dismissed !== scope);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      activateProgress(scope);
      setActiveScope(scope);
    });
    return () => { active = false; };
  }, [scope]);

  useEffect(() => {
    if (activeScope !== scope) return;
    const controller = new AbortController();
    const { signal } = controller;
    let running = false;
    let pull = false;
    let readingHub = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let flushed = "";
    const pending = () => JSON.stringify(store?.read(scope).pending ?? {});
    const request: typeof fetch = (input, init) => {
      const headers = new Headers(init?.headers);
      if (token) headers.set("Authorization", `Bearer ${token}`);
      return fetch(input, { ...init, headers, credentials: token ? "omit" : "same-origin" });
    };
    async function run() {
      if (!identity || !store || running || signal.aborted || !hasHubApiBackend() || navigator.onLine === false) return;
      const batch = pending();
      if (!pull && (batch === "{}" || batch === flushed)) return;
      const full = pull;
      pull = false;
      running = true;
      try {
        await store.sync(scope, request, signal, full);
      } catch {
        // Offline, authentication and service failures leave the queue intact.
      } finally {
        running = false;
        flushed = batch;
        if (!signal.aborted && (pull || pending() !== batch)) schedule();
      }
    }
    function schedule(forcePull = false) {
      pull ||= forcePull;
      if (running || signal.aborted) return;
      clearTimeout(timer);
      timer = setTimeout(() => void run(), forcePull ? 0 : 300);
    }
    const resume = () => {
      schedule(true);
      if (!store || !bridge.isEmbedded || hubUserId === undefined || readingHub) return;
      readingHub = true;
      void bridge.getProgress(hubUserId).then((reports) => {
        if (signal.aborted || activeProgressScope() !== scope) return;
        for (const mutation of collectHubDailyProgress(reports)) store.enqueue(scope, mutation);
      }).finally(() => { readingHub = false; });
    };
    const visible = () => { if (document.visibilityState === "visible") resume(); };
    const off = subscribeProgress(() => { if (pending() !== flushed) schedule(); });
    const storageChanged = (event: StorageEvent) => {
      if (event.key === progressPrefix + scope || event.key === progressPrefix + guestScope) notifyProgress();
    };
    const bridge = createHubBridge({ onLifecycle: (event) => { if (event === "resume") resume(); } });
    window.addEventListener("storage", storageChanged);
    window.addEventListener("online", resume);
    window.addEventListener("pageshow", resume);
    document.addEventListener("visibilitychange", visible);
    resume();
    return () => {
      controller.abort();
      clearTimeout(timer);
      off();
      bridge.destroy();
      window.removeEventListener("storage", storageChanged);
      window.removeEventListener("online", resume);
      window.removeEventListener("pageshow", resume);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [activeScope, hubUserId, identity, scope, store, token]);

  if (scope !== activeScope) return null;
  return (
    <Fragment key={JSON.stringify([scope, owner ?? scope])}>
      {offerClaim && owner && (
        <aside aria-label="Import guest progress" className="fixed inset-x-3 bottom-3 z-[80] mx-auto flex max-w-lg flex-wrap items-center justify-center gap-3 rounded-xl border border-accent/30 bg-background p-4 text-sm shadow-lg">
          <span>Import this device’s guest progress into your signed-in account?</span>
          <button type="button" className="font-semibold underline" onClick={() => {
            const claim = () => activeProgressScope() === scope && store?.claim(scope, owner);
            if (navigator.locks) void navigator.locks.request("letterpress-guest-claim", claim);
            else claim();
          }}>Import guest progress</button>
          <button type="button" className="underline" onClick={() => setDismissed(scope)}>Not now</button>
        </aside>
      )}
      {children}
    </Fragment>
  );
}
