// DormKKU Security Headers (Phase 5)
// CSP + ป้องกัน sniffing/clickjacking — เสริมจาก headers พื้นฐานที่ app.ts ตั้งแล้ว
import type { NextFunction, Request, Response } from "express";

/** CSP สำหรับ JSON API ล้วน: ไม่โหลด resource ข้ามที่มา (frontend แยก origin ผ่าน CORS) */
const CSP = [
  "default-src 'self'",
  "img-src 'self' data: https:",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "connect-src 'self'",
  "frame-ancestors 'none'",
].join("; ");

export function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader("Content-Security-Policy", CSP);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "geolocation=(self), camera=(), microphone=()");
  next();
}

/** 500 ทั่วไปไม่เปิดเผย stack/message ภายใน */
export function hideErrors(err: Error, _req: Request, res: Response, _next: NextFunction): void {
  console.error("[Express Error]", err.message);
  res.status(500).json({ error: "Internal Server Error" });
}
