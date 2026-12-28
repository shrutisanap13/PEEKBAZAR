import type { NextFunction, Request, Response } from 'express';
import { HttpError } from './security.ts';

interface RateLimitOptions {
  namespace: string;
  maxRequests: number;
  windowMs: number;
  keyFn?: (req: Request) => string;
}

const buckets = new Map<string, number[]>();

export function clearRateLimits(): void {
  buckets.clear();
}

// Periodically prune stale entries so memory stays bounded
const pruneTimer = setInterval(() => {
  const cutoff = Date.now() - 10 * 60 * 1000;
  for (const [key, timestamps] of buckets.entries()) {
    const active = timestamps.filter((t) => t > cutoff);
    if (active.length === 0) buckets.delete(key);
    else buckets.set(key, active);
  }
}, 5 * 60 * 1000);
pruneTimer.unref?.();

export function createRateLimiter(opts: RateLimitOptions) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const customKey = opts.keyFn ? opts.keyFn(req) : '';
    const key = `${opts.namespace}:${clientIp}:${customKey}`;
    const now = Date.now();
    const recent = (buckets.get(key) || []).filter((t) => now - t < opts.windowMs);

    if (recent.length >= opts.maxRequests) {
      const oldest = recent[0];
      const retryAfterSec = Math.max(1, Math.ceil((opts.windowMs - (now - oldest)) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      next(
        new HttpError(
          429,
          'RATE_LIMITED',
          `Too many requests. Please wait ${retryAfterSec} seconds before retrying.`
        )
      );
      return;
    }

    recent.push(now);
    buckets.set(key, recent);
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, opts.maxRequests - recent.length)));
    next();
  };
}
