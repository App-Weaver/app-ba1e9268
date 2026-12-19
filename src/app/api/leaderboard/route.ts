import { NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import {
  limitTopScoresPerPlayer,
  MAX_SCORES_PER_PLAYER,
  type LeaderboardEntry,
} from "@/lib/leaderboard";
import { ensurePressSchema } from "@/lib/schema";

export const dynamic = "force-dynamic";

// In-memory fallback used only when DATABASE_URL is not configured (e.g. local dev / offline E2E)
const memoryLeaderboard: LeaderboardEntry[] = [];
let memoryNextId = 1;

function sanitizePlayerName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/\s+/g, " ").trim().slice(0, 24);
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const scope = searchParams.get("scope") ?? "all";
  const seed = searchParams.get("seed")?.trim() ?? "";
  const rawVariant = searchParams.get("variant");
  const variant =
    rawVariant === "standard" || rawVariant === "impossible" ? rawVariant : null;

  try {
    const ready = await ensurePressSchema();
    const sql = getSql();

    if (ready && sql) {
      let rows: Record<string, unknown>[];
      if (scope === "daily" && seed) {
        rows = (await sql`
          WITH ranked AS (
            SELECT
              id,
              player_name,
              seed,
              mode,
              difficulty,
              medal,
              score,
              slides_used,
              par_slides,
              locked_tiles,
              intersections,
              created_at,
              ROW_NUMBER() OVER (
                PARTITION BY LOWER(TRIM(player_name))
                ORDER BY score DESC, slides_used ASC, created_at ASC, id ASC
              ) AS user_rank
            FROM leaderboard_entries
            WHERE mode = 'daily'
              AND seed = ${seed}
              AND (${variant}::text IS NULL
                OR (${variant} = 'impossible' AND difficulty = 'impossible')
                OR (${variant} = 'standard' AND difficulty <> 'impossible'))
          )
          SELECT
            id,
            player_name,
            seed,
            mode,
            difficulty,
            medal,
            score,
            slides_used,
            par_slides,
            locked_tiles,
            intersections,
            created_at
          FROM ranked
          WHERE user_rank <= ${MAX_SCORES_PER_PLAYER}
          ORDER BY score DESC, slides_used ASC, created_at ASC, id ASC
          LIMIT 50
        `) as Record<string, unknown>[];
      } else if (scope === "practice") {
        rows = (await sql`
          WITH ranked AS (
            SELECT
              id,
              player_name,
              seed,
              mode,
              difficulty,
              medal,
              score,
              slides_used,
              par_slides,
              locked_tiles,
              intersections,
              created_at,
              ROW_NUMBER() OVER (
                PARTITION BY LOWER(TRIM(player_name))
                ORDER BY score DESC, slides_used ASC, created_at ASC, id ASC
              ) AS user_rank
            FROM leaderboard_entries
            WHERE mode = 'practice'
              AND (${variant}::text IS NULL
                OR (${variant} = 'impossible' AND difficulty = 'impossible')
                OR (${variant} = 'standard' AND difficulty <> 'impossible'))
          )
          SELECT
            id,
            player_name,
            seed,
            mode,
            difficulty,
            medal,
            score,
            slides_used,
            par_slides,
            locked_tiles,
            intersections,
            created_at
          FROM ranked
          WHERE user_rank <= ${MAX_SCORES_PER_PLAYER}
          ORDER BY score DESC, slides_used ASC, created_at ASC, id ASC
          LIMIT 50
        `) as Record<string, unknown>[];
      } else {
        rows = (await sql`
          WITH ranked AS (
            SELECT
              id,
              player_name,
              seed,
              mode,
              difficulty,
              medal,
              score,
              slides_used,
              par_slides,
              locked_tiles,
              intersections,
              created_at,
              ROW_NUMBER() OVER (
                PARTITION BY LOWER(TRIM(player_name))
                ORDER BY score DESC, slides_used ASC, created_at ASC, id ASC
              ) AS user_rank
            FROM leaderboard_entries
            WHERE (${variant}::text IS NULL
              OR (${variant} = 'impossible' AND difficulty = 'impossible')
              OR (${variant} = 'standard' AND difficulty <> 'impossible'))
          )
          SELECT
            id,
            player_name,
            seed,
            mode,
            difficulty,
            medal,
            score,
            slides_used,
            par_slides,
            locked_tiles,
            intersections,
            created_at
          FROM ranked
          WHERE user_rank <= ${MAX_SCORES_PER_PLAYER}
          ORDER BY score DESC, slides_used ASC, created_at ASC, id ASC
          LIMIT 50
        `) as Record<string, unknown>[];
      }

      const entries: LeaderboardEntry[] = rows.map((row) => ({
        id: Number(row.id),
        playerName: String(row.player_name),
        seed: String(row.seed),
        mode: row.mode === "practice" ? "practice" : "daily",
        difficulty: String(row.difficulty ?? "standard"),
        medal:
          row.medal === "gold" || row.medal === "silver" || row.medal === "bronze"
            ? row.medal
            : "bronze",
        score: Number(row.score),
        slidesUsed: Number(row.slides_used),
        parSlides: Number(row.par_slides),
        lockedTiles: Number(row.locked_tiles),
        intersections: Number(row.intersections),
        createdAt:
          row.created_at instanceof Date
            ? row.created_at.toISOString()
            : String(row.created_at),
      }));

      return NextResponse.json({ ok: true, entries, storage: "database" });
    }
  } catch (err) {
    console.error("Failed to query leaderboard:", err);
  }

  // Fallback to in-memory store
  let filtered = memoryLeaderboard;
  if (scope === "daily" && seed) {
    filtered = filtered.filter((e) => e.mode === "daily" && e.seed === seed);
  } else if (scope === "practice") {
    filtered = filtered.filter((e) => e.mode === "practice");
  }
  if (variant === "impossible") {
    filtered = filtered.filter((e) => e.difficulty === "impossible");
  } else if (variant === "standard") {
    filtered = filtered.filter((e) => e.difficulty !== "impossible");
  }
  return NextResponse.json({
    ok: true,
    entries: limitTopScoresPerPlayer(filtered, MAX_SCORES_PER_PLAYER).slice(0, 50),
    storage: "memory",
  });
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, message: "Invalid JSON body." }, { status: 400 });
  }

  const playerName = sanitizePlayerName(body.playerName);
  if (playerName.length < 1) {
    return NextResponse.json(
      { ok: false, message: "Please enter a name (1–24 characters)." },
      { status: 400 },
    );
  }

  const seed = typeof body.seed === "string" ? body.seed.trim().slice(0, 64) : "";
  const mode = body.mode === "practice" ? "practice" : "daily";
  const difficulty =
    body.difficulty === "standard" ||
    body.difficulty === "impossible" ||
    body.difficulty === "apprentice" ||
    body.difficulty === "journeyman" ||
    body.difficulty === "master"
      ? body.difficulty
      : "standard";
  const medal =
    body.medal === "gold" || body.medal === "silver" || body.medal === "bronze"
      ? body.medal
      : "bronze";
  const score = Math.max(0, Math.min(50000, Math.round(Number(body.score) || 0)));
  const slidesUsed = Math.max(0, Math.min(500, Math.round(Number(body.slidesUsed) || 0)));
  const parSlides = Math.max(1, Math.min(100, Math.round(Number(body.parSlides) || 15)));
  const lockedTiles = Math.max(0, Math.min(25, Math.round(Number(body.lockedTiles) || 0)));
  const intersections = Math.max(0, Math.min(25, Math.round(Number(body.intersections) || 0)));

  if (!seed) {
    return NextResponse.json({ ok: false, message: "Missing puzzle seed." }, { status: 400 });
  }

  try {
    const ready = await ensurePressSchema();
    const sql = getSql();

    if (ready && sql) {
      const existingRows = (await sql`
        SELECT
          id,
          player_name,
          seed,
          mode,
          difficulty,
          medal,
          score,
          slides_used,
          par_slides,
          locked_tiles,
          intersections,
          created_at
        FROM leaderboard_entries
        WHERE LOWER(player_name) = LOWER(${playerName})
          AND seed = ${seed}
          AND mode = ${mode}
          AND difficulty = ${difficulty}
          AND score = ${score}
          AND slides_used = ${slidesUsed}
          AND par_slides = ${parSlides}
          AND locked_tiles = ${lockedTiles}
          AND intersections = ${intersections}
        ORDER BY created_at ASC
        LIMIT 1
      `) as Record<string, unknown>[];

      const existingRow = existingRows[0];
      if (existingRow) {
        const existingEntry: LeaderboardEntry = {
          id: Number(existingRow.id ?? 0),
          playerName: String(existingRow.player_name ?? playerName),
          seed: String(existingRow.seed ?? seed),
          mode: existingRow.mode === "practice" ? "practice" : "daily",
          difficulty: String(existingRow.difficulty ?? difficulty),
          medal:
            existingRow.medal === "gold" || existingRow.medal === "silver"
              ? existingRow.medal
              : "bronze",
          score: Number(existingRow.score ?? score),
          slidesUsed: Number(existingRow.slides_used ?? slidesUsed),
          parSlides: Number(existingRow.par_slides ?? parSlides),
          lockedTiles: Number(existingRow.locked_tiles ?? lockedTiles),
          intersections: Number(existingRow.intersections ?? intersections),
          createdAt:
            existingRow.created_at instanceof Date
              ? existingRow.created_at.toISOString()
              : String(existingRow.created_at ?? new Date().toISOString()),
        };
        return NextResponse.json(
          { ok: true, entry: existingEntry, duplicate: true, storage: "database" },
          { status: 200 },
        );
      }

      const inserted = (await sql`
        INSERT INTO leaderboard_entries (
          player_name,
          seed,
          mode,
          difficulty,
          medal,
          score,
          slides_used,
          par_slides,
          locked_tiles,
          intersections
        )
        VALUES (
          ${playerName},
          ${seed},
          ${mode},
          ${difficulty},
          ${medal},
          ${score},
          ${slidesUsed},
          ${parSlides},
          ${lockedTiles},
          ${intersections}
        )
        RETURNING id, created_at
      `) as Record<string, unknown>[];

      const row = inserted[0];
      const entry: LeaderboardEntry = {
        id: Number(row?.id ?? 0),
        playerName,
        seed,
        mode,
        difficulty,
        medal,
        score,
        slidesUsed,
        parSlides,
        lockedTiles,
        intersections,
        createdAt:
          row?.created_at instanceof Date
            ? row.created_at.toISOString()
            : new Date().toISOString(),
      };
      return NextResponse.json({ ok: true, entry, storage: "database" }, { status: 201 });
    }
  } catch (err) {
    console.error("Failed to insert leaderboard entry:", err);
  }

  const normalizedName = playerName.toLowerCase();
  const existingMem = memoryLeaderboard.find(
    (e) =>
      e.playerName.toLowerCase() === normalizedName &&
      e.seed === seed &&
      e.mode === mode &&
      e.difficulty === difficulty &&
      e.score === score &&
      e.slidesUsed === slidesUsed &&
      e.parSlides === parSlides &&
      e.lockedTiles === lockedTiles &&
      e.intersections === intersections,
  );
  if (existingMem) {
    return NextResponse.json(
      { ok: true, entry: existingMem, duplicate: true, storage: "memory" },
      { status: 200 },
    );
  }

  const entry: LeaderboardEntry = {
    id: memoryNextId++,
    playerName,
    seed,
    mode,
    difficulty,
    medal,
    score,
    slidesUsed,
    parSlides,
    lockedTiles,
    intersections,
    createdAt: new Date().toISOString(),
  };
  memoryLeaderboard.push(entry);
  return NextResponse.json({ ok: true, entry, storage: "memory" }, { status: 201 });
}
