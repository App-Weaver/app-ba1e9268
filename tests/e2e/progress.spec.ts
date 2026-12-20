import { expect, test } from "@playwright/test";
import { createGameState } from "@/engine/engine";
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
