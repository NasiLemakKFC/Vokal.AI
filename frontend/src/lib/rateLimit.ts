/**
 * Lightweight sliding-window in-memory rate limiter for Next.js API routes.
 * Protects auth, LLM, and speech proxy endpoints from abuse on live deployments.
 */

interface RateBucket {
  timestamps: number[];
}

const buckets = new Map<string, RateBucket>();
let lastSweepAt = 0;

function sweepExpired(now: number, maxWindowMs: number) {
  if (now - lastSweepAt < 60_000) return;
  lastSweepAt = now;
  const cutoff = now - maxWindowMs;
  for (const [key, bucket] of buckets.entries()) {
    bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);
    if (bucket.timestamps.length === 0) {
      buckets.delete(key);
    }
  }
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSec: number;
  remaining: number;
}

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  sweepExpired(now, Math.max(windowMs, 10 * 60_000));

  const cutoff = now - windowMs;
  const bucket = buckets.get(key) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);

  if (bucket.timestamps.length >= limit) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    buckets.set(key, bucket);
    return { allowed: false, retryAfterSec, remaining: 0 };
  }

  bucket.timestamps.push(now);
  buckets.set(key, bucket);
  return {
    allowed: true,
    retryAfterSec: 0,
    remaining: Math.max(0, limit - bucket.timestamps.length),
  };
}

export function rateLimitResponse(retryAfterSec: number, message?: string): Response {
  return Response.json(
    {
      error: message ?? "Too many requests. Please wait a moment and try again.",
      detail: message ?? "Too many requests. Please wait a moment and try again.",
    },
    {
      status: 429,
      headers: { "Retry-After": String(retryAfterSec) },
    }
  );
}
