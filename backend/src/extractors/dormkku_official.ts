// dorm.kku.ac.th adapter — หอ มข. (ส่วนกลาง + เครือข่าย) ทางการ
// /dorm-center/ → /dorm-1/../dorm-27/ (ค่าภาค ÷5 = รายเดือน) + /network-dorm/ (7 หอเครือข่าย)
import { load } from "cheerio";
import type { CrawlContext, CrawlStats, RawDormRecord } from "./types.js";
import { parseThaiDate } from "./validators.js";
import { isPlaceholderImage } from "./geoZone.js";

const BASE = "https://dorm.kku.ac.th";

/** เก็บลิงก์ /dorm-N/ จากหน้า /dorm-center/ */
export function parseDormCenterLinks(html: string): string[] {
  const $ = load(html);
  const paths = new Set<string>();
  $("a[href*=\"/dorm-\"]").each((_, a) => {
    const href = $(a).attr("href") ?? "";
    const m = href.match(/(\/dorm-\d+(?:-\d+)?)\/?$/);
    if (m) paths.add(`${m[1]}/`);
  });
  return [...paths];
}

/** parse หน้ารายหอ มข.: จำนวนห้อง / คนต่อห้อง / ค่าธรรมเนียมรายภาค / สิ่งอำนวยความสะดวก */
export function parseDormKkuDetail(html: string): Partial<RawDormRecord> {
  const $ = load(html);
  const text = $("body").text().replace(/\s+/g, " ");
  const rooms = Number(text.match(/จำนวน\s*([\d,]+)\s*ห้อง/)?.[1]?.replace(/,/g, "") ?? 0);
  const perRoom = Number(text.match(/ห้องละ\s*(\d+)\s*คน/)?.[1] ?? 0);
  const feeMatch = text.match(/คนละ\s*([\d,]+)\s*บาtl?\s*ท?\s*บาท|คนละ\s*([\d,]+)\s*บาท/);
  const semesterFeeRaw = feeMatch?.[1] ?? feeMatch?.[2] ?? null;
  const semesterFee = semesterFeeRaw ? Number(semesterFeeRaw.replace(/,/g, "")) : null;
  const genderPolicy = /หญิง/.test($("h1").first().text()) ? "female"
    : /ชาย/.test($("h1").first().text()) ? "male" : "any";
  const amenities = $("ul li, ol li").map((_, el) => $(el).text().trim()).get()
    // กรองเมนู nav ของเว็บที่โดน ul li ด้วย (บั๊กจริงจากหน้า dorm-1: "หน้าแรก/โครงสร้างหน่วยงาน/บุคลากร")
    .filter((t) => {
      if (t.length < 4 || t.length > 80) return false;
      if (/^(หน้าแรก|โครงสร้างหน่วยงาน|บุคลากร|ติดต่อเรา|ข่าวประชาสัมพันธ์|ดาวน์โหลด|หน้าหลัก|sitemap)$/i.test(t)) return false;
      return true;
    })
    .slice(0, 12);
  const images: string[] = [];
  $("img[src]").each((_, el) => {
    const src = ($(el).attr("src") ?? "").trim();
    if (!/\/uploads\//.test(src) || isPlaceholderImage(src)) return;
    if (!images.includes(src) && images.length < 12) images.push(src);
  });
  const hasIncludedUtil = /รวมค่าไฟฟ้าและน้ำประปา|รวมค่าน้ำ/.test(text);
  const extra: Record<string, string> = {};
  if (rooms > 0) extra["จำนวนห้อง"] = `${rooms} ห้อง`;
  if (perRoom > 0) extra["จำนวนผู้พัก"] = `ห้องละ ${perRoom} คน`;

  return {
    name: $("h1").first().text().trim(),
    address: "123 ม.16 ถ.มิตรภาพ ต.ในเมือง อ.เมือง จ.ขอนแก่น 40002",
    genderPolicy,
    dormType: "kku_central",
    monthlyEquivMin: semesterFee ? Math.round(semesterFee / 5) : null,
    waterRate: hasIncludedUtil ? "รวมในค่าหอพัก" : "",
    electricRate: hasIncludedUtil ? "รวมในค่าหอพัก" : "",
    lat: null,
    lng: null,
    imageUrl: images[0] ?? "",
    images,
    amenities,
    extra,
    availabilityStatus: "unverified",
    availabilitySource: "",
    sourceUpdatedAt: null,
  };
}

/** parse หน้า /network-dorm/ → รายชื่อหอเครือข่าย (มข. คัดคุณภาพแล้ว)
 *  หมายเหตุ: .text() ของ cheerio ต่อกันไม่มี newline — ตัดรายการด้วยรูปแบบ "N. " แทน ^ */
export function parseNetworkDormNames(html: string): string[] {
  const text = load(html)("body").text().replace(/\s+/g, " ");
  const listStart = text.indexOf("ประกอบด้วย");
  const source = listStart >= 0 ? text.slice(listStart) : text;
  const names: string[] = [];
  // รายการสุดท้าย (7.) ไม่มี "8." ปิดท้าย — ตัวช่วยตัดคือ "หอพัก" ตัวถัดไปในบรรทัดติดต่อ
  for (const m of source.matchAll(/\d+\.\s*(หอพัก[^0-9]{2,60}?)(?=\s*\d+\.|หอพัก|$)/g)) {
    const name = m[1].trim();
    if (/หอพัก|อพาร์ทเมน/.test(name) && name.length <= 60) names.push(name);
  }
  return [...new Set(names)];
}

export const dormkkuOfficialAdapter = {
  name: "dormkku_official" as const,
  async run(ctx: CrawlContext): Promise<CrawlStats> {
    const stats: CrawlStats = {
      sourceName: "dormkku_official",
      itemsDiscovered: 0, itemsNew: 0, itemsUpdated: 0, itemsSkipped: 0, itemsFailed: 0,
      errorSummary: "",
    };
    // 1) หอเครือข่าย (มข. คัดคุณภาพแล้ว — ราคารายเดือนชัดเจน)
    try {
      const res = await ctx.http.fetchText(`${BASE}/network-dorm/`);
      if (res.status === 200) {
        const names = parseNetworkDormNames(res.body);
        const prices = [...res.body.matchAll(/([\d,]{4,6})\s*บาท\/(?:ห้อง|เดือน)/g)].map((m) => Number(m[1].replace(/,/g, "")));
        stats.itemsDiscovered += names.length;
        for (const name of names.slice(0, ctx.limit)) {
          const record: RawDormRecord = {
            sourceName: "dormkku_official",
            sourceExternalId: `net-${normalizeNameId(name)}`,
            sourceUrl: `${BASE}/network-dorm/`,
            name,
            zone: "รอบ มข. (หอเครือข่าย มข.)",
            address: "",
            genderPolicy: /หญิง/.test(name) ? "female" : /ชาย/.test(name) ? "male" : "any",
            dormType: "kku_network",
            priceMin: prices.length ? Math.min(...prices) : null,
            priceMax: prices.length ? Math.max(...prices) : null,
            monthlyEquivMin: null,
            waterRate: "", electricRate: "", deposit: "", leaseMinMonths: null,
            phone: "", lineId: "", lat: null, lng: null, imageUrl: "", amenities: [],
            availabilityStatus: "unverified", availabilitySource: "", sourceUpdatedAt: null,
          };
          const r = upsert(ctx, record);
          bump(stats, r);
        }
      }
    } catch (err) {
      stats.itemsFailed += 1;
      stats.errorSummary = `network-dorm: ${err instanceof Error ? err.message : err}`;
    }

    // 2) หอส่วนกลาง (ดึงรายหอ — 25 หน้า, สุภาพ 2.5s ต่อหน้า)
    try {
      const res = await ctx.http.fetchText(`${BASE}/dorm-center/`);
      if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
      const links = parseDormCenterLinks(res.body);
      stats.itemsDiscovered += links.length;
      for (const link of links.slice(0, Math.min(ctx.limit, 25))) {
        try {
          // อ่านหน้าจริงแล้ว parse จริง (แก้ค้าง: เดิม fetch แล้วทิ้งเนื้อหา ใช้ชื่อ generic "หอพัก มข. N")
          const detailRes = await ctx.http.fetchText(`${BASE}${link}`);
          if (detailRes.status !== 200) throw new Error(`HTTP ${detailRes.status}`);
          const parsed = parseDormKkuDetail(detailRes.body);
          const num = link.match(/\/dorm-(\d+)/)?.[1] ?? link.replace(/[^0-9]/g, "");
          const name = parsed.name || `หอพัก มข. ${num}`;
          const record: RawDormRecord = {
            sourceName: "dormkku_official",
            sourceExternalId: `kku-${num}`,
            sourceUrl: `${BASE}${link}`,
            name,
            zone: "ในมหาวิทยาลัย",
            address: parsed.address ?? "123 ม.16 ถ.มิตรภาพ ต.ในเมือง อ.เมือง จ.ขอนแก่น 40002",
            genderPolicy: parsed.genderPolicy ?? "any",
            dormType: "kku_central",
            priceMin: null,
            priceMax: null,
            monthlyEquivMin: parsed.monthlyEquivMin ?? null,
            waterRate: parsed.waterRate ?? "", electricRate: parsed.electricRate ?? "", deposit: "",
            leaseMinMonths: null,
            // ห้ามใส่เบอร์ศูนย์กลาง 043202841 — เบอร์กลางไม่ใช่ key เฉพาะหอ
            // (บั๊กจริงตอน smoke: phone-dedupe กลืน 5 หอส่วนกลางเป็นหอเดียว)
            phone: "", lineId: "", lat: parsed.lat ?? null, lng: parsed.lng ?? null,
            imageUrl: parsed.imageUrl ?? "",
            images: parsed.images ?? [],
            amenities: parsed.amenities ?? [],
            extra: parsed.extra ?? {},
            availabilityStatus: "unverified", availabilitySource: "", sourceUpdatedAt: null,
          };
          const r = upsert(ctx, record);
          bump(stats, r);
        } catch (err) {
          stats.itemsFailed += 1;
          stats.errorSummary = stats.errorSummary
            ? `${stats.errorSummary}; ${link}: ${err instanceof Error ? err.message : err}`
            : `${link}: ${err instanceof Error ? err.message : err}`;
        }
      }
    } catch (err) {
      stats.errorSummary = stats.errorSummary
        ? `${stats.errorSummary}; ${err instanceof Error ? err.message : err}`
        : String(err);
    }
    return stats;
  },
};

function normalizeNameId(name: string): string {
  return name.replace(/\s+/g, "-").slice(0, 40);
}

import { upsertExtractedDorm } from "./dedupe.js";
function upsert(ctx: CrawlContext, record: RawDormRecord) {
  return upsertExtractedDorm(ctx.db, record, { force: ctx.force });
}
function bump(stats: CrawlStats, r: { status: string }): void {
  if (r.status === "new") stats.itemsNew += 1;
  else if (r.status === "updated") stats.itemsUpdated += 1;
  else stats.itemsSkipped += 1;
}
