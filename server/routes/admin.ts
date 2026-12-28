import crypto from 'node:crypto';
import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { withTransaction } from '../db.ts';
import { type AuthedRequest, requireRole } from '../middleware/auth.ts';
import { asyncHandler, HttpError, maskPhone } from '../middleware/security.ts';
import { createNotification } from '../services/notifications.ts';
import { sanitizeText } from '../utils/validation.ts';

const ALLOWED_ACTIONS = [
  'no_action',
  'hide_listing',
  'restore_listing',
  'remove_listing',
  'approve_listing',
] as const;

export function createAdminRouter(db: DatabaseSync): Router {
  const router = Router();

  // Strictly enforce server-side RBAC for every admin route
  router.use(requireRole('admin', 'moderator'));

  // GET /api/admin/overview — Real KPIs computed from SQLite
  router.get(
    '/overview',
    asyncHandler((_req, res) => {
      const farmers = (db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'farmer'").get() as { c: number }).c;
      const buyers = (db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'buyer'").get() as { c: number }).c;
      const activeListings = (db.prepare("SELECT COUNT(*) as c FROM listings WHERE status = 'active'").get() as { c: number }).c;
      const openReports = (db.prepare("SELECT COUNT(*) as c FROM reports WHERE status = 'open'").get() as { c: number }).c;
      const pendingSchemes = (
        db.prepare("SELECT COUNT(*) as c FROM scheme_applications WHERE status IN ('Under Review', 'Needs Review')").get() as {
          c: number;
        }
      ).c;
      const totalCalls = (db.prepare('SELECT COALESCE(SUM(calls), 0) as c FROM listings').get() as { c: number }).c;
      const ordersAgg = db
        .prepare("SELECT COUNT(*) as count, COALESCE(SUM(total), 0) as volume FROM orders WHERE status != 'Cancelled'")
        .get() as { count: number; volume: number };

      const funnelRows = db
        .prepare('SELECT event_name as eventName, COUNT(*) as count FROM analytics_events GROUP BY event_name')
        .all() as { eventName: string; count: number }[];
      const funnel: Record<string, number> = {};
      for (const row of funnelRows) funnel[row.eventName] = row.count;

      res.status(200).json({
        kpis: {
          totalFarmers: farmers,
          totalBuyers: buyers,
          activeListings,
          openReports,
          pendingSchemes,
          totalOrders: ordersAgg.count,
          orderVolumeInr: ordersAgg.volume,
          totalCalls,
        },
        funnel,
      });
    })
  );

  // GET /api/admin/reports — Reports moderation queue
  router.get(
    '/reports',
    asyncHandler((req, res) => {
      const status = sanitizeText(req.query.status, 20) || 'open';
      const rows = (
        status === 'all'
          ? db
              .prepare(
                `SELECT r.*, l.name_en, l.name_mr, l.district, l.village, l.price, l.price_unit,
                        l.quantity, l.unit, l.image_url, l.seller_name, l.status as listing_status
                 FROM reports r
                 JOIN listings l ON l.id = r.listing_id
                 ORDER BY r.created_at DESC`
              )
              .all()
          : db
              .prepare(
                `SELECT r.*, l.name_en, l.name_mr, l.district, l.village, l.price, l.price_unit,
                        l.quantity, l.unit, l.image_url, l.seller_name, l.status as listing_status
                 FROM reports r
                 JOIN listings l ON l.id = r.listing_id
                 WHERE r.status = ?
                 ORDER BY r.created_at DESC`
              )
              .all(status)
      ) as Record<string, unknown>[];

      res.status(200).json({
        reports: rows.map((r) => ({
          id: String(r.id),
          listingId: String(r.listing_id),
          listingNameEn: String(r.name_en),
          listingNameMr: String(r.name_mr),
          location: `${r.village}, ${r.district}`,
          sellerName: String(r.seller_name),
          priceLabel: `₹${Number(r.price).toLocaleString('en-IN')} / ${r.price_unit} • ${r.quantity} ${r.unit}`,
          imageUrl: String(r.image_url || ''),
          listingStatus: String(r.listing_status),
          reason: String(r.reason),
          details: String(r.details || ''),
          status: String(r.status),
          resolution: String(r.resolution || ''),
          createdAt: String(r.created_at),
        })),
      });
    })
  );

  // POST /api/admin/reports/:id/resolve — Immutable moderation decision
  router.post(
    '/reports/:id/resolve',
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const actor = authed.user!;
      const reportId = sanitizeText(req.params.id, 100);
      const action = sanitizeText(req.body?.action, 40) as (typeof ALLOWED_ACTIONS)[number];
      const reason = sanitizeText(req.body?.reason, 300) || `Resolved via moderation (${action})`;

      if (!(ALLOWED_ACTIONS as readonly string[]).includes(action)) {
        throw new HttpError(400, 'INVALID_ACTION', 'Unsupported moderation action.');
      }

      const report = db.prepare('SELECT * FROM reports WHERE id = ?').get(reportId) as
        | Record<string, unknown>
        | undefined;
      if (!report) throw new HttpError(404, 'REPORT_NOT_FOUND', 'Report not found.');

      const listingId = String(report.listing_id);
      const listing = db.prepare('SELECT id, owner_id, name_en, status FROM listings WHERE id = ?').get(listingId) as
        | { id: string; owner_id: string | null; name_en: string; status: string }
        | undefined;
      if (!listing) throw new HttpError(404, 'LISTING_NOT_FOUND', 'Listing not found.');

      const nowIso = new Date().toISOString();
      const nextListingStatus =
        action === 'hide_listing'
          ? 'inactive'
          : action === 'remove_listing'
          ? 'removed'
          : action === 'restore_listing' || action === 'approve_listing'
          ? 'active'
          : listing.status;

      withTransaction(db, () => {
        db.prepare(
          `UPDATE reports SET status = 'closed', resolution = ?, resolved_by = ?, updated_at = ? WHERE id = ?`
        ).run(`${action}: ${reason}`, actor.id, nowIso, reportId);

        if (nextListingStatus !== listing.status) {
          db.prepare('UPDATE listings SET status = ?, updated_at = ? WHERE id = ?').run(
            nextListingStatus,
            nowIso,
            listingId
          );
        }

        // Append-only moderation_actions record
        db.prepare(
          `INSERT INTO moderation_actions (id, report_id, listing_id, actor_user_id, action, reason, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(`mod-${crypto.randomUUID()}`, reportId, listingId, actor.id, action, reason, nowIso);

        db.prepare(
          `INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, previous_state, new_state, reason, correlation_id, created_at)
           VALUES (?, ?, ?, 'listing', ?, ?, ?, ?, ?, ?)`
        ).run(
          `aud-${crypto.randomUUID()}`,
          actor.id,
          `moderation_${action}`,
          listingId,
          listing.status,
          nextListingStatus,
          reason,
          authed.correlationId || '',
          nowIso
        );

        if (listing.owner_id && nextListingStatus !== listing.status) {
          createNotification(db, {
            userId: listing.owner_id,
            title: 'Listing Moderation Update',
            message: `Your listing "${listing.name_en}" status was updated to ${nextListingStatus} (${reason}).`,
            targetScreen: 'seller',
            entityId: listingId,
          });
        }
      });

      res.status(200).json({ ok: true, reportId, action, listingStatus: nextListingStatus });
    })
  );

  // GET /api/admin/listings — All listings for moderation
  router.get(
    '/listings',
    asyncHandler((req, res) => {
      const status = sanitizeText(req.query.status, 20);
      const rows = (
        status && status !== 'all'
          ? db.prepare('SELECT id, name_en as nameEn, name_mr as nameMr, district, village, price, price_unit as priceUnit, quantity, unit, seller_name as sellerName, status, views, calls, image_url as imageUrl, published_at as publishedAt FROM listings WHERE status = ? ORDER BY published_at DESC LIMIT 100').all(status)
          : db.prepare('SELECT id, name_en as nameEn, name_mr as nameMr, district, village, price, price_unit as priceUnit, quantity, unit, seller_name as sellerName, status, views, calls, image_url as imageUrl, published_at as publishedAt FROM listings ORDER BY published_at DESC LIMIT 100').all()
      );
      res.status(200).json({ listings: rows });
    })
  );

  // POST /api/admin/listings/:id/moderate — Direct listing moderation
  router.post(
    '/listings/:id/moderate',
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const actor = authed.user!;
      const listingId = sanitizeText(req.params.id, 100);
      const action = sanitizeText(req.body?.action, 40) as (typeof ALLOWED_ACTIONS)[number];
      const reason = sanitizeText(req.body?.reason, 300) || `Admin action: ${action}`;

      if (!(ALLOWED_ACTIONS as readonly string[]).includes(action)) {
        throw new HttpError(400, 'INVALID_ACTION', 'Unsupported moderation action.');
      }

      const listing = db.prepare('SELECT id, owner_id, name_en, status FROM listings WHERE id = ?').get(listingId) as
        | { id: string; owner_id: string | null; name_en: string; status: string }
        | undefined;
      if (!listing) throw new HttpError(404, 'LISTING_NOT_FOUND', 'Listing not found.');

      const nextStatus =
        action === 'hide_listing'
          ? 'inactive'
          : action === 'remove_listing'
          ? 'removed'
          : 'active';
      const nowIso = new Date().toISOString();

      withTransaction(db, () => {
        db.prepare('UPDATE listings SET status = ?, updated_at = ? WHERE id = ?').run(nextStatus, nowIso, listingId);
        db.prepare(
          `INSERT INTO moderation_actions (id, report_id, listing_id, actor_user_id, action, reason, created_at)
           VALUES (?, NULL, ?, ?, ?, ?, ?)`
        ).run(`mod-${crypto.randomUUID()}`, listingId, actor.id, action, reason, nowIso);
        db.prepare(
          `INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, previous_state, new_state, reason, correlation_id, created_at)
           VALUES (?, ?, ?, 'listing', ?, ?, ?, ?, ?, ?)`
        ).run(`aud-${crypto.randomUUID()}`, actor.id, `moderation_${action}`, listingId, listing.status, nextStatus, reason, authed.correlationId || '', nowIso);
      });

      res.status(200).json({ ok: true, listingId, status: nextStatus });
    })
  );

  // GET /api/admin/users — Users directory (phones masked)
  router.get(
    '/users',
    asyncHandler((_req, res) => {
      const rows = db
        .prepare('SELECT id, phone, name, name_mr, role, district, village, verified, created_at FROM users ORDER BY created_at DESC LIMIT 100')
        .all() as Record<string, unknown>[];

      res.status(200).json({
        users: rows.map((u) => ({
          id: String(u.id),
          maskedPhone: maskPhone(String(u.phone)),
          name: String(u.name),
          nameMr: String(u.name_mr || ''),
          role: String(u.role),
          location: [u.village, u.district].filter(Boolean).join(', ') || 'Maharashtra',
          verified: Boolean(u.verified),
          createdAt: String(u.created_at),
        })),
      });
    })
  );

  // GET /api/admin/audit-logs — Append-only audit & activity trail
  router.get(
    '/audit-logs',
    asyncHandler((_req, res) => {
      const rows = db
        .prepare(
          `SELECT a.id, a.action, a.entity_type as entityType, a.entity_id as entityId,
                  a.previous_state as previousState, a.new_state as newState, a.reason,
                  a.created_at as createdAt, u.name as actorName, u.role as actorRole
           FROM audit_logs a
           LEFT JOIN users u ON u.id = a.actor_user_id
           ORDER BY a.created_at DESC
           LIMIT 100`
        )
        .all();

      res.status(200).json({ logs: rows });
    })
  );

  // GET /api/admin/schemes — Scheme applications review queue (Module 3)
  router.get(
    '/schemes',
    asyncHandler((req, res) => {
      const status = sanitizeText(req.query.status, 30) || 'all';
      const rows = (
        status !== 'all'
          ? db
              .prepare(
                `SELECT sa.*, s.name_en as scheme_name_en, s.name_mr as scheme_name_mr,
                        (SELECT COUNT(*) FROM scheme_documents sd WHERE sd.application_ref = sa.ref_no) as doc_count
                 FROM scheme_applications sa
                 JOIN schemes s ON s.id = sa.scheme_id
                 WHERE sa.status = ?
                 ORDER BY sa.created_at DESC`
              )
              .all(status)
          : db
              .prepare(
                `SELECT sa.*, s.name_en as scheme_name_en, s.name_mr as scheme_name_mr,
                        (SELECT COUNT(*) FROM scheme_documents sd WHERE sd.application_ref = sa.ref_no) as doc_count
                 FROM scheme_applications sa
                 JOIN schemes s ON s.id = sa.scheme_id
                 ORDER BY sa.created_at DESC`
              )
              .all()
      ) as Record<string, unknown>[];

      res.status(200).json({
        applications: rows.map((r) => ({
          refNo: String(r.ref_no),
          schemeId: String(r.scheme_id),
          schemeNameEn: String(r.scheme_name_en),
          schemeNameMr: String(r.scheme_name_mr),
          applicantName: String(r.applicant_name),
          aadhaarMasked: String(r.aadhaar_masked),
          districtTaluka: String(r.district_taluka),
          surveyGutNo: String(r.survey_gut_no),
          landArea: Number(r.land_area),
          ownership: String(r.ownership),
          computedSubsidyPct: Number(r.computed_subsidy_pct),
          subsidyAmount: Number(r.subsidy_amount),
          docCount: Number(r.doc_count || 0),
          status: String(r.status),
          reviewNote: String(r.review_note || ''),
          createdAt: String(r.created_at),
        })),
      });
    })
  );

  // POST /api/admin/schemes/:refNo/review — Approve, flag, or reject scheme application
  router.post(
    '/schemes/:refNo/review',
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const actor = authed.user!;
      const refNo = sanitizeText(req.params.refNo, 60);
      const status = sanitizeText(req.body?.status, 30);
      const reviewNote = sanitizeText(req.body?.note, 300) || `Reviewed as ${status}`;

      if (!['Approved', 'Needs Review', 'Rejected'].includes(status)) {
        throw new HttpError(400, 'INVALID_STATUS', 'Status must be Approved, Needs Review, or Rejected.');
      }

      const appRow = db
        .prepare('SELECT * FROM scheme_applications WHERE ref_no = ?')
        .get(refNo) as Record<string, unknown> | undefined;
      if (!appRow) {
        throw new HttpError(404, 'APPLICATION_NOT_FOUND', 'Scheme application not found.');
      }

      const nowIso = new Date().toISOString();
      withTransaction(db, () => {
        db.prepare(
          `UPDATE scheme_applications
           SET status = ?, reviewer_id = ?, review_note = ?, updated_at = ?
           WHERE ref_no = ?`
        ).run(status, actor.id, reviewNote, nowIso, refNo);

        db.prepare(
          `INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, previous_state, new_state, reason, correlation_id, created_at)
           VALUES (?, ?, 'scheme_application_reviewed', 'scheme_application', ?, ?, ?, ?, ?, ?)`
        ).run(
          `aud-${crypto.randomUUID()}`,
          actor.id,
          refNo,
          String(appRow.status),
          status,
          reviewNote,
          authed.correlationId || '',
          nowIso
        );

        createNotification(db, {
          userId: String(appRow.applicant_user_id),
          title: `Scheme Update (${refNo}): ${status}`,
          message: reviewNote,
          targetScreen: 'scheme-success',
          entityId: refNo,
        });
      });

      res.status(200).json({ ok: true, refNo, status, reviewNote });
    })
  );

  return router;
}
