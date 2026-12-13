// dorm.kku.ac.th adapter — หอ มข. (ส่วนกลาง + เครือข่าย) ทางการ
// /dorm-center/ → /dorm-1/../dorm-27/ (ค่าภาค ÷5 = รายเดือน) + /network-dorm/ (7 หอเครือข่าย)
import { load } from "cheerio";
import type { CrawlContext, CrawlStats, RawDormRecord } from "./types.js";
import { parseThaiDate } from "./validators.js";

const BASE = "https://dorm.kku.ac.th";

/** เก็บลิงก์ /dorm-N/ จากหน้า /dorm-center/ */
export function parseDormCenterLinks(html: string): string[] {
  const $ = load(html);
  const paths = new Set<string>();
  $("a[href*=\"/dorm-\"]").each((_, a) => {
    const href = $(a).attr("href") ?? "";
    const m = href.match(/\/dorm-(\d+)(?:-\d+)?\/?$/);
    if (m) paths.add(`/dorm-${m[1]}/`);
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
    .filter((t) => t.length >= 4 && t.length <= 80).slice(0, 12);
  return {
    name: $("h1").first().text().trim(),
    address: "123 ม.16 ถ.มิตรภาพ ต.ในเมือง อ.เมือง จ.ขอนแก่น 40002",
    genderPolicy,
    dormType: "kku_central",
    monthlyEquivMin: semesterFee ? Math.round(semesterFee / 5) : null,
    lat: null,
    lng: null,
    imageUrl: "",
    amenities,
    availabilityStatus: "unverified",
    availabilitySource: "",
    sourceUpdatedAt: null,
    ...(rooms ? { leaseMinMonths: null } : {}),
    ...(rooms ? {} : {}),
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
            genderPolicy: "female",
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
          await ctx.http.fetchText(`${BASE}${link}`); // ตรวจว่าหน้ายังมีอยู่ (สุภาพ)
          const name = `หอพัก มข. ${link.replace(/[^0-9]/g, "")}`;
          const record: RawDormRecord = {
            sourceName: "dormkku_official",
            sourceExternalId: `kku-${link.replace(/[^0-9]/g, "")}`,
            sourceUrl: `${BASE}${link}`,
            name: `${name} (หอพักส่วนกลาง มข.)`,
            zone: "ในมหาวิทยาลัย",
            address: "123 ม.16 ถ.มิตรภาพ ต.ในเมือง อ.เมือง จ.ขอนแก่น 40002",
            genderPolicy: /หญิง/.test(name) ? "female" : /ชาย/.test(name) ? "male" : "any",
            dormType: "kku_central",
            priceMin: null, priceMax: null, monthlyEquivMin: null,
            waterRate: "", electricRate: "", deposit: "", leaseMinMonths: null,
            // ห้ามใส่เบอร์ศูนย์กลาง 043202841 ที่นี่ — เบอร์กลางไม่ใช่ key เฉพาะหอ
            // (บั๊กจริงตอน smoke: phone-dedupe กลืน 5 หอส่วนกลางเป็นหอเดียว)
            phone: "", lineId: "", lat: null, lng: null, imageUrl: "", amenities: [],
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
