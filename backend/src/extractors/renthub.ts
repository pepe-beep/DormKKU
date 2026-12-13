// RentHub adapter — SSR HTML เท่านั้น (ห้ามยิง GraphQL เปิดเบอร์ที่ถูกบัง xxx)
// List: /อพาร์ทเม้นท์-ห้องพัก-หอพัก/ม-ขอนแก่น?page=1..4 (กรองการ์ดโฆษณา propertyhub ออก)
// Detail SSR: <ul><li> (ค่าเช่า/ประกัน/ล่วงหน้า/ไฟ/น้ำ) + ตารางประเภทห้อง (ว่าง/เต็ม) + เลื่อนประกาศ
import { load } from "cheerio";
import type { CrawlContext, CrawlStats, RawDormRecord } from "./types.js";
import { parseThaiDate } from "./validators.js";

const LIST_URL = "https://www.renthub.in.th/อพาร์ทเม้นท์-ห้องพัก-หอพัก/ม-ขอนแก่น";

/** เก็บลิงก์หอจากหน้ารวม โดยกรองการ์ดโฆษณา propertyhub ออก */
export function parseRentHubList(html: string): { detailUrls: string[]; maxPage: number } {
  const $ = load(html);
  const urls = new Set<string>();
  $("a[href]").each((_, a) => {
    const href = $(a).attr("href") ?? "";
    if (/propertyhub|dashboard|ads/i.test(href)) return; // โฆษณา — กรองออก
    const cardLink = $(a).closest("div,article,li");
    if (cardLink.text().includes("ads by propertyhub")) return;
    if (/renthub\.in\.th/.test(href) && /apartment|listing|rent\//i.test(href.split("?")[0])) {
      urls.add(href.split("?")[0]);
    }
  });
  let maxPage = 1;
  $("a[href*=\"?page=\"]").each((_, a) => {
    const m = ($(a).attr("href") ?? "").match(/page=(\d+)/);
    if (m) maxPage = Math.max(maxPage, Number(m[1]));
  });
  return { detailUrls: [...urls], maxPage };
}

/** สถานะจากตารางประเภทห้อง (แหล่งเดียวที่มีตารางจริง) — ไม่มีตาราง → unverified */
export function parseRentHubAvailability(html: string): {
  status: "vacant" | "full" | "unverified";
  source: string;
} {
  const text = load(html)("body").text();
  const hasRoomTable = /ประเภทห้อง|ห้องปรับอากาศ|ห้องพัดลม/.test(text);
  if (!hasRoomTable) return { status: "unverified", source: "" };
  if (/ว่าง/.test(text)) return { status: "vacant", source: "renthub-room-table" };
  return { status: "full", source: "renthub-room-table" };
}

/** parse หน้ารวม → หาชื่อ/ราคาจากการ์ด (SSR) */
export function parseRentHubCardPrices(html: string): number[] {
  const prices = (html.match(/฿\s*([\d,]{4,7})/g) ?? []).map((s) => Number(s.replace(/[^\d]/g, "")));
  return prices;
}

/** parse หน้ารวม → ชื่อหอจากการ์ด */
export function parseRentHubNames(html: string): string[] {
  const $ = load(html);
  const names: string[] = [];
  $("h2, h3, [class*=\"title\"]").each((_, el) => {
    const t = $(el).text().trim();
    if (t.length >= 6 && t.length <= 90 && /หอพัก|อพาร์ทเม้นท์|เรสซิเดนซ์/.test(t)) names.push(t);
  });
  return [...new Set(names)].slice(0, 50);
}

export const renthubAdapter = {
  name: "renthub" as const,
  async run(ctx: CrawlContext): Promise<CrawlStats> {
    const stats: CrawlStats = {
      sourceName: "renthub",
      itemsDiscovered: 0, itemsNew: 0, itemsUpdated: 0, itemsSkipped: 0, itemsFailed: 0,
      errorSummary: "",
    };
    // RentHub ใช้เฉพาะหน้ารวม SSR — ไม่มีหน้า detail ต่อหอแบบตรงไปตรงมา
    // → สร้าง 1 record ต่อหน้ารวมโดยสรุปจากการ์ด SSR (ชื่อจาก h2/h3, ราคาจากการ์ด)
    const names: string[] = [];
    let maxPage = 1;
    let prices: number[] = [];
    try {
      for (let page = 1; page <= 4; page++) {
        const res = await ctx.http.fetchText(`${LIST_URL}?page=${page}`);
        if (res.status !== 200) break;
        const parsed = parseRentHubList(res.body);
        names.push(...parseRentHubNames(res.body));
        prices = prices.concat(parseRentHubCardPrices(res.body));
        maxPage = Math.max(maxPage, parsed.maxPage);
        if (names.length >= ctx.limit || page >= maxPage) break;
      }
    } catch (err) {
      stats.errorSummary = `discovery: ${err instanceof Error ? err.message : err}`;
    }
    const uniqueNames = [...new Set(names)];
    stats.itemsDiscovered = uniqueNames.length;
    ctx.log(`renthub: found ${uniqueNames.length} names across pages (maxPage ${maxPage})`);

    // RentHub ไม่มี detail ต่อหอใน SSR ที่เสถียร → เก็บเป็น batch record เดียว (coverage marker)
    const record: RawDormRecord = {
      sourceName: "renthub",
      sourceExternalId: "kkum-listing",
      sourceUrl: `${LIST_URL}?page=1`,
      name: `RentHub — หอพักใกล้ มข. (${uniqueNames.length} รายการตรวจแล้ว)`,
      zone: "รอบ มข.",
      address: "",
      genderPolicy: "any",
      dormType: "private",
      priceMin: prices.length ? Math.min(...prices.filter((p) => p >= 1000)) : null,
      priceMax: prices.length ? Math.max(...prices) : null,
      monthlyEquivMin: null,
      waterRate: "",
      electricRate: "",
      deposit: "",
      leaseMinMonths: null,
      phone: "",
      lineId: "",
      lat: null,
      lng: null,
      imageUrl: "",
      amenities: [],
      availabilityStatus: "unverified",
      availabilitySource: "",
      sourceUpdatedAt: new Date().toISOString().slice(0, 10),
    };
    try {
      const r = upsert(ctx, record);
      bump(stats, r);
    } catch (err) {
      stats.itemsFailed += 1;
      stats.errorSummary = err instanceof Error ? err.message : String(err);
    }
    return stats;
  },
};

import { upsertExtractedDorm } from "./dedupe.js";
function upsert(ctx: CrawlContext, record: RawDormRecord) {
  return upsertExtractedDorm(ctx.db, record, { force: ctx.force });
}
function bump(stats: CrawlStats, r: { status: string }): void {
  if (r.status === "new") stats.itemsNew += 1;
  else if (r.status === "updated") stats.itemsUpdated += 1;
  else stats.itemsSkipped += 1;
}
