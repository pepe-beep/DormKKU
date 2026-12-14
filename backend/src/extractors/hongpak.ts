// HongPak adapter — SSR HTML เท่านั้น
// List: /ที่พักรายเดือน/ม-ขอนแก่น/ + pagination /p-2/, /p-3/ (?page=2 ใช้ไม่ได้)
// Detail: div.phone a.call (tel:), line.me link, div.post_time (พ.ศ.), div.cost-fee .prop, a#sample-map
// หมายเหตุ: หน้าหอไม่มีสถานะห้องว่างของตัวเอง → availability ต้องเป็น 'unverified' เสมอ
import { load } from "cheerio";
import type { CrawlContext, CrawlStats, RawDormRecord } from "./types.js";
import { normalizeThaiPhone, parseThaiDate } from "./validators.js";
import { inferZoneFromText, isNearKKU } from "./geoZone.js";

const KKU_LIST_URL = "https://www.hongpak.in.th/ที่พักรายเดือน/ม-ขอนแก่น/";
const KK_LIST_URL = "https://www.hongpak.in.th/ที่พักรายเดือน/ขอนแก่น/";

function pageUrl(base: string, page: number): string {
  return page <= 1 ? base : `${base}p-${page}/`;
}

export interface HongPakListItem {
  path: string;
  url: string;
}

/** เก็บลิงก์ /rooms/ + หน้าสูงสุดจาก pagination /p-N/ */
export function parseHongPakList(html: string): { rooms: HongPakListItem[]; maxPage: number } {
  const $ = load(html);
  const rooms = new Map<string, HongPakListItem>();
  $("a[href*=\"/rooms/\"]").each((_, a) => {
    const href = $(a).attr("href") ?? "";
    const path = href.startsWith("http") ? new URL(href).pathname : href;
    if (!path.includes("/rooms/")) return;
    if (!rooms.has(path)) rooms.set(path, { path, url: `https://www.hongpak.in.th${path}` });
  });
  let maxPage = 1;
  $("a[href*=\"p-\"]").each((_, a) => {
    const m = ($(a).attr("href") ?? "").match(/\/p-(\d+)\//);
    if (m) maxPage = Math.max(maxPage, Number(m[1]));
  });
  return { rooms: [...rooms.values()], maxPage };
}

function extractCoords(html: string): { lat: number | null; lng: number | null } {
  const m =
    html.match(/!3d(-?\d{2,3}\.\d{3,})!4d(-?\d{2,3}\.\d{3,})/) ??
    html.match(/@(-?\d{2,3}\.\d{3,}),(-?\d{2,3}\.\d{3,})/) ??
    html.match(/(-?1[67]\.\d{3,})\D+(10[0-3]\.\d{3,})/);
  if (!m) return { lat: null, lng: null };
  return { lat: Number(m[1]), lng: Number(m[2]) };
}

/** parse หน้ารายละเอียดหอ — availability เป็น unverified เสมอ (หน้าไม่มีตารางห้องว่างของตัวเอง) */
export function parseHongPakDetail(html: string, pageUrl: string): Partial<RawDormRecord> {
  const $ = load(html);
  const name =
    $("h1").first().text().trim() ||
    ($("meta[property=\"og:title\"]").attr("content") ?? "").trim();
  const phoneRaw = $("div.phone a.call[href^=\"tel:\"]").first().attr("href") ?? "";
  const phone = normalizeThaiPhone(phoneRaw.replace(/^tel:/i, ""));
  const lineHref = $("a[href*=\"line.me/ti/p/\"]").first().attr("href") ?? "";
  const lineId = lineHref.replace(/^.*line\.me\/ti\/p\//i, "line:") || "";
  const postTime = $("div.post_time").first().text().trim();
  const costProps: Record<string, string> = {};
  $("div.cost-fee .prop").each((_, el) => {
    const k = $(el).find(".k").text().trim();
    const v = $(el).find(".v").text().trim();
    if (k && v) costProps[k] = v;
  });
  const waterRate =
    costProps["ค่าน้ำ"] ??
    ($("div.cost-fee").text().match(/ค่าน้ำ[^฿]*?([\d,]+)\s*บาท/) ?? [])[1] ??
    "";
  const electricRate =
    costProps["ค่าไฟ"] ??
    ($("div.cost-fee").text().match(/ค่าไฟ[^฿]*?([\d,]+)\s*บาท/) ?? [])[1] ??
    "";
  const deposit =
    costProps["เงินมัดจำ"] ??
    costProps["เงินประกัน"] ??
    ($("div.cost-fee").text().match(/(?:มัดจำ|เงินประกัน)[^฿]*?([\d,]+)\s*บาท/) ?? [])[1] ??
    "";
  const coords = extractCoords(html);
  const image = $("#photos-album img").first().attr("src") ?? $("meta[property=\"og:image\"]").attr("content") ?? "";
  const images: string[] = image ? [image] : [];
  $("#photos-album img[src]").each((_, el) => {
    const s = ($(el).attr("src") ?? "").trim();
    if (s && !images.includes(s) && images.length < 12) images.push(s);
  });
  for (const m of html.matchAll(/https:\/\/c\d*\.hongpak\.in\.th\/media\/rooms\/photos\/[^"'\s<>]+\.(?:jpg|jpeg|png|webp)/gi)) {
    if (!images.includes(m[0]) && images.length < 12) images.push(m[0]);
  }

  const amenitiesSet = new Set<string>();
  $(".ame_near ul li").each((_, li) => {
    const t = $(li).text().trim();
    if (!t) return;
    amenitiesSet.add(t);
    if (/wifi/i.test(t)) amenitiesSet.add("Wi-Fi");
    if (/ที่จอดรถ/.test(t)) amenitiesSet.add("ที่จอดรถ");
    if (/รักษาความปลอดภัย/.test(t)) amenitiesSet.add("รปภ.");
    if (/เครื่องซักผ้า/.test(t)) amenitiesSet.add("เครื่องซักผ้า");
  });

  const detailClone = $('[data-ref="detail"]').first().clone();
  detailClone.find("#near").remove();
  const description = detailClone.text().replace(/\s+/g, " ").trim().slice(0, 1000);

  const extra: Record<string, string> = {};
  if (costProps["ค่าส่วนกลาง"]) extra["ค่าส่วนกลาง"] = costProps["ค่าส่วนกลาง"];
  if (costProps["สัญญาเช่า"]) extra["สัญญาเช่า"] = costProps["สัญญาเช่า"];
  if (costProps["จ่ายล่วงหน้า"] || costProps["เงินล่วงหน้า"]) {
    extra["จ่ายล่วงหน้า"] = costProps["จ่ายล่วงหน้า"] ?? costProps["เงินล่วงหน้า"];
  }
  const leaseM = (costProps["สัญญาเช่า"] ?? "").match(/(\d+)\s*เดือน/);
  const leaseMinMonths = leaseM ? Number(leaseM[1]) : null;
  const dailyM = ($('meta[name="description"]').attr("content") ?? "").match(/รายวัน\s*([\d,]+)(?:\s*[-–]\s*([\d,]+))?\s*บาท/);
  if (dailyM) {
    extra["ราคารายวัน"] = dailyM[2] ? `${dailyM[1]}–${dailyM[2]} บาท/วัน` : `${dailyM[1]} บาท/วัน`;
  }

  const genderPolicy = /หญิง/.test(name) ? "female" : /ชาย/.test(name) ? "male" : "any";

  // ราคา + ที่อยู่ จาก JSON-LD (AggregateOffer / PostalAddress) และ meta description fallback
  let priceMin: number | null = null;
  let priceMax: number | null = null;
  let address = "";
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const data = JSON.parse($(el).text()) as Record<string, unknown>;
      const nodes = Array.isArray(data) ? data : [data];
      for (const n of nodes) {
        if (!n || typeof n !== "object") continue;
        const obj = n as Record<string, unknown>;
        const addr = obj.address as Record<string, unknown> | undefined;
        if (!address && addr && typeof addr === "object") {
          address = [addr.streetAddress, addr.addressLocality, addr.addressRegion]
            .filter((v): v is string => typeof v === "string" && v.trim() !== "")
            .join(" ");
        }
        const offers = Array.isArray(obj.offers) ? (obj.offers as Array<Record<string, unknown>>) : [];
        for (const off of offers) {
          const desc = String(off.description ?? "");
          if (desc && !/รายเดือน/.test(desc)) continue;
          const low = Number(off.lowPrice);
          const high = Number(off.highPrice);
          if (Number.isFinite(low) && low >= 1000 && low <= 50000) {
            priceMin = priceMin === null ? low : Math.min(priceMin, low);
          }
          if (Number.isFinite(high) && high >= 1000 && high <= 50000) {
            priceMax = priceMax === null ? high : Math.max(priceMax, high);
          }
        }
      }
    } catch {
      // ignore malformed ld+json
    }
  });

  const metaDesc = ($('meta[name="description"]').attr("content") ?? "").trim();
  if (priceMin === null) {
    const pm =
      metaDesc.match(/รายเดือน\s*([\d,]{4,6})\s*(?:[-–]\s*([\d,]{4,6}))?\s*บาท/) ??
      $("body").text().match(/รายเดือน\s*([\d,]{4,6})\s*(?:[-–]\s*([\d,]{4,6}))?\s*บาท/);
    if (pm) {
      const p1 = Number(pm[1].replace(/,/g, ""));
      const p2 = pm[2] ? Number(pm[2].replace(/,/g, "")) : p1;
      if (p1 >= 1000 && p1 <= 50000) priceMin = p1;
      if (p2 >= 1000 && p2 <= 50000) priceMax = Math.max(priceMin ?? p2, p2);
    }
  }
  const zone = inferZoneFromText(`${address} ${metaDesc} ${name}`);

  return {
    name,
    zone,
    address,
    priceMin,
    priceMax,
    phone: phone ?? "",
    lineId,
    waterRate,
    electricRate,
    deposit,
    lat: coords.lat,
    lng: coords.lng,
    imageUrl: images[0] ?? image,
    images,
    amenities: [...amenitiesSet],
    description,
    extra,
    leaseMinMonths,
    availabilityStatus: "unverified",
    availabilitySource: "",
    sourceUpdatedAt: parseThaiDate(postTime),
    genderPolicy,
  };
}

export const hongpakAdapter = {
  name: "hongpak" as const,
  async run(ctx: CrawlContext): Promise<CrawlStats> {
    const stats: CrawlStats = {
      sourceName: "hongpak",
      itemsDiscovered: 0, itemsNew: 0, itemsUpdated: 0, itemsSkipped: 0, itemsFailed: 0,
      errorSummary: "",
    };
    const byPath = new Map<string, HongPakListItem & { fromCityWide: boolean }>();
    const collectFromBase = async (base: string, fromCityWide: boolean, capPages: number) => {
      let maxPage = 1;
      for (let page = 1; page <= capPages; page++) {
        const res = await ctx.http.fetchText(pageUrl(base, page));
        if (res.status !== 200) break;
        const parsed = parseHongPakList(res.body);
        let added = 0;
        for (const r of parsed.rooms) {
          if (!byPath.has(r.path)) {
            byPath.set(r.path, { ...r, fromCityWide });
            added += 1;
          }
        }
        maxPage = Math.max(maxPage, parsed.maxPage);
        if (byPath.size >= ctx.limit || page >= maxPage || added === 0) break;
      }
    };

    try {
      await collectFromBase(KKU_LIST_URL, false, 10);
      if (byPath.size < ctx.limit) {
        await collectFromBase(KK_LIST_URL, true, 12);
      }
    } catch (err) {
      stats.errorSummary = `discovery: ${err instanceof Error ? err.message : err}`;
    }
    const rooms = [...byPath.values()].slice(0, ctx.limit);
    stats.itemsDiscovered = rooms.length;
    ctx.log(`hongpak: discovered ${rooms.length} rooms`);

    for (const room of rooms) {
      try {
        const res = await ctx.http.fetchText(room.url);
        if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
        const detail = parseHongPakDetail(res.body, room.url);
        if (room.fromCityWide && !isNearKKU(detail.lat ?? null, detail.lng ?? null, `${detail.address ?? ""} ${detail.name ?? ""}`)) {
          stats.itemsSkipped += 1;
          continue;
        }
        const record: RawDormRecord = {
          sourceName: "hongpak",
          sourceExternalId: room.path.split("/").pop() ?? room.path,
          sourceUrl: room.url,
          name: detail.name ?? room.path,
          zone: detail.zone || "รอบ มข.",
          address: detail.address ?? "",
          genderPolicy: detail.genderPolicy ?? "any",
          dormType: "private",
          priceMin: detail.priceMin ?? null,
          priceMax: detail.priceMax ?? null,
          monthlyEquivMin: null,
          waterRate: detail.waterRate ?? "",
          electricRate: detail.electricRate ?? "",
          deposit: detail.deposit ?? "",
          leaseMinMonths: detail.leaseMinMonths ?? null,
          phone: detail.phone ?? "",
          lineId: detail.lineId ?? "",
          lat: detail.lat ?? null,
          lng: detail.lng ?? null,
          imageUrl: detail.imageUrl ?? "",
          images: detail.images ?? [],
          amenities: detail.amenities ?? [],
          description: detail.description ?? "",
          extra: detail.extra ?? {},
          availabilityStatus: "unverified",
          availabilitySource: "",
          sourceUpdatedAt: detail.sourceUpdatedAt ?? null,
        };
        const r = upsert(ctx, record);
        bump(stats, r);
      } catch (err) {
        stats.itemsFailed += 1;
        const msg = `${room.path}: ${err instanceof Error ? err.message : err}`;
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
