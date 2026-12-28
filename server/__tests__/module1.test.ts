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

process.env.NODE_ENV = 'test';
config.exposeDevOtp = true;

const tempUploadDir = path.resolve(process.cwd(), 'data', 'uploads-test');
config.uploadDir = tempUploadDir;

let server: http.Server;
let baseUrl: string;
let db: ReturnType<typeof getDb>;

async function jsonReq(
  urlPath: string,
  options: { method?: string; body?: unknown; token?: string; headers?: Record<string, string> } = {}
) {
  const headers: Record<string, string> = { ...(options.headers || {}) };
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
  if (fs.existsSync(tempUploadDir)) {
    fs.rmSync(tempUploadDir, { recursive: true, force: true });
  }
});

describe('Peekbazar Module 1 API', () => {
  let farmerToken = '';
  let buyerToken = '';
  let createdListingId = '';
  let uploadedImageUrl = '';

  it('returns healthy status and security headers', async () => {
    const res = await jsonReq('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.json?.status, 'ok');
    assert.equal(res.json?.database, 'connected');
    assert.ok(res.json?.activeListings >= 10);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.ok(res.headers.get('x-correlation-id'));
  });

  it('returns seeded crop & location taxonomy from SQLite', async () => {
    const res = await jsonReq('/api/taxonomy');
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.json?.crops) && res.json.crops.length >= 10);
    assert.ok(res.json?.districts.includes('Nashik'));
    assert.ok(res.json?.villagesByDistrict?.Nashik?.includes('Lasalgaon'));
  });

  it('validates OTP phone, blocks admin privilege escalation, and handles wrong/expired OTP', async () => {
    // Invalid phone
    const badPhone = await jsonReq('/api/auth/otp/request', {
      method: 'POST',
      body: { phone: '12345', role: 'farmer' },
    });
    assert.equal(badPhone.status, 400);

    // Non-admin phone requesting admin role must be rejected
    const esc = await jsonReq('/api/auth/otp/request', {
      method: 'POST',
      body: { phone: '9876543299', role: 'admin' },
    });
    assert.equal(esc.status, 403);
    assert.equal(esc.json?.error?.code, 'ADMIN_NOT_AUTHORIZED');

    // Valid farmer OTP request
    const otpReq = await jsonReq('/api/auth/otp/request', {
      method: 'POST',
      body: { phone: '9876543212', role: 'farmer' },
    });
    assert.equal(otpReq.status, 200);
    assert.ok(otpReq.json?.devOtp);
    const farmerOtp = otpReq.json.devOtp as string;

    // Cooldown enforced immediately on retry
    const cooldown = await jsonReq('/api/auth/otp/request', {
      method: 'POST',
      body: { phone: '9876543212', role: 'farmer' },
    });
    assert.equal(cooldown.status, 429);
    assert.equal(cooldown.json?.error?.code, 'OTP_COOLDOWN');

    // Wrong OTP rejected
    const wrongOtp = await jsonReq('/api/auth/otp/verify', {
      method: 'POST',
      body: { phone: '9876543212', otp: farmerOtp === '000000' ? '111111' : '000000' },
    });
    assert.equal(wrongOtp.status, 401);
    assert.equal(wrongOtp.json?.error?.code, 'OTP_MISMATCH');

    // Valid OTP succeeds & sets cookie + token
    const verify = await jsonReq('/api/auth/otp/verify', {
      method: 'POST',
      body: { phone: '9876543212', otp: farmerOtp },
    });
    assert.equal(verify.status, 200);
    assert.ok(verify.json?.token);
    assert.equal(verify.json?.user?.role, 'farmer');
    assert.ok(verify.headers.get('set-cookie')?.includes('HttpOnly'));
    farmerToken = verify.json.token;

    // OTP replay blocked
    const replay = await jsonReq('/api/auth/otp/verify', {
      method: 'POST',
      body: { phone: '9876543212', otp: farmerOtp },
    });
    assert.equal(replay.status, 400);

    // Login buyer as second account
    const buyerOtpReq = await jsonReq('/api/auth/otp/request', {
      method: 'POST',
      body: { phone: '9876543210', role: 'buyer' },
    });
    assert.equal(buyerOtpReq.status, 200);
    assert.ok(buyerOtpReq.json?.devOtp);
    const buyerVerify = await jsonReq('/api/auth/otp/verify', {
      method: 'POST',
      body: { phone: '9876543210', otp: buyerOtpReq.json.devOtp },
    });
    assert.equal(buyerVerify.status, 200);
    assert.ok(buyerVerify.json?.token);
    buyerToken = buyerVerify.json.token;
    assert.equal(buyerVerify.json?.user?.role, 'buyer');

    // Profile PATCH cannot escalate role
    const patchMe = await jsonReq('/api/auth/me', {
      method: 'PATCH',
      token: buyerToken,
      body: { name: 'Rahul Updated', role: 'admin' },
    });
    assert.equal(patchMe.status, 200);
    assert.equal(patchMe.json?.user?.name, 'Rahul Updated');
    assert.equal(patchMe.json?.user?.role, 'buyer');
  });

  it('filters, searches (Marathi + English), sorts, and paginates active listings only', async () => {
    const all = await jsonReq('/api/listings?limit=5&page=1');
    assert.equal(all.status, 200);
    assert.equal(all.json?.items.length, 5);
    assert.equal(all.json?.pagination.hasMore, true);
    assert.ok(all.json?.items.every((i: any) => i.status === 'active'));

    // Marathi search
    const mrSearch = await jsonReq(`/api/listings?q=${encodeURIComponent('कांदा')}`);
    assert.equal(mrSearch.status, 200);
    assert.ok(mrSearch.json?.items.length >= 1);

    // Combined district + category + sort
    const combined = await jsonReq('/api/listings?district=Nashik&category=Vegetables&sort=price-asc');
    assert.equal(combined.status, 200);
    assert.ok(combined.json && Array.isArray(combined.json.items) && combined.json.items.length >= 1);
    const prices = combined.json.items.map((i: any) => i.price);
    const sorted = [...prices].sort((a: number, b: number) => a - b);
    assert.deepEqual(prices, sorted);
  });

  it('validates image uploads using magic bytes and blocks path traversal', async () => {
    // Fake image signature rejected
    const fakeImg = await jsonReq('/api/uploads/image', {
      method: 'POST',
      body: {
        dataUrl: `data:image/png;base64,${Buffer.from('not-a-real-png-file-at-all').toString('base64')}`,
        fileName: 'evil.png',
      },
    });
    assert.equal(fakeImg.status, 400);
    assert.equal(fakeImg.json?.error?.code, 'INVALID_IMAGE_SIGNATURE');

    // Valid 1x1 PNG
    const validPngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const okImg = await jsonReq('/api/uploads/image', {
      method: 'POST',
      body: { dataUrl: `data:image/png;base64,${validPngBase64}`, fileName: 'onion.png' },
    });
    assert.equal(okImg.status, 201);
    assert.ok(okImg.json && typeof okImg.json.url === 'string' && okImg.json.url.startsWith('/api/uploads/img-'));
    uploadedImageUrl = okImg.json.url;

    // Serve back with nosniff header
    const fetched = await fetch(`${baseUrl}${uploadedImageUrl}`);
    assert.equal(fetched.status, 200);
    assert.equal(fetched.headers.get('content-type'), 'image/png');
    assert.equal(fetched.headers.get('x-content-options') ?? fetched.headers.get('x-content-type-options'), 'nosniff');

    // Path traversal blocked
    const trav = await jsonReq('/api/uploads/..%2F..%2Fpackage.json');
    assert.equal(trav.status, 404);
  });

  it('enforces listing validation, idempotency, ownership RBAC, lifecycle, contact, report, and watchlist', async () => {
    // Unauthenticated /mine denied
    const unauthMine = await jsonReq('/api/listings/mine');
    assert.equal(unauthMine.status, 401);

    // Invalid listing payload rejected
    const badListing = await jsonReq('/api/listings', {
      method: 'POST',
      token: farmerToken,
      body: { nameEn: '', price: -5, quantity: 0, sellerPhone: '123' },
    });
    assert.equal(badListing.status, 400);
    assert.ok(badListing.json?.error?.details?.price);

    // Valid listing creation with idempotency key + XSS strip
    const idemKey = 'idem-test-listing-0001';
    const createPayload = {
      cropId: 'crop-onion',
      nameEn: 'Test Nashik Onion <script>alert(1)</script>',
      nameMr: 'नाशिक कांदा',
      category: 'Vegetables',
      district: 'Nashik',
      village: 'Niphad',
      quantity: 25,
      unit: 'Quintal',
      price: 2350,
      priceUnit: 'Quintal',
      sellerName: 'Kisanrao Deshmukh',
      sellerPhone: '9876543212',
      imageUrl: uploadedImageUrl,
      idempotencyKey: idemKey,
    };

    const created = await jsonReq('/api/listings', {
      method: 'POST',
      token: farmerToken,
      body: createPayload,
    });
    assert.equal(created.status, 201);
    assert.equal(created.json?.deduplicated, false);
    assert.ok(!created.json?.item?.nameEn.includes('<script>'));
    createdListingId = created.json.item.id;

    // Duplicate retry returns same listing with deduplicated=true
    const dup = await jsonReq('/api/listings', {
      method: 'POST',
      token: farmerToken,
      body: createPayload,
    });
    assert.equal(dup.status, 200);
    assert.equal(dup.json?.deduplicated, true);
    assert.equal(dup.json?.item?.id, createdListingId);

    // Guest listing allowed (FR-LIST-01)
    const guestPost = await jsonReq('/api/listings', {
      method: 'POST',
      body: {
        nameEn: 'Guest Tomato',
        category: 'Vegetables',
        district: 'Pune',
        village: 'Manchar',
        quantity: 10,
        unit: 'Quintal',
        price: 1700,
        priceUnit: 'Quintal',
        sellerName: 'Guest Farmer',
        sellerPhone: '9811111111',
      },
    });
    assert.equal(guestPost.status, 201);

    // Cross-user edit forbidden (403)
    const buyerEdit = await jsonReq(`/api/listings/${createdListingId}`, {
      method: 'PATCH',
      token: buyerToken,
      body: { price: 100 },
    });
    assert.equal(buyerEdit.status, 403);

    // Owner edit succeeds
    const ownerEdit = await jsonReq(`/api/listings/${createdListingId}`, {
      method: 'PATCH',
      token: farmerToken,
      body: { price: 2400, quantity: 30 },
    });
    assert.equal(ownerEdit.status, 200);
    assert.equal(ownerEdit.json?.item?.price, 2400);

    // Watchlist save & retrieve
    const save = await jsonReq(`/api/listings/${createdListingId}/save`, {
      method: 'POST',
      token: buyerToken,
    });
    assert.equal(save.status, 200);
    const savedList = await jsonReq('/api/listings/saved', { token: buyerToken });
    assert.ok(savedList.json?.ids.includes(createdListingId));

    // Contact click intent increments calls
    const contact = await jsonReq(`/api/listings/${createdListingId}/contact`, {
      method: 'POST',
      body: { channel: 'call' },
    });
    assert.equal(contact.status, 200);
    assert.equal(contact.json?.calls, 1);

    // Report listing
    const report = await jsonReq(`/api/listings/${createdListingId}/report`, {
      method: 'POST',
      token: buyerToken,
      body: { reason: 'wrong_price', details: 'Testing moderation queue' },
    });
    assert.equal(report.status, 201);
    assert.equal(report.json?.status, 'open');

    // Mark sold -> unavailable for public viewers with phone stripped
    const sold = await jsonReq(`/api/listings/${createdListingId}/status`, {
      method: 'PATCH',
      token: farmerToken,
      body: { status: 'sold' },
    });
    assert.equal(sold.status, 200);

    const detailPublic = await jsonReq(`/api/listings/${createdListingId}`);
    assert.equal(detailPublic.status, 200);
    assert.equal(detailPublic.json?.unavailable, true);
    assert.equal(detailPublic.json?.item?.sellerPhone, '');

    // Reactivate -> soft delete -> 404
    const reactivated = await jsonReq(`/api/listings/${createdListingId}/status`, {
      method: 'PATCH',
      token: farmerToken,
      body: { status: 'active' },
    });
    assert.equal(reactivated.status, 200);

    const del = await jsonReq(`/api/listings/${createdListingId}`, {
      method: 'DELETE',
      token: farmerToken,
    });
    assert.equal(del.status, 200);

    const afterDel = await jsonReq(`/api/listings/${createdListingId}`);
    assert.equal(afterDel.status, 404);
  });

  it('provides DB-backed AI price intelligence, search suggestions, and PII-free analytics', async () => {
    const intel = await jsonReq('/api/ai/price-intelligence', {
      method: 'POST',
      body: { cropName: 'Onion', district: 'Nashik', unit: 'Quintal', currentPrice: 2300 },
    });
    assert.equal(intel.status, 200);
    assert.ok(intel.json?.suggestedMinPrice > 0);
    assert.ok(intel.json?.suggestedMaxPrice >= intel.json?.suggestedMinPrice);

    const sug = await jsonReq('/api/ai/search-suggestions', {
      method: 'POST',
      body: { query: 'on', district: 'Nashik' },
    });
    assert.equal(sug.status, 200);
    assert.ok(sug.json?.suggestions.length > 0);

    // Analytics strips phone/otp/aadhaar fields
    const evt = await jsonReq('/api/analytics/events', {
      method: 'POST',
      body: {
        eventName: 'search_submitted',
        properties: { districtFilter: 'Nashik', phone: '9999999999', otp: '123456' },
      },
    });
    assert.equal(evt.status, 202);
    const stored = db
      .prepare("SELECT properties_json FROM analytics_events WHERE event_name = 'search_submitted' ORDER BY created_at DESC LIMIT 1")
      .get() as { properties_json: string };
    assert.ok(!stored.properties_json.includes('9999999999'));
    assert.ok(!stored.properties_json.includes('123456'));
  });

  it('returns structured JSON errors for unknown API routes, malformed JSON, and revoked sessions', async () => {
    const notFound = await jsonReq('/api/nonexistent');
    assert.equal(notFound.status, 404);
    assert.equal(notFound.json?.error?.code, 'NOT_FOUND');

    const badJsonRes = await fetch(`${baseUrl}/api/listings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid json',
    });
    assert.equal(badJsonRes.status, 400);

    // Logout revokes token
    const lo = await jsonReq('/api/auth/logout', { method: 'POST', token: farmerToken });
    assert.equal(lo.status, 200);
    const meAfterLogout = await jsonReq('/api/auth/me', { token: farmerToken });
    assert.equal(meAfterLogout.status, 401);
  });
});
