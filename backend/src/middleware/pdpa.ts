// DormKKU PDPA (Phase 5)
// requireActiveConsent: ต้องมีความยินยอมที่ยังไม่ถูกถอน ก่อนใช้ฟีเจอร์ที่เก็บข้อมูล
// (สิทธิ์ตาม PDPA ม.7/2562: เพิกถอนความยินยอมได้ทุกเมื่อ — ถอนแล้วฟีเจอร์เกี่ยวข้องถูกปฏิเสธทันที)
import type { NextFunction, Request, Response } from "express";
import type { DatabaseSync } from "node:sqlite";
import type { AuthedRequest } from "./auth.js";

export type ConsentPurpose = "status_report" | "alert_subscription" | "account";

/** เช็กความยินยอมล่าสุดของ user ต่อ purpose: accepted=1 และไม่มี revoked_at */
export function hasActiveConsent(db: DatabaseSync, userId: number, purpose: ConsentPurpose): boolean {
  const row = db
    .prepare(
      `SELECT accepted, revoked_at FROM pdpa_consents
       WHERE user_id = ? AND purpose = ?
       ORDER BY id DESC LIMIT 1`
    )
    .get(userId, purpose) as unknown as { accepted: number; revoked_at: string | null } | undefined;
  return !!row && row.accepted === 1 && row.revoked_at === null;
}

export function requireActiveConsent(db: DatabaseSync, purpose: ConsentPurpose) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: "UNAUTHORIZED" });
      return;
    }
    if (!hasActiveConsent(db, req.user.id, purpose)) {
      res.status(403).json({ error: "PDPA_CONSENT_REQUIRED", purpose });
      return;
    }
    next();
  };
}

/** ดึง consent id ล่าสุดที่ active (ใช้เป็น FK ตอนสร้าง status_reports/alerts) */
export function getActiveConsentId(db: DatabaseSync, userId: number, purpose: ConsentPurpose): number | null {
  const row = db
    .prepare(
      `SELECT id FROM pdpa_consents
       WHERE user_id = ? AND purpose = ? AND accepted = 1 AND revoked_at IS NULL
       ORDER BY id DESC LIMIT 1`
    )
    .get(userId, purpose) as unknown as { id: number } | undefined;
  return row?.id ?? null;
}
