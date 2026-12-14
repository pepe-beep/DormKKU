-- DormKKU SQLite Schema (Phase 1)
-- Idempotent DDL for all 9 core tables

CREATE TABLE IF NOT EXISTS dorms (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  zone TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  gender_policy TEXT NOT NULL DEFAULT 'any'
    CHECK (gender_policy IN ('any', 'female', 'male')),
  dorm_type TEXT NOT NULL DEFAULT 'private'
    CHECK (dorm_type IN ('private', 'kku_central', 'kku_network')),
  price_min INTEGER,
  price_max INTEGER,
  monthly_equiv_min INTEGER,
  water_rate TEXT NOT NULL DEFAULT '',
  electric_rate TEXT NOT NULL DEFAULT '',
  deposit TEXT NOT NULL DEFAULT '',
  lease_min_months INTEGER,
  phone TEXT NOT NULL DEFAULT '',
  line_id TEXT NOT NULL DEFAULT '',
  lat REAL,
  lng REAL,
  image_url TEXT NOT NULL DEFAULT '',
  images_json TEXT NOT NULL DEFAULT '[]',
  amenities_json TEXT NOT NULL DEFAULT '[]',
  description TEXT NOT NULL DEFAULT '',
  extra_json TEXT NOT NULL DEFAULT '{}',
  rooms_json TEXT NOT NULL DEFAULT '[]',
  availability_status TEXT NOT NULL DEFAULT 'unverified'
    CHECK (availability_status IN ('vacant', 'full', 'unverified')),
  availability_source TEXT NOT NULL DEFAULT '',
  freshness_tier TEXT NOT NULL DEFAULT 'stale_6m'
    CHECK (freshness_tier IN ('fresh_14d', 'recent_6m', 'stale_6m')),
  last_source_updated_at TEXT,
  content_hash TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_dorms_zone ON dorms(zone);
CREATE INDEX IF NOT EXISTS idx_dorms_price_min ON dorms(price_min);
CREATE INDEX IF NOT EXISTS idx_dorms_phone ON dorms(phone);
CREATE INDEX IF NOT EXISTS idx_dorms_freshness ON dorms(freshness_tier);

CREATE TABLE IF NOT EXISTS dorm_sources (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dorm_id TEXT NOT NULL REFERENCES dorms(id) ON DELETE CASCADE,
  source_name TEXT NOT NULL,
  source_external_id TEXT NOT NULL,
  source_url TEXT NOT NULL,
  raw_name TEXT NOT NULL,
  raw_price_min INTEGER,
  raw_price_max INTEGER,
  raw_phone TEXT NOT NULL DEFAULT '',
  source_updated_at TEXT,
  fetched_at TEXT NOT NULL DEFAULT (datetime('now')),
  content_hash TEXT NOT NULL DEFAULT '',
  UNIQUE (source_name, source_external_id)
);

CREATE INDEX IF NOT EXISTS idx_dorm_sources_dorm_id ON dorm_sources(dorm_id);

CREATE TABLE IF NOT EXISTS crawl_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_name TEXT NOT NULL,
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  finished_at TEXT,
  status TEXT NOT NULL DEFAULT 'running'
    CHECK (status IN ('running', 'completed', 'failed')),
  items_discovered INTEGER NOT NULL DEFAULT 0,
  items_new INTEGER NOT NULL DEFAULT 0,
  items_updated INTEGER NOT NULL DEFAULT 0,
  items_skipped INTEGER NOT NULL DEFAULT 0,
  items_failed INTEGER NOT NULL DEFAULT 0,
  error_summary TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'student'
    CHECK (role IN ('student', 'owner', 'admin')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);

CREATE TABLE IF NOT EXISTS pdpa_consents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL
    CHECK (purpose IN ('status_report', 'alert_subscription', 'account')),
  policy_version TEXT NOT NULL,
  accepted INTEGER NOT NULL DEFAULT 1 CHECK (accepted IN (0, 1)),
  consented_at TEXT NOT NULL DEFAULT (datetime('now')),
  revoked_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_pdpa_consents_user_purpose ON pdpa_consents(user_id, purpose);

CREATE TABLE IF NOT EXISTS status_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dorm_id TEXT NOT NULL REFERENCES dorms(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reported_status TEXT NOT NULL CHECK (reported_status IN ('vacant', 'full')),
  note TEXT NOT NULL DEFAULT '',
  consent_id INTEGER NOT NULL REFERENCES pdpa_consents(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_status_reports_dorm_id ON status_reports(dorm_id);

CREATE TABLE IF NOT EXISTS alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  query_text TEXT NOT NULL DEFAULT '',
  max_price INTEGER,
  gender_policy TEXT NOT NULL DEFAULT 'any'
    CHECK (gender_policy IN ('any', 'female', 'male')),
  landmark_key TEXT NOT NULL DEFAULT '',
  max_dist_km REAL,
  consent_id INTEGER NOT NULL REFERENCES pdpa_consents(id),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_alerts_user_id ON alerts(user_id);

CREATE TABLE IF NOT EXISTS alert_matches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  alert_id INTEGER NOT NULL REFERENCES alerts(id) ON DELETE CASCADE,
  dorm_id TEXT NOT NULL REFERENCES dorms(id) ON DELETE CASCADE,
  match_reason TEXT NOT NULL
    CHECK (match_reason IN ('new_dorm', 'price_drop', 'status_vacant')),
  seen INTEGER NOT NULL DEFAULT 0 CHECK (seen IN (0, 1)),
  matched_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_alert_matches_alert_id ON alert_matches(alert_id);

-- Phase 5: ประวัติราคาเทียบเท่ารายเดือน (ใช้ตรวจ price_drop จริงใน alert matcher)
-- CREATE IF NOT EXISTS → เปิด DB เดิมแล้วได้ตารางนี้อัตโนมัติผ่าน initSchema
CREATE TABLE IF NOT EXISTS price_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dorm_id TEXT NOT NULL REFERENCES dorms(id) ON DELETE CASCADE,
  price INTEGER NOT NULL,
  recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_price_history_dorm_id ON price_history(dorm_id);
