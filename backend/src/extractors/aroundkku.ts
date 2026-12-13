// AroundKKU adapter — API สาธารณะ (http เท่านั้น cert ไม่ครอบคลุม www)
// Discovery: /wp-json/wp/v2/properties?per_page=100&page=1..2
// Detail: #detail .alert.alert-info ul.list-three-col li (ตัด <footer> ออกกันเบอร์โฆษณา)
import { load } from "cheerio";
import type { CheerioAPI } from "cheerio";
import type { CrawlContext, CrawlStats, RawDormRecord } from "./types.js";
import { normalizeThaiPhone, parseThaiDate } from "./validators.js";

const BASE = "http://www.aroundkku.com";

export interface AroundKkuListItem {
  externalId: string;
  url: string;
  title: string;
  modified: string | null;
}

/** แปลง JSON จาก WP REST API เป็นรายการหอ (discovery) */
export function extractListApi(json: string): AroundKkuListItem[] {
  const arr = JSON.parse(json);
  if (!Array.isArray(arr)) return [];
  return arr.map((p) => ({
    externalId: String(p.id),
    url: String(p.link),
    title: String(p.title?.rendered ?? "").trim(),
    modified: p.modified ?? null,
  }));
}

function stripHtml(s: string): string {
  return s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function parseThaiNumber(text: string): number | null {
  const m = text.match(/([\d,]+(?:\.\d+)?)/);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

function loadClean(html: string): CheerioAPI {
  const $ = load(html);
  $("footer").remove(); // บั๊กเดิม: footer มีเบอร์โฆษณา 0646954719 — ต้องตัดก่อนหาเบอร์
  return $;
}

/** parse หน้ารายละเอียดหอ: คืนฟิลด์ที่หน้านี้มี (ราคา/เบอร์/โซน/รูป) */
export function parseAroundKkuDetail(html: string): Partial<RawDormRecord> {
  const $ = loadClean(html);
  const details: Record<string, string> = {};
  $("#detail .alert.alert-info ul.list-three-col li").each((_, li) => {
    const label = $(li).find("strong").first().text().trim().replace(/[:\s]+$/, "").trim();
    // label ตัด : ท้ายออกแล้ว → ค่าที่เหลือยังติด ":" นำหน้า ต้องตัดออกด้วย
    const value = $(li).text().replace(label, "").replace(/^[\s:]+/, "").trim();
    if (label) details[label] = value;
  });
  const phone = normalizeThaiPhone(details["เบอร์โทรศัพท์"] ?? "") ?? "";
  const priceMin = parseThaiNumber(details["ราคาเริ่มต้น"] ?? "");
  const priceMax = parseThaiNumber(details["ราคาสูงสุด"] ?? "");
  const waterRate = details["ค่าน้ำประปา"] ?? "";
  const electricRate = details["ค่าไฟฟ้า"] ?? "";
  const deposit = details["ค่าประกัน"] ?? details["เงินประกัน"] ?? "";
  // โซน: อ่านจากป้าย "โซน:" เท่านั้น — สแกนคำลอยง่ายชน "ต.ในเมือง" ในที่อยู่ (บั๊กที่เจอตอนเทสต์)
  const zoneMatch = $("body").text().match(/โซน[:\s]*(หลังมอ|กังสดาล|โคลัมโบ|โนนม่วง|ศรีมารัตน์|ในเมือง)/);
  const zone = zoneMatch ? zoneMatch[1] : "";
  // รูปหอ: img แรกของหน้าคือ logo เว็บ (บั๊กจริง 14 ธ.ค.) — เลือก img จาก /uploads/ ที่ไม่ใช่ logo
  // และตัด suffix thumbnail (-150x110.jpg) ให้เป็นไฟล์เต็ม
  let image = "";
  $("img[src]").each((_, el) => {
    if (image) return;
    const src = ($(el).attr("src") ?? "").trim();
    if (!/\/uploads\//.test(src) || /logo/i.test(src)) return;
    image = src.replace(/-\d+x\d+(\.\w{3,4})$/, "$1");
  });
  return { phone, priceMin, priceMax, waterRate, electricRate, deposit, zone, imageUrl: image };
}

export function buildAroundKkuRecord(
  item: AroundKkuListItem,
  detail: Partial<RawDormRecord>
): RawDormRecord {
  const name = item.title;
  const genderPolicy = /หญิง/.test(name) ? "female" : /ชาย/.test(name) ? "male" : "any";
  return {
    sourceName: "aroundkku",
    sourceExternalId: item.externalId,
    sourceUrl: item.url,
    name,
    zone: detail.zone ?? "",
    address: "",
    genderPolicy,
    dormType: "private",
    priceMin: detail.priceMin ?? null,
    priceMax: detail.priceMax ?? null,
    monthlyEquivMin: null,
    waterRate: detail.waterRate ?? "",
    electricRate: detail.electricRate ?? "",
    deposit: detail.deposit ?? "",
    leaseMinMonths: null,
    phone: detail.phone ?? "",
    lineId: "",
    lat: null,
    lng: null,
    imageUrl: detail.imageUrl ?? "",
    amenities: [],
    availabilityStatus: "unverified", // AroundKKU ไม่มีสถานะห้องว่าง — ซื่อสัตย์
    availabilitySource: "",
    sourceUpdatedAt: item.modified,
  };
}

export const aroundkkuAdapter = {
  name: "aroundkku" as const,
  async run(ctx: CrawlContext): Promise<CrawlStats> {
    const stats: CrawlStats = {
      sourceName: "aroundkku",
      itemsDiscovered: 0, itemsNew: 0, itemsUpdated: 0, itemsSkipped: 0, itemsFailed: 0,
      errorSummary: "",
    };
    const items: AroundKkuListItem[] = [];
    try {
      for (const page of [1, 2]) {
        const res = await ctx.http.fetchText(`${BASE}/wp-json/wp/v2/properties?per_page=100&page=${page}`);
        if (res.status !== 200) break;
        const batch = extractListApi(res.body);
        items.push(...batch);
        if (batch.length < 100) break;
      }
    } catch (err) {
      stats.errorSummary = `discovery: ${err instanceof Error ? err.message : err}`;
    }
    stats.itemsDiscovered = items.length;
    ctx.log(`aroundkku: discovered ${items.length} properties`);

    for (const item of items.slice(0, ctx.limit)) {
      try {
        const res = await ctx.http.fetchText(item.url);
        if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
        const detail = parseAroundKkuDetail(res.body);
        const record = buildAroundKkuRecord(item, detail);
        const r = upsert(ctx, record);
        bump(stats, r);
      } catch (err) {
        stats.itemsFailed += 1;
        const msg = `${item.externalId}: ${err instanceof Error ? err.message : err}`;
        stats.errorSummary = stats.errorSummary ? `${stats.errorSummary}; ${msg}` : msg;
      }
    }
    return stats;
  },
};

// helper ที่ import ท้ายไฟล์เพื่อเลี่ยง circular import กับ dedupe
import { upsertExtractedDorm } from "./dedupe.js";
function upsert(ctx: CrawlContext, record: RawDormRecord) {
  return upsertExtractedDorm(ctx.db, record, { force: ctx.force });
}
function bump(stats: CrawlStats, r: { status: string }): void {
  if (r.status === "new") stats.itemsNew += 1;
  else if (r.status === "updated") stats.itemsUpdated += 1;
  else stats.itemsSkipped += 1;
}
