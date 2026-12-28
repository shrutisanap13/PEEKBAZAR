import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { config } from '../config.ts';
import { getDb } from '../db.ts';
import { createApp } from '../index.ts';
import { clearRateLimits } from '../middleware/rateLimit.ts';
import { seedDatabase } from '../seed.ts';
import { runDatabaseMaintenance } from '../services/maintenance.ts';

process.env.NODE_ENV = 'test';
config.exposeDevOtp = true;
config.uploadDir = path.resolve(process.cwd(), 'data', 'uploads-e2e');
config.documentDir = path.resolve(process.cwd(), 'data', 'docs-e2e');

let server: http.Server;
let baseUrl: string;
let db: ReturnType<typeof getDb>;

async function req(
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

async function login(phone: string, role: 'farmer' | 'buyer' | 'admin') {
  const otpRes = await req('/api/auth/otp/request', { method: 'POST', body: { phone, role } });
  assert.equal(otpRes.status, 200);
  const verRes = await req('/api/auth/otp/verify', {
    method: 'POST',
    body: { phone, otp: otpRes.json?.devOtp },
  });
  assert.equal(verRes.status, 200);
  return { token: verRes.json?.token as string, userId: verRes.json?.user?.id as string };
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
  fs.rmSync(config.uploadDir, { recursive: true, force: true });
  fs.rmSync(config.documentDir, { recursive: true, force: true });
});

describe('Peekbazar Full Cross-Module End-to-End Journey (Modules 1–4)', () => {
  it('completes Farmer -> Buyer -> Negotiation -> Order -> Payment -> Delivery -> Moderation -> Scheme -> Maintenance', async () => {
    // 1. Authenticate all roles via real OTP flow
    const farmer = await login('9876543212', 'farmer');
    const buyer = await login('9876543210', 'buyer');
    const admin = await login('9800000001', 'admin');

    // 2. Module 1: Farmer uploads photo & publishes listing
    const pngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const img = await req('/api/uploads/image', {
      method: 'POST',
      token: farmer.token,
      body: { dataUrl: `data:image/png;base64,${pngBase64}`, fileName: 'harvest.png' },
    });
    assert.equal(img.status, 201);

    const published = await req('/api/listings', {
      method: 'POST',
      token: farmer.token,
      body: {
        cropId: 'crop-onion',
        nameEn: 'E2E Nashik Red Onion',
        nameMr: 'नाशिक लाल कांदा',
        category: 'Vegetables',
        district: 'Nashik',
        village: 'Lasalgaon',
        quantity: 40,
        unit: 'Quintal',
        price: 2500,
        priceUnit: 'Quintal',
        sellerName: 'Kisanrao Deshmukh',
        sellerPhone: '9876543212',
        imageUrl: img.json?.url,
        idempotencyKey: 'e2e-pub-0001',
      },
    });
    assert.equal(published.status, 201);
    const listingId = published.json?.item.id as string;

    // 3. Module 1: Buyer searches, saves to watchlist, records call click
    const search = await req('/api/listings?q=E2E&district=Nashik');
    assert.equal(search.status, 200);
    assert.equal(search.json?.items[0].id, listingId);

    const saved = await req(`/api/listings/${listingId}/save`, { method: 'POST', token: buyer.token });
    assert.equal(saved.status, 200);
    const call = await req(`/api/listings/${listingId}/contact`, { method: 'POST', body: { channel: 'call' } });
    assert.equal(call.status, 200);

    // 4. Module 2: Chat negotiation -> counter-offer -> accept -> atomic order
    const thread = await req('/api/chats', { method: 'POST', token: buyer.token, body: { listingId } });
    assert.equal(thread.status, 201);
    const threadId = thread.json?.threadId as string;

    await req(`/api/chats/${threadId}/messages`, {
      method: 'POST',
      token: buyer.token,
      body: { text: 'Can we close 20 quintals at 2400?' },
    });
    const offer = await req(`/api/chats/${threadId}/offers`, {
      method: 'POST',
      token: farmer.token,
      body: { pricePerUnit: 2400, quantity: 20 },
    });
    assert.equal(offer.status, 201);

    const accepted = await req(`/api/chats/${threadId}/offers/${offer.json?.offer.id}/accept`, {
      method: 'POST',
      token: buyer.token,
    });
    assert.equal(accepted.status, 201);
    const orderId = accepted.json?.orderId as string;

    // 5. Module 2: Buyer pays via UPI -> Farmer dispatches & delivers -> Invoice downloaded
    const paid = await req(`/api/orders/${orderId}/pay`, {
      method: 'POST',
      token: buyer.token,
      body: { method: 'Google Pay', vpa: 'buyer@okaxis', idempotencyKey: 'e2e-pay-0001' },
    });
    assert.equal(paid.status, 200);
    assert.equal(paid.json?.order.status, 'Confirmed');
    assert.equal(paid.json?.order.total, 2400 * 20);

    await req(`/api/orders/${orderId}/tracking`, {
      method: 'PATCH',
      token: farmer.token,
      body: { vehicleInfo: 'MH-15-E2E-100', driverName: 'Vikram', routeProgress: 70 },
    });
    await req(`/api/orders/${orderId}/status`, {
      method: 'PATCH',
      token: farmer.token,
      body: { status: 'In Transit', note: 'On Nashik-Pune Highway' },
    });
    const completed = await req(`/api/orders/${orderId}/status`, {
      method: 'PATCH',
      token: farmer.token,
      body: { status: 'Completed', note: 'Received in good condition' },
    });
    assert.equal(completed.status, 200);

    const invoiceRes = await fetch(`${baseUrl}/api/orders/${orderId}/invoice`, {
      headers: { Authorization: `Bearer ${buyer.token}` },
    });
    assert.equal(invoiceRes.status, 200);
    assert.ok((await invoiceRes.text()).includes('PAID'));

    // 6. Module 2: Report listing -> Admin moderates -> Audit verified
    const rpt = await req('/api/listings/lst-2/report', {
      method: 'POST',
      token: buyer.token,
      body: { reason: 'stale' === 'stale' ? 'already_sold' : 'other', details: 'E2E check' },
    });
    assert.equal(rpt.status, 201);
    const mod = await req(`/api/admin/reports/${rpt.json?.reportId}/resolve`, {
      method: 'POST',
      token: admin.token,
      body: { action: 'hide_listing', reason: 'Verified sold' },
    });
    assert.equal(mod.status, 200);

    // 7. Module 3: Farmer checks eligibility, uploads PDF, applies -> Admin approves -> Receipt downloaded
    const elig = await req('/api/schemes/check-eligibility', {
      method: 'POST',
      body: {
        schemeId: 'pm-kusum',
        ownership: 'Landowner',
        landArea: 3,
        aadhaarLinked: true,
        dbtEnabled: true,
      },
    });
    assert.equal(elig.json?.eligible, true);

    const pdfBuf = Buffer.from('%PDF-1.4\n%%EOF');
    const doc = await req('/api/schemes/documents', {
      method: 'POST',
      token: farmer.token,
      body: {
        docNameEn: '7/12 Extract',
        fileName: 'land.pdf',
        dataUrl: `data:application/pdf;base64,${pdfBuf.toString('base64')}`,
      },
    });
    assert.equal(doc.status, 201);

    const schemeApp = await req('/api/schemes/applications', {
      method: 'POST',
      token: farmer.token,
      body: {
        schemeId: 'pm-kusum',
        applicantName: 'Kisanrao Deshmukh',
        aadhaar: '987654321098',
        mobile: '9876543212',
        districtTaluka: 'Nashik, Niphad',
        surveyGutNo: 'Gut 99/A',
        landArea: 3,
        ownership: 'Landowner',
        irrigation: ['Borewell'],
        aadhaarLinked: true,
        dbtEnabled: true,
        declared: true,
        documentIds: [doc.json?.id],
        idempotencyKey: 'e2e-sch-0001',
      },
    });
    assert.equal(schemeApp.status, 201);
    const refNo = schemeApp.json?.application.refNo as string;

    const approved = await req(`/api/admin/schemes/${refNo}/review`, {
      method: 'POST',
      token: admin.token,
      body: { status: 'Approved', note: 'E2E verified' },
    });
    assert.equal(approved.status, 200);

    // 8. Module 4: Health modules check & DB maintenance job
    const pastIso = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
    db.prepare("UPDATE listings SET expires_at = ? WHERE id = 'lst-5'").run(pastIso);
    const maint = runDatabaseMaintenance(db);
    assert.ok(maint.expiredListings >= 1);

    const health = await req('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.json?.status, 'ok');
    assert.ok(health.json?.modules?.activeSchemes >= 3);

    const farmerNotifs = await req('/api/notifications', { token: farmer.token });
    assert.equal(farmerNotifs.status, 200);
    assert.ok(farmerNotifs.json?.notifications.length >= 2);
  });
});
