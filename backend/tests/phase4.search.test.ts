// DormKKU Phase 4 — Smart Search + 20-Query Benchmark (เกณฑ์: ≥95% และเฉลี่ย <10ms/query)
// seed 12 หอ: พิกัดจริงรอบ มข. + ผสม fresh/recent/stale, มี/ไม่มีพิกัด, หอใน มข. (รายภาค)
import assert from "node:assert/strict";
import test from "node:test";
import { openDatabase } from "../src/db/database.js";
import type { DatabaseSync } from "node:sqlite";
import { smartSearch } from "../src/search/smartSearch.js";
import { LANDMARKS, findLandmark, applyKaraoke, normalizeSearchText } from "../src/search/landmarks.js";

function seedDb(): DatabaseSync {
  const db = openDatabase(":memory:");
  const ins = db.prepare(
    `INSERT INTO dorms (id, name, zone, gender_policy, dorm_type, price_min, price_max,
       monthly_equiv_min, water_rate, electric_rate, phone, line_id, lat, lng, image_url, amenities_json,
       availability_status, freshness_tier, last_source_updated_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, 'unverified', ?, ?, ?)`
  );
  const rows: [string, string, string, string, string, number | null, number | null, number | null, string, string, string, string, number | null, number | null, string, string, string, string][] = [
    ["d1", "หอพักหญิงกังสดาลวิว", "กังสดาล", "female", "private", 2800, 3500, null, "100 บาท/คน/เดือน", "7 บาท/หน่วย", "0812345678", "", 16.4650, 102.8243, '["แอร์","wifi","ลิฟต์"]', "fresh_14d", "2026-12-10", "2026-12-10"],
    ["d2", "หอพักชายหลังมอสบาย", "หลังมอ", "male", "private", 3500, 4200, null, "25 บาท/หน่วย", "8 บาท/หน่วย", "0898765432", "", 16.4796, 102.8231, '["พัดลม","ทีวี","ตู้เย็น","เครื่องทำน้ำอุ่น"]', "fresh_14d", "2026-12-09", "2026-12-09"],
    ["d3", "หอพักกาซะลองเพลส", "รอบ มข. (หอเครือข่าย มข.)", "female", "kku_network", 4000, null, null, "", "", "0868541742", "", 16.4760, 102.8198, '["แอร์"]', "stale_6m", "2026-01-15", "2026-01-15"],
    ["d4", "หอพัก มข. 1 (หอพักส่วนกลาง มข.)", "ในมหาวิทยาลัย", "female", "kku_central", null, null, 660, "", "", "043202842", "", null, null, '[]', "fresh_14d", "2026-12-11", "2026-12-11"],
    ["d5", "โนนม่วงการ์เดน", "โนนม่วง", "any", "private", 2500, 3000, null, "", "", "0931112222", "", 16.4832, 102.8205, '["wifi"]', "fresh_14d", "2026-12-08", "2026-12-08"],
    ["d6", "สามเหลี่ยมเพลส", "สามเหลี่ยม", "female", "private", 3200, 3800, null, "", "", "0942223333", "", 16.4536, 102.8312, '["แอร์","wifi"]', "recent_6m", "2026-09-20", "2026-09-20"],
    ["d7", "สีฐานเรสซิเด้นท์", "หน้า มข.", "any", "private", 2600, 3100, null, "", "", "0953334444", "", 16.4423, 102.8146, '["แอร์"]', "fresh_14d", "2026-12-09", "2026-12-09"],
    ["d8", "วิวดีคอนโดใกล้วิทยาศาสตร์", "หลังมอ", "female", "private", 3000, 3600, null, "", "", "0964445555", "", 16.4757, 102.8250, '["แอร์","wifi"]', "fresh_14d", "2026-12-12", "2026-12-12"],
    ["d9", "ศรีนครินทร์เพลส", "ศรีนครินทร์", "female", "private", 2200, 2600, null, "", "", "0975556666", "", 16.4683, 102.8303, '[]', "fresh_14d", "2026-12-05", "2026-12-05"],
    ["d10", "หอพักไม่มีพิกัดเก่า", "ในเมือง", "any", "private", 1800, 2000, null, "", "", "", "", null, null, '[]', "stale_6m", "2025-05-01", "2025-05-01"],
    ["d11", "วิศวะคอนโด", "หน้า มข.", "male", "private", 2900, 3300, null, "", "", "0986667777", "", 16.4726, 102.8229, '["แอร์","ลิฟต์"]', "fresh_14d", "2026-12-07", "2026-12-07"],
    ["d12", "ห้องเช่าราคาถูกในเมือง", "ในเมือง", "any", "private", 2000, 2400, null, "", "", "0997778888", "", 16.4430, 102.8350, '["พัดลม"]', "fresh_14d", "2026-12-06", "2026-12-06"],
  ];
  for (const r of rows) ins.run(...r);
  return db;
}

const db = seedDb();
const timed = (params: Parameters<typeof smartSearch>[1]) => {
  const t0 = performance.now();
  const res = smartSearch(db, params);
  const ms = performance.now() - t0;
  return { res, ms };
};

// ---------- หน่วยย่อย ----------
test("Phase 4: คาราโอเกะ + normalize สาธารณูปโภค", () => {
  assert.equal(applyKaraoke("gungsadan"), "กังสดาล");
  assert.equal(applyKaraoke("lang mor"), "หลังมอ");
  assert.equal(applyKaraoke("หอ wifi"), "หอ ไวไฟ");
  assert.equal(normalizeSearchText("ใก้ลโรงพยาบาลศรีนขรินทร์"), "ใกลโรงพยาบาลศรนขรนทร");
});

test("Phase 4: findLandmark ตรงตัว + ทนสะกดผิด + ไม่รู้จัก = null", () => {
  assert.equal(findLandmark("กังสดาล")?.landmark.key, "kangsadan");
  assert.equal(findLandmark("ใกล้อาคารวิทยวิภาส")?.landmark.key, "computing");
  assert.ok((findLandmark("ใก้ลโรงพยาบาลศรีนขรินทร์")?.score ?? 0) >= 0.75, "สะกดผิด ศรีนขริน → ศรีนคริน ≥0.75");
  assert.equal(findLandmark("ถนนคนเดินในเมือง"), null);
});

// ---------- 20-query benchmark ----------
const QUERIES: { label: string; params: Parameters<typeof smartSearch>[1]; check: (r: ReturnType<typeof smartSearch>) => string }[] = [
  { label: "01 ไทยตรง: กังสดาล", params: { q: "กังสดาล" }, check: (r) => r.results[0].id === "d1" ? "ok" : `top1=${r.results[0].id}` },
  { label: "02 แลนด์มาร์ก alias: ใกล้อาคารวิทยวิภาส", params: { q: "ใกล้อาคารวิทยวิภาส" }, check: (r) => r.results[0].id === "d8" ? "ok" : `top1=${r.results[0].id}` },
  { label: "03 สะกดผิด: ใก้ลโรงพยาบาลศรีนขรินทร์", params: { q: "ใก้ลโรงพยาบาลศรีนขรินทร์" }, check: (r) => r.results[0].id === "d9" ? "ok" : `top1=${r.results[0].id}` },
  { label: "04 คาราโอเกะ: gungsadan", params: { q: "gungsadan" }, check: (r) => r.results[0].id === "d1" ? "ok" : `top1=${r.results[0].id}` },
  { label: "05 คาราโอเกะเว้นวรรค: lang mor", params: { q: "lang mor" }, check: (r) => r.results[0].id === "d2" ? "ok" : `top1=${r.results[0].id}` },
  {
    label: "06 intent เพศ + สิ่งอำนวยความสะดวก: หอพักหญิง แอร์",
    params: { q: "หอพักหญิง แอร์" },
    check: (r) => {
      if (r.results.length === 0) return "ว่าง";
      if (!r.results.every((x) => x.gender_policy === "female")) return "มีหอไม่หญิง";
      const a = JSON.parse(r.results[0].amenities_json) as string[];
      return a.includes("แอร์") ? "ok" : "top1 ไม่มีแอร์";
    },
  },
  { label: "07 คาราโอเกะเว้นวรรค: non muang", params: { q: "non muang" }, check: (r) => r.results[0].id === "d5" ? "ok" : `top1=${r.results[0].id}` },
  { label: "08 ไทย: ประตูสีฐาน", params: { q: "ประตูสีฐาน" }, check: (r) => r.results[0].id === "d7" ? "ok" : `top1=${r.results[0].id}` },
  { label: "09 คาราโอเกะ: sithan", params: { q: "sithan" }, check: (r) => r.results[0].id === "d7" ? "ok" : `top1=${r.results[0].id}` },
  { label: "10 งบ ≤1500 (หอใน มข. เทียบยุติธรรม — เรียกชัด dormType)", params: { maxPrice: 1500, dormType: "kku_central" }, check: (r) => r.results[0]?.id === "d4" && r.total === 1 ? "ok" : `total=${r.total} top1=${r.results[0]?.id}` },
  { label: "11 ไทย: สามเหลี่ยม", params: { q: "สามเหลี่ยม" }, check: (r) => r.results[0].id === "d6" ? "ok" : `top1=${r.results[0].id}` },
  { label: "12 ชื่อเต็ม: หอพักกาซะลองเพลส", params: { q: "หอพักกาซะลองเพลส" }, check: (r) => r.results[0].id === "d3" ? "ok" : `top1=${r.results[0].id}` },
  { label: "13 คาราโอเกะชื่อหอ: gasalong place", params: { q: "gasalong place" }, check: (r) => r.results[0].id === "d3" ? "ok" : `top1=${r.results[0].id}` },
  { label: "14 คำในชื่อ: วิวดี", params: { q: "วิวดี" }, check: (r) => r.results[0].id === "d8" ? "ok" : `top1=${r.results[0].id}` },
  { label: "15 แลนด์มาร์ก+รัศมี 0.5 กม. รพ.ศรีนครินทร์", params: { landmark: "รพ.ศรีนครินทร์", maxDistKm: 0.5 }, check: (r) => r.total === 1 && r.results[0].id === "d9" ? "ok" : `total=${r.total} ids=${r.results.map((x) => x.id).join(",")}` },
  { label: "16 GPS ตรงพิกัดวิทยาศาสตร์ เรียงระยะ", params: { lat: 16.4756, lng: 102.8250, sort: "distance" }, check: (r) => r.results[0].id === "d8" ? "ok" : `top1=${r.results[0].id}` },
  {
    label: "17 amenity: แอร์",
    params: { q: "แอร์" },
    check: (r) => {
      const ok = r.results.length >= 4 && r.results.every((x) => (JSON.parse(x.amenities_json) as string[]).includes("แอร์"));
      return ok ? "ok" : `n=${r.results.length}`;
    },
  },
  {
    label: "18 amenity คาราโอเกะ: wifi",
    params: { q: "wifi" },
    check: (r) => {
      const ok = r.results.length >= 4 && r.results.every((x) => (JSON.parse(x.amenities_json) as string[]).includes("wifi"));
      return ok ? "ok" : `n=${r.results.length}`;
    },
  },
  { label: "19 zone filter: หลังมอ", params: { zone: "หลังมอ" }, check: (r) => { const ids = r.results.map((x) => x.id).sort(); return JSON.stringify(ids) === JSON.stringify(["d2", "d8"]) ? "ok" : ids.join(","); } },
  {
    label: "20 freshness+ราคาขึ้น: fresh_14d (หอในถูกตัดตาม scope)",
    params: { freshness: "fresh_14d", sort: "price_asc" },
    // d4 (หอใน 660) ถูกตัดตามขอบเขต → ตัวถูกที่สุดที่เหลือคือ d12 (2,000) ตามด้วย d9 (2,200)
    check: (r) => r.results[0].id === "d12" && r.results[1]?.id === "d9" ? "ok" : `top=${r.results.slice(0, 2).map((x) => x.id).join(",")}`,
  },
];

test("Phase 4: benchmark 20 คำค้น — ผ่าน ≥95% (≥19/20)", () => {
  const failures: string[] = [];
  const times: number[] = [];
  for (const q of QUERIES) {
    const { res, ms } = timed(q.params);
    times.push(ms);
    const verdict = q.check(res);
    if (verdict !== "ok") failures.push(`${q.label} → ${verdict} (${res.tookMs}ms)`);
  }
  const pass = QUERIES.length - failures.length;
  const passRate = pass / QUERIES.length;
  console.log(`[phase4] benchmark: ${pass}/${QUERIES.length} (${(passRate * 100).toFixed(0)}%)`);
  if (failures.length > 0) console.log("[phase4] fail:", failures.join(" | "));
  assert.ok(passRate >= 0.95, `ผ่าน ${pass}/20 < 95%: ${failures.join(" | ")}`);
});

test("Phase 4: เวลาเฉลี่ย < 10ms/query", () => {
  const times: number[] = [];
  for (const q of QUERIES) {
    const t0 = performance.now();
    smartSearch(db, q.params);
    times.push(performance.now() - t0);
  }
  const avg = times.reduce((a, b) => a + b, 0) / times.length;
  const max = Math.max(...times);
  console.log(`[phase4] avg=${avg.toFixed(2)}ms max=${max.toFixed(2)}ms`);
  assert.ok(avg < 10, `เฉลี่ย ${avg.toFixed(2)}ms ≥ 10ms`);
  assert.ok(max < 50, `ช้าสุด ${max.toFixed(2)}ms ≥ 50ms (outlier)`);
});

test("Phase 4: SQLi ปลอดภัยโดยโครงสร้าง (prepared + JS scoring)", () => {
  const r = smartSearch(db, { q: "' OR 1=1 --" });
  // คำสั่ง SQL ล้วนถือเป็นข้อความค้น — ไม่ต้องคืนทั้งตาราง (score 0 ถูกกรอง)
  assert.ok(r.results.every((x) => x.id !== undefined));
  assert.ok(r.total < 12, "การ inject ต้องไม่ทำให้เห็นทุกหอ");
});

test("Phase 4: honesty — ราคาเทียบยุติธรรมหอใน มข. ผ่าน monthly_equiv_min", () => {
  const r = smartSearch(db, { q: "หอพัก มข. 1", maxPrice: 1000, dormType: "kku_central" });
  assert.ok(r.results.some((x) => x.id === "d4"), "หอ มข. (660 บาท/เดือนเทียบเท่า) ต้องอยู่ในงบ 1000");
});

test("Phase 4: ขอบเขตโครงงาน — ค้น default ต้องไม่โชว์หอใน (kku_central) แต่โชว์หอเครือข่าย", () => {
  // (ผู้ใช้ชี้ 14 ธ.ค.: dorm.kku.ac.th เป็นหอส่วนกลาง จะทับงาน/ขัด scope "เฉพาะหอรอบนอก")
  const r = smartSearch(db, { q: "หอพัก" });
  assert.ok(!r.results.some((x) => x.id === "d4"), "หอใน (d4) ห้ามโผล่ในผลค้น default");
  assert.ok(r.results.some((x) => x.id === "d3"), "หอเครือข่าย (d3) = หอเอกชนรอบนอก ต้องอยู่");
  const explicit = smartSearch(db, { dormType: "kku_central" });
  assert.ok(explicit.results.some((x) => x.id === "d4"), "เรียก dormType=kku_central ชัดเจน → เห็นได้ (benchmark)");
});

test("Phase 4: ระยะทางจากแลนด์มาร์กถูกต้อง (pin พิกัด — คลาดเคลื่อนต้องจับได้)", () => {
  // d1 อยู่ที่ 16.4650,102.8243 vs กังสดาล 16.4655,102.8245 → ~0.06 กม.
  const r = smartSearch(db, { q: "กังสดาล" });
  const d1 = r.results.find((x) => x.id === "d1");
  assert.ok(d1 && d1.distKm !== null && d1.distKm < 0.2, `ระยะ d1 จากกังสดาลต้อง <0.2 กม. (ได้ ${d1?.distKm})`);
  const d9dist = smartSearch(db, { landmark: "รพ.ศรีนครินทร์", maxDistKm: 5 }).results.find((x) => x.id === "d9");
  assert.ok(d9dist && d9dist.distKm !== null && d9dist.distKm < 0.2, `ระยะ d9 จาก รพ.ศรีนครินทร์ต้อง <0.2 กม. (ได้ ${d9dist?.distKm})`);
});

test("Phase 4: ค้นหาค่าน้ำ ค่าไฟ และสิ่งอำนวยความสะดวกหลายรายการ", () => {
  const e7 = smartSearch(db, { q: "ค่าไฟไม่เกิน 7" });
  assert.equal(e7.results[0]?.id, "d1");
  assert.equal(e7.total, 1);

  const wFlat = smartSearch(db, { q: "น้ำเหมา" });
  assert.equal(wFlat.results[0]?.id, "d1");

  const multiAmen = smartSearch(db, { q: "พัดลม ตู้เย็น เครื่องทำน้ำอุ่น" });
  assert.equal(multiAmen.results[0]?.id, "d2");
  assert.equal(multiAmen.total, 1);

  const structured = smartSearch(db, { amenities: ["ทีวี", "ตู้เย็น"], maxElectric: 8, maxWater: 30 });
  assert.equal(structured.results[0]?.id, "d2");
  assert.equal(structured.total, 1);
});

test("Phase 4: แลนด์มาร์กครบ 35 จุด (21 คณะ/วิทยาลัย มข. + 8 ย่าน/ประตู + 6 ศูนย์กลาง)", () => {
  assert.equal(LANDMARKS.length, 35);
  assert.equal(LANDMARKS.filter((l) => l.category === "faculty").length, 21);
  assert.equal(findLandmark("วิทยาลัยการคอมพิวเตอร์")?.landmark.key, "computing");
  assert.equal(findLandmark("cp")?.landmark.key, "computing");
  assert.equal(findLandmark("คณะแพทยศาสตร์")?.landmark.key, "medicine");
  assert.equal(findLandmark("kkbs")?.landmark.key, "kkbs");
  assert.equal(findLandmark("นิติศาสตร์")?.landmark.key, "law");
  assert.equal(findLandmark("cola")?.landmark.key, "cola");
  assert.equal(findLandmark("kkuic")?.landmark.key, "kkuic");
  assert.equal(findLandmark("โคลัมโบ")?.landmark.key, "columbo");
  assert.equal(findLandmark("ประตูมอดินแดง")?.landmark.key, "modindaeng_gate");
  assert.equal(findLandmark("หอสมุดกลาง")?.landmark.key, "library");
  assert.equal(findLandmark("อุทยานวิทย์")?.landmark.key, "science_park");
});
