import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/hub-summary/route";

const mocks = vi.hoisted(() => ({
  getServerSession: vi.fn(),
  getSessionUserIds: vi.fn(),
  getSql: vi.fn(),
  ensurePressSchema: vi.fn(),
  ensureProgressSchema: vi.fn(),
  sql: vi.fn(),
}));

vi.mock("@/lib/auth/server", () => ({
  getServerSession: mocks.getServerSession, getSessionUserIds: mocks.getSessionUserIds,
}));
vi.mock("@/lib/db", () => ({ getSql: mocks.getSql }));
vi.mock("@/lib/schema", () => ({ ensurePressSchema: mocks.ensurePressSchema }));
vi.mock("@/lib/progress-store", () => ({ ensureProgressSchema: mocks.ensureProgressSchema }));

const seed = "2026-12-18";
const oldSeed = "2026-11-01";
const completedAt = `${seed}T12:00:00.000Z`;
const completion = {
  seed, variant: "standard", mode: "daily", status: "proof_sheet", score: 800, lockedTiles: 12,
  slidesUsed: 5, parSlides: 10, intersections: 2, medal: "silver", completedAt,
};
const pressRun = {
  seed, mode: "daily", difficulty: "standard", status: "full_press", score: 900, locked_tiles: 25,
  updated_at: new Date(`${seed}T15:00:00.000Z`),
};
const request = new Request("https://letterpress.example/api/hub-summary?days=14");
const session = { user: { id: "neon-id", linkedUserIds: ["neon-id", "firebase-id"] } };

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(completedAt));
  mocks.getServerSession.mockResolvedValue(session);
  mocks.getSessionUserIds.mockReturnValue(session.user.linkedUserIds);
  mocks.getSql.mockReturnValue(mocks.sql);
});

afterEach(() => {
  vi.resetAllMocks();
  vi.useRealTimers();
});

describe("/api/hub-summary", () => {
  it("prefers durable reports per puzzle and preserves lifetime stats across both sources", async () => {
    mocks.sql.mockImplementation(async (strings: TemplateStringsArray) => {
      const query = strings.join("");
      if (query.includes("FROM letterpress_progress_items")) {
        return [
          { value: completion },
          { value: { ...completion, seed: oldSeed, status: "full_press" } },
          { value: { ...completion, seed: "practice-a", mode: "practice", status: "full_press", score: 1200 } },
          { value: { ...completion, variant: "invalid" } },
        ];
      }
      if (query.includes("FROM press_runs")) {
        return [
          pressRun, { ...pressRun, difficulty: "impossible", score: 1000 },
          { ...pressRun, seed: "practice-a", mode: "practice", score: 1100 },
        ];
      }
      throw new Error("Unexpected SQL query");
    });

    const response = await GET(request);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      synced: true, gameId: "letterpress",
      reports: [
        { date: seed, puzzleId: "impossible", status: "solved", metrics: { score: 1000, medal: "Full Press" } },
        { date: seed, puzzleId: "standard", status: "solved", updatedAt: completedAt,
          metrics: { score: 800, moves: 12, medal: "Proof Sheet" } },
      ],
      stats: { totalSolved: 2, bestScore: 1200, totalFullPresses: 4 },
    });
    expect(mocks.ensurePressSchema).toHaveBeenCalledOnce();
    expect(mocks.ensureProgressSchema).toHaveBeenCalledExactlyOnceWith(mocks.sql);
    expect(mocks.getSessionUserIds).toHaveBeenCalledExactlyOnceWith(session);
    expect(mocks.sql).toHaveBeenCalledWith(expect.arrayContaining([expect.stringContaining("collection = 'completions'")]),
      ["neon:neon-id", "firebase:neon-id", "neon:firebase-id", "firebase:firebase-id"]);
    expect(mocks.sql).toHaveBeenCalledWith(expect.arrayContaining([expect.stringContaining("difficulty")]),
      ["neon-id", "firebase-id"]);
  });

  it("returns empty reports and zero stats for an empty account", async () => {
    mocks.sql.mockResolvedValue([]);
    expect(await (await GET(request)).json()).toEqual({
      synced: true, gameId: "letterpress", reports: [],
      stats: { totalSolved: 0, bestScore: 0, totalFullPresses: 0 },
    });
  });

  it("rejects unsigned requests and reports database read errors", async () => {
    mocks.getServerSession.mockResolvedValueOnce(null);
    expect((await GET(request)).status).toBe(401);
    expect(mocks.sql).not.toHaveBeenCalled();
    mocks.sql.mockRejectedValue(new Error("read failed"));
    const response = await GET(request);
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ synced: false, reason: "db_error", reports: [] });
  });
});
