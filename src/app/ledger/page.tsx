import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Award, CheckCircle2, Flame, Layers } from "lucide-react";
import { SignOutButton } from "@/components/sign-out-button";
import { getServerSession } from "@/lib/auth/server";
import { getSql } from "@/lib/db";
import {
  EMPTY_META_STATS,
  getClosestMilestone,
  getCurrentTier,
  type PressMetaStats,
} from "@/lib/mastery";
import { ensurePressSchema } from "@/lib/schema";

interface LedgerRun {
  id: number;
  seed: string;
  mode: "daily" | "practice";
  status: "full_press" | "proof_sheet";
  locked_tiles: number;
  slides_remaining: number;
  par_slides: number;
  score: number;
  intersections: number;
  share_grid: string;
  updated_at: string;
}

export default async function LedgerPage() {
  const session = await getServerSession();
  if (!session) {
    redirect("/auth?redirect=/ledger");
  }

  const sql = getSql();
  let runs: LedgerRun[] = [];
  let dbConfigured = false;

  if (sql) {
    dbConfigured = true;
    try {
      await ensurePressSchema();
      runs = (await sql`
        SELECT id, seed, mode, status, locked_tiles, slides_remaining, par_slides,
               score, intersections, share_grid, updated_at
        FROM press_runs
        WHERE user_id = ${session.user.id}
        ORDER BY updated_at DESC
        LIMIT 30
      `) as unknown as LedgerRun[];
    } catch {
      runs = [];
    }
  }

  const dailySeeds = runs.filter((r) => r.mode === "daily").map((r) => r.seed);
  const stats: PressMetaStats = runs.length
    ? {
        ...EMPTY_META_STATS,
        totalRuns: runs.length,
        totalDailiesCompleted: new Set(dailySeeds).size,
        totalFullPresses: runs.filter((r) => r.status === "full_press").length,
        totalTilesLocked: runs.reduce((sum, r) => sum + Number(r.locked_tiles || 0), 0),
        totalIntersections: runs.reduce((sum, r) => sum + Number(r.intersections || 0), 0),
        bestScore: runs.reduce((max, r) => Math.max(max, Number(r.score || 0)), 0),
        completedDailySeeds: Array.from(new Set(dailySeeds)),
      }
    : EMPTY_META_STATS;

  const tier = getCurrentTier(stats);
  const milestone = getClosestMilestone(stats);

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 py-5">
      <header className="flex items-center justify-between border-b border-[#d6c9b8] pb-3">
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-[#2c2520] transition hover:bg-[#ebe2d5] active:scale-95"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Press
        </Link>
        <div className="flex items-center gap-2">
          <span className="max-w-[140px] truncate text-xs text-[#6e6053]">
            {session.user.name || session.user.email}
          </span>
          <SignOutButton className="min-h-[36px] rounded-lg border border-[#cbbca8] bg-[#faf5ec] px-3 py-1 text-xs font-semibold text-[#2c2520] transition hover:bg-[#efe6d8] active:scale-95" />
        </div>
      </header>

      <section className="rounded-2xl border border-[#d6c9b8] bg-[#faf5ec] p-4 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold tracking-widest text-[#8c6b4f] uppercase">
              Compositor Rank
            </p>
            <h1 className="text-xl font-bold text-[#241e19]">{tier.title}</h1>
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#9e3b24]/10 text-[#9e3b24]">
            <Award className="h-6 w-6" />
          </div>
        </div>

        <div className="mt-3 rounded-xl bg-[#f1e8da] p-3">
          <div className="flex items-center justify-between text-xs font-medium text-[#4e4237]">
            <span>{milestone.label}</span>
            <span>{milestone.percent}%</span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#dfd3c2]">
            <div
              className="h-full rounded-full bg-[#9e3b24] transition-all duration-500"
              style={{ width: `${Math.max(4, milestone.percent)}%` }}
            />
          </div>
          <p className="mt-1.5 text-[11px] text-[#6e6053]">{milestone.remainingText}</p>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl border border-[#e3d7c5] bg-white/70 p-2.5">
            <div className="flex items-center justify-center gap-1 text-[#9e3b24]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span className="text-base font-bold text-[#241e19]">{stats.totalDailiesCompleted}</span>
            </div>
            <p className="text-[10px] font-medium tracking-wide text-[#756556] uppercase">
              Check-ins
            </p>
          </div>
          <div className="rounded-xl border border-[#e3d7c5] bg-white/70 p-2.5">
            <div className="flex items-center justify-center gap-1 text-[#b87b22]">
              <Flame className="h-3.5 w-3.5" />
              <span className="text-base font-bold text-[#241e19]">{stats.totalFullPresses}</span>
            </div>
            <p className="text-[10px] font-medium tracking-wide text-[#756556] uppercase">
              Full Press
            </p>
          </div>
          <div className="rounded-xl border border-[#e3d7c5] bg-white/70 p-2.5">
            <div className="flex items-center justify-center gap-1 text-[#b87b22]">
              <Layers className="h-3.5 w-3.5" />
              <span className="text-base font-bold text-[#241e19]">{stats.totalIntersections}</span>
            </div>
            <p className="text-[10px] font-medium tracking-wide text-[#756556] uppercase">
              Brass Cross
            </p>
          </div>
        </div>
      </section>

      <section className="flex flex-1 flex-col gap-2.5">
        <h2 className="text-xs font-semibold tracking-widest text-[#756556] uppercase">
          Synced Proof Sheets
        </h2>

        {!dbConfigured ? (
          <p className="rounded-xl border border-[#d6c9b8] bg-[#faf5ec] p-4 text-sm text-[#6e6053]">
            Cloud ledger database is not configured yet. Your local progress is still saved on this device.
          </p>
        ) : runs.length === 0 ? (
          <p className="rounded-xl border border-[#d6c9b8] bg-[#faf5ec] p-4 text-sm text-[#6e6053]">
            Complete a Daily Press or Practice board while signed in to archive your proof sheets here.
          </p>
        ) : (
          <div className="flex flex-col gap-2.5">
            {runs.map((run) => (
              <article
                key={run.id}
                className="flex items-center justify-between rounded-xl border border-[#d6c9b8] bg-[#faf5ec] p-3 shadow-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-[#241e19]">
                      {run.mode === "daily" ? `Daily ${run.seed}` : `Practice #${run.seed}`}
                    </span>
                    {run.status === "full_press" && (
                      <span className="rounded-full bg-[#b87b22]/15 px-2 py-0.5 text-[10px] font-bold text-[#8a5810]">
                        FULL PRESS
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-[#6e6053]">
                    {run.locked_tiles}/25 locked · {run.slides_remaining}/{run.par_slides} slides left ·{" "}
                    <strong className="text-[#241e19]">{run.score} pts</strong>
                  </p>
                </div>
                <pre className="font-mono text-[10px] leading-[1.15] select-none">
                  {run.share_grid}
                </pre>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
