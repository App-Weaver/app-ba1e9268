import { NextResponse } from "next/server";
import { getServerSession, getSessionUserIds } from "@/lib/auth/server";
import { getSql } from "@/lib/db";
import { buildDailyReportsFromRuns, type PressRunSummaryInput } from "@/lib/hub-progress";
import { ensurePressSchema } from "@/lib/schema";

interface HubSummaryRunRow {
  seed: string;
  mode: string;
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
    await ensurePressSchema();
    const userIds = getSessionUserIds(session);
    const [rows, aggRows] = await Promise.all([
      (userIds.length === 1
        ? sql`
            SELECT seed, mode, status, score, locked_tiles, updated_at
            FROM press_runs
            WHERE user_id = ${userIds[0]}
              AND mode = 'daily'
            ORDER BY updated_at DESC
            LIMIT 200
          `
        : sql`
            SELECT seed, mode, status, score, locked_tiles, updated_at
            FROM press_runs
            WHERE user_id = ANY(${userIds})
              AND mode = 'daily'
            ORDER BY updated_at DESC
            LIMIT 400
          `) as Promise<unknown>,
      (userIds.length === 1
        ? sql`
            SELECT
              COUNT(DISTINCT CASE WHEN mode = 'daily' THEN seed END) AS total_solved,
              COALESCE(MAX(score), 0) AS best_score,
              COUNT(DISTINCT CASE WHEN status = 'full_press' THEN seed || ':' || mode || ':' || difficulty END) AS total_full_presses
            FROM press_runs
            WHERE user_id = ${userIds[0]}
          `
        : sql`
            SELECT
              COUNT(DISTINCT CASE WHEN mode = 'daily' THEN seed END) AS total_solved,
              COALESCE(MAX(score), 0) AS best_score,
              COUNT(DISTINCT CASE WHEN status = 'full_press' THEN seed || ':' || mode || ':' || difficulty END) AS total_full_presses
            FROM press_runs
            WHERE user_id = ANY(${userIds})
          `) as Promise<unknown>,
    ]);

    const normalized: PressRunSummaryInput[] = (rows as HubSummaryRunRow[]).map((r) => ({
      seed: String(r.seed),
      mode: String(r.mode),
      status: String(r.status),
      score: Number(r.score) || 0,
      lockedTiles: Number(r.locked_tiles) || 0,
      updatedAt:
        r.updated_at instanceof Date
          ? r.updated_at.toISOString()
          : String(r.updated_at),
    }));

    const reports = buildDailyReportsFromRuns(normalized, { days });
    const agg = (aggRows as Array<{ total_solved?: unknown; best_score?: unknown; total_full_presses?: unknown }>)[0];

    return NextResponse.json({
      synced: true,
      gameId: "letterpress",
      reports,
      stats: {
        totalSolved: Number(agg?.total_solved) || 0,
        bestScore: Number(agg?.best_score) || 0,
        totalFullPresses: Number(agg?.total_full_presses) || 0,
      },
    });
  } catch {
    return NextResponse.json(
      { synced: false, reason: "db_error", gameId: "letterpress", reports: [] },
      { status: 500 },
    );
  }
}
