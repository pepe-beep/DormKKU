// DormKKU Routes: /api/admin (Phase 5) — RBAC role 'admin' เท่านั้น
import { Router } from "express";
import type { DatabaseSync } from "node:sqlite";
import { requireAuth, requireRole, type AuthedRequest } from "../middleware/auth.js";

export function adminRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get(
    "/api/admin/crawl-status",
    requireAuth(db),
    requireRole("admin"),
    (_req: AuthedRequest, res) => {
      const runs = db
        .prepare(
          `SELECT id, source_name, started_at, finished_at, status,
                  items_discovered, items_new, items_updated, items_skipped, items_failed, error_summary
           FROM crawl_runs ORDER BY id DESC LIMIT 30`
        )
        .all();
      const totals = db
        .prepare(
          `SELECT source_name,
                  COUNT(*) AS runs,
                  SUM(items_new) AS total_new,
                  SUM(items_failed) AS total_failed
           FROM crawl_runs GROUP BY source_name ORDER BY source_name`
        )
        .all();
      res.json({ runs, totals });
    }
  );

  return router;
}
