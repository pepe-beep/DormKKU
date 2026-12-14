// RentKrub adapter — เคารพ robots.txt เคร่งครัด 100%
// robots ห้าม /Apt-view/ (หน้า detail) → ดึงเฉพาะหน้า list ที่ SSR มีการ์ดครบ:
// #rkResults > a.rk-listing (30 การ์ด/หน้า) = ชื่อ + ที่อยู่ + ราคา + รูป + data-compare-id (id ต่อการ์ด)
// ไม่มีเบอร์/พิกัดในการ์ด → เก็บเป็นค่าว่าง (ซื่อสัตย์) · pagination ?page=N
import { load } from "cheerio";
import type { CrawlContext, CrawlStats, RawDormRecord } from "./types.js";
import { inferZoneFromText, isNearKKU, isPlaceholderImage } from "./geoZone.js";

const LIST_URL =
  "https://www.rentkrub.com/ที่พัก/อำเภอ/อพาร์ทเม้นท์-ห้องพัก-หอพัก/เมืองขอนแก่น";
const MAX_PAGES = 4;

export interface RentKrubCard {
  externalId: string;
  name: string;
  address: string;
  priceMin: number | null;
  imageUrl: string;
  images?: string[];
}

/** parse การ์ด SSR ทั้งหมดใน 1 หน้า list (ไม่แตะหน้า detail เพราะ robots ห้าม) */
export function parseRentKrubCards(html: string): RentKrubCard[] {
  const $ = load(html);
  const cards: RentKrubCard[] = [];
  $("#rkResults > a.rk-listing").each((_, el) => {
    const card = $(el);
    const id = card.find("[data-compare-id]").first().attr("data-compare-id") ?? "";
    const name = card.find(".rk-listing__title").first().text().trim();
    const address = card.find(".rk-listing__loc span").first().text().trim();
    const priceRaw = card.find(".rk-listing__tile--price b").first().text().trim();
    const price = priceRaw ? Number(priceRaw.replace(/,/g, "")) : null;
    const imgs: string[] = [];
    card.find("img").each((_, imgEl) => {
      const s = ($(imgEl).attr("src") || $(imgEl).attr("data-src") || "").trim();
      if (s && !isPlaceholderImage(s) && !imgs.includes(s) && imgs.length < 12) imgs.push(s);
    });
    const imageUrl = imgs[0] ?? "";
    if (id && name) {
      cards.push({
        externalId: id,
        name,
        address,
        priceMin: price !== null && Number.isFinite(price) ? price : null,
        imageUrl,
        images: imgs,
      });
    }
  });
  return cards;
}

/** หน้าสุดท้ายจากลิงก์ ?page=N ในหน้า list */
export function parseRentKrubMaxPage(html: string): number {
  let maxPage = 1;
  const re = /\?page=(\d+)/g;
  for (const m of html.matchAll(re)) {
    const n = Number(m[1]);
    if (Number.isFinite(n)) maxPage = Math.max(maxPage, n);
  }
  return maxPage;
}

export const rentkrubAdapter = {
  name: "rentkrub" as const,
  async run(ctx: CrawlContext): Promise<CrawlStats> {
    const stats: CrawlStats = {
      sourceName: "rentkrub",
      itemsDiscovered: 0, itemsNew: 0, itemsUpdated: 0, itemsSkipped: 0, itemsFailed: 0,
      errorSummary: "",
    };

    // 1) สะสมการ์ดจากหน้า list (สุภาพ: delay กaussian ทุกหน้า)
    const byId = new Map<string, RentKrubCard & { sourceUrl: string }>();
    let maxPage = 1;
    try {
      for (let page = 1; page <= MAX_PAGES; page++) {
        const res = await ctx.http.fetchText(`${LIST_URL}?page=${page}`);
        if (res.status !== 200) break;
        maxPage = Math.max(maxPage, parseRentKrubMaxPage(res.body));
        const cards = parseRentKrubCards(res.body);
        const pageUrl = `${LIST_URL}?page=${page}`;
        for (const c of cards) {
          if (!byId.has(c.externalId)) byId.set(c.externalId, { ...c, sourceUrl: pageUrl });
        }
        ctx.log(`rentkrub: หน้า ${page} ได้ ${cards.length} การ์ด (รวม ${byId.size})`);
        if (page >= maxPage || byId.size >= ctx.limit * 6) break;
      }
    } catch (err) {
      stats.errorSummary = `discovery: ${err instanceof Error ? err.message : err}`;
    }

    const cards = [...byId.values()];
    stats.itemsDiscovered = cards.length;
    ctx.log(`rentkrub: รวมการ์ด ${cards.length} จากหน้า list (maxPage ${maxPage})`);

    // 2) บันทึกต่อการ์ด — ไม่มีเบอร์/พิกัดใน list (detail ห้ามตาม robots) → ค่าว่างตามความจริง
    for (const c of cards.slice(0, ctx.limit)) {
      try {
        if (!isNearKKU(null, null, `${c.address} ${c.name}`)) {
          stats.itemsSkipped += 1;
          continue;
        }
        const record: RawDormRecord = {
          sourceName: "rentkrub",
          sourceExternalId: `rk-${c.externalId}`,
          sourceUrl: c.sourceUrl,
          name: c.name,
          zone: inferZoneFromText(`${c.address} ${c.name}`) || "รอบ มข.",
          address: c.address,
          genderPolicy: "any",
          dormType: "private",
          priceMin: c.priceMin,
          priceMax: null,
          monthlyEquivMin: null,
          waterRate: "", electricRate: "", deposit: "", leaseMinMonths: null,
          phone: "", // list ไม่มีเบอร์ — ห้ามเดา (detail /Apt-view/ ห้ามตาม robots)
          lineId: "",
          lat: null,
          lng: null,
          imageUrl: c.imageUrl,
          images: c.images ?? [],
          amenities: [],
          availabilityStatus: "unverified",
          availabilitySource: "",
          sourceUpdatedAt: null,
        };
        const r = upsert(ctx, record);
        bump(stats, r);
      } catch (err) {
        stats.itemsFailed += 1;
        const msg = `${c.externalId}: ${err instanceof Error ? err.message : err}`;
        stats.errorSummary = stats.errorSummary ? `${stats.errorSummary}; ${msg}` : msg;
      }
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
