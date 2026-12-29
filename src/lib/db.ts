import { Pool } from "pg";
import { computeStreakDays, getIstDayKey } from "./streak";
import type { WinRecord } from "./types";

const globalForDb = globalThis as unknown as {
  bolkekaroPool?: Pool | null;
  bolkekaroPoolUrl?: string;
  bolkekaroSchemaReady?: Promise<void>;
};

export function hasDatabase(): boolean {
  const raw = process.env.DATABASE_URL?.trim();
  if (!raw) return false;
  if (raw.includes("user:pass@host") || raw === "your_database_url_here") return false;
  return /^postgres(ql)?:\/\//i.test(raw);
}

function resolveSslConfig(connectionString: string): boolean | { rejectUnauthorized: boolean } | undefined {
  const override = process.env.DATABASE_SSL?.trim().toLowerCase();
  if (override === "disable" || override === "false" || override === "0") {
    return false;
  }
  if (override === "no-verify") {
    return { rejectUnauthorized: false };
  }
  if (override === "require" || override === "verify-full" || override === "verify-ca" || override === "true" || override === "1") {
    return { rejectUnauthorized: true };
  }

  try {
    const parsed = new URL(connectionString);
    const sslMode = parsed.searchParams.get("sslmode")?.toLowerCase();
    if (sslMode === "disable") return false;
    if (sslMode === "no-verify") return { rejectUnauthorized: false };
    if (sslMode === "verify-full" || sslMode === "verify-ca" || sslMode === "require") {
      return { rejectUnauthorized: true };
    }

    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      /^dpg-[a-z0-9-]+$/i.test(host) // Render internal private network host
    ) {
      return false;
    }

    if (
      host.endsWith(".render.com") ||
      host.endsWith(".neon.tech") ||
      host.endsWith(".supabase.co") ||
      host.endsWith(".supabase.com") ||
      host.endsWith(".railway.app")
    ) {
      return { rejectUnauthorized: true };
    }
  } catch {
    return undefined;
  }

  return undefined;
}

function sanitizeConnectionString(raw: string): string {
  try {
    const parsed = new URL(raw);
    // Avoid pg v8 overriding explicit ssl options with deprecated sslmode behavior.
    if (parsed.searchParams.has("sslmode")) {
      parsed.searchParams.delete("sslmode");
      return parsed.toString();
    }
  } catch {
    // Return raw string if URL parsing fails; Pool will surface a safe error.
  }
  return raw;
}

export function getPool(): Pool | null {
  if (!hasDatabase()) return null;

  const rawUrl = process.env.DATABASE_URL!.trim();
  if (globalForDb.bolkekaroPool && globalForDb.bolkekaroPoolUrl === rawUrl) {
    return globalForDb.bolkekaroPool;
  }

  if (globalForDb.bolkekaroPool) {
    const oldPool = globalForDb.bolkekaroPool;
    globalForDb.bolkekaroPool = null;
    void oldPool.end().catch(() => {});
  }

  const pool = new Pool({
    connectionString: sanitizeConnectionString(rawUrl),
    ssl: resolveSslConfig(rawUrl),
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    query_timeout: 5_000,
    statement_timeout: 5_000,
  });

  pool.on("error", () => {
    // Keep server process alive on idle pool disconnects (common on free Postgres wakeups).
  });

  globalForDb.bolkekaroPool = pool;
  globalForDb.bolkekaroPoolUrl = rawUrl;
  globalForDb.bolkekaroSchemaReady = undefined;
  return pool;
}

async function ensureSchema(pool: Pool): Promise<void> {
  if (!globalForDb.bolkekaroSchemaReady) {
    globalForDb.bolkekaroSchemaReady = (async () => {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        // Serialize DDL across concurrent cold-start instances (avoids pg_type 23505 race).
        await client.query("SELECT pg_advisory_xact_lock(741852963)");
        await client.query(`
          CREATE TABLE IF NOT EXISTS wins (
            id TEXT PRIMARY KEY,
            client_id TEXT NOT NULL,
            card_key TEXT NOT NULL,
            excuse_title TEXT NOT NULL,
            micro_step TEXT NOT NULL,
            language_code TEXT NOT NULL DEFAULT 'en-HI',
            source TEXT NOT NULL DEFAULT 'sample',
            day_key TEXT NOT NULL,
            completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
        `);
        await client.query(`
          CREATE INDEX IF NOT EXISTS idx_wins_client_completed
            ON wins (client_id, completed_at DESC);
        `);
        await client.query(`
          CREATE UNIQUE INDEX IF NOT EXISTS idx_wins_client_card_day
            ON wins (client_id, card_key, day_key);
        `);
        await client.query("COMMIT");
      } catch (err) {
        await client.query("ROLLBACK").catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    })().catch((err) => {
      globalForDb.bolkekaroSchemaReady = undefined;
      throw err;
    });
  }
  await globalForDb.bolkekaroSchemaReady;
}

interface WinRow {
  id: string;
  card_key: string;
  excuse_title: string;
  micro_step: string;
  language_code: string;
  source: string;
  day_key: string;
  completed_at: Date | string;
}

function mapRow(row: WinRow): WinRecord {
  const source = row.source === "live" || row.source === "cache" ? row.source : "sample";
  return {
    id: String(row.id),
    cardKey: String(row.card_key),
    excuseTitle: String(row.excuse_title),
    microStep: String(row.micro_step),
    languageCode: String(row.language_code),
    source,
    dayKey: String(row.day_key),
    completedAt:
      row.completed_at instanceof Date
        ? row.completed_at.toISOString()
        : String(row.completed_at),
  };
}

export async function listWinsForClient(
  clientId: string,
  limit = 30
): Promise<{ wins: WinRecord[]; totalWins: number; streakDays: number }> {
  const pool = getPool();
  if (!pool) {
    return { wins: [], totalWins: 0, streakDays: 0 };
  }
  await ensureSchema(pool);

  const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));
  const [recentRes, countRes, daysRes] = await Promise.all([
    pool.query<WinRow>(
      `SELECT id, card_key, excuse_title, micro_step, language_code, source, day_key, completed_at
       FROM wins
       WHERE client_id = $1
       ORDER BY completed_at DESC
       LIMIT $2`,
      [clientId, safeLimit]
    ),
    pool.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total FROM wins WHERE client_id = $1`,
      [clientId]
    ),
    pool.query<{ day_key: string }>(
      `SELECT DISTINCT day_key
       FROM wins
       WHERE client_id = $1
       ORDER BY day_key DESC
       LIMIT 366`,
      [clientId]
    ),
  ]);

  const totalWins = Number(countRes.rows[0]?.total ?? 0);
  const streakDays = computeStreakDays(daysRes.rows.map((r) => r.day_key));

  return {
    wins: recentRes.rows.map(mapRow),
    totalWins: Number.isFinite(totalWins) ? totalWins : 0,
    streakDays,
  };
}

export async function insertWinForClient(input: {
  id: string;
  clientId: string;
  cardKey: string;
  excuseTitle: string;
  microStep: string;
  languageCode: string;
  source: "live" | "sample" | "cache";
}): Promise<{ win: WinRecord; totalWins: number; streakDays: number; duplicate: boolean }> {
  const pool = getPool();
  if (!pool) {
    throw new Error("Database is not configured.");
  }
  await ensureSchema(pool);

  const dayKey = getIstDayKey();
  const insertRes = await pool.query<WinRow>(
    `INSERT INTO wins (id, client_id, card_key, excuse_title, micro_step, language_code, source, day_key)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (client_id, card_key, day_key) DO NOTHING
     RETURNING id, card_key, excuse_title, micro_step, language_code, source, day_key, completed_at`,
    [
      input.id,
      input.clientId,
      input.cardKey,
      input.excuseTitle,
      input.microStep,
      input.languageCode,
      input.source,
      dayKey,
    ]
  );

  let row = insertRes.rows[0];
  let duplicate = false;
  if (!row) {
    duplicate = true;
    const existingRes = await pool.query<WinRow>(
      `SELECT id, card_key, excuse_title, micro_step, language_code, source, day_key, completed_at
       FROM wins
       WHERE client_id = $1 AND card_key = $2 AND day_key = $3
       LIMIT 1`,
      [input.clientId, input.cardKey, dayKey]
    );
    row = existingRes.rows[0];
  }
  if (!row) {
    throw new Error("Could not load inserted win record.");
  }

  const MAX_ROWS_PER_CLIENT = 200;
  if (!duplicate) {
    await pool.query(
      `DELETE FROM wins
       WHERE client_id = $1
         AND id NOT IN (
           SELECT id FROM wins
           WHERE client_id = $1
           ORDER BY completed_at DESC
           LIMIT $2
         )`,
      [input.clientId, MAX_ROWS_PER_CLIENT]
    );
  }

  const [countRes, daysRes] = await Promise.all([
    pool.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total FROM wins WHERE client_id = $1`,
      [input.clientId]
    ),
    pool.query<{ day_key: string }>(
      `SELECT DISTINCT day_key
       FROM wins
       WHERE client_id = $1
       ORDER BY day_key DESC
       LIMIT 366`,
      [input.clientId]
    ),
  ]);

  return {
    win: mapRow(row),
    totalWins: Number(countRes.rows[0]?.total ?? 0),
    streakDays: computeStreakDays(daysRes.rows.map((r) => r.day_key)),
    duplicate,
  };
}
