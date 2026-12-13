// DormKKU Phase 5 — Alert Matcher unit tests: new_dorm / price_drop / status_vacant + filters + dedupe
import assert from "node:assert/strict";
import test from "node:test";
import { openDatabase } from "../src/db/database.js";
import type { DatabaseSync } from "node:sqlite";
import { recordPriceHistory, runAlertMatcher } from "../src/alerts/matcher.js";

function seedAlert(
  db: DatabaseSync,
  userId: number,
  opts: { maxPrice?: number | null; gender?: string; landmarkKey?: string; maxDistKm?: number | null } = {}
): number {
  const consent = db
    .prepare("INSERT INTO pdpa_consents (user_id, purpose, policy_version, accepted) VALUES (?, 'alert_subscription', 'test', 1)")
    .run(userId);
  const info = db
    .prepare(
      `INSERT INTO alerts (user_id, name, max_price, gender_policy, landmark_key, max_dist_km, consent_id)
       VALUES (?, 'alert เทส', ?, ?, ?, ?, ?)`
    )
    .run(userId, opts.maxPrice ?? null, opts.gender ?? "any", opts.landmarkKey ?? "", opts.maxDistKm ?? null, Number(consent.lastInsertRowid));
  return Number(info.lastInsertRowid);
}

function seedDorm(
  db: DatabaseSync,
  id: string,
  opts: { price?: number | null; monthly?: number | null; gender?: string; lat?: number | null; lng?: number | null; availability?: string; createdOld?: boolean } = {}
): void {
  const created = opts.createdOld ? "2026-01-01 00:00:00" : "2026-12-13 10:00:00";
  db.prepare(
    `INSERT INTO dorms (id, name, zone, gender_policy, dorm_type, price_min, monthly_equiv_min, phone, lat, lng,
       availability_status, created_at, updated_at)
     VALUES (?, ?, 'กังสดาล', ?, 'private', ?, ?, '', ?, ?, ?, ?, '2026-12-13 10:00:00')`
  ).run(
    id,
    `หอพักเทส ${id}`,
    opts.gender ?? "any",
    opts.price ?? null,
    opts.monthly ?? null,
    opts.lat ?? null,
    opts.lng ?? null,
    opts.availability ?? "unverified",
    created
  );
}

test("Phase 5 matcher: หอใหม่ในหน้าต่าง → new_dorm และกันซ้ำในหน้าต่างเดียวกัน", () => {
  const db = openDatabase(":memory:");
  const info = db.prepare("INSERT INTO users (email, password_hash, display_name) VALUES ('u@x.com', 'h', 'ผู้ใช้')").run();
  const uid = Number(info.lastInsertRowid);
  seedAlert(db, uid, { maxPrice: 3000 });
  seedDorm(db, "d-new", { price: 2500 });
  seedDorm(db, "d-dear", { price: 9000 }); // เกินงบ → ไม่จับ

  const r1 = runAlertMatcher(db, "2026-12-13 09:00:00");
  assert.equal(r1.matchesInserted, 1);
  assert.equal(r1.byReason["new_dorm"], 1);

  const r2 = runAlertMatcher(db, "2026-12-13 09:00:00"); // รันซ้ำหน้าต่างเดียวกัน
  assert.equal(r2.matchesInserted, 0, "ห้ามจับซ้ำเดือนเดียวกัน");
  db.close();
});

test("Phase 5 matcher: price_drop ตรวจจาก price_history จริง (ลด → จับ, ขึ้น → ไม่จับ)", () => {
  const db = openDatabase(":memory:");
  const info = db.prepare("INSERT INTO users (email, password_hash, display_name) VALUES ('u2@x.com', 'h', 'ผู้ใช้2')").run();
  const uid = Number(info.lastInsertRowid);
  seedAlert(db, uid, {});
  seedDorm(db, "d-drop", { price: 2800, createdOld: true });
  seedDorm(db, "d-up", { price: 3200, createdOld: true });

  // ราคาเดิม (ก่อนหน้าต่าง) แล้วราคาใหม่ลดในหน้าต่าง
  recordPriceHistory(db, "d-drop", 3200);
  recordPriceHistory(db, "d-drop", 2800);
  // ราคาขึ้น
  recordPriceHistory(db, "d-up", 2800);
  recordPriceHistory(db, "d-up", 3200);

  const r = runAlertMatcher(db, "2026-12-13 09:00:00");
  assert.equal(r.byReason["price_drop"], 1, "จับเฉพาะหอที่ราคาลด");
  assert.equal(r.byReason["new_dorm"], undefined);
  db.close();
});

test("Phase 5 matcher: status_vacant + ตัวกรอง gender/แลนด์มาร์ก+รัศมี", () => {
  const db = openDatabase(":memory:");
  const info = db.prepare("INSERT INTO users (email, password_hash, display_name) VALUES ('u3@x.com', 'h', 'ผู้ใช้3')").run();
  const uid = Number(info.lastInsertRowid);

  // alert ผู้หญิงใกล้กังสดาล (16.4655,102.8245) รัศมี 1 กม.
  const alertId = seedAlert(db, uid, { gender: "female", landmarkKey: "kangsadan", maxDistKm: 1 });
  // หอเก่า (สร้างก่อนหน้าต่าง) เพื่อไม่ถูกนับเป็น new_dorm — ทดสอบเฉพาะสาย status_vacant
  seedDorm(db, "d-f", { price: 2600, gender: "female", lat: 16.4650, lng: 102.8243, availability: "vacant", createdOld: true }); // ตรงทุกเงื่อนไข
  seedDorm(db, "d-m", { price: 2600, gender: "male", lat: 16.4650, lng: 102.8243, availability: "vacant", createdOld: true }); // เพศไม่ตรง
  seedDorm(db, "d-far", { price: 2600, gender: "female", lat: 16.4815, lng: 102.8195, availability: "vacant", createdOld: true }); // โนนม่วง ~2 กม.

  const r = runAlertMatcher(db, "2026-12-13 09:00:00");
  assert.equal(r.matchesInserted, 1);
  const row = db
    .prepare("SELECT dorm_id, match_reason FROM alert_matches WHERE alert_id = ?")
    .get(alertId) as { dorm_id: string; match_reason: string };
  assert.equal(row.dorm_id, "d-f");
  assert.equal(row.match_reason, "status_vacant");
  db.close();
});

test("Phase 5 matcher: หอไม่เปลี่ยนในหน้าต่าง → ไม่มี match เลย", () => {
  const db = openDatabase(":memory:");
  const info = db.prepare("INSERT INTO users (email, password_hash, display_name) VALUES ('u4@x.com', 'h', 'ผู้ใช้4')").run();
  const uid = Number(info.lastInsertRowid);
  seedAlert(db, uid, {});
  db.prepare(
    `INSERT INTO dorms (id, name, zone, price_min, created_at, updated_at)
     VALUES ('d-old', 'หอเก่า', 'กังสดาล', 2500, '2026-01-01 00:00:00', '2026-01-01 00:00:00')`
  ).run();
  const r = runAlertMatcher(db, "2026-12-13 09:00:00");
  assert.equal(r.matchesInserted, 0);
  db.close();
});

test("Phase 5 matcher: dedupe recordPriceHistory บันทึกเฉพาะเมื่อราคาเปลี่ยน", () => {
  const db = openDatabase(":memory:");
  seedDorm(db, "d-h", { price: 2500, createdOld: true }); // FK ต้องมีหอจริง
  recordPriceHistory(db, "d-h", 2500);
  recordPriceHistory(db, "d-h", 2500); // ซ้ำ → ไม่บันทึก
  recordPriceHistory(db, "d-h", 2400); // เปลี่ยน → บันทึก
  const rows = db.prepare("SELECT price FROM price_history WHERE dorm_id = 'd-h' ORDER BY id").all() as Array<{ price: number }>;
  assert.deepEqual(rows.map((r) => r.price), [2500, 2400]);
  db.close();
});
