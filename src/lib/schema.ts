import { getSql } from "@/lib/db";

let schemaInitialized = false;
let schemaInitPromise: Promise<boolean> | null = null;

export async function ensurePressSchema(): Promise<boolean> {
  const sql = getSql();
  if (!sql) return false;
  if (schemaInitialized) return true;
  if (schemaInitPromise) return schemaInitPromise;

  schemaInitPromise = (async () => {
    await sql`
      DO $$
      BEGIN
        PERFORM pg_advisory_xact_lock(7465737421);

        CREATE TABLE IF NOT EXISTS press_runs (
          id BIGSERIAL PRIMARY KEY,
          user_id TEXT NOT NULL,
          seed TEXT NOT NULL,
          mode TEXT NOT NULL CHECK (mode IN ('daily', 'practice')),
          difficulty TEXT NOT NULL DEFAULT 'standard' CHECK (difficulty IN ('standard', 'impossible')),
          status TEXT NOT NULL CHECK (status IN ('full_press', 'proof_sheet')),
          locked_tiles INTEGER NOT NULL,
          slides_remaining INTEGER NOT NULL,
          par_slides INTEGER NOT NULL,
          score INTEGER NOT NULL,
          intersections INTEGER NOT NULL DEFAULT 0,
          share_grid TEXT NOT NULL,
          stamped_words JSONB NOT NULL DEFAULT '[]'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (user_id, seed, mode, difficulty)
        );

        ALTER TABLE press_runs
        ADD COLUMN IF NOT EXISTS difficulty TEXT NOT NULL DEFAULT 'standard';

        ALTER TABLE press_runs
        DROP CONSTRAINT IF EXISTS press_runs_user_id_seed_mode_key;

        CREATE UNIQUE INDEX IF NOT EXISTS idx_press_runs_user_seed_mode_difficulty
        ON press_runs (user_id, seed, mode, difficulty);

        CREATE INDEX IF NOT EXISTS idx_press_runs_user_created
        ON press_runs (user_id, updated_at DESC);

        CREATE TABLE IF NOT EXISTS leaderboard_entries (
          id BIGSERIAL PRIMARY KEY,
          player_name TEXT NOT NULL,
          seed TEXT NOT NULL,
          mode TEXT NOT NULL CHECK (mode IN ('daily', 'practice')),
          difficulty TEXT NOT NULL DEFAULT 'journeyman',
          medal TEXT NOT NULL CHECK (medal IN ('gold', 'silver', 'bronze')),
          score INTEGER NOT NULL,
          slides_used INTEGER NOT NULL,
          par_slides INTEGER NOT NULL,
          locked_tiles INTEGER NOT NULL,
          intersections INTEGER NOT NULL DEFAULT 0,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE INDEX IF NOT EXISTS idx_leaderboard_seed_score
        ON leaderboard_entries (seed, score DESC, slides_used ASC);

        CREATE INDEX IF NOT EXISTS idx_leaderboard_global_score
        ON leaderboard_entries (score DESC, slides_used ASC);
      END
      $$;
    `;

    schemaInitialized = true;
    return true;
  })();

  try {
    return await schemaInitPromise;
  } catch (err) {
    schemaInitPromise = null;
    throw err;
  }
}
