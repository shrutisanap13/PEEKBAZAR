import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config.ts';

export type DbInstance = DatabaseSync;

let _db: DatabaseSync | null = null;

export function getDb(customPath?: string): DatabaseSync {
  if (_db && !customPath) return _db;

  const targetPath = customPath || config.dbPath;
  if (targetPath !== ':memory:') {
    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new DatabaseSync(targetPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA busy_timeout = 5000;');
  initSchema(db);

  if (!customPath) {
    _db = db;
  }
  return db;
}

export function closeDb(): void {
  if (_db) {
    try {
      _db.close();
    } catch {
      // ignore close errors during shutdown
    }
    _db = null;
  }
}

export function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      phone TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      name_mr TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL CHECK (role IN ('farmer', 'buyer', 'moderator', 'admin')) DEFAULT 'farmer',
      location TEXT NOT NULL DEFAULT '',
      village TEXT NOT NULL DEFAULT '',
      district TEXT NOT NULL DEFAULT '',
      language TEXT NOT NULL CHECK (language IN ('bilingual', 'en', 'mr')) DEFAULT 'bilingual',
      delivery_address TEXT NOT NULL DEFAULT '',
      avatar_url TEXT NOT NULL DEFAULT '',
      verified INTEGER NOT NULL DEFAULT 0,
      notifications_enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS otp_challenges (
      id TEXT PRIMARY KEY,
      phone TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('farmer', 'buyer', 'moderator', 'admin')),
      otp_hash TEXT NOT NULL,
      salt TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 5,
      expires_at TEXT NOT NULL,
      consumed_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_otp_phone_created ON otp_challenges(phone, created_at DESC);

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      user_agent TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);

    CREATE TABLE IF NOT EXISTS crops (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name_en TEXT NOT NULL,
      name_mr TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('Vegetables', 'Fruits', 'Grains', 'Spices & Cash Crops', 'Organic')),
      default_unit TEXT NOT NULL,
      default_price_unit TEXT NOT NULL,
      default_image TEXT NOT NULL DEFAULT '',
      aliases TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS locations (
      id TEXT PRIMARY KEY,
      district TEXT NOT NULL,
      village TEXT NOT NULL,
      state TEXT NOT NULL DEFAULT 'Maharashtra',
      UNIQUE(district, village)
    );
    CREATE INDEX IF NOT EXISTS idx_locations_district ON locations(district);

    CREATE TABLE IF NOT EXISTS listings (
      id TEXT PRIMARY KEY,
      owner_id TEXT,
      crop_id TEXT,
      name_en TEXT NOT NULL,
      name_mr TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('Vegetables', 'Fruits', 'Grains', 'Spices & Cash Crops', 'Organic')),
      district TEXT NOT NULL,
      village TEXT NOT NULL,
      quantity REAL NOT NULL CHECK (quantity > 0),
      unit TEXT NOT NULL,
      price REAL NOT NULL CHECK (price > 0),
      price_unit TEXT NOT NULL,
      grade TEXT NOT NULL DEFAULT 'Grade A',
      is_organic INTEGER NOT NULL DEFAULT 0,
      seller_name TEXT NOT NULL,
      seller_name_mr TEXT NOT NULL DEFAULT '',
      seller_phone TEXT NOT NULL,
      seller_avatar TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('active', 'sold', 'expired', 'inactive', 'pending', 'removed')) DEFAULT 'active',
      verified INTEGER NOT NULL DEFAULT 0,
      views INTEGER NOT NULL DEFAULT 0,
      calls INTEGER NOT NULL DEFAULT 0,
      idempotency_key TEXT UNIQUE,
      published_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (crop_id) REFERENCES crops(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_listings_status_published ON listings(status, published_at DESC);
    CREATE INDEX IF NOT EXISTS idx_listings_district_village ON listings(district, village);
    CREATE INDEX IF NOT EXISTS idx_listings_category ON listings(category);
    CREATE INDEX IF NOT EXISTS idx_listings_owner ON listings(owner_id);

    CREATE TABLE IF NOT EXISTS listing_images (
      id TEXT PRIMARY KEY,
      listing_id TEXT,
      uploader_id TEXT,
      filename TEXT NOT NULL UNIQUE,
      original_name TEXT NOT NULL DEFAULT '',
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (listing_id) REFERENCES listings(id) ON DELETE CASCADE,
      FOREIGN KEY (uploader_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS saved_listings (
      user_id TEXT NOT NULL,
      listing_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, listing_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (listing_id) REFERENCES listings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS contact_events (
      id TEXT PRIMARY KEY,
      listing_id TEXT NOT NULL,
      caller_user_id TEXT,
      channel TEXT NOT NULL CHECK (channel IN ('call', 'chat')) DEFAULT 'call',
      session_id TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (listing_id) REFERENCES listings(id) ON DELETE CASCADE,
      FOREIGN KEY (caller_user_id) REFERENCES users(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_contact_listing ON contact_events(listing_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      listing_id TEXT NOT NULL,
      reporter_user_id TEXT,
      reason TEXT NOT NULL CHECK (reason IN ('fake_listing', 'wrong_price', 'wrong_contact', 'spam', 'offensive', 'already_sold', 'other')),
      details TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('open', 'reviewed', 'closed')) DEFAULT 'open',
      resolution TEXT NOT NULL DEFAULT '',
      resolved_by TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (listing_id) REFERENCES listings(id) ON DELETE CASCADE,
      FOREIGN KEY (reporter_user_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (resolved_by) REFERENCES users(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status, created_at DESC);

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_user_id TEXT,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      previous_state TEXT,
      new_state TEXT,
      reason TEXT NOT NULL DEFAULT '',
      correlation_id TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity_type, entity_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS analytics_events (
      id TEXT PRIMARY KEY,
      event_name TEXT NOT NULL,
      session_id TEXT NOT NULL DEFAULT '',
      listing_id TEXT,
      properties_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      FOREIGN KEY (listing_id) REFERENCES listings(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_analytics_name_created ON analytics_events(event_name, created_at DESC);

    -- ─────────────────────────────────────────────────────────────────
    -- Module 2 Schema: Chat Negotiation, Offers, Orders, Payments,
    -- Moderation Actions & Notifications (additive, preserves Module 1)
    -- ─────────────────────────────────────────────────────────────────

    CREATE TABLE IF NOT EXISTS chat_threads (
      id TEXT PRIMARY KEY,
      listing_id TEXT NOT NULL,
      buyer_id TEXT NOT NULL,
      seller_id TEXT,
      status TEXT NOT NULL CHECK (status IN ('open', 'closed')) DEFAULT 'open',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(listing_id, buyer_id),
      FOREIGN KEY (listing_id) REFERENCES listings(id) ON DELETE CASCADE,
      FOREIGN KEY (buyer_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (seller_id) REFERENCES users(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_chat_threads_buyer ON chat_threads(buyer_id, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_chat_threads_seller ON chat_threads(seller_id, updated_at DESC);

    CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL,
      sender_id TEXT,
      sender_role TEXT NOT NULL CHECK (sender_role IN ('buyer', 'seller', 'system')),
      text_en TEXT NOT NULL,
      text_mr TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (thread_id) REFERENCES chat_threads(id) ON DELETE CASCADE,
      FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_chat_messages_thread ON chat_messages(thread_id, created_at ASC);

    CREATE TABLE IF NOT EXISTS price_offers (
      id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL,
      listing_id TEXT NOT NULL,
      proposed_by_user_id TEXT NOT NULL,
      proposed_by_role TEXT NOT NULL CHECK (proposed_by_role IN ('buyer', 'seller')),
      price_per_unit REAL NOT NULL CHECK (price_per_unit > 0),
      quantity REAL NOT NULL CHECK (quantity > 0),
      unit TEXT NOT NULL,
      total_amount REAL NOT NULL CHECK (total_amount > 0),
      delivery_note TEXT NOT NULL DEFAULT 'Farm-gate pickup / direct delivery',
      status TEXT NOT NULL CHECK (status IN ('pending', 'countered', 'accepted', 'rejected', 'superseded')) DEFAULT 'pending',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (thread_id) REFERENCES chat_threads(id) ON DELETE CASCADE,
      FOREIGN KEY (listing_id) REFERENCES listings(id) ON DELETE CASCADE,
      FOREIGN KEY (proposed_by_user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_price_offers_thread ON price_offers(thread_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      listing_id TEXT NOT NULL,
      thread_id TEXT,
      offer_id TEXT,
      buyer_id TEXT NOT NULL,
      seller_id TEXT,
      product_name_en TEXT NOT NULL,
      product_name_mr TEXT NOT NULL DEFAULT '',
      grade TEXT NOT NULL DEFAULT 'Grade A',
      quantity REAL NOT NULL CHECK (quantity > 0),
      unit TEXT NOT NULL,
      rate_per_unit REAL NOT NULL CHECK (rate_per_unit > 0),
      subtotal REAL NOT NULL CHECK (subtotal > 0),
      transport_fee REAL NOT NULL DEFAULT 0 CHECK (transport_fee >= 0),
      total REAL NOT NULL CHECK (total > 0),
      status TEXT NOT NULL CHECK (status IN ('Pending', 'Confirmed', 'In Transit', 'Completed', 'Cancelled')) DEFAULT 'Pending',
      status_mr TEXT NOT NULL DEFAULT 'प्रलंबित',
      paid INTEGER NOT NULL DEFAULT 0,
      payment_method TEXT NOT NULL DEFAULT 'Pending UPI',
      producer_name TEXT NOT NULL,
      producer_location TEXT NOT NULL,
      producer_phone TEXT NOT NULL,
      image_url TEXT NOT NULL DEFAULT '',
      delivery_address TEXT NOT NULL DEFAULT '',
      vehicle_info TEXT NOT NULL DEFAULT 'Pending assignment',
      driver_name TEXT NOT NULL DEFAULT 'To be assigned',
      driver_phone TEXT NOT NULL DEFAULT '',
      route_progress INTEGER NOT NULL DEFAULT 0 CHECK (route_progress >= 0 AND route_progress <= 100),
      eta_minutes INTEGER,
      distance_km INTEGER,
      idempotency_key TEXT UNIQUE,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (listing_id) REFERENCES listings(id) ON DELETE RESTRICT,
      FOREIGN KEY (thread_id) REFERENCES chat_threads(id) ON DELETE SET NULL,
      FOREIGN KEY (offer_id) REFERENCES price_offers(id) ON DELETE SET NULL,
      FOREIGN KEY (buyer_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (seller_id) REFERENCES users(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_orders_buyer ON orders(buyer_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_orders_seller ON orders(seller_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status, created_at DESC);

    CREATE TABLE IF NOT EXISTS order_events (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      step TEXT NOT NULL,
      step_mr TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      actor_user_id TEXT,
      completed INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
      FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_order_events_order ON order_events(order_id, created_at ASC);

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      payer_user_id TEXT NOT NULL,
      amount REAL NOT NULL CHECK (amount > 0),
      method TEXT NOT NULL,
      vpa_masked TEXT NOT NULL DEFAULT '',
      reference_no TEXT NOT NULL UNIQUE,
      idempotency_key TEXT UNIQUE,
      status TEXT NOT NULL CHECK (status IN ('pending', 'succeeded', 'failed')) DEFAULT 'succeeded',
      settlement_mode TEXT NOT NULL CHECK (settlement_mode IN ('sandbox', 'gateway')) DEFAULT 'sandbox',
      created_at TEXT NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
      FOREIGN KEY (payer_user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_payments_order ON payments(order_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS moderation_actions (
      id TEXT PRIMARY KEY,
      report_id TEXT,
      listing_id TEXT NOT NULL,
      actor_user_id TEXT NOT NULL,
      action TEXT NOT NULL CHECK (action IN ('no_action', 'hide_listing', 'restore_listing', 'remove_listing', 'approve_listing')),
      reason TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (report_id) REFERENCES reports(id) ON DELETE SET NULL,
      FOREIGN KEY (listing_id) REFERENCES listings(id) ON DELETE CASCADE,
      FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE RESTRICT
    );
    CREATE INDEX IF NOT EXISTS idx_moderation_listing ON moderation_actions(listing_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_moderation_report ON moderation_actions(report_id);

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      target_screen TEXT NOT NULL DEFAULT '',
      entity_id TEXT NOT NULL DEFAULT '',
      read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, read, created_at DESC);

    -- ─────────────────────────────────────────────────────────────────
    -- Module 3 Schema: Government Schemes, Eligibility & Documents
    -- (additive, preserves Modules 1 & 2)
    -- ─────────────────────────────────────────────────────────────────

    CREATE TABLE IF NOT EXISTS schemes (
      id TEXT PRIMARY KEY,
      name_en TEXT NOT NULL,
      name_mr TEXT NOT NULL,
      subsidy_type TEXT NOT NULL,
      description_en TEXT NOT NULL DEFAULT '',
      description_mr TEXT NOT NULL DEFAULT '',
      max_subsidy_pct INTEGER NOT NULL CHECK (max_subsidy_pct > 0 AND max_subsidy_pct <= 100),
      estimated_subsidy REAL NOT NULL CHECK (estimated_subsidy >= 0),
      farmer_contribution REAL NOT NULL CHECK (farmer_contribution >= 0),
      max_land_acres REAL NOT NULL DEFAULT 10,
      requires_landowner INTEGER NOT NULL DEFAULT 1,
      required_docs_json TEXT NOT NULL DEFAULT '[]',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS scheme_applications (
      ref_no TEXT PRIMARY KEY,
      applicant_user_id TEXT NOT NULL,
      scheme_id TEXT NOT NULL,
      applicant_name TEXT NOT NULL,
      aadhaar_masked TEXT NOT NULL,
      aadhaar_hash TEXT NOT NULL,
      mobile TEXT NOT NULL,
      district_taluka TEXT NOT NULL,
      survey_gut_no TEXT NOT NULL,
      land_area REAL NOT NULL CHECK (land_area > 0),
      ownership TEXT NOT NULL CHECK (ownership IN ('Landowner', 'Tenant', 'Labourer')),
      irrigation_json TEXT NOT NULL DEFAULT '[]',
      aadhaar_linked INTEGER NOT NULL DEFAULT 0,
      dbt_enabled INTEGER NOT NULL DEFAULT 0,
      computed_subsidy_pct INTEGER NOT NULL DEFAULT 0,
      subsidy_amount REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL CHECK (status IN ('Under Review', 'Approved', 'Needs Review', 'Rejected')) DEFAULT 'Under Review',
      reviewer_id TEXT,
      review_note TEXT NOT NULL DEFAULT '',
      idempotency_key TEXT UNIQUE,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (applicant_user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (scheme_id) REFERENCES schemes(id) ON DELETE RESTRICT,
      FOREIGN KEY (reviewer_id) REFERENCES users(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_scheme_apps_user ON scheme_applications(applicant_user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_scheme_apps_status ON scheme_applications(status, created_at DESC);

    CREATE TABLE IF NOT EXISTS scheme_documents (
      id TEXT PRIMARY KEY,
      application_ref TEXT,
      uploader_user_id TEXT NOT NULL,
      doc_name_en TEXT NOT NULL,
      doc_name_mr TEXT NOT NULL DEFAULT '',
      original_name TEXT NOT NULL DEFAULT '',
      storage_filename TEXT NOT NULL UNIQUE,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (application_ref) REFERENCES scheme_applications(ref_no) ON DELETE CASCADE,
      FOREIGN KEY (uploader_user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_scheme_docs_app ON scheme_documents(application_ref);
  `);
}

export function withTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore rollback errors
    }
    throw err;
  }
}
