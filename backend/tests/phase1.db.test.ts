import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { createApp } from "../src/app.js";
import { initSchema, listTables, openDatabase } from "../src/db/database.js";

const EXPECTED_TABLES = [
  "alert_matches",
  "alerts",
  "crawl_runs",
  "dorm_sources",
  "dorms",
  "pdpa_consents",
  "price_history",
  "sessions",
  "status_reports",
  "users",
];

test("Phase 1: idempotent schema creates all 10 tables with foreign_keys enabled", () => {
  const db = openDatabase(":memory:");
  initSchema(db); // second call must be idempotent
  const tables = listTables(db);
  assert.deepEqual(tables, EXPECTED_TABLES);

  const fk = db.prepare("PRAGMA foreign_keys").get() as { foreign_keys: number };
  assert.equal(fk.foreign_keys, 1);
  db.close();
});

test("Phase 1: CHECK constraints and UNIQUE constraints reject invalid data", () => {
  const db = openDatabase(":memory:");

  assert.throws(() => {
    db.prepare(
      "INSERT INTO dorms (id, name, dorm_type) VALUES ('d1', 'Test', 'invalid_type')"
    ).run();
  }, /CHECK constraint failed/);

  assert.throws(() => {
    db.prepare(
      "INSERT INTO users (email, password_hash, display_name, role) VALUES ('a@kku.ac.th', 'h', 'A', 'superadmin')"
    ).run();
  }, /CHECK constraint failed/);

  db.prepare(
    "INSERT INTO dorms (id, name) VALUES ('d1', 'หอทดสอบ')"
  ).run();
  db.prepare(
    "INSERT INTO dorm_sources (dorm_id, source_name, source_external_id, source_url, raw_name) VALUES ('d1', 'hongpak', '17023', 'https://example.com/17023', 'หอทดสอบ')"
  ).run();

  assert.throws(() => {
    db.prepare(
      "INSERT INTO dorm_sources (dorm_id, source_name, source_external_id, source_url, raw_name) VALUES ('d1', 'hongpak', '17023', 'https://example.com/17023', 'หอซ้ำ')"
    ).run();
  }, /UNIQUE constraint failed/);

  db.close();
});

test("Phase 1: relational insert chain and foreign key enforcement", () => {
  const db = openDatabase(":memory:");

  // FK rejection on missing dorm
  assert.throws(() => {
    db.prepare(
      "INSERT INTO dorm_sources (dorm_id, source_name, source_external_id, source_url, raw_name) VALUES ('missing', 'hongpak', '1', 'https://x', 'X')"
    ).run();
  }, /FOREIGN KEY constraint failed/);

  const u = db
    .prepare(
      "INSERT INTO users (email, password_hash, display_name, role) VALUES ('std@kkumail.com', 'hash', 'Student 1', 'student')"
    )
    .run();
  const c = db
    .prepare(
      "INSERT INTO pdpa_consents (user_id, purpose, policy_version, accepted) VALUES (?, 'status_report', 'v1.0', 1)"
    )
    .run(u.lastInsertRowid);

  db.prepare("INSERT INTO dorms (id, name, phone) VALUES ('d1', 'หอพักตัวอย่าง', '0817499941')").run();
  db.prepare(
    "INSERT INTO status_reports (dorm_id, user_id, reported_status, note, consent_id) VALUES ('d1', ?, 'vacant', 'โทรถามแล้วว่าง 2 ห้อง', ?)"
  ).run(u.lastInsertRowid, c.lastInsertRowid);

  const a = db
    .prepare(
      "INSERT INTO alerts (user_id, name, max_price, consent_id) VALUES (?, 'งบไม่เกิน 3500', 3500, ?)"
    )
    .run(u.lastInsertRowid, c.lastInsertRowid);

  db.prepare(
    "INSERT INTO alert_matches (alert_id, dorm_id, match_reason) VALUES (?, 'd1', 'new_dorm')"
  ).run(a.lastInsertRowid);

  const count = db.prepare("SELECT COUNT(*) as c FROM alert_matches").get() as { c: number };
  assert.equal(count.c, 1);
  db.close();
});

test("Phase 1: GET /api/health returns 200 with 10 tables and unknown route returns 404", async () => {
  const db = openDatabase(":memory:");
  const app = createApp(db);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));

  try {
    const port = (server.address() as AddressInfo).port;
    const res = await fetch(`http://127.0.0.1:${port}/api/health`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      status: string;
      db: string;
      tableCount: number;
      tables: string[];
    };
    assert.equal(body.status, "ok");
    assert.equal(body.db, "connected");
    assert.equal(body.tableCount, 10);
    assert.deepEqual(body.tables, EXPECTED_TABLES);

    const notFound = await fetch(`http://127.0.0.1:${port}/api/unknown`);
    assert.equal(notFound.status, 404);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
  }
});
