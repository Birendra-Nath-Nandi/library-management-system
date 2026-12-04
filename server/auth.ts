/**
 * server/auth.ts
 * Password hashing (bcrypt) and signed session cookies (JWT, HS256).
 *
 * The cookie is httpOnly, so page scripts can't read it, and SameSite=Lax. It carries the user id and a
 * token version; changing a password bumps the version, which signs that account out everywhere else.
 */
import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "lms_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7;
const BCRYPT_ROUNDS = 10;

export const hashPassword = (plain: string) => bcrypt.hash(plain, BCRYPT_ROUNDS);
/** Low-cost hash for the public demo accounts only. */
export const hashPasswordFast = (plain: string) => bcrypt.hash(plain, 4);
export const checkPassword = (plain: string, hash: string) => bcrypt.compare(plain, hash);
/** Compared against when the email is unknown, so "no such user" takes as long as "wrong password". */
export const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", BCRYPT_ROUNDS);

let cachedSecret: Promise<Uint8Array> | null = null;

/**
 * AUTH_SECRET should be set in production (`openssl rand -base64 32`). When it isn't, a random secret is
 * created once and kept in .data/auth-secret, which is fine for one machine and not for serverless hosting.
 */
function getSecret(): Promise<Uint8Array> {
  cachedSecret ??= (async () => {
    const fromEnv = process.env.AUTH_SECRET;
    if (fromEnv) {
      if (fromEnv.length < 16) throw new Error("AUTH_SECRET must be at least 16 characters.");
      return new TextEncoder().encode(fromEnv);
    }
    const { existsSync, mkdirSync, readFileSync, writeFileSync } = await import("node:fs");
    const { randomBytes } = await import("node:crypto");
    const file = ".data/auth-secret";
    try {
      if (!existsSync(file)) {
        mkdirSync(".data", { recursive: true });
        writeFileSync(file, randomBytes(32).toString("hex"), { mode: 0o600 });
      }
      return new TextEncoder().encode(readFileSync(file, "utf8").trim());
    } catch {
      throw new Error("AUTH_SECRET is not set and no writable .data folder was found. Set AUTH_SECRET in your environment.");
    }
  })();
  return cachedSecret;
}

export async function signSession(userId: string, tokenVersion: number): Promise<string> {
  return new SignJWT({ tv: tokenVersion })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE}s`)
    .sign(await getSecret());
}

export async function readSessionToken(token: string | undefined): Promise<{ userId: string; tokenVersion: number } | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, await getSecret(), { algorithms: ["HS256"] });
    if (!payload.sub || typeof payload.tv !== "number") return null;
    return { userId: payload.sub, tokenVersion: payload.tv };
  } catch {
    return null;
  }
}

export function cookieOptions(secure: boolean) {
  return { httpOnly: true, sameSite: "lax" as const, secure, path: "/", maxAge: SESSION_MAX_AGE };
}
