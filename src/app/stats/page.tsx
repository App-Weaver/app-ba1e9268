import { StatsView, type CloudLedgerRun } from "@/components/StatsView";
import { getServerSession } from "@/lib/auth/server";
import { getSql } from "@/lib/db";
import { ensurePressSchema } from "@/lib/schema";

export default async function StatsPage() {
  const session = await getServerSession();
  const user = session?.user
    ? { name: session.user.name ?? "", email: session.user.email ?? "" }
    : null;

  let cloudRuns: CloudLedgerRun[] = [];
  let dbConfigured = false;

  if (session?.user?.id) {
    const sql = getSql();
    if (sql) {
      dbConfigured = true;
      try {
        await ensurePressSchema();
        cloudRuns = (await sql`
          SELECT id, seed, mode, difficulty, status, locked_tiles, slides_remaining, par_slides,
                 score, intersections, share_grid, updated_at
          FROM press_runs
          WHERE user_id = ${session.user.id}
          ORDER BY updated_at DESC
          LIMIT 30
        `) as unknown as CloudLedgerRun[];
      } catch {
        cloudRuns = [];
      }
    }
  }

  return (
    <StatsView
      isSignedIn={Boolean(user)}
      user={user}
      cloudRuns={cloudRuns}
      dbConfigured={dbConfigured}
    />
  );
}
