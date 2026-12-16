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
    await page.goto("/?seed=test-aligned");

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

    // Desktop keyboard shortcut: click word tile then press Enter to stamp
    await page.getByTestId("tile-0-0").click();
    await expect(page.getByTestId("stamp-word-button")).toContainText("Stamp ");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("tile-0-0")).toHaveAttribute("data-locked", "true");
  });
});
