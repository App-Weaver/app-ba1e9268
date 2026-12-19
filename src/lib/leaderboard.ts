export const MAX_SCORES_PER_PLAYER = 3;

export interface LeaderboardEntry {
  id: number;
  playerName: string;
  seed: string;
  mode: "daily" | "practice";
  difficulty: string;
  medal: "gold" | "silver" | "bronze";
  score: number;
  slidesUsed: number;
  parSlides: number;
  lockedTiles: number;
  intersections: number;
  createdAt: string;
}

export function sortLeaderboardEntries(entries: LeaderboardEntry[]): LeaderboardEntry[] {
  return [...entries].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.slidesUsed !== b.slidesUsed) return a.slidesUsed - b.slidesUsed;
    const createdCmp = a.createdAt.localeCompare(b.createdAt);
    if (createdCmp !== 0) return createdCmp;
    return a.id - b.id;
  });
}

export function limitTopScoresPerPlayer(
  entries: LeaderboardEntry[],
  maxPerPlayer = MAX_SCORES_PER_PLAYER,
): LeaderboardEntry[] {
  const sorted = sortLeaderboardEntries(entries);
  const counts = new Map<string, number>();
  const limited: LeaderboardEntry[] = [];

  for (const entry of sorted) {
    const key = entry.playerName.trim().toLowerCase();
    const count = counts.get(key) ?? 0;
    if (count < maxPerPlayer) {
      counts.set(key, count + 1);
      limited.push(entry);
    }
  }

  return limited;
}
