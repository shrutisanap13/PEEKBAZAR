import crypto from 'node:crypto';
import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { withTransaction } from '../db.ts';
import { type AuthedRequest, requireAuth } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { asyncHandler, HttpError } from '../middleware/security.ts';
import { createNotification } from '../services/notifications.ts';
import { sanitizeText } from '../utils/validation.ts';

function isThreadParticipant(
  thread: { buyer_id: string; seller_id: string | null },
  userId: string,
  role: string
): boolean {
  if (role === 'admin' || role === 'moderator') return true;
  return thread.buyer_id === userId || (Boolean(thread.seller_id) && thread.seller_id === userId);
}

function mapOfferRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    threadId: String(row.thread_id),
    listingId: String(row.listing_id),
    proposedByUserId: String(row.proposed_by_user_id),
    proposedByRole: String(row.proposed_by_role) as 'buyer' | 'seller',
    pricePerUnit: Number(row.price_per_unit),
    quantity: Number(row.quantity),
    unit: String(row.unit),
    totalAmount: Number(row.total_amount),
    deliveryNote: String(row.delivery_note || ''),
    status: String(row.status) as 'pending' | 'countered' | 'accepted' | 'rejected' | 'superseded',
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapMessageRow(row: Record<string, unknown>) {
  const createdAt = String(row.created_at);
  return {
    id: String(row.id),
    threadId: String(row.thread_id),
    senderId: row.sender_id ? String(row.sender_id) : null,
    sender: String(row.sender_role) as 'buyer' | 'seller' | 'system',
    textEn: String(row.text_en),
    textMr: String(row.text_mr || ''),
    createdAt,
    time: new Date(createdAt).toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }),
  };
}

export function createChatsRouter(db: DatabaseSync): Router {
  const router = Router();

  const messageLimiter = createRateLimiter({
    namespace: 'chat_msg',
    maxRequests: 40,
    windowMs: 60 * 1000,
    keyFn: (req) => (req as AuthedRequest).user?.id || 'guest',
  });

  // GET /api/chats — List authenticated user's negotiation threads
  router.get(
    '/',
    requireAuth,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const user = authed.user!;
      const isPrivileged = user.role === 'admin' || user.role === 'moderator';

      const rows = (
        isPrivileged
          ? db
              .prepare(
                `SELECT t.*, l.name_en, l.name_mr, l.image_url, l.price as listing_price, l.price_unit,
                        l.seller_name, l.seller_name_mr, l.district, l.village,
                        u.name as buyer_name
                 FROM chat_threads t
                 JOIN listings l ON l.id = t.listing_id
                 JOIN users u ON u.id = t.buyer_id
                 ORDER BY t.updated_at DESC`
              )
              .all()
          : db
              .prepare(
                `SELECT t.*, l.name_en, l.name_mr, l.image_url, l.price as listing_price, l.price_unit,
                        l.seller_name, l.seller_name_mr, l.district, l.village,
                        u.name as buyer_name
                 FROM chat_threads t
                 JOIN listings l ON l.id = t.listing_id
                 JOIN users u ON u.id = t.buyer_id
                 WHERE t.buyer_id = ? OR t.seller_id = ?
                 ORDER BY t.updated_at DESC`
              )
              .all(user.id, user.id)
      ) as Record<string, unknown>[];

      const threads = rows.map((r) => {
        const lastMsg = db
          .prepare('SELECT text_en, sender_role, created_at FROM chat_messages WHERE thread_id = ? ORDER BY created_at DESC LIMIT 1')
          .get(String(r.id)) as Record<string, unknown> | undefined;
        const activeOffer = db
          .prepare(
            `SELECT * FROM price_offers WHERE thread_id = ? AND status IN ('pending', 'countered', 'accepted')
             ORDER BY created_at DESC LIMIT 1`
          )
          .get(String(r.id)) as Record<string, unknown> | undefined;

        return {
          id: String(r.id),
          listingId: String(r.listing_id),
          listingNameEn: String(r.name_en),
          listingNameMr: String(r.name_mr),
          listingImageUrl: String(r.image_url || ''),
          listingPrice: Number(r.listing_price),
          priceUnit: String(r.price_unit),
          location: `${r.village}, ${r.district}`,
          buyerId: String(r.buyer_id),
          buyerName: String(r.buyer_name),
          sellerId: r.seller_id ? String(r.seller_id) : null,
          sellerName: String(r.seller_name),
          status: String(r.status),
          updatedAt: String(r.updated_at),
          lastMessage: lastMsg ? String(lastMsg.text_en) : '',
          lastMessageAt: lastMsg ? String(lastMsg.created_at) : String(r.updated_at),
          activeOffer: activeOffer ? mapOfferRow(activeOffer) : null,
        };
      });

      res.status(200).json({ threads });
    })
  );

  // POST /api/chats — Open or retrieve thread for a listing
  router.post(
    '/',
    requireAuth,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const user = authed.user!;
      const listingId = sanitizeText(req.body?.listingId, 100);
      if (!listingId) {
        throw new HttpError(400, 'LISTING_REQUIRED', 'listingId is required');
      }

      const listing = db
        .prepare("SELECT * FROM listings WHERE id = ? AND status != 'removed'")
        .get(listingId) as Record<string, unknown> | undefined;
      if (!listing) {
        throw new HttpError(404, 'LISTING_NOT_FOUND', 'Listing not found.');
      }

      const existing = db
        .prepare('SELECT * FROM chat_threads WHERE listing_id = ? AND buyer_id = ?')
        .get(listingId, user.id) as Record<string, unknown> | undefined;

      if (existing) {
        res.status(200).json({ threadId: String(existing.id), created: false });
        return;
      }

      if (listing.status !== 'active') {
        throw new HttpError(400, 'LISTING_UNAVAILABLE', 'Cannot start negotiation on an inactive listing.');
      }

      const threadId = `cht-${crypto.randomUUID()}`;
      const nowIso = new Date().toISOString();
      const sellerId = listing.owner_id ? String(listing.owner_id) : null;
      const qty = Math.max(1, Number(listing.quantity));
      const pricePerUnit = Math.max(1, Number(listing.price));
      const unit = String(listing.price_unit || listing.unit);

      withTransaction(db, () => {
        db.prepare(
          `INSERT INTO chat_threads (id, listing_id, buyer_id, seller_id, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'open', ?, ?)`
        ).run(threadId, listingId, user.id, sellerId, nowIso, nowIso);

        db.prepare(
          `INSERT INTO chat_messages (id, thread_id, sender_id, sender_role, text_en, text_mr, created_at)
           VALUES (?, ?, NULL, 'system', ?, ?, ?)`
        ).run(
          `msg-${crypto.randomUUID()}`,
          threadId,
          `Negotiation started for ${listing.name_en} (${qty} ${listing.unit} at ₹${pricePerUnit.toLocaleString('en-IN')}/${unit}).`,
          `${listing.name_mr} साठी चर्चा सुरू झाली (${qty} ${listing.unit}, ₹${pricePerUnit.toLocaleString('en-IN')}/${unit}).`,
          nowIso
        );

        db.prepare(
          `INSERT INTO price_offers (
            id, thread_id, listing_id, proposed_by_user_id, proposed_by_role,
            price_per_unit, quantity, unit, total_amount, delivery_note, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, 'seller', ?, ?, ?, ?, 'Asking price from listing', 'pending', ?, ?)`
        ).run(
          `ofr-${crypto.randomUUID()}`,
          threadId,
          listingId,
          sellerId || user.id,
          pricePerUnit,
          qty,
          unit,
          Math.round(pricePerUnit * qty),
          nowIso,
          nowIso
        );

        createNotification(db, {
          userId: sellerId && sellerId !== user.id ? sellerId : null,
          title: 'New Buyer Inquiry',
          message: `${user.name} opened price negotiation for ${listing.name_en}.`,
          targetScreen: 'chat',
          entityId: threadId,
        });
      });

      res.status(201).json({ threadId, created: true });
    })
  );

  // GET /api/chats/:threadId — Thread details, messages & offers
  router.get(
    '/:threadId',
    requireAuth,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const user = authed.user!;
      const threadId = sanitizeText(req.params.threadId, 100);

      const thread = db
        .prepare('SELECT * FROM chat_threads WHERE id = ?')
        .get(threadId) as { id: string; listing_id: string; buyer_id: string; seller_id: string | null; status: string; updated_at: string } | undefined;
      if (!thread) {
        throw new HttpError(404, 'THREAD_NOT_FOUND', 'Conversation not found.');
      }

      if (!isThreadParticipant(thread, user.id, user.role)) {
        throw new HttpError(403, 'FORBIDDEN', 'You do not have access to this conversation.');
      }

      const listing = db
        .prepare('SELECT * FROM listings WHERE id = ?')
        .get(thread.listing_id) as Record<string, unknown> | undefined;

      const messages = (
        db
          .prepare('SELECT * FROM chat_messages WHERE thread_id = ? ORDER BY created_at ASC')
          .all(threadId) as Record<string, unknown>[]
      ).map(mapMessageRow);

      const offers = (
        db
          .prepare('SELECT * FROM price_offers WHERE thread_id = ? ORDER BY created_at DESC')
          .all(threadId) as Record<string, unknown>[]
      ).map(mapOfferRow);

      const activeOffer =
        offers.find((o) => o.status === 'pending' || o.status === 'countered' || o.status === 'accepted') ||
        offers[0] ||
        null;

      const myRoleInThread: 'buyer' | 'seller' | 'admin' =
        thread.buyer_id === user.id
          ? 'buyer'
          : thread.seller_id === user.id
          ? 'seller'
          : 'admin';

      res.status(200).json({
        thread: {
          id: thread.id,
          listingId: thread.listing_id,
          buyerId: thread.buyer_id,
          sellerId: thread.seller_id,
          status: thread.status,
          updatedAt: thread.updated_at,
          myRole: myRoleInThread,
        },
        listing: listing
          ? {
              id: String(listing.id),
              nameEn: String(listing.name_en),
              nameMr: String(listing.name_mr),
              price: Number(listing.price),
              priceUnit: String(listing.price_unit),
              quantity: Number(listing.quantity),
              unit: String(listing.unit),
              grade: String(listing.grade),
              district: String(listing.district),
              village: String(listing.village),
              sellerName: String(listing.seller_name),
              sellerNameMr: String(listing.seller_name_mr || listing.seller_name),
              sellerPhone: listing.status === 'active' ? String(listing.seller_phone) : '',
              sellerAvatar: String(listing.seller_avatar || ''),
              imageUrl: String(listing.image_url || ''),
              status: String(listing.status),
              verified: Boolean(listing.verified),
            }
          : null,
        messages,
        offers,
        activeOffer,
      });
    })
  );

  // POST /api/chats/:threadId/messages — Post message
  router.post(
    '/:threadId/messages',
    requireAuth,
    messageLimiter,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const user = authed.user!;
      const threadId = sanitizeText(req.params.threadId, 100);
      const textEn = sanitizeText(req.body?.text, 600);
      if (!textEn) {
        throw new HttpError(400, 'EMPTY_MESSAGE', 'Message text cannot be empty.');
      }

      const thread = db
        .prepare('SELECT * FROM chat_threads WHERE id = ?')
        .get(threadId) as { id: string; listing_id: string; buyer_id: string; seller_id: string | null; status: string } | undefined;
      if (!thread) {
        throw new HttpError(404, 'THREAD_NOT_FOUND', 'Conversation not found.');
      }
      if (!isThreadParticipant(thread, user.id, user.role)) {
        throw new HttpError(403, 'FORBIDDEN', 'You do not have access to this conversation.');
      }

      const senderRole: 'buyer' | 'seller' = thread.seller_id === user.id ? 'seller' : 'buyer';
      const nowIso = new Date().toISOString();
      const msgId = `msg-${crypto.randomUUID()}`;

      withTransaction(db, () => {
        db.prepare(
          `INSERT INTO chat_messages (id, thread_id, sender_id, sender_role, text_en, text_mr, created_at)
           VALUES (?, ?, ?, ?, ?, '', ?)`
        ).run(msgId, threadId, user.id, senderRole, textEn, nowIso);
        db.prepare('UPDATE chat_threads SET updated_at = ? WHERE id = ?').run(nowIso, threadId);

        const recipientId = senderRole === 'buyer' ? thread.seller_id : thread.buyer_id;
        if (recipientId && recipientId !== user.id) {
          createNotification(db, {
            userId: recipientId,
            title: `New message from ${user.name}`,
            message: textEn.slice(0, 140),
            targetScreen: 'chat',
            entityId: threadId,
          });
        }
      });

      const created = db.prepare('SELECT * FROM chat_messages WHERE id = ?').get(msgId) as Record<string, unknown>;
      res.status(201).json({ message: mapMessageRow(created) });
    })
  );

  // POST /api/chats/:threadId/offers — Submit price counter-offer
  router.post(
    '/:threadId/offers',
    requireAuth,
    messageLimiter,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const user = authed.user!;
      const threadId = sanitizeText(req.params.threadId, 100);
      const pricePerUnit = Number(req.body?.pricePerUnit);
      const requestedQty = req.body?.quantity !== undefined ? Number(req.body.quantity) : undefined;
      const deliveryNote =
        sanitizeText(req.body?.deliveryNote, 120) || 'Farm-gate / direct transport negotiable';

      if (!Number.isFinite(pricePerUnit) || pricePerUnit <= 0 || pricePerUnit > 10_000_000) {
        throw new HttpError(400, 'INVALID_PRICE', 'Offer price must be greater than zero.');
      }

      const thread = db
        .prepare('SELECT * FROM chat_threads WHERE id = ?')
        .get(threadId) as { id: string; listing_id: string; buyer_id: string; seller_id: string | null } | undefined;
      if (!thread) {
        throw new HttpError(404, 'THREAD_NOT_FOUND', 'Conversation not found.');
      }
      if (!isThreadParticipant(thread, user.id, user.role)) {
        throw new HttpError(403, 'FORBIDDEN', 'You do not have access to this conversation.');
      }

      const listing = db
        .prepare('SELECT * FROM listings WHERE id = ?')
        .get(thread.listing_id) as Record<string, unknown> | undefined;
      if (!listing || listing.status !== 'active') {
        throw new HttpError(400, 'LISTING_UNAVAILABLE', 'This listing is no longer active.');
      }

      const qty =
        requestedQty && Number.isFinite(requestedQty) && requestedQty > 0 && requestedQty <= Number(listing.quantity)
          ? requestedQty
          : Number(listing.quantity);
      const unit = String(listing.price_unit || listing.unit);
      const totalAmount = Math.round(pricePerUnit * qty);
      const role: 'buyer' | 'seller' = thread.seller_id === user.id ? 'seller' : 'buyer';
      const nowIso = new Date().toISOString();
      const offerId = `ofr-${crypto.randomUUID()}`;

      withTransaction(db, () => {
        db.prepare(
          `UPDATE price_offers SET status = 'superseded', updated_at = ?
           WHERE thread_id = ? AND status IN ('pending', 'countered')`
        ).run(nowIso, threadId);

        db.prepare(
          `INSERT INTO price_offers (
            id, thread_id, listing_id, proposed_by_user_id, proposed_by_role,
            price_per_unit, quantity, unit, total_amount, delivery_note, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'countered', ?, ?)`
        ).run(offerId, threadId, thread.listing_id, user.id, role, pricePerUnit, qty, unit, totalAmount, deliveryNote, nowIso, nowIso);

        db.prepare(
          `INSERT INTO chat_messages (id, thread_id, sender_id, sender_role, text_en, text_mr, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(
          `msg-${crypto.randomUUID()}`,
          threadId,
          user.id,
          role,
          `Counter offer: ₹${pricePerUnit.toLocaleString('en-IN')}/${unit} for ${qty} ${listing.unit} (Total ₹${totalAmount.toLocaleString('en-IN')}).`,
          `नवीन प्रस्ताव: ${qty} ${listing.unit} साठी ₹${pricePerUnit.toLocaleString('en-IN')}/${unit} (एकूण ₹${totalAmount.toLocaleString('en-IN')}).`,
          nowIso
        );

        db.prepare('UPDATE chat_threads SET updated_at = ? WHERE id = ?').run(nowIso, threadId);

        const recipientId = role === 'buyer' ? thread.seller_id : thread.buyer_id;
        if (recipientId && recipientId !== user.id) {
          createNotification(db, {
            userId: recipientId,
            title: 'Counter Offer Received',
            message: `${user.name} offered ₹${pricePerUnit.toLocaleString('en-IN')}/${unit} on ${listing.name_en}.`,
            targetScreen: 'chat',
            entityId: threadId,
          });
        }
      });

      const created = db.prepare('SELECT * FROM price_offers WHERE id = ?').get(offerId) as Record<string, unknown>;
      res.status(201).json({ offer: mapOfferRow(created) });
    })
  );

  // POST /api/chats/:threadId/offers/:offerId/accept — Accept offer & atomically create order
  router.post(
    '/:threadId/offers/:offerId/accept',
    requireAuth,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const user = authed.user!;
      const threadId = sanitizeText(req.params.threadId, 100);
      const offerId = sanitizeText(req.params.offerId, 100);

      const thread = db
        .prepare('SELECT * FROM chat_threads WHERE id = ?')
        .get(threadId) as { id: string; listing_id: string; buyer_id: string; seller_id: string | null } | undefined;
      if (!thread) {
        throw new HttpError(404, 'THREAD_NOT_FOUND', 'Conversation not found.');
      }
      if (!isThreadParticipant(thread, user.id, user.role)) {
        throw new HttpError(403, 'FORBIDDEN', 'You do not have access to this conversation.');
      }

      const offer = db
        .prepare('SELECT * FROM price_offers WHERE id = ? AND thread_id = ?')
        .get(offerId, threadId) as Record<string, unknown> | undefined;
      if (!offer) {
        throw new HttpError(404, 'OFFER_NOT_FOUND', 'Offer not found.');
      }
      if (!['pending', 'countered'].includes(String(offer.status))) {
        throw new HttpError(400, 'OFFER_NOT_OPEN', `Offer is already ${offer.status}.`);
      }

      const listing = db
        .prepare('SELECT * FROM listings WHERE id = ?')
        .get(thread.listing_id) as Record<string, unknown> | undefined;
      if (!listing) {
        throw new HttpError(404, 'LISTING_NOT_FOUND', 'Listing not found.');
      }

      const buyer = db
        .prepare('SELECT delivery_address, location FROM users WHERE id = ?')
        .get(thread.buyer_id) as { delivery_address: string; location: string } | undefined;

      const orderId = `PB-${crypto.randomInt(10000, 99999)}`;
      const nowIso = new Date().toISOString();
      const subtotal = Number(offer.total_amount);
      const deliveryAddress =
        sanitizeText(req.body?.deliveryAddress, 300) ||
        buyer?.delivery_address ||
        buyer?.location ||
        'APMC Market Yard, Maharashtra';

      withTransaction(db, () => {
        db.prepare("UPDATE price_offers SET status = 'accepted', updated_at = ? WHERE id = ?").run(
          nowIso,
          offerId
        );

        db.prepare(
          `INSERT INTO orders (
            id, listing_id, thread_id, offer_id, buyer_id, seller_id,
            product_name_en, product_name_mr, grade, quantity, unit, rate_per_unit,
            subtotal, transport_fee, total, status, status_mr, paid, payment_method,
            producer_name, producer_location, producer_phone, image_url, delivery_address,
            vehicle_info, driver_name, driver_phone, route_progress, eta_minutes, distance_km,
            idempotency_key, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'Pending', 'पेमेंट प्रलंबित', 0, 'Pending UPI', ?, ?, ?, ?, ?, 'Pending assignment', 'To be assigned', '', 0, NULL, NULL, ?, ?, ?)`
        ).run(
          orderId,
          thread.listing_id,
          threadId,
          offerId,
          thread.buyer_id,
          thread.seller_id,
          String(listing.name_en),
          String(listing.name_mr),
          String(listing.grade),
          Number(offer.quantity),
          String(listing.unit),
          Number(offer.price_per_unit),
          subtotal,
          subtotal,
          String(listing.seller_name),
          `${listing.village}, ${listing.district}`,
          String(listing.seller_phone),
          String(listing.image_url || ''),
          deliveryAddress,
          `offer-${offerId}`,
          nowIso,
          nowIso
        );

        db.prepare(
          `INSERT INTO order_events (id, order_id, step, step_mr, note, actor_user_id, completed, created_at)
           VALUES (?, ?, 'Order Placed', 'ऑर्डर दिली', ?, ?, 1, ?)`
        ).run(
          `oev-${crypto.randomUUID()}`,
          orderId,
          `Agreed price ₹${Number(offer.price_per_unit).toLocaleString('en-IN')}/${offer.unit} via negotiation`,
          user.id,
          nowIso
        );

        db.prepare(
          `INSERT INTO chat_messages (id, thread_id, sender_id, sender_role, text_en, text_mr, created_at)
           VALUES (?, ?, NULL, 'system', ?, ?, ?)`
        ).run(
          `msg-${crypto.randomUUID()}`,
          threadId,
          `Offer accepted at ₹${Number(offer.price_per_unit).toLocaleString('en-IN')}/${offer.unit}. Order #${orderId} created.`,
          `₹${Number(offer.price_per_unit).toLocaleString('en-IN')}/${offer.unit} भाव मान्य. ऑर्डर #${orderId} तयार झाली.`,
          nowIso
        );

        db.prepare('UPDATE chat_threads SET updated_at = ? WHERE id = ?').run(nowIso, threadId);

        db.prepare(
          `INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, new_state, correlation_id, created_at)
           VALUES (?, ?, 'offer_accepted_order_created', 'order', ?, 'Pending', ?, ?)`
        ).run(`aud-${crypto.randomUUID()}`, user.id, orderId, authed.correlationId || '', nowIso);

        createNotification(db, {
          userId: thread.buyer_id,
          title: `Order #${orderId} Created`,
          message: `Offer accepted for ${listing.name_en}. Proceed to UPI payment.`,
          targetScreen: 'upi-payment',
          entityId: orderId,
        });
        if (thread.seller_id && thread.seller_id !== user.id) {
          createNotification(db, {
            userId: thread.seller_id,
            title: `Deal Confirmed (#${orderId})`,
            message: `Your offer on ${listing.name_en} was accepted.`,
            targetScreen: 'order-details',
            entityId: orderId,
          });
        }
      });

      res.status(201).json({ orderId, offerId, status: 'accepted' });
    })
  );

  // POST /api/chats/:threadId/offers/:offerId/reject — Reject offer
  router.post(
    '/:threadId/offers/:offerId/reject',
    requireAuth,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const user = authed.user!;
      const threadId = sanitizeText(req.params.threadId, 100);
      const offerId = sanitizeText(req.params.offerId, 100);

      const thread = db
        .prepare('SELECT * FROM chat_threads WHERE id = ?')
        .get(threadId) as { id: string; buyer_id: string; seller_id: string | null } | undefined;
      if (!thread) throw new HttpError(404, 'THREAD_NOT_FOUND', 'Conversation not found.');
      if (!isThreadParticipant(thread, user.id, user.role)) {
        throw new HttpError(403, 'FORBIDDEN', 'You do not have access to this conversation.');
      }

      const offer = db
        .prepare('SELECT * FROM price_offers WHERE id = ? AND thread_id = ?')
        .get(offerId, threadId) as Record<string, unknown> | undefined;
      if (!offer) throw new HttpError(404, 'OFFER_NOT_FOUND', 'Offer not found.');
      if (!['pending', 'countered'].includes(String(offer.status))) {
        throw new HttpError(400, 'OFFER_NOT_OPEN', `Offer is already ${offer.status}.`);
      }

      const nowIso = new Date().toISOString();
      withTransaction(db, () => {
        db.prepare("UPDATE price_offers SET status = 'rejected', updated_at = ? WHERE id = ?").run(
          nowIso,
          offerId
        );
        db.prepare(
          `INSERT INTO chat_messages (id, thread_id, sender_id, sender_role, text_en, text_mr, created_at)
           VALUES (?, ?, NULL, 'system', 'Offer declined. Feel free to submit a new counter offer.', 'प्रस्ताव नाकारला. कृपया नवीन भाव सुचवा.', ?)`
        ).run(`msg-${crypto.randomUUID()}`, threadId, nowIso);
      });

      res.status(200).json({ ok: true, status: 'rejected' });
    })
  );

  return router;
}
