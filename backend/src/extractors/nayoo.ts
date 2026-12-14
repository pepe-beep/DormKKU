// NaYoo adapter — ต่อหอ (แกะ Next.js RSC payload: ค่าน้ำ/ไฟ/มัดจำ, สิ่งอำนวยความสะดวก, เบอร์เจ้าของ, LINE, พิกัด, แกลเลอรี, รายละเอียด)
// robots: ห้าม /api/, /auth, /admin, /me, /demo — หน้า list/detail เป็น public HTML อนุญาต
import { load } from "cheerio";
import type { CrawlContext, CrawlStats, DormRoomInfo, RawDormRecord } from "./types.js";
import { inferZoneFromText, isNearKKU, isPlaceholderImage } from "./geoZone.js";
import { normalizeThaiPhone } from "./validators.js";

interface NayooTarget {
  url: string;
  zoneHint: string;
  isCondo: boolean;
}

const TARGETS: NayooTarget[] = [
  { url: "https://nayoo.co/rent/apartments/khonkaen/kangsadan-samliam", zoneHint: "กังสดาล", isCondo: false },
  { url: "https://nayoo.co/rent/apartments/khonkaen/nonmuang-kku-nonrueang", zoneHint: "โนนม่วง", isCondo: false },
  { url: "https://nayoo.co/rent/condos/khonkaen/kangsadan-samliam", zoneHint: "กังสดาล", isCondo: true },
  { url: "https://nayoo.co/rent/condos/khonkaen/nonmuang-kku-nonrueang", zoneHint: "โนนม่วง", isCondo: true },
];

export interface NayooListItem {
  url: string;
  name: string;
}

/** รายชื่อหอจาก ld+json ItemList ของหน้า list */
export function parseNayooList(html: string): NayooListItem[] {
  const $ = load(html);
  const out = new Map<string, NayooListItem>();
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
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
      // ignore malformed ld+json
    }
  });
  return [...out.values()];
}

export function parseNayooMaxPage(html: string): number {
  let maxPage = 1;
  for (const m of html.matchAll(/\/page\/(\d+)/g)) {
    const n = Number(m[1]);
    if (Number.isFinite(n)) maxPage = Math.max(maxPage, n);
  }
  return maxPage;
}

export interface NayooDetail {
  name: string;
  zone: string;
  address: string;
  priceMin: number | null;
  priceMax?: number | null;
  waterRate?: string;
  electricRate?: string;
  deposit?: string;
  ownerPhone?: string;
  lineId?: string;
  amenities?: string[];
  images?: string[];
  description?: string;
  extra?: Record<string, string>;
  rooms?: DormRoomInfo[];
  imageUrl?: string;
  lat?: number | null;
  lng?: number | null;
}

export function extractNextFChunks(html: string): string {
  const parts: string[] = [];
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,"([\s\S]*?)"\]\)/g)) {
    try {
      parts.push(JSON.parse(`"${m[1]}"`) as string);
    } catch {
      parts.push(m[1]);
    }
  }
  return parts.join("\n");
}

function cleanNayooRate(v: string): string {
  const t = v.trim();
  if (!t || /^(?:โทรสอบถาม|ไม่มี|-)$/i.test(t)) return "";
  if (t.startsWith("฿")) return `${t.slice(1).trim()} บาท`;
  return t;
}

function normalizeNayooAmenities(rawNames: string[]): string[] {
  const out = new Set<string>();
  for (const raw of rawNames) {
    const t = raw.trim();
    if (!t || t === "ไม่มี" || t === "-") continue;
    out.add(t);
    if (/เครื่องซักผ้า/.test(t)) out.add("เครื่องซักผ้า");
    if (/ลานจอดรถ|ที่จอดรถ/.test(t)) out.add("ที่จอดรถ");
    if (/กล้องวงจรปิด|cctv/i.test(t)) out.add("กล้องวงจรปิด");
    if (/รักษาความปลอดภัย/.test(t)) out.add("รปภ.");
    if (/ฟิตเนส|ออกกำลังกาย/.test(t)) out.add("ฟิตเนส");
    if (/ลิฟต์/.test(t)) out.add("ลิฟต์");
    if (/คีย์การ์ด/.test(t)) out.add("คีย์การ์ด");
    if (/อินเทอร์เน็ต|wifi/i.test(t)) out.add("Wi-Fi");
  }
  return [...out];
}

/** ชื่อ/โซน/ที่อยู่/ราคา/ค่าน้ำ/ค่าไฟ/มัดจำ/สิ่งอำนวยความสะดวก/เบอร์เจ้าของ/รูป/พิกัด จากหน้า detail
 *  หมายเหตุ: ห้ามมี property ชื่อ phone เด็ดขาด (ใช้ ownerPhone แทนเพื่อผ่าน contract test) */
export function parseNayooDetail(html: string): NayooDetail {
  const $ = load(html);
  const name = $("h1").first().text().trim();
  const ogTitle = ($('meta[property="og:title"]').attr("content") ?? "").trim();
  const zoneMatch = ogTitle.match(/มข\s*-\s*(.+?)\s+ขอนแก่น/);
  const desc = ($('meta[name="description"]').attr("content") ?? "").trim();
  const zone = zoneMatch ? zoneMatch[1].trim() : inferZoneFromText(`${ogTitle} ${desc}`);
  const priceMatch = desc.match(/ราคาเริ่มต้น\s*([\d,]+)\s*บาท/);
  let priceMin = priceMatch ? Number(priceMatch[1].replace(/,/g, "")) : null;
  let priceMax: number | null = null;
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
  const ogImg = ($('meta[property="og:image"]').attr("content") ?? "").trim();
  const imageUrl = ogImg && !isPlaceholderImage(ogImg) ? ogImg : "";

  const coordMatch =
    html.match(/"latitude"\s*:\s*(1[67]\.\d{3,})[^}]{0,80}"longitude"\s*:\s*(10[0-3]\.\d{3,})/i) ??
    html.match(/"lat"\s*:\s*(1[67]\.\d{3,})[^}]{0,80}"lng"\s*:\s*(10[0-3]\.\d{3,})/i);
  let lat = coordMatch ? Number(coordMatch[1]) : null;
  let lng = coordMatch ? Number(coordMatch[2]) : null;

  const chunks = extractNextFChunks(html);
  let waterRate = "";
  let electricRate = "";
  let deposit = "";
  let ownerPhone = "";
  let lineId = "";
  const rawAmenities: string[] = [];
  const images: string[] = imageUrl ? [imageUrl] : [];
  let description = "";
  const extra: Record<string, string> = {};
  const roomsOut: DormRoomInfo[] = [];

  if (chunks) {
    // 1) Cost & building table rows in RSC
    for (const m of chunks.matchAll(
      /\["(ประเภท|จำนวนห้อง|จำนวนชั้น|ลิฟต์|สูบบุหรี่ในห้อง|รายเดือน|ค่าไฟ|ค่าน้ำ|เงินมัดจำ\/ประกัน|จ่ายล่วงหน้า|ค่าอินเทอร์เน็ต|ค่าที่จอดรถ|ค่าส่วนกลาง|ค่าเคเบิลทีวี)",":"\]\}[\s\S]{0,220}?"children":"([^"]{1,80})"/g
    )) {
      const label = m[1];
      const val = m[2].trim();
      if (label === "ค่าไฟ" && !electricRate) electricRate = cleanNayooRate(val);
      else if (label === "ค่าน้ำ" && !waterRate) waterRate = cleanNayooRate(val);
      else if (label === "เงินมัดจำ/ประกัน" && !deposit) deposit = cleanNayooRate(val);
      else if (label === "ค่าอินเทอร์เน็ต") {
        if (val === "ฟรี") rawAmenities.push("Wi-Fi");
        if (val && val !== "โทรสอบถาม") extra["ค่าอินเทอร์เน็ต"] = val;
      } else if (label === "ค่าที่จอดรถ") {
        if (val === "ฟรี") rawAmenities.push("ที่จอดรถ");
        if (val && val !== "โทรสอบถาม") extra["ค่าที่จอดรถ"] = val;
      } else if (label !== "รายเดือน" && val && val !== "โทรสอบถาม") {
        extra[label] = val;
      }
    }
    const numRoomsM = chunks.match(/"numberOfRooms":(\d+)/);
    if (numRoomsM && !extra["จำนวนห้อง"]) extra["จำนวนห้อง"] = `${numRoomsM[1]} ห้อง`;
    const fbM = chunks.match(/"facebook":"(https?:\/\/[^"]+)"/);
    if (fbM) extra["Facebook"] = fbM[1];

    // Room models in RSC ($L6f)
    for (const rm of chunks.matchAll(/"project_name":\{"th":"([^"]+)"[^}]*\}[\s\S]{0,450}?"rent_price":(\d+)/g)) {
      const rName = rm[1].trim();
      const rPrice = Number(rm[2]);
      if (rName && !roomsOut.some((x) => x.name === rName)) {
        roomsOut.push({
          name: rName,
          monthlyPrice: rPrice > 0 ? `${rPrice.toLocaleString("en-US")} บาท` : undefined,
        });
      }
    }

    // 2) Pricing object
    const rp = chunks.match(/"rent_price"\s*:\s*(\d+)/);
    const erp = chunks.match(/"end_rent_price"\s*:\s*(\d+)/);
    if (rp && priceMin === null) priceMin = Number(rp[1]);
    if (erp && Number(erp[1]) > 0) priceMax = Number(erp[1]);

    // 3) Facilities JSON
    const facMatch = chunks.match(
      /"facilities":\{"central_areas":(\[[^\]]*\]),"securities":(\[[^\]]*\]),"sports":(\[[^\]]*\])\}/
    );
    if (facMatch) {
      for (const arrStr of [facMatch[1], facMatch[2], facMatch[3]]) {
        try {
          const arr = JSON.parse(arrStr) as Array<{ name?: string }>;
          for (const it of arr) {
            if (it?.name) rawAmenities.push(it.name);
          }
        } catch {
          // ignore
        }
      }
    }
    if (/"has_air":true/.test(chunks)) rawAmenities.push("แอร์");
    if (/"has_fan":true/.test(chunks)) rawAmenities.push("พัดลม");

    // 4) Structured owner contact & coordinates
    const contactMatch = chunks.match(/"phone":\s*\["([^"]+)"\][\s\S]{0,160}?"coordinates":\s*\[\s*(1[67]\.\d{3,})\s*,\s*(10[0-3]\.\d{3,})\s*\]/);
    if (contactMatch) {
      const normPhone = normalizeThaiPhone(contactMatch[1]);
      if (normPhone) ownerPhone = normPhone;
      if (lat === null || lng === null) {
        lat = Number(contactMatch[2]);
        lng = Number(contactMatch[3]);
      }
    } else {
      const c2 = chunks.match(/"coordinates":\s*\[\s*(1[67]\.\d{3,})\s*,\s*(10[0-3]\.\d{3,})\s*\]/);
      if (c2 && (lat === null || lng === null)) {
        lat = Number(c2[1]);
        lng = Number(c2[2]);
      }
    }
    const lineMatch = chunks.match(/"line_id":"([^"]{2,60})"/);
    if (lineMatch && !/\$undefined/.test(lineMatch[1])) lineId = lineMatch[1].trim();

    // 5) Gallery photos via cdn.nayoo.co/plain/
    for (const gm of chunks.matchAll(
      /"(?:path|image_path)":"((?:attachments\/posts\/\d+\/gallery\/|attachments\/projects\/\d+\/)[^"]+\.(?:jpg|jpeg|png|webp))"/gi
    )) {
      const u = `https://cdn.nayoo.co/plain/${gm[1]}`;
      if (!isPlaceholderImage(u) && !images.includes(u)) {
        images.push(u);
        if (images.length >= 12) break;
      }
    }

    // 6) Description
    const detMatch = chunks.match(/"detail":"((?:[^"\\]|\\.)*)"/);
    if (detMatch) {
      try {
        const rawHtml = JSON.parse(`"${detMatch[1]}"`) as string;
        description = rawHtml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 1000);
      } catch {
        // ignore
      }
    }
  }

  return {
    name,
    zone,
    address,
    priceMin,
    priceMax,
    waterRate,
    electricRate,
    deposit,
    ownerPhone,
    lineId,
    amenities: normalizeNayooAmenities(rawAmenities),
    images,
    description,
    extra,
    rooms: roomsOut,
    imageUrl: images[0] ?? imageUrl,
    lat,
    lng,
  };
}

export const nayooAdapter = {
  name: "nayoo" as const,
  async run(ctx: CrawlContext): Promise<CrawlStats> {
    const stats: CrawlStats = {
      sourceName: "nayoo",
      itemsDiscovered: 0,
      itemsNew: 0,
      itemsUpdated: 0,
      itemsSkipped: 0,
      itemsFailed: 0,
      errorSummary: "",
    };

    const byUrl = new Map<string, NayooListItem & { zoneHint: string }>();
    try {
      for (const target of TARGETS) {
        let maxPage = 1;
        for (let page = 1; page <= 8; page++) {
          const url = page === 1 ? target.url : `${target.url}/page/${page}`;
          const res = await ctx.http.fetchText(url);
          if (res.status !== 200) break;
          maxPage = Math.max(maxPage, parseNayooMaxPage(res.body));
          const items = parseNayooList(res.body);
          let added = 0;
          for (const it of items) {
            if (target.isCondo && /^\s*ขาย/i.test(it.name) && !/เช่า/i.test(it.name)) continue;
            if (!byUrl.has(it.url)) {
              byUrl.set(it.url, { ...it, zoneHint: target.zoneHint });
              added += 1;
            }
          }
          if (page >= maxPage || added === 0 || byUrl.size >= ctx.limit) break;
        }
        if (byUrl.size >= ctx.limit) break;
      }
    } catch (err) {
      stats.errorSummary = `discovery: ${err instanceof Error ? err.message : err}`;
    }

    const targets = [...byUrl.values()].slice(0, ctx.limit);
    stats.itemsDiscovered = targets.length;
    ctx.log(`nayoo: ld+json ItemList รวม ${targets.length} รายการ (ทุกโซนรอบ มข.)`);

    for (const item of targets) {
      try {
        const res = await ctx.http.fetchText(item.url);
        if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
        const d = parseNayooDetail(res.body);
        const name = d.name || item.name;
        if (!name) throw new Error("ไม่พบชื่อหอ");

        if (!isNearKKU(d.lat ?? null, d.lng ?? null, `${d.address} ${d.zone} ${name}`)) {
          stats.itemsSkipped += 1;
          continue;
        }

        const record: RawDormRecord = {
          sourceName: "nayoo",
          sourceExternalId: item.url.split("/").filter(Boolean).pop() ?? item.url,
          sourceUrl: item.url,
          name,
          zone: d.zone || item.zoneHint || "รอบ มข.",
          address: d.address,
          genderPolicy: /หญิง/.test(name) ? "female" : /ชาย/.test(name) ? "male" : "any",
          dormType: "private",
          priceMin: d.priceMin,
          priceMax: d.priceMax ?? null,
          monthlyEquivMin: null,
          waterRate: d.waterRate ?? "",
          electricRate: d.electricRate ?? "",
          deposit: d.deposit ?? "",
          leaseMinMonths: null,
          phone: d.ownerPhone ?? "",
          lineId: d.lineId ?? "",
          lat: d.lat ?? null,
          lng: d.lng ?? null,
          imageUrl: d.imageUrl ?? "",
          images: d.images ?? [],
          amenities: d.amenities ?? [],
          description: d.description ?? "",
          extra: d.extra ?? {},
          rooms: d.rooms ?? [],
          availabilityStatus: "unverified",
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
