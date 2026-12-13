// HongPak adapter — SSR HTML เท่านั้น
// List: /ที่พักรายเดือน/ม-ขอนแก่น/ + pagination /p-2/, /p-3/ (?page=2 ใช้ไม่ได้)
// Detail: div.phone a.call (tel:), line.me link, div.post_time (พ.ศ.), div.cost-fee .prop, a#sample-map
// หมายเหตุ: หน้าหอไม่มีสถานะห้องว่างของตัวเอง → availability ต้องเป็น 'unverified' เสมอ
import { load } from "cheerio";
import type { CrawlContext, CrawlStats, RawDormRecord } from "./types.js";
import { normalizeThaiPhone, parseThaiDate } from "./validators.js";

const LIST_URL = "https://www.hongpak.in.th/ที่พักรายเดือน/ม-ขอนแก่น/";

function pageUrl(page: number): string {
  return page <= 1 ? LIST_URL : `${LIST_URL}p-${page}/`;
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
  const waterRate = ($("div.cost-fee").text().match(/ค่าน้ำ[^฿]*?([\d,]+)\s*บาท/) ?? [])[1] ?? "";
  const electricRate = ($("div.cost-fee").text().match(/ค่าไฟ[^฿]*?([\d,]+)\s*บาท/) ?? [])[1] ?? "";
  const deposit = ($("div.cost-fee").text().match(/(?:มัดจำ|เงินประกัน)[^฿]*?([\d,]+)\s*บาท/) ?? [])[1] ?? "";
  const coords = extractCoords(html);
  const image = $("#photos-album img").first().attr("src") ?? $("meta[property=\"og:image\"]").attr("content") ?? "";
  const genderPolicy = /หญิง/.test(name) ? "female" : /ชาย/.test(name) ? "male" : "any";
  return {
    name,
    phone: phone ?? "",
    lineId,
    waterRate,
    electricRate,
    deposit,
    lat: coords.lat,
    lng: coords.lng,
    imageUrl: image,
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
    const rooms: HongPakListItem[] = [];
    let maxPage = 1;
    try {
      for (let page = 1; page <= 5; page++) {
        const res = await ctx.http.fetchText(pageUrl(page));
        if (res.status !== 200) break;
        const parsed = parseHongPakList(res.body);
        for (const r of parsed.rooms) {
          if (!rooms.some((x) => x.path === r.path)) rooms.push(r);
        }
        maxPage = Math.max(maxPage, parsed.maxPage);
        if (rooms.length >= ctx.limit || page >= maxPage) break;
        if (parsed.maxPage === 1 && page >= 1) break;
      }
    } catch (err) {
      stats.errorSummary = `discovery: ${err instanceof Error ? err.message : err}`;
    }
    stats.itemsDiscovered = rooms.length;
    ctx.log(`hongpak: discovered ${rooms.length} rooms (maxPage ${maxPage})`);

    for (const room of rooms.slice(0, ctx.limit)) {
      try {
        const res = await ctx.http.fetchText(room.url);
        if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
        const detail = parseHongPakDetail(res.body, room.url);
        const record: RawDormRecord = {
          sourceName: "hongpak",
          sourceExternalId: room.path.split("/").pop() ?? room.path,
          sourceUrl: room.url,
          name: detail.name ?? room.path,
          zone: "รอบ มข.",
          address: "",
          genderPolicy: detail.genderPolicy ?? "any",
          dormType: "private",
          priceMin: null,
          priceMax: null,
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
          amenities: [],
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
