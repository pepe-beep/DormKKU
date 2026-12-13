// DormKKU Routes: /api/pdpa (Phase 5)
// policy / consent / ถอนความยินยอม (PDPA ม.7/2562)
import { Router } from "express";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { hasActiveConsent } from "../middleware/pdpa.js";

export const PDPA_POLICY_VERSION = "2026-12-13";

export const PDPA_POLICY = {
  version: PDPA_POLICY_VERSION,
  controller: "DormKKU (โครงงาน SC310006 ม.ขอนแก่น)",
  purposes: {
    account: "จัดการบัญชีผู้ใช้และยืนยันตัวตน (จำเป็นต่อการใช้บริการ)",
    status_report: "แสดงชื่อผู้รายงานสถานะห้องพักชุมชนให้ผู้ใช้อื่นเห็น",
    alert_subscription: "จับคู่และแจ้งเตือนหอพักตามเงื่อนไขที่บันทึกไว้",
  },
  retention: "ข้อมูลเซสชันและความยินยอมถูกเก็บเท่าที่จำเป็น; ถอนความยินยอมได้ทุกเมื่อ ผลมีผลทันที",
  rights: ["เข้าถึงข้อมูลตนเอง", "แก้ไขให้ถูกต้อง", "เพิกถอนความยินยอม", "ขอลบบัญชี"],
};

const consentSchema = z.object({
  purpose: z.enum(["status_report", "alert_subscription"]),
});

export function pdpaRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get("/api/pdpa/policy", (_req, res) => {
    res.json(PDPA_POLICY);
  });

  router.post("/api/pdpa/consent", requireAuth(db), (req: AuthedRequest, res) => {
    const parsed = consentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "BAD_REQUEST", issues: parsed.error.issues.map((i) => ({ path: i.path, message: i.message })) });
      return;
    }
    const { purpose } = parsed.data;
    if (hasActiveConsent(db, req.user!.id, purpose)) {
      res.status(200).json({ ok: true, alreadyActive: true });
      return;
    }
    db.prepare(
      "INSERT INTO pdpa_consents (user_id, purpose, policy_version, accepted) VALUES (?, ?, ?, 1)"
    ).run(req.user!.id, purpose, PDPA_POLICY_VERSION);
    res.status(201).json({ ok: true, purpose, policyVersion: PDPA_POLICY_VERSION });
  });

  router.delete("/api/pdpa/consent/:purpose", requireAuth(db), (req: AuthedRequest, res) => {
    const purpose = String(req.params.purpose);
    if (!["status_report", "alert_subscription", "account"].includes(purpose)) {
      res.status(400).json({ error: "BAD_REQUEST", issue: "purpose ไม่ถูกต้อง" });
      return;
    }
    const info = db
      .prepare(
        `UPDATE pdpa_consents SET revoked_at = datetime('now')
         WHERE user_id = ? AND purpose = ? AND revoked_at IS NULL`
      )
      .run(req.user!.id, purpose);
    res.json({ ok: true, revoked: Number(info.changes) });
  });

  return router;
}
