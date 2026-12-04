/**
 * server/service.ts
 * The one place that opens a transaction, runs the library engine and saves the result.
 *
 * Every change to the library goes through `withEngine`: take a database-wide lock (so two librarians
 * can never hand out the last copy at once), load the library, run the action, write back only what
 * changed, commit. If anything throws, nothing is saved.
 */
import { createEngine, type createActions } from "@/lib/engine/actions";
import { authenticateRow, type SessionInfo } from "@/server/credentials";
import { getDb, type Queryable } from "@/server/db/client";
import { loadState, saveDiff } from "@/server/db/repo";
import { queueEmails } from "@/server/extras";
import { diffData, type Patch } from "@/lib/patch";
import { scopeFor, type ClientData } from "@/server/scope";
import { isDemoMode } from "@/server/env";

export type Engine = ReturnType<typeof createEngine>;
export type EngineActions = ReturnType<typeof createActions>;

const MUTATION_LOCK = 727001;

export interface Snapshot {
  authenticated: boolean;
  demoMode: boolean;
  mustChangePassword: boolean;
  data: ClientData | null;
}

export async function withEngine<T>(
  actorId: string | null,
  run: (engine: Engine, q: Queryable, after: Array<(q: Queryable) => Promise<void>>) => Promise<T> | T,
  /** When set, receives what changed for the actor (as they may see it) */
  onPatch?: (patch: Patch) => void
): Promise<T> {
  const db = await getDb();
  return db.transaction(async (q) => {
    await q.query("SELECT pg_advisory_xact_lock($1)", [MUTATION_LOCK]);
    const before = await loadState(q, actorId);
    const engine = createEngine({ ...before.data, currentUserId: actorId });
    const seen = onPatch && actorId ? scopeFor(engine.get(), actorId) : null;
    // Time-based housekeeping (expired holds, due-soon alerts) runs lazily on every request.
    engine.actions.syncSystemState();
    const after: Array<(q: Queryable) => Promise<void>> = [];
    const out = await run(engine, q, after);
    await saveDiff(q, before, engine.get());
    await queueEmails(q, before, engine.get());
    for (const hook of after) await hook(q);
    if (onPatch && seen && actorId) onPatch(diffData(seen, scopeFor(engine.get(), actorId)));
    return out;
  });
}

export async function snapshotFor(session: SessionInfo | null): Promise<Snapshot> {
  const demoMode = isDemoMode();
  if (!session) return { authenticated: false, demoMode, mustChangePassword: false, data: null };
  const data = await withEngine(session.userId, (e) => scopeFor(e.get(), session.userId));
  if (!data.currentUserId) return { authenticated: false, demoMode, mustChangePassword: false, data: null };
  return { authenticated: true, demoMode, mustChangePassword: session.mustChange, data };
}

export { authenticateRow };
