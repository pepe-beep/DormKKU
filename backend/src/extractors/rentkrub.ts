// RentKrub adapter — เคารพ robots.txt เคร่งครัด (ห้าม /Apt-view/, /backoffice, /apartment-form, /search_map/result)
// List: /ที่พัก/อำเภอ/อพาร์ทเม้นท์-ห้องพัก-หอพัก/เมืองขอนแก่น?page=N (draft selectors — verify ตอน smoke)
import { load } from "cheerio";
import type { CrawlContext, CrawlStats, RawDormRecord } from "./types.js";
import { normalizeThaiPhone } from "./validators.js";

const LIST_URL = "https://www.rentkrub.com/ที่พัก/อำเภอ/อพาร์ทเม้นท์-ห้องพัก-หอพัก/เมืองขอนแก่น";

/** เก็บลิงก์หอจากหน้ารวม (draft selectors — verify กับ HTML จริงตอน smoke crawl) */
export function parseRentKrubList(html: string): string[] {
  const $ = load(html);
  const links = new Set<string>();
  $("a.rk-listing[href], a[href*=\"/rent/\"]").each((_, a) => {
    const href = $(a).attr("href") ?? "";
    if (/Apt-view|backoffice|apartment-form|search_map/.test(href)) return; // robots ห้าม
    if (/rentkrub\.com/.test(href) && /อพาร์ทเม้นท์|ห้องพัก|หอพัก/.test(href)) links.add(href);
  });
  return [...links];
}

/** parse หน้ารายละเอียด: ld+json (ApartmentComplex) + #sec-detail .rk-specs + maps link */
export function parseRentKrubDetail(html: string): Partial<RawDormRecord> {
  const $ = load(html);
  const name = $("h1").first().text().trim() || ($("meta[property=\"og:title\"]").attr("content") ?? "").trim();
  let lat: number | null = null;
  let lng: number | null = null;
  $("script[type=\"application/ld+json\"]").each((_, el) => {
    try {
      const data = JSON.parse($(el).text());
      const geo = data.geo ?? (Array.isArray(data) ? data.find((x: { geo?: unknown }) => x.geo)?.geo : undefined);
      if (geo && geo.latitude && geo.longitude) {
        lat = Number(geo.latitude); lng = Number(geo.longitude);
      }
    } catch { /* ld+json ที่ parse ไม่ได้ — ข้าม */ }
  });
  if (lat === null) {
    const mapHref = $("a[href*=\"google.com/maps\"]").first().attr("href") ?? "";
    const mm = mapHref.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) ?? mapHref.match(/q=(-?\d+\.\d+),(-?\d+\.\d+)/);
    if (mm) { lat = Number(mm[1]); lng = Number(mm[2]); }
  }
  const specs = $("#sec-detail").text() || $("body").text();
  const priceMatch = specs.match(/([\d,]{4,7})\s*(?:-|–)?\s*[\d,]*\s*บาท/);
  const priceMin = priceMatch ? Number(priceMatch[1].replace(/,/g, "")) : null;
  const phoneRaw = specs.match(/0[689]\d{1,2}[- ]?\d{3}[- ]?\d{4}/)?.[0] ?? "";
  return {
    name,
    priceMin,
    phone: normalizeThaiPhone(phoneRaw) ?? "",
    lat, lng,
    address: ($("address").first().text() ?? "").trim(),
    amenities: [],
    availabilityStatus: "unverified",
    availabilitySource: "",
    sourceUpdatedAt: null,
  };
}

export const rentkrubAdapter = {
  name: "rentkrub" as const,
  async run(ctx: CrawlContext): Promise<CrawlStats> {
    const stats: CrawlStats = {
      sourceName: "rentkrub",
      itemsDiscovered: 0, itemsNew: 0, itemsUpdated: 0, itemsSkipped: 0, itemsFailed: 0,
      errorSummary: "",
    };
    let detailUrls: string[] = [];
    try {
      for (let page = 1; page <= 3; page++) {
        const res = await ctx.http.fetchText(`${LIST_URL}?page=${page}`);
        if (res.status !== 200) break;
        const links = parseRentKrubList(res.body);
        const before = detailUrls.length;
        detailUrls = [...new Set([...detailUrls, ...links])];
        if (detailUrls.length === before) break;
        if (detailUrls.length >= ctx.limit) break;
      }
    } catch (err) {
      stats.errorSummary = `discovery: ${err instanceof Error ? err.message : err}`;
    }
    stats.itemsDiscovered = detailUrls.length;
    ctx.log(`rentkrub: discovered ${detailUrls.length} listings`);

    for (const url of detailUrls.slice(0, ctx.limit)) {
      try {
        const res = await ctx.http.fetchText(url);
        if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
        const detail = parseRentKrubDetail(res.body);
        if (!detail.name) throw new Error("ไม่พบชื่อหอในหน้า");
        const record: RawDormRecord = {
          sourceName: "rentkrub",
          sourceExternalId: url.split("/").filter(Boolean).pop() ?? url,
          sourceUrl: url,
          name: detail.name,
          zone: "รอบ มข.",
          address: detail.address ?? "",
          genderPolicy: /หญิง/.test(detail.name) ? "female" : /ชาย/.test(detail.name) ? "male" : "any",
          dormType: "private",
          priceMin: detail.priceMin ?? null,
          priceMax: null,
          monthlyEquivMin: null,
          waterRate: "", electricRate: "", deposit: "", leaseMinMonths: null,
          phone: detail.phone ?? "",
          lineId: "",
          lat: detail.lat ?? null,
          lng: detail.lng ?? null,
          imageUrl: "", amenities: [],
          availabilityStatus: "unverified", availabilitySource: "", sourceUpdatedAt: null,
        };
        const r = upsert(ctx, record);
        bump(stats, r);
      } catch (err) {
        stats.itemsFailed += 1;
        const msg = `${url}: ${err instanceof Error ? err.message : err}`;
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
