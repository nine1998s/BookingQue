/**
 * Sliding-window in-memory rate limiter (per server instance).
 * Pairs with DB-level active-hold limits to defend against distributed bots.
 */

interface BucketEntry {
  timestamps: number[];
  blockedUntil?: number;
}

const store = new Map<string, BucketEntry>();
const MAX_KEYS = 10_000;
let lastPrune = Date.now();

function pruneStore(now: number) {
  if (now - lastPrune < 60_000 && store.size < MAX_KEYS) return;
  lastPrune = now;
  for (const [key, entry] of store.entries()) {
    const stillBlocked = entry.blockedUntil && entry.blockedUntil > now;
    const hasRecent = entry.timestamps.length > 0 && now - entry.timestamps[entry.timestamps.length - 1] < 15 * 60_000;
    if (!stillBlocked && !hasRecent) {
      store.delete(key);
    }
  }
}

export interface RateLimitOptions {
  /** Unique namespace, e.g. "booking-create" */
  namespace: string;
  /** Identifier such as client IP or userId */
  identifier: string;
  /** Max requests allowed in windowMs */
  limit: number;
  /** Sliding window duration in milliseconds */
  windowMs: number;
  /** Optional lockout duration once limit is exceeded */
  blockDurationMs?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function checkRateLimit(opts: RateLimitOptions): RateLimitResult {
  const now = Date.now();
  pruneStore(now);

  const key = `${opts.namespace}:${opts.identifier}`;
  const entry = store.get(key) || { timestamps: [] };

  if (entry.blockedUntil && entry.blockedUntil > now) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.blockedUntil - now) / 1000)),
    };
  }

  const cutoff = now - opts.windowMs;
  entry.timestamps = entry.timestamps.filter((t) => t > cutoff);

  if (entry.timestamps.length >= opts.limit) {
    const oldest = entry.timestamps[0] || now;
    const retryMs = opts.blockDurationMs
      ? opts.blockDurationMs
      : Math.max(1000, oldest + opts.windowMs - now);

    if (opts.blockDurationMs) {
      entry.blockedUntil = now + opts.blockDurationMs;
    }
    store.set(key, entry);

    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil(retryMs / 1000)),
    };
  }

  entry.timestamps.push(now);
  entry.blockedUntil = undefined;
  store.set(key, entry);

  return {
    allowed: true,
    remaining: Math.max(0, opts.limit - entry.timestamps.length),
    retryAfterSeconds: 0,
  };
}

export function resetRateLimit(namespace: string, identifier: string) {
  store.delete(`${namespace}:${identifier}`);
}
