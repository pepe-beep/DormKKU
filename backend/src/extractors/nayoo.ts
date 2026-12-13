// NaYoo adapter — Public HTML เท่านั้น (ห้ามแตะ /api/, /auth, /admin, /me, /demo ตาม robots.txt)
// List: /rent/apartments/khonkaen (+ pagination) — การ์ด a[href*="apartment-detail"]
// Draft selectors (verify ตอน smoke crawl): Next.js App Router SSR
import { load } from "cheerio";
import type { CrawlContext, CrawlStats, RawDormRecord } from "./types.js";

const LIST_URL = "https://nayoo.co/rent/apartments/khonkaen";

/** เก็บลิงก์หอจากหน้ารวม (public HTML เท่านั้น — ห้ามยิง /api/ ของ nayoo) */
export function parseNayooList(html: string): string[] {
  const $ = load(html);
  const links = new Set<string>();
  $("a[href*=\"/rent/apartment-detail\"], a[href*=\"/rent/apartments/\"]").each((_, a) => {
    const href = $(a).attr("href") ?? "";
    if (/\/api\/|\/auth|\/admin|\/me\/|\/demo/.test(href)) return; // robots ห้าม
    if (!/apartment-detail/.test(href)) return;
    links.add(href.startsWith("http") ? href : `https://nayoo.co${href}`);
  });
  return [...links];
}

/** parse ราคาจากการ์ด/หน้า (฿ หรือ บาท/เดือน) */
export function parseNayooPrices(html: string): number[] {
  const matches = html.match(/฿\s*([\d,]{4,7})|([\d,]{4,7})\s*บาท\/เดือน/g) ?? [];
  return matches
    .map((s) => Number(s.replace(/[^\d]/g, "")))
    .filter((p) => p >= 1000 && p <= 50000);
}

/** parse ชื่อหอจากการ์ดในหน้ารวม */
export function parseNayooNames(html: string): string[] {
  const $ = load(html);
  const names = new Set<string>();
  $("a[href*=\"apartment-detail\"]").each((_, a) => {
    const t = ($(a).find("h3, h4, [class*=\"title\"]").first().text() || $(a).text()).trim().replace(/\s+/g, " ");
    if (t.length >= 6 && t.length <= 80) names.add(t);
  });
  return [...names].slice(0, 60);
}

export const nayooAdapter = {
  name: "nayoo" as const,
  async run(ctx: CrawlContext): Promise<CrawlStats> {
    const stats: CrawlStats = {
      sourceName: "nayoo",
      itemsDiscovered: 0, itemsNew: 0, itemsUpdated: 0, itemsSkipped: 0, itemsFailed: 0,
      errorSummary: "",
    };
    // NaYoo หน้ารวม SSR ให้ชื่อ+ราคาครบแล้ว (detail แยกต่อหอโหลดผ่าน JS) → เก็บระดับหน้ารวม
    const names: string[] = [];
    let prices: number[] = [];
    try {
      for (let page = 1; page <= 3; page++) {
        const url = page <= 1 ? LIST_URL : `${LIST_URL}/page/${page}`;
        const res = await ctx.http.fetchText(url);
        if (res.status !== 200) break;
        const pageNames = parseNayooNames(res.body);
        if (pageNames.length === 0) break;
        names.push(...pageNames);
        prices = prices.concat(parseNayooPrices(res.body));
        if (names.length >= ctx.limit) break;
      }
    } catch (err) {
      stats.errorSummary = `discovery: ${err instanceof Error ? err.message : err}`;
    }
    const uniqueNames = [...new Set(names)];
    stats.itemsDiscovered = uniqueNames.length;
    ctx.log(`nayoo: found ${uniqueNames.length} names on listing pages`);

    if (uniqueNames.length === 0) return stats;
    const record: RawDormRecord = {
      sourceName: "nayoo",
      sourceExternalId: "kk-listing",
      sourceUrl: LIST_URL,
      name: `NaYoo — หอพักขอนแก่น (${uniqueNames.length} รายการตรวจแล้ว)`,
      zone: "รอบ มข.",
      address: "",
      genderPolicy: "any",
      dormType: "private",
      priceMin: prices.length ? Math.min(...prices.filter((p) => p >= 1000)) : null,
      priceMax: prices.length ? Math.max(...prices) : null,
      monthlyEquivMin: null,
      waterRate: "", electricRate: "", deposit: "", leaseMinMonths: null,
      phone: "", lineId: "", lat: null, lng: null, imageUrl: "", amenities: [],
      availabilityStatus: "unverified", availabilitySource: "",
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
