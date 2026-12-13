// DormKKU Rate Limit (Phase 5)
// Sliding-window in-memory ต่อ IP — กัน brute-force login/สแกน API (ไม่พึ่ง dependency นอก)
import type { NextFunction, Request, Response } from "express";

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  /** ชื่อ bucket ให้แต่ละ endpoint group นับแยก (เช่น auth แยกจาก global) */
  bucket?: string;
}

interface HitStore {
  hits: Map<string, number[]>;
  lastSweep: number;
}

const stores = new Map<string, HitStore>();

function sweep(store: HitStore, now: number, windowMs: number): void {
  for (const [key, arr] of store.hits) {
    const alive = arr.filter((t) => now - t < windowMs);
    if (alive.length === 0) store.hits.delete(key);
    else store.hits.set(key, alive);
  }
  store.lastSweep = now;
}

export function rateLimit(options: RateLimitOptions) {
  const bucket = options.bucket ?? "global";
  let store = stores.get(bucket);
  if (!store) {
    store = { hits: new Map(), lastSweep: Date.now() };
    stores.set(bucket, store);
  }
  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    if (now - store.lastSweep > options.windowMs) sweep(store, now, options.windowMs);
    const key = `${bucket}:${req.ip ?? "unknown"}`;
    const arr = (store.hits.get(key) ?? []).filter((t) => now - t < options.windowMs);
    if (arr.length >= options.max) {
      const retryAfterSec = Math.ceil((options.windowMs - (now - arr[0])) / 1000);
      res.setHeader("Retry-After", String(Math.max(1, retryAfterSec)));
      res.status(429).json({ error: "TOO_MANY_REQUESTS", retryAfterSec });
      return;
    }
    arr.push(now);
    store.hits.set(key, arr);
    next();
  };
}

/** ใช้ในเทสต์: เคลียร์ bucket ทั้งหมดระหว่างเคส */
export function resetRateLimits(): void {
  for (const store of stores.values()) store.hits.clear();
}
