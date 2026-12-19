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
    const rows = (
      userIds.length === 1
        ? await sql`
            SELECT seed, mode, status, score, locked_tiles, updated_at
            FROM press_runs
            WHERE user_id = ${userIds[0]}
            ORDER BY updated_at DESC
            LIMIT 200
          `
        : await sql`
            SELECT seed, mode, status, score, locked_tiles, updated_at
            FROM press_runs
            WHERE user_id = ANY(${userIds})
            ORDER BY updated_at DESC
            LIMIT 200
          `
    ) as unknown as HubSummaryRunRow[];

    const normalized: PressRunSummaryInput[] = rows.map((r) => ({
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
    const bestScore = normalized.reduce((max, r) => Math.max(max, r.score), 0);
    const totalFullPresses = normalized.filter((r) => r.status === "full_press").length;

    return NextResponse.json({
      synced: true,
      gameId: "letterpress",
      reports,
      stats: {
        totalSolved: new Set(normalized.filter((r) => r.mode === "daily").map((r) => r.seed)).size,
        bestScore,
        totalFullPresses,
      },
    });
  } catch {
    return NextResponse.json(
      { synced: false, reason: "db_error", gameId: "letterpress", reports: [] },
      { status: 500 },
    );
  }
}
