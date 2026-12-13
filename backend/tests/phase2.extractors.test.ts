// DormKKU Phase 2 tests — Extractor Core (validators + dedupe)
import assert from "node:assert/strict";
import test from "node:test";
import type DatabaseSync from "node:sqlite";
import {
  computeContentHash,
  computeFreshnessTier,
  haversineKm,
  normalizeDormName,
  normalizeThaiPhone,
  parseThaiDate,
  stringSimilarity,
} from "../src/extractors/validators.js";
import { upsertExtractedDorm } from "../src/extractors/dedupe.js";
import type { RawDormRecord } from "../src/extractors/types.js";
import { openDatabase } from "../src/db/database.js";

// ============ 1) normalizeThaiPhone — ปฏิเสธเบอร์ปลอมจากบั๊กเดิม 100% ============
test("Phase 2: phone validator rejects fake phones from original bugs", () => {
  // บั๊กเดิม 3 ตัว — ห้ามผ่านเด็ดขาด
  assert.equal(normalizeThaiPhone("00101-4001"), null, "HongPak data-key bug");
  assert.equal(normalizeThaiPhone("0157962390"), null, "AroundKKU FB filename bug");
  assert.equal(normalizeThaiPhone("0646954719"), null, "AroundKKU footer ad (blocklist)");
  // รูปแบบอื่นที่ไม่ผ่าน
  assert.equal(normalizeThaiPhone(""), null);
  assert.equal(normalizeThaiPhone(null), null);
  assert.equal(normalizeThaiPhone("abc"), null);
  assert.equal(normalizeThaiPhone("12345"), null);
  assert.equal(normalizeThaiPhone("02-123-4567"), null, "กรุงเทพ ไม่อยู่ในขอบเขต");
});

test("Phase 2: phone validator accepts real Thai mobile and KKU landline formats", () => {
  assert.equal(normalizeThaiPhone("0812345678"), "0812345678");
  assert.equal(normalizeThaiPhone("089-123-4567"), "0891234567");
  assert.equal(normalizeThaiPhone("+66 89 123 4567"), "0891234567", "+66 → 0");
  assert.equal(normalizeThaiPhone("+66891234567"), "0891234567");
  assert.equal(normalizeThaiPhone("043-334-567"), "043334567", "KKU landline 9 หลัก");
  assert.equal(normalizeThaiPhone("0855985524"), "0855985524", "เบอร์จริงจาก HongPak");
});

// ============ 2) parseThaiDate — พ.ศ. 2/4 หลัก, DD/MM/YYYY, คำสัมพัทธ์ ============
test("Phase 2: parseThaiDate handles Buddhist Era (2-digit and 4-digit)", () => {
  const now = new Date(2026, 11, 13); // 13 ธ.ค. 2569
  assert.equal(parseThaiDate("13 ธ.ค. 69", now), "2026-12-13", "พ.ศ. 2 หลัก");
  assert.equal(parseThaiDate("15 พ.ค. 2568", now), "2025-05-15", "พ.ศ. 4 หลัก");
  assert.equal(parseThaiDate("1 เมษายน 2567", now), "2024-04-01", "ชื่อเดือนเต็ม");
  assert.equal(
    parseThaiDate("24 มิ.ย. 2561", now),
    "2018-06-24",
    "HongPak ปีเก่า"
  );
});

test("Phase 2: parseThaiDate handles DD/MM/YYYY HH:MM and ISO", () => {
  assert.equal(parseThaiDate("01/09/2025 14:30"), "2025-09-01T14:30:00");
  assert.equal(parseThaiDate("2025-09-01"), "2025-09-01");
  assert.equal(parseThaiDate("2025-09-01T08:00:00"), "2025-09-01T08:00:00");
});

test("Phase 2: parseThaiDate handles relative Thai words", () => {
  const now = new Date(2026, 11, 13, 12, 0, 0); // 13 ธ.ค. 2569 เที่ยง
  assert.equal(parseThaiDate("วันนี้", now), "2026-12-13");
  assert.equal(parseThaiDate("เมื่อวาน", now), "2026-12-12");
  assert.equal(parseThaiDate("3 วันที่แล้ว", now), "2026-12-10");
  assert.equal(parseThaiDate("2 สัปดาห์ที่แล้ว", now), "2026-11-29");
  assert.equal(parseThaiDate("5 เดือนที่แล้ว", now), "2026-07-13");
});

test("Phase 2: parseThaiDate returns null for garbage", () => {
  assert.equal(parseThaiDate(""), null);
  assert.equal(parseThaiDate(null), null);
  assert.equal(parseThaiDate("ไม่มีวันที่", new Date()), null);
});

// ============ 3) computeFreshnessTier ============
test("Phase 2: computeFreshnessTier follows 14d / 6m thresholds", () => {
  const now = new Date(2026, 11, 13);
  assert.equal(computeFreshnessTier("2026-12-10", now), "fresh_14d", "3 วัน");
  assert.equal(computeFreshnessTier("2026-12-13", now), "fresh_14d", "วันนี้");
  assert.equal(computeFreshnessTier("2026-10-20", now), "recent_6m", "~54 วัน");
  assert.equal(computeFreshnessTier("2026-08-20", now), "recent_6m", "~115 วัน");
  assert.equal(computeFreshnessTier("2025-01-01", now), "stale_6m");
  assert.equal(computeFreshnessTier(null, now), "stale_6m", "null → stale");
});

// ============ 4) content hash / normalize / haversine / similarity ============
test("Phase 2: computeContentHash is deterministic and price-sensitive", () => {
  const base = { name: "หอพัก A", priceMin: 3000 };
  const h1 = computeContentHash(base);
  const h2 = computeContentHash({ ...base });
  const h3 = computeContentHash({ ...base, priceMin: 3500 });
  assert.equal(h1, h2, "same content → same hash");
  assert.notEqual(h1, h3, "price change → different hash");
  assert.match(h1, /^[0-9a-f]{40}$/, "SHA1 hex");
});

test("Phase 2: normalizeDormName strips dorm keywords and tone marks", () => {
  const n = normalizeDormName("หอพักหญิงพริมโรส");
  assert.ok(!n.includes("หอพัก"), "ตัดคำหอพักออก");
  const e = normalizeDormName("The Wewish Apartment");
  assert.ok(e.toLowerCase().includes("wewish"));
});

test("Phase 2: haversineKm and stringSimilarity behave sanely", () => {
  // บึงสีฐาน → โรงพยาบาลศรีนครินทร์ ราว 0.7-0.8 กม.
  const km = haversineKm(16.4720, 102.8289, 16.4652, 102.8283);
  assert.ok(km > 0.5 && km < 1.2, `ระยะจริง ~0.76 กม. ได้ ${km.toFixed(3)}`);
  assert.equal(stringSimilarity("abc", "abc"), 1);
  assert.ok(Math.abs(stringSimilarity("abc", "abd") - 2 / 3) < 1e-9);
  assert.ok(stringSimilarity("หอพักกังสดาล", "หอพักกังสดาลใน") > 0.8);
});

// ============ 5) dedupe.upsertExtractedDorm ============
function makeRaw(overrides: Partial<RawDormRecord> = {}): RawDormRecord {
  return {
    sourceName: "aroundkku",
    sourceExternalId: "12345",
    sourceUrl: "http://www.aroundkku.com/property/test/",
    name: "หอพักทดสอบ",
    zone: "หลังมอ",
    address: "",
    genderPolicy: "female",
    dormType: "private",
    priceMin: 3000,
    priceMax: 3500,
    monthlyEquivMin: null,
    waterRate: "",
    electricRate: "",
    deposit: "",
    leaseMinMonths: null,
    phone: "0812345678",
    lineId: "",
    lat: null,
    lng: null,
    imageUrl: "",
    amenities: [],
    availabilityStatus: "unverified",
    availabilitySource: "",
    sourceUpdatedAt: "2026-12-01",
    ...overrides,
  };
}

test("Phase 2: dedupe inserts a new dorm and source row", () => {
  const db = openDatabase(":memory:") as unknown as DatabaseSync;
  const r = upsertExtractedDorm(db, makeRaw(), { now: new Date(2026, 11, 13) });
  assert.equal(r.status, "new");
  const dorm = db.prepare("SELECT * FROM dorms WHERE id = ?").get(r.dormId) as {
    phone: string; price_min: number; freshness_tier: string; availability_status: string;
  };
  assert.equal(dorm.phone, "0812345678");
  assert.equal(dorm.price_min, 3000);
  assert.equal(dorm.freshness_tier, "fresh_14d", "sourceUpdatedAt 2026-12-01 ~12 วัน ≤ 14");
  assert.equal(dorm.availability_status, "unverified", "ไม่มีตารางห้องว่าง → ซื่อสัตย์");
  const src = db
    .prepare("SELECT COUNT(*) AS n FROM dorm_sources WHERE dorm_id = ?")
    .get(r.dormId) as { n: number };
  assert.equal(src.n, 1);
  db.close();
});

// (regression บั๊กจริง crawl --force 13 ธ.ค. 2569)
test("Phase 2: dedupe record ไม่มีเบอร์/พิกัด upsert ซ้ำด้วย force ต้องเป็น updated ไม่ชน PK", () => {
  const db = openDatabase(":memory:") as unknown as DatabaseSync;
  // batch record แบบ renthub: ชื่อคงที่ ไม่มีเบอร์ ไม่มีพิกัด → id คำนวณซ้ำได้เดิมทุกรอบ
  const raw = makeRaw({
    sourceName: "renthub",
    sourceExternalId: "kk-listing",
    name: "RentHub — หอพักใกล้ มข. (0 รายการตรวจแล้ว)",
    phone: "",
    lat: null,
    lng: null,
    priceMin: null,
    priceMax: null,
  });
  const r1 = upsertExtractedDorm(db, raw, { now: new Date(2026, 11, 13, 10, 0, 0), force: true });
  assert.equal(r1.status, "new");
  const r2 = upsertExtractedDorm(db, raw, { now: new Date(2026, 11, 13, 11, 0, 0), force: true });
  assert.equal(r2.status, "updated", "ครั้งที่สองต้อง UPDATE ไม่ใช่ชน UNIQUE dorms.id");
  assert.equal(r2.dormId, r1.dormId, "ต้องชี้ canonical หอเดิม");
  const count = db.prepare("SELECT COUNT(*) AS n FROM dorms").get() as { n: number };
  assert.equal(count.n, 1, "ห้ามสร้าง dorm ซ้ำ");
  db.close();
});

// (regression บั๊กจริง 13 ธ.ค. 2569: ชื่อหอแก้ใหม่ → ไม่มีเบอร์/พิกัด → สร้าง dorm ใหม่ทิ้งของเก่า)
test("Phase 2: dedupe ใช้ dorm_sources.dorm_id เดิมเป็น canonical เมื่อไม่มีเบอร์/พิกัด", () => {
  const db = openDatabase(":memory:") as unknown as DatabaseSync;
  const base = makeRaw({
    sourceName: "dormkku_official",
    sourceExternalId: "kku-1",
    name: "หอพัก มข. 1 (หอพักส่วนกลาง มข.)", // ชื่อ generic จากบั๊กเดิม
    phone: "",
    lat: null,
    lng: null,
  });
  const r1 = upsertExtractedDorm(db, base, { now: new Date(2026, 11, 13, 9, 0, 0) });
  assert.equal(r1.status, "new");
  // รอบถัดไป: หน้าจริงให้ชื่อจริง (มาจาก h1) — ชื่อต่าง → id ใหม่ แต่ source row ชี้หอเดิม
  const renamed = { ...base, name: "หอพักนักศึกษาหญิงที่ 1", sourceUpdatedAt: "2026-12-13" };
  const r2 = upsertExtractedDorm(db, renamed, { now: new Date(2026, 11, 13, 10, 0, 0), force: true });
  assert.equal(r2.dormId, r1.dormId, "ต้องอัปเดตหอเดิมผ่าน source row ไม่สร้างใหม่");
  const count = db.prepare("SELECT COUNT(*) AS n FROM dorms").get() as { n: number };
  assert.equal(count.n, 1, "ห้ามทิ้ง orphan");
  const name = (db.prepare("SELECT name FROM dorms WHERE id = ?").get(r1.dormId) as { name: string }).name;
  assert.equal(name, "หอพักนักศึกษาหญิงที่ 1", "ชื่อใหม่จากแหล่งเดิมต้องชนะ (sameSource prefer-new)");
  db.close();
});

test("Phase 2: dedupe skips unchanged records within 7-day TTL", () => {
  const db = openDatabase(":memory:") as unknown as DatabaseSync;
  const now = new Date(2026, 11, 13);
  const first = upsertExtractedDorm(db, makeRaw(), { now });
  assert.equal(first.status, "new");
  const second = upsertExtractedDorm(db, makeRaw(), { now });
  assert.equal(second.status, "skipped");
  assert.equal(second.dormId, first.dormId);
  const src = db.prepare("SELECT COUNT(*) AS n FROM dorm_sources").get() as { n: number };
  assert.equal(src.n, 1, "ไม่เพิ่ม source row");
  db.close();
});

test("Phase 2: dedupe with --force updates when price changes", () => {
  const db = openDatabase(":memory:") as unknown as DatabaseSync;
  const now = new Date(2026, 11, 13);
  upsertExtractedDorm(db, makeRaw(), { now });
  const changed = upsertExtractedDorm(
    db,
    makeRaw({ priceMin: 2800, priceMax: 3200 }),
    { now, force: true }
  );
  assert.equal(changed.status, "updated");
  const dorm = db.prepare("SELECT * FROM dorms WHERE id = ?").get(changed.dormId) as {
    price_min: number; price_max: number;
  };
  assert.equal(dorm.price_min, 2800);
  assert.equal(dorm.price_max, 3200);
  db.close();
});

test("Phase 2: dedupe cross-source merge by phone keeps one canonical dorm", () => {
  const db = openDatabase(":memory:") as unknown as DatabaseSync;
  const now = new Date(2026, 11, 13);
  const a = upsertExtractedDorm(
    db,
    makeRaw({ sourceName: "aroundkku", sourceExternalId: "999" }),
    { now }
  );
  const b = upsertExtractedDorm(
    db,
    makeRaw({
      sourceName: "hongpak",
      sourceExternalId: "61098",
      sourceUrl: "https://www.hongpak.in.th/rooms/61098",
      name: "หอทดสอบ (จาก HongPak)",
      phone: "081-234-5678", // normalize แล้วเบอร์เดียวกัน
    }),
    { now }
  );
  assert.equal(b.status, "updated", "source ใหม่ → เพิ่ม coverage");
  assert.equal(b.dormId, a.dormId, "เบอร์ตรงกัน → canonical เดียวกัน");
  const src = db
    .prepare("SELECT COUNT(*) AS n FROM dorm_sources WHERE dorm_id = ?")
    .get(a.dormId) as { n: number };
  assert.equal(src.n, 2, "มี 2 dorm_sources ชี้หอเดียวกัน");
  db.close();
});

test("Phase 2: dedupe GPS+name fallback merges phone-less sources", () => {
  const db = openDatabase(":memory:") as unknown as DatabaseSync;
  const now = new Date(2026, 11, 13);
  const a = upsertExtractedDorm(
    db,
    makeRaw({ phone: "", lat: 16.4616, lng: 102.8274, name: "หอพักทดสอบใจกลาง" }),
    { now }
  );
  const b = upsertExtractedDorm(
    db,
    makeRaw({
      sourceName: "renthub",
      sourceExternalId: "rh-42",
      phone: "", // ไม่มีเบอร์ทั้งคู่
      lat: 16.4616, lng: 102.82741, // ห่างกัน ~1 ม.
      name: "ทดสอบใจกลาง",
    }),
    { now }
  );
  assert.equal(b.dormId, a.dormId, "พิกัด <50 ม. + ชื่อคล้าย ≥0.8 → merge");
  const n = (db.prepare("SELECT COUNT(*) AS n FROM dorms").get() as { n: number }).n;
  assert.equal(n, 1);
  db.close();
});

test("Phase 2: dedupe never fabricates vacancy — unverified stays honest", () => {
  const db = openDatabase(":memory:") as unknown as DatabaseSync;
  const now = new Date(2026, 11, 13);
  // รอบแรก: hongpak (ไม่มีตารางห้องว่าง) → unverified
  const a = upsertExtractedDorm(
    db,
    makeRaw({ sourceName: "hongpak", sourceExternalId: "1", availabilityStatus: "unverified", phone: "0891111111" }),
    { now }
  );
  const dormAfterA = db.prepare("SELECT availability_status FROM dorms WHERE id = ?").get(a.dormId) as { availability_status: string };
  assert.equal(dormAfterA.availability_status, "unverified");
  // รอบสอง: renthub มีตารางห้องจริง บอกว่าง → อัปเดตเป็น vacant พร้อม availability_source
  upsertExtractedDorm(
    db,
    makeRaw({ sourceName: "renthub", sourceExternalId: "rh-1", availabilityStatus: "vacant", availabilitySource: "renthub-room-table", phone: "0891111111" }),
    { now, force: true }
  );
  const dormAfterB = db.prepare("SELECT availability_status, availability_source FROM dorms WHERE id = ?").get(a.dormId) as {
    availability_status: string; availability_source: string;
  };
  assert.equal(dormAfterB.availability_status, "vacant");
  assert.equal(dormAfterB.availability_source, "renthub-room-table");
  db.close();
});
