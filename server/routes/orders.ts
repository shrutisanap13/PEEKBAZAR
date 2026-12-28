import crypto from 'node:crypto';
import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { withTransaction } from '../db.ts';
import { type AuthedRequest, requireAuth } from '../middleware/auth.ts';
import { asyncHandler, HttpError } from '../middleware/security.ts';
import { createNotification, maskVpa } from '../services/notifications.ts';
import { sanitizeText } from '../utils/validation.ts';

const STATUS_MR: Record<string, string> = {
  Pending: 'पेमेंट प्रलंबित',
  Confirmed: 'निश्चित झाले',
  'In Transit': 'मार्गात आहे',
  Completed: 'पूर्ण झालेली',
  Cancelled: 'रद्द केली',
};

function isOrderParticipant(
  order: { buyer_id: string; seller_id: string | null },
  userId: string,
  role: string
): boolean {
  if (role === 'admin' || role === 'moderator') return true;
  return order.buyer_id === userId || (Boolean(order.seller_id) && order.seller_id === userId);
}

function buildTimeline(
  db: DatabaseSync,
  order: Record<string, unknown>
): { step: string; stepMr: string; time: string; completed: boolean; active?: boolean }[] {
  const events = db
    .prepare('SELECT step, step_mr, note, created_at FROM order_events WHERE order_id = ? ORDER BY created_at ASC')
    .all(String(order.id)) as { step: string; step_mr: string; note: string; created_at: string }[];

  const status = String(order.status);
  const rank =
    status === 'Completed' ? 4 : status === 'In Transit' ? 3 : status === 'Confirmed' ? 2 : 1;

  const findEventTime = (label: string) => {
    const match = events.find((e) => e.step.toLowerCase().includes(label.toLowerCase()));
    if (!match) return null;
    const dateStr = new Date(match.created_at).toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    return match.note ? `${dateStr} · ${match.note}` : dateStr;
  };

  return [
    {
      step: 'Order Placed',
      stepMr: 'ऑर्डर दिली',
      time: findEventTime('Order Placed') || new Date(String(order.created_at)).toLocaleDateString('en-GB'),
      completed: status !== 'Cancelled',
      active: rank === 1 && status !== 'Cancelled',
    },
    {
      step: 'Producer Confirmed',
      stepMr: 'उत्पादकाकडून निश्चित',
      time: findEventTime('Confirmed') || (order.paid ? `Paid via ${order.payment_method}` : 'Awaiting payment confirmation'),
      completed: rank >= 2,
      active: rank === 2,
    },
    {
      step: 'Loaded & Dispatched',
      stepMr: 'टेम्पोमध्ये लोड केली',
      time: findEventTime('Dispatched') || (rank >= 3 ? String(order.vehicle_info) : 'Pending dispatch'),
      completed: rank >= 3,
      active: rank === 3,
    },
    {
      step: 'Delivered & Verified',
      stepMr: 'वितरित आणि सत्यापित',
      time: findEventTime('Completed') || (rank >= 4 ? 'Delivered' : 'Pending delivery'),
      completed: rank >= 4,
      active: rank === 4,
    },
  ];
}

function mapOrderRow(db: DatabaseSync, row: Record<string, unknown>) {
  return {
    id: String(row.id),
    date: new Date(String(row.created_at)).toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }),
    status: String(row.status) as 'Pending' | 'Confirmed' | 'In Transit' | 'Completed',
    statusMr: String(row.status_mr || STATUS_MR[String(row.status)] || row.status),
    listingId: String(row.listing_id),
    threadId: row.thread_id ? String(row.thread_id) : null,
    buyerId: String(row.buyer_id),
    sellerId: row.seller_id ? String(row.seller_id) : null,
    productNameEn: String(row.product_name_en),
    productNameMr: String(row.product_name_mr || row.product_name_en),
    grade: String(row.grade),
    quantity: Number(row.quantity),
    unit: String(row.unit),
    ratePerUnit: Number(row.rate_per_unit),
    subtotal: Number(row.subtotal),
    transportFee: Number(row.transport_fee),
    total: Number(row.total),
    paymentMethod: String(row.payment_method),
    paid: Boolean(row.paid),
    producerName: String(row.producer_name),
    producerLocation: String(row.producer_location),
    producerPhone: String(row.producer_phone),
    imageUrl: String(row.image_url || ''),
    deliveryAddress: String(row.delivery_address || ''),
    vehicleInfo: String(row.vehicle_info || 'Pending assignment'),
    driverName: String(row.driver_name || 'To be assigned'),
    driverPhone: String(row.driver_phone || ''),
    routeProgress: Number(row.route_progress || 0),
    etaMinutes: row.eta_minutes !== null && row.eta_minutes !== undefined ? Number(row.eta_minutes) : undefined,
    distanceKm: row.distance_km !== null && row.distance_km !== undefined ? Number(row.distance_km) : undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    timeline: buildTimeline(db, row),
  };
}

export function createOrdersRouter(db: DatabaseSync): Router {
  const router = Router();

  // GET /api/orders — Authenticated user's orders
  router.get(
    '/',
    requireAuth,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const user = authed.user!;
      const isPrivileged = user.role === 'admin' || user.role === 'moderator';

      const rows = (
        isPrivileged && req.query.scope === 'all'
          ? db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all()
          : db
              .prepare('SELECT * FROM orders WHERE buyer_id = ? OR seller_id = ? ORDER BY created_at DESC')
              .all(user.id, user.id)
      ) as Record<string, unknown>[];

      res.status(200).json({ orders: rows.map((r) => mapOrderRow(db, r)) });
    })
  );

  // GET /api/orders/:id — Single order with payments
  router.get(
    '/:id',
    requireAuth,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const user = authed.user!;
      const id = sanitizeText(req.params.id, 60);
      const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as
        | Record<string, unknown>
        | undefined;
      if (!row) throw new HttpError(404, 'ORDER_NOT_FOUND', 'Order not found.');
      if (!isOrderParticipant({ buyer_id: String(row.buyer_id), seller_id: row.seller_id ? String(row.seller_id) : null }, user.id, user.role)) {
        throw new HttpError(403, 'FORBIDDEN', 'You do not have permission to view this order.');
      }

      const payments = db
        .prepare(
          `SELECT id, amount, method, vpa_masked as vpaMasked, reference_no as referenceNo,
                  status, settlement_mode as settlementMode, created_at as createdAt
           FROM payments WHERE order_id = ? ORDER BY created_at DESC`
        )
        .all(id);

      res.status(200).json({ order: mapOrderRow(db, row), payments });
    })
  );

  // POST /api/orders — Direct order creation from active listing (server-side pricing)
  router.post(
    '/',
    requireAuth,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const user = authed.user!;
      const listingId = sanitizeText(req.body?.listingId, 100);
      const rawKey = sanitizeText(req.body?.idempotencyKey, 100);
      const idempotencyKey = rawKey && /^[a-zA-Z0-9_-]{8,100}$/.test(rawKey) ? rawKey : null;

      if (idempotencyKey) {
        const existing = db
          .prepare('SELECT * FROM orders WHERE idempotency_key = ?')
          .get(idempotencyKey) as Record<string, unknown> | undefined;
        if (existing) {
          res.status(200).json({ order: mapOrderRow(db, existing), deduplicated: true });
          return;
        }
      }

      const listing = db
        .prepare("SELECT * FROM listings WHERE id = ? AND status = 'active'")
        .get(listingId) as Record<string, unknown> | undefined;
      if (!listing) {
        throw new HttpError(404, 'LISTING_UNAVAILABLE', 'Listing is not available for ordering.');
      }

      const availableQty = Number(listing.quantity);
      const requestedQty = Number(req.body?.quantity ?? Math.min(availableQty, 20));
      if (!Number.isFinite(requestedQty) || requestedQty <= 0 || requestedQty > availableQty) {
        throw new HttpError(
          400,
          'INVALID_QUANTITY',
          `Quantity must be between 1 and ${availableQty} ${listing.unit}.`
        );
      }

      // Strictly compute totals on the server from DB listing price
      const ratePerUnit = Number(listing.price);
      const subtotal = Math.round(requestedQty * ratePerUnit);
      const transportFee = 0; // Farm-gate / direct transport arranged with seller
      const total = subtotal + transportFee;
      const deliveryAddress =
        sanitizeText(req.body?.deliveryAddress, 300) ||
        user.deliveryAddress ||
        user.location ||
        'APMC Market Yard, Maharashtra';

      const orderId = `PB-${crypto.randomInt(10000, 99999)}`;
      const nowIso = new Date().toISOString();
      const sellerId = listing.owner_id ? String(listing.owner_id) : null;

      withTransaction(db, () => {
        db.prepare(
          `INSERT INTO orders (
            id, listing_id, buyer_id, seller_id,
            product_name_en, product_name_mr, grade, quantity, unit, rate_per_unit,
            subtotal, transport_fee, total, status, status_mr, paid, payment_method,
            producer_name, producer_location, producer_phone, image_url, delivery_address,
            vehicle_info, driver_name, driver_phone, route_progress, eta_minutes, distance_km,
            idempotency_key, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', 'पेमेंट प्रलंबित', 0, 'Pending UPI', ?, ?, ?, ?, ?, 'Pending assignment', 'To be assigned', '', 0, NULL, NULL, ?, ?, ?)`
        ).run(
          orderId,
          listingId,
          user.id,
          sellerId,
          String(listing.name_en),
          String(listing.name_mr),
          String(listing.grade),
          requestedQty,
          String(listing.unit),
          ratePerUnit,
          subtotal,
          transportFee,
          total,
          String(listing.seller_name),
          `${listing.village}, ${listing.district}`,
          String(listing.seller_phone),
          String(listing.image_url || ''),
          deliveryAddress,
          idempotencyKey,
          nowIso,
          nowIso
        );

        db.prepare(
          `INSERT INTO order_events (id, order_id, step, step_mr, note, actor_user_id, completed, created_at)
           VALUES (?, ?, 'Order Placed', 'ऑर्डर दिली', ?, ?, 1, ?)`
        ).run(
          `oev-${crypto.randomUUID()}`,
          orderId,
          `${requestedQty} ${listing.unit} requested by buyer`,
          user.id,
          nowIso
        );

        db.prepare(
          `INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, new_state, correlation_id, created_at)
           VALUES (?, ?, 'order_created', 'order', ?, 'Pending', ?, ?)`
        ).run(`aud-${crypto.randomUUID()}`, user.id, orderId, authed.correlationId || '', nowIso);

        if (sellerId && sellerId !== user.id) {
          createNotification(db, {
            userId: sellerId,
            title: `New Order #${orderId}`,
            message: `${user.name} ordered ${requestedQty} ${listing.unit} of ${listing.name_en}.`,
            targetScreen: 'order-details',
            entityId: orderId,
          });
        }
      });

      const created = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as Record<string, unknown>;
      res.status(201).json({ order: mapOrderRow(db, created), deduplicated: false });
    })
  );

  // POST /api/orders/:id/pay — Server-verified UPI payment (sandbox settlement)
  router.post(
    '/:id/pay',
    requireAuth,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const user = authed.user!;
      const id = sanitizeText(req.params.id, 60);
      const rawMethod = sanitizeText(req.body?.method, 60) || 'UPI';
      const rawVpa = sanitizeText(req.body?.vpa, 100);
      const rawKey = sanitizeText(req.body?.idempotencyKey, 100);
      const idempotencyKey = rawKey && /^[a-zA-Z0-9_-]{8,100}$/.test(rawKey) ? rawKey : null;

      const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as
        | Record<string, unknown>
        | undefined;
      if (!order) throw new HttpError(404, 'ORDER_NOT_FOUND', 'Order not found.');

      const isAdmin = user.role === 'admin';
      if (order.buyer_id !== user.id && !isAdmin) {
        throw new HttpError(403, 'FORBIDDEN', 'Only the buyer can submit payment for this order.');
      }

      if (idempotencyKey) {
        const dup = db
          .prepare('SELECT * FROM payments WHERE idempotency_key = ?')
          .get(idempotencyKey) as Record<string, unknown> | undefined;
        if (dup) {
          res.status(200).json({ order: mapOrderRow(db, order), payment: dup, deduplicated: true });
          return;
        }
      }

      if (order.paid) {
        throw new HttpError(409, 'ALREADY_PAID', 'This order has already been paid.');
      }
      if (order.status === 'Cancelled') {
        throw new HttpError(400, 'ORDER_CANCELLED', 'Cannot pay for a cancelled order.');
      }

      if (rawVpa && !/^[\w.\-]{2,}@[\w]{2,}$/i.test(rawVpa)) {
        throw new HttpError(400, 'INVALID_VPA', 'Enter a valid UPI ID (example: name@upi).');
      }

      // Amount always comes from DB order total — never trust client amount
      const amount = Number(order.total);
      const vpaMasked = rawVpa ? maskVpa(rawVpa) : '';
      const methodLabel = vpaMasked ? `UPI (${vpaMasked})` : rawMethod;
      const paymentId = `pay-${crypto.randomUUID()}`;
      const referenceNo = `UPI${Date.now()}${crypto.randomInt(100, 999)}`;
      const nowIso = new Date().toISOString();

      withTransaction(db, () => {
        db.prepare(
          `INSERT INTO payments (
            id, order_id, payer_user_id, amount, method, vpa_masked, reference_no,
            idempotency_key, status, settlement_mode, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'succeeded', 'sandbox', ?)`
        ).run(paymentId, id, user.id, amount, rawMethod, vpaMasked, referenceNo, idempotencyKey, nowIso);

        db.prepare(
          `UPDATE orders
           SET paid = 1, payment_method = ?, status = 'Confirmed', status_mr = ?, updated_at = ?
           WHERE id = ?`
        ).run(methodLabel, STATUS_MR.Confirmed, nowIso, id);

        db.prepare(
          `INSERT INTO order_events (id, order_id, step, step_mr, note, actor_user_id, completed, created_at)
           VALUES (?, ?, 'Producer Confirmed', 'उत्पादकाकडून निश्चित', ?, ?, 1, ?)`
        ).run(`oev-${crypto.randomUUID()}`, id, `Payment confirmed via ${methodLabel} (Ref ${referenceNo})`, user.id, nowIso);

        db.prepare(
          `INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, new_state, reason, correlation_id, created_at)
           VALUES (?, ?, 'order_paid', 'order', ?, 'Confirmed', ?, ?, ?)`
        ).run(`aud-${crypto.randomUUID()}`, user.id, id, `Ref ${referenceNo}`, authed.correlationId || '', nowIso);

        if (order.seller_id) {
          createNotification(db, {
            userId: String(order.seller_id),
            title: `Payment Received (#${id})`,
            message: `₹${amount.toLocaleString('en-IN')} confirmed via ${methodLabel}. Prepare dispatch.`,
            targetScreen: 'order-details',
            entityId: id,
          });
        }
      });

      const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as Record<string, unknown>;
      res.status(200).json({
        order: mapOrderRow(db, updated),
        payment: {
          id: paymentId,
          referenceNo,
          amount,
          method: methodLabel,
          settlementMode: 'sandbox',
          status: 'succeeded',
        },
        deduplicated: false,
      });
    })
  );

  // PATCH /api/orders/:id/status — Fulfillment transitions
  router.patch(
    '/:id/status',
    requireAuth,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const user = authed.user!;
      const id = sanitizeText(req.params.id, 60);
      const nextStatus = sanitizeText(req.body?.status, 30);
      const note = sanitizeText(req.body?.note, 200);

      const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as
        | Record<string, unknown>
        | undefined;
      if (!order) throw new HttpError(404, 'ORDER_NOT_FOUND', 'Order not found.');

      const isAdmin = user.role === 'admin' || user.role === 'moderator';
      const isSeller = Boolean(order.seller_id && order.seller_id === user.id);
      const isBuyer = order.buyer_id === user.id;

      if (!isAdmin && !isSeller && !isBuyer) {
        throw new HttpError(403, 'FORBIDDEN', 'You do not have access to this order.');
      }

      if (nextStatus === 'Cancelled') {
        if (order.status !== 'Pending') {
          throw new HttpError(400, 'CANNOT_CANCEL', 'Only pending unpaid orders can be cancelled.');
        }
      } else if (['Confirmed', 'In Transit', 'Completed'].includes(nextStatus)) {
        if (!isAdmin && !isSeller) {
          throw new HttpError(403, 'FORBIDDEN', 'Only the seller or admin can update fulfillment status.');
        }
      } else {
        throw new HttpError(400, 'INVALID_STATUS', 'Unsupported order status.');
      }

      const nowIso = new Date().toISOString();
      const eventLabel =
        nextStatus === 'In Transit'
          ? { step: 'Loaded & Dispatched', stepMr: 'टेम्पोमध्ये लोड केली' }
          : nextStatus === 'Completed'
          ? { step: 'Delivered & Verified', stepMr: 'वितरित आणि सत्यापित' }
          : { step: nextStatus, stepMr: STATUS_MR[nextStatus] || nextStatus };

      withTransaction(db, () => {
        const nextProgress =
          nextStatus === 'Completed' ? 100 : nextStatus === 'In Transit' ? Math.max(25, Number(order.route_progress || 25)) : Number(order.route_progress || 0);
        db.prepare('UPDATE orders SET status = ?, status_mr = ?, route_progress = ?, updated_at = ? WHERE id = ?').run(
          nextStatus,
          STATUS_MR[nextStatus] || nextStatus,
          nextProgress,
          nowIso,
          id
        );
        db.prepare(
          `INSERT INTO order_events (id, order_id, step, step_mr, note, actor_user_id, completed, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
        ).run(`oev-${crypto.randomUUID()}`, id, eventLabel.step, eventLabel.stepMr, note, user.id, nowIso);
        db.prepare(
          `INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, previous_state, new_state, reason, correlation_id, created_at)
           VALUES (?, ?, 'order_status_changed', 'order', ?, ?, ?, ?, ?, ?)`
        ).run(`aud-${crypto.randomUUID()}`, user.id, id, String(order.status), nextStatus, note, authed.correlationId || '', nowIso);

        createNotification(db, {
          userId: String(order.buyer_id),
          title: `Order #${id} ${nextStatus}`,
          message: note || `Your order for ${order.product_name_en} is now ${nextStatus}.`,
          targetScreen: nextStatus === 'In Transit' ? 'live-tracking' : 'order-details',
          entityId: id,
        });
      });

      const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as Record<string, unknown>;
      res.status(200).json({ order: mapOrderRow(db, updated) });
    })
  );

  // PATCH /api/orders/:id/tracking — Seller/admin updates live transport metadata
  router.patch(
    '/:id/tracking',
    requireAuth,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const user = authed.user!;
      const id = sanitizeText(req.params.id, 60);
      const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as
        | Record<string, unknown>
        | undefined;
      if (!order) throw new HttpError(404, 'ORDER_NOT_FOUND', 'Order not found.');

      const isAdmin = user.role === 'admin' || user.role === 'moderator';
      const isSeller = Boolean(order.seller_id && order.seller_id === user.id);
      if (!isAdmin && !isSeller) {
        throw new HttpError(403, 'FORBIDDEN', 'Only the seller or admin can update transport tracking.');
      }

      const vehicleInfo =
        req.body?.vehicleInfo !== undefined ? sanitizeText(req.body.vehicleInfo, 80) : String(order.vehicle_info);
      const driverName =
        req.body?.driverName !== undefined ? sanitizeText(req.body.driverName, 80) : String(order.driver_name);
      const driverPhone =
        req.body?.driverPhone !== undefined ? sanitizeText(req.body.driverPhone, 20) : String(order.driver_phone);
      const routeProgress =
        req.body?.routeProgress !== undefined
          ? Math.max(0, Math.min(100, Math.round(Number(req.body.routeProgress))))
          : Number(order.route_progress || 0);
      const etaMinutes =
        req.body?.etaMinutes !== undefined
          ? Math.max(0, Math.round(Number(req.body.etaMinutes)))
          : order.eta_minutes !== null && order.eta_minutes !== undefined
          ? Number(order.eta_minutes)
          : null;
      const distanceKm =
        req.body?.distanceKm !== undefined
          ? Math.max(0, Math.round(Number(req.body.distanceKm)))
          : order.distance_km !== null && order.distance_km !== undefined
          ? Number(order.distance_km)
          : null;

      db.prepare(
        `UPDATE orders
         SET vehicle_info = ?, driver_name = ?, driver_phone = ?, route_progress = ?,
             eta_minutes = ?, distance_km = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        vehicleInfo,
        driverName,
        driverPhone,
        routeProgress,
        etaMinutes,
        distanceKm,
        new Date().toISOString(),
        id
      );

      const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as Record<string, unknown>;
      res.status(200).json({ order: mapOrderRow(db, updated) });
    })
  );

  // GET /api/orders/:id/invoice — Downloadable real invoice
  router.get(
    '/:id/invoice',
    requireAuth,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const user = authed.user!;
      const id = sanitizeText(req.params.id, 60);
      const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as
        | Record<string, unknown>
        | undefined;
      if (!row) throw new HttpError(404, 'ORDER_NOT_FOUND', 'Order not found.');
      if (!isOrderParticipant({ buyer_id: String(row.buyer_id), seller_id: row.seller_id ? String(row.seller_id) : null }, user.id, user.role)) {
        throw new HttpError(403, 'FORBIDDEN', 'You do not have permission to download this invoice.');
      }

      const content = [
        'PEEKBAZAR AGRICULTURAL MARKETPLACE - ORDER RECEIPT',
        '--------------------------------------------------',
        `Order ID: #${row.id}`,
        `Date: ${new Date(String(row.created_at)).toLocaleString('en-GB')}`,
        `Status: ${row.status} (${row.status_mr})`,
        `Payment: ${row.paid ? `PAID (${row.payment_method})` : 'UNPAID'}`,
        '',
        `Produce: ${row.product_name_en} (${row.product_name_mr})`,
        `Grade: ${row.grade}`,
        `Quantity: ${row.quantity} ${row.unit}`,
        `Rate: Rs. ${Number(row.rate_per_unit).toLocaleString('en-IN')}`,
        `Subtotal: Rs. ${Number(row.subtotal).toLocaleString('en-IN')}`,
        `Transport: Rs. ${Number(row.transport_fee).toLocaleString('en-IN')}`,
        `Grand Total: Rs. ${Number(row.total).toLocaleString('en-IN')}`,
        '',
        `Producer: ${row.producer_name} (${row.producer_location})`,
        `Vehicle: ${row.vehicle_info}`,
        `Delivery Address: ${row.delivery_address}`,
      ].join('\n');

      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="Peekbazar-Invoice-${id}.txt"`);
      res.status(200).send(content);
    })
  );

  return router;
}
