import { expect, test } from "@playwright/test";
import { applySlide, createGameState, finishProofSheet } from "@/engine/engine";
import { generateBoard } from "@/engine/generator";
import { mutationKey, progressPrefix } from "@/lib/client-progress";
import { parseProgressMutation } from "@/lib/progress";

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
