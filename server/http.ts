import { NextResponse, type NextRequest } from "next/server";
import { cookieOptions, SESSION_COOKIE } from "@/server/auth";
import { sessionFromToken, type SessionInfo } from "@/server/credentials";

export const noStore = { "Cache-Control": "no-store" };

export function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: noStore });
}

/** Blocks cross-site form posts. Combined with SameSite=Lax cookies and JSON-only bodies this stops CSRF. */
export function sameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return req.headers.get("sec-fetch-site") !== "cross-site";
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export const isSecure = (req: NextRequest) =>
  req.nextUrl.protocol === "https:" || req.headers.get("x-forwarded-proto") === "https";

export function sessionOf(req: NextRequest): Promise<SessionInfo | null> {
  return sessionFromToken(req.cookies.get(SESSION_COOKIE)?.value);
}

export function setSession(res: NextResponse, req: NextRequest, token: string) {
  res.cookies.set(SESSION_COOKIE, token, cookieOptions(isSecure(req)));
}

export function clearSession(res: NextResponse, req: NextRequest) {
  res.cookies.set(SESSION_COOKIE, "", { ...cookieOptions(isSecure(req)), maxAge: 0 });
}

export function clientIp(req: NextRequest): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}
