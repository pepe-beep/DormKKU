// DormKKU Smart Search (Phase 4)
// ค้นหาอัจฉริยะขั้นต่ำที่พอ (ไม่ใช้ AI ตามหลักอาจารย์):
//  1) แลนด์มาร์กพิกัดจริง + คาราโอเกะไทย–อังกฤษ + Levenshtein ทนสะกดผิด
//  2) งบเทียบยุติธรรม: COALESCE(monthly_equiv_min, price_min) ให้หอใน มข. ชนะหอนอกได้
//  3) scoring = ความตรงคำค้น + freshness_tier + ระยะทาง (Haversine)
// ความปลอดภัย: ค่าทุกตัวผ่าน prepared statement params — ไม่ประกอบ SQL จาก user input
import type { DatabaseSync } from "node:sqlite";
import { haversineKm } from "../extractors/validators.js";
import {
  applyKaraoke,
  findLandmark,
  normalizeSearchText,
  type Landmark,
} from "./landmarks.js";

export type SortMode = "relevance" | "price_asc" | "price_desc" | "distance" | "freshness";

export interface SmartSearchParams {
  q?: string;
  minPrice?: number;
  maxPrice?: number;
  zone?: string;
  gender?: string;
  dormType?: string;
  freshness?: string;
  lat?: number;
  lng?: number;
  landmark?: string;
  maxDistKm?: number;
  amenities?: string[];
  maxElectric?: number;
  maxWater?: number;
  sort?: SortMode;
  limit?: number;
  offset?: number;
}

export interface DormSearchRow {
  id: string;
  name: string;
  zone: string;
  gender_policy: string;
  dorm_type: string;
  price_min: number | null;
  price_max: number | null;
  monthly_equiv_min: number | null;
  water_rate: string;
  electric_rate: string;
  phone: string;
  line_id: string;
  lat: number | null;
  lng: number | null;
  image_url: string;
  amenities_json: string;
  availability_status: string;
  availability_source: string;
  freshness_tier: string;
  last_source_updated_at: string | null;
  updated_at: string;
}

export interface SmartSearchResult extends DormSearchRow {
  /** ราคาเทียบเท่ารายเดือน (หอใน มข. ใช้ monthly_equiv_min) */
  effectivePrice: number | null;
  /** กม. จากแลนด์มาร์ก/GPS — null เมื่อหอไม่มีพิกัด */
  distKm: number | null;
  /** ชื่อแลนด์มาร์กที่ใช้เป็นจุดอ้างอิง (ถ้ามี) */
  matchedLandmark: string | null;
  /** คะแนนรวม 0..1 */
  score: number;
  /** คำค้นตรงกับชื่อ/โซน/สิ่งอำนวยความสะดวกหรือไม่ (internal — ใช้กรองผลไม่เกี่ยว) */
  matchedText: boolean;
}

export interface SmartSearchResponse {
  results: SmartSearchResult[];
  total: number;
  /** แลนด์มาร์กที่ resolve ได้จาก q/landmark */
  landmark: { key: string; name: string; lat: number; lng: number } | null;
  tookMs: number;
}

const MAX_SCAN = 2000; // เพดานแถวที่โหลดมา scoring ใน JS (รองรับ 820+ หอครบทุกแห่ง)

const CANONICAL_AMENITIES = [
  "แอร์",
  "พัดลม",
  "ทีวี",
  "ตู้เย็น",
  "เฟอร์นิเจอร์",
  "กล้องวงจรปิด",
  "เครื่องทำน้ำอุ่น",
  "ไวไฟ",
  "ที่จอดรถ",
  "ลิฟต์",
  "คีย์การ์ด",
  "เครื่องซักผ้า",
  "ฟิตเนส",
  "รปภ",
].map((a) => normalizeSearchText(a));

function parseRateNumber(rate: string): number | null {
  const m = rate.match(/(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

function extractUtilityIntent(q: string): {
  cleanedQ: string;
  maxElectric?: number;
  maxWater?: number;
  waterFlat: boolean;
} {
  let cleanedQ = q;
  let maxElectric: number | undefined;
  let maxWater: number | undefined;
  let waterFlat = false;

  cleanedQ = cleanedQ.replace(
    /(?<![ก-๙])(?:ค่า)?ไฟ\s*(?:ไม่เกิน|<=|≤|ไม่ถึง|หน่วยละ)?\s*(\d+(?:\.\d+)?)\s*(?:บาท(?:\/หน่วย)?)?/g,
    (_, num) => {
      const n = Number(num);
      if (Number.isFinite(n) && n > 0 && n <= 50) maxElectric = n;
      return " ";
    }
  );

  cleanedQ = cleanedQ.replace(
    /(?:ค่า)?น้ำ\s*(?:ไม่เกิน|<=|≤|ไม่ถึง|หน่วยละ|เหมา)?\s*(\d+(?:\.\d+)?)\s*(?:บาท(?:\/(?:หน่วย|คน\/เดือน|เดือน))?)?/g,
    (_, num) => {
      const n = Number(num);
      if (Number.isFinite(n) && n > 0 && n <= 1000) maxWater = n;
      return " ";
    }
  );

  if (/ค่าน้ำเหมา|น้ำเหมา|เหมาจ่าย/.test(cleanedQ)) {
    waterFlat = true;
    cleanedQ = cleanedQ.replace(/ค่าน้ำเหมา|น้ำเหมา|เหมาจ่าย/g, " ");
  }

  return { cleanedQ: cleanedQ.replace(/\s+/g, " ").trim(), maxElectric, maxWater, waterFlat };
}

const FRESH_SCORE: Record<string, number> = {
  fresh_14d: 1,
  recent_6m: 0.6,
  stale_6m: 0.25,
};

function tokenize(text: string): string[] {
  return normalizeSearchText(text).split(" ").filter((t) => t.length >= 2);
}

/** คะแนนความตรงของ query token หนึ่ง กับข้อความเป้าหมาย */
function tokenScore(token: string, target: string): number {
  if (!target) return 0;
  if (target.includes(token)) return 1;
  // ทนสะกดผิดทั้งคำ (ยาว ≥ 4 ตัวเท่านั้น กัน false positive คำสั้น)
  if (token.length >= 4 && target.length >= 4) {
    // เลื่อนหน้าต่างยาว token บนเป้าหมาย เทียบ sim
    let best = 0;
    for (let i = 0; i + token.length <= target.length; i++) {
      const sim = simOf(target.slice(i, i + token.length), token);
      if (sim > best) best = sim;
    }
    return best >= 0.55 ? best : 0;
  }
  return 0;
}

function simOf(a: string, b: string): number {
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
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    [prev, cur] = [cur, prev];
  }
  return prev[n];
}

/** เจาะ intent เพศจากข้อความ เมื่อผู้ใช้ไม่ได้เลือก filter */
function genderIntent(q: string | undefined): string | undefined {
  if (!q) return undefined;
  if (/หอพักหญิง|หอหญิง|หอหญิ|female|ผู้หญิง/.test(q)) return "female";
  if (/หอพักชาย|หอชาย|male|ผู้ชาย/.test(q)) return "male";
  return undefined;
}

export function smartSearch(db: DatabaseSync, params: SmartSearchParams): SmartSearchResponse {
  const started = performance.now();

  // ---- 1) hard filters ใน SQL (prepared — กัน SQLi โดยโครงสร้าง) ----
  const where: string[] = ["1=1"];
  const args: (string | number)[] = [];
  if (params.zone) { where.push("zone = ?"); args.push(params.zone); }
  if (params.gender) { where.push("gender_policy = ?"); args.push(params.gender); }
  if (params.dormType) {
    where.push("dorm_type = ?"); args.push(params.dormType);
  } else {
    // ขอบเขตโครงงาน (ล็อก 8 ธ.ค.): เฉพาะหอรอบนอก — ตัด "หอใน" (kku_central) ออกจากผลค้นเสมอ
    // (คงอยู่ใน DB เพื่อเทียบราคายุติธรรม/benchmark; เรียกด้วย dormType=kku_central จึงเห็น)
    where.push("dorm_type != 'kku_central'");
  }
  if (params.freshness) { where.push("freshness_tier = ?"); args.push(params.freshness); }
  if (params.minPrice !== undefined) {
    where.push("COALESCE(monthly_equiv_min, price_min) >= ?"); args.push(params.minPrice);
  }
  if (params.maxPrice !== undefined) {
    where.push("COALESCE(monthly_equiv_min, price_min) <= ?"); args.push(params.maxPrice);
  }
  const sql = `SELECT * FROM dorms WHERE ${where.join(" AND ")} ORDER BY updated_at DESC LIMIT ${MAX_SCAN}`;
  const rows = db.prepare(sql).all(...args) as unknown as DormSearchRow[];

  // ---- 2) resolve จุดอ้างอิง: landmark param > q (fuzzy) > GPS lat/lng ----
  const hit = params.landmark
    ? findLandmark(params.landmark)
    : params.q
      ? findLandmark(applyKaraoke(params.q))
      : null;
  const anchor = hit
    ? { landmark: hit.landmark, source: "landmark" as const }
    : params.lat !== undefined && params.lng !== undefined
      ? { landmark: { key: "gps", name: "ตำแหน่งของฉัน", shortName: "ตำแหน่งของฉัน", category: "zone", aliases: [], lat: params.lat, lng: params.lng } as Landmark, source: "gps" as const }
      : null;

  // ---- 3) ข้อความค้น (utility intent + คาราโอเกะ → tokenize) + เพศ + สิ่งอำนวยความสะดวก ----
  const utilIntent = params.q ? extractUtilityIntent(params.q) : { cleanedQ: "", waterFlat: false };
  const qEnriched = utilIntent.cleanedQ ? applyKaraoke(utilIntent.cleanedQ) : "";
  const qTokens = tokenize(qEnriched);
  const maxElectric = params.maxElectric ?? utilIntent.maxElectric;
  const maxWater = params.maxWater ?? utilIntent.maxWater;
  const requiredAmenities = [
    ...new Set([
      ...(params.amenities ?? []).map((a) => normalizeSearchText(applyKaraoke(a))).filter(Boolean),
      ...qTokens.filter((t) => CANONICAL_AMENITIES.includes(t)),
    ]),
  ];
  // intent เพศจากข้อความ = เข้ม (เฉพาะเพศนั้นจริง ไม่รวม 'any')
  // ส่วน params.gender ที่ผู้ใช้เลือกเอง = หลวม (หอ 'any' รับทุกเพศ จึงตรงด้วย)
  const strictGender = params.gender === undefined ? genderIntent(params.q) : undefined;
  const gender = params.gender ?? strictGender;

  // ---- 4) scoring ใน JS ----
  const scored: SmartSearchResult[] = [];
  for (const row of rows) {
    if (gender) {
      const ok = strictGender
        ? row.gender_policy === gender
        : row.gender_policy === "any" || row.gender_policy === gender;
      if (!ok) continue;
    }

    const effectivePrice = row.monthly_equiv_min ?? row.price_min ?? null;
    const distKm = anchor && row.lat !== null && row.lng !== null
      ? haversineKm(anchor.landmark.lat, anchor.landmark.lng, row.lat, row.lng)
      : null;
    if (anchor && params.maxDistKm !== undefined && (distKm === null || distKm > params.maxDistKm)) continue;

    if (maxElectric !== undefined) {
      const eNum = parseRateNumber(row.electric_rate ?? "");
      if (eNum === null || eNum > maxElectric) continue;
    }
    if (maxWater !== undefined) {
      const wNum = parseRateNumber(row.water_rate ?? "");
      if (wNum === null || wNum > maxWater) continue;
    }
    if (utilIntent.waterFlat && !/เหมา|คน\/เดือน|\/เดือน/.test(row.water_rate ?? "")) continue;

    const nameN = normalizeSearchText(row.name);
    const zoneN = normalizeSearchText(row.zone);
    let amenities: string[] = [];
    try { amenities = JSON.parse(row.amenities_json) as string[]; } catch { amenities = []; }
    // amenity ผ่านคาราโอเกะด้วย: "wifi" / "Wi-Fi" ↔ "ไวไฟ" (ใน query)
    const amenN = normalizeSearchText(applyKaraoke(amenities.join(" ")));
    if (requiredAmenities.length > 0 && !requiredAmenities.every((req) => amenN.includes(req))) continue;

    const utilityN = normalizeSearchText(
      `${row.water_rate ? `ค่าน้ำ ${row.water_rate}` : ""} ${row.electric_rate ? `ค่าไฟ ${row.electric_rate}` : ""}`
    );

    let textScore = 0;
    if (qTokens.length > 0) {
      const targets = [nameN, zoneN, amenN, utilityN];
      for (const tok of qTokens) {
        const best = Math.max(...targets.map((t) => tokenScore(tok, t)));
        textScore += best; // เฉลี่ยบูชื่อ/ซ้ำ: ถ่วงน้ำหนักชื่อมากกว่าโซน/สิ่งอำนวยความสะดวก
      }
      textScore /= qTokens.length;
      // กรองคุณภาพ: token หลัก (≥4 ตัว) ต้องตรงอย่างน้อยหนึ่ง ไม่งั้นถือว่าไม่เกี่ยว
      const hasCoreMatch = qTokens.some((t) =>
        t.length >= 4 && Math.max(...targets.map((tg) => tokenScore(t, tg))) >= 0.55
      );
      const allShort = qTokens.every((t) => t.length < 4);
      if (!hasCoreMatch && !allShort) textScore = 0;
    }

    const freshScore = FRESH_SCORE[row.freshness_tier] ?? 0.25;
    const distScore = distKm !== null ? Math.max(0, 1 - distKm / 5) : 0;

    let score: number;
    if (anchor) {
      score = 0.55 * distScore + 0.2 * freshScore + 0.25 * textScore;
    } else if (qTokens.length > 0) {
      score = 0.65 * textScore + 0.35 * freshScore;
    } else {
      score = freshScore;
    }

    scored.push({
      ...row,
      effectivePrice,
      distKm,
      matchedLandmark: hit ? hit.landmark.name : null,
      score: Number(score.toFixed(4)),
      matchedText: qTokens.length === 0 || textScore > 0,
    });
  }

  // ตัดผลที่ไม่เกี่ยวเมื่อค้นด้วยข้อความล้วน: freshScore ให้คะแนนทุกหอเสมอ
  // จึงกรองด้วย matchedText โดยตรง (มี anchor = เรียงด้วยระยะ ไม่กรอง)
  const relevant = qTokens.length > 0 && !anchor
    ? scored.filter((r) => r.matchedText)
    : scored;

  // ---- 5) sort ----
  const sort = params.sort ?? (anchor && anchor.source === "gps" ? "distance" : "relevance");
  if (sort === "price_asc") {
    relevant.sort((a, b) => (a.effectivePrice ?? 1e12) - (b.effectivePrice ?? 1e12));
  } else if (sort === "price_desc") {
    relevant.sort((a, b) => (b.effectivePrice ?? -1) - (a.effectivePrice ?? -1));
  } else if (sort === "distance") {
    relevant.sort((a, b) => (a.distKm ?? 9999) - (b.distKm ?? 9999));
  } else if (sort === "freshness") {
    relevant.sort((a, b) => (FRESH_SCORE[b.freshness_tier] ?? 0) - (FRESH_SCORE[a.freshness_tier] ?? 0));
  } else {
    relevant.sort((a, b) => b.score - a.score);
  }

  const total = relevant.length;
  const offset = params.offset ?? 0;
  const limit = Math.min(params.limit ?? 30, 100);
  const results = relevant.slice(offset, offset + limit);

  return {
    results,
    total,
    landmark: hit
      ? { key: hit.landmark.key, name: hit.landmark.name, lat: hit.landmark.lat, lng: hit.landmark.lng }
      : null,
    tookMs: Number((performance.now() - started).toFixed(3)),
  };
}
