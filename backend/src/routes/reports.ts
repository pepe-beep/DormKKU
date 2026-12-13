// DormKKU Routes: /api/dorms/:id/status-reports (Phase 5)
// รายงานสถานะห้องว่างจากชุมชน — Auth + PDPA 'status_report' เท่านั้น
// ความซื่อสัตย์: รายงานชุมชนไม่มีสิทธิ์ทับ availability_status ของ dorms (แสดงแยกต่างหาก)
import { Router } from "express";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { getActiveConsentId, requireActiveConsent } from "../middleware/pdpa.js";

const reportSchema = z.object({
  reportedStatus: z.enum(["vacant", "full"]),
  note: z.string().max(500).optional().default(""),
});

export function reportsRouter(db: DatabaseSync): Router {
  const router = Router();

  router.post(
    "/api/dorms/:id/status-reports",
    requireAuth(db),
    requireActiveConsent(db, "status_report"),
    (req: AuthedRequest, res) => {
      const dormId = String(req.params.id);
      const dorm = db.prepare("SELECT id FROM dorms WHERE id = ?").get(dormId);
      if (!dorm) {
        res.status(404).json({ error: "NOT_FOUND" });
        return;
      }
      const parsed = reportSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "BAD_REQUEST", issues: parsed.error.issues.map((i) => ({ path: i.path, message: i.message })) });
        return;
      }
      const consentId = getActiveConsentId(db, req.user!.id, "status_report");
      if (consentId === null) {
        res.status(403).json({ error: "PDPA_CONSENT_REQUIRED", purpose: "status_report" });
        return;
      }
      const info = db
        .prepare(
          "INSERT INTO status_reports (dorm_id, user_id, reported_status, note, consent_id) VALUES (?, ?, ?, ?, ?)"
        )
        .run(dormId, req.user!.id, parsed.data.reportedStatus, parsed.data.note, consentId);
      res.status(201).json({
        id: Number(info.lastInsertRowid),
        dormId,
        reportedStatus: parsed.data.reportedStatus,
        note: parsed.data.note,
      });
    }
  );

  router.get("/api/dorms/:id/status-reports", (req, res) => {
    const dormId = String(req.params.id);
    const dorm = db.prepare("SELECT id FROM dorms WHERE id = ?").get(dormId);
    if (!dorm) {
      res.status(404).json({ error: "NOT_FOUND" });
      return;
    }
    const reports = db
      .prepare(
        `SELECT r.reported_status, r.note, r.created_at, u.display_name
         FROM status_reports r JOIN users u ON u.id = r.user_id
         WHERE r.dorm_id = ? ORDER BY r.created_at DESC LIMIT 20`
      )
      .all(dormId);
    res.json({ reports });
  });

  return router;
}
