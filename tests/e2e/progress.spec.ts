import { expect, test } from "@playwright/test";
import { applySlide, createGameState, finishProofSheet } from "@/engine/engine";
import { generateBoard } from "@/engine/generator";
import { mutationKey, progressPrefix } from "@/lib/client-progress";
import { collectHubDailyProgress } from "@/lib/hub-progress";
import { parseProgressMutation } from "@/lib/progress";

test("lists recovered puzzle variants separately and counts transfer days once", async ({ page }) => {
  const today = new Date().toISOString().slice(0, 10);
  const updatedAt = `${today}T12:00:00.000Z`;
  const recovered = collectHubDailyProgress([
    { date: today, puzzleId: "impossible", status: "solved", metrics: { score: 1234 }, updatedAt },
    { date: today, status: "solved", metrics: { score: 567 }, updatedAt },
  ]);
  const otherDate = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const details = ["standard", "impossible"].map((variant) => parseProgressMutation({
    type: "completion",
    summary: { mode: "daily", variant, seed: otherDate, status: "proof_sheet", score: 100, slidesUsed: 1,
      parSlides: 10, lockedTiles: 0, intersections: 0, medal: "bronze", completedAt: `${otherDate}T12:00:00.000Z` },
  })!);
  const items = Object.fromEntries([...recovered, ...details].map((mutation) => [mutationKey(mutation), { revision: 1, mutation }]));
  await page.addInitScript(({ key, items }) => {
    localStorage.setItem(key, JSON.stringify({ items, pending: {}, recoveries: {} }));
  }, { key: progressPrefix + "guest", items });

  await page.goto("/stats");
  const recent = page.getByRole("heading", { name: "Recent Runs" }).locator("..");
  await expect(recent.getByText(/567 pts/)).toBeVisible();
  await expect(recent.getByText(/1234 pts/)).toHaveCount(0);
  await expect(page.getByText(/browser history \(1 day\)/)).toBeVisible();
  await expect(recent.getByRole("listitem").filter({ hasText: "567 pts" }).getByRole("link", { name: "Replay" }))
    .toHaveAttribute("href", `/?archive=${today}`);
  await page.getByTestId("stats-tab-impossible").click();
  await expect(recent.getByText(/1234 pts/)).toBeVisible();
  await expect(recent.getByText(/567 pts/)).toBeVisible();
  await recent.getByRole("listitem").filter({ hasText: "1234 pts" }).getByRole("link", { name: "Replay" }).click();
  await expect(page).toHaveURL(new RegExp(`archive=${today}&variant=impossible$`));
  await expect(page.getByTestId("variant-impossible")).toHaveAttribute("aria-selected", "true");
});

test("shows legacy archive solves and Recent Runs when localStorage is full", async ({ page }) => {
  const seed = "2026-12-20";
  const olderSeed = "2026-12-19";
  const raw = JSON.stringify({
    totalRuns: 2,
    completedDailySeeds: [olderSeed, seed],
    dailyMedals: { [seed]: "gold" },
    recentRuns: [{
      seed, mode: "daily", status: "full_press", score: 1234, slidesUsed: 5,
      parSlides: 10, lockedTiles: 25, intersections: 1, medal: "gold",
      completedAt: `${seed}T12:00:00.000Z`,
    }],
  });
  const key = "letterpress_lock_meta_v2:standard";
  await page.addInitScript(({ key, raw }) => {
    localStorage.setItem(key, raw);
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith("letterpress_legacy_source_v1") || key.startsWith("letterpress_progress_v1:")) {
        throw new DOMException("Storage full", "QuotaExceededError");
      }
      return write.call(this, key, value);
    };
  }, { key, raw });
  await page.goto(`/?archive=${seed}`);
  await page.getByTestId("tutorial-close-button").click();
  await page.getByTestId("mode-archive").click();
  await expect(page.getByTestId(`archive-day-${seed}`).getByLabel("gold medal")).toBeVisible();
  await expect(page.getByTestId(`archive-day-${olderSeed}`).getByLabel("Completed")).toBeVisible();
  await page.goto("/stats");
  const recent = page.getByRole("heading", { name: "Recent Runs" }).locator("..");
  await expect(recent.getByText(seed, { exact: true })).toBeVisible();
  await expect(recent.getByText(/1234 pts/)).toBeVisible();
  expect(await page.evaluate((key) => localStorage.getItem(key), key)).toBe(raw);
});

test("leaving an untouched recovery keeps the current checkpoint", async ({ page }) => {
  const snapshot = createGameState(generateBoard("2026-12-21", { difficulty: "journeyman" }));
  const checkpoint = parseProgressMutation({ type: "checkpoint", baseRevision: 0, snapshot: { ...snapshot, slidesUsed: 1 } })!;
  const recovery = parseProgressMutation({ type: "checkpoint", baseRevision: 0, snapshot: { ...snapshot, slidesUsed: 2 } })!;
  const key = mutationKey(checkpoint);
  await page.addInitScript(({ storageKey, key, checkpoint, recovery }) => {
    localStorage.setItem("letterpress_lock_tutorial_seen_v1", "1");
    localStorage.setItem(storageKey, JSON.stringify({
      items: { [key]: { revision: 1, mutation: checkpoint } },
      pending: {},
      recoveries: { recovery },
    }));
  }, { storageKey: progressPrefix + "guest", key, checkpoint, recovery });
  await page.goto("/?archive=2026-12-21");
  await page.getByText("Recoverable boards (1)").click();
  await page.getByRole("button", { name: /2 slides/ }).click();
  await page.getByText("Recoverable boards (1)").click();
  await page.getByTestId("mode-practice").click();
  await expect(page.getByTestId("mode-practice")).toHaveAttribute("aria-selected", "true");
  const pending = await page.evaluate(({ storageKey, key }) =>
    JSON.parse(localStorage.getItem(storageKey)!).pending[key],
  { storageKey: progressPrefix + "guest", key });
  expect(pending).toBeUndefined();
});

test("keeps editing a recovery when autosave returns a finished canonical board", async ({ page }) => {
  const initial = createGameState(generateBoard("2026-12-21"));
  const row = initial.grid.findIndex((tiles) => tiles.filter((tile) => !tile.locked).length >= 3);
  let snapshot = initial;
  for (let step = 0; step < 3; step++) snapshot = applySlide(snapshot, "row", row, 1).state;
  const checkpoint = parseProgressMutation({ type: "checkpoint", baseRevision: 0, snapshot: finishProofSheet(initial) })!;
  const recovery = parseProgressMutation({ type: "checkpoint", baseRevision: 0, snapshot })!;
  const key = mutationKey(checkpoint);
  const storageKey = progressPrefix + "guest";
  await page.addInitScript(({ storageKey, key, checkpoint, recovery }) => {
    localStorage.setItem("letterpress_lock_tutorial_seen_v1", "1");
    localStorage.setItem(storageKey, JSON.stringify({
      items: { [key]: { revision: 1, mutation: checkpoint } },
      pending: {},
      recoveries: { recovery },
    }));
  }, { storageKey, key, checkpoint, recovery });
  await page.goto("/?archive=2026-12-21");
  await page.getByText("Recoverable boards (1)").click();
  await page.getByRole("button", { name: /3 slides/ }).click();
  await page.getByText("Recoverable boards (1)").click();

  for (const slides of [2, 1]) {
    await page.getByTestId("undo-button").click();
    await expect(page.getByTestId("slides-used")).toHaveText(String(slides));
    const savedEdit = await page.evaluate(({ storageKey, key }) => {
      const profile = JSON.parse(localStorage.getItem(storageKey)!);
      const pending = profile.pending[key];
      profile.recoveries[`edit-${pending.mutation.snapshot.slidesUsed}`] = pending.mutation;
      delete profile.pending[key];
      localStorage.setItem(storageKey, JSON.stringify(profile));
      window.dispatchEvent(new StorageEvent("storage", { key: storageKey }));
      return { slides: pending.mutation.snapshot.slidesUsed, baseRevision: pending.mutation.baseRevision };
    }, { storageKey, key });
    expect(savedEdit).toEqual({ slides, baseRevision: 0 });
    await expect(page.getByTestId("slides-used")).toHaveText(String(slides));
  }
});
