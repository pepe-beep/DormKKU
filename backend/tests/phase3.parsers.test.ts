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
  parseRentHubNextList,
  parseRentHubNextDetail,
} from "../src/extractors/renthub.js";
import { parseRentKrubCards, parseRentKrubMaxPage } from "../src/extractors/rentkrub.js";
import { parseNayooDetail, parseNayooList, parseNayooMaxPage } from "../src/extractors/nayoo.js";
import { parsePropertyHubNextList } from "../src/extractors/propertyhub.js";
import { decodeHtmlEntities, inferZoneFromText, isNearKKU, isPlaceholderImage } from "../src/extractors/geoZone.js";
import { canonicalizeAmenities } from "../src/extractors/dedupe.js";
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
  assert.ok(links.every((l) => /^\/dorm-\d+(?:-\d+)?\/$/.test(l)), "ลิงก์ /dorm-N/ หรือ /dorm-N-2/");
  const names = parseNetworkDormNames(fixture("dormkku_network.html"));
  assert.equal(names.length, 7, "หอเครือข่าย 7 หอ (เว็บเกริ่น 9 แต่รายการจริง 7)");
  assert.ok(names.some((n) => n.includes("กาซะลอง")));
});

// ---------- RentKrub ----------
test("Phase 3: rentkrub cards — การ์ด SSR ต่อการ์ด (id/ชื่อ/ที่อยู่/ราคา/รูป) โดยไม่แตะ /Apt-view/", () => {
  const html = fixture("rentkrub_list.html");
  const cards = parseRentKrubCards(html);
  assert.equal(cards.length, 2, "การ์ด 2 ใบจาก fixture");
  assert.equal(cards[0].externalId, "3827");
  assert.equal(cards[0].name, "ภารดาเพลส");
  assert.equal(cards[0].priceMin, 4200);
  assert.ok(cards[0].address.includes("ในเมือง"));
  assert.ok(cards[0].imageUrl.includes("apartment/thumb"));
  assert.equal(cards[1].name, "น้ำทิพย์ 3");
  assert.equal(cards[1].priceMin, 3000);
  assert.equal(parseRentKrubMaxPage(html), 3, "pagination ?page=3 ถูกนับ");
  // กับดัก robots: href /Apt-view/ ใน fixture ต้องไม่ถูกใช้เป็น sourceUrl ใด ๆ (adapter ใช้ url หน้า list)
  assert.ok(cards.every((c) => !c.externalId.startsWith("/")));
});

// ---------- NaYoo ----------
test("Phase 3: nayoo list — ld+json ItemList ให้ url+name canonical", () => {
  const items = parseNayooList(fixture("nayoo_list.html"));
  assert.equal(items.length, 3, "รายการจาก ItemList (ไม่นับ anchor ซ้ำ)");
  assert.ok(items[0].name.includes("AP apartment"));
  assert.ok(items[1].url.includes("apartment-detail"));
});

test("Phase 3: nayoo detail — ชื่อ/โซน/ที่อยู่/ราคาจาก h1+og:title+meta desc · ห้ามจับเบอร์ platform", () => {
  const d = parseNayooDetail(fixture("nayoo_detail.html"));
  assert.equal(d.name, "หอพักกมลเพลส");
  assert.equal(d.zone, "กังสดาล - สามเหลี่ยม");
  assert.ok(d.address.includes("ตำบลในเมือง"), "ที่อยู่จาก meta description");
  assert.equal(d.priceMin, 3600, "ราคาเริ่มต้นจาก meta description");
  // กับดักจริง: tel: ใน footer เป็นเบอร์ NaYoo platform — parser ไม่มีฟิลด์เบอร์ให้จับอยู่แล้ว
  assert.ok(!("phone" in d), "parseNayooDetail ต้องไม่มีช่องเบอร์ (กันจับเบอร์ platform)");
});

// ---------- Phase 3.5: Overhaul Parsers & GeoZone ----------
test("Phase 3.5: geoZone helpers — isNearKKU, inferZoneFromText, decodeHtmlEntities, isPlaceholderImage", () => {
  assert.equal(isNearKKU(16.463, 102.823), true, "กังสดาล อยู่ในรัศมี 7 กม.");
  assert.equal(isNearKKU(16.05, 102.73), false, "บ้านไผ่ นอกรัศมี 7 กม.");
  assert.equal(isNearKKU(null, null, "อ.น้ำพอง จ.ขอนแก่น"), false, "อำเภอไกล ตัดออก");
  assert.equal(inferZoneFromText("669 ถ.โคลัมโบ ต.ในเมือง"), "โคลัมโบ");
  assert.equal(inferZoneFromText("บ้านโนนม่วง ต.ศิลา"), "โนนม่วง");
  assert.equal(decodeHtmlEntities("N&#038;N Apartment &#8211; KKU"), "N&N Apartment – KKU");
  assert.equal(isPlaceholderImage("https://www.aroundkku.com/wp-content/uploads/cropped-aroundkkulokkk.png"), true);
});

test("Phase 3.5: renthub __NEXT_DATA__ list + detail parser", () => {
  const listHtml = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
    props: {
      pageProps: {
        listings: [{ id: "43944", slug: "in-house-kku", name: "In House KKU", road: "กังสดาล" }],
        pagination: { totalPages: 4, totalCount: 121 },
      },
    },
  })}</script>`;
  const l = parseRentHubNextList(listHtml);
  assert.equal(l.totalPages, 4);
  assert.equal(l.listings.length, 1);

  const detailHtml = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
    props: {
      pageProps: {
        listing: {
          name: "In House KKU",
          road: "กังสดาล",
          subdistrict: "ในเมือง",
          price: { monthly: { minPrice: 4500, maxPrice: 5700 } },
          location: { lat: 16.4629, lng: 102.8232 },
          coverPicture: "/listing_picture/abc.jpg",
          contactInformation: [{ phone: [{ phoneNumber: "0855985524" }], lineId: "@inhouse" }],
          fee: { water: { unitPrice: 25 }, electric: { unitPrice: 8 }, deposit: { amount: 5000 } },
          amenities: { hasAir: true, hasWifi: true },
          rooms: [{ availability: true }],
          refreshedAt: "2026-12-10T10:00:00Z",
        },
      },
    },
  })}</script>`;
  const d = parseRentHubNextDetail(detailHtml);
  assert.ok(d);
  assert.equal(d.priceMin, 4500);
  assert.equal(d.priceMax, 5700);
  assert.equal(d.phone, "0855985524");
  assert.equal(d.availabilityStatus, "vacant");
  assert.equal(d.availabilitySource, "renthub-room-table");
  assert.equal(d.imageUrl, "https://bcdn.renthub.in.th/listing_picture/abc.jpg");
});

test("Phase 3.5: hongpak JSON-LD price + nayoo maxPage + propertyhub grouping", () => {
  const hpHtml = `<html><head><script type="application/ld+json">${JSON.stringify({
    "@type": "LocalBusiness",
    address: { streetAddress: "669 ซ.9 ถ.โคลัมโบ", addressLocality: "อ.เมืองขอนแก่น" },
    offers: [{ "@type": "AggregateOffer", description: "เช่ารายเดือน", lowPrice: 2000, highPrice: 2900 }],
  })}</script></head><body><h1>เฮือนพักมณีนพรัตน์</h1></body></html>`;
  const hp = parseHongPakDetail(hpHtml, "https://www.hongpak.in.th/rooms/14686");
  assert.equal(hp.priceMin, 2000);
  assert.equal(hp.priceMax, 2900);
  assert.equal(hp.zone, "โคลัมโบ");

  assert.equal(parseNayooMaxPage('<a href="/page/2">2</a><a href="/page/6">6</a>'), 6);

  const phHtml = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
    props: {
      pageProps: {
        listings: {
          pagination: { totalPages: 2 },
          listings: [
            { id: "1", project: { id: "2554", name: "พิมานคอนโด ปาร์ค", slug: "pimarn-condo-park", address: "โนนม่วง เมืองขอนแก่น" }, price: { forRent: { monthly: { price: 4500 } } }, coverPicture: "/pic1.jpg" },
            { id: "2", project: { id: "2554", name: "พิมานคอนโด ปาร์ค", slug: "pimarn-condo-park", address: "โนนม่วง เมืองขอนแก่น" }, price: { forRent: { monthly: { price: 5500 } } }, coverPicture: "/pic2.jpg" },
          ],
        },
      },
    },
  })}</script>`;
  const ph = parsePropertyHubNextList(phHtml);
  assert.equal(ph.totalPages, 2);
  assert.equal(ph.projects.length, 1);
  assert.equal(ph.projects[0].priceMin, 4500);
  assert.equal(ph.projects[0].priceMax, 5500);
});

test("Phase 3.6: nayoo RSC payload + aroundkku real labels/#features + hongpak .cost-fee .prop", () => {
  // 1) NaYoo RSC
  const rscPayload = [
    '73:["$","td",null,{"children":["ค่าน้ำ",":"]}]',
    '74:["$","td",null,{"children":"ฟรี"}]',
    '75:["$","tr","mobile-row-1",{"children":[["$","td",null,{"children":["ค่าไฟ",":"]}],["$","td",null,{"children":"ฟรี"}]]}]',
    '76:["$","tr","mobile-row-2",{"children":[["$","td",null,{"children":["เงินมัดจำ/ประกัน",":"]}],["$","td",null,{"children":"฿3,000"}]]}]',
    '77:["$","$L85",null,{"data":{"facilities":{"central_areas":[{"id":7,"name":"ลานจอดรถ"}],"securities":[{"id":12,"name":"กล้องวงจรปิด (CCTV)"}],"sports":[{"id":27,"name":"ไม่มี"}]}}}]',
    '6b:["$","$L82",null,{"type":"apartment","data":{"phone":["0638782440"],"coordinates":[16.4715,102.8237]}}]',
    '6f:{"gallery":[{"path":"attachments/posts/2918/gallery/room1.jpeg"}]}',
    '70:{"detail":"<p>หอพักใกล้มข. 2800/เดือน</p>"}',
  ].join("\n");
  const nyHtml = `<html><head><meta property="og:image" content="https://cdn.nayoo.co/cover.jpg"></head><body><h1>บุญอนันต์</h1><script>self.__next_f.push([1,${JSON.stringify(rscPayload)}])</script></body></html>`;
  const ny = parseNayooDetail(nyHtml);
  assert.equal(ny.waterRate, "ฟรี");
  assert.equal(ny.electricRate, "ฟรี");
  assert.equal(ny.deposit, "3,000 บาท");
  assert.equal(ny.ownerPhone, "0638782440");
  assert.ok(!("phone" in ny));
  assert.ok((ny.amenities ?? []).includes("กล้องวงจรปิด"));
  assert.ok(!(ny.amenities ?? []).includes("ไม่มี"));
  assert.ok((ny.images ?? []).some((u) => u.includes("cdn.nayoo.co/plain/attachments/posts/2918/gallery/room1.jpeg")));
  assert.ok((ny.description ?? "").includes("หอพักใกล้มข."));

  // 2) AroundKKU อัตราค่าน้ำ/ค่าไฟ/#features/#gallery
  const akHtml = `<html><body><div id="detail"><div class="alert alert-info"><ul class="list-three-col"><li><strong>อัตราค่าน้ำ:</strong> 5 หน่วยแรก 125 บาท</li><li><strong>อัตราค่าไฟ:</strong> หน่วยละ 9 บาท</li><li><strong>อัตราค่าประกัน:</strong> 4,900 บาท</li></ul></div></div><div id="features"><ul class="list-features"><li>Wifi</li><li>ตู้เย็น</li></ul></div><div id="gallery"><div class="detail-slider"><div class="item" style="background-image: url(http://www.aroundkku.com/wp-content/uploads/2026/02/a-810x430.jpg)"></div></div></div></body></html>`;
  const ak = parseAroundKkuDetail(akHtml);
  assert.equal(ak.waterRate, "5 หน่วยแรก 125 บาท");
  assert.equal(ak.electricRate, "หน่วยละ 9 บาท");
  assert.equal(ak.deposit, "4,900 บาท");
  assert.ok((ak.amenities ?? []).includes("Wi-Fi"));
  assert.ok((ak.images ?? []).includes("http://www.aroundkku.com/wp-content/uploads/2026/02/a.jpg"));

  // 3) HongPak .cost-fee .prop + .ame_near
  const hpHtml = `<html><body><h1>หอทดสอบ</h1><div class="cost-fee"><div class="prop"><div class="k">ค่าน้ำ</div><div class="v">เหมาจ่าย 150 บาท/เดือน</div></div><div class="prop"><div class="k">ค่าไฟ</div><div class="v">8 บาท/หน่วย</div></div></div><div class="ame_near"><ul><li>ที่จอดรถยนต์</li><li>อินเตอร์เน็ต Wifi</li></ul></div></body></html>`;
  const hp = parseHongPakDetail(hpHtml, "https://www.hongpak.in.th/rooms/1");
  assert.equal(hp.waterRate, "เหมาจ่าย 150 บาท/เดือน");
  assert.equal(hp.electricRate, "8 บาท/หน่วย");
  assert.ok((hp.amenities ?? []).includes("ที่จอดรถ"));
  assert.ok((hp.amenities ?? []).includes("Wi-Fi"));
});

test("Phase 3.7: canonicalizeAmenities + RentKrub dual-img + DormKKU extra/photos", () => {
  const collapsed = canonicalizeAmenities([
    "ที่จอดรถยนต์",
    "ลานจอดรถ",
    "กล้องวงจรปิด (CCTV)",
    "กล้องวงจรปิด",
    "อินเตอร์เน็ต Wifi",
    "เลี้ยงสัตว์ได้",
    "ไม่มี",
  ]);
  assert.deepEqual(collapsed, ["ที่จอดรถ", "กล้องวงจรปิด", "Wi-Fi", "เลี้ยงสัตว์ได้"]);

  const rkHtml = `<div id="rkResults"><a class="rk-listing"><div data-compare-id="99"></div><img src="https://www.rentkrub.com/apartment/thumb/first.jpg"><img data-src="https://www.rentkrub.com/apartment/thumb/second.jpg"><h3 class="rk-listing__title">หอทดสอบ</h3><p class="rk-listing__loc"><span>กังสดาล</span></p><div class="rk-listing__tile--price"><b>3500</b></div></a></div>`;
  const rk = parseRentKrubCards(rkHtml);
  assert.equal(rk[0].imageUrl, "https://www.rentkrub.com/apartment/thumb/first.jpg");
  assert.equal(rk[0].images?.length, 2);

  const dkHtml = `<html><body><h1>หอพักนักศึกษาชายที่ 8</h1><p>มีห้องพักจำนวน 62 ห้อง ห้องละ 2 คน คนละ 2,200 บาท (เหมาจ่ายรวมค่าไฟฟ้าและน้ำประปา)</p><img src="https://dorm.kku.ac.th/wp-content/uploads/2021/03/DSC_0144.jpg"></body></html>`;
  const dk = parseDormKkuDetail(dkHtml);
  assert.equal(dk.waterRate, "รวมในค่าหอพัก");
  assert.equal(dk.extra?.["จำนวนห้อง"], "62 ห้อง");
  assert.equal(dk.extra?.["จำนวนผู้พัก"], "ห้องละ 2 คน");
  assert.equal(dk.images?.length, 1);
});
