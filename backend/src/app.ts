import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import type { DatabaseSync } from "node:sqlite";
import { config } from "./config.js";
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

  app.use((_req, res) => {
    res.status(404).json({ error: "Not Found" });
  });

  app.use(hideErrors);

  return app;
}
