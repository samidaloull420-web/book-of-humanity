-- Initial schema draft. Apply only to the dedicated project D1 database.
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  email_verified_at TEXT,
  name TEXT NOT NULL,
  country TEXT,
  message TEXT NOT NULL,
  publication_consent_at TEXT,
  terms_version TEXT,
  terms_accepted_at TEXT,
  amount_microusd INTEGER NOT NULL DEFAULT 10000000 CHECK(amount_microusd > 0),
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','awaiting_payment','paid','cancelled','refunded')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS payments (
  txid TEXT PRIMARY KEY,
  order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
  amount_microusd INTEGER NOT NULL CHECK(amount_microusd > 0),
  confirmed_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS pages (
  page_number INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
  moderation_status TEXT NOT NULL DEFAULT 'pending' CHECK(moderation_status IN ('pending','approved','rejected')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS mail_outbox (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  kind TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(order_id,kind)
);
