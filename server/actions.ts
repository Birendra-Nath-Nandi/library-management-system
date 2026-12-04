/**
 * server/actions.ts
 * The public list of things a browser may ask the server to do. Each entry has a zod schema for its
 * arguments, so unknown fields are stripped and bad input is refused before any rule runs. The rules
 * themselves (who may do what, limits, fines) live in lib/engine/actions.ts.
 */
import { z } from "zod";
import { GENRES, MEMBERSHIP_TIERS, type ActionResult } from "@/types/library";
import { bookObject, settingsSchema } from "@/lib/schemas";
import { fail, ok, type EngineActions } from "@/lib/engine/actions";
import { topUp } from "@/server/topup";
import { applyRollover, planRollover, setEmailPref } from "@/server/extras";
import { checkPassword, hashPassword } from "@/server/auth";
import { resetDemo } from "@/server/bootstrap";
import type { Queryable } from "@/server/db/client";
import { isDemoMode } from "@/server/env";
import type { Engine } from "@/server/service";

export interface ActionCtx {
  engine: Engine;
  q: Queryable;
  actorId: string;
  /** Run after the engine's changes are saved (needed when a row must exist first, e.g. credentials for a new user). */
  after: Array<(q: Queryable) => Promise<void>>;
  /** Set when the action changed the caller's own session (password change). */
  out: { tokenVersion?: number };
}

const DEPARTMENT_CODES = ["CSE", "ECE", "EE", "ME", "CE"] as const;
const id = z.string().min(1).max(64);
const text = (max: number) => z.string().max(max);

const newMember = z.object({
  name: z.string().trim().min(1, "Enter the name").max(120),
  email: z.string().trim().max(160),
  phone: text(30),
  tier: z.enum(MEMBERSHIP_TIERS as [string, ...string[]]),
  department: z.enum(DEPARTMENT_CODES).nullable(),
  semester: z.number().int().min(1).max(8).nullable(),
  rollNo: text(30),
  regNo: text(30).default(""),
  dob: text(20).default(""),
  gender: z.enum(["male", "female"]).default("male"),
  annualReadingGoal: z.number().int().min(1).max(365),
});

const memberPatch = z
  .object({
    name: text(120), email: text(160), tier: z.enum(MEMBERSHIP_TIERS as [string, ...string[]]), phone: text(30),
    annualReadingGoal: z.number(), department: z.enum(DEPARTMENT_CODES).nullable(),
    semester: z.number().int().min(1).max(8).nullable(), rollNo: text(30), regNo: text(30), gender: z.enum(["male", "female"]),
  })
  .partial();

type A = EngineActions;
type Def<S extends z.ZodTypeAny> = { schema: S; run: (ctx: ActionCtx, args: z.infer<S>) => ActionResult<unknown> | Promise<ActionResult<unknown>> };
const def = <S extends z.ZodTypeAny>(schema: S, run: Def<S>["run"]): Def<S> => ({ schema, run });
const act = (ctx: ActionCtx): A => ctx.engine.actions;
const me = (ctx: ActionCtx) => ctx.engine.get().users.find((u) => u.id === ctx.actorId);
const isStaff = (ctx: ActionCtx) => me(ctx)?.role === "admin";
const NOT_ASSISTANT = "Only the librarian can do that. Ask Ms. Archana Dey.";
/** Wraps an action so library assistants (who work the desk) are refused. */
const librarianOnly = <S extends z.ZodTypeAny>(d: Def<S>): Def<S> => ({ schema: d.schema, run: (ctx, a) => (me(ctx)?.staffRole === "assistant" ? fail(NOT_ASSISTANT) : d.run(ctx, a)) });
const rid = (p: string) => `${p}_${Math.random().toString(16).slice(2, 14)}`;

export const ACTIONS = {
  addMember: def(z.tuple([newMember]), async (ctx, [input]) => {
    const r = act(ctx).addMember(input as never);
    if (!r.ok) return r;
    const { user, tempPassword } = r.data;
    const hash = await hashPassword(tempPassword);
    ctx.after.push(async (q) => {
      await q.query("INSERT INTO credentials (user_id, password_hash, must_change) VALUES ($1, $2, true)", [user.id, hash]);
    });
    return r;
  }),

  importMembers: def(z.tuple([z.array(newMember).min(1).max(100)]), async (ctx, [rows]) => {
    const r = act(ctx).importMembers(rows as never);
    if (!r.ok) return r;
    const hashes = await Promise.all(r.data.created.map((c) => hashPassword(c.tempPassword)));
    ctx.after.push(async (q) => {
      for (let i = 0; i < r.data.created.length; i++) {
        await q.query("INSERT INTO credentials (user_id, password_hash, must_change) VALUES ($1, $2, true)", [r.data.created[i].user.id, hashes[i]]);
      }
    });
    // The browser only needs to know who was created; the first password is each student's birth date, so it isn't sent back.
    return { ...r, data: { created: r.data.created.map((c) => ({ user: c.user })), failed: r.data.failed } };
  }),
  importBooks: def(z.tuple([z.array(z.record(z.string().max(400))).min(1).max(300)]), (c, [rows]) => act(c).importBooks(rows)),

  changePassword: def(z.tuple([text(200), z.string().min(6).max(64)]), async (ctx, [current, next]) => {
    const { rows } = await ctx.q.query<{ password_hash: string; token_version: number }>(
      "SELECT password_hash, token_version FROM credentials WHERE user_id = $1",
      [ctx.actorId]
    );
    const row = rows[0];
    if (!row) return fail("Please sign in again.");
    if (!(await checkPassword(current, row.password_hash))) return fail("Your current password is incorrect.");
    if (next === current) return fail("Choose a password you haven't used just now.");
    const version = row.token_version + 1;
    await ctx.q.query("UPDATE credentials SET password_hash = $2, token_version = $3, must_change = false WHERE user_id = $1", [
      ctx.actorId, await hashPassword(next), version,
    ]);
    ctx.out.tokenVersion = version;
    return ok(undefined, "Password changed.");
  }),

  addBook: def(z.tuple([bookObject]), (c, [b]) => act(c).addBook(b as never)),
  updateBook: def(z.tuple([id, bookObject.partial()]), (c, [bid, patch]) => act(c).updateBook(bid, patch as never)),
  deleteBooks: librarianOnly(def(z.tuple([z.array(id).min(1).max(500)]), (c, [ids]) => act(c).deleteBooks(ids))),
  bulkUpdateGenre: def(z.tuple([z.array(id).min(1).max(500), z.enum(GENRES)]), (c, [ids, g]) => act(c).bulkUpdateGenre(ids, g)),

  reserveForPickup: def(z.tuple([id, id.nullish()]), (c, [b, u]) => act(c).reserveForPickup(b, u ?? undefined)),
  issueLoan: def(z.tuple([id, id, z.enum(["card_scan", "manual_id"]), text(40).nullish()]), (c, [u, b, v, copy]) => act(c).issueLoan(u, b, v, copy ?? undefined)),
  setCopyStatus: def(z.tuple([id, z.enum(["available", "lost", "damaged", "withdrawn"])]), (c, [copy, st]) => act(c).setCopyStatus(copy, st)),
  renewLoan: def(z.tuple([id]), (c, [l]) => act(c).renewLoan(l)),
  requestReturn: def(z.tuple([id]), (c, [l]) => act(c).requestReturn(l)),
  processReturn: def(z.tuple([id]), (c, [l]) => act(c).processReturn(l)),

  joinWaitlist: def(z.tuple([id, id.nullish()]), (c, [b, u]) => act(c).joinWaitlist(b, u ?? undefined)),
  cancelReservation: def(z.tuple([id]), (c, [r]) => act(c).cancelReservation(r)),

  collectFine: def(z.tuple([id]), (c, [f]) => act(c).collectFine(f)),
  waiveFine: librarianOnly(def(z.tuple([id]), (c, [f]) => act(c).waiveFine(f))),
  adjustFine: librarianOnly(def(z.tuple([id, z.number().min(0).max(100000)]), (c, [f, n]) => act(c).adjustFine(f, n))),
  addManualFine: def(z.tuple([id, z.number().positive().max(100000), text(120)]), (c, [u, n, r]) => act(c).addManualFine(u, n, r)),

  setMemberStatus: def(z.tuple([id, z.enum(["active", "suspended"])]), (c, [u, s]) => act(c).setMemberStatus(u, s)),
  updateMember: def(z.tuple([id, memberPatch]), (c, [u, p]) => act(c).updateMember(u, p as never)),

  submitReview: def(z.tuple([z.object({ bookId: id, rating: z.number(), comment: text(600) })]), (c, [i]) => act(c).submitReview(i)),
  toggleWishlist: def(z.tuple([id]), (c, [b]) => act(c).toggleWishlist(b)),

  markNotificationRead: def(z.tuple([id]), (c, [n]) => act(c).markNotificationRead(n)),
  markAllNotificationsRead: def(z.tuple([id]), (c, [u]) => act(c).markAllNotificationsRead(u)),
  clearNotifications: def(z.tuple([id]), (c, [u]) => act(c).clearNotifications(u)),

  updateSettings: librarianOnly(def(z.tuple([settingsSchema.partial()]), (c, [p]) => act(c).updateSettings(p))),

  topUpDemo: librarianOnly(def(z.tuple([]), async (ctx) => {
    if (!isDemoMode()) return fail("Demo data can only be brought up to date in demo mode.");
    const me = ctx.engine.get().users.find((u) => u.id === ctx.actorId);
    if (me?.role !== "admin") return fail("Only librarians can do that.");
    return topUp(ctx.engine, ctx.q);
  })),

  setEmailPref: def(z.tuple([z.boolean(), z.string().trim().max(160).nullish()]), async (ctx, [optIn, email]) => {
    const u = me(ctx);
    if (!u) return fail("Please sign in again.");
    let address = u.email;
    if (email) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("Enter a valid e-mail address, like name@example.com.");
      const r = act(ctx).setOwnEmail(email);
      if (!r.ok) return r;
      address = email;
    }
    if (optIn && !address) return fail("Add an e-mail address first.");
    await setEmailPref(ctx.q, ctx.actorId, optIn);
    return ok({ optIn }, optIn ? "You will get e-mail copies of your notifications." : "E-mails are off.");
  }),

  submitBookRequest: def(z.tuple([z.object({ title: z.string().trim().min(2, "Enter the title").max(200), author: text(120).default(""), note: text(400).default("") })]), async (ctx, [i]) => {
    const u = me(ctx);
    if (!u || u.role !== "member") return fail("Only members can ask for a book.");
    const open = await ctx.q.query<{ n: number }>("SELECT count(*)::int AS n FROM book_requests WHERE user_id = $1 AND status = 'open'", [u.id]);
    if (open.rows[0].n >= 5) return fail("You already have 5 open requests. Wait for the library to answer some of them.");
    await ctx.q.query("INSERT INTO book_requests (id, user_id, title, author, note, status, created_at) VALUES ($1,$2,$3,$4,$5,'open',now())", [rid("rq"), u.id, i.title, i.author, i.note]);
    return ok(undefined, "Request sent. The library will reply here.");
  }),

  resolveBookRequest: def(z.tuple([id, z.enum(["ordered", "added", "declined"]), text(300)]), async (ctx, [rq, status, response]) => {
    if (!isStaff(ctx)) return fail("Only library staff can do that.");
    const r = await ctx.q.query<{ user_id: string; title: string }>("UPDATE book_requests SET status = $2, response = $3, resolved_at = now() WHERE id = $1 AND status = 'open' RETURNING user_id, title", [rq, status, response]);
    if (!r.rows[0]) return fail("That request was already answered.");
    const verb = { ordered: "has been ordered", added: "is now on the shelf", declined: "cannot be bought right now" }[status];
    act(ctx).notifyMember(r.rows[0].user_id, `Your book request: ${r.rows[0].title}`, `"${r.rows[0].title}" ${verb}.${response ? ` ${response}` : ""}`);
    return ok(undefined, "Reply sent.");
  }),

  addNotice: def(z.tuple([z.object({ title: z.string().trim().min(2, "Enter a title").max(120), body: text(600).default(""), days: z.number().int().min(1).max(365).nullable() })]), async (ctx, [i]) => {
    if (!isStaff(ctx)) return fail("Only library staff can do that.");
    await ctx.q.query("INSERT INTO notices (id, title, body, created_at, expires_at, author_id) VALUES ($1,$2,$3,now(), CASE WHEN $4::int IS NULL THEN NULL ELSE now() + ($4::int * interval '1 day') END, $5)", [rid("nt"), i.title, i.body, i.days, ctx.actorId]);
    return ok(undefined, "Notice posted.");
  }),

  deleteNotice: def(z.tuple([id]), async (ctx, [n]) => {
    if (!isStaff(ctx)) return fail("Only library staff can do that.");
    await ctx.q.query("DELETE FROM notices WHERE id = $1", [n]);
    return ok(undefined, "Notice removed.");
  }),

  checkInVisitor: def(z.tuple([id]), async (ctx, [uid]) => {
    if (!isStaff(ctx)) return fail("Only library staff can do that.");
    const u = ctx.engine.get().users.find((x) => x.id === uid && x.role === "member");
    if (!u) return fail("No such member.");
    if (u.status === "alumni" || u.status === "left") return fail(`${u.name} is no longer a member.`);
    const inside = await ctx.q.query<{ n: number }>("SELECT count(*)::int AS n FROM visits WHERE left_at IS NULL");
    const already = await ctx.q.query<{ n: number }>("SELECT count(*)::int AS n FROM visits WHERE left_at IS NULL AND user_id = $1", [uid]);
    if (already.rows[0].n) return fail(`${u.name} is already inside.`);
    if (inside.rows[0].n >= 150) return fail("The reading room is full (150 seats).");
    await ctx.q.query("INSERT INTO visits (id, user_id, entered_at, left_at) VALUES ($1,$2,now(),NULL)", [rid("vt"), uid]);
    return ok(undefined, `${u.name} checked in.`);
  }),

  checkOutVisitor: def(z.tuple([id]), async (ctx, [vid]) => {
    if (!isStaff(ctx)) return fail("Only library staff can do that.");
    await ctx.q.query("UPDATE visits SET left_at = now() WHERE id = $1 AND left_at IS NULL", [vid]);
    return ok(undefined, "Checked out.");
  }),

  rolloverSemester: librarianOnly(def(z.tuple([z.boolean()]), async (ctx, [apply]) => {
    if (!isStaff(ctx)) return fail("Only library staff can do that.");
    const plan = await planRollover(ctx.q);
    if (apply) await applyRollover(ctx.q, plan);
    const { changes, ...counts } = plan;
    void changes;
    return ok({ ...counts, applied: apply }, apply ? `Semesters updated: ${plan.advance} moved up, ${plan.graduate} graduated.` : "Preview ready.");
  })),

  resetDemoData: def(z.tuple([]), (ctx) => {
    if (!isDemoMode()) return fail("Demo data can only be reset in demo mode.");
    const me = ctx.engine.get().users.find((u) => u.id === ctx.actorId);
    if (me?.role !== "admin") return fail("Only librarians can do that.");
    ctx.after.push((q) => resetDemo(q));
    return ok(undefined, "Demo data reset.");
  }),
} as const;

export type ActionName = keyof typeof ACTIONS;
export const isActionName = (n: string): n is ActionName => Object.prototype.hasOwnProperty.call(ACTIONS, n);
