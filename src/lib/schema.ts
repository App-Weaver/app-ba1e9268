import { getSql } from "@/lib/db";

let schemaInitialized = false;

export async function ensurePressSchema(): Promise<boolean> {
  const sql = getSql();
  if (!sql) return false;
  if (schemaInitialized) return true;

  await sql`
    CREATE TABLE IF NOT EXISTS press_runs (
      id BIGSERIAL PRIMARY KEY,
      user_id TEXT NOT NULL,
      seed TEXT NOT NULL,
      mode TEXT NOT NULL CHECK (mode IN ('daily', 'practice')),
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
      UNIQUE (user_id, seed, mode)
    )
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_press_runs_user_created
    ON press_runs (user_id, updated_at DESC)
  `;

  schemaInitialized = true;
  return true;
}
