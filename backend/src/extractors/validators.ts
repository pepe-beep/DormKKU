// DormKKU Extractor Validators (Phase 2)
// ตัวตรวจ/แปลงข้อมูลกลาง: เบอร์โทรไทย, วันที่ไทย (พ.ศ.), freshness, content hash, dedupe helpers
import { createHash } from "node:crypto";
import type { FreshnessTier, RawDormRecord } from "./types.js";

/** เบอร์โฆษณา/เบอร์ปลอมที่พบในหน้าเว็บต้นทาง — ห้ามเก็บเด็ดขาด (บั๊กเดิม 13 ธ.ค. 2569) */
const PHONE_BLOCKLIST = new Set(["0646954719"]);

/**
 * normalize เบอร์โทรไทย: ลบอักขระแปลกปลอม, +66 → 0
 * รับเฉพาะมือถือ ^0[689]\d{8}$ หรือขอนแก่นบ้าน ^043\d{6}$
 * ปฏิเสธเบอร์ปลอมจากบั๊กเดิม: '00101-4001', '0157962390' และ blocklist โฆษณา
 * คืน null เมื่อไม่ผ่าน
 */
export function normalizeThaiPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let digits = String(raw).replace(/[^0-9+]/g, "");
  if (digits.startsWith("+66")) {
    digits = "0" + digits.slice(3);
  } else if (digits.startsWith("66") && digits.length >= 10) {
    digits = "0" + digits.slice(2);
  }
  if (!/^0\d+$/.test(digits)) return null;
  const isMobile = /^0[689]\d{8}$/.test(digits);
  const isKkuLandline = /^043\d{6}$/.test(digits);
  if (!isMobile && !isKkuLandline) return null;
  if (PHONE_BLOCKLIST.has(digits)) return null;
  return digits;
}

const THAI_MONTHS: Record<string, number> = {
  "มกราคม": 1, "มค": 1,
  "กุมภาพันธ์": 2, "กพ": 2,
  "มีนาคม": 3, "มีค": 3,
  "เมษายน": 4, "เมย": 4,
  "พฤษภาคม": 5, "พค": 5,
  "มิถุนายน": 6, "มิย": 6,
  "กรกฎาคม": 7, "กค": 7,
  "สิงหาคม": 8, "สค": 8,
  "กันยายน": 9, "กย": 9,
  "ตุลาคม": 10, "ตค": 10,
  "พฤศจิกายน": 11, "พย": 11,
  "ธันวาคม": 12, "ธค": 12,
};

function pad(n: number, width = 2): string {
  return String(n).padStart(width, "0");
}

function formatIso(d: Date, withTime: boolean): string {
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return withTime
    ? `${date}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
    : date;
}

function addDays(base: Date, days: number): Date {
  const d = new Date(base.getTime());
  d.setDate(d.getDate() + days);
  return d;
}

/**
 * แปลงวันที่จากแหล่งต้นทางเป็น ISO
 * รองรับ: 'วันนี้', 'เมื่อวาน', 'N วันที่แล้ว/ก่อน', 'N สัปดาห์ที่แล้ว', 'N เดือนที่แล้ว',
 * 'DD/MM/YYYY HH:MM', 'DD ม.ค. 69' (พ.ศ. 2 หลัก), '15 พ.ค. 2568' (พ.ศ. 4 หลัก), 'DD เมษายน YYYY'
 * คืน 'YYYY-MM-DD' หรือ 'YYYY-MM-DDTHH:MM:00' หรือ null
 */
export function parseThaiDate(
  raw: string | null | undefined,
  now: Date = new Date()
): string | null {
  if (!raw) return null;
  const text = String(raw).trim();
  if (!text) return null;

  // คำสัมพัทธ์
  if (/วันนี้/.test(text)) return formatIso(now, false);
  if (/เมื่อวาน/.test(text)) return formatIso(addDays(now, -1), false);
  const relDays = text.match(/(\d+)\s*วัน(?:ที่แล้ว|ก่อน)/);
  if (relDays) return formatIso(addDays(now, -Number(relDays[1])), false);
  const relWeeks = text.match(/(\d+)\s*สัปดาห์/);
  if (relWeeks) return formatIso(addDays(now, -7 * Number(relWeeks[1])), false);
  const relMonths = text.match(/(\d+)\s*เดือน/);
  if (relMonths) {
    const d = new Date(now.getTime());
    d.setMonth(d.getMonth() - Number(relMonths[1]));
    return formatIso(d, false);
  }

  // DD/MM/YYYY [HH:MM]
  const slash = text.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (slash) {
    const day = Number(slash[1]);
    const month = Number(slash[2]);
    let year = Number(slash[3]);
    if (year < 100) year += 2500;
    if (year > 2400) year -= 543;
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    const withTime = slash[4] !== undefined;
    const d = new Date(year, month - 1, day);
    if (withTime) d.setHours(Number(slash[4]), Number(slash[5]), 0, 0);
    return formatIso(d, withTime);
  }

  // 'DD ม.ค. 69' / '15 พ.ค. 2568' / '1 เมษายน 2567' [HH:MM]
  const named = text.match(
    /(\d{1,2})\s+([ก-๙\.]+)\s*(\d{2,4})?(?:\s+(\d{1,2}):(\d{2}))?/
  );
  if (named) {
    const monthKey = named[2].replace(/\./g, "").trim();
    const month = THAI_MONTHS[monthKey];
    if (!month) return null;
    const day = Number(named[1]);
    const nowYear = now.getFullYear();
    let year = named[3] ? Number(named[3]) : nowYear + 543 - 2500 + 2500; // ขาดปี → ปีปัจจุบัน (พ.ศ.)
    if (named[3] === undefined) year = nowYear;
    else if (year < 100) year += 2500;
    if (year > 2400) year -= 543;
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    const withTime = named[4] !== undefined;
    const d = new Date(year, month - 1, day);
    if (withTime) d.setHours(Number(named[4]), Number(named[5]), 0, 0);
    return formatIso(d, withTime);
  }

  // ISO ล้วน ๆ
  const iso = text.match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2})?))?/);
  if (iso) return withTime2(iso[1], iso[2]);

  return null;
}

function withTime2(date: string, time: string | undefined): string {
  return time ? `${date}T${time}${time.length === 5 ? ":00" : ""}` : date;
}

/**
 * ความสดของข้อมูลจากวันที่ ISO
 * <= 14 วัน → 'fresh_14d', <= 180 วัน → 'recent_6m', > 180 วัน หรือ null → 'stale_6m'
 */
export function computeFreshnessTier(
  isoDate: string | null | undefined,
  now: Date = new Date()
): FreshnessTier {
  if (!isoDate) return "stale_6m";
  const t = new Date(isoDate).getTime();
  if (Number.isNaN(t)) return "stale_6m";
  const days = (now.getTime() - t) / 86_400_000;
  if (days <= 14) return "fresh_14d";
  if (days <= 180) return "recent_6m";
  return "stale_6m";
}

/** SHA1 ของ canonical fields ที่ใช้ตรวจหอใหม่/ราคาเปลี่ยน */
export function computeContentHash(
  record: Partial<RawDormRecord>
): string {
  const canonical = {
    name: record.name ?? "",
    zone: record.zone ?? "",
    address: record.address ?? "",
    priceMin: record.priceMin ?? null,
    priceMax: record.priceMax ?? null,
    monthlyEquivMin: record.monthlyEquivMin ?? null,
    waterRate: record.waterRate ?? "",
    electricRate: record.electricRate ?? "",
    deposit: record.deposit ?? "",
    leaseMinMonths: record.leaseMinMonths ?? null,
    phone: record.phone ?? "",
    lineId: record.lineId ?? "",
    lat: record.lat ?? null,
    lng: record.lng ?? null,
    imageUrl: record.imageUrl ?? "",
    amenities: [...(record.amenities ?? [])].sort(),
    availabilityStatus: record.availabilityStatus ?? "unverified",
    availabilitySource: record.availabilitySource ?? "",
    sourceUpdatedAt: record.sourceUpdatedAt ?? null,
  };
  return createHash("sha1")
    .update(JSON.stringify(canonical))
    .digest("hex");
}

/** normalize ชื่อหอ: ตัดคำซ้ำซ้อน (หอพัก/อพาร์ทเม้นท์/แมนชั่น…) ก่อน แล้วค่อยลดวรรณยุกต์ — สลับลำดับไม่ได้! */
export function normalizeDormName(name: string): string {
  const removed = name.toLowerCase().replace(
    /(หอพัก|อพาร์ทเม้นท์|อพาร์ทเมนท์|อพาร์ทเมน|apartment|residence|เรสซิเดนซ์|เรสซิเด้นท์|แมนชั่น|แมนชัน|แมนชั่น|มานชั่น|เพลส|เพลซ|place)/g,
    " "
  );
  const stripped = stripTone(removed);
  return stripped.replace(/[^ก-๙a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

function stripTone(s: string): string {
  return s.replace(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g, "");
}

/** ระยะทาง Haversine เป็นกิโลเมตร */
export function haversineKm(
  lat1: number, lng1: number, lat2: number, lng2: number
): number {
  const R = 6371;
  const rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** ความคล้าย 0..1 (1 = เหมือนทุกตัวอักษร) จาก Levenshtein */
export function stringSimilarity(a: string, b: string): number {
  const max = Math.max(a.length, b.length, 1);
  return 1 - levenshtein(a, b) / max;
}

function levenshtein(a: string, b: string): number {
  const m = a.length, n = b.length;
  if (!m || !n) return m + n;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  let cur = new Array<number>(n + 1);
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
    [prev, cur] = [cur, prev];
  }
  return prev[n];
}
