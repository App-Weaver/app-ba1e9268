import { describe, expect, it } from "vitest";
import { limitTopScoresPerPlayer, type LeaderboardEntry } from "@/lib/leaderboard";

function makeEntry(overrides: Partial<LeaderboardEntry> & { id: number; playerName: string; score: number }): LeaderboardEntry {
  return {
    seed: "2026-12-19",
    mode: "daily",
    difficulty: "standard",
    medal: "gold",
    slidesUsed: 10,
    parSlides: 15,
    lockedTiles: 25,
    intersections: 4,
    createdAt: `2026-12-19T00:00:0${overrides.id}Z`,
    ...overrides,
  };
}

describe("limitTopScoresPerPlayer", () => {
  it("keeps only the top 3 scores per user (case-insensitive) and preserves ranking", () => {
    const entries: LeaderboardEntry[] = [
      makeEntry({ id: 1, playerName: "Alice", score: 1200 }),
      makeEntry({ id: 2, playerName: "alice", score: 1800 }),
      makeEntry({ id: 3, playerName: "ALICE", score: 1500 }),
      makeEntry({ id: 4, playerName: "Alice ", score: 2100 }),
      makeEntry({ id: 5, playerName: "Alice", score: 900 }),
      makeEntry({ id: 6, playerName: "Bob", score: 1600 }),
      makeEntry({ id: 7, playerName: "Bob", score: 1400 }),
      makeEntry({ id: 8, playerName: "Bob", score: 1300 }),
      makeEntry({ id: 9, playerName: "Bob", score: 1100 }),
    ];

    const result = limitTopScoresPerPlayer(entries);

    const aliceEntries = result.filter((e) => e.playerName.trim().toLowerCase() === "alice");
    const bobEntries = result.filter((e) => e.playerName.trim().toLowerCase() === "bob");

    expect(aliceEntries.map((e) => e.score)).toEqual([2100, 1800, 1500]);
    expect(bobEntries.map((e) => e.score)).toEqual([1600, 1400, 1300]);
    expect(result.map((e) => e.score)).toEqual([2100, 1800, 1600, 1500, 1400, 1300]);
  });

  it("breaks score ties by fewest slidesUsed then earliest createdAt", () => {
    const entries: LeaderboardEntry[] = [
      makeEntry({ id: 1, playerName: "Gutenberg", score: 2000, slidesUsed: 12, createdAt: "2026-12-19T00:01:00Z" }),
      makeEntry({ id: 2, playerName: "Gutenberg", score: 2000, slidesUsed: 8, createdAt: "2026-12-19T00:02:00Z" }),
      makeEntry({ id: 3, playerName: "Gutenberg", score: 2000, slidesUsed: 10, createdAt: "2026-12-19T00:03:00Z" }),
      makeEntry({ id: 4, playerName: "Gutenberg", score: 2000, slidesUsed: 10, createdAt: "2026-12-19T00:00:30Z" }),
    ];

    const result = limitTopScoresPerPlayer(entries);
    expect(result.map((e) => e.id)).toEqual([2, 4, 3]);
  });
});
