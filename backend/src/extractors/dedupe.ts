// DormKKU Extractor Dedupe (Phase 2)
// Upsert ข้อมูลหอจากแหล่งต่าง ๆ ลง SQLite แบบ cross-source:
// - TTL 7 วันต่อ (source, external_id) — ข้ามถ้ายังสดใหม่และ content ไม่เปลี่ยน
// - จับคู่ canonical dorm ด้วยเบอร์โทรก่อน แล้วค่อย (พิกัดห่าง < 50 ม. + ชื่อคล้าย ≥ 0.8)
// - merge เฉพาะช่องที่ดีกว่า/ว่างอยู่ และคงความซื่อสัตย์ของ availability_status
import type { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import {
  computeContentHash,
  computeFreshnessTier,
  haversineKm,
  normalizeDormName,
  normalizeThaiPhone,
  stringSimilarity,
} from "./validators.js";
import type { DormRoomInfo, RawDormRecord } from "./types.js";
import { recordPriceHistory } from "../alerts/matcher.js";
import { isPlaceholderImage } from "./geoZone.js";

export interface UpsertOptions {
  /** บังคับดึงซ้ำแม้ TTL ยังไม่หมด (--force) */
  force?: boolean;
  /** TTL วัน (default 7) */
  ttlDays?: number;
  /** เวลาปัจจุบัน inject ได้เพื่อทดสอบ */
  now?: Date;
}

export interface UpsertResult {
  status: "new" | "updated" | "skipped";
  dormId: string;
  reason?: string;
}

interface DormRow {
  id: string;
  name: string;
  zone: string;
  address: string;
  gender_policy: string;
  dorm_type: string;
  price_min: number | null;
  price_max: number | null;
  monthly_equiv_min: number | null;
  water_rate: string;
  electric_rate: string;
  deposit: string;
  lease_min_months: number | null;
  phone: string;
  line_id: string;
  lat: number | null;
  lng: number | null;
  image_url: string;
  images_json: string;
  amenities_json: string;
  description: string;
  extra_json: string;
  rooms_json: string;
  availability_status: string;
  availability_source: string;
  freshness_tier: string;
  last_source_updated_at: string | null;
}

function sha1(s: string): string {
  return createHash("sha1").update(s).digest("hex");
}

function nowIso(now: Date): string {
  return now.toISOString().slice(0, 19).replace("T", " ");
}

function isWithinTtl(fetchedAt: string, ttlDays: number, now: Date): boolean {
  const t = new Date(fetchedAt.replace(" ", "T") + "Z").getTime();
  if (Number.isNaN(t)) return false;
  return now.getTime() - t < ttlDays * 86_400_000;
}

function generateDormId(raw: RawDormRecord, phone: string): string {
  const base =
    normalizeDormName(raw.name) || raw.sourceExternalId || "unknown";
  const seed = `${base}|${phone}|${raw.lat ?? ""},${raw.lng ?? ""}`;
  return `d-${sha1(seed).slice(0, 12)}`;
}

/** เลือกค่าที่ดีกว่า: ค่าเดิมว่าง → ค่าใหม่; ตัวเลข → เลือกช่วงกว้างสุด (min น้อยสุด, max มากสุด) */
function pickString(existing: string, incoming: string | null | undefined): string {
  const v = (incoming ?? "").trim();
  return existing || v;
}
function pickUtility(existing: string, incoming: string | null | undefined, sameSource: boolean): string {
  const ex = existing.trim();
  const inc = (incoming ?? "").trim();
  if (!ex) return inc;
  if (!inc) return ex;
  if (/^\d+(?:\.\d+)?$/.test(ex) && /[ก-๙/]/.test(inc)) return inc;
  if (sameSource && inc && !/^(?:โทรสอบถาม|ไม่มี|-)$/.test(inc)) return inc;
  return ex;
}
function extractDigitsKey(name: string): string {
  return (name.match(/\d+/g) ?? []).join("-");
}
export function canonicalizeAmenities(list: string[]): string[] {
  const out: string[] = [];
  const push = (v: string) => {
    if (v && !out.includes(v)) out.push(v);
  };
  for (const raw of list) {
    const t = raw.trim();
    if (!t || t === "ไม่มี" || t === "-") continue;
    if (/^(?:อินเตอร์เน็ต\s*wifi|wifi|wi-fi|ไวไฟ)$/i.test(t)) push("Wi-Fi");
    else if (/^(?:ที่จอดรถยนต์|ลานจอดรถ|ที่จอดรถ|ที่จอดรถกลางแจ้ง|ที่จอดรถในร่ม)$/i.test(t)) push("ที่จอดรถ");
    else if (/^(?:กล้องวงจรปิด(?:\s*\(cctv\))?|cctv)$/i.test(t)) push("กล้องวงจรปิด");
    else if (/^(?:เจ้าหน้าที่รักษาความปลอดภัย(?:\s*ตลอด\s*24\s*ชั่วโมง)?|หน่วยรักษาความปลอดภัย|รปภ\.?)$/i.test(t)) push("รปภ.");
    else if (/^(?:เครื่องซักผ้าหยอดเหรียญ|ร้านซัก-รีด\/เครื่องซักผ้าหยอดเหรียญ|เครื่องซักผ้า)$/i.test(t)) push("เครื่องซักผ้า");
    else if (/^(?:ประตูเข้าคีย์การ์ด|ระบบคีย์การ์ด|ระบบ\s*key\s*card|คีย์การ์ด)$/i.test(t)) push("คีย์การ์ด");
    else if (/^(?:ลิฟท์|ลิฟต์)$/i.test(t)) push("ลิฟต์");
    else if (/^(?:ฟิตเนท|ห้องฟิตเนส|ฟิตเนส)$/i.test(t)) push("ฟิตเนส");
    else push(t);
  }
  return out;
}
function pickNumber(existing: number | null, incoming: number | null, mode: "min" | "max" | "prefer-new"): number | null {
  if (existing === null) return incoming;
  if (incoming === null) return existing;
  if (mode === "min") return Math.min(existing, incoming);
  if (mode === "max") return Math.max(existing, incoming);
  return incoming;
}

/**
 * upsert ข้อมูลดิบ 1 หอจาก 1 แหล่ง
 * คืน 'new' (หอใหม่), 'updated' (มีการเพิ่ม/แก้ข้อมูล) หรือ 'skipped' (TTL ยังไม่หมดและ content ไม่เปลี่ยน)
 */
export function upsertExtractedDorm(
  db: DatabaseSync,
  raw: RawDormRecord,
  opts: UpsertOptions = {}
): UpsertResult {
  const now = opts.now ?? new Date();
  const ttlDays = opts.ttlDays ?? 7;
  const force = opts.force ?? false;

  const phone = normalizeThaiPhone(raw.phone) ?? "";
  const contentHash = computeContentHash(raw);
  const normalized = normalizeDormName(raw.name);

  // ---- 1) ดู source row เดิม (source_name, source_external_id) ----
  const existingSource = db
    .prepare(
      "SELECT dorm_id, fetched_at, content_hash FROM dorm_sources WHERE source_name = ? AND source_external_id = ?"
    )
    .get(raw.sourceName, raw.sourceExternalId) as
    | { dorm_id: string; fetched_at: string; content_hash: string }
    | undefined;

  if (
    existingSource &&
    !force &&
    existingSource.content_hash === contentHash &&
    isWithinTtl(existingSource.fetched_at, ttlDays, now)
  ) {
    return { status: "skipped", dormId: existingSource.dorm_id, reason: "ttl-fresh-unchanged" };
  }

  // ---- 2) หา canonical dorm ----
  let dormId: string | null = null;
  let existingDorm: DormRow | null = null;

  if (phone) {
    existingDorm = (db
      .prepare("SELECT * FROM dorms WHERE phone = ? LIMIT 1")
      .get(phone) as DormRow | undefined) ?? null;
    if (existingDorm) dormId = existingDorm.id;
  }
  if (!dormId && raw.lat !== null && raw.lng !== null && normalized.length >= 4) {
    const candidates = db
      .prepare(
        "SELECT * FROM dorms WHERE lat IS NOT NULL AND lng IS NOT NULL AND lat BETWEEN ? AND ? AND lng BETWEEN ? AND ?"
      )
      .all(raw.lat - 0.001, raw.lat + 0.001, raw.lng - 0.001, raw.lng + 0.001) as unknown as DormRow[];
    for (const cand of candidates) {
      if (cand.lat === null || cand.lng === null) continue;
      if (haversineKm(raw.lat, raw.lng, cand.lat, cand.lng) < 0.05) {
        const sim = stringSimilarity(normalized, normalizeDormName(cand.name));
        if (sim >= 0.8) {
          dormId = cand.id;
          existingDorm = cand;
          break;
        }
      }
    }
  }

  // ---- 2a-2.5) ชื่อ normalized ตรงกันสูงมาก (similarity >= 0.92) และไม่มีเบอร์/พิกัดขัดแย้งกัน ----
  if (!dormId && normalized.length >= 6) {
    const allDorms = db.prepare("SELECT * FROM dorms").all() as unknown as DormRow[];
    for (const cand of allDorms) {
      if (raw.dormType === "kku_central" || cand.dorm_type === "kku_central") continue;
      if (extractDigitsKey(raw.name) !== extractDigitsKey(cand.name)) continue;
      if (stringSimilarity(normalized, normalizeDormName(cand.name)) < 0.92) continue;
      if (phone && cand.phone && cand.phone !== phone) continue;
      if (
        raw.lat !== null &&
        raw.lng !== null &&
        cand.lat !== null &&
        cand.lng !== null &&
        haversineKm(raw.lat, raw.lng, cand.lat, cand.lng) > 0.15
      ) {
        continue;
      }
      dormId = cand.id;
      existingDorm = cand;
      break;
    }
  }

  // ---- 2a-3) ตัวเชื่อมที่แข็งแรงที่สุด: source row เดิมชี้ dorm_id ใด → หอนั้นคือ canonical
  // (บั๊กจริง 13 ธ.ค.: ชื่อหอถูกแก้ใหม่ → generateDormId ได้ id ใหม่ → สร้างหอซ้ำแล้วย้าย
  //  dorm_sources ทิ้งหอเก่าเป็นกาก; phone/GPS ค้นไม่เจอเพราะ dorm.kku ไม่มีทั้งคู่)
  if (!dormId && existingSource?.dorm_id) {
    const cand = db
      .prepare(
        "SELECT id, name, zone, address, gender_policy, dorm_type, price_min, price_max, monthly_equiv_min, water_rate, electric_rate, deposit, lease_min_months, phone, line_id, lat, lng, image_url, amenities_json, availability_status, availability_source, freshness_tier, last_source_updated_at FROM dorms WHERE id = ?"
      )
      .get(existingSource.dorm_id) as DormRow | undefined;
    if (cand) {
      dormId = cand.id;
      existingDorm = cand;
    }
  }

  let isNewDorm = dormId === null;
  if (!dormId) {
    dormId = generateDormId(raw, phone);
  }

  // ---- 2b) กัน PK ชน (บั๊กจริงจาก crawl --force 13 ธ.ค.): record ไม่มีเบอร์/พิกัด
  // (เช่น batch renthub / การ์ด rentkrub) ไม่มีทาง lookup canonical — ถ้า id ที่จะใช้มีอยู่แล้ว
  // → ใช้เป็น canonical แล้วเปลี่ยนไป UPDATE (ห้าม INSERT ซ้ำ)
  if (isNewDorm) {
    const existed = db
      .prepare(
        "SELECT id, name, zone, address, gender_policy, dorm_type, price_min, price_max, monthly_equiv_min, water_rate, electric_rate, deposit, lease_min_months, phone, line_id, lat, lng, image_url, amenities_json, availability_status, availability_source, freshness_tier, last_source_updated_at FROM dorms WHERE id = ?"
      )
      .get(dormId) as DormRow | undefined;
    if (existed) {
      existingDorm = existed;
      dormId = existed.id;
      isNewDorm = false;
    }
  }

  // ---- 3) merge ฟิลด์ ----
  const availability =
    raw.availabilityStatus === "vacant" || raw.availabilityStatus === "full"
      ? { status: raw.availabilityStatus, source: raw.availabilitySource || raw.sourceName }
      : null;
  const existingAvailability =
    existingDorm && existingDorm.availability_status !== "unverified"
      ? { status: existingDorm.availability_status, source: existingDorm.availability_source }
      : null;
  const chosenAvailability =
    existingAvailability && !availability
      ? existingAvailability
      : availability ?? existingAvailability ?? { status: "unverified", source: "" };

  const mergedSourceUpdated = (() => {
    const a = existingDorm?.last_source_updated_at ?? null;
    const b = raw.sourceUpdatedAt ?? null;
    if (!a) return b;
    if (!b) return a;
    return a >= b ? a : b;
  })();

  const sameSource = Boolean(existingSource);
  const merged = {
    // แหล่งเดิมอัปเดตตัวเอง → ชื่อใหม่จากแหล่งชนะ (แก้ค้าง: ชื่อ generic เก่าจากบั๊กยังติดค้าง
    // เพราะ pickString ให้ existing ชนะเสมอ) · ข้ามแหล่ง → ชื่อเดิมก่อนกันชื่อเปลี่ยนมั่ว
    name:
      sameSource && raw.name.trim() ? raw.name.trim() : pickString(existingDorm?.name ?? "", raw.name) || raw.name,
    zone:
      (!existingDorm?.zone || existingDorm.zone === "รอบ มข.") && raw.zone && raw.zone !== "รอบ มข."
        ? raw.zone
        : pickString(existingDorm?.zone ?? "", raw.zone),
    address: pickString(existingDorm?.address ?? "", raw.address),
    // ค่าเฉพาะเจาะจง ('female'/'male', 'kku_central'/'kku_network') มีน้ำหนักกว่า default ('any'/'private')
    gender_policy:
      raw.genderPolicy !== "any"
        ? raw.genderPolicy
        : (existingDorm?.gender_policy ?? "any"),
    dorm_type:
      raw.dormType !== "private"
        ? raw.dormType
        : (existingDorm?.dorm_type ?? "private"),
    // source เดิมอัปเดตตัวเอง → ใช้ค่าใหม่; แหล่งใหม่เพิ่ม coverage → รวมช่วงราคากว้างสุด
    price_min:
      sameSource && raw.priceMin !== null ? raw.priceMin : pickNumber(existingDorm?.price_min ?? null, raw.priceMin, "min"),
    price_max:
      sameSource && raw.priceMax !== null ? raw.priceMax : pickNumber(existingDorm?.price_max ?? null, raw.priceMax, "max"),
    monthly_equiv_min: pickNumber(existingDorm?.monthly_equiv_min ?? null, raw.monthlyEquivMin, "min"),
    water_rate: pickUtility(existingDorm?.water_rate ?? "", raw.waterRate, sameSource),
    electric_rate: pickUtility(existingDorm?.electric_rate ?? "", raw.electricRate, sameSource),
    deposit: pickUtility(existingDorm?.deposit ?? "", raw.deposit, sameSource),
    lease_min_months: pickNumber(existingDorm?.lease_min_months ?? null, raw.leaseMinMonths, "prefer-new"),
    phone: existingDorm?.phone || phone,
    line_id: pickString(existingDorm?.line_id ?? "", raw.lineId),
    lat: existingDorm?.lat ?? raw.lat,
    lng: existingDorm?.lng ?? raw.lng,
    ...(() => {
      let exImgs: string[] = [];
      try {
        exImgs = JSON.parse(existingDorm?.images_json ?? "[]") as string[];
      } catch {
        exImgs = [];
      }
      const candidates = [
        existingDorm?.image_url ?? "",
        ...exImgs,
        raw.imageUrl,
        ...(raw.images ?? []),
      ];
      const mergedImages: string[] = [];
      for (const u of candidates) {
        const t = (u ?? "").trim();
        if (!t || isPlaceholderImage(t)) continue;
        if (!mergedImages.includes(t)) mergedImages.push(t);
        if (mergedImages.length >= 12) break;
      }
      return {
        image_url: mergedImages[0] ?? "",
        images_json: JSON.stringify(mergedImages),
      };
    })(),
    amenities_json: JSON.stringify(
      canonicalizeAmenities([
        ...(JSON.parse(existingDorm?.amenities_json ?? "[]") as string[]),
        ...raw.amenities,
      ])
    ),
    description: (() => {
      const ex = (existingDorm?.description ?? "").trim();
      const inc = (raw.description ?? "").trim();
      const best = inc.length > ex.length ? inc : ex;
      return best.slice(0, 1500);
    })(),
    extra_json: (() => {
      let ex: Record<string, string> = {};
      try {
        ex = JSON.parse(existingDorm?.extra_json ?? "{}") as Record<string, string>;
      } catch {
        ex = {};
      }
      const next = { ...ex };
      for (const [k, v] of Object.entries(raw.extra ?? {})) {
        const val = (v ?? "").trim();
        if (!val || val === "-" || val === "โทรสอบถาม") continue;
        if (val === "ไม่มี" && !/ลิฟต์/.test(k)) continue;
        next[k] = val;
      }
      return JSON.stringify(next);
    })(),
    rooms_json: (() => {
      let ex: DormRoomInfo[] = [];
      try {
        ex = JSON.parse(existingDorm?.rooms_json ?? "[]") as DormRoomInfo[];
      } catch {
        ex = [];
      }
      const byName = new Map<string, DormRoomInfo>();
      for (const r of [...ex, ...(raw.rooms ?? [])]) {
        const key = (r.name ?? "").trim();
        if (!key) continue;
        const prev = byName.get(key);
        if (!prev) {
          byName.set(key, r);
        } else {
          byName.set(key, {
            name: key,
            sizeSqm: r.sizeSqm || prev.sizeSqm,
            monthlyPrice: r.monthlyPrice || prev.monthlyPrice,
            dailyPrice: r.dailyPrice || prev.dailyPrice,
            availability:
              r.availability && r.availability !== "unverified"
                ? r.availability
                : prev.availability,
          });
        }
      }
      return JSON.stringify([...byName.values()].slice(0, 20));
    })(),
    availability_status: chosenAvailability.status,
    availability_source: chosenAvailability.source,
    freshness_tier: computeFreshnessTier(mergedSourceUpdated, now),
    last_source_updated_at: mergedSourceUpdated,
  };
  const mergedHash = sha1(JSON.stringify(merged));

  // ---- 4) เขียนลง dorms ----
  if (isNewDorm) {
    db.prepare(
      `INSERT INTO dorms (
        id, name, zone, address, gender_policy, dorm_type, price_min, price_max,
        monthly_equiv_min, water_rate, electric_rate, deposit, lease_min_months,
        phone, line_id, lat, lng, image_url, images_json, amenities_json, description, extra_json, rooms_json,
        availability_status, availability_source, freshness_tier,
        last_source_updated_at, content_hash, updated_at
      ) VALUES (
        @id, @name, @zone, @address, @gender_policy, @dorm_type, @price_min, @price_max,
        @monthly_equiv_min, @water_rate, @electric_rate, @deposit, @lease_min_months,
        @phone, @line_id, @lat, @lng, @image_url, @images_json, @amenities_json, @description, @extra_json, @rooms_json,
        @availability_status, @availability_source, @freshness_tier,
        @last_source_updated_at, @content_hash, @updated_at
      )`
    ).run({
      id: dormId,
      name: merged.name,
      zone: merged.zone,
      address: merged.address,
      gender_policy: merged.gender_policy,
      dorm_type: merged.dorm_type,
      price_min: merged.price_min,
      price_max: merged.price_max,
      monthly_equiv_min: merged.monthly_equiv_min,
      water_rate: merged.water_rate,
      electric_rate: merged.electric_rate,
      deposit: merged.deposit,
      lease_min_months: merged.lease_min_months,
      phone: merged.phone,
      line_id: merged.line_id,
      lat: merged.lat,
      lng: merged.lng,
      image_url: merged.image_url,
      images_json: merged.images_json,
      amenities_json: merged.amenities_json,
      description: merged.description,
      extra_json: merged.extra_json,
      rooms_json: merged.rooms_json,
      availability_status: merged.availability_status,
      availability_source: merged.availability_source,
      freshness_tier: merged.freshness_tier,
      last_source_updated_at: merged.last_source_updated_at,
      content_hash: mergedHash,
      updated_at: nowIso(now),
    });
  } else {
    const changed = existingDorm !== null && mergedHash !== sha1(JSON.stringify({
      name: existingDorm.name, zone: existingDorm.zone, address: existingDorm.address,
      gender_policy: existingDorm.gender_policy, dorm_type: existingDorm.dorm_type,
      price_min: existingDorm.price_min, price_max: existingDorm.price_max,
      monthly_equiv_min: existingDorm.monthly_equiv_min,
      water_rate: existingDorm.water_rate, electric_rate: existingDorm.electric_rate,
      deposit: existingDorm.deposit, lease_min_months: existingDorm.lease_min_months,
      phone: existingDorm.phone, line_id: existingDorm.line_id,
      lat: existingDorm.lat, lng: existingDorm.lng, image_url: existingDorm.image_url,
      images_json: existingDorm.images_json ?? "[]",
      amenities_json: existingDorm.amenities_json,
      description: existingDorm.description ?? "",
      extra_json: existingDorm.extra_json ?? "{}",
      rooms_json: existingDorm.rooms_json ?? "[]",
      availability_status: existingDorm.availability_status,
      availability_source: existingDorm.availability_source,
      freshness_tier: existingDorm.freshness_tier,
      last_source_updated_at: existingDorm.last_source_updated_at,
    }));
    db.prepare(
      `UPDATE dorms SET
        name = @name, zone = @zone, address = @address, gender_policy = @gender_policy,
        dorm_type = @dorm_type, price_min = @price_min, price_max = @price_max,
        monthly_equiv_min = @monthly_equiv_min, water_rate = @water_rate,
        electric_rate = @electric_rate, deposit = @deposit, lease_min_months = @lease_min_months,
        phone = @phone, line_id = @line_id, lat = @lat, lng = @lng, image_url = @image_url,
        images_json = @images_json, amenities_json = @amenities_json, description = @description,
        extra_json = @extra_json, rooms_json = @rooms_json,
        availability_status = @availability_status,
        availability_source = @availability_source, freshness_tier = @freshness_tier,
        last_source_updated_at = @last_source_updated_at, content_hash = @content_hash,
        updated_at = @updated_at
      WHERE id = @id`
    ).run({
      id: dormId,
      ...merged,
      content_hash: mergedHash,
      updated_at: nowIso(now),
    });
    if (!changed) {
      // ข้อมูล canonical ไม่เปลี่ยน (แหล่งใหม่เพิ่ม coverage) — ยังนับเป็น 'updated' ของ coverage
    }
  }

  // ---- 4b) ประวัติราคา (สำหรับ alert matcher ตรวจ price_drop จริง) ----
  recordPriceHistory(db, dormId, merged.monthly_equiv_min ?? merged.price_min);

  // ---- 5) เขียน dorm_sources ----
  db.prepare(
    `INSERT INTO dorm_sources (
      dorm_id, source_name, source_external_id, source_url, raw_name,
      raw_price_min, raw_price_max, raw_phone, source_updated_at, fetched_at, content_hash
    ) VALUES (
      @dorm_id, @source_name, @source_external_id, @source_url, @raw_name,
      @raw_price_min, @raw_price_max, @raw_phone, @source_updated_at, @fetched_at, @content_hash
    ) ON CONFLICT (source_name, source_external_id) DO UPDATE SET
      dorm_id = excluded.dorm_id,
      source_url = excluded.source_url,
      raw_name = excluded.raw_name,
      raw_price_min = excluded.raw_price_min,
      raw_price_max = excluded.raw_price_max,
      raw_phone = excluded.raw_phone,
      source_updated_at = excluded.source_updated_at,
      fetched_at = excluded.fetched_at,
      content_hash = excluded.content_hash`
  ).run({
    dorm_id: dormId,
    source_name: raw.sourceName,
    source_external_id: raw.sourceExternalId,
    source_url: raw.sourceUrl,
    raw_name: raw.name,
    raw_price_min: raw.priceMin,
    raw_price_max: raw.priceMax,
    raw_phone: raw.phone ?? "",
    source_updated_at: raw.sourceUpdatedAt,
    fetched_at: nowIso(now),
    content_hash: contentHash,
  });

  // ---- 6) สถานะ ----
  if (isNewDorm) return { status: "new", dormId, reason: "canonical-dorm-created" };
  if (existingSource && existingSource.content_hash === contentHash) {
    return { status: "updated", dormId, reason: "new-source-coverage" };
  }
  return { status: "updated", dormId, reason: "content-changed" };
}
