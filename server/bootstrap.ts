/**
 * server/bootstrap.ts
 * First-run setup. An empty database gets either the demo library (DEMO_MODE, the default) or a single
 * librarian account taken from ADMIN_EMAIL / ADMIN_PASSWORD (production).
 */
import { generateDemo } from "@/data/seed";
import { DEFAULT_SETTINGS } from "@/lib/constants";
import { hashPassword, hashPasswordFast } from "@/server/auth";
import type { Db, Queryable } from "@/server/db/client";
import { insertAll, insertVisits, TABLES } from "@/server/db/repo";
import { isDemoMode } from "@/server/env";
import { avatarFor } from "@/lib/avatar";
import { nextMemberCode } from "@/lib/rules";
import type { User } from "@/types/library";

export async function bootstrap(db: Db): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock(727001)");
    const { rows } = await tx.query<{ n: number }>("SELECT count(*)::int AS n FROM users");
    if (rows[0].n > 0) return;
    if (isDemoMode()) await seedDemo(tx);
    else await seedAdmin(tx);
  });
}

export async function seedDemo(tx: Queryable): Promise<void> {
  // DEMO_SEED_DAYS_AGO exists for tests: it builds a library that stops that many days ago, so "bring up to today" has a gap to fill
  const back = Number(process.env.DEMO_SEED_DAYS_AGO) || 0;
  const { data, passwords, visits } = generateDemo(new Date(Date.now() - back * 86_400_000));
  const { currentUserId: _ignored, ...rest } = data;
  await insertAll(tx, rest);
  await insertVisits(tx, visits);
  for (const u of rest.users) {
    const pw = passwords[u.id];
    if (!pw) continue;
    // Demo passwords are public, so the cheap hash is fine here and keeps start-up and "reset demo" quick
    await tx.query("INSERT INTO credentials (user_id, password_hash) VALUES ($1, $2)", [u.id, await hashPasswordFast(pw)]);
  }
}

async function seedAdmin(tx: Queryable): Promise<void> {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password || password.length < 8) {
    throw new Error("DEMO_MODE is off and the database is empty. Set ADMIN_EMAIL and ADMIN_PASSWORD (8+ characters) to create the first librarian.");
  }
  const now = new Date();
  const admin: User = {
    id: "u-admin",
    memberCode: nextMemberCode([], now),
    name: process.env.ADMIN_NAME?.trim() || "Head Librarian",
    email,
    role: "admin",
    tier: "Staff",
    gender: "female",
    staffRole: "librarian",
    leftAt: null,
    department: null,
    semester: null,
    rollNo: "",
    regNo: "",
    status: "active",
    phone: "",
    avatarUrl: avatarFor(email, "female"),
    joinedAt: now.toISOString(),
    annualReadingGoal: 12,
  };
  await insertAll(tx, {
    users: [admin], books: [], copies: [], loans: [], reservations: [], fines: [], reviews: [], wishlist: [], notifications: [], activity: [],
    settings: DEFAULT_SETTINGS,
  });
  await tx.query("INSERT INTO credentials (user_id, password_hash) VALUES ($1, $2)", [admin.id, await hashPassword(password)]);
}

/** Demo only: wipe everything and load the sample library again. */
export async function resetDemo(tx: Queryable): Promise<void> {
  const names = [...TABLES.map((t) => t.table), "settings", "credentials", "visits"];
  await tx.exec(`TRUNCATE ${names.join(", ")} CASCADE`);
  await seedDemo(tx);
}
