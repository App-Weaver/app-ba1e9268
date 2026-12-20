import { generateKeyPairSync, sign } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/progress/route";
import { createGameState, finishProofSheet } from "@/engine/engine";
import { generateBoard } from "@/engine/generator";

const mocks = vi.hoisted(() => ({
  headers: vi.fn(),
  getCookieSession: vi.fn(),
  getSql: vi.fn(),
  sql: vi.fn(),
  ensureProgressSchema: vi.fn(),
  readProgress: vi.fn(),
  saveProgress: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: mocks.headers }));
vi.mock("@neondatabase/auth/next/server", () => ({
  createNeonAuth: () => ({ getSession: mocks.getCookieSession }),
}));
vi.mock("@/lib/db", () => ({ getSql: mocks.getSql }));
vi.mock("@/lib/progress-store", () => ({
  ensureProgressSchema: mocks.ensureProgressSchema,
  readProgress: mocks.readProgress,
  saveProgress: mocks.saveProgress,
}));

const url = "https://letterpress.example/api/progress";

function request(headers: HeadersInit = {}, body?: unknown) {
  const req = new Request(url, body === undefined ? { headers } : {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  mocks.headers.mockResolvedValue(req.headers);
  return req;
}

function neonCookie() {
  vi.stubEnv("NEON_AUTH_BASE_URL", "https://auth.example");
  vi.stubEnv("NEON_AUTH_COOKIE_SECRET", "x".repeat(32));
  mocks.getCookieSession.mockResolvedValue({
    data: { user: { id: "letterpress-account" }, session: { id: "cookie-session" } },
  });
}

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("/api/progress", () => {
  it("only sends recovered Hub fields to clients that opt in, preserving the page cursor", async () => {
    neonCookie();
    mocks.getSql.mockReturnValue(mocks.sql);
    const item = { revision: 1, value: { scope: "hubDaily", key: "2026-12-18",
      value: { updatedAt: "2026-12-19T12:00:00.000Z" } } };
    mocks.readProgress.mockResolvedValue({ items: [item], nextCursor: "11" });
    const fieldsUrl = url + "?collection=fields&cursor=0";
    expect(await (await GET(new Request(fieldsUrl))).json()).toEqual({
      owner: "neon:letterpress-account", items: [], nextCursor: "11",
    });
    expect(await (await GET(new Request(fieldsUrl + "&includeHubDaily=1"))).json()).toEqual({
      owner: "neon:letterpress-account", items: [item], nextCursor: "11",
    });
  });

  it("requires authentication and does not fall back to cookies for an invalid bearer", async () => {
    expect((await GET(request())).status).toBe(401);
    neonCookie();
    expect((await GET(request({ Authorization: "Bearer invalid" }))).status).toBe(401);
    expect(mocks.readProgress).not.toHaveBeenCalled();
  });

  it("uses the same Neon owner for cookies and a verified Firebase email link", async () => {
    neonCookie();
    mocks.getSql.mockReturnValue(mocks.sql);
    mocks.sql.mockResolvedValue([{ id: "letterpress-account" }]);
    mocks.readProgress.mockResolvedValue({ items: [], nextCursor: null });
    const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const kid = "test-public-key";
    const project = "margin-test";
    vi.stubEnv("FIREBASE_PROJECT_ID", project);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
      keys: [{ ...publicKey.export({ format: "jwk" }), kid }],
    })));
    const now = Math.floor(Date.now() / 1000);
    function bearer(emailVerified: boolean) {
      const encoded = [
        { alg: "RS256", kid },
        {
          aud: project, iss: `https://securetoken.google.com/${project}`,
          sub: "margin-account", exp: now + 3600, iat: now,
          email: "Player@example.org", email_verified: emailVerified,
        },
      ].map((part) => Buffer.from(JSON.stringify(part)).toString("base64url")).join(".");
      const signature = sign("RSA-SHA256", Buffer.from(encoded), privateKey).toString("base64url");
      return { Authorization: `Bearer ${encoded}.${signature}` };
    }

    const cookieResponse = await GET(request());
    expect(cookieResponse.status).toBe(200);
    expect(await cookieResponse.json()).toMatchObject({ owner: "neon:letterpress-account" });
    expect(cookieResponse.headers.get("cache-control")).toBe("private, no-store");
    const linkedResponse = await GET(request(bearer(true)));
    expect(linkedResponse.status).toBe(200);
    expect(await linkedResponse.json()).toMatchObject({
      owner: "neon:letterpress-account", linkedFrom: "firebase:margin-account",
    });
    expect((await GET(request(bearer(false)))).status).toBe(200);
    expect(mocks.sql).toHaveBeenCalledExactlyOnceWith(
      expect.arrayContaining([expect.stringContaining("AND \"emailVerified\" = TRUE")]),
      "player@example.org",
    );
    expect(mocks.readProgress.mock.calls.map((call) => call[1])).toEqual([
      "neon:letterpress-account", "neon:letterpress-account", "firebase:margin-account",
    ]);

    const mutation = {
      type: "field", baseRevision: 0, field: { scope: "preference", key: "muted", value: true },
    };
    mocks.readProgress.mockClear();
    mocks.sql.mockRejectedValue(new Error("account lookup unavailable"));
    expect((await GET(request(bearer(true)))).status).toBe(503);
    expect((await POST(request(bearer(true), mutation))).status).toBe(503);
    expect(mocks.readProgress).not.toHaveBeenCalled();
    expect(mocks.saveProgress).not.toHaveBeenCalled();

    mocks.saveProgress.mockResolvedValue({ outcome: "saved" });
    mocks.sql.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: "letterpress-account" }]);
    expect((await POST(request(bearer(true), mutation))).status).toBe(200);
    expect((await POST(request(bearer(true), mutation))).status).toBe(200);
    expect(mocks.saveProgress.mock.calls.map((call) => call[1])).toEqual([
      "firebase:margin-account", "neon:letterpress-account",
    ]);
  });

  it("holds a stale owner's write before accessing storage", async () => {
    neonCookie();
    const edit = { type: "field", baseRevision: 0, field: { scope: "preference", key: "muted", value: true } };
    const response = await POST(request({}, { ...edit, expectedOwner: "neon:previous-account" }));
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ outcome: "owner_mismatch", owner: "neon:letterpress-account" });
    expect(mocks.getSql).not.toHaveBeenCalled();
    expect(mocks.saveProgress).not.toHaveBeenCalled();
    mocks.getSql.mockReturnValue(mocks.sql);
    mocks.saveProgress.mockResolvedValue({ outcome: "saved" });
    expect((await POST(request({}, { ...edit, expectedOwner: "neon:letterpress-account" }))).status).toBe(200);
    expect(mocks.saveProgress).toHaveBeenCalledOnce();
  });

  it("validates and round trips the legacy baseline field", async () => {
    neonCookie();
    mocks.getSql.mockReturnValue(mocks.sql);
    const value = {
      variant: "standard", totalRuns: 42, totalFullPresses: 10, totalTilesLocked: 500,
      totalIntersections: 19, bestScore: 900, goldMedals: 10, silverMedals: 12,
      bronzeMedals: 20, totalSlidesUsed: 300, totalParSlides: 400,
      completedDailySeeds: ["2026-12-01"], dailyMedals: { "2026-12-01": "gold" },
    };
    const field = { scope: "legacyBaseline", key: "device-standard", value };
    const item = { revision: 1, value: field };
    mocks.saveProgress.mockResolvedValue({ outcome: "saved", item });
    expect(await (await POST(request({}, { type: "field", baseRevision: 0, field }))).json())
      .toEqual({ outcome: "saved", item });
    expect(mocks.saveProgress).toHaveBeenCalledWith(mocks.sql, "neon:letterpress-account",
      { type: "field", baseRevision: 0, field });
    mocks.readProgress.mockResolvedValue({ items: [item], nextCursor: null });
    expect(await (await GET(new Request(url + "?collection=fields"))).json()).toEqual({
      owner: "neon:letterpress-account", items: [item], nextCursor: null,
    });
    expect((await POST(request({}, {
      type: "field", baseRevision: 0, field: { ...field, value: { ...value, totalRuns: -1 } },
    }))).status).toBe(400);
  });

  it("derives checkpoint identity from the snapshot and ownership from the session", async () => {
    neonCookie();
    mocks.getSql.mockReturnValue(mocks.sql);
    mocks.saveProgress.mockResolvedValue({ outcome: "saved" });
    const snapshot = createGameState(generateBoard("test-progress"));
    const res = await POST(request({}, { type: "checkpoint", owner: "another-account", baseRevision: 0, snapshot }));
    expect(res.status).toBe(200);
    expect(mocks.saveProgress).toHaveBeenCalledExactlyOnceWith(mocks.sql, "neon:letterpress-account", {
      type: "checkpoint", key: ["daily", "standard", "test-progress"], baseRevision: 0,
      rank: 0, score: 0, snapshot,
    });
  });

  it("rejects finished checkpoints with missing move counts or invalid undo entries", async () => {
    neonCookie();
    mocks.getSql.mockReturnValue(mocks.sql);
    mocks.saveProgress.mockResolvedValue({ outcome: "saved" });
    const snapshot = finishProofSheet(createGameState(generateBoard("test-progress")));
    const mutation = { type: "checkpoint", baseRevision: 1, snapshot };
    for (const overrides of [
      { slidesUsed: undefined }, { slidesRemaining: undefined }, { parSlides: undefined },
      { history: [null] }, { history: [{}] },
    ]) {
      expect((await POST(request({}, { ...mutation, snapshot: { ...snapshot, ...overrides } }))).status).toBe(400);
    }
    expect(mocks.saveProgress).not.toHaveBeenCalled();
    expect((await POST(request({}, mutation))).status).toBe(200);
    expect(mocks.saveProgress).toHaveBeenCalledOnce();
  });

  it("rejects invalid input and returns 409 for stale field changes", async () => {
    neonCookie();
    const field = { scope: "preference", key: "muted", value: true };
    expect((await POST(request({}, { type: "field", baseRevision: 0, field: { ...field, value: "yes" } }))).status).toBe(400);
    expect((await POST(request({}, "x".repeat(1024 * 1024)))).status).toBe(413);
    expect(mocks.saveProgress).not.toHaveBeenCalled();
    mocks.getSql.mockReturnValue(mocks.sql);
    const current = { outcome: "conflict", item: { revision: 2, value: { ...field, value: false } } };
    mocks.saveProgress.mockResolvedValue(current);
    const response = await POST(request({}, { type: "field", baseRevision: 0, field }));
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual(current);
  });
});
