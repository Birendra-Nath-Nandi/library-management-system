/**
 * server/db/client.ts
 * One shared Postgres connection for the whole server process.
 *
 *  - With DATABASE_URL set, it talks to a real Postgres (Neon, Supabase, Railway, RDS...) through `pg`.
 *  - Without it, it runs PGlite: a real Postgres compiled to WebAssembly, stored in ./.data/pglite.
 *    Nothing to install, and it behaves like the production database, so what you test is what you ship.
 *    Set PGLITE_DIR=memory to keep it in memory (used by the tests).
 */
import { MIGRATIONS } from "@/server/db/ddl";

export interface Queryable {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
  /** Run one or more statements with no parameters (used for migrations). */
  exec(sql: string): Promise<void>;
}
export interface Db extends Queryable {
  transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

const globalForDb = globalThis as unknown as { __lmsDb?: Promise<Db> };

/** Lazily opened and cached on globalThis, so dev hot-reloads never open the same database twice. */
export function getDb(): Promise<Db> {
  if (!globalForDb.__lmsDb) {
    globalForDb.__lmsDb = openDb().catch((err) => {
      globalForDb.__lmsDb = undefined;
      throw err;
    });
  }
  return globalForDb.__lmsDb;
}

/** Test helper: drop the cached connection. */
export async function closeDb(): Promise<void> {
  const p = globalForDb.__lmsDb;
  globalForDb.__lmsDb = undefined;
  if (p) await (await p).close();
}

async function openDb(): Promise<Db> {
  const db = process.env.DATABASE_URL ? await openPostgres(process.env.DATABASE_URL) : await openPglite();
  await migrate(db);
  const { bootstrap } = await import("@/server/bootstrap");
  await bootstrap(db);
  return db;
}

async function openPostgres(url: string): Promise<Db> {
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: url, max: Number(process.env.DATABASE_POOL_MAX ?? 5) });
  return {
    query: (sql, params) => pool.query(sql, params as unknown[]) as never,
    exec: async (sql) => void (await pool.query(sql)),
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const out = await fn({
          query: (sql, params) => client.query(sql, params as unknown[]) as never,
          exec: async (sql) => void (await client.query(sql)),
        });
        await client.query("COMMIT");
        return out;
      } catch (err) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

async function openPglite(): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const dir = process.env.PGLITE_DIR ?? ".data/pglite";
  if (dir !== "memory") {
    const { mkdirSync } = await import("node:fs");
    mkdirSync(dir, { recursive: true });
  }
  const pg = new PGlite(dir === "memory" ? undefined : dir);
  await pg.waitReady;
  return {
    query: (sql, params) => pg.query(sql, params as unknown[]) as never,
    exec: async (sql) => void (await pg.exec(sql)),
    transaction: (fn) =>
      pg.transaction((tx) =>
        fn({
          query: (sql, params) => tx.query(sql, params as unknown[]) as never,
          exec: async (sql) => void (await tx.exec(sql)),
        })
      ),
    close: () => pg.close(),
  };
}

async function migrate(db: Db): Promise<void> {
  await db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (version int PRIMARY KEY, name text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())");
  await db.transaction(async (tx) => {
    // Two server instances starting together must not both run a migration.
    await tx.query("SELECT pg_advisory_xact_lock(727000)");
    const done = new Set((await tx.query<{ version: number }>("SELECT version FROM schema_migrations")).rows.map((r) => r.version));
    for (const m of MIGRATIONS) {
      if (done.has(m.version)) continue;
      await tx.exec(m.sql);
      await tx.query("INSERT INTO schema_migrations (version, name) VALUES ($1, $2)", [m.version, m.name]);
    }
  });
}
