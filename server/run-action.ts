/**
 * server/run-action.ts
 * Validates and runs one named action for a signed-in person. The API route is a thin wrapper around this,
 * and scripts/verify-server.ts calls it directly, so the tests exercise exactly what the browser reaches.
 */
import { z } from "zod";
import { fail } from "@/lib/engine/actions";
import { ACTIONS, isActionName, type ActionCtx } from "@/server/actions";
import type { SessionInfo } from "@/server/credentials";
import type { Patch } from "@/lib/patch";
import { withEngine } from "@/server/service";
import type { ActionResult } from "@/types/library";

export interface RunOutcome {
  status: number;
  result: ActionResult<unknown>;
  /** set when the caller's own sessions were revoked (password change); the route issues a fresh cookie */
  tokenVersion?: number;
  /** What changed, as this person may see it */
  patch?: Patch;
  /** The action replaced everything (demo reset); send a full snapshot instead of a patch */
  reload?: boolean;
}

export async function runAction(session: SessionInfo, name: string, rawArgs: unknown): Promise<RunOutcome> {
  if (!isActionName(name)) return { status: 404, result: fail("Unknown action.") };
  const def = ACTIONS[name];
  // JSON drops trailing optional arguments, so pad the list to the schema's length before validating
  const args = Array.isArray(rawArgs) ? [...rawArgs] : [];
  if (def.schema instanceof z.ZodTuple) while (args.length < def.schema.items.length) args.push(undefined);
  const parsed = def.schema.safeParse(args);
  if (!parsed.success) return { status: 400, result: fail(parsed.error.issues[0]?.message ?? "That request wasn't valid.") };

  const out: ActionCtx["out"] = {};
  let patch: Patch | undefined;
  try {
    const result = await withEngine(
      session.userId,
      async (engine, q, after) => {
        const ctx: ActionCtx = { engine, q, actorId: session.userId, after, out };
        return (def.run as (c: ActionCtx, a: unknown) => ActionResult<unknown> | Promise<ActionResult<unknown>>)(ctx, parsed.data);
      },
      (p) => (patch = p)
    );
    return { status: 200, result, tokenVersion: out.tokenVersion, patch, reload: (name === "resetDemoData" || name === "topUpDemo") && result.ok };
  } catch (err) {
    console.error(`[action:${name}]`, err);
    return { status: 500, result: fail("Something went wrong on our side. Try again.") };
  }
}
