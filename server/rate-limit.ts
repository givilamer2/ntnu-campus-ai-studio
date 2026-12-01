/**
 * Small in-memory fixed-window rate limiter.
 *
 * The deployed server is a single Bun process, so a process-local limiter is
 * enough to stop password guessing and API abuse. If the backend ever scales to
 * multiple instances this should move to a shared store.
 */

export interface RateLimitRule {
  name: string;
  limit: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
  limit: number;
  resetMs: number;
}

interface Bucket {
  count: number;
  resetMs: number;
}

export class RateLimiter {
  private buckets = new Map<string, Bucket>();
  private lastPruneMs = 0;

  check(key: string, rule: RateLimitRule): RateLimitResult {
    const now = Date.now();
    this.prune(now);
    const fullKey = `${rule.name}:${key}`;
    let bucket = this.buckets.get(fullKey);
    if (!bucket || bucket.resetMs <= now) {
      bucket = { count: 0, resetMs: now + rule.windowMs };
      this.buckets.set(fullKey, bucket);
    }
    bucket.count += 1;
    const allowed = bucket.count <= rule.limit;
    return {
      allowed,
      remaining: Math.max(0, rule.limit - bucket.count),
      retryAfterMs: allowed ? 0 : Math.max(0, bucket.resetMs - now),
      limit: rule.limit,
      resetMs: bucket.resetMs,
    };
  }

  reset(key?: string, name?: string): void {
    if (!key) {
      this.buckets.clear();
      return;
    }
    if (name) {
      this.buckets.delete(`${name}:${key}`);
      return;
    }
    for (const existing of this.buckets.keys()) {
      if (existing.endsWith(`:${key}`)) this.buckets.delete(existing);
    }
  }

  size(): number {
    return this.buckets.size;
  }

  private prune(now: number): void {
    if (now - this.lastPruneMs < 60_000) return;
    this.lastPruneMs = now;
    for (const [key, bucket] of this.buckets) {
      if (bucket.resetMs <= now) this.buckets.delete(key);
    }
  }
}

/**
 * Client address for rate-limit buckets.
 *
 * Express resolves `req.ip` through its configured `trust proxy` policy. Never
 * read `X-Forwarded-For` directly: clients can set that header themselves, and
 * with Caddy appending to it the left-most value is attacker-controlled.
 */
export function clientAddress(req: {
  ip?: string;
  socket?: { remoteAddress?: string };
}): string {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}
