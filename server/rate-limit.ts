/** Small in-memory limiter for sign-in attempts. Per server process, so put a shared store (Redis) behind it if you run several. */
const hits = new Map<string, { count: number; resetAt: number }>();

export function tooManyAttempts(key: string, max = 8, windowMs = 10 * 60 * 1000): boolean {
  const now = Date.now();
  if (hits.size > 5000) for (const [k, v] of hits) if (v.resetAt < now) hits.delete(k);
  const h = hits.get(key);
  if (!h || h.resetAt < now) {
    hits.set(key, { count: 1, resetAt: now + windowMs });
    return false;
  }
  h.count += 1;
  return h.count > max;
}

export function clearAttempts(key: string) {
  hits.delete(key);
}
