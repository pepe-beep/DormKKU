// DormKKU Routes: /api/dorms (Phase 5)
// Public read: list (smartSearch) + detail (รวม dorm_sources + status_reports ล่าสุด)
import { Router } from "express";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { smartSearch, type SmartSearchParams, type SortMode } from "../search/smartSearch.js";
import { LANDMARKS } from "../search/landmarks.js";

const SORTS: SortMode[] = ["relevance", "price_asc", "price_desc", "distance", "freshness"];

const listQuerySchema = z.object({
  q: z.string().max(200).optional(),
  minPrice: z.coerce.number().int().nonnegative().optional(),
  maxPrice: z.coerce.number().int().nonnegative().optional(),
  zone: z.string().max(100).optional(),
  gender: z.enum(["any", "female", "male"]).optional(),
  dormType: z.enum(["private", "kku_central", "kku_network"]).optional(),
  freshness: z.enum(["fresh_14d", "recent_6m", "stale_6m"]).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  landmark: z.string().max(100).optional(),
  maxDistKm: z.coerce.number().nonnegative().max(50).optional(),
  amenities: z.string().max(300).optional(),
  maxElectric: z.coerce.number().positive().max(50).optional(),
  maxWater: z.coerce.number().positive().max(1000).optional(),
  sort: z.custom<SortMode>((v) => SORTS.includes(v as SortMode)).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

function parseNumberParams(raw: Record<string, unknown>): Record<string, unknown> {
  // Express query อาจเป็น array (เช่น ?a=1&a=2) — ตัดให้เหลือค่าแรกเพื่อ zod ตรวจ
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) out[k] = Array.isArray(v) ? v[0] : v;
  return out;
}

export function dormsRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get("/api/landmarks", (_req, res) => {
    res.json({
      landmarks: LANDMARKS.map((l) => ({
        key: l.key,
        name: l.name,
        shortName: l.shortName,
        category: l.category,
        lat: l.lat,
        lng: l.lng,
      })),
    });
  });

  router.get("/api/stats", (_req, res) => {
    const totals = db
      .prepare(
        `SELECT COUNT(*) AS dorms,
           SUM(CASE WHEN phone != '' THEN 1 ELSE 0 END) AS withPhone,
           SUM(CASE WHEN lat IS NOT NULL THEN 1 ELSE 0 END) AS withCoords,
           SUM(CASE WHEN availability_status = 'vacant' THEN 1 ELSE 0 END) AS reportedVacant
         FROM dorms`
      )
      .get() as { dorms: number; withPhone: number | null; withCoords: number | null; reportedVacant: number | null };
    const freshness = db
      .prepare("SELECT freshness_tier, COUNT(*) AS n FROM dorms GROUP BY freshness_tier")
      .all() as Array<{ freshness_tier: string; n: number }>;
    const sources = db
      .prepare("SELECT source_name, COUNT(*) AS n FROM dorm_sources GROUP BY source_name ORDER BY source_name")
      .all() as Array<{ source_name: string; n: number }>;
    const lastRun = db
      .prepare("SELECT source_name, status, finished_at FROM crawl_runs ORDER BY id DESC LIMIT 1")
      .get() as { source_name: string; status: string; finished_at: string | null } | undefined;
    res.json({
      ...totals,
      withPhone: totals.withPhone ?? 0,
      withCoords: totals.withCoords ?? 0,
      reportedVacant: totals.reportedVacant ?? 0,
      freshness,
      sources,
      lastCrawl: lastRun ?? null,
    });
  });

  router.get("/api/dorms", (req, res) => {
    const parsed = listQuerySchema.safeParse(parseNumberParams(req.query as Record<string, unknown>));
    if (!parsed.success) {
      res.status(400).json({ error: "BAD_REQUEST", issues: parsed.error.issues.map((i) => ({ path: i.path, message: i.message })) });
      return;
    }
    const p = parsed.data;
    const amenities = p.amenities
      ? p.amenities.split(",").map((s) => s.trim()).filter(Boolean)
      : undefined;
    const params: SmartSearchParams = { ...p, amenities, sort: p.sort };
    const result = smartSearch(db, params);
    res.json({
      total: result.total,
      count: result.results.length,
      landmark: result.landmark,
      tookMs: result.tookMs,
      dorms: result.results,
    });
  });

  router.get("/api/dorms/:id", (req, res) => {
    const id = String(req.params.id);
    const dorm = db.prepare("SELECT * FROM dorms WHERE id = ?").get(id) as
      | Record<string, unknown>
      | undefined;
    if (!dorm) {
      res.status(404).json({ error: "NOT_FOUND" });
      return;
    }
    const sources = db
      .prepare("SELECT source_name, source_external_id, source_url, raw_name, raw_price_min, raw_price_max, source_updated_at, fetched_at FROM dorm_sources WHERE dorm_id = ?")
      .all(id);
    // รายงานชุมชน: แสดงแยกจากสถานะจากแหล่งข้อมูล (ความซื่อสัตย์ — ไม่ทับ availability_status)
    const reports = db
      .prepare(
        `SELECT r.reported_status, r.note, r.created_at, u.display_name
         FROM status_reports r JOIN users u ON u.id = r.user_id
         WHERE r.dorm_id = ? ORDER BY r.created_at DESC LIMIT 5`
      )
      .all(id);
    res.json({ dorm, sources, communityReports: reports });
  });

  return router;
}
