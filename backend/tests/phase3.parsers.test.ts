// DormKKU Phase 3 tests — offline fixture parser tests (ไม่ยิงเว็บจริง)
// fixtures อิง DOM structure ที่ตรวจจริง 8 ธ.ค. 2569 (ดู .ai_memory/01_extraction_plan_and_dom_selectors.md)
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { extractListApi, parseAroundKkuDetail } from "../src/extractors/aroundkku.js";
import { parseHongPakDetail, parseHongPakList } from "../src/extractors/hongpak.js";
import {
  parseDormCenterLinks,
  parseDormKkuDetail,
  parseNetworkDormNames,
} from "../src/extractors/dormkku_official.js";
import {
  parseRentHubAvailability,
  parseRentHubCardPrices,
  parseRentHubList,
  parseRentHubNames,
} from "../src/extractors/renthub.js";
import { parseRentKrubDetail } from "../src/extractors/rentkrub.js";
import { parseNayooList, parseNayooPrices } from "../src/extractors/nayoo.js";
import { normalizeThaiPhone } from "../src/extractors/validators.js";

const FIXTURES = join(import.meta.dirname, "fixtures");
const fixture = (name: string): string => readFileSync(join(FIXTURES, name), "utf-8");

// ---------- AroundKKU ----------
test("Phase 3: aroundkku list API JSON → รายการหอพร้อมลิงก์และวันที่อัปเดต", () => {
  const json = JSON.stringify([
    { id: 12345, link: "http://www.aroundkku.com/property/abc/", title: { rendered: "หอพักหญิงพริมโรส" }, modified: "2026-02-24T10:00:00" },
    { id: 67890, link: "http://www.aroundkku.com/property/def/", title: { rendered: "วนาศิริ เรสซิเด้นท์" }, modified: "2025-02-12T08:00:00" },
  ]);
  const items = extractListApi(json);
  assert.equal(items.length, 2);
  assert.equal(items[0].externalId, "12345");
  assert.equal(items[0].modified, "2026-02-24T10:00:00");
});

test("Phase 3: aroundkku detail — ดึงเบอร์/ราคา/โซน และตัด footer โฆษณาออก", () => {
  const d = parseAroundKkuDetail(fixture("aroundkku_detail.html"));
  assert.equal(d.phone, "0855985524", "เบอร์จริงจาก ul.list-three-col");
  assert.notEqual(d.phone, "0646954719", "ห้ามติดเบอร์โฆษณาจาก footer");
  assert.equal(d.priceMin, 2500, "ราคาเริ่มต้น");
  assert.equal(d.priceMax, 3500, "ราคาสูงสุด");
  assert.equal(d.waterRate, "25 บาท/หน่วย");
  assert.ok((d.zone ?? "").includes("หลังมอ"), "โซนจากเนื้อหา");
});

// ---------- HongPak ----------
test("Phase 3: hongpak list — เก็บ /rooms/ links + maxPage จาก /p-N/", () => {
  const parsed = parseHongPakList(fixture("hongpak_list.html"));
  assert.ok(parsed.rooms.length >= 3, "มีลิงก์ห้องอย่างน้อย 3");
  assert.equal(parsed.maxPage, 3, "pagination /p-3/ ถูกนับ");
  assert.ok(parsed.rooms.every((r) => r.url.startsWith("https://www.hongpak.in.th/rooms/")));
});

test("Phase 3: hongpak detail — เบอร์จาก tel:, พ.ศ., ค่าน้ำไฟ และ availability = unverified เสมอ", () => {
  const d = parseHongPakDetail(fixture("hongpak_detail.html"), "https://www.hongpak.in.th/rooms/61098");
  assert.ok((d.name ?? "").includes("หอพักทดสอบวิวดี"));
  assert.equal(d.phone, "0855985524", "เบอร์จาก tel: link");
  assert.equal(d.waterRate, "40", "ค่าน้ำจาก div.cost-fee");
  assert.equal(d.electricRate, "8", "ค่าไฟจาก div.cost-fee");
  assert.ok((d.deposit ?? "").includes("3,000"));
  assert.equal(d.availabilityStatus, "unverified", "หน้า hongpak ไม่มีสถานะว่างของหอตัวเอง → ซื่อสัตย์");
  assert.match(d.sourceUpdatedAt ?? "", /^2026-06-24/, "พ.ศ. 69 → 2026");
  // กับดักเดิม: คำว่า "ห้องว่าง" ในแถบห้องใกล้เคียง ห้ามทำให้ status เป็น vacant
  assert.ok(fixture("hongpak_detail.html").includes("ห้องว่าง"), "fixture ต้องมีกับดักจริง");
});

// ---------- RentHub ----------
test("Phase 3: renthub list — กรองโฆษณา propertyhub ออก", () => {
  const parsed = parseRentHubList(fixture("renthub_list.html"));
  assert.ok(parsed.detailUrls.every((u) => !/propertyhub|dashboard/i.test(u)), "ไม่มีลิงก์โฆษณาหลุดมา");
  assert.ok(parsed.detailUrls.length >= 1, "มีลิงก์หอจริง");
  const names = parseRentHubNames(fixture("renthub_list.html"));
  assert.ok(names.length >= 1, "มีชื่อหอจากการ์ด SSR");
});

test("Phase 3: renthub availability — ตารางประเภทห้อง (ว่าง/เต็ม) ที่แหล่งเดียวที่มีจริง", () => {
  const av = parseRentHubAvailability(fixture("renthub_detail.html"));
  assert.equal(av.status, "vacant", "มีคำว่างในตารางห้อง");
  assert.equal(av.source, "renthub-room-table");
  const prices = parseRentHubCardPrices(fixture("renthub_list.html"));
  assert.ok(prices.length >= 1, "มีราคาจากการ์ด SSR");
});

// ---------- dorm.kku.ac.th ----------
test("Phase 3: dormkku detail — ค่าภาค 3,300 → รายเดือน 660 บาท (÷5 เทียบยุติธรรม)", () => {
  const d = parseDormKkuDetail(fixture("dormkku_detail.html"));
  assert.equal(d.monthlyEquivMin, 660, "3,300 ÷ 5 = 660 บาท/เดือน");
  assert.equal(d.genderPolicy, "female", "หอหญิงที่ 1");
  assert.equal(d.dormType, "kku_central");
  assert.ok((d.amenities ?? []).length >= 2, "มีสิ่งอำนวยความสะดวกจาก ul li");
});

test("Phase 3: dormkku center links + network dorm names", () => {
  const links = parseDormCenterLinks(fixture("dormkku_center.html"));
  assert.ok(links.includes("/dorm-1/"), "มี /dorm-1/");
  assert.ok(links.every((l) => /^\/dorm-\d+\/$/.test(l)), "ลิงก์ /dorm-N/ เท่านั้น");
  const names = parseNetworkDormNames(fixture("dormkku_network.html"));
  assert.equal(names.length, 7, "หอเครือข่าย 7 หอ (เว็บเกริ่น 9 แต่รายการจริง 7)");
  assert.ok(names.some((n) => n.includes("กาซะลอง")));
});

// ---------- RentKrub ----------
test("Phase 3: rentkrub detail — ld+json geo + ราคาจาก specs", () => {
  const d = parseRentKrubDetail(fixture("rentkrub_detail.html"));
  assert.equal(d.lat, 16.461);
  assert.equal(d.lng, 102.829);
  assert.equal(d.priceMin, 3000, "ราคาต่ำสุดจาก specs");
  assert.equal(d.phone, "0855985524", "เบอร์จาก specs");
});

// ---------- NaYoo ----------
test("Phase 3: nayoo list — เก็บลิงก์ apartment-detail + ราคา และไม่ยิง /api/", () => {
  const links = parseNayooList(fixture("nayoo_list.html"));
  assert.ok(links.every((l) => l.includes("apartment-detail")), "ลิงก์ detail เท่านั้น");
  assert.ok(!links.some((l) => l.includes("/api/")), "ห้ามมี /api/ หลุดมา");
  const prices = parseNayooPrices(fixture("nayoo_list.html"));
  assert.ok(prices.some((p) => p >= 2000), "มีราคาระดับหอพัก");
});
