import { Pool } from "pg";
import { computeStreakDays, getIstDayKey } from "./streak";
import type { AuthUser, PresetRecord, WinRecord } from "./types";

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
  if (
    override === "require" ||
    override === "verify-full" ||
    override === "verify-ca" ||
    override === "true" ||
    override === "1"
  ) {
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
        await client.query(`
          CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            google_sub TEXT UNIQUE NOT NULL,
            email TEXT NOT NULL,
            name TEXT NOT NULL,
            picture TEXT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            last_login_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
        `);
        await client.query(`
          CREATE TABLE IF NOT EXISTS sessions (
            id_hash TEXT PRIMARY KEY,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            expires_at TIMESTAMPTZ NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
        `);
        await client.query(`
          CREATE INDEX IF NOT EXISTS idx_sessions_expires
            ON sessions (expires_at);
        `);
        await client.query(`
          CREATE TABLE IF NOT EXISTS presets (
            id TEXT PRIMARY KEY,
            owner_id TEXT NOT NULL,
            title TEXT NOT NULL,
            excuse_text TEXT NOT NULL,
            draft_note TEXT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
        `);
        await client.query(`
          CREATE INDEX IF NOT EXISTS idx_presets_owner_created
            ON presets (owner_id, created_at DESC);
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

function mapWinRow(row: WinRow): WinRecord {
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
  limit = 60
): Promise<{ wins: WinRecord[]; totalWins: number; streakDays: number }> {
  const pool = getPool();
  if (!pool) {
    return { wins: [], totalWins: 0, streakDays: 0 };
  }
  await ensureSchema(pool);

  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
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
    wins: recentRes.rows.map(mapWinRow),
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
    win: mapWinRow(row),
    totalWins: Number(countRes.rows[0]?.total ?? 0),
    streakDays: computeStreakDays(daysRes.rows.map((r) => r.day_key)),
    duplicate,
  };
}

export async function upsertGoogleUser(input: {
  id: string;
  googleSub: string;
  email: string;
  name: string;
  picture: string | null;
}): Promise<AuthUser> {
  const pool = getPool();
  if (!pool) {
    return {
      id: input.id,
      email: input.email,
      name: input.name,
      picture: input.picture,
    };
  }
  await ensureSchema(pool);

  const res = await pool.query<{
    id: string;
    email: string;
    name: string;
    picture: string | null;
  }>(
    `INSERT INTO users (id, google_sub, email, name, picture, last_login_at)
     VALUES ($1, $2, $3, $4, $5, NOW())
     ON CONFLICT (google_sub) DO UPDATE
       SET email = EXCLUDED.email,
           name = EXCLUDED.name,
           picture = EXCLUDED.picture,
           last_login_at = NOW()
     RETURNING id, email, name, picture`,
    [input.id, input.googleSub, input.email, input.name, input.picture]
  );

  const row = res.rows[0];
  return {
    id: String(row.id),
    email: String(row.email),
    name: String(row.name),
    picture: row.picture ? String(row.picture) : null,
  };
}

export async function createDbSession(
  tokenHash: string,
  userId: string,
  ttlSeconds: number
): Promise<void> {
  const pool = getPool();
  if (!pool) return;
  await ensureSchema(pool);

  await pool.query(`DELETE FROM sessions WHERE expires_at < NOW()`);
  await pool.query(
    `INSERT INTO sessions (id_hash, user_id, expires_at)
     VALUES ($1, $2, NOW() + make_interval(secs => $3))`,
    [tokenHash, userId, Math.max(60, Math.floor(ttlSeconds))]
  );
}

export async function getDbSessionUser(tokenHash: string): Promise<AuthUser | null> {
  const pool = getPool();
  if (!pool) return null;
  await ensureSchema(pool);

  const res = await pool.query<{
    id: string;
    email: string;
    name: string;
    picture: string | null;
  }>(
    `SELECT u.id, u.email, u.name, u.picture
     FROM sessions s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.id_hash = $1 AND s.expires_at > NOW()
     LIMIT 1`,
    [tokenHash]
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    id: String(row.id),
    email: String(row.email),
    name: String(row.name),
    picture: row.picture ? String(row.picture) : null,
  };
}

export async function deleteDbSession(tokenHash: string): Promise<void> {
  const pool = getPool();
  if (!pool) return;
  await ensureSchema(pool);
  await pool.query(`DELETE FROM sessions WHERE id_hash = $1`, [tokenHash]);
}

export async function migrateAnonDataToUser(anonClientId: string, userId: string): Promise<void> {
  const pool = getPool();
  if (!pool || !anonClientId) return;
  await ensureSchema(pool);

  const targetOwner = `user:${userId}`;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Copy wins that do not conflict on (client_id, card_key, day_key), then remove anon rows.
    await client.query(
      `INSERT INTO wins (id, client_id, card_key, excuse_title, micro_step, language_code, source, day_key, completed_at)
       SELECT id, $2, card_key, excuse_title, micro_step, language_code, source, day_key, completed_at
       FROM wins
       WHERE client_id = $1
       ON CONFLICT (client_id, card_key, day_key) DO NOTHING`,
      [anonClientId, targetOwner]
    );
    await client.query(`DELETE FROM wins WHERE client_id = $1`, [anonClientId]);
    await client.query(`UPDATE presets SET owner_id = $2 WHERE owner_id = $1`, [
      anonClientId,
      targetOwner,
    ]);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

interface PresetRow {
  id: string;
  title: string;
  excuse_text: string;
  draft_note: string | null;
  created_at: Date | string;
}

function mapPresetRow(row: PresetRow): PresetRecord {
  return {
    id: String(row.id),
    title: String(row.title),
    excuseText: String(row.excuse_text),
    draftNote: row.draft_note ? String(row.draft_note) : undefined,
    createdAt:
      row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
  };
}

export async function listPresetsForOwner(ownerId: string, limit = 30): Promise<PresetRecord[]> {
  const pool = getPool();
  if (!pool) return [];
  await ensureSchema(pool);

  const safeLimit = Math.max(1, Math.min(30, Math.floor(limit)));
  const res = await pool.query<PresetRow>(
    `SELECT id, title, excuse_text, draft_note, created_at
     FROM presets
     WHERE owner_id = $1
     ORDER BY created_at DESC
     LIMIT $2`,
    [ownerId, safeLimit]
  );
  return res.rows.map(mapPresetRow);
}

export async function insertPresetForOwner(input: {
  id: string;
  ownerId: string;
  title: string;
  excuseText: string;
  draftNote?: string;
}): Promise<PresetRecord> {
  const pool = getPool();
  if (!pool) {
    throw new Error("Database is not configured.");
  }
  await ensureSchema(pool);

  const res = await pool.query<PresetRow>(
    `INSERT INTO presets (id, owner_id, title, excuse_text, draft_note)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, title, excuse_text, draft_note, created_at`,
    [input.id, input.ownerId, input.title, input.excuseText, input.draftNote || null]
  );

  // Enforce 30 presets max per owner.
  await pool.query(
    `DELETE FROM presets
     WHERE owner_id = $1
       AND id NOT IN (
         SELECT id FROM presets
         WHERE owner_id = $1
         ORDER BY created_at DESC
         LIMIT 30
       )`,
    [input.ownerId]
  );

  return mapPresetRow(res.rows[0]);
}

export async function deletePresetForOwner(ownerId: string, presetId: string): Promise<boolean> {
  const pool = getPool();
  if (!pool) return false;
  await ensureSchema(pool);

  const res = await pool.query(
    `DELETE FROM presets WHERE owner_id = $1 AND id = $2`,
    [ownerId, presetId]
  );
  return (res.rowCount ?? 0) > 0;
}
