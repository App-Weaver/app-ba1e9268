import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, it, vi } from "vitest";

it("purges old navigations and falls back only to credential-free HTML", async () => {
  const origin = "https://letterpress.example";
  const pages = new Map<string, Response>();
  const cache = {
    addAll: vi.fn(async () => {}),
    add: vi.fn(async (request: Request) => {
      expect(request.credentials).toBe("omit");
      pages.set(request.url, new Response("guest"));
    }),
    match: async (input: Request | string) =>
      pages.get(typeof input === "string" ? new URL(input, origin).href : input.url),
    put: vi.fn(),
  };
  const caches = {
    open: vi.fn(async () => cache),
    keys: async () => ["letterpress-lock-pwa-v1", "letterpress-lock-pwa-v2", "unrelated"],
    delete: vi.fn(async () => true),
  };
  const listeners: Record<string, (event: unknown) => void> = {};
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(new Response("signed in"));
  runInNewContext(readFileSync(new URL("../../public/sw.js", import.meta.url), "utf8"), {
    URL, Request, Response, caches, fetch,
    self: {
      location: { origin }, skipWaiting: () => {}, clients: { claim: () => {} },
      addEventListener: (name: string, listener: (event: unknown) => void) => { listeners[name] = listener; },
    },
  });
  async function dispatch<T>(name: string, handler: string, event = {}) {
    let promise: Promise<T> | undefined;
    listeners[name]!({ ...event, [handler]: (value: Promise<T>) => { promise = value; } });
    return await promise!;
  }
  await dispatch("install", "waitUntil");
  expect(cache.add).toHaveBeenCalledTimes(3);
  await dispatch("activate", "waitUntil");
  expect(caches.delete.mock.calls).toEqual([["letterpress-lock-pwa-v1"]]);

  const request = { method: "GET", mode: "navigate", url: origin + "/", credentials: "include" };
  expect(await (await dispatch<Response>("fetch", "respondWith", { request })).text()).toBe("signed in");
  expect(cache.put).not.toHaveBeenCalled();
  fetch.mockRejectedValueOnce(new Error("offline"));
  expect(await (await dispatch<Response>("fetch", "respondWith", { request })).text()).toBe("guest");
});
