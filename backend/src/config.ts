import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const BACKEND_ROOT = path.resolve(__dirname, "..");

export const config = {
  port: Number(process.env.PORT ?? 3001),
  dbPath: process.env.DB_PATH
    ? path.resolve(BACKEND_ROOT, process.env.DB_PATH)
    : path.resolve(BACKEND_ROOT, "data", "dormkku.db"),
  corsOrigin: process.env.CORS_ORIGIN ?? "http://localhost:5173",
  sessionTtlDays: Number(process.env.SESSION_TTL_DAYS ?? 7),
  crawlerUa:
    process.env.CRAWLER_UA ?? "DormKKU-Academic-Crawler/1.0 (+SC310006 KKU)",
};
