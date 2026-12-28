import crypto from 'node:crypto';
import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { config } from '../config.ts';
import { withTransaction } from '../db.ts';
import { type AuthedRequest, requireAuth } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { asyncHandler, HttpError } from '../middleware/security.ts';
import {
  ALLOWED_REPORT_REASONS,
  sanitizeText,
  validateCreateListingInput,
  validateSafeImageUrl,
  validateStatusTransition,
} from '../utils/validation.ts';

function formatRelativeAgo(iso: string): string {
  const diffMs = Math.max(0, Date.now() - new Date(iso).getTime());
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min${mins === 1 ? '' : 's'} ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hr${hrs === 1 ? '' : 's'} ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return 'Yesterday';
  if (days < 30) return `${days} days ago`;
  return new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function mapListingRow(row: Record<string, unknown>, currentUserId?: string, savedSet?: Set<string>) {
  const publishedAt = String(row.published_at || row.created_at);
  const ownerId = row.owner_id ? String(row.owner_id) : null;
  const id = String(row.id);
  const isExpired =
    row.status === 'active' &&
    Boolean(row.expires_at) &&
    new Date(String(row.expires_at)).getTime() <= Date.now();
  const effectiveStatus = isExpired ? 'expired' : String(row.status);

  return {
    id,
    ownerId,
    cropId: row.crop_id ? String(row.crop_id) : null,
    nameEn: String(row.name_en),
    nameMr: String(row.name_mr),
    category: String(row.category),
    district: String(row.district),
    village: String(row.village),
    quantity: Number(row.quantity),
    unit: String(row.unit),
    price: Number(row.price),
    priceUnit: String(row.price_unit),
    grade: String(row.grade),
    postedAgo: formatRelativeAgo(publishedAt),
    publishedDate: new Date(publishedAt).toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }),
    publishedAt,
    expiresAt: String(row.expires_at || ''),
    createdAt: String(row.created_at || publishedAt),
    updatedAt: String(row.updated_at || publishedAt),
    verified: Boolean(row.verified),
    isOrganic: Boolean(row.is_organic),
    sellerName: String(row.seller_name),
    sellerNameMr: String(row.seller_name_mr || row.seller_name),
    sellerPhone: effectiveStatus === 'active' ? String(row.seller_phone) : '',
    sellerAvatar: String(row.seller_avatar || ''),
    imageUrl: String(row.image_url || ''),
    description: String(row.description || ''),
    status: effectiveStatus,
    views: Number(row.views || 0),
    calls: Number(row.calls || 0),
    ownedByFarmer: Boolean(currentUserId && ownerId && ownerId === currentUserId),
    isSaved: savedSet ? savedSet.has(id) : false,
  };
}

function getSavedSet(db: DatabaseSync, userId?: string): Set<string> {
  if (!userId) return new Set();
  const rows = db
    .prepare('SELECT listing_id FROM saved_listings WHERE user_id = ?')
    .all(userId) as { listing_id: string }[];
  return new Set(rows.map((r) => r.listing_id));
}

export function createListingsRouter(db: DatabaseSync): Router {
  const router = Router();

  const createListingLimiter = createRateLimiter({
    namespace: 'listing_create',
    maxRequests: 15,
    windowMs: 60 * 1000,
    keyFn: (req) => (req as AuthedRequest).user?.id || 'guest',
  });

  const reportLimiter = createRateLimiter({
    namespace: 'listing_report',
    maxRequests: 10,
    windowMs: 60 * 1000,
    keyFn: (req) => (req as AuthedRequest).user?.id || 'guest',
  });

  const contactLimiter = createRateLimiter({
    namespace: 'listing_contact',
    maxRequests: 60,
    windowMs: 60 * 1000,
  });

  // GET /api/listings — Search & discover active listings with pagination
  router.get(
    '/',
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const nowIso = new Date().toISOString();
      const q = sanitizeText(req.query.q, 100).toLowerCase();
      const district = sanitizeText(req.query.district, 80);
      const village = sanitizeText(req.query.village, 80);
      const category = sanitizeText(req.query.category, 60);
      const grade = sanitizeText(req.query.grade, 60);
      const sort = sanitizeText(req.query.sort, 20) || 'newest';
      const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
      const limit = Math.min(50, Math.max(1, Number.parseInt(String(req.query.limit || '24'), 10) || 24));
      const offset = (page - 1) * limit;

      const conditions: string[] = ["l.status = 'active'", 'l.expires_at > ?'];
      const params: (string | number)[] = [nowIso];

      if (q) {
        const like = `%${q}%`;
        conditions.push(
          `(LOWER(l.name_en) LIKE ? OR l.name_mr LIKE ? OR LOWER(l.district) LIKE ? OR LOWER(l.village) LIKE ? OR LOWER(l.category) LIKE ? OR LOWER(l.grade) LIKE ? OR LOWER(COALESCE(c.aliases, '')) LIKE ?)`
        );
        params.push(like, `%${sanitizeText(req.query.q, 100)}%`, like, like, like, like, like);
      }

      if (district && !district.toLowerCase().startsWith('all ')) {
        conditions.push('LOWER(l.district) = LOWER(?)');
        params.push(district);
      }

      if (village && !village.toLowerCase().startsWith('all ')) {
        conditions.push('LOWER(l.village) = LOWER(?)');
        params.push(village);
      }

      if (category && category !== 'All') {
        if (category === 'Organic') {
          conditions.push("(l.is_organic = 1 OR l.category = 'Organic')");
        } else {
          conditions.push('l.category = ?');
          params.push(category);
        }
      }

      if (grade) {
        const normalizedGrade = grade.toLowerCase().replace(/^grade\s+/, '');
        conditions.push('(LOWER(l.grade) LIKE ? OR LOWER(l.grade) LIKE ?)');
        params.push(`%${grade.toLowerCase()}%`, `%${normalizedGrade}%`);
      }

      const whereSql = conditions.join(' AND ');
      let orderSql = 'l.published_at DESC';
      if (sort === 'price-asc') orderSql = 'l.price ASC, l.published_at DESC';
      else if (sort === 'price-desc') orderSql = 'l.price DESC, l.published_at DESC';
      else if (sort === 'views-desc') orderSql = 'l.views DESC, l.published_at DESC';

      const totalRow = db
        .prepare(
          `SELECT COUNT(*) as total
           FROM listings l
           LEFT JOIN crops c ON c.id = l.crop_id
           WHERE ${whereSql}`
        )
        .get(...params) as { total: number };

      const activeTotalRow = db
        .prepare(`SELECT COUNT(*) as total FROM listings WHERE status = 'active' AND expires_at > ?`)
        .get(nowIso) as { total: number };

      const rows = db
        .prepare(
          `SELECT l.*
           FROM listings l
           LEFT JOIN crops c ON c.id = l.crop_id
           WHERE ${whereSql}
           ORDER BY ${orderSql}
           LIMIT ? OFFSET ?`
        )
        .all(...params, limit, offset) as Record<string, unknown>[];

      const savedSet = getSavedSet(db, authed.user?.id);
      const items = rows.map((row) => mapListingRow(row, authed.user?.id, savedSet));
      const totalPages = Math.max(1, Math.ceil(totalRow.total / limit));

      res.status(200).json({
        items,
        pagination: {
          page,
          limit,
          total: totalRow.total,
          totalPages,
          hasMore: page < totalPages,
        },
        activeTotal: activeTotalRow.total,
      });
    })
  );

  // GET /api/listings/mine — Authenticated farmer/owner listings & real stats
  router.get(
    '/mine',
    requireAuth,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const user = authed.user!;
      const isPrivileged = user.role === 'admin' || user.role === 'moderator';
      const scope = String(req.query.scope || 'own');

      const rows = (
        isPrivileged && scope === 'all'
          ? db.prepare(`SELECT * FROM listings WHERE status != 'removed' ORDER BY published_at DESC`).all()
          : db
              .prepare(`SELECT * FROM listings WHERE owner_id = ? AND status != 'removed' ORDER BY published_at DESC`)
              .all(user.id)
      ) as Record<string, unknown>[];

      const savedSet = getSavedSet(db, user.id);
      const items = rows.map((row) => mapListingRow(row, user.id, savedSet));

      const activeItems = items.filter((i) => i.status === 'active');
      const soldItems = items.filter((i) => i.status === 'sold');
      const inactiveItems = items.filter((i) => i.status === 'expired' || i.status === 'inactive');

      res.status(200).json({
        items,
        stats: {
          activeCount: activeItems.length,
          soldCount: soldItems.length,
          inactiveCount: inactiveItems.length,
          totalViews: items.reduce((sum, i) => sum + i.views, 0),
          totalCalls: items.reduce((sum, i) => sum + i.calls, 0),
          estimatedValue: activeItems.reduce((sum, i) => sum + i.price * i.quantity, 0),
        },
      });
    })
  );

  // GET /api/listings/saved — Authenticated user's watchlist
  router.get(
    '/saved',
    requireAuth,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const user = authed.user!;
      const rows = db
        .prepare(
          `SELECT l.*
           FROM saved_listings s
           JOIN listings l ON l.id = s.listing_id
           WHERE s.user_id = ? AND l.status != 'removed'
           ORDER BY s.created_at DESC`
        )
        .all(user.id) as Record<string, unknown>[];
      const savedSet = new Set(rows.map((r) => String(r.id)));
      const items = rows.map((r) => mapListingRow(r, user.id, savedSet));
      res.status(200).json({ ids: Array.from(savedSet), items });
    })
  );

  // GET /api/listings/:id — Listing detail view (increments views on active listings)
  router.get(
    '/:id',
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const id = sanitizeText(req.params.id, 100);
      const row = db.prepare('SELECT * FROM listings WHERE id = ?').get(id) as
        | Record<string, unknown>
        | undefined;

      if (!row || row.status === 'removed') {
        throw new HttpError(404, 'LISTING_NOT_FOUND', 'Listing not found or has been removed.');
      }

      const isOwner = authed.user && row.owner_id === authed.user.id;
      const isPrivileged =
        authed.user && (authed.user.role === 'admin' || authed.user.role === 'moderator');

      if (row.status === 'active') {
        db.prepare('UPDATE listings SET views = views + 1 WHERE id = ?').run(id);
        row.views = Number(row.views || 0) + 1;
      }

      const savedSet = getSavedSet(db, authed.user?.id);
      const item = mapListingRow(row, authed.user?.id, savedSet);
      const unavailable = item.status !== 'active' && !isOwner && !isPrivileged;

      res.status(200).json({
        item: unavailable ? { ...item, sellerPhone: '' } : item,
        unavailable,
      });
    })
  );

  // POST /api/listings — Create produce listing (with idempotency key deduplication)
  router.post(
    '/',
    createListingLimiter,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const validation = validateCreateListingInput((req.body || {}) as Record<string, unknown>);
      if (!validation.valid || !validation.data) {
        throw new HttpError(
          400,
          'VALIDATION_ERROR',
          'Please fix the highlighted listing fields.',
          validation.errors
        );
      }

      const data = validation.data;

      // Prevent duplicate listing creation via idempotency key
      if (data.idempotencyKey) {
        const existing = db
          .prepare('SELECT * FROM listings WHERE idempotency_key = ?')
          .get(data.idempotencyKey) as Record<string, unknown> | undefined;
        if (existing) {
          res.status(200).json({
            item: mapListingRow(existing, authed.user?.id),
            deduplicated: true,
          });
          return;
        }
      }

      // Resolve default crop image if none provided
      let imageUrl = data.imageUrl;
      if (!imageUrl && data.cropId) {
        const crop = db
          .prepare('SELECT default_image FROM crops WHERE id = ?')
          .get(data.cropId) as { default_image: string } | undefined;
        if (crop?.default_image) imageUrl = crop.default_image;
      }

      const now = new Date();
      const nowIso = now.toISOString();
      const expiresAt = new Date(
        now.getTime() + config.listingExpiryDays * 24 * 60 * 60 * 1000
      ).toISOString();
      const listingId = `lst-${crypto.randomUUID()}`;
      const ownerId = authed.user?.id || null;
      const sellerAvatar = authed.user?.avatarUrl || '';
      const verified = authed.user?.verified ? 1 : 0;

      const created = withTransaction(db, () => {
        db.prepare(
          `INSERT INTO listings (
            id, owner_id, crop_id, name_en, name_mr, category, district, village,
            quantity, unit, price, price_unit, grade, is_organic,
            seller_name, seller_name_mr, seller_phone, seller_avatar,
            image_url, description, status, verified, views, calls,
            idempotency_key, published_at, expires_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, 0, 0, ?, ?, ?, ?, ?)`
        ).run(
          listingId,
          ownerId,
          data.cropId,
          data.nameEn,
          data.nameMr,
          data.category,
          data.district,
          data.village,
          data.quantity,
          data.unit,
          data.price,
          data.priceUnit,
          data.grade,
          data.isOrganic ? 1 : 0,
          data.sellerName,
          data.sellerNameMr,
          data.sellerPhone,
          sellerAvatar,
          imageUrl,
          data.description,
          verified,
          data.idempotencyKey,
          nowIso,
          expiresAt,
          nowIso,
          nowIso
        );

        // Link uploaded image record if applicable
        if (imageUrl.startsWith('/api/uploads/')) {
          const filename = imageUrl.replace('/api/uploads/', '');
          db.prepare('UPDATE listing_images SET listing_id = ? WHERE filename = ?').run(
            listingId,
            filename
          );
        }

        // Audit log (no raw phone numbers)
        db.prepare(
          `INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, new_state, correlation_id, created_at)
           VALUES (?, ?, 'listing_created', 'listing', ?, 'active', ?, ?)`
        ).run(
          `aud-${crypto.randomUUID()}`,
          ownerId,
          listingId,
          authed.correlationId || '',
          nowIso
        );

        // Analytics event (no PII / phone)
        db.prepare(
          `INSERT INTO analytics_events (id, event_name, session_id, listing_id, properties_json, created_at)
           VALUES (?, 'listing_published', ?, ?, ?, ?)`
        ).run(
          `evt-${crypto.randomUUID()}`,
          sanitizeText(req.header('x-session-id') || '', 64),
          listingId,
          JSON.stringify({
            cropId: data.cropId,
            category: data.category,
            district: data.district,
            unit: data.unit,
            hasImage: Boolean(imageUrl),
          }),
          nowIso
        );

        return db.prepare('SELECT * FROM listings WHERE id = ?').get(listingId) as Record<string, unknown>;
      });

      res.status(201).json({
        item: mapListingRow(created, authed.user?.id),
        deduplicated: false,
      });
    })
  );

  // PATCH /api/listings/:id — Owner or admin edit
  router.patch(
    '/:id',
    requireAuth,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const user = authed.user!;
      const id = sanitizeText(req.params.id, 100);
      const row = db.prepare('SELECT * FROM listings WHERE id = ?').get(id) as
        | Record<string, unknown>
        | undefined;

      if (!row || row.status === 'removed') {
        throw new HttpError(404, 'LISTING_NOT_FOUND', 'Listing not found.');
      }

      const isPrivileged = user.role === 'admin' || user.role === 'moderator';
      if (row.owner_id !== user.id && !isPrivileged) {
        throw new HttpError(403, 'FORBIDDEN', 'You can only edit your own listings.');
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const errors: Record<string, string> = {};

      let price = Number(row.price);
      if (body.price !== undefined) {
        const p = Number(body.price);
        if (!Number.isFinite(p) || p <= 0 || p > 10_000_000) {
          errors.price = 'Price must be a valid positive amount';
        } else {
          price = p;
        }
      }

      let quantity = Number(row.quantity);
      if (body.quantity !== undefined) {
        const q = Number(body.quantity);
        if (!Number.isFinite(q) || q <= 0 || q > 10000) {
          errors.quantity = 'Quantity must be between 1 and 10,000';
        } else {
          quantity = q;
        }
      }

      let imageUrl = String(row.image_url || '');
      if (body.imageUrl !== undefined) {
        const safe = validateSafeImageUrl(body.imageUrl);
        if (safe === null) errors.imageUrl = 'Invalid image URL';
        else imageUrl = safe;
      }

      if (Object.keys(errors).length > 0) {
        throw new HttpError(400, 'VALIDATION_ERROR', 'Invalid listing update fields.', errors);
      }

      const description =
        body.description !== undefined ? sanitizeText(body.description, 500) : String(row.description || '');
      const grade =
        body.grade !== undefined ? sanitizeText(body.grade, 60) || String(row.grade) : String(row.grade);
      const village =
        body.village !== undefined ? sanitizeText(body.village, 80) || String(row.village) : String(row.village);
      const district =
        body.district !== undefined ? sanitizeText(body.district, 80) || String(row.district) : String(row.district);
      const isOrganic = body.isOrganic !== undefined ? (body.isOrganic ? 1 : 0) : Number(row.is_organic || 0);
      const nowIso = new Date().toISOString();

      db.prepare(
        `UPDATE listings
         SET price = ?, quantity = ?, description = ?, grade = ?, village = ?, district = ?,
             is_organic = ?, image_url = ?, updated_at = ?
         WHERE id = ?`
      ).run(price, quantity, description, grade, village, district, isOrganic, imageUrl, nowIso, id);

      db.prepare(
        `INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, reason, correlation_id, created_at)
         VALUES (?, ?, 'listing_updated', 'listing', ?, 'Fields updated', ?, ?)`
      ).run(`aud-${crypto.randomUUID()}`, user.id, id, authed.correlationId || '', nowIso);

      const updated = db.prepare('SELECT * FROM listings WHERE id = ?').get(id) as Record<string, unknown>;
      res.status(200).json({ item: mapListingRow(updated, user.id, getSavedSet(db, user.id)) });
    })
  );

  // PATCH /api/listings/:id/status — Status transitions (active, sold, inactive, expired, removed)
  router.patch(
    '/:id/status',
    requireAuth,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const user = authed.user!;
      const id = sanitizeText(req.params.id, 100);
      const nextStatus = sanitizeText(req.body?.status, 30);
      const reason = sanitizeText(req.body?.reason, 200);

      const row = db.prepare('SELECT * FROM listings WHERE id = ?').get(id) as
        | Record<string, unknown>
        | undefined;

      if (!row) {
        throw new HttpError(404, 'LISTING_NOT_FOUND', 'Listing not found.');
      }

      const isPrivileged = user.role === 'admin' || user.role === 'moderator';
      if (row.owner_id !== user.id && !isPrivileged) {
        throw new HttpError(403, 'FORBIDDEN', 'You do not have permission to change this listing status.');
      }

      const prevStatus = String(row.status);
      if (!validateStatusTransition(prevStatus, nextStatus, isPrivileged)) {
        throw new HttpError(
          400,
          'INVALID_STATUS_TRANSITION',
          `Cannot transition listing from '${prevStatus}' to '${nextStatus}'.`
        );
      }

      const now = new Date();
      const nowIso = now.toISOString();
      const nextExpiry =
        nextStatus === 'active'
          ? new Date(now.getTime() + config.listingExpiryDays * 24 * 60 * 60 * 1000).toISOString()
          : String(row.expires_at);

      withTransaction(db, () => {
        db.prepare(
          'UPDATE listings SET status = ?, expires_at = ?, updated_at = ? WHERE id = ?'
        ).run(nextStatus, nextExpiry, nowIso, id);

        db.prepare(
          `INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, previous_state, new_state, reason, correlation_id, created_at)
           VALUES (?, ?, 'listing_status_changed', 'listing', ?, ?, ?, ?, ?, ?)`
        ).run(
          `aud-${crypto.randomUUID()}`,
          user.id,
          id,
          prevStatus,
          nextStatus,
          reason,
          authed.correlationId || '',
          nowIso
        );
      });

      const updated = db.prepare('SELECT * FROM listings WHERE id = ?').get(id) as Record<string, unknown>;
      res.status(200).json({ item: mapListingRow(updated, user.id, getSavedSet(db, user.id)) });
    })
  );

  // DELETE /api/listings/:id — Soft delete listing (owner or admin)
  router.delete(
    '/:id',
    requireAuth,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const user = authed.user!;
      const id = sanitizeText(req.params.id, 100);
      const row = db.prepare('SELECT * FROM listings WHERE id = ?').get(id) as
        | Record<string, unknown>
        | undefined;

      if (!row || row.status === 'removed') {
        throw new HttpError(404, 'LISTING_NOT_FOUND', 'Listing not found.');
      }

      const isPrivileged = user.role === 'admin' || user.role === 'moderator';
      if (row.owner_id !== user.id && !isPrivileged) {
        throw new HttpError(403, 'FORBIDDEN', 'You can only remove your own listings.');
      }

      const nowIso = new Date().toISOString();
      withTransaction(db, () => {
        db.prepare("UPDATE listings SET status = 'removed', updated_at = ? WHERE id = ?").run(
          nowIso,
          id
        );
        db.prepare(
          `INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, previous_state, new_state, correlation_id, created_at)
           VALUES (?, ?, 'listing_removed', 'listing', ?, ?, 'removed', ?, ?)`
        ).run(
          `aud-${crypto.randomUUID()}`,
          user.id,
          id,
          String(row.status),
          authed.correlationId || '',
          nowIso
        );
      });

      res.status(200).json({ ok: true, id });
    })
  );

  // POST /api/listings/:id/contact — Record click-to-call / chat intent (North Star metric)
  router.post(
    '/:id/contact',
    contactLimiter,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const id = sanitizeText(req.params.id, 100);
      const channel = req.body?.channel === 'chat' ? 'chat' : 'call';
      const row = db.prepare('SELECT id, status, calls FROM listings WHERE id = ?').get(id) as
        | { id: string; status: string; calls: number }
        | undefined;

      if (!row || row.status !== 'active') {
        throw new HttpError(404, 'LISTING_UNAVAILABLE', 'This listing is no longer active.');
      }

      const nowIso = new Date().toISOString();
      const sessionId = sanitizeText(req.header('x-session-id') || '', 64);

      withTransaction(db, () => {
        db.prepare('UPDATE listings SET calls = calls + 1 WHERE id = ?').run(id);
        db.prepare(
          `INSERT INTO contact_events (id, listing_id, caller_user_id, channel, session_id, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).run(`cnt-${crypto.randomUUID()}`, id, authed.user?.id || null, channel, sessionId, nowIso);
        db.prepare(
          `INSERT INTO analytics_events (id, event_name, session_id, listing_id, properties_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).run(
          `evt-${crypto.randomUUID()}`,
          channel === 'call' ? 'call_clicked' : 'chat_clicked',
          sessionId,
          id,
          JSON.stringify({ channel }),
          nowIso
        );
      });

      res.status(200).json({ ok: true, calls: row.calls + 1 });
    })
  );

  // POST /api/listings/:id/report — Report suspicious/inappropriate listing (PRD FR-SAFE-01)
  router.post(
    '/:id/report',
    reportLimiter,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const id = sanitizeText(req.params.id, 100);
      const reason = sanitizeText(req.body?.reason, 40);
      const details = sanitizeText(req.body?.details, 400);

      if (!(ALLOWED_REPORT_REASONS as readonly string[]).includes(reason)) {
        throw new HttpError(400, 'INVALID_REASON', 'Please select a valid report reason.');
      }

      const row = db.prepare('SELECT id, status FROM listings WHERE id = ?').get(id) as
        | { id: string; status: string }
        | undefined;
      if (!row || row.status === 'removed') {
        throw new HttpError(404, 'LISTING_NOT_FOUND', 'Listing not found.');
      }

      const reportId = `rpt-${crypto.randomUUID()}`;
      const nowIso = new Date().toISOString();

      withTransaction(db, () => {
        db.prepare(
          `INSERT INTO reports (id, listing_id, reporter_user_id, reason, details, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'open', ?, ?)`
        ).run(reportId, id, authed.user?.id || null, reason, details, nowIso, nowIso);

        db.prepare(
          `INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, reason, correlation_id, created_at)
           VALUES (?, ?, 'listing_reported', 'listing', ?, ?, ?, ?)`
        ).run(
          `aud-${crypto.randomUUID()}`,
          authed.user?.id || null,
          id,
          reason,
          authed.correlationId || '',
          nowIso
        );

        db.prepare(
          `INSERT INTO analytics_events (id, event_name, session_id, listing_id, properties_json, created_at)
           VALUES (?, 'listing_reported', ?, ?, ?, ?)`
        ).run(
          `evt-${crypto.randomUUID()}`,
          sanitizeText(req.header('x-session-id') || '', 64),
          id,
          JSON.stringify({ reason }),
          nowIso
        );
      });

      res.status(201).json({
        reportId,
        status: 'open',
        message: 'Report submitted for moderator review. Thank you.',
      });
    })
  );

  // POST /api/listings/:id/save — Add listing to authenticated user's watchlist
  router.post(
    '/:id/save',
    requireAuth,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const user = authed.user!;
      const id = sanitizeText(req.params.id, 100);
      const exists = db.prepare("SELECT id FROM listings WHERE id = ? AND status != 'removed'").get(id);
      if (!exists) {
        throw new HttpError(404, 'LISTING_NOT_FOUND', 'Listing not found.');
      }
      db.prepare(
        `INSERT OR IGNORE INTO saved_listings (user_id, listing_id, created_at)
         VALUES (?, ?, ?)`
      ).run(user.id, id, new Date().toISOString());
      res.status(200).json({ ok: true, saved: true });
    })
  );

  // DELETE /api/listings/:id/save — Remove listing from watchlist
  router.delete(
    '/:id/save',
    requireAuth,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const user = authed.user!;
      const id = sanitizeText(req.params.id, 100);
      db.prepare('DELETE FROM saved_listings WHERE user_id = ? AND listing_id = ?').run(user.id, id);
      res.status(200).json({ ok: true, saved: false });
    })
  );

  return router;
}
