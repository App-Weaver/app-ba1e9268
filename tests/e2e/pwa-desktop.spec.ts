import { expect, test } from "@playwright/test";

test.describe("Letterpress Lock PWA & Desktop View", () => {
  test("serves standalone web app manifest, service worker, and Apple PWA meta tags", async ({
    page,
    request,
  }) => {
    const manifestRes = await request.get("/manifest.webmanifest");
    expect(manifestRes.status()).toBe(200);
    const manifest = (await manifestRes.json()) as {
      name: string;
      display: string;
      start_url: string;
      icons: Array<{ src: string; sizes?: string; type?: string }>;
    };
    expect(manifest.name).toBe("Letterpress Lock");
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBe("/");
    expect(manifest.icons.some((i) => i.sizes === "192x192")).toBe(true);
    expect(manifest.icons.some((i) => i.sizes === "512x512")).toBe(true);

    const swRes = await request.get("/sw.js");
    expect(swRes.status()).toBe(200);
    expect(swRes.headers()["cache-control"]).toContain("no-store");

    await page.goto("/?seed=test-aligned");
    const manifestHref = await page.locator('link[rel="manifest"]').getAttribute("href");
    expect(manifestHref).toBe("/manifest.webmanifest");
    const webAppCapable = await page
      .locator('meta[name="mobile-web-app-capable"], meta[name="apple-mobile-web-app-capable"]')
      .first()
      .getAttribute("content");
    expect(webAppCapable).toBe("yes");
    const appleTitle = await page
      .locator('meta[name="apple-mobile-web-app-title"]')
      .getAttribute("content");
    expect(appleTitle).toBe("Letterpress Lock");
  });

  test("renders two-column desktop view at 1280x800 with side-by-side definitions and keyboard shortcuts", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/?seed=test-near-finish");

    // Zero page scrolling on desktop too
    const scrollInfo = await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      clientHeight: document.documentElement.clientHeight,
    }));
    expect(scrollInfo.scrollHeight).toBeLessThanOrEqual(scrollInfo.clientHeight + 2);

    const boardBox = await page.getByTestId("letterpress-board").boundingBox();
    const cluesBox = await page.getByTestId("inline-clues-panel").boundingBox();
    expect(boardBox).not.toBeNull();
    expect(cluesBox).not.toBeNull();

    // Board scales up generously on desktop
    expect(boardBox!.width).toBeGreaterThanOrEqual(380);
    // Inline definitions panel sits to the RIGHT of the board on desktop
    expect(cluesBox!.x).toBeGreaterThan(boardBox!.x + boardBox!.width - 4);
    expect(cluesBox!.height).toBeGreaterThanOrEqual(360);

    // Desktop keyboard shortcut: click aligned clue tile (row 4: CRANE) then press Enter to stamp
    await page.getByTestId("tile-4-0").click();
    await expect(page.getByTestId("stamp-word-button")).toContainText("CRANE");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("tile-4-0")).toHaveAttribute("data-locked", "true");
  });

  test("scales proportionally and centers cleanly on 4K displays (3840x2160)", async ({ page }) => {
    await page.setViewportSize({ width: 3840, height: 2160 });
    await page.goto("/?seed=test-near-finish");

    const boardBox = await page.getByTestId("letterpress-board").boundingBox();
    const stampBox = await page.getByTestId("stamp-word-button").boundingBox();
    const sideBox = await page.getByTestId("desktop-side-panel").boundingBox();
    expect(boardBox).not.toBeNull();
    expect(stampBox).not.toBeNull();
    expect(sideBox).not.toBeNull();

    // Board scales up generously on 4K instead of staying capped at 450px
    expect(boardBox!.width).toBeGreaterThanOrEqual(720);
    expect(Math.abs(boardBox!.width - boardBox!.height)).toBeLessThanOrEqual(2);

    // Stamp button sits comfortably near the board without a giant vertical void
    const boardToStampGap = stampBox!.y - (boardBox!.y + boardBox!.height);
    expect(boardToStampGap).toBeGreaterThanOrEqual(0);
    expect(boardToStampGap).toBeLessThanOrEqual(220);

    // Side panel is bounded vertically and sits cleanly to the right of the board
    expect(sideBox!.x).toBeGreaterThan(boardBox!.x + boardBox!.width);
    expect(sideBox!.height).toBeLessThanOrEqual(1360);

    // Leaderboard page also widens cleanly on 4K displays
    await page.goto("/leaderboard");
    const mainBox = await page.locator("main").boundingBox();
    expect(mainBox).not.toBeNull();
    expect(mainBox!.width).toBeGreaterThanOrEqual(960);
  });

  test("removes header install button, adds Settings with themes, combines Stats & Ledger, and prompts install after 5 solved puzzles", async ({
    page,
  }) => {
    await page.goto("/?seed=test-fixed-board");

    // No install button in header and no AI Tip button; Settings link is present
    await expect(page.getByTestId("pwa-install-button")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "AI Tip" })).toHaveCount(0);
    await page.getByTestId("settings-link").click();
    await expect(page).toHaveURL(/\/settings$/);

    // Settings has Sign in, Install section, and Color Theme picker (updates PWA meta theme-color)
    await expect(page.getByTestId("settings-signin-link")).toBeVisible();
    await expect(page.getByTestId("settings-install-button")).toBeVisible();
    await page.getByTestId("theme-option-midnight").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "midnight");
    await expect(page.locator('meta[name="theme-color"]').first()).toHaveAttribute(
      "content",
      "#171412",
    );

    // Theme persists across navigation & /ledger redirects into combined /stats
    await page.goto("/ledger");
    await expect(page).toHaveURL(/\/stats$/);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "midnight");
    await expect(page.getByTestId("cloud-ledger-section")).toBeVisible();

    // After 5 solved puzzles, install prompt modal appears and can be dismissed
    await page.evaluate(() => {
      window.localStorage.setItem("letterpress_lock_tutorial_seen_v1", "1");
      window.localStorage.removeItem("letterpress_lock_install_prompt_seen_v1");
      window.localStorage.setItem(
        "letterpress_lock_meta_v1",
        JSON.stringify({ totalRuns: 5 }),
      );
    });
    await page.goto("/?seed=test-fixed-board");
    await expect(page.getByTestId("install-prompt-modal")).toBeVisible();
    await page.getByTestId("install-prompt-dismiss").click();
    await expect(page.getByTestId("install-prompt-modal")).not.toBeVisible();
  });
});
