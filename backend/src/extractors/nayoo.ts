// NaYoo adapter — ต่อหอ (อัปเกรดจาก batch 13 ธ.ค. 2569 หลังจับ HTML จริง)
// robots: ห้าม /api/, /auth, /admin, /me, /demo — หน้า list/detail เป็น public HTML อนุญาต
// List: ld+json ItemList (30 รายการ/หน้า, url+name canonical มั่นคง)
// Detail: <h1> ชื่อ · og:title → โซน ("... มข - <โซน> ขอนแก่น | NaYoo")
//         · meta description → ที่อยู่ + "ราคาเริ่มต้น N บาท"
// ซื่อสัตย์: tel: ในหน้าเป็นเบอร์ platform NaYoo (footer "ติดต่อเรา") — ห้ามเก็บเป็นเบอร์หอ
//           คำ ว่าง/เต็ม ใน payload เป็น i18n dictionary ไม่ใช่สถานะหอ → unverified เสมอ
import { load } from "cheerio";
import type { CrawlContext, CrawlStats, RawDormRecord } from "./types.js";

const LIST_URL = "https://nayoo.co/rent/apartments/khonkaen/kangsadan-samliam";

export interface NayooListItem {
  url: string;
  name: string;
}

/** รายชื่อหอจาก ld+json ItemList ของหน้า list (มั่นคงกว่า anchors) */
export function parseNayooList(html: string): NayooListItem[] {
  const $ = load(html);
  const out = new Map<string, NayooListItem>();
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      // หน้าจริง 13 ธ.ค.: ld+json เป็น array ระดับบน ([{Organization,...},{CollectionPage, BreadcrumbList}])
      // และ ItemList ซ้อนอยู่ใน node ภายใน (mainEntity หรือ itemListElement ตรง ๆ)
      const parsed = JSON.parse($(el).text()) as unknown;
      const nodes: unknown[] = Array.isArray(parsed) ? parsed : [parsed];
      for (const node of nodes) {
        if (!node || typeof node !== "object") continue;
        const n = node as {
          itemListElement?: Array<{ url?: string; name?: string }>;
          mainEntity?: { itemListElement?: Array<{ url?: string; name?: string }> };
        };
        const items = n.mainEntity?.itemListElement ?? n.itemListElement;
        if (!Array.isArray(items)) continue;
        for (const it of items) {
          if (it.url && it.name && !out.has(it.url)) out.set(it.url, { url: it.url, name: it.name });
        }
      }
    } catch {
      // ld+json ที่ parse ไม่ได้ — ข้าม
    }
  });
  return [...out.values()];
}

export interface NayooDetail {
  name: string;
  zone: string;
  address: string;
  priceMin: number | null;
}

/** ชื่อ/โซน/ที่อยู่/ราคาจากหน้า detail (SSR: h1 + og:title + meta description) */
export function parseNayooDetail(html: string): NayooDetail {
  const $ = load(html);
  const name = $("h1").first().text().trim();
  const ogTitle = ($('meta[property="og:title"]').attr("content") ?? "").trim();
  // "... มข - กังสดาล - สามเหลี่ยม ขอนแก่น | NaYoo" → โซน = "กังสดาล - สามเหลี่ยม"
  const zoneMatch = ogTitle.match(/มข\s*-\s*(.+?)\s+ขอนแก่น/);
  const zone = zoneMatch ? zoneMatch[1].trim() : "";
  const desc = ($('meta[name="description"]').attr("content") ?? "").trim();
  // "ให้เช่า หอพักกมลเพลส มข - กังสดาล - สามเหลี่ยม ตำบลในเมือง อำเภอเมืองขอนแก่น จังหวัดขอนแก่น ราคาเริ่มต้น 3,600 บาท"
  const priceMatch = desc.match(/ราคาเริ่มต้น\s*([\d,]+)\s*บาท/);
  const priceMin = priceMatch ? Number(priceMatch[1].replace(/,/g, "")) : null;
  let address = "";
  if (desc && zone) {
    const zi = desc.indexOf(zone);
    if (zi >= 0) {
      address = desc
        .slice(zi + zone.length)
        .replace(/ราคาเริ่มต้น[\s\S]*$/, "")
        .trim();
    }
  }
  return { name, zone, address, priceMin };
}

export const nayooAdapter = {
  name: "nayoo" as const,
  async run(ctx: CrawlContext): Promise<CrawlStats> {
    const stats: CrawlStats = {
      sourceName: "nayoo",
      itemsDiscovered: 0, itemsNew: 0, itemsUpdated: 0, itemsSkipped: 0, itemsFailed: 0,
      errorSummary: "",
    };

    let items: NayooListItem[] = [];
    try {
      const res = await ctx.http.fetchText(LIST_URL);
      if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
      items = parseNayooList(res.body);
    } catch (err) {
      stats.errorSummary = `discovery: ${err instanceof Error ? err.message : err}`;
    }
    stats.itemsDiscovered = items.length;
    ctx.log(`nayoo: ld+json ItemList มี ${items.length} หอ`);

    for (const item of items.slice(0, ctx.limit)) {
      try {
        const res = await ctx.http.fetchText(item.url);
        if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
        const d = parseNayooDetail(res.body);
        const name = d.name || item.name;
        if (!name) throw new Error("ไม่พบชื่อหอ");
        const record: RawDormRecord = {
          sourceName: "nayoo",
          sourceExternalId: item.url.split("/").filter(Boolean).pop() ?? item.url,
          sourceUrl: item.url,
          name,
          zone: d.zone || "รอบ มข.",
          address: d.address,
          genderPolicy: "any",
          dormType: "private",
          priceMin: d.priceMin,
          priceMax: null,
          monthlyEquivMin: null,
          waterRate: "", electricRate: "", deposit: "", leaseMinMonths: null,
          phone: "", // SSR ไม่มีเบอร์หอ (tel: เป็นของ platform) — ซื่อสัตย์
          lineId: "",
          lat: null,
          lng: null,
          imageUrl: "",
          amenities: [],
          availabilityStatus: "unverified", // payload มีแต่ i18n dict ไม่ใช่สถานะจริง
          availabilitySource: "",
          sourceUpdatedAt: null,
        };
        const r = upsert(ctx, record);
        bump(stats, r);
      } catch (err) {
        stats.itemsFailed += 1;
        const msg = `${item.name}: ${err instanceof Error ? err.message : err}`;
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
