// DormKKU Auth (Phase 5)
// crypto.scrypt (N=16384) + session token สุ่ม 32 ไบต์ (เก็บ sha256(token) ลง sessions.token_hash)
// Cookie: HttpOnly; SameSite=Lax; Path=/ + RBAC student/owner/admin
import { randomBytes, scrypt as scryptCb, createHash, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { NextFunction, Request, Response } from "express";
import type { DatabaseSync } from "node:sqlite";
import { config } from "../config.js";

const scrypt = promisify(scryptCb) as (
  password: string | Buffer,
  salt: string | Buffer,
  keylen: number
) => Promise<Buffer>;

export const SESSION_COOKIE = "dormkku_session";

export interface UserRow {
  id: number;
  email: string;
  password_hash: string;
  display_name: string;
  role: "student" | "owner" | "admin";
  created_at: string;
}

export interface AuthedRequest extends Request {
  user?: UserRow;
}

/** hash: `scrypt$<salt-hex>$<key-hex>` — ตรวจด้วย timingSafeEqual กัน timing attack */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${key.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, saltHex, keyHex] = stored.split("$");
  if (scheme !== "scrypt" || !saltHex || !keyHex) return false;
  const key = await scrypt(password, Buffer.from(saltHex, "hex"), 64);
  const expected = Buffer.from(keyHex, "hex");
  return key.length === expected.length && timingSafeEqual(key, expected);
}

export function sha256(s: string): string {
  return createHash("sha256").update(s).digest("hex");
}

export function parseSessionCookie(req: Request): string | null {
  const raw = req.headers.cookie ?? "";
  for (const part of raw.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === SESSION_COOKIE) return decodeURIComponent(rest.join("="));
  }
  return null;
}

export function setSessionCookie(res: Response, token: string, ttlDays: number): void {
  res.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${ttlDays * 86_400}`
  );
}

export function clearSessionCookie(res: Response): void {
  res.setHeader("Set-Cookie", `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
}

/** สร้าง session ใหม่ + คืน token ล้วน (เก็บใน DB เฉพาะ hash) */
export function createSession(db: DatabaseSync, userId: number): { token: string; expiresAt: string } {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + config.sessionTtlDays * 86_400_000).toISOString();
  db.prepare(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)"
  ).run(sha256(token), userId, expiresAt);
  return { token, expiresAt };
}

export function destroySession(db: DatabaseSync, token: string): void {
  db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256(token));
}

/** resolve req.user จาก cookie (ไ่ม่ throw) */
export function getUserFromRequest(db: DatabaseSync, req: Request): UserRow | null {
  const token = parseSessionCookie(req);
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.password_hash, u.display_name, u.role, u.created_at
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > datetime('now')`
    )
    .get(sha256(token)) as unknown as UserRow | undefined;
  return row ?? null;
}

/** middleware: 401 เมื่อไม่มี session ที่ยังไม่หมดอายุ */
export function requireAuth(db: DatabaseSync) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    const user = getUserFromRequest(db, req);
    if (!user) {
      res.status(401).json({ error: "UNAUTHORIZED" });
      return;
    }
    req.user = user;
    next();
  };
}

/** middleware RBAC: ต้องผ่าน requireAuth ก่อน */
export function requireRole(...roles: Array<UserRow["role"]>) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: "UNAUTHORIZED" });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: "FORBIDDEN", needRole: roles });
      return;
    }
    next();
  };
}
