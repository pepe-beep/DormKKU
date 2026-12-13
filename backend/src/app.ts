import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import fs from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { BACKEND_ROOT, config } from "./config.js";
import { listTables } from "./db/database.js";
import { securityHeaders, hideErrors } from "./middleware/security.js";
import { rateLimit } from "./middleware/rateLimit.js";
import { dormsRouter } from "./routes/dorms.js";
import { authRouter } from "./routes/auth.js";
import { pdpaRouter } from "./routes/pdpa.js";
import { reportsRouter } from "./routes/reports.js";
import { alertsRouter } from "./routes/alerts.js";
import { adminRouter } from "./routes/admin.js";

export interface AppOptions {
  /** override ค่า rate limit ในเทสต์ (หน่วย ms/จำนวนครั้ง) */
  rateLimitGlobal?: { windowMs: number; max: number };
  rateLimitAuth?: { windowMs: number; max: number };
  /** โฟลเดอร์ frontend build (dist) ให้ backend เสิร์ฟเอง — deployment เครื่องเดียว/Termux */
  frontendDist?: string;
}

export function createApp(db: DatabaseSync, opts: AppOptions = {}) {
  const app = express();

  app.disable("x-powered-by");
  app.use(securityHeaders);

  app.use(
    cors({
      origin: config.corsOrigin.split(",").map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: "256kb" }));

  // Rate limit: global กันสแกนทั้ง API · auth แคบกว่ากัน brute-force password (เฉพาะ register/login)
  const globalL = opts.rateLimitGlobal ?? { windowMs: 60_000, max: 120 };
  const authL = opts.rateLimitAuth ?? { windowMs: 300_000, max: 20 };
  app.use("/api", rateLimit({ ...globalL, bucket: "global" }));
  const authLimiter = rateLimit({ ...authL, bucket: "auth" });

  app.get("/api/health", (_req, res) => {
    const tables = listTables(db);
    res.json({
      status: "ok",
      service: "dormkku-backend",
      db: "connected",
      tableCount: tables.length,
      tables,
      timestamp: new Date().toISOString(),
    });
  });

  app.use(authRouter(db, authLimiter));
  app.use(pdpaRouter(db));
  app.use(dormsRouter(db));
  app.use(reportsRouter(db));
  app.use(alertsRouter(db));
  app.use(adminRouter(db));

  // ---- Frontend build (deployment เครื่องเดียว เช่น Termux): ถ้ามี frontend/dist → เสิร์ฟเอง
  const frontendDist = opts.frontendDist ?? path.resolve(BACKEND_ROOT, "..", "frontend", "dist");
  if (fs.existsSync(path.join(frontendDist, "index.html"))) {
    app.use(express.static(frontendDist, { maxAge: "1h", index: "index.html" }));
    // SPA fallback: hash router ใช้ "/" เดียว แต่กัน refresh ตรง path อื่น (ไม่แตะ /api)
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      res.sendFile(path.join(frontendDist, "index.html"));
    });
  }

  app.use((_req, res) => {
    res.status(404).json({ error: "Not Found" });
  });

  app.use(hideErrors);

  return app;
}
