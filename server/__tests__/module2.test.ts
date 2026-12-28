import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { config } from '../config.ts';
import { getDb } from '../db.ts';
import { createApp } from '../index.ts';
import { clearRateLimits } from '../middleware/rateLimit.ts';
import { seedDatabase } from '../seed.ts';

process.env.NODE_ENV = 'test';
config.exposeDevOtp = true;

let server: http.Server;
let baseUrl: string;
let db: ReturnType<typeof getDb>;

async function jsonReq(
  urlPath: string,
  options: { method?: string; body?: unknown; token?: string } = {}
) {
  const headers: Record<string, string> = {};
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${urlPath}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let json: Record<string, any> | null = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, json, text };
}

async function loginPhone(phone: string, role: 'farmer' | 'buyer' | 'admin'): Promise<string> {
  const req = await jsonReq('/api/auth/otp/request', {
    method: 'POST',
    body: { phone, role },
  });
  assert.equal(req.status, 200, `OTP request failed for ${role}`);
  assert.ok(req.json?.devOtp);
  const ver = await jsonReq('/api/auth/otp/verify', {
    method: 'POST',
    body: { phone, otp: req.json.devOtp },
  });
  assert.equal(ver.status, 200, `OTP verify failed for ${role}`);
  assert.ok(ver.json?.token);
  return ver.json.token;
}

before(async () => {
  clearRateLimits();
  db = getDb(':memory:');
  seedDatabase(db);
  const app = createApp(db);
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  db.close();
});

describe('Peekbazar Module 2 API (Chats, Orders, Payments, Tracking, Moderation & Notifications)', () => {
  let farmerToken = '';
  let buyerToken = '';
  let outsiderToken = '';
  let adminToken = '';
  let threadId = '';
  let orderFromOfferId = '';
  let directOrderId = '';
  let reportId = '';

  it('authenticates farmer, buyer, outsider buyer, and admin accounts', async () => {
    farmerToken = await loginPhone('9876543212', 'farmer'); // owner of lst-1
    buyerToken = await loginPhone('9876543210', 'buyer');
    outsiderToken = await loginPhone('9876500009', 'buyer');
    adminToken = await loginPhone('9800000001', 'admin');
  });

  it('supports chat thread creation, messaging, RBAC isolation, counter-offer, reject & accept -> order', async () => {
    // Open negotiation thread on lst-1 (owned by farmer Kisanrao)
    const opened = await jsonReq('/api/chats', {
      method: 'POST',
      token: buyerToken,
      body: { listingId: 'lst-1' },
    });
    assert.equal(opened.status, 201);
    threadId = opened.json?.threadId;
    assert.ok(threadId);

    // Outsider cannot read thread (403)
    const outsiderRead = await jsonReq(`/api/chats/${threadId}`, { token: outsiderToken });
    assert.equal(outsiderRead.status, 403);

    // Buyer sends message
    const msg = await jsonReq(`/api/chats/${threadId}/messages`, {
      method: 'POST',
      token: buyerToken,
      body: { text: 'Can you deliver 50 quintals to Nashik APMC?' },
    });
    assert.equal(msg.status, 201);

    // Farmer receives notification
    const farmerNots = await jsonReq('/api/notifications', { token: farmerToken });
    assert.equal(farmerNots.status, 200);
    assert.ok(farmerNots.json?.unreadCount >= 1);

    // Buyer proposes counter-offer 1 and rejects it
    const offer1 = await jsonReq(`/api/chats/${threadId}/offers`, {
      method: 'POST',
      token: buyerToken,
      body: { pricePerUnit: 2050, quantity: 20 },
    });
    assert.equal(offer1.status, 201);
    const rej = await jsonReq(`/api/chats/${threadId}/offers/${offer1.json?.offer.id}/reject`, {
      method: 'POST',
      token: farmerToken,
    });
    assert.equal(rej.status, 200);
    assert.equal(rej.json?.status, 'rejected');

    // Farmer sends counter-offer 2 and buyer accepts -> creates real order
    const offer2 = await jsonReq(`/api/chats/${threadId}/offers`, {
      method: 'POST',
      token: farmerToken,
      body: { pricePerUnit: 2150, quantity: 25 },
    });
    assert.equal(offer2.status, 201);

    const accepted = await jsonReq(`/api/chats/${threadId}/offers/${offer2.json?.offer.id}/accept`, {
      method: 'POST',
      token: buyerToken,
    });
    assert.equal(accepted.status, 201);
    orderFromOfferId = accepted.json?.orderId;
    assert.ok(orderFromOfferId.startsWith('PB-'));

    // Cannot accept already accepted offer again
    const reAccept = await jsonReq(`/api/chats/${threadId}/offers/${offer2.json?.offer.id}/accept`, {
      method: 'POST',
      token: buyerToken,
    });
    assert.equal(reAccept.status, 400);
  });

  it('creates direct orders with server-computed totals, enforces payment/tracking RBAC & invoice download', async () => {
    // Client attempts to tamper with total -> server ignores client total
    const created = await jsonReq('/api/orders', {
      method: 'POST',
      token: buyerToken,
      body: {
        listingId: 'lst-1',
        quantity: 10,
        total: 1, // tampered amount must be ignored!
        idempotencyKey: 'ord-idem-0001',
      },
    });
    assert.equal(created.status, 201);
    directOrderId = created.json?.order.id;
    assert.equal(created.json?.order.total, 10 * 2200); // exact DB price * qty

    // Duplicate retry returns same order
    const dup = await jsonReq('/api/orders', {
      method: 'POST',
      token: buyerToken,
      body: { listingId: 'lst-1', quantity: 10, idempotencyKey: 'ord-idem-0001' },
    });
    assert.equal(dup.status, 200);
    assert.equal(dup.json?.deduplicated, true);
    assert.equal(dup.json?.order.id, directOrderId);

    // Outsider cannot view order (403)
    const outsiderOrder = await jsonReq(`/api/orders/${directOrderId}`, { token: outsiderToken });
    assert.equal(outsiderOrder.status, 403);

    // Seller cannot pay for buyer's order (403)
    const sellerPay = await jsonReq(`/api/orders/${directOrderId}/pay`, {
      method: 'POST',
      token: farmerToken,
      body: { method: 'UPI' },
    });
    assert.equal(sellerPay.status, 403);

    // Invalid VPA rejected
    const badVpa = await jsonReq(`/api/orders/${directOrderId}/pay`, {
      method: 'POST',
      token: buyerToken,
      body: { method: 'UPI', vpa: 'not-a-vpa' },
    });
    assert.equal(badVpa.status, 400);

    // Valid buyer payment succeeds, masks VPA, marks order Confirmed
    const paid = await jsonReq(`/api/orders/${directOrderId}/pay`, {
      method: 'POST',
      token: buyerToken,
      body: { method: 'Google Pay', vpa: 'rahulpatil@okicici', idempotencyKey: 'pay-idem-0001' },
    });
    assert.equal(paid.status, 200);
    assert.equal(paid.json?.order.paid, true);
    assert.equal(paid.json?.order.status, 'Confirmed');
    assert.ok(!String(paid.json?.payment.method).includes('rahulpatil'));

    // Double payment rejected (409)
    const doublePay = await jsonReq(`/api/orders/${directOrderId}/pay`, {
      method: 'POST',
      token: buyerToken,
      body: { method: 'Google Pay' },
    });
    assert.equal(doublePay.status, 409);

    // Buyer cannot update fulfillment status or tracking (403)
    const buyerTrack = await jsonReq(`/api/orders/${directOrderId}/tracking`, {
      method: 'PATCH',
      token: buyerToken,
      body: { routeProgress: 80 },
    });
    assert.equal(buyerTrack.status, 403);

    // Seller updates tracking and transitions Confirmed -> In Transit -> Completed
    const sellerTrack = await jsonReq(`/api/orders/${directOrderId}/tracking`, {
      method: 'PATCH',
      token: farmerToken,
      body: { vehicleInfo: 'MH-15-XY-9090', driverName: 'Suresh', routeProgress: 60 },
    });
    assert.equal(sellerTrack.status, 200);
    assert.equal(sellerTrack.json?.order.routeProgress, 60);

    const dispatched = await jsonReq(`/api/orders/${directOrderId}/status`, {
      method: 'PATCH',
      token: farmerToken,
      body: { status: 'In Transit', note: 'Dispatched from Lasalgaon' },
    });
    assert.equal(dispatched.status, 200);
    assert.equal(dispatched.json?.order.status, 'In Transit');

    const completed = await jsonReq(`/api/orders/${directOrderId}/status`, {
      method: 'PATCH',
      token: farmerToken,
      body: { status: 'Completed', note: 'Delivered safely' },
    });
    assert.equal(completed.status, 200);
    assert.equal(completed.json?.order.status, 'Completed');

    // Invoice download
    const inv = await fetch(`${baseUrl}/api/orders/${directOrderId}/invoice`, {
      headers: { Authorization: `Bearer ${buyerToken}` },
    });
    assert.equal(inv.status, 200);
    assert.ok(inv.headers.get('content-type')?.includes('text/plain'));
    const invText = await inv.text();
    assert.ok(invText.includes(directOrderId));
    assert.ok(invText.includes('PAID'));
  });

  it('enforces admin RBAC, resolves reports with immutable moderation audit logs, and hides/restores listings', async () => {
    // Buyer and farmer blocked from admin endpoints (403)
    const buyerAdmin = await jsonReq('/api/admin/overview', { token: buyerToken });
    assert.equal(buyerAdmin.status, 403);
    const farmerAdmin = await jsonReq('/api/admin/reports', { token: farmerToken });
    assert.equal(farmerAdmin.status, 403);

    // Buyer reports lst-3
    const rpt = await jsonReq('/api/listings/lst-3/report', {
      method: 'POST',
      token: buyerToken,
      body: { reason: 'wrong_price', details: 'Price seems inaccurate' },
    });
    assert.equal(rpt.status, 201);
    reportId = rpt.json?.reportId;

    // Admin fetches overview, users (masked phones), and open reports
    const ov = await jsonReq('/api/admin/overview', { token: adminToken });
    assert.equal(ov.status, 200);
    assert.ok(ov.json?.kpis.totalOrders >= 2);
    assert.ok(ov.json?.kpis.openReports >= 1);

    const usr = await jsonReq('/api/admin/users', { token: adminToken });
    assert.equal(usr.status, 200);
    assert.ok(usr.json?.users.every((u: any) => String(u.maskedPhone).startsWith('******')));

    // Admin resolves report by hiding lst-3
    const resolved = await jsonReq(`/api/admin/reports/${reportId}/resolve`, {
      method: 'POST',
      token: adminToken,
      body: { action: 'hide_listing', reason: 'Temporarily hidden for price check' },
    });
    assert.equal(resolved.status, 200);
    assert.equal(resolved.json?.listingStatus, 'inactive');

    // Public search no longer returns hidden lst-3
    const search = await jsonReq('/api/listings?q=Lokwan');
    assert.equal(search.status, 200);
    assert.ok(!search.json?.items.some((i: any) => i.id === 'lst-3'));

    // Admin restores lst-3
    const restored = await jsonReq('/api/admin/listings/lst-3/moderate', {
      method: 'POST',
      token: adminToken,
      body: { action: 'restore_listing', reason: 'Price verified with farmer' },
    });
    assert.equal(restored.status, 200);
    assert.equal(restored.json?.status, 'active');

    // Audit trail contains moderation records
    const audit = await jsonReq('/api/admin/audit-logs', { token: adminToken });
    assert.equal(audit.status, 200);
    assert.ok(audit.json?.logs.some((l: any) => l.action === 'moderation_hide_listing'));
    assert.ok(audit.json?.logs.some((l: any) => l.action === 'moderation_restore_listing'));

    // Notifications mark-all-read works
    const markAll = await jsonReq('/api/notifications/read-all', {
      method: 'PATCH',
      token: farmerToken,
    });
    assert.equal(markAll.status, 200);
    const afterRead = await jsonReq('/api/notifications', { token: farmerToken });
    assert.equal(afterRead.json?.unreadCount, 0);
  });
});
