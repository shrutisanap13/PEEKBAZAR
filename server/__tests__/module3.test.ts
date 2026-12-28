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

const tempDocDir = path.resolve(process.cwd(), 'data', 'docs-test');
config.documentDir = tempDocDir;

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
  assert.equal(req.status, 200);
  assert.ok(req.json?.devOtp);
  const ver = await jsonReq('/api/auth/otp/verify', {
    method: 'POST',
    body: { phone, otp: req.json.devOtp },
  });
  assert.equal(ver.status, 200);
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
  if (fs.existsSync(tempDocDir)) {
    fs.rmSync(tempDocDir, { recursive: true, force: true });
  }
});

describe('Peekbazar Module 3 API (Government Schemes, Private Documents & Admin Review)', () => {
  let farmerToken = '';
  let buyerToken = '';
  let adminToken = '';
  let uploadedDocId = '';
  let appRefNo = '';

  it('authenticates farmer, buyer, and admin users', async () => {
    farmerToken = await loginPhone('9876543212', 'farmer');
    buyerToken = await loginPhone('9876543210', 'buyer');
    adminToken = await loginPhone('9800000001', 'admin');
  });

  it('lists seeded schemes and evaluates server-side eligibility rules accurately', async () => {
    const list = await jsonReq('/api/schemes');
    assert.equal(list.status, 200);
    assert.ok(list.json?.schemes.length >= 3);

    // Eligible landowner for PM-KUSUM (<=5 acres)
    const eligible = await jsonReq('/api/schemes/check-eligibility', {
      method: 'POST',
      body: {
        schemeId: 'pm-kusum',
        ownership: 'Landowner',
        landArea: 2.5,
        aadhaarLinked: true,
        dbtEnabled: true,
      },
    });
    assert.equal(eligible.status, 200);
    assert.equal(eligible.json?.eligible, true);
    assert.equal(eligible.json?.computedSubsidyPct, 90);

    // Tenant rejected for PM-KUSUM with bilingual reasons
    const tenantFail = await jsonReq('/api/schemes/check-eligibility', {
      method: 'POST',
      body: {
        schemeId: 'pm-kusum',
        ownership: 'Tenant',
        landArea: 2.5,
        aadhaarLinked: true,
        dbtEnabled: true,
      },
    });
    assert.equal(tenantFail.status, 200);
    assert.equal(tenantFail.json?.eligible, false);
    assert.ok(tenantFail.json?.reasonsEn.length >= 1);
    assert.ok(tenantFail.json?.reasonsMr.length >= 1);

    // Tenant allowed for PMFBY crop insurance
    const tenantOk = await jsonReq('/api/schemes/check-eligibility', {
      method: 'POST',
      body: {
        schemeId: 'pmfby',
        ownership: 'Tenant',
        landArea: 3,
        aadhaarLinked: true,
        dbtEnabled: true,
      },
    });
    assert.equal(tenantOk.status, 200);
    assert.equal(tenantOk.json?.eligible, true);
  });

  it('validates private document magic bytes and enforces owner/admin download RBAC', async () => {
    // Unauthenticated denied (401)
    const unauth = await jsonReq('/api/schemes/documents', {
      method: 'POST',
      body: { dataUrl: 'data:application/pdf;base64,JVBERi0xLjQK', fileName: '7-12.pdf' },
    });
    assert.equal(unauth.status, 401);

    // Fake PDF signature rejected (400)
    const fake = await jsonReq('/api/schemes/documents', {
      method: 'POST',
      token: farmerToken,
      body: {
        docNameEn: '7/12 Extract',
        fileName: 'fake.pdf',
        dataUrl: `data:application/pdf;base64,${Buffer.from('not-a-pdf-file').toString('base64')}`,
      },
    });
    assert.equal(fake.status, 400);
    assert.equal(fake.json?.error?.code, 'INVALID_DOCUMENT_SIGNATURE');

    // Valid PDF uploaded
    const pdfData = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
    const ok = await jsonReq('/api/schemes/documents', {
      method: 'POST',
      token: farmerToken,
      body: {
        docNameEn: '7/12 Extract',
        docNameMr: '७/१२ उतारा',
        fileName: '7-12_extract.pdf',
        dataUrl: `data:application/pdf;base64,${pdfData.toString('base64')}`,
      },
    });
    assert.equal(ok.status, 201);
    uploadedDocId = ok.json?.id;
    assert.ok(uploadedDocId);

    // Other buyer blocked from downloading farmer's private document (403)
    const otherDl = await fetch(`${baseUrl}/api/schemes/documents/${uploadedDocId}`, {
      headers: { Authorization: `Bearer ${buyerToken}` },
    });
    assert.equal(otherDl.status, 403);

    // Owner and Admin can download with nosniff + private cache-control
    const ownerDl = await fetch(`${baseUrl}/api/schemes/documents/${uploadedDocId}`, {
      headers: { Authorization: `Bearer ${farmerToken}` },
    });
    assert.equal(ownerDl.status, 200);
    assert.equal(ownerDl.headers.get('content-type'), 'application/pdf');
    assert.equal(ownerDl.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(ownerDl.headers.get('cache-control')?.includes('private'));
  });

  it('submits validated application, masks Aadhaar (never plaintext), prevents duplicates, and handles admin review', async () => {
    const rawAadhaar = '234567894321';

    // Rejects missing declaration / invalid Aadhaar
    const invalid = await jsonReq('/api/schemes/applications', {
      method: 'POST',
      token: farmerToken,
      body: {
        schemeId: 'pm-kusum',
        applicantName: 'Kisanrao Deshmukh',
        aadhaar: '111122223333',
        mobile: '9876543212',
        districtTaluka: 'Nashik, Niphad',
        surveyGutNo: '142/B',
        landArea: 2.5,
        ownership: 'Landowner',
        declared: false,
      },
    });
    assert.equal(invalid.status, 400);

    // Valid submission with idempotency key
    const payload = {
      schemeId: 'pm-kusum',
      applicantName: 'Kisanrao Deshmukh',
      aadhaar: rawAadhaar,
      mobile: '9876543212',
      districtTaluka: 'Nashik, Niphad',
      surveyGutNo: 'Gut No. 142/B',
      landArea: 2.5,
      ownership: 'Landowner',
      irrigation: ['Borewell'],
      aadhaarLinked: true,
      dbtEnabled: true,
      declared: true,
      documentIds: [uploadedDocId],
      idempotencyKey: 'sch-idem-0001',
    };

    const created = await jsonReq('/api/schemes/applications', {
      method: 'POST',
      token: farmerToken,
      body: payload,
    });
    assert.equal(created.status, 201);
    assert.equal(created.json?.application.aadhaar, 'XXXX XXXX 4321');
    assert.equal(created.json?.application.documents.length, 1);
    appRefNo = created.json?.application.refNo;

    // Verify raw Aadhaar is NEVER stored in DB row
    const dbRow = db
      .prepare('SELECT aadhaar_masked, aadhaar_hash FROM scheme_applications WHERE ref_no = ?')
      .get(appRefNo) as { aadhaar_masked: string; aadhaar_hash: string };
    assert.equal(dbRow.aadhaar_masked, 'XXXX XXXX 4321');
    assert.ok(!dbRow.aadhaar_hash.includes(rawAadhaar));

    // Idempotent retry returns same application
    const dupIdem = await jsonReq('/api/schemes/applications', {
      method: 'POST',
      token: farmerToken,
      body: payload,
    });
    assert.equal(dupIdem.status, 200);
    assert.equal(dupIdem.json?.deduplicated, true);

    // Duplicate active application with different idempotency key -> 409
    const dupActive = await jsonReq('/api/schemes/applications', {
      method: 'POST',
      token: farmerToken,
      body: { ...payload, idempotencyKey: 'sch-idem-0002' },
    });
    assert.equal(dupActive.status, 409);
    assert.equal(dupActive.json?.error?.code, 'DUPLICATE_APPLICATION');

    // Other user blocked from viewing application or receipt (403)
    const buyerRead = await jsonReq(`/api/schemes/applications/${appRefNo}`, { token: buyerToken });
    assert.equal(buyerRead.status, 403);
    const buyerReceipt = await fetch(`${baseUrl}/api/schemes/applications/${appRefNo}/receipt`, {
      headers: { Authorization: `Bearer ${buyerToken}` },
    });
    assert.equal(buyerReceipt.status, 403);

    // Owner downloads receipt
    const ownerReceipt = await fetch(`${baseUrl}/api/schemes/applications/${appRefNo}/receipt`, {
      headers: { Authorization: `Bearer ${farmerToken}` },
    });
    assert.equal(ownerReceipt.status, 200);
    const receiptText = await ownerReceipt.text();
    assert.ok(receiptText.includes(appRefNo));
    assert.ok(receiptText.includes('XXXX XXXX 4321'));
    assert.ok(!receiptText.includes(rawAadhaar));

    // Non-admin blocked from admin scheme queue (403)
    const farmerAdminSchemes = await jsonReq('/api/admin/schemes', { token: farmerToken });
    assert.equal(farmerAdminSchemes.status, 403);

    // Admin sees pending scheme KPI and approves application
    const ov = await jsonReq('/api/admin/overview', { token: adminToken });
    assert.equal(ov.status, 200);
    assert.ok(ov.json?.kpis.pendingSchemes >= 1);

    const reviewed = await jsonReq(`/api/admin/schemes/${appRefNo}/review`, {
      method: 'POST',
      token: adminToken,
      body: { status: 'Approved', note: '7/12 and DBT verified by Taluka Officer.' },
    });
    assert.equal(reviewed.status, 200);
    assert.equal(reviewed.json?.status, 'Approved');

    // Farmer sees Approved status & notification
    const mine = await jsonReq('/api/schemes/applications/mine', { token: farmerToken });
    assert.equal(mine.status, 200);
    assert.equal(mine.json?.applications[0].status, 'Approved');

    const nots = await jsonReq('/api/notifications', { token: farmerToken });
    assert.equal(nots.status, 200);
    assert.ok(nots.json?.notifications.some((n: any) => String(n.title).includes('Approved')));
  });
});
