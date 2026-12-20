import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import type { GameProgressMetrics, GameProgressReport } from "@/lib/hub-bridge";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 6;
const MAX_DAYS = 60;
const MAX_REPORTS = MAX_DAYS * 4;
const TTL_MINUTES = 10;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CODE_RE = /^[A-Z0-9]{6}$/;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_POSTS = 10;
const RATE_MAX_CLAIMS = 15;

const postAttemptsByIp = new Map<string, number[]>();
const claimAttemptsByIp = new Map<string, number[]>();

function isRateLimited(
  req: NextRequest,
  bucket: Map<string, number[]>,
  maxAttempts: number,
): boolean {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    "unknown";
  const now = Date.now();
  const cutoff = now - RATE_WINDOW_MS;
  const recent = (bucket.get(ip) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= maxAttempts) {
    bucket.set(ip, recent);
    return true;
  }
  recent.push(now);
  bucket.set(ip, recent);
  if (bucket.size > 2000) {
    for (const [k, v] of bucket.entries()) {
      if (v.every((ts) => ts <= cutoff)) bucket.delete(k);
    }
  }
  return false;
}

let transferSchemaReady = false;
let transferSchemaPromise: Promise<boolean> | null = null;

async function ensureTransferSchema(): Promise<boolean> {
  const sql = getSql();
  if (!sql) return false;
  if (transferSchemaReady) return true;
  if (transferSchemaPromise) return transferSchemaPromise;

  transferSchemaPromise = (async () => {
    await sql`
      CREATE TABLE IF NOT EXISTS hub_transfer_codes (
        code TEXT PRIMARY KEY,
        reports_json JSONB NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS idx_hub_transfer_codes_expires_at
      ON hub_transfer_codes (expires_at)
    `;
    transferSchemaReady = true;
    return true;
  })().catch((err) => {
    transferSchemaPromise = null;
    throw err;
  });

  return transferSchemaPromise;
}

function generateTransferCode(): string {
  const bytes = randomBytes(CODE_LENGTH);
  let out = "";
  for (let i = 0; i < CODE_LENGTH; i++) {
    out += CODE_ALPHABET[bytes[i]! % CODE_ALPHABET.length];
  }
  return out;
}

function sanitizeMetrics(raw: unknown): GameProgressMetrics | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  const metrics: GameProgressMetrics = {};
  if (typeof obj.solveSeconds === "number" && Number.isFinite(obj.solveSeconds) && obj.solveSeconds >= 0) {
    metrics.solveSeconds = Math.round(obj.solveSeconds);
  }
  if (typeof obj.score === "number" && Number.isFinite(obj.score)) {
    metrics.score = Math.round(obj.score);
  }
  if (typeof obj.hintsUsed === "number" && Number.isFinite(obj.hintsUsed) && obj.hintsUsed >= 0) {
    metrics.hintsUsed = Math.round(obj.hintsUsed);
  }
  if (typeof obj.moves === "number" && Number.isFinite(obj.moves) && obj.moves >= 0) {
    metrics.moves = Math.round(obj.moves);
  }
  if (typeof obj.medal === "string" && obj.medal.trim().length > 0) {
    metrics.medal = obj.medal.trim().slice(0, 64);
  }
  return Object.keys(metrics).length > 0 ? metrics : undefined;
}

function sanitizeReport(raw: unknown): GameProgressReport | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const date = typeof obj.date === "string" ? obj.date.trim() : "";
  if (!DATE_RE.test(date)) return null;
  const status = obj.status;
  if (status !== "unplayed" && status !== "in-progress" && status !== "solved") return null;
  const puzzleId = typeof obj.puzzleId === "string" ? obj.puzzleId.trim().slice(0, 64) : undefined;
  const summaryNote =
    typeof obj.summaryNote === "string" && obj.summaryNote.trim().length > 0
      ? obj.summaryNote.trim().slice(0, 64)
      : undefined;
  const metrics = sanitizeMetrics(obj.metrics);
  const updatedAt =
    typeof obj.updatedAt === "string" && !Number.isNaN(Date.parse(obj.updatedAt))
      ? new Date(obj.updatedAt).toISOString()
      : new Date().toISOString();

  return {
    date,
    status,
    ...(puzzleId ? { puzzleId } : {}),
    ...(summaryNote ? { summaryNote } : {}),
    ...(metrics ? { metrics } : {}),
    updatedAt,
  };
}

export async function POST(req: NextRequest) {
  if (isRateLimited(req, postAttemptsByIp, RATE_MAX_POSTS)) {
    return NextResponse.json(
      { ok: false, reason: "rate_limited" },
      { status: 429, headers: { "Retry-After": "600" } },
    );
  }

  const sql = getSql();
  if (!sql) {
    return NextResponse.json(
      { ok: false, reason: "no_database" },
      { status: 503 },
    );
  }

  let body: { reports?: unknown };
  try {
    body = (await req.json()) as { reports?: unknown };
  } catch {
    return NextResponse.json({ ok: false, reason: "invalid_json" }, { status: 400 });
  }

  if (!Array.isArray(body.reports)) {
    return NextResponse.json({ ok: false, reason: "missing_reports" }, { status: 400 });
  }

  const byPuzzle = new Map<string, GameProgressReport>();
  for (const raw of body.reports) {
    const report = sanitizeReport(raw);
    if (!report) continue;
    const key = `${report.date}:${report.puzzleId ?? ""}`;
    const previous = byPuzzle.get(key);
    if (!previous || report.updatedAt > previous.updatedAt) byPuzzle.set(key, report);
  }
  const validReports = [...byPuzzle.values()];
  const recentDates = new Set([...new Set(validReports.map((report) => report.date))]
    .sort((a, b) => b.localeCompare(a))
    .slice(0, MAX_DAYS));
  const recentReports = validReports.filter((report) => recentDates.has(report.date));
  const reports = recentReports.length > MAX_REPORTS
    ? recentReports.sort((a, b) => b.date.localeCompare(a.date)).slice(0, MAX_REPORTS)
    : recentReports;

  if (reports.length === 0) {
    return NextResponse.json({ ok: false, reason: "empty_reports" }, { status: 400 });
  }

  try {
    await ensureTransferSchema();
    await sql`DELETE FROM hub_transfer_codes WHERE expires_at <= NOW()`;

    const expiresAt = new Date(Date.now() + TTL_MINUTES * 60 * 1000);
    const reportsJson = JSON.stringify(reports);

    for (let attempt = 0; attempt < 5; attempt++) {
      const code = generateTransferCode();
      const inserted = (await sql`
        INSERT INTO hub_transfer_codes (code, reports_json, expires_at)
        VALUES (${code}, ${reportsJson}::jsonb, ${expiresAt.toISOString()}::timestamptz)
        ON CONFLICT (code) DO NOTHING
        RETURNING code
      `) as unknown as Array<{ code?: string }>;

      if (inserted.length > 0) {
        return NextResponse.json({
          ok: true,
          gameId: "letterpress",
          code,
          count: reports.length,
          expiresAt: expiresAt.toISOString(),
          deepLink: `com.bwencke.margin://claim?game=letterpress&code=${code}`,
        });
      }
    }

    return NextResponse.json({ ok: false, reason: "code_collision" }, { status: 503 });
  } catch {
    return NextResponse.json({ ok: false, reason: "db_error" }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  if (isRateLimited(req, claimAttemptsByIp, RATE_MAX_CLAIMS)) {
    return NextResponse.json(
      { claimed: false, reason: "rate_limited", reports: [] },
      { status: 429, headers: { "Retry-After": "600" } },
    );
  }

  const sql = getSql();
  if (!sql) {
    return NextResponse.json(
      { claimed: false, reason: "no_database", reports: [] },
      { status: 503 },
    );
  }

  const rawCode = (req.nextUrl.searchParams.get("code") ?? "").trim().toUpperCase();
  if (!CODE_RE.test(rawCode)) {
    return NextResponse.json(
      { claimed: false, reason: "invalid_code", reports: [] },
      { status: 400 },
    );
  }

  try {
    await ensureTransferSchema();
    const rows = (await sql`
      DELETE FROM hub_transfer_codes
      WHERE code = ${rawCode}
        AND expires_at > NOW()
      RETURNING reports_json
    `) as unknown as Array<{ reports_json?: unknown }>;

    if (rows.length === 0) {
      return NextResponse.json(
        { claimed: false, reason: "invalid_or_expired", reports: [] },
        { status: 404 },
      );
    }

    const rawReports = rows[0]?.reports_json;
    const reports = Array.isArray(rawReports) ? rawReports : [];

    return NextResponse.json({
      claimed: true,
      gameId: "letterpress",
      reports,
    });
  } catch {
    return NextResponse.json(
      { claimed: false, reason: "db_error", reports: [] },
      { status: 500 },
    );
  }
}
