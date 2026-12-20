import { createProgressStore, guestScope } from "@/lib/client-progress";
import { collectLegacyProgress } from "@/lib/progress-migration";
import type { ProgressField } from "@/lib/progress";

let store: ReturnType<typeof createProgressStore> | undefined;
let scope = guestScope;
let version = 0;
const listeners = new Set<() => void>();

export const progressVersion = () => version;
export function subscribeProgress(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function notifyProgress() {
  version++;
  listeners.forEach((listener) => listener());
}

export function browserProgress() {
  if (typeof window === "undefined") return undefined;
  try {
    return store ??= createProgressStore(window.localStorage, notifyProgress);
  } catch {
    return undefined;
  }
}

export function activateProgress(scopeId: string) {
  scope = scopeId;
  const store = browserProgress();
  if (store && !store.read(guestScope).claim) {
    try {
      const key = "letterpress_legacy_source_v1";
      let sourceId = window.localStorage.getItem(key);
      if (!sourceId) {
        sourceId = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        window.localStorage.setItem(key, sourceId);
      }
      const { source, mutations } = collectLegacyProgress(window.localStorage, sourceId, store.read(guestScope).legacy);
      store.importLegacy(source, mutations);
    } catch {
      // Storage can be disabled or full.
    }
  }
  notifyProgress();
}

export const activeProgressScope = () => scope;
export const progressValues = () => browserProgress()?.values(scope) ?? [];

type Preferences = {
  muted: boolean;
  tutorialSeen: boolean;
  theme: Extract<ProgressField, { scope: "preference"; key: "theme" }>["value"];
  playerName: string;
};

export function readProgressField<K extends keyof Preferences>(fieldScope: "preference", key: K): Preferences[K] | undefined;
export function readProgressField(fieldScope: "practice", key: "standard" | "impossible"): string | null | undefined;
export function readProgressField(fieldScope: "preference" | "practice", key: string) {
  const stored = browserProgress()?.get(activeProgressScope(), JSON.stringify(["field", fieldScope, key]));
  return stored?.type === "field" ? stored.field.value : undefined;
}

export function saveProgressField(field: ProgressField, scopeId = scope) {
  browserProgress()?.enqueue(scopeId, { type: "field", baseRevision: 0, field });
}
