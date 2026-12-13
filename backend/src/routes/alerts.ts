// DormKKU Routes: /api/alerts (Phase 5)
// แจ้งเตือนหอตามเงื่อนไข — Auth + PDPA 'alert_subscription' + matcher เติม alert_matches หลัง crawl
import { Router } from "express";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { getActiveConsentId, requireActiveConsent } from "../middleware/pdpa.js";

const alertSchema = z.object({
  name: z.string().trim().min(1).max(80),
  queryText: z.string().trim().max(200).optional().default(""),
  maxPrice: z.number().int().nonnegative().max(100000).optional().nullable(),
  genderPolicy: z.enum(["any", "female", "male"]).optional().default("any"),
  landmarkKey: z.string().trim().max(60).optional().default(""),
  maxDistKm: z.number().nonnegative().max(50).optional().nullable(),
});

export function alertsRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get("/api/alerts", requireAuth(db), (req: AuthedRequest, res) => {
    const alerts = db
      .prepare(
        `SELECT id, name, query_text, max_price, gender_policy, landmark_key, max_dist_km, active, created_at
         FROM alerts WHERE user_id = ? ORDER BY id DESC`
      )
      .all(req.user!.id);
    res.json({ alerts });
  });

  router.post("/api/alerts", requireAuth(db), requireActiveConsent(db, "alert_subscription"), (req: AuthedRequest, res) => {
    const parsed = alertSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "BAD_REQUEST", issues: parsed.error.issues.map((i) => ({ path: i.path, message: i.message })) });
      return;
    }
    const consentId = getActiveConsentId(db, req.user!.id, "alert_subscription");
    if (consentId === null) {
      res.status(403).json({ error: "PDPA_CONSENT_REQUIRED", purpose: "alert_subscription" });
      return;
    }
    const a = parsed.data;
    const info = db
      .prepare(
        `INSERT INTO alerts (user_id, name, query_text, max_price, gender_policy, landmark_key, max_dist_km, consent_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(req.user!.id, a.name, a.queryText, a.maxPrice ?? null, a.genderPolicy, a.landmarkKey, a.maxDistKm ?? null, consentId);
    res.status(201).json({ id: Number(info.lastInsertRowid), ...a });
  });

  router.delete("/api/alerts/:id", requireAuth(db), (req: AuthedRequest, res) => {
    const info = db
      .prepare("DELETE FROM alerts WHERE id = ? AND user_id = ?")
      .run(Number(req.params.id), req.user!.id);
    if (Number(info.changes) === 0) {
      // ไม่เปิดเผยว่ามีแต่ไม่ใช่ของเจ้าของ (กัน IDOR enumeration)
      res.status(404).json({ error: "NOT_FOUND" });
      return;
    }
    res.json({ ok: true });
  });

  router.get("/api/alerts/matches", requireAuth(db), requireActiveConsent(db, "alert_subscription"), (req: AuthedRequest, res) => {
    const matches = db
      .prepare(
        `SELECT m.id, m.alert_id, m.dorm_id, m.match_reason, m.seen, m.matched_at,
                d.name AS dorm_name, d.phone, d.availability_status, d.freshness_tier
         FROM alert_matches m
         JOIN alerts a ON a.id = m.alert_id
         JOIN dorms d ON d.id = m.dorm_id
         WHERE a.user_id = ?
         ORDER BY m.matched_at DESC LIMIT 100`
      )
      .all(req.user!.id);
    res.json({ matches });
  });

  router.patch("/api/alerts/matches/:id/seen", requireAuth(db), requireActiveConsent(db, "alert_subscription"), (req: AuthedRequest, res) => {
    const info = db
      .prepare(
        `UPDATE alert_matches SET seen = 1
         WHERE id = ? AND alert_id IN (SELECT id FROM alerts WHERE user_id = ?)`
      )
      .run(Number(req.params.id), req.user!.id);
    if (Number(info.changes) === 0) {
      res.status(404).json({ error: "NOT_FOUND" });
      return;
    }
    res.json({ ok: true });
  });

  return router;
}
