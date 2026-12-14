// RentHub adapter — __NEXT_DATA__ SSR เท่านั้น (robots.txt: Allow: / · ห้ามยิง GraphQL เปิดเบอร์)
// List: /อพาร์ทเม้นท์-ห้องพัก-หอพัก/ม-ขอนแก่น (/2, /3, /4) + /อพาร์ทเม้นท์-ห้องพัก-หอพัก/ขอนแก่น (กรองรัศมี 7 กม.)
// Detail SSR: __NEXT_DATA__.props.pageProps.listing (ราคา, พิกัด GPS, ค่าน้ำ/ไฟ/มัดจำ, เบอร์โทร, รูป HD, ตารางห้องว่าง)
import { load } from "cheerio";
import type { CrawlContext, CrawlStats, DormRoomInfo, RawDormRecord } from "./types.js";
import { normalizeThaiPhone } from "./validators.js";
import { inferZoneFromText, isNearKKU } from "./geoZone.js";

const ORIGIN = "https://www.renthub.in.th";
const KKU_LIST_URL = `${ORIGIN}/อพาร์ทเม้นท์-ห้องพัก-หอพัก/ม-ขอนแก่น`;
const KK_LIST_URL = `${ORIGIN}/อพาร์ทเม้นท์-ห้องพัก-หอพัก/ขอนแก่น`;
const CDN_BASE = "https://bcdn.renthub.in.th";

export interface RentHubNextListing {
  id: string;
  slug: string;
  name: string;
  road?: string | null;
  street?: string | null;
  subdistrict?: string | null;
  district?: string | null;
}

/** เก็บลิงก์หอจากหน้ารวม (legacy HTML helper สำหรับ offline fixture tests) */
export function parseRentHubList(html: string): { detailUrls: string[]; maxPage: number } {
  const $ = load(html);
  const urls = new Set<string>();
  $("a[href]").each((_, a) => {
    const href = $(a).attr("href") ?? "";
    if (/propertyhub|dashboard|ads/i.test(href)) return;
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

/** สถานะจากตารางประเภทห้อง (legacy HTML helper สำหรับ offline fixture tests) */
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

/** parse หน้ารวม → หาชื่อ/ราคาจากการ์ด (legacy helper) */
export function parseRentHubCardPrices(html: string): number[] {
  return (html.match(/฿\s*([\d,]{4,7})/g) ?? []).map((s) => Number(s.replace(/[^\d]/g, "")));
}

export function parseRentHubNames(html: string): string[] {
  const $ = load(html);
  const names: string[] = [];
  $("h2, h3, [class*=\"title\"]").each((_, el) => {
    const t = $(el).text().trim();
    if (t.length >= 6 && t.length <= 90 && /หอพัก|อพาร์ทเม้นท์|เรสซิเดนซ์/.test(t)) names.push(t);
  });
  return [...new Set(names)].slice(0, 50);
}

/** parse __NEXT_DATA__ จากหน้า list */
export function parseRentHubNextList(html: string): {
  listings: RentHubNextListing[];
  totalPages: number;
  totalCount: number;
} {
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return { listings: [], totalPages: 1, totalCount: 0 };
  try {
    const nd = JSON.parse(m[1]) as {
      props?: {
        pageProps?: {
          listings?: Array<Record<string, unknown>>;
          pagination?: { totalPages?: number; totalCount?: number };
        };
      };
    };
    const pp = nd.props?.pageProps;
    const raw = Array.isArray(pp?.listings) ? pp.listings : [];
    const listings: RentHubNextListing[] = [];
    for (const item of raw) {
      const id = String(item.id ?? "").trim();
      const slug = String(item.slug ?? "").trim();
      const name = String(item.name ?? "").trim();
      if (!id || !slug || !name) continue;
      listings.push({
        id,
        slug,
        name,
        road: typeof item.road === "string" ? item.road : null,
        street: typeof item.street === "string" ? item.street : null,
        subdistrict: typeof item.subdistrict === "string" ? item.subdistrict : null,
        district: typeof item.district === "string" ? item.district : null,
      });
    }
    return {
      listings,
      totalPages: Number(pp?.pagination?.totalPages ?? 1) || 1,
      totalCount: Number(pp?.pagination?.totalCount ?? listings.length) || listings.length,
    };
  } catch {
    return { listings: [], totalPages: 1, totalCount: 0 };
  }
}

function formatWaterFee(w: Record<string, unknown> | null | undefined): string {
  if (!w) return "";
  if (typeof w.unitPrice === "number" && w.unitPrice > 0) return `${w.unitPrice} บาท/หน่วย`;
  if (typeof w.perPersonPrice === "number" && w.perPersonPrice > 0) return `${w.perPersonPrice} บาท/คน/เดือน`;
  if (typeof w.perMonthPrice === "number" && w.perMonthPrice > 0) return `${w.perMonthPrice} บาท/เดือน`;
  return "";
}

function formatElectricFee(e: Record<string, unknown> | null | undefined): string {
  if (!e) return "";
  if (typeof e.unitPrice === "number" && e.unitPrice > 0) return `${e.unitPrice} บาท/หน่วย`;
  return "";
}

function formatDepositFee(d: Record<string, unknown> | null | undefined): string {
  if (!d) return "";
  if (typeof d.amount === "number" && d.amount > 0) return `${d.amount.toLocaleString("en-US")} บาท`;
  if (typeof d.month === "number" && d.month > 0) return `${d.month} เดือน`;
  return "";
}

const AMENITY_LABELS: Array<[string, string]> = [
  ["hasAir", "แอร์"],
  ["hasFan", "พัดลม"],
  ["hasTV", "ทีวี"],
  ["hasRefrigerator", "ตู้เย็น"],
  ["hasFurniture", "เฟอร์นิเจอร์"],
  ["hasInternet", "Wi-Fi"],
  ["hasWifi", "Wi-Fi"],
  ["hasParking", "ที่จอดรถ"],
  ["hasElevator", "ลิฟต์"],
  ["hasSecurity", "รปภ."],
  ["hasCCTV", "กล้องวงจรปิด"],
  ["hasKeyCardAccess", "คีย์การ์ด"],
  ["hasKeycard", "คีย์การ์ด"],
  ["hasFingerPrintAccess", "สแกนลายนิ้วมือ"],
  ["hasWaterHeater", "เครื่องทำน้ำอุ่น"],
  ["hasWashingMachine", "เครื่องซักผ้า"],
  ["hasFitness", "ฟิตเนส"],
  ["allowPet", "เลี้ยงสัตว์ได้"],
];

/** parse __NEXT_DATA__.props.pageProps.listing จากหน้า detail */
export function parseRentHubNextDetail(html: string): Partial<RawDormRecord> | null {
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return null;
  try {
    const nd = JSON.parse(m[1]) as {
      props?: { pageProps?: { listing?: Record<string, unknown> } };
    };
    const l = nd.props?.pageProps?.listing;
    if (!l || typeof l !== "object") return null;

    const name = String(l.name ?? "").trim();
    const address = [l.houseNumber, l.street, l.road, l.subdistrict, l.district, l.province]
      .filter((v): v is string => typeof v === "string" && v.trim() !== "")
      .join(" ");
    const zone = inferZoneFromText(`${address} ${name}`) || "รอบ มข.";

    const monthly = (l.price as Record<string, unknown> | undefined)?.monthly as
      | { minPrice?: number; maxPrice?: number }
      | undefined;
    const priceMin = typeof monthly?.minPrice === "number" && monthly.minPrice >= 500 ? monthly.minPrice : null;
    const priceMax = typeof monthly?.maxPrice === "number" && monthly.maxPrice >= 500 ? monthly.maxPrice : null;

    const loc = l.location as { lat?: number; lng?: number } | undefined;
    const lat = typeof loc?.lat === "number" && Number.isFinite(loc.lat) ? loc.lat : null;
    const lng = typeof loc?.lng === "number" && Number.isFinite(loc.lng) ? loc.lng : null;

    const cover = typeof l.coverPicture === "string" ? l.coverPicture.trim() : "";
    const imageUrl = cover ? (cover.startsWith("http") ? cover : `${CDN_BASE}${cover}`) : "";
    const images: string[] = imageUrl ? [imageUrl] : [];
    if (Array.isArray(l.pictures)) {
      for (const pic of l.pictures as Array<{ pictureUrl?: string }>) {
        const pu = typeof pic?.pictureUrl === "string" ? pic.pictureUrl.trim() : "";
        if (!pu) continue;
        const full = pu.startsWith("http") ? pu : `${CDN_BASE}${pu}`;
        if (!images.includes(full) && images.length < 12) images.push(full);
      }
    }
    const description = String(l.description ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 1000);

    let phone = "";
    let lineId = "";
    const contacts = Array.isArray(l.contactInformation) ? (l.contactInformation as Array<Record<string, unknown>>) : [];
    for (const c of contacts) {
      if (!lineId && typeof c.lineId === "string" && c.lineId.trim()) {
        lineId = c.lineId.trim();
      }
      if (!phone && Array.isArray(c.phone)) {
        for (const p of c.phone as Array<{ phoneNumber?: string }>) {
          const rawP = String(p?.phoneNumber ?? "");
          if (!rawP || /x/i.test(rawP)) continue;
          const norm = normalizeThaiPhone(rawP);
          if (norm) {
            phone = norm;
            break;
          }
        }
      }
    }

    const fee = l.fee as Record<string, Record<string, unknown>> | undefined;
    const waterRate = formatWaterFee(fee?.water);
    const electricRate = formatElectricFee(fee?.electric);
    const deposit = formatDepositFee(fee?.deposit);

    const amObj = (l.amenities ?? {}) as Record<string, unknown>;
    const amenities = AMENITY_LABELS.filter(([key]) => amObj[key] === true).map(([, label]) => label);

    const extra: Record<string, string> = {};
    if (amObj.allowSmoking === true) extra["สูบบุหรี่ในห้อง"] = "อนุญาต";
    else if (amObj.allowSmoking === false) extra["สูบบุหรี่ในห้อง"] = "ไม่อนุญาต";
    if (amObj.allowPet === true) extra["เลี้ยงสัตว์"] = "อนุญาต";
    else if (amObj.allowPet === false) extra["เลี้ยงสัตว์"] = "ไม่อนุญาต";

    if (fee?.service?.type === "INCLUDED") extra["ค่าส่วนกลาง"] = "รวมในค่าเช่า";
    else if (typeof fee?.service?.price === "number" && (fee.service.price as number) > 0) {
      extra["ค่าส่วนกลาง"] = `${Number(fee.service.price).toLocaleString("en-US")} บาท/เดือน`;
    }
    if (fee?.internet?.type === "INCLUDED") extra["ค่าอินเทอร์เน็ต"] = "ฟรี";
    else if (typeof fee?.internet?.price === "number" && (fee.internet.price as number) > 0) {
      extra["ค่าอินเทอร์เน็ต"] = `${Number(fee.internet.price).toLocaleString("en-US")} บาท/เดือน`;
    }
    if (typeof fee?.advancePayment?.amount === "number" && (fee.advancePayment.amount as number) > 0) {
      extra["จ่ายล่วงหน้า"] = `${Number(fee.advancePayment.amount).toLocaleString("en-US")} บาท`;
    } else if (typeof fee?.advancePayment?.month === "number" && (fee.advancePayment.month as number) > 0) {
      extra["จ่ายล่วงหน้า"] = `${fee.advancePayment.month} เดือน`;
    }

    const dailyP = (l.price as Record<string, unknown> | undefined)?.daily as
      | { minPrice?: number; maxPrice?: number }
      | undefined;
    if (typeof dailyP?.minPrice === "number" && dailyP.minPrice > 0) {
      const dMax = typeof dailyP.maxPrice === "number" && dailyP.maxPrice > dailyP.minPrice ? dailyP.maxPrice : null;
      extra["ราคารายวัน"] = dMax ? `${dailyP.minPrice.toLocaleString("en-US")}–${dMax.toLocaleString("en-US")} บาท/วัน` : `${dailyP.minPrice.toLocaleString("en-US")} บาท/วัน`;
    }
    const shortTerm = (l.price as Record<string, unknown> | undefined)?.shortTerm as { shortContract?: boolean } | undefined;
    if (shortTerm?.shortContract === true) extra["สัญญาระยะสั้น"] = "รับสัญญาระยะสั้น";
    const rev = l.review as { totalCount?: number; score?: number } | undefined;
    if (typeof rev?.totalCount === "number" && rev.totalCount > 0 && typeof rev?.score === "number" && rev.score > 0) {
      extra["คะแนนรีวิว"] = `${rev.score}/5 (${rev.totalCount} รีวิว)`;
    }

    let availabilityStatus: "vacant" | "full" | "unverified" = "unverified";
    let availabilitySource = "";
    const roomsOut: DormRoomInfo[] = [];
    if (Array.isArray(l.rooms) && l.rooms.length > 0) {
      const rooms = l.rooms as Array<{
        roomName?: string;
        roomType?: string;
        minSize?: number | null;
        maxSize?: number | null;
        availability?: boolean;
        price?: { monthly?: { minPrice?: number; maxPrice?: number }; daily?: { minPrice?: number; maxPrice?: number } };
      }>;
      const hasBool = rooms.some((r) => typeof r.availability === "boolean");
      if (hasBool) {
        availabilityStatus = rooms.some((r) => r.availability === true) ? "vacant" : "full";
        availabilitySource = "renthub-room-table";
      }
      for (const rm of rooms) {
        const rName = (rm.roomName || rm.roomType || "").trim();
        if (!rName) continue;
        const sizeSqm =
          typeof rm.minSize === "number" && rm.minSize > 0
            ? rm.maxSize && rm.maxSize !== rm.minSize
              ? `${rm.minSize}–${rm.maxSize} ตร.ม.`
              : `${rm.minSize} ตร.ม.`
            : undefined;
        const mMin = rm.price?.monthly?.minPrice;
        const mMax = rm.price?.monthly?.maxPrice;
        const monthlyPrice =
          typeof mMin === "number" && mMin > 0
            ? mMax && mMax > mMin
              ? `${mMin.toLocaleString("en-US")}–${mMax.toLocaleString("en-US")} บาท`
              : `${mMin.toLocaleString("en-US")} บาท`
            : undefined;
        const dMin = rm.price?.daily?.minPrice;
        const dailyPrice = typeof dMin === "number" && dMin > 0 ? `${dMin.toLocaleString("en-US")} บาท` : undefined;
        roomsOut.push({
          name: rName,
          sizeSqm,
          monthlyPrice,
          dailyPrice,
          availability: rm.availability === true ? "vacant" : rm.availability === false ? "full" : "unverified",
        });
      }
    }

    const updatedRaw = String(l.refreshedAt ?? l.updatedAt ?? "");
    const sourceUpdatedAt = /^\d{4}-\d{2}-\d{2}/.test(updatedRaw) ? updatedRaw.slice(0, 10) : null;

    return {
      name,
      zone,
      address,
      priceMin,
      priceMax,
      lat,
      lng,
      imageUrl,
      images,
      description,
      phone,
      lineId,
      waterRate,
      electricRate,
      deposit,
      amenities: [...new Set(amenities)],
      extra,
      rooms: roomsOut,
      availabilityStatus,
      availabilitySource,
      sourceUpdatedAt,
    };
  } catch {
    return null;
  }
}

export const renthubAdapter = {
  name: "renthub" as const,
  async run(ctx: CrawlContext): Promise<CrawlStats> {
    const stats: CrawlStats = {
      sourceName: "renthub",
      itemsDiscovered: 0,
      itemsNew: 0,
      itemsUpdated: 0,
      itemsSkipped: 0,
      itemsFailed: 0,
      errorSummary: "",
    };

    const byId = new Map<string, RentHubNextListing & { fromCityWide: boolean }>();

    const collectFromBase = async (baseUrl: string, fromCityWide: boolean, maxPagesCap: number) => {
      let totalPages = 1;
      for (let page = 1; page <= maxPagesCap; page++) {
        const url = page === 1 ? baseUrl : `${baseUrl}/${page}`;
        const res = await ctx.http.fetchText(url);
        if (res.status !== 200) break;
        const parsed = parseRentHubNextList(res.body);
        totalPages = Math.min(parsed.totalPages, maxPagesCap);
        for (const item of parsed.listings) {
          if (fromCityWide) {
            const preText = [item.name, item.road, item.street, item.subdistrict, item.district]
              .filter(Boolean)
              .join(" ");
            if (!isNearKKU(null, null, preText)) continue;
          }
          if (!byId.has(item.id)) {
            byId.set(item.id, { ...item, fromCityWide });
          }
        }
        if (page >= totalPages || byId.size >= ctx.limit) break;
      }
    };

    try {
      await collectFromBase(KKU_LIST_URL, false, 6);
      if (byId.size < ctx.limit) {
        await collectFromBase(KK_LIST_URL, true, 10);
      }
    } catch (err) {
      stats.errorSummary = `discovery: ${err instanceof Error ? err.message : err}`;
    }

    const targets = [...byId.values()].slice(0, ctx.limit);
    stats.itemsDiscovered = targets.length;
    ctx.log(`renthub: discovered ${targets.length} KKU-area listings`);

    for (const item of targets) {
      try {
        const detailUrl = new URL(`/${item.slug}`, ORIGIN).href;
        const res = await ctx.http.fetchText(detailUrl);
        if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
        const detail = parseRentHubNextDetail(res.body);
        if (!detail || !detail.name) throw new Error("ไม่พบ __NEXT_DATA__.listing");

        if (item.fromCityWide && !isNearKKU(detail.lat ?? null, detail.lng ?? null, `${detail.address ?? ""} ${detail.name}`)) {
          stats.itemsSkipped += 1;
          continue;
        }

        const genderPolicy = /หญิง/.test(detail.name) ? "female" : /ชาย/.test(detail.name) ? "male" : "any";
        const record: RawDormRecord = {
          sourceName: "renthub",
          sourceExternalId: item.id,
          sourceUrl: detailUrl,
          name: detail.name,
          zone: detail.zone ?? "รอบ มข.",
          address: detail.address ?? "",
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
          rooms: detail.rooms ?? [],
          availabilityStatus: detail.availabilityStatus ?? "unverified",
          availabilitySource: detail.availabilitySource ?? "",
          sourceUpdatedAt: detail.sourceUpdatedAt ?? null,
        };
        const r = upsert(ctx, record);
        bump(stats, r);
      } catch (err) {
        stats.itemsFailed += 1;
        const msg = `${item.slug}: ${err instanceof Error ? err.message : err}`;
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
