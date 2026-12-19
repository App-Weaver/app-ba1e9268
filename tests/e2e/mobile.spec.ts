import { expect, test, type Locator } from "@playwright/test";

test.use({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
});

async function getRowLetters(page: import("@playwright/test").Page, r: number): Promise<string> {
  const letters: string[] = [];
  for (let c = 0; c < 5; c++) {
    const text = await page.getByTestId(`tile-${r}-${c}`).innerText();
    letters.push(text.trim());
  }
  return letters.join("");
}

async function getColLetters(page: import("@playwright/test").Page, c: number): Promise<string> {
  const letters: string[] = [];
  for (let r = 0; r < 5; r++) {
    const text = await page.getByTestId(`tile-${r}-${c}`).innerText();
    letters.push(text.trim());
  }
  return letters.join("");
}

async function dragFromTile(
  page: import("@playwright/test").Page,
  tile: Locator,
  waypoints: readonly { dx: number; dy: number }[],
) {
  const box = await tile.boundingBox();
  if (!box) throw new Error("Tile boundingBox not found");
  const startX = box.x + box.width / 2;
  const startY = box.y + box.height / 2;

  await page.mouse.move(startX, startY);
  await page.mouse.down();
  for (const pt of waypoints) {
    await page.mouse.move(startX + pt.dx, startY + pt.dy, { steps: 6 });
  }
  await page.mouse.up();
}

test.describe("Letterpress Lock Mobile E2E (390x844)", () => {
  test("fits cleanly in 390x844 viewport with zero page scrolling and axis-locks under diagonal thumb drift", async ({
    page,
  }) => {
    await page.goto("/?seed=test-fixed-board");

    // Verify no page scroll overflow
    const overflow = await page.evaluate(
      () => document.documentElement.scrollHeight - window.innerHeight,
    );
    expect(overflow).toBeLessThanOrEqual(2);

    const slidesBefore = Number(await page.getByTestId("slides-used").innerText());
    expect(slidesBefore).toBe(0);

    const row0Before = await getRowLetters(page, 0);
    const col0TailBefore = (await getColLetters(page, 0)).slice(1);
    expect(row0Before).toBe("NECRA");

    // Drag Row 0 right by ~1 tile (+68px) with intentional diagonal thumb drift (+24px vertically)
    // Axis must lock to horizontal once >8px threshold is crossed; Col 0 rows 1..4 must not shift!
    await dragFromTile(page, page.getByTestId("tile-0-1"), [
      { dx: 18, dy: 4 },
      { dx: 68, dy: 24 },
    ]);

    const slidesAfter = Number(await page.getByTestId("slides-used").innerText());
    expect(slidesAfter).toBe(1);

    const row0After = await getRowLetters(page, 0);
    expect(row0After).toBe("ANECR");

    const col0TailAfter = (await getColLetters(page, 0)).slice(1);
    expect(col0TailAfter).toBe(col0TailBefore);
  });

  test("drag-back cancellation returns tile to origin and refunds the slide", async ({ page }) => {
    await page.goto("/?seed=test-fixed-board");

    const slidesBefore = Number(await page.getByTestId("slides-used").innerText());
    const row1Before = await getRowLetters(page, 1);

    // Drag right 1 tile, then drag back to origin before releasing
    await dragFromTile(page, page.getByTestId("tile-1-2"), [
      { dx: 70, dy: 0 },
      { dx: 0, dy: 0 },
    ]);

    const slidesAfter = Number(await page.getByTestId("slides-used").innerText());
    const row1After = await getRowLetters(page, 1);

    expect(slidesAfter).toBe(slidesBefore);
    expect(row1After).toBe(row1Before);
  });

  test("shows valid-word glint without auto-locking, then stamps manually on tap", async ({
    page,
  }) => {
    await page.goto("/?seed=test-word-ready");

    // Row 0 is CRANE: must show valid-word glint and MUST NOT be auto-locked
    for (let c = 0; c < 5; c++) {
      const tile = page.getByTestId(`tile-0-${c}`);
      await expect(tile).toHaveAttribute("data-valid-word-hint", "true");
      await expect(tile).toHaveAttribute("data-locked", "false");
    }

    // Tap tile (0,0) to select CRANE, then tap Stamp button
    await page.getByTestId("tile-0-0").click();
    await expect(page.getByTestId("stamp-word-button")).toContainText("CRANE");
    await page.getByTestId("stamp-word-button").click();

    // All 5 tiles of CRANE are now locked!
    for (let c = 0; c < 5; c++) {
      await expect(page.getByTestId(`tile-0-${c}`)).toHaveAttribute("data-locked", "true");
    }
  });

  test("awards Gold Stamp in Proof Sheet and renders a valid 5x5 emoji grid", async ({
    page,
  }) => {
    await page.goto("/?seed=test-near-finish");

    // Row 4 is CRANE (unlocked), 20 tiles locked, Par 1.
    // Stamp CRANE immediately (0 slides <= Par 1) -> triggers Full Press Gold Stamp Proof Sheet!
    await page.getByTestId("tile-4-0").click();
    await page.getByTestId("stamp-word-button").click();

    await expect(page.getByTestId("proof-medal")).toContainText("Gold Stamp");
    await expect(page.getByRole("button", { name: "AI Review" })).toHaveCount(0);
    const medalBox = await page.getByTestId("proof-medal").boundingBox();
    const closeBox = await page.getByRole("button", { name: "Close Proof Sheet" }).boundingBox();
    expect(medalBox).not.toBeNull();
    expect(closeBox).not.toBeNull();
    if (medalBox && closeBox) {
      const overlaps =
        medalBox.x < closeBox.x + closeBox.width &&
        medalBox.x + medalBox.width > closeBox.x &&
        medalBox.y < closeBox.y + closeBox.height &&
        medalBox.y + medalBox.height > closeBox.y;
      expect(overlaps).toBe(false);
    }
    await expect(page).toHaveTitle("Letterpress");
    await expect(page.locator("header h1")).toHaveText("Letterpress");
    await expect(page.getByRole("dialog", { name: "Proof Sheet" })).not.toContainText(
      "Full Press Edition",
    );
    await expect(page.getByTestId("play-again-button")).toContainText("New Puzzle");

    const preview = page.getByTestId("share-preview");
    await expect(preview).toBeVisible();

    const gridText = (await preview.innerText()).trim();
    const lines = gridText.split("\n");
    expect(lines).toHaveLength(5);
    for (const line of lines) {
      const chars = Array.from(line.trim());
      expect(chars).toHaveLength(5);
      for (const ch of chars) {
        expect(["⬛", "🟨", "⬜"]).toContain(ch);
      }
    }

    // Close Proof Sheet and verify Undo is disabled once puzzle is finished
    await page.getByRole("button", { name: "Close Proof Sheet" }).click();
    await expect(page.getByTestId("undo-button")).toBeDisabled();
    await expect(page.getByRole("button", { name: "New Puzzle" })).toBeVisible();

    // 1-tap New Puzzle resets immediately into active gameplay
    await page.getByRole("button", { name: "New Puzzle" }).click();
    await expect(page.getByTestId("slides-used")).toHaveText("0");
  });

  test("starts standard puzzles with 3-5 Riveted anchor tiles and allows unlimited slides past Par", async ({
    page,
  }) => {
    // 1. Standard seeded puzzle starts with 3-5 pre-locked Riveted anchor tiles
    await page.addInitScript(() => {
      window.localStorage.setItem("letterpress_lock_tutorial_seen_v1", "1");
    });
    await page.goto("/?seed=2026-12-14");
    const rivetedCount = await page.locator('[data-riveted="true"]').count();
    expect(rivetedCount).toBeGreaterThanOrEqual(3);
    expect(rivetedCount).toBeLessThanOrEqual(5);

    // 2. Golf Scoring: test-near-finish has Par 1; sliding 2 times keeps playing and updates medal to Silver
    await page.goto("/?seed=test-near-finish");
    await expect(page.getByTestId("golf-medal")).toHaveText("Gold");
    await dragFromTile(page, page.getByTestId("tile-4-1"), [{ dx: 70, dy: 0 }]);
    await expect(page.getByTestId("slides-used")).toHaveText("1");
    await expect(page.getByTestId("golf-medal")).toHaveText("Gold");

    // Slide past Par (slide #2 > Par 1) — never hits a wall!
    await dragFromTile(page, page.getByTestId("tile-4-1"), [{ dx: 70, dy: 0 }]);
    await expect(page.getByTestId("slides-used")).toHaveText("2");
    await expect(page.getByTestId("golf-medal")).toHaveText("Silver");
  });

  test("Nudge button confirms -50 pts penalty, selects ready words, and highlights a helpful slide lane", async ({ page }) => {
    await page.goto("/?seed=test-fixed-board");
    // Clicking Nudge opens the confirmation modal; cancel keeps score at 0
    await page.getByTestId("nudge-button").click();
    await expect(page.getByTestId("nudge-confirm-modal")).toBeVisible();
    await page.getByTestId("nudge-confirm-cancel").click();
    await expect(page.getByTestId("nudge-confirm-modal")).not.toBeVisible();
    await expect(page.getByTestId("score-total")).toContainText("0");

    // Agreeing subtracts 50 pts with a -50 animation and shows persistent nudge output
    await page.getByTestId("nudge-button").click();
    await page.getByTestId("nudge-confirm-agree").click();
    await expect(page.getByTestId("score-total").getByTestId("stamp-score-floater")).toContainText("-50");
    await expect(page.getByTestId("score-total")).toContainText("-50");
    await expect(page.getByTestId("nudge-output-banner")).toBeVisible();

    // Second nudge is also allowed (unlimited nudges), highlights the best slide lane,
    // and keeps the nudge output visible past 2.6s until explicitly dismissed
    await page.getByTestId("nudge-button").click();
    await page.getByTestId("nudge-confirm-agree").click();
    await expect(page.getByTestId("nudge-lane-highlight")).toBeVisible();
    await expect(page.getByTestId("score-total")).toContainText("-100");
    await expect(page.getByTestId("nudge-output-banner")).toContainText("Nudge");
    await page.waitForTimeout(3000);
    await expect(page.getByTestId("nudge-output-banner")).toBeVisible();
    await page.getByTestId("nudge-output-dismiss").click();
    await expect(page.getByTestId("nudge-output-banner")).not.toBeVisible();
    await expect(page.getByTestId("nudge-lane-highlight")).toHaveCount(0);
  });

  test("visual tutorial opens, runs interactive demos, and closes cleanly", async ({ page }) => {
    await page.goto("/?seed=test-fixed-board");
    await page.getByTestId("tutorial-button").click();

    const modal = page.getByTestId("visual-tutorial-modal");
    await expect(modal).toBeVisible();

    // Step 1 interactive Skip-Wrap demo: mentions Standard boards start with pre-locked tiles & supports real dragging
    await expect(modal).toContainText("Standard boards start with pre-locked");
    await dragFromTile(page, page.getByTestId("tutorial-slide-rail"), [{ dx: 60, dy: 0 }]);
    await expect(modal).toContainText("Wrapped right (+1)");

    // Step 2 interactive Stamp demo (without "3–5 letter")
    await page.getByTestId("tutorial-next-button").click();
    await expect(modal).not.toContainText("3–5 letter");
    await expect(modal).not.toContainText("3-5 letter");
    await page.getByTestId("tutorial-try-stamp").click();
    await expect(modal).toContainText("Stamped & Locked!");

    // Step 3 interactive Cross-Stamp Bonus demo
    await page.getByTestId("tutorial-next-button").click();
    await expect(modal).toContainText("Cross-Stamp Bonus");
    await page.getByTestId("tutorial-try-cross").click();
    await expect(modal).toContainText("Brass Cross Locked!");

    // Step 4 interactive Combo Bonus demo
    await page.getByTestId("tutorial-next-button").click();
    await expect(modal).toContainText("Combo Bonus");
    await page.getByTestId("tutorial-try-combo").click();
    await page.getByTestId("tutorial-try-combo").click();
    await expect(modal).toContainText("+100 Bonus Earned");

    // Step 5 interactive Par Bonus simulator & Start Playing
    await page.getByTestId("tutorial-next-button").click();
    await expect(modal).toContainText("Par Bonus & Medals");
    await page.getByTestId("tutorial-par-minus").click();
    await expect(page.getByTestId("tutorial-par-bonus")).toContainText("+600 pts");
    await page.getByTestId("tutorial-done-button").click();
    await expect(modal).not.toBeVisible();
  });

  test("supports Standard & Impossible mode tabs, Crossword Clues modal, and Post-Run Solution Replay", async ({
    page,
  }) => {
    // 1. Standard mode shows Inline Definitions & Nudge, with no border track numerals
    await page.goto("/?seed=test-fixed-board");
    await expect(page.getByTestId("variant-standard")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("frame-track-numerals-top")).toHaveCount(0);
    await expect(page.getByTestId("frame-track-numerals-left")).toHaveCount(0);
    await expect(page.getByTestId("nudge-button")).toBeVisible();
    await expect(page.getByTestId("scoring-button")).toBeVisible();
    await expect(page.getByTestId("stamp-word-button")).not.toContainText("glint");

    // Scoring modal opens from the bottom Scoring button
    await page.getByTestId("scoring-button").click();
    const scoringModal = page.getByTestId("scoring-modal");
    await expect(scoringModal).toBeVisible();
    await expect(scoringModal).toContainText("Cross-Stamp Bonus");
    await expect(scoringModal).toContainText("Combo Bonus");
    await expect(scoringModal).toContainText("Full Press Par Bonus");
    await page.getByTestId("scoring-close-button").click();
    await expect(scoringModal).not.toBeVisible();

    // 2. Inline definitions panel is visible directly under the puzzle board with tabs and peek
    const boardBox = await page.getByTestId("letterpress-board").boundingBox();
    const inlineClues = page.getByTestId("inline-clues-panel");
    await expect(inlineClues).toBeVisible();
    const cluesBox = await inlineClues.boundingBox();
    expect(boardBox).not.toBeNull();
    expect(cluesBox).not.toBeNull();
    expect(cluesBox!.y).toBeGreaterThanOrEqual(boardBox!.y + boardBox!.height - 4);
    expect(cluesBox!.height).toBeGreaterThanOrEqual(160);
    expect(await inlineClues.locator('[data-testid^="inline-clue-"]').count()).toBeGreaterThanOrEqual(5);

    await page.getByTestId("inline-clues-tab-across").click();
    await expect(inlineClues.locator('[data-testid^="inline-clue-across-"]').first()).toBeVisible();
    await page.getByTestId("inline-clues-tab-all").click();

    // Header definitions button is removed; full modal opens from the inline panel expand button
    await expect(page.getByTestId("clues-button")).toHaveCount(0);
    await expect(page.getByTestId("nudge-button")).toHaveText("Nudge");
    // Revealing a clue opens confirmation popup, does NOT subtract points/nudge, and marks clue 0 pts
    const firstPeekBtn = inlineClues.locator('[data-testid^="inline-clue-peek-"]').first();
    await firstPeekBtn.click();
    await expect(page.getByTestId("reveal-clue-modal")).toBeVisible();
    await page.getByTestId("reveal-clue-cancel").click();
    await expect(page.getByTestId("reveal-clue-modal")).not.toBeVisible();
    await firstPeekBtn.click();
    await page.getByTestId("reveal-clue-confirm").click();
    await expect(inlineClues).toContainText("0 pts");
    await expect(page.getByTestId("score-total")).toContainText("0");
    await inlineClues.getByRole("button", { name: "Expand definitions sheet" }).click();
    const cluesModal = page.getByTestId("clues-modal");
    await expect(cluesModal).toBeVisible();
    await expect(cluesModal).toContainText("Solution Word Definitions");
    expect(await cluesModal.locator('[data-testid^="clue-item-"]').count()).toBeGreaterThanOrEqual(5);
    await page.getByTestId("clues-close-button").click();
    await expect(cluesModal).not.toBeVisible();

    // 3. Post-Run Solution Replay animates the generator's inverse slide sequence on the board
    await page.goto("/?seed=test-replay-ready");
    // Slide row 4 right by 1 to form CRANE, verify expanded pre-stamp bonus preview & clean Stamp button (no 5A)
    await dragFromTile(page, page.getByTestId("tile-4-1"), [{ dx: 70, dy: 0 }]);
    await expect(page.getByTestId("stamp-word-button")).toContainText("glowing letters");
    await page.getByTestId("tile-4-0").click();
    await expect(page.getByTestId("pre-stamp-bonus-preview")).toHaveCount(0);
    await expect(page.getByTestId("stamp-word-button")).toContainText("Stamp CRANE");
    await expect(page.getByTestId("stamp-word-button")).toContainText("Word +100");
    await expect(page.getByTestId("stamp-word-button")).not.toContainText("5A");
    await page.getByTestId("stamp-word-button").click();
    const floater = page.getByTestId("score-total").getByTestId("stamp-score-floater");
    const odometer = page.getByTestId("score-odometer");
    await expect(floater).toHaveCount(1);
    await expect(floater).toBeVisible();
    const [floaterBox, odometerBox] = await Promise.all([
      floater.boundingBox(),
      odometer.boundingBox(),
    ]);
    expect(floaterBox).not.toBeNull();
    expect(odometerBox).not.toBeNull();
    expect(floaterBox?.y ?? 0).toBeGreaterThanOrEqual(
      (odometerBox?.y ?? 0) + (odometerBox?.height ?? 0) - 2,
    );
    const floaterStyles = await floater.evaluate((el) => {
      const style = window.getComputedStyle(el);
      return {
        hasPillClass: el.className.includes("rounded-full"),
        textShadow: style.textShadow,
        fontSize: style.fontSize,
      };
    });
    const odometerFontSize = await odometer.evaluate((el) => window.getComputedStyle(el).fontSize);
    expect(floaterStyles.hasPillClass).toBe(false);
    expect(floaterStyles.textShadow).toBe("none");
    expect(floaterStyles.fontSize).toBe(odometerFontSize);

    await expect(page.getByTestId("proof-score-breakdown")).toBeVisible();
    await expect(page.getByTestId("replay-solution-button")).toBeVisible();
    await page.getByTestId("replay-solution-button").click();

    const replayControls = page.getByTestId("replay-controls");
    await expect(replayControls).toBeVisible();
    // Step to final solution alignment and verify the slide animates before committing
    const nextBtn = page.getByTestId("replay-next-button");
    if (await nextBtn.isEnabled()) {
      await nextBtn.click();
      await expect(page.locator('[data-replay-sliding="true"]').first()).toBeVisible();
    }
    await expect(replayControls).toContainText("Aligned in 1 slides!");
    expect(await getRowLetters(page, 4)).toBe("CRANE");

    await page.getByTestId("replay-close-button").click();
    await expect(page.getByTestId("share-preview")).toBeVisible();
  });

  test("splits Standard & Impossible with independent autosave, Impossible escape hatch, and separate Stats", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem("letterpress_lock_tutorial_seen_v1", "1");
    });
    await page.goto("/");

    // Standard Daily starts with 3-5 riveted anchors, shows clues and unlimited Nudge, no border numerals
    const stdRivets = await page.locator('[data-riveted="true"]').count();
    expect(stdRivets).toBeGreaterThanOrEqual(3);
    expect(stdRivets).toBeLessThanOrEqual(5);
    await expect(page.getByTestId("inline-clues-panel")).toBeVisible();
    await expect(page.getByTestId("frame-track-numerals-top")).toHaveCount(0);
    await expect(page.getByTestId("nudge-button")).toHaveText("Nudge");

    // Use 1 nudge on Standard Daily (-50 pts)
    await page.getByTestId("nudge-button").click();
    await page.getByTestId("nudge-confirm-agree").click();
    await expect(page.getByTestId("score-total")).toContainText("-50");

    // Verify mode tabs say "Standard" and "Impossible"
    await expect(page.getByTestId("variant-standard")).toHaveText("Standard");
    await expect(page.getByTestId("variant-impossible")).toHaveText("Impossible");

    // Switch to Impossible Daily -> 0 riveted tiles, clues/scoring-card/nudge hidden, Scoring & Finish pinned at bottom
    await page.getByTestId("variant-impossible").click();
    await expect(page.getByTestId("variant-impossible")).toHaveAttribute("aria-selected", "true");
    expect(await page.locator('[data-riveted="true"]').count()).toBe(0);
    await expect(page.getByTestId("inline-clues-panel")).toHaveCount(0);
    await expect(page.getByTestId("impossible-stamped-words")).toBeVisible();
    await expect(page.getByTestId("impossible-scoring-card")).toHaveCount(0);
    await expect(page.getByTestId("frame-track-numerals-top")).toHaveCount(0);
    await expect(page.getByTestId("nudge-button")).toHaveCount(0);
    await expect(page.getByTestId("scoring-button")).toBeVisible();
    await expect(page.getByTestId("finish-proof-sheet")).toBeVisible();
    const scoringBox = await page.getByTestId("scoring-button").boundingBox();
    expect(scoringBox).not.toBeNull();
    expect(844 - ((scoringBox?.y ?? 0) + (scoringBox?.height ?? 0))).toBeLessThanOrEqual(24);

    // Switch back to Standard Daily -> autosaved state (-50 pts from nudge) is intact!
    await page.getByTestId("variant-standard").click();
    await expect(page.getByTestId("score-total")).toContainText("-50");

    // Switch back to Impossible -> test Finish confirmation escape hatch -> 0 Par Bonus partial Proof Sheet
    await page.getByTestId("variant-impossible").click();
    await page.getByTestId("finish-proof-sheet").click();
    await expect(page.getByTestId("finish-confirm-bar")).toBeVisible();
    await page.getByTestId("finish-confirm-cancel").click();
    await expect(page.getByTestId("finish-confirm-bar")).toHaveCount(0);

    await page.getByTestId("finish-proof-sheet").click();
    await page.getByTestId("finish-confirm-yes").click();
    await expect(page.getByTestId("proof-score-breakdown")).toBeVisible();
    await expect(page.getByTestId("proof-score-breakdown")).toContainText("Par Bonus (Partial)");
    await expect(page.getByTestId("proof-score-breakdown")).toContainText("+0");

    // Navigate to Stats -> verify separate Standard & Impossible tabs
    await page.goto("/stats");
    await expect(page.getByTestId("stats-tab-standard")).toBeVisible();
    await expect(page.getByTestId("stats-tab-impossible")).toBeVisible();
    await page.getByTestId("stats-tab-impossible").click();
    await expect(page.getByTestId("stats-total-runs")).toHaveText("1");
    await page.getByTestId("stats-tab-standard").click();
    await expect(page.getByTestId("stats-total-runs")).toHaveText("0");
  });

  test("switches easily between Daily, Practice, and Archive, and supports Stats + no-login Leaderboard", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem("letterpress_lock_tutorial_seen_v1", "1");
    });

    // 1. Switch between Daily, Practice, and Archive via dedicated 3-way switcher
    await page.goto("/?seed=test-near-finish");
    await expect(page.getByTestId("mode-daily")).toBeVisible();
    await expect(page.getByTestId("mode-practice")).toBeVisible();
    await expect(page.getByTestId("mode-archive")).toBeVisible();

    await page.getByTestId("mode-archive").click();
    const archiveModal = page.getByTestId("archive-modal");
    await expect(archiveModal).toBeVisible();

    // Pick a past date in the current month (day 1 is always <= today)
    const firstDayBtn = archiveModal.locator('[data-testid^="archive-day-"]').first();
    const chosenSeed = (await firstDayBtn.getAttribute("data-testid"))?.replace(
      "archive-day-",
      "",
    );
    await firstDayBtn.click();
    await expect(archiveModal).not.toBeVisible();
    if (chosenSeed) {
      await expect(page.getByTestId("mode-archive")).toContainText(chosenSeed.slice(5));
    }

    // 2. Finish a board and post to public Leaderboard with just a name (no login required)
    await page.goto("/?seed=test-near-finish");
    await page.getByTestId("tile-4-0").click();
    await page.getByTestId("stamp-word-button").click();
    await expect(page.getByTestId("proof-leaderboard-name")).toBeVisible();
    await page.getByTestId("proof-leaderboard-name").fill("Gutenberg");
    await page.getByTestId("proof-leaderboard-submit").click();
    await expect(page.getByTestId("leaderboard-submitted-msg")).toContainText(
      "Posted as Gutenberg!",
    );

    // 3. Visit /leaderboard (no login required) and verify entry appears under Standard and not Impossible
    await page.goto("/leaderboard");
    await expect(page.getByTestId("leaderboard-variant-standard")).toBeVisible();
    await expect(page.getByTestId("leaderboard-variant-impossible")).toBeVisible();
    await expect(page.getByTestId("leaderboard-list")).toContainText("Gutenberg");
    await page.getByTestId("leaderboard-variant-impossible").click();
    await expect(page.getByTestId("leaderboard-list")).not.toContainText("Gutenberg");
    await page.getByTestId("leaderboard-variant-standard").click();
    await expect(page.getByTestId("leaderboard-list")).toContainText("Gutenberg");

    // 4. Verify bottom buttons remain inside the viewport after a page refresh
    await page.goto("/?seed=test-near-finish");
    await page.reload();
    const undoBox = await page.getByTestId("undo-button").boundingBox();
    expect(undoBox).not.toBeNull();
    expect((undoBox?.y ?? 0) + (undoBox?.height ?? 0)).toBeLessThanOrEqual(844);

    // 4. Visit /stats (no login required) and verify recorded run stats appear
    await page.goto("/stats");
    await expect(page.getByTestId("stats-kpi-grid")).toBeVisible();
    const runsCount = Number(await page.getByTestId("stats-total-runs").innerText());
    expect(runsCount).toBeGreaterThanOrEqual(1);
  });

  test("auto-posts completed Daily puzzle to the leaderboard when player name is set", async ({
    page,
  }) => {
    // 1. Save player name on /leaderboard (no login required)
    await page.goto("/leaderboard");
    await page.getByTestId("leaderboard-name-input").fill("AutoPressman");
    await page.getByTestId("leaderboard-post-button").click();
    await expect(page.getByText("Saved as AutoPressman!")).toBeVisible();

    // 2. Seed a near-complete daily board in localStorage and finish it
    await page.evaluate(() => {
      window.localStorage.setItem("letterpress_lock_tutorial_seen_v1", "1");
      const rows = ["SLATE", "TRACE", "PLATE", "BOARD", "CRANE"];
      const grid = rows.map((word, r) =>
        word.split("").map((letter, c) => ({
          id: `t-${r}-${c}`,
          letter,
          locked: r < 4,
          intersections: 0,
          lockedAxes: r < 4 ? ["row"] : [],
        })),
      );
      const state = {
        seed: "2026-12-02",
        mode: "daily",
        difficulty: "journeyman",
        grid,
        initialGrid: grid,
        inverseMoves: [],
        solutionGrid: rows.map((w) => w.split("")),
        parSlides: 15,
        slidesRemaining: 14,
        slidesUsed: 1,
        score: 200,
        fullPressBonus: 0,
        unusedSlidesBonus: 0,
        totalIntersections: 0,
        stampedWords: [],
        validWords: [
          {
            word: "CRANE",
            axis: "row",
            index: 4,
            start: 0,
            end: 4,
            coords: [
              { r: 4, c: 0 },
              { r: 4, c: 1 },
              { r: 4, c: 2 },
              { r: 4, c: 3 },
              { r: 4, c: 4 },
            ],
            intersectionCount: 0,
            multiplier: 1,
            basePoints: 50,
            totalPoints: 50,
          },
        ],
        status: "playing",
        history: [],
      };
      window.localStorage.setItem(
        "letterpress_lock_run_v1:daily:2026-12-02",
        JSON.stringify(state),
      );
    });

    await page.goto("/?archive=2026-12-02");
    await expect(page.getByTestId("tile-4-0")).toHaveText("C");
    await expect(page.getByTestId("tile-4-0")).toHaveAttribute("data-valid-word-hint", "true");
    await page.getByTestId("tile-4-0").click();
    await page.getByTestId("stamp-word-button").click();

    // Proof Sheet confirms auto-post without clicking Post
    await expect(page.getByTestId("leaderboard-submitted-msg")).toContainText(
      "Auto-posted as AutoPressman!",
    );

    // Leaderboard immediately contains the auto-posted daily run
    await page.goto("/leaderboard");
    await expect(page.getByTestId("leaderboard-list")).toContainText("AutoPressman");
    await expect(page.getByTestId("leaderboard-list")).toContainText("2026-12-02");

    // Returning from leaderboard to the completed puzzle must NOT reopen the Proof Sheet modal
    await page.goto("/?archive=2026-12-02");
    await expect(page.getByTestId("tile-0-0")).toBeVisible();
    await expect(page.getByRole("dialog", { name: "Proof Sheet Summary" })).toHaveCount(0);
  });

  test("scales cleanly at 150% larger root font size with tight tile gaps and readable definitions", async ({
    page,
  }) => {
    await page.goto("/?seed=test-fixed-board");

    // At normal 16px root font size, preserve original ~6px mobile tile gap
    const normalTile0 = await page.getByTestId("tile-0-0").boundingBox();
    const normalTile1 = await page.getByTestId("tile-0-1").boundingBox();
    expect(normalTile0).not.toBeNull();
    expect(normalTile1).not.toBeNull();
    const normalGap = normalTile0 && normalTile1 ? normalTile1.x - (normalTile0.x + normalTile0.width) : 0;
    expect(normalGap).toBeGreaterThanOrEqual(5.5);
    expect(normalGap).toBeLessThanOrEqual(6.5);

    // At normal 16px root font size, bottom buttons must stay completely inside the viewport
    const viewport = page.viewportSize();
    const normalUndoBox = await page.getByTestId("undo-button").boundingBox();
    expect(normalUndoBox).not.toBeNull();
    if (viewport && normalUndoBox) {
      expect(normalUndoBox.y + normalUndoBox.height).toBeLessThanOrEqual(viewport.height);
    }

    await page.evaluate(() => {
      document.documentElement.style.fontSize = "24px";
    });

    // At larger root font size, tile gap tightens (< normal gap) so tiles stay comfortable
    const tile0Box = await page.getByTestId("tile-0-0").boundingBox();
    const tile1Box = await page.getByTestId("tile-0-1").boundingBox();
    expect(tile0Box).not.toBeNull();
    expect(tile1Box).not.toBeNull();
    if (tile0Box && tile1Box) {
      const largeGap = tile1Box.x - (tile0Box.x + tile0Box.width);
      expect(largeGap).toBeLessThan(normalGap);
      expect(largeGap).toBeLessThanOrEqual(4.5);
      expect(tile0Box.width).toBeGreaterThanOrEqual(48);
    }

    // Bottom buttons must STILL remain completely inside the viewport (definitions shrinks to fit)
    const largeUndoBox = await page.getByTestId("undo-button").boundingBox();
    expect(largeUndoBox).not.toBeNull();
    if (viewport && largeUndoBox) {
      expect(largeUndoBox.y + largeUndoBox.height).toBeLessThanOrEqual(viewport.height);
    }

    // When vertical space is too tight for header + 2 clue items, Definitions switches to a modal button
    await page.setViewportSize({ width: 390, height: 700 });
    const cluesPanel = page.getByTestId("inline-clues-panel");
    await expect(cluesPanel).toBeVisible();
    const openDefsButton = page.getByTestId("open-definitions-button");
    await expect(openDefsButton).toBeVisible();
    await openDefsButton.click();
    await expect(page.getByRole("dialog", { name: "Crossword Clues & Definitions" })).toBeVisible();
  });

  test("leaderboard only shows the top 3 scores from each user", async ({ page, request }) => {
    const scores = [1200, 2400, 1800, 950, 2100];
    for (let i = 0; i < scores.length; i += 1) {
      const res = await request.post("/api/leaderboard", {
        data: {
          playerName: "TopThreeTester",
          seed: `top3-seed-${i}`,
          mode: "practice",
          difficulty: "standard",
          medal: "gold",
          score: scores[i],
          slidesUsed: 10 + i,
          parSlides: 15,
          lockedTiles: 25,
          intersections: 3,
        },
      });
      expect(res.ok()).toBe(true);
    }

    await page.goto("/leaderboard");
    await page.getByTestId("leaderboard-tab-practice").click();
    const list = page.getByTestId("leaderboard-list");
    await expect(list).toContainText("TopThreeTester");

    const testerRows = list.locator("li", { hasText: "TopThreeTester" });
    await expect(testerRows).toHaveCount(3);
    await expect(testerRows.nth(0)).toContainText("2400");
    await expect(testerRows.nth(1)).toContainText("2100");
    await expect(testerRows.nth(2)).toContainText("1800");
    await expect(list).not.toContainText("1200");
    await expect(list).not.toContainText("950");
  });
});
