// AroundKKU adapter — API สาธารณะ (http เท่านั้น cert ไม่ครอบคลุม www)
// Discovery: /wp-json/wp/v2/properties?per_page=100&page=1..2
// Detail: #detail .alert.alert-info ul.list-three-col li (ตัด <footer> ออกกันเบอร์โฆษณา)
import { load } from "cheerio";
import type { CheerioAPI } from "cheerio";
import type { CrawlContext, CrawlStats, RawDormRecord } from "./types.js";
import { normalizeThaiPhone, parseThaiDate } from "./validators.js";
import { decodeHtmlEntities, inferZoneFromText, isPlaceholderImage } from "./geoZone.js";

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
    title: decodeHtmlEntities(String(p.title?.rendered ?? "")).trim(),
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
  const waterRate = details["อัตราค่าน้ำ"] ?? details["ค่าน้ำประปา"] ?? details["ค่าน้ำ"] ?? "";
  const electricRate = details["อัตราค่าไฟ"] ?? details["ค่าไฟฟ้า"] ?? details["ค่าไฟ"] ?? "";
  const deposit = details["อัตราค่าประกัน"] ?? details["ค่าประกัน"] ?? details["เงินประกัน"] ?? "";
  const zoneMatch = $("body").text().match(/โซน[:\s]*(หลังมอ|กังสดาล|โคลัมโบ|โนนม่วง|ศรีมารัตน์|ในเมือง)/);
  const addrZone = $("#address li").text();
  const zone = zoneMatch ? zoneMatch[1] : inferZoneFromText(`${details["ที่อยู่"] ?? ""} ${addrZone}`);
  let image = "";
  $("img[src]").each((_, el) => {
    if (image) return;
    const src = ($(el).attr("src") ?? "").trim();
    if (!/\/uploads\//.test(src) || isPlaceholderImage(src)) return;
    image = src.replace(/-\d+x\d+(\.\w{3,4})$/, "$1");
  });

  const images: string[] = image ? [image] : [];
  $("#gallery .detail-slider .item[style]").each((_, el) => {
    const st = $(el).attr("style") ?? "";
    const m = st.match(/url\(([^)]+)\)/i);
    if (!m) return;
    const u = m[1].replace(/['"]/g, "").trim().replace(/-\d+x\d+(\.\w{3,4})$/, "$1");
    if (u && !isPlaceholderImage(u) && !images.includes(u) && images.length < 12) {
      images.push(u);
    }
  });

  const amenitiesSet = new Set<string>();
  $("#features ul.list-features li").each((_, li) => {
    const t = $(li).text().trim();
    if (!t) return;
    if (/^wifi$/i.test(t)) amenitiesSet.add("Wi-Fi");
    else if (/คีย์การ์ด/.test(t)) amenitiesSet.add("คีย์การ์ด");
    else if (/ที่จอดรถ/.test(t)) {
      amenitiesSet.add(t);
      amenitiesSet.add("ที่จอดรถ");
    } else {
      amenitiesSet.add(t);
    }
  });

  const description = $("#description p").text().replace(/\s+/g, " ").trim().slice(0, 1000);
  const descRaw = $("#description").text();
  const lineM = descRaw.match(/Line\s*ID\s*[:：]*\s*(?:https?:\/\/line\.me\/ti\/p\/~?([^\s<]+)|([@\w.-]{3,40}))/i);
  const lineId = lineM ? (lineM[1] ?? lineM[2] ?? "").trim() : "";
  const propType = (details["ประเภทอสังหาริมทรัพย์"] ?? "").trim();
  const genderPolicy = /หญิง/.test(propType) ? "female" : /ชาย/.test(propType) ? "male" : undefined;
  const extra: Record<string, string> = {};
  if (propType) extra["ประเภท"] = propType;

  const coordMatch =
    html.match(/!3d(1[67]\.\d{4,})!4d(10[0-3]\.\d{4,})/) ??
    html.match(/["']lat["']\s*:\s*(1[67]\.\d{4,})[^}]{0,60}["']lng["']\s*:\s*(10[0-3]\.\d{4,})/i) ??
    html.match(/(1[67]\.\d{4,})\s*,\s*(10[0-3]\.\d{4,})/);
  const lat = coordMatch ? Number(coordMatch[1]) : null;
  const lng = coordMatch ? Number(coordMatch[2]) : null;
  return {
    phone,
    priceMin,
    priceMax,
    waterRate,
    electricRate,
    deposit,
    zone,
    imageUrl: images[0] ?? image,
    images,
    amenities: [...amenitiesSet],
    description,
    lineId,
    genderPolicy,
    extra,
    lat,
    lng,
  };
}

export function buildAroundKkuRecord(
  item: AroundKkuListItem,
  detail: Partial<RawDormRecord>
): RawDormRecord {
  const name = item.title;
  const genderPolicy =
    detail.genderPolicy ?? (/หญิง/.test(name) ? "female" : /ชาย/.test(name) ? "male" : "any");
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
    lineId: detail.lineId ?? "",
    lat: detail.lat ?? null,
    lng: detail.lng ?? null,
    imageUrl: detail.imageUrl ?? "",
    images: detail.images ?? [],
    amenities: detail.amenities ?? [],
    description: detail.description ?? "",
    extra: detail.extra ?? {},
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
