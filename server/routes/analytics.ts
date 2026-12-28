import crypto from 'node:crypto';
import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { asyncHandler, HttpError } from '../middleware/security.ts';
import { sanitizeText } from '../utils/validation.ts';

const ALLOWED_EVENTS = new Set([
  'home_viewed',
  'listing_form_started',
  'listing_submit_attempted',
  'listing_published',
  'search_submitted',
  'search_results_viewed',
  'listing_detail_viewed',
  'call_clicked',
  'listing_reported',
]);

export function createAnalyticsRouter(db: DatabaseSync): Router {
  const router = Router();

  const limiter = createRateLimiter({
    namespace: 'analytics',
    maxRequests: 120,
    windowMs: 60 * 1000,
  });

  router.post(
    '/events',
    limiter,
    asyncHandler((req, res) => {
      const eventName = sanitizeText(req.body?.eventName, 60);
      if (!ALLOWED_EVENTS.has(eventName)) {
        throw new HttpError(400, 'INVALID_EVENT', 'Unsupported analytics event name');
      }

      const sessionId = sanitizeText(req.header('x-session-id') || req.body?.sessionId || '', 64);
      const listingId =
        typeof req.body?.listingId === 'string' && req.body.listingId.length <= 100
          ? req.body.listingId
          : null;

      // Strip any phone/PII keys defensively
      const rawProps =
        req.body?.properties && typeof req.body.properties === 'object'
          ? (req.body.properties as Record<string, unknown>)
          : {};
      const safeProps: Record<string, string | number | boolean> = {};
      for (const [k, v] of Object.entries(rawProps)) {
        if (/phone|mobile|otp|aadhaar|token|password/i.test(k)) continue;
        if (typeof v === 'string') safeProps[k] = sanitizeText(v, 100);
        else if (typeof v === 'number' || typeof v === 'boolean') safeProps[k] = v;
      }

      let validListingId: string | null = null;
      if (listingId) {
        const exists = db.prepare('SELECT id FROM listings WHERE id = ?').get(listingId);
        if (exists) validListingId = listingId;
      }

      db.prepare(
        `INSERT INTO analytics_events (id, event_name, session_id, listing_id, properties_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(
        `evt-${crypto.randomUUID()}`,
        eventName,
        sessionId,
        validListingId,
        JSON.stringify(safeProps),
        new Date().toISOString()
      );

      res.status(202).json({ ok: true });
    })
  );

  return router;
}
