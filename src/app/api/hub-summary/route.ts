import { NextResponse } from "next/server";
import { getServerSession, getSessionUserIds } from "@/lib/auth/server";
import { getSql } from "@/lib/db";
import type { GameVariant } from "@/engine/types";
import { buildDailyReportsFromRuns, type PressRunSummaryInput } from "@/lib/hub-progress";
import { parseProgressMutation } from "@/lib/progress";
import { ensureProgressSchema } from "@/lib/progress-store";
import { ensurePressSchema } from "@/lib/schema";

interface HubSummaryRunRow {
  seed: string;
  mode: string;
  difficulty: GameVariant;
  status: string;
  score: number;
  locked_tiles: number;
  updated_at: string | Date;
}

export async function GET(request: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const sql = getSql();
  if (!sql) {
    return NextResponse.json({
      synced: false,
      reason: "db_unconfigured",
      gameId: "letterpress",
      reports: [],
    });
  }

  const url = new URL(request.url);
  const rawDays = Number.parseInt(url.searchParams.get("days") ?? "14", 10);
  const days = Number.isFinite(rawDays) ? Math.max(1, Math.min(60, rawDays)) : 14;

  try {
    await Promise.all([ensurePressSchema(), ensureProgressSchema(sql)]);
    const userIds = getSessionUserIds(session);
    const owners = userIds.flatMap((id) => [`neon:${id}`, `firebase:${id}`]);
    const [completionRows, rows] = await Promise.all([
      sql`
        SELECT value
        FROM letterpress_progress_items
        WHERE owner = ANY(${owners}) AND collection = 'completions'
      `,
      sql`
        SELECT seed, mode, difficulty, status, score, locked_tiles, updated_at
        FROM press_runs
        WHERE user_id = ANY(${userIds})
      `,
    ]);

    const completions = completionRows.flatMap(({ value }) => {
      const mutation = parseProgressMutation({ type: "completion", summary: value });
      if (mutation?.type !== "completion") return [];
      const { seed, mode, variant, status, score, lockedTiles, completedAt } = mutation.summary;
      return [{ seed, mode, variant, status, score, lockedTiles, updatedAt: completedAt }];
    });
    const pressRuns: PressRunSummaryInput[] = (rows as HubSummaryRunRow[]).map((r) => ({
      seed: String(r.seed),
      mode: String(r.mode),
      variant: r.difficulty,
      status: String(r.status),
      score: Number(r.score) || 0,
      lockedTiles: Number(r.locked_tiles) || 0,
      updatedAt:
        r.updated_at instanceof Date
          ? r.updated_at.toISOString()
          : String(r.updated_at),
    }));

    const dailyCompletions = completions.filter((run) => run.mode === "daily");
    const durableDailyKeys = new Set(dailyCompletions.map((run) => `${run.seed}:${run.variant}`));
    const fallbackRuns = pressRuns.filter((run) =>
      run.mode === "daily" && !durableDailyKeys.has(`${run.seed}:${run.variant ?? "standard"}`));
    const reports = buildDailyReportsFromRuns([...dailyCompletions, ...fallbackRuns], { days });

    const solvedDates = new Set<string>();
    const fullPresses = new Set<string>();
    let bestScore: number | undefined;
    for (const runs of [completions, pressRuns]) {
      for (const run of runs) {
        if (run.mode === "daily") solvedDates.add(run.seed);
        if (run.status === "full_press") fullPresses.add(`${run.seed}:${run.mode}:${run.variant ?? "standard"}`);
        bestScore = Math.max(bestScore ?? run.score, run.score);
      }
    }

    return NextResponse.json({
      synced: true,
      gameId: "letterpress",
      reports,
      stats: {
        totalSolved: solvedDates.size,
        bestScore: bestScore ?? 0,
        totalFullPresses: fullPresses.size,
      },
    });
  } catch {
    return NextResponse.json(
      { synced: false, reason: "db_error", gameId: "letterpress", reports: [] },
      { status: 500 },
    );
  }
}
