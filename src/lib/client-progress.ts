import type { GameState, GameVariant } from "@/engine/types";
import { parseProgressMutation, type ProgressCollection, type ProgressMutation } from "@/lib/progress";
import { legacyPracticeKey, readLegacyCheckpoint } from "@/lib/progress-migration";

export const guestScope = "guest";
export const progressPrefix = "letterpress_progress_v1:";
const unlinkedPrefix = "letterpress_progress_unlinked_v1:";

type Item = { revision: number; mutation: ProgressMutation };
type Pending = { mutation: ProgressMutation; imported?: true };
type Profile = {
  owner?: string;
  items: Record<string, Item>;
  pending: Record<string, Pending>;
  recoveries: Record<string, ProgressMutation>;
  claim?: string;
  claimScope?: string;
  legacy?: Record<string, string>;
  claimSource?: true;
  legacyConfirmed?: true;
};

const collections: ProgressCollection[] = ["checkpoints", "completions", "fields", "recoveries"];
const empty = (): Profile => ({ items: {}, pending: {}, recoveries: {} });
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object";
const serialize = (value: unknown): string => JSON.stringify(value, (_, item: unknown) =>
  isObject(item) && !Array.isArray(item)
    ? Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]]))
    : item);

export function mutationKey(mutation: ProgressMutation): string {
  return JSON.stringify(mutation.type === "field"
    ? [mutation.type, mutation.field.scope, mutation.field.key]
    : [mutation.type, ...mutation.key]);
}

function mutationFromItem(collection: ProgressCollection, value: unknown): ProgressMutation | null {
  switch (collection) {
    case "fields": return parseProgressMutation({ type: "field", baseRevision: 0, field: value });
    case "completions": return parseProgressMutation({ type: "completion", summary: value });
    default: return parseProgressMutation({ type: "checkpoint", baseRevision: 0, snapshot: value });
  }
}

function atRevision(mutation: ProgressMutation, baseRevision: number): ProgressMutation {
  return mutation.type === "completion" ? mutation : { ...mutation, baseRevision };
}

function practiceCheckpointKey(mutation: ProgressMutation) {
  if (mutation.type !== "field" || mutation.field.scope !== "practice" || mutation.field.value === null) return null;
  return JSON.stringify(["checkpoint", "practice", mutation.field.key, mutation.field.value]);
}

export function createProgressStore(storage: Storage, notify = () => {}) {
  let legacyHistory: ProgressMutation[] = [];

  function read(scope: string): Profile {
    try {
      const raw = storage.getItem(progressPrefix + scope);
      return raw ? JSON.parse(raw) as Profile : empty();
    } catch {
      return empty();
    }
  }
  function write(scope: string, profile: Profile) {
    try {
      storage.setItem(progressPrefix + scope, JSON.stringify(profile));
    } catch {
      return false;
    }
    notify();
    return true;
  }
  function values(scope: string): ProgressMutation[] {
    const { pending, items } = read(scope);
    return Object.values({ ...items, ...pending }).map(({ mutation }) => mutation);
  }
  function history(scope: string): ProgressMutation[] {
    const saved = values(scope);
    if (scope !== guestScope || !legacyHistory.length || read(guestScope).claim) return saved;
    const merged = new Map(legacyHistory.map((mutation) => [mutationKey(mutation), mutation]));
    for (const mutation of saved) merged.set(mutationKey(mutation), mutation);
    return [...merged.values()];
  }
  function get(scope: string, key: string): ProgressMutation | undefined {
    const { pending, items } = read(scope);
    return (pending[key] ?? items[key])?.mutation;
  }
  function getCheckpoint(scope: string, seed: string, mode: GameState["mode"], variant: GameVariant) {
    const mutation = get(scope, JSON.stringify(["checkpoint", mode, variant, seed]));
    if (mutation?.type === "checkpoint") return mutation;
    if (scope === guestScope && !read(scope).claim) return readLegacyCheckpoint(storage, seed, mode, variant);
  }
  function getPracticeSeed(scope: string, variant: GameVariant) {
    const mutation = get(scope, JSON.stringify(["field", "practice", variant]));
    if (mutation?.type === "field" && mutation.field.scope === "practice") return mutation.field.value;
    if (scope !== guestScope || read(scope).claim) return null;
    try {
      const seed = storage.getItem(legacyPracticeKey(variant));
      return seed && getCheckpoint(scope, seed, "practice", variant) ? seed : null;
    } catch {
      return null;
    }
  }
  function enqueue(scope: string, input: unknown, fromRecovery = false) {
    const mutation = parseProgressMutation(input);
    if (!mutation) return false;
    const profile = read(scope);
    const key = mutationKey(mutation);
    const existing = profile.pending[key]?.mutation ?? profile.items[key]?.mutation;
    if (mutation.type === "field" && mutation.field.scope === "hubDaily" &&
        existing?.type === "field" && existing.field.scope === "hubDaily" &&
        existing.field.value.updatedAt >= mutation.field.value.updatedAt) return false;
    const next = atRevision(mutation, mutation.type === "checkpoint" && fromRecovery ? 0
      : existing && "baseRevision" in existing && profile.pending[key]
      ? existing.baseRevision : profile.items[key]?.revision ?? 0);
    if (existing && (existing.type === "completion" || serialize(atRevision(existing, 0)) === serialize(atRevision(next, 0)))) return false;
    profile.pending[key] = { mutation: next };
    return write(scope, profile);
  }
  function importLegacy(source: Record<string, string>, mutations: ProgressMutation[], persist = true) {
    const guest = read(guestScope);
    if (!Object.keys(source).length) return;
    guest.legacy = { ...guest.legacy, ...source };
    for (const mutation of mutations) {
      const key = mutationKey(mutation);
      guest.pending[key] ??= { mutation, imported: true };
    }
    legacyHistory = [];
    if (guest.claim || !persist || !write(guestScope, guest)) {
      legacyHistory = mutations.filter((mutation) => mutation.type === "completion" ||
        (mutation.type === "field" && mutation.field.scope === "legacyBaseline"));
    }
  }
  function canClaim() {
    const guest = read(guestScope);
    return !guest.claim && (legacyHistory.length > 0 || values(guestScope).some((mutation) =>
      mutation.type === "field" || !mutation.key[2].startsWith("test-")));
  }
  function isClaimPending(scope: string) {
    const guest = read(guestScope);
    const account = read(scope);
    return guest.claimScope === scope && account.owner === guest.claim && !account.claimSource;
  }
  function claim(scope: string, owner: string) {
    const guest = read(guestScope);
    const account = read(scope);
    if (scope === guestScope || account.owner !== owner ||
        (guest.claim && (guest.claim !== owner || guest.claimScope !== scope))) return false;
    if (account.claimSource) return true;
    if (!guest.claim) {
      if (!canClaim()) return false;
      guest.claim = owner;
      guest.claimScope = scope;
      if (!write(guestScope, guest)) return false;
    }
    const pending: Record<string, Pending> = Object.fromEntries(legacyHistory.map((mutation) =>
      [mutationKey(mutation), { mutation, imported: true }]));
    for (const [key, entry] of Object.entries({ ...pending, ...guest.pending })) {
      if (entry.mutation.type !== "field" && entry.mutation.key[2].startsWith("test-")) continue;
      const existing = account.pending[key];
      if (existing && entry.mutation.type === "checkpoint" && existing.mutation.type === "checkpoint" &&
          serialize(entry.mutation.snapshot) !== serialize(existing.mutation.snapshot)) {
        account.pending[key + ":claim"] = { mutation: atRevision(entry.mutation, 0), imported: true };
      } else if (!existing) {
        account.pending[key] = { mutation: atRevision(entry.mutation, 0), imported: true };
      } else {
        account.pending[key] = { ...existing, imported: true };
      }
    }
    account.claimSource = true;
    if (!write(scope, account)) return false;
    guest.items = {};
    guest.pending = {};
    write(guestScope, guest);
    return true;
  }
  function accept(scope: string, owner: string, collection: ProgressCollection, rows: unknown[], linkedFrom?: string) {
    const previous = read(scope);
    const switching = linkedFrom !== undefined && previous.owner === linkedFrom;
    if (previous.owner && previous.owner !== owner && !switching) return false;
    const profile = switching ? empty() : previous;
    let changed = profile.owner !== owner;
    profile.owner = owner;
    for (const row of rows) {
      if (!isObject(row) || typeof row.revision !== "number") return false;
      const mutation = mutationFromItem(collection, row.value);
      if (!mutation) return false;
      const key = mutationKey(mutation);
      if (collection === "recoveries") {
        const snapshotKey = serialize(row.value);
        if (!profile.recoveries[snapshotKey]) {
          profile.recoveries[snapshotKey] = mutation;
          changed = true;
        }
      } else if ((profile.items[key]?.revision ?? 0) < row.revision) {
        profile.items[key] = { revision: row.revision, mutation };
        changed = true;
      }
    }
    if (switching) {
      try {
        storage.setItem(unlinkedPrefix + scope, JSON.stringify(previous));
      } catch {
        return false;
      }
    }
    return !changed || write(scope, profile);
  }
  function confirmLegacy(scope: string) {
    const guest = read(guestScope);
    const account = read(scope);
    if (!guest.legacy || guest.legacyConfirmed || !account.claimSource || guest.claimScope !== scope || guest.claim !== account.owner ||
        Object.values(account.pending).some((entry) => entry.imported)) return;
    try {
      for (const [key, raw] of Object.entries(guest.legacy)) {
        if (storage.getItem(key) === raw) storage.removeItem(key);
      }
      delete guest.legacy;
      guest.legacyConfirmed = true;
      write(guestScope, guest);
    } catch {
      // Keep the import manifest so old keys cannot be copied again.
    }
  }
  async function sync(scope: string, request: typeof fetch, signal?: AbortSignal, pull = true) {
    if (scope === guestScope) return;
    let owner = read(scope).owner ?? (scope.startsWith("neon:") ? scope : undefined);
    const fetchPage = async (collection: ProgressCollection) => {
      let cursor: string | null = "0";
      while (cursor !== null) {
        const includeHubDaily = collection === "fields" ? "&includeHubDaily=1" : "";
        const response = await request(`/api/progress?collection=${collection}&cursor=${cursor}${includeHubDaily}`, { signal, cache: "no-store" });
        if (signal?.aborted || !response.ok) return false;
        const page: unknown = await response.json();
        if (signal?.aborted || !isObject(page) || typeof page.owner !== "string" || !Array.isArray(page.items) ||
            (page.nextCursor !== null && (typeof page.nextCursor !== "string" || page.nextCursor === cursor))) return false;
        const linkedFrom = owner && owner === scope && scope.startsWith("firebase:") &&
          page.owner.startsWith("neon:") && page.linkedFrom === scope &&
          collection === "checkpoints" && cursor === "0" ? scope : undefined;
        if (owner && page.owner !== owner && !linkedFrom) return false;
        owner = page.owner;
        if (!accept(scope, owner, collection, page.items, linkedFrom)) return false;
        cursor = page.nextCursor;
      }
      return true;
    };
    if (pull || !owner) {
      for (const collection of collections) {
        if (!await fetchPage(collection)) return;
      }
    }
    if (!owner) return;
    let conflicts = false;
    const batch = Object.entries(read(scope).pending).sort(([, a], [, b]) =>
      Number(practiceCheckpointKey(a.mutation) !== null) - Number(practiceCheckpointKey(b.mutation) !== null));
    for (const [slot, entry] of batch) {
      const before = read(scope);
      if (signal?.aborted || before.owner !== owner) return;
      const mutation = entry.mutation;
      const dependency = practiceCheckpointKey(mutation);
      if (dependency && Object.values(before.pending).some(({ mutation: pending }) => mutationKey(pending) === dependency)) continue;
      const key = mutationKey(mutation);
      const canonical = before.items[key];
      const response = await request("/api/progress", {
        method: "POST", signal, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...mutation, expectedOwner: owner }),
      });
      if (signal?.aborted) return;
      if (response.status === 413) continue;
      if (!response.ok && response.status !== 409) return;
      const result: unknown = await response.json();
      if (signal?.aborted || !isObject(result)) return;
      if (result.outcome === "owner_mismatch") {
        if (!pull && owner === scope && scope.startsWith("firebase:")) await sync(scope, request, signal);
        return;
      }
      const profile = read(scope);
      if (profile.owner !== owner) return;
      const item = isObject(result.item) ? result.item : undefined;
      const collection = mutation.type === "checkpoint" ? "checkpoints" : "fields";
      const current = item ? mutationFromItem(collection, item.value) : null;
      if (mutation.type === "completion" && result.outcome === "saved") {
        profile.items[key] ??= { revision: 1, mutation };
      } else if (current && mutationKey(current) === key && typeof item?.revision === "number" &&
          ["saved", "conflict", "recovered", "superseded"].includes(String(result.outcome))) {
        if ((profile.items[key]?.revision ?? 0) <= item.revision) {
          profile.items[key] = { revision: item.revision, mutation: current };
        }
      } else {
        return;
      }
      if (result.outcome === "recovered") {
        profile.recoveries[serialize(mutation.type === "checkpoint" ? mutation.snapshot : mutation)] = mutation;
      }
      if (mutation.type === "checkpoint") conflicts = true;
      const latest = profile.pending[slot];
      if (latest && JSON.stringify(latest) === JSON.stringify(entry)) {
        const olderHubSummary = mutation.type === "field" && mutation.field.scope === "hubDaily" &&
          current?.type === "field" && current.field.scope === "hubDaily" &&
          current.field.value.updatedAt >= mutation.field.value.updatedAt;
        if (result.outcome === "conflict" && (!entry.imported ||
            (mutation.type === "field" && mutation.field.scope === "legacyBaseline")) &&
            item && typeof item.revision === "number" &&
            mutation.type === "field" && !olderHubSummary) {
          profile.pending[slot] = { ...entry, mutation: atRevision(mutation, item.revision) };
        } else {
          delete profile.pending[slot];
        }
      } else if (latest && result.outcome === "saved" && item && typeof item.revision === "number" &&
          "baseRevision" in mutation && "baseRevision" in latest.mutation && latest.mutation.baseRevision === mutation.baseRevision &&
          (!canonical || canonical.revision <= item.revision)) {
        profile.pending[slot] = { ...latest, mutation: atRevision(latest.mutation, item.revision) };
      }
      if (!write(scope, profile)) return;
    }
    if (conflicts) await fetchPage("recoveries");
    confirmLegacy(scope);
  }
  return { read, get, getCheckpoint, getPracticeSeed, values, history, enqueue, importLegacy, canClaim, isClaimPending, claim, sync };
}
