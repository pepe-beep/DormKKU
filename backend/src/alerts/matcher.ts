// DormKKU Alert Matcher (Phase 5)
// จับคู่หอที่เปลี่ยนในหน้าต่างเวลา กับ alerts ที่ active → alert_matches
// เหตุผล 3 แบบ: new_dorm (หอใหม่), price_drop (ราคาลดจริงจาก price_history), status_vacant (renthub-room-table)
import type { DatabaseSync } from "node:sqlite";
import { haversineKm } from "../extractors/validators.js";
import { LANDMARKS } from "../search/landmarks.js";

export interface MatcherResult {
  alertsEvaluated: number;
  matchesInserted: number;
  byReason: Record<string, number>;
}

interface AlertRow {
  id: number;
  max_price: number | null;
  gender_policy: string;
  landmark_key: string;
  max_dist_km: number | null;
}

interface DormRow {
  id: string;
  gender_policy: string;
  price_min: number | null;
  monthly_equiv_min: number | null;
  lat: number | null;
  lng: number | null;
  availability_status: string;
  created_at: string;
}

/** เติมประวัติราคา (ตาราง price_history) — dedupe เรียกทุกครั้งที่หอถูกสร้าง/อัปเดต */
export function recordPriceHistory(db: DatabaseSync, dormId: string, effectivePrice: number | null): void {
  if (effectivePrice === null) return;
  const last = db
    .prepare("SELECT price FROM price_history WHERE dorm_id = ? ORDER BY id DESC LIMIT 1")
    .get(dormId) as { price: number } | undefined;
  if (last && last.price === effectivePrice) return; // บันทึกเฉพาะเมื่อราคาเปลี่ยน
  db.prepare("INSERT INTO price_history (dorm_id, price) VALUES (?, ?)").run(dormId, effectivePrice);
}

/** ราคาลดจริงหรือไม่: แถวใหม่ (≥ since) ต่ำกว่าแถวก่อนหน้า */
function hasPriceDrop(db: DatabaseSync, dormId: string, sinceIso: string): boolean {
  const rows = db
    .prepare("SELECT price, recorded_at FROM price_history WHERE dorm_id = ? ORDER BY id DESC LIMIT 2")
    .all(dormId) as Array<{ price: number; recorded_at: string }>;
  if (rows.length < 2) return false;
  const [latest, previous] = rows;
  return latest.price < previous.price && latest.recorded_at >= sinceIso;
}

function filtersPass(db: DatabaseSync, alert: AlertRow, dorm: DormRow): boolean {
  if (alert.gender_policy !== "any" && dorm.gender_policy !== "any" && dorm.gender_policy !== alert.gender_policy) {
    return false;
  }
  const eff = dorm.monthly_equiv_min ?? dorm.price_min ?? null;
  if (alert.max_price !== null && (eff === null || eff > alert.max_price)) return false;
  if (alert.landmark_key) {
    const lm = LANDMARKS.find((l) => l.key === alert.landmark_key);
    if (!lm) return true; // key ไม่รู้จัก → ไม่กรองระยะ (แจ้งผ่านเงื่อนไขอื่นแทน)
    if (dorm.lat === null || dorm.lng === null) return false;
    const maxKm = alert.max_dist_km ?? 3;
    if (haversineKm(lm.lat, lm.lng, dorm.lat, dorm.lng) > maxKm) return false;
  }
  return true;
}

/** รันหลัง crawl: dorms ที่ updated_at ≥ since ถูกเทียบกับทุก alert ที่ active */
export function runAlertMatcher(db: DatabaseSync, sinceIso: string): MatcherResult {
  const result: MatcherResult = { alertsEvaluated: 0, matchesInserted: 0, byReason: {} };
  const alerts = db
    .prepare(
      `SELECT a.id, a.max_price, a.gender_policy, a.landmark_key, a.max_dist_km
       FROM alerts a WHERE a.active = 1`
    )
    .all() as unknown as AlertRow[];
  if (alerts.length === 0) return result;

  const changed = db
    .prepare("SELECT * FROM dorms WHERE updated_at >= ?")
    .all(sinceIso) as unknown as DormRow[];
  if (changed.length === 0) {
    result.alertsEvaluated = alerts.length;
    return result;
  }

  for (const alert of alerts) {
    result.alertsEvaluated += 1;
    for (const dorm of changed) {
      if (!filtersPass(db, alert, dorm)) continue;

      let reason: string | null = null;
      if (dorm.created_at >= sinceIso) reason = "new_dorm";
      else if (dorm.availability_status === "vacant") reason = "status_vacant";
      else if (hasPriceDrop(db, dorm.id, sinceIso)) reason = "price_drop";
      if (!reason) continue;

      // กันซ้ำในหน้าต่างเดียวกัน
      const dup = db
        .prepare(
          "SELECT 1 FROM alert_matches WHERE alert_id = ? AND dorm_id = ? AND match_reason = ? AND matched_at >= ? LIMIT 1"
        )
        .get(alert.id, dorm.id, reason, sinceIso);
      if (dup) continue;

      db.prepare(
        "INSERT INTO alert_matches (alert_id, dorm_id, match_reason) VALUES (?, ?, ?)"
      ).run(alert.id, dorm.id, reason);
      result.matchesInserted += 1;
      result.byReason[reason] = (result.byReason[reason] ?? 0) + 1;
    }
  }
  return result;
}
