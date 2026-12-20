import type { NeonQueryFunction } from "@neondatabase/serverless";
import type { ProgressCollection, ProgressMutation } from "@/lib/progress";

type Sql = NeonQueryFunction<false, false>;

let schemaReady: Promise<unknown> | undefined;

export function ensureProgressSchema(sql: Sql) {
  return schemaReady ??= sql`
    DO $$
    BEGIN
      PERFORM pg_advisory_xact_lock(7465737422);

      CREATE TABLE IF NOT EXISTS letterpress_progress_items (
        id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        owner TEXT NOT NULL,
        collection TEXT NOT NULL CHECK (collection IN ('checkpoints', 'recoveries', 'completions', 'fields')),
        key TEXT NOT NULL,
        value JSONB NOT NULL,
        revision INTEGER NOT NULL DEFAULT 1,
        rank SMALLINT NOT NULL DEFAULT 0,
        score INTEGER NOT NULL DEFAULT 0,
        digest TEXT COLLATE "C" NOT NULL DEFAULT '',
        UNIQUE (owner, collection, key)
      );

      CREATE INDEX IF NOT EXISTS letterpress_progress_page
        ON letterpress_progress_items (owner, collection, id);
    END
    $$;
  `.then(undefined, (error: unknown) => {
    schemaReady = undefined;
    throw error;
  });
}

export async function readProgress(sql: Sql, owner: string, collection: ProgressCollection, after: string) {
  const pageSize = collection === "checkpoints" || collection === "recoveries" ? 4 : 100;
  const rows = await sql`
    SELECT id::text AS cursor, revision, value
    FROM letterpress_progress_items
    WHERE owner = ${owner} AND collection = ${collection} AND id > ${after}::bigint
    ORDER BY id
    LIMIT ${pageSize + 1}
  `;
  const items = rows.slice(0, pageSize).map(({ revision, value }) => ({ revision, value }));
  return { items, nextCursor: rows.length > pageSize ? rows[pageSize - 1].cursor : null };
}

export async function saveProgress(sql: Sql, owner: string, mutation: ProgressMutation) {
  if (mutation.type === "completion") {
    await sql`
      INSERT INTO letterpress_progress_items (owner, collection, key, value)
      VALUES (${owner}, 'completions', ${JSON.stringify(mutation.key)}, ${JSON.stringify(mutation.summary)}::jsonb)
      ON CONFLICT (owner, collection, key) DO NOTHING
    `;
    return { outcome: "saved" as const };
  }

  if (mutation.type === "field") {
    const { field, baseRevision } = mutation;
    const key = JSON.stringify([field.scope, field.key]);
    const value = JSON.stringify(field);
    const [, , rows] = await sql.transaction([
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${JSON.stringify([owner, "fields", key])}, 0))`,
      sql`
        INSERT INTO letterpress_progress_items AS current (owner, collection, key, value)
        SELECT ${owner}, 'fields', ${key}, ${value}::jsonb
        WHERE ${baseRevision}::integer = 0
          OR EXISTS (
            SELECT 1 FROM letterpress_progress_items
            WHERE owner = ${owner} AND collection = 'fields' AND key = ${key}
          )
        ON CONFLICT (owner, collection, key) DO UPDATE
        SET value = EXCLUDED.value, revision = current.revision + 1
        WHERE current.revision = ${baseRevision} AND current.value <> EXCLUDED.value
      `,
      sql`
        SELECT revision, value, value = ${value}::jsonb AS matches
        FROM letterpress_progress_items
        WHERE owner = ${owner} AND collection = 'fields' AND key = ${key}
      `,
    ]);
    const item = rows[0];
    return {
      outcome: item?.matches ? "saved" as const : "conflict" as const,
      item: item ? { revision: item.revision, value: item.value } : null,
    };
  }

  const key = JSON.stringify(mutation.key);
  const { baseRevision, snapshot, rank, score } = mutation;
  const [, rows] = await sql.transaction([
    sql`SELECT pg_advisory_xact_lock(hashtextextended(${JSON.stringify([owner, "checkpoints", key])}, 0))`,
    sql`
      WITH incoming AS (
        SELECT value, encode(sha256(convert_to(value::text, 'UTF8')), 'hex') COLLATE "C" AS digest,
               ${rank}::smallint AS rank, ${score}::integer AS score, ${baseRevision}::integer AS base_revision
        FROM (SELECT ${JSON.stringify(snapshot)}::jsonb AS value) AS snapshot
      ), existing AS (
        SELECT value, revision, digest, rank
        FROM letterpress_progress_items
        WHERE owner = ${owner} AND collection = 'checkpoints' AND key = ${key}
      ), recover AS (
        INSERT INTO letterpress_progress_items (owner, collection, key, value)
        SELECT ${owner}, 'recoveries',
               jsonb_build_array(${key}::jsonb, CASE WHEN incoming.rank = 0 THEN incoming.digest ELSE existing.digest END)::text,
               CASE WHEN incoming.rank = 0 THEN incoming.value ELSE existing.value END
        FROM incoming CROSS JOIN existing
        WHERE incoming.digest <> existing.digest
          AND (
            (incoming.rank = 0 AND (existing.rank > 0 OR incoming.base_revision <> existing.revision))
            OR (incoming.rank > 0 AND existing.rank = 0 AND incoming.base_revision <> existing.revision)
          )
        ON CONFLICT (owner, collection, key) DO NOTHING
      ), saved AS (
        INSERT INTO letterpress_progress_items AS current (owner, collection, key, value, rank, score, digest)
        SELECT ${owner}, 'checkpoints', ${key}, value, rank, score, digest FROM incoming WHERE TRUE
        ON CONFLICT (owner, collection, key) DO UPDATE
        SET value = EXCLUDED.value, rank = EXCLUDED.rank, score = EXCLUDED.score,
            digest = EXCLUDED.digest, revision = current.revision + 1
        WHERE EXCLUDED.digest <> current.digest AND (
          (EXCLUDED.rank = 0 AND current.rank = 0 AND current.revision = ${baseRevision})
          OR EXCLUDED.rank > current.rank
          OR (EXCLUDED.rank > 0 AND EXCLUDED.rank = current.rank
              AND (EXCLUDED.score, EXCLUDED.digest) > (current.score, current.digest))
        )
        RETURNING value, revision, digest
      ), canonical AS (
        SELECT value, revision, digest FROM saved
        UNION ALL
        SELECT value, revision, digest FROM existing WHERE NOT EXISTS (SELECT 1 FROM saved)
      )
      SELECT canonical.value, canonical.revision,
             CASE WHEN canonical.digest = incoming.digest THEN 'saved'
                  WHEN incoming.rank = 0 THEN 'recovered'
                  ELSE 'superseded' END AS outcome
      FROM canonical CROSS JOIN incoming
    `,
  ]);
  const { outcome, revision, value } = rows[0];
  return { outcome, item: { revision, value } };
}
