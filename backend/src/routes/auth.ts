// DormKKU Routes: /api/auth (Phase 5)
// register / login / logout / me — scrypt + HttpOnly session cookie
import { Router, type RequestHandler } from "express";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import {
  clearSessionCookie, createSession, destroySession, getUserFromRequest,
  hashPassword, parseSessionCookie, setSessionCookie, verifyPassword,
} from "../middleware/auth.js";
import { getActiveConsentId } from "../middleware/pdpa.js";
import { PDPA_POLICY_VERSION } from "./pdpa.js";

const registerSchema = z.object({
  email: z.string().trim().email().max(200),
  password: z.string().min(8).max(200),
  displayName: z.string().trim().min(2).max(80),
});

const loginSchema = z.object({
  email: z.string().trim().email().max(200),
  password: z.string().min(1).max(200),
});

/** authLimiter = rateLimit กัน brute-force (app ส่งมา; เทสต์ override ค่าได้) */
export function authRouter(db: DatabaseSync, authLimiter?: RequestHandler): Router {
  const router = Router();
  const limit = authLimiter ?? ((_req, _res, next) => next());

  router.post("/api/auth/register", limit, async (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "BAD_REQUEST", issues: parsed.error.issues.map((i) => ({ path: i.path, message: i.message })) });
      return;
    }
    const { email, password, displayName } = parsed.data;
    const exists = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
    if (exists) {
      res.status(400).json({ error: "EMAIL_EXISTS" });
      return;
    }
    const passwordHash = await hashPassword(password);
    const info = db
      .prepare("INSERT INTO users (email, password_hash, display_name, role) VALUES (?, ?, ?, 'student')")
      .run(email, passwordHash, displayName);
    const userId = Number(info.lastInsertRowid);
    // ความยินยอมขั้นต่ำ 'account' (จำเป็นต่อการมีบัญชี) — purpose อื่นผู้ใช้กดยินยอมเอง
    if (!getActiveConsentId(db, userId, "account")) {
      db.prepare(
        "INSERT INTO pdpa_consents (user_id, purpose, policy_version, accepted) VALUES (?, 'account', ?, 1)"
      ).run(userId, PDPA_POLICY_VERSION);
    }
    const { token } = createSession(db, userId);
    setSessionCookie(res, token, 7);
    res.status(201).json({ user: { id: userId, email, displayName, role: "student" } });
  });

  router.post("/api/auth/login", limit, async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "BAD_REQUEST", issues: parsed.error.issues.map((i) => ({ path: i.path, message: i.message })) });
      return;
    }
    const { email, password } = parsed.data;
    const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email) as
      | { id: number; email: string; password_hash: string; display_name: string; role: string }
      | undefined;
    if (!user || !(await verifyPassword(password, user.password_hash))) {
      res.status(401).json({ error: "INVALID_CREDENTIALS" });
      return;
    }
    const { token } = createSession(db, user.id);
    setSessionCookie(res, token, 7);
    res.json({ user: { id: user.id, email: user.email, displayName: user.display_name, role: user.role } });
  });

  router.post("/api/auth/logout", (req, res) => {
    const token = parseSessionCookie(req);
    if (token) destroySession(db, token);
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  router.get("/api/auth/session", (req, res) => {
    // 200 เสมอ — ใช้ตรวจสถานะตอนเปิดแอป (แทน /me ที่ 401 แล้ว browser บันทึก console error)
    const user = getUserFromRequest(db, req);
    if (!user) {
      res.json({ authenticated: false });
      return;
    }
    const consents = db
      .prepare("SELECT purpose, accepted, consented_at, revoked_at FROM pdpa_consents WHERE user_id = ? ORDER BY id")
      .all(user.id);
    res.json({ authenticated: true, user: { id: user.id, email: user.email, displayName: user.display_name, role: user.role }, consents });
  });

  router.get("/api/auth/me", (req, res) => {
    const user = getUserFromRequest(db, req);
    if (!user) {
      res.status(401).json({ error: "UNAUTHORIZED" });
      return;
    }
    const consents = db
      .prepare("SELECT purpose, accepted, consented_at, revoked_at FROM pdpa_consents WHERE user_id = ? ORDER BY id")
      .all(user.id);
    res.json({ user: { id: user.id, email: user.email, displayName: user.display_name, role: user.role }, consents });
  });

  return router;
}
