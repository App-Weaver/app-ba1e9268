import { NextResponse } from "next/server";
import { getServerSession, getSessionUserIds } from "@/lib/auth/server";
import { getSql } from "@/lib/db";
import { EMPTY_META_STATS, type PressMetaStats } from "@/lib/mastery";
import { ensurePressSchema } from "@/lib/schema";

interface RunRow {
  id: number;
  seed: string;
  mode: "daily" | "practice";
  difficulty: "standard" | "impossible";
  status: "full_press" | "proof_sheet";
  locked_tiles: number;
  slides_remaining: number;
  par_slides: number;
  score: number;
  intersections: number;
  share_grid: string;
  stamped_words: string[];
  updated_at: string;
}

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Sign in to sync your Press Ledger." }, { status: 401 });
  }

  const sql = getSql();
  if (!sql) {
    return NextResponse.json({ runs: [], stats: EMPTY_META_STATS, dbConfigured: false });
  }

  try {
    await ensurePressSchema();
    const userIds = getSessionUserIds(session);
    const rawRows = (
      userIds.length === 1
        ? await sql`
            SELECT id, seed, mode, difficulty, status, locked_tiles, slides_remaining, par_slides,
                   score, intersections, share_grid, stamped_words, updated_at
            FROM press_runs
            WHERE user_id = ${userIds[0]}
            ORDER BY updated_at DESC
            LIMIT 40
          `
        : await sql`
            SELECT id, seed, mode, difficulty, status, locked_tiles, slides_remaining, par_slides,
                   score, intersections, share_grid, stamped_words, updated_at
            FROM press_runs
            WHERE user_id = ANY(${userIds})
            ORDER BY updated_at DESC
            LIMIT 80
          `
    ) as unknown as RunRow[];

    const deduped = new Map<string, RunRow>();
    for (const row of rawRows) {
      const key = `${row.seed}:${row.mode}:${row.difficulty}`;
      const existing = deduped.get(key);
      if (
        !existing ||
        (row.status === "full_press" && existing.status !== "full_press") ||
        (row.status === existing.status && Number(row.score || 0) > Number(existing.score || 0))
      ) {
        deduped.set(key, row);
      }
    }
    const rows = Array.from(deduped.values()).slice(0, 40);

    const completedDailySeeds = rows
      .filter((r) => r.mode === "daily")
      .map((r) => r.seed);

    const stats: PressMetaStats = {
      ...EMPTY_META_STATS,
      totalRuns: rows.length,
      totalDailiesCompleted: new Set(completedDailySeeds).size,
      totalFullPresses: rows.filter((r) => r.status === "full_press").length,
      totalTilesLocked: rows.reduce((sum, r) => sum + Number(r.locked_tiles || 0), 0),
      totalIntersections: rows.reduce((sum, r) => sum + Number(r.intersections || 0), 0),
      bestScore: rows.reduce((max, r) => Math.max(max, Number(r.score || 0)), 0),
      completedDailySeeds: Array.from(new Set(completedDailySeeds)),
    };

    return NextResponse.json({ runs: rows, stats, dbConfigured: true });
  } catch {
    return NextResponse.json({ error: "Could not load Press Ledger." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Sign in to save runs to your Press Ledger." }, { status: 401 });
  }

  const sql = getSql();
  if (!sql) {
    return NextResponse.json({ saved: false, reason: "Database not configured." }, { status: 200 });
  }

  const body = (await request.json().catch(() => null)) as {
    seed?: unknown;
    mode?: unknown;
    difficulty?: unknown;
    status?: unknown;
    lockedTiles?: unknown;
    slidesRemaining?: unknown;
    parSlides?: unknown;
    score?: unknown;
    intersections?: unknown;
    shareGrid?: unknown;
    stampedWords?: unknown;
  } | null;

  if (
    !body ||
    typeof body.seed !== "string" ||
    body.seed.length === 0 ||
    body.seed.length > 64 ||
    (body.mode !== "daily" && body.mode !== "practice") ||
    (body.status !== "full_press" && body.status !== "proof_sheet") ||
    typeof body.lockedTiles !== "number" ||
    typeof body.slidesRemaining !== "number" ||
    typeof body.parSlides !== "number" ||
    typeof body.score !== "number" ||
    typeof body.intersections !== "number" ||
    typeof body.shareGrid !== "string"
  ) {
    return NextResponse.json({ error: "Invalid run payload." }, { status: 400 });
  }

  const difficulty = body.difficulty === "impossible" ? "impossible" : "standard";

  const words = Array.isArray(body.stampedWords)
    ? body.stampedWords.filter((w): w is string => typeof w === "string").slice(0, 30)
    : [];

  try {
    await ensurePressSchema();
    await sql`
      INSERT INTO press_runs (
        user_id, seed, mode, difficulty, status, locked_tiles, slides_remaining,
        par_slides, score, intersections, share_grid, stamped_words, updated_at
      )
      VALUES (
        ${session.user.id},
        ${body.seed},
        ${body.mode},
        ${difficulty},
        ${body.status},
        ${Math.max(0, Math.min(25, Math.round(body.lockedTiles)))},
        ${Math.max(0, Math.min(99, Math.round(body.slidesRemaining)))},
        ${Math.max(1, Math.min(99, Math.round(body.parSlides)))},
        ${Math.max(0, Math.round(body.score))},
        ${Math.max(0, Math.round(body.intersections))},
        ${body.shareGrid.slice(0, 120)},
        ${JSON.stringify(words)}::jsonb,
        NOW()
      )
      ON CONFLICT (user_id, seed, mode, difficulty) DO UPDATE SET
        status = CASE
          WHEN EXCLUDED.status = 'full_press' THEN 'full_press'
          ELSE press_runs.status
        END,
        locked_tiles = GREATEST(press_runs.locked_tiles, EXCLUDED.locked_tiles),
        slides_remaining = CASE
          WHEN EXCLUDED.score >= press_runs.score THEN EXCLUDED.slides_remaining
          ELSE press_runs.slides_remaining
        END,
        score = GREATEST(press_runs.score, EXCLUDED.score),
        intersections = GREATEST(press_runs.intersections, EXCLUDED.intersections),
        share_grid = CASE
          WHEN EXCLUDED.score >= press_runs.score THEN EXCLUDED.share_grid
          ELSE press_runs.share_grid
        END,
        stamped_words = CASE
          WHEN EXCLUDED.score >= press_runs.score THEN EXCLUDED.stamped_words
          ELSE press_runs.stamped_words
        END,
        updated_at = NOW()
    `;

    return NextResponse.json({ saved: true });
  } catch {
    return NextResponse.json({ error: "Could not save run." }, { status: 500 });
  }
}
