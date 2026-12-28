# Peekbazar — Farmer-to-Buyer Agricultural Marketplace

Full-stack bilingual (English / Marathi) agricultural marketplace built with **React 19**, **Tailwind CSS v4**, **Express 4**, **TypeScript**, and **Node built-in SQLite (`node:sqlite`)**.

---

## Completed Modules (1–4)

1. **Module 1 — Core Marketplace, Auth & Discovery**
   - Phone + OTP authentication (`scrypt`-hashed OTPs, cooldown, attempt limits, single-use replay protection, `HttpOnly` cookie + Bearer session tokens).
   - Produce catalog, English/Marathi/alias search, district/village/category/grade filters, sorting, and pagination.
   - Publish produce with idempotency deduplication, magic-byte validated photo upload (`/api/uploads/*`), and server-side AI/DB price intelligence (`/api/ai/*`).
   - Farmer seller dashboard (owner-scoped edit, mark sold, pause/reactivate, soft-delete).
   - Listing detail modal with copyable phone fallback, unavailable-listing protection, and **Report Listing**.

2. **Module 2 — Trust, Moderation, Negotiation & Orders**
   - Real buyer–farmer chat threads, counter-offers, decline, and atomic **Accept Offer → Order**.
   - Order management with server-computed totals, idempotency keys, live transport tracking updates (seller/admin), status transitions, and downloadable invoices.
   - UPI payment recording (`sandbox` settlement mode) with VPA validation/masking and double-payment protection (`409`).
   - Buyer profile with live DB counts & order history, watchlist sync, persistent per-user notifications, and RBAC-protected Admin Moderation Dashboard (reports queue, listings moderation, masked users directory, append-only audit log).

3. **Module 3 — Government Schemes & Subsidies**
   - Database-backed schemes catalog (`PM-KUSUM`, `PM-KISAN`, `PMFBY`) and server-side bilingual eligibility engine.
   - Private PDF/JPEG/PNG/WebP document uploads (`data/documents/`) protected by magic-byte verification and strict owner/admin download RBAC.
   - Validated applications with masked/hashed Aadhaar (plaintext Aadhaar is never persisted), duplicate prevention, downloadable receipts, and Admin review tab.

4. **Module 4 — Production Hardening & Finalization**
   - Removed legacy mock state/fallback logic from `AppContext`.
   - Added React `ErrorBoundary`, notification deep-linking (`chat`, `order-details`, `live-tracking`, `upi-payment`, `scheme-success`), and real admin pending badge counts.
   - Added periodic DB hygiene service (`server/services/maintenance.ts`) for listing expiry and OTP/session pruning.
   - Full cross-module E2E test suite, production `Dockerfile`, `.env.example`, and enhanced `/api/health`.

---

## Quick Start (Local Development)

**Prerequisites:** Node.js **22.5+** (tested on Node 26; built-in `node:sqlite` required).

```bash
npm install
cp .env.example .env.local
```

Run backend API and frontend dev server in two terminals:

```bash
# Terminal 1 — API server on http://localhost:3001
npm run server

# Terminal 2 — Vite dev server on http://localhost:3000 (proxies /api -> :3001)
npm run dev
```

### Seeded Test Accounts (Dev Sandbox OTP)
In non-production mode without `SMS_PROVIDER_API_KEY`, the API returns `devOtp` so you can complete real hashed OTP verification locally:
- **Farmer:** `9876543212` (Kisanrao Deshmukh)
- **Buyer:** `9876543210` (Rahul Patil)
- **Admin:** `9800000001` (Peekbazar Admin)

---

## Single-Process Production Run

```bash
npm run build
NODE_ENV=production npm start
```

Serves both the REST API (`/api/*`) and built SPA (`dist/`) on `PORT` (default `3001`).

### Docker Deployment

```bash
docker build -t peekbazar .
docker run -d -p 3001:3001 \
  -v peekbazar_data:/app/data \
  -e NODE_ENV=production \
  -e SMS_PROVIDER_API_KEY=your_key \
  -e GEMINI_API_KEY=your_optional_key \
  peekbazar
```

---

## Verification Commands

```bash
npm run lint   # TypeScript typecheck
npm test       # Integration + full cross-module E2E tests (Modules 1–4)
npm run build  # Production Vite build
```

---

## Key Environment Notes Before Public Launch
- Configure a live **SMS/OTP provider** (`SMS_PROVIDER_API_KEY`) to deliver OTPs when `NODE_ENV=production`.
- Connect a live **UPI payment gateway** (Razorpay/PhonePe/NPCI) and webhooks to replace `sandbox` payment settlement.
- For multi-instance horizontal scaling, swap `server/db.ts` to PostgreSQL and `uploads`/`documents` routes to cloud object storage (S3/GCS).
- Note: `server/routes/schemes.ts` manages internal Peekbazar subsidy workflows; direct MahaDBT / government portal integration requires official credentials.
