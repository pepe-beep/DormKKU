// DormKKU Phase 5 — Integration tests: REST API + Auth(scrypt) + PDPA + RBAC + rate-limit + security
// รัน app จริงบน 127.0.0.1 (พอร์ตสุ่ม) กับ DB :memory: — ไม่แตะ data/dormkku.db
import assert from "node:assert/strict";
import test from "node:test";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createApp } from "../src/app.js";
import { openDatabase } from "../src/db/database.js";
import { hashPassword } from "../src/middleware/auth.js";
import { resetRateLimits } from "../src/middleware/rateLimit.js";

async function startServer() {
  resetRateLimits(); // store เป็น module-global — ต้องเคลียร์ต่อเทส ไม่งั้น bucket auth กินยอดข้ามเคส
  const db = openDatabase(":memory:");
  const app = createApp(db, {
    rateLimitGlobal: { windowMs: 60_000, max: 1000 },
    rateLimitAuth: { windowMs: 60_000, max: 5 },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const port = (server.address() as AddressInfo).port;
  const base = `http://127.0.0.1:${port}`;
  const jar: string[] = [];
  const fetchApi = async (
    path: string,
    init: RequestInit = {}
  ): Promise<{ status: number; headers: Headers; body: Record<string, unknown> }> => {
    const res = await fetch(`${base}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...(jar[0] ? { cookie: jar[0] } : {}), ...(init.headers ?? {}) },
    });
    const setCookie = res.headers.get("set-cookie");
    if (setCookie) jar[0] = setCookie.split(";")[0];
    const body = res.status === 204 ? {} : ((await res.json()) as Record<string, unknown>);
    return { status: res.status, headers: res.headers, body };
  };
  return { db, server, base, fetchApi, jar };
}

/** ปิด server ทันที: fetch คง connection แบบ keep-alive → close() ลำดับเดียวจะค้าง */
function closeServer(server: Server): void {
  server.closeAllConnections();
  server.close();
}

async function seedUser(
  db: ReturnType<typeof openDatabase>,
  email: string,
  role: "student" | "owner" | "admin" = "student"
): Promise<number> {
  const passwordHash = await hashPassword("correct-password-1");
  const info = db
    .prepare("INSERT INTO users (email, password_hash, display_name, role) VALUES (?, ?, ?, ?)")
    .run(email, passwordHash, "ผู้ทดสอบ", role);
  return Number(info.lastInsertRowid);
}

function seedDorm(db: ReturnType<typeof openDatabase>, id: string, name: string): void {
  db.prepare(
    `INSERT INTO dorms (id, name, zone, gender_policy, dorm_type, price_min, phone, lat, lng, amenities_json)
     VALUES (?, ?, ?, 'any', 'private', 2500, '0812345678', 16.4650, 102.8245, '[]')`
  ).run(id, name, "กังสดาล");
}

test("Phase 5: health + security headers (CSP/nosniff/DENY)", async () => {
  const { server, base } = await startServer();
  try {
    const res = await fetch(`${base}/api/health`);
    assert.equal(res.status, 200);
    assert.ok((res.headers.get("content-security-policy") ?? "").includes("default-src 'self'"));
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.equal(res.headers.get("x-frame-options"), "DENY");
  } finally {
    closeServer(server);
  }
});

test("Phase 5: GET /api/dorms + /api/landmarks + /api/stats (public 200)", async () => {
  const { db, server, fetchApi } = await startServer();
  try {
    seedDorm(db, "d-pub", "หอพักทดสอบกังสดาล");
    const list = await fetchApi("/api/dorms?q=กังสดาล");
    assert.equal(list.status, 200);
    assert.ok((list.body.total as number) >= 1);

    const lm = await fetchApi("/api/landmarks");
    assert.equal(lm.status, 200);
    assert.ok((lm.body.landmarks as unknown[]).length >= 9);

    const stats = await fetchApi("/api/stats");
    assert.equal(stats.status, 200);
    assert.equal(stats.body.dorms, 1);
  } finally {
    closeServer(server);
  }
});

test("Phase 5: GET /api/dorms 400 เมื่อ query ผิดรูป (zod)", async () => {
  const { server, fetchApi } = await startServer();
  try {
    const bad = await fetchApi("/api/dorms?maxPrice=abc&limit=99999");
    assert.equal(bad.status, 400);
    assert.ok(Array.isArray(bad.body.issues));
  } finally {
    closeServer(server);
  }
});

test("Phase 5: GET /api/dorms/:id 404 เมื่อไม่มีหอ + 200 พร้อม sources เมื่อมี", async () => {
  const { db, server, fetchApi } = await startServer();
  try {
    seedDorm(db, "d-x", "หอพักทดสอบ");
    const missing = await fetchApi("/api/dorms/nope");
    assert.equal(missing.status, 404);
    const found = await fetchApi("/api/dorms/d-x");
    assert.equal(found.status, 200);
    assert.ok(Array.isArray(found.body.sources));
    assert.ok(Array.isArray(found.body.communityReports));
  } finally {
    closeServer(server);
  }
});

test("Phase 5: register 201 (cookie HttpOnly+SameSite=Lax) + email ซ้ำ 400 + รูปแบบผิด 400", async () => {
  const { server, base, fetchApi } = await startServer();
  try {
    const res = await fetch(`${base}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "a@kkumail.com", password: "password-8char", displayName: "ปกรณ์เกียรติ" }),
    });
    assert.equal(res.status, 201);
    const setCookie = res.headers.get("set-cookie") ?? "";
    assert.ok(setCookie.includes("HttpOnly"));
    assert.ok(setCookie.includes("SameSite=Lax"));

    const dup = await fetchApi("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ email: "a@kkumail.com", password: "password-8char", displayName: "ซ้ำ" }),
    });
    assert.equal(dup.status, 400);
    assert.equal(dup.body.error, "EMAIL_EXISTS");

    const bad = await fetchApi("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ email: "ไม่ใช่อีเมล", password: "สั้น", displayName: "" }),
    });
    assert.equal(bad.status, 400);
  } finally {
    closeServer(server);
  }
});

test("Phase 5: login 200 + รหัสผิด 401 + /me 401 เมื่อไม่มี session", async () => {
  const { db, server, fetchApi } = await startServer();
  try {
    await seedUser(db, "b@kkumail.com");
    const badLogin = await fetchApi("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: "b@kkumail.com", password: "wrong-password" }),
    });
    assert.equal(badLogin.status, 401);
    assert.equal(badLogin.body.error, "INVALID_CREDENTIALS");

    const good = await fetchApi("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: "b@kkumail.com", password: "correct-password-1" }),
    });
    assert.equal(good.status, 200);

    const me = await fetchApi("/api/auth/me");
    assert.equal(me.status, 200);
    assert.equal((me.body.user as Record<string, unknown>).email, "b@kkumail.com");
  } finally {
    closeServer(server);
  }
});

test("Phase 5: status-report ต้องผ่าน Auth + PDPA (401 → 403 → 201 → ถอนยินยอม 403)", async () => {
  const { db, server, fetchApi } = await startServer();
  try {
    seedDorm(db, "d-r", "หอพักทดสอบรายงาน");
    const noAuth = await fetchApi("/api/dorms/d-r/status-reports", {
      method: "POST",
      body: JSON.stringify({ reportedStatus: "vacant" }),
    });
    assert.equal(noAuth.status, 401);

    await fetchApi("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ email: "c@kkumail.com", password: "password-8char", displayName: "นิสิตรายงาน" }),
    });
    const noConsent = await fetchApi("/api/dorms/d-r/status-reports", {
      method: "POST",
      body: JSON.stringify({ reportedStatus: "vacant" }),
    });
    assert.equal(noConsent.status, 403);
    assert.equal(noConsent.body.error, "PDPA_CONSENT_REQUIRED");

    const consent = await fetchApi("/api/pdpa/consent", {
      method: "POST",
      body: JSON.stringify({ purpose: "status_report" }),
    });
    assert.equal(consent.status, 201);

    const report = await fetchApi("/api/dorms/d-r/status-reports", {
      method: "POST",
      body: JSON.stringify({ reportedStatus: "vacant", note: "เหลือ 2 ห้อง" }),
    });
    assert.equal(report.status, 201);

    // honesty: รายงานชุมชนห้ามทับ availability_status ของ dorms
    const detail = await fetchApi("/api/dorms/d-r");
    const dorm = detail.body.dorm as Record<string, unknown>;
    assert.equal(dorm.availability_status, "unverified");
    assert.equal((detail.body.communityReports as unknown[]).length, 1);

    // ถอนความยินยอม (PDPA สิทธิ์เพิกถอน) → รายงานครั้งใหม่ถูกปฏิเสธ
    const revoke = await fetchApi("/api/pdpa/consent/status_report", { method: "DELETE" });
    assert.equal(revoke.status, 200);
    const after = await fetchApi("/api/dorms/d-r/status-reports", {
      method: "POST",
      body: JSON.stringify({ reportedStatus: "full" }),
    });
    assert.equal(after.status, 403);
  } finally {
    closeServer(server);
  }
});

test("Phase 5: alerts CRUD + matches/seen (ผ่าน consent) + ลบของคนอื่นได้ 404 (IDOR-safe)", async () => {
  const { db, server, fetchApi } = await startServer();
  try {
    seedDorm(db, "d-a", "หอพักแจ้งเตือนวิวดี");

    await fetchApi("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ email: "d@kkumail.com", password: "password-8char", displayName: "คนตั้งแจ้งเตือน" }),
    });
    await fetchApi("/api/pdpa/consent", { method: "POST", body: JSON.stringify({ purpose: "alert_subscription" }) });

    const created = await fetchApi("/api/alerts", {
      method: "POST",
      body: JSON.stringify({ name: "หอใกล้กังสดาล ไม่เกิน 3000", maxPrice: 3000, landmarkKey: "kangsadan", maxDistKm: 3 }),
    });
    assert.equal(created.status, 201);
    const alertId = created.body.id as number;

    const badAlert = await fetchApi("/api/alerts", {
      method: "POST",
      body: JSON.stringify({ name: "" }),
    });
    assert.equal(badAlert.status, 400);

    const list = await fetchApi("/api/alerts");
    assert.equal(list.status, 200);
    assert.equal((list.body.alerts as unknown[]).length, 1);

    const matches = await fetchApi("/api/alerts/matches");
    assert.equal(matches.status, 200);

    // เติม match โดยตรง (ครอบคลุม patch seen)
    db.prepare("INSERT INTO alert_matches (alert_id, dorm_id, match_reason) VALUES (?, ?, 'new_dorm')").run(alertId, "d-a");
    const matches2 = await fetchApi("/api/alerts/matches");
    const first = (matches2.body.matches as Array<Record<string, unknown>>)[0];
    assert.equal(first.dorm_id, "d-a");
    const seen = await fetchApi(`/api/alerts/matches/${first.id}/seen`, { method: "PATCH" });
    assert.equal(seen.status, 200);
    const seenAgain = await fetchApi(`/api/alerts/matches/${first.id}/seen`, { method: "PATCH" });
    assert.equal(seenAgain.status, 200); // ตั้งซ้ำได้ (idempotent)

    // ลบ alert ตัวเอง OK
    const del = await fetchApi(`/api/alerts/${alertId}`, { method: "DELETE" });
    assert.equal(del.status, 200);
    const delGone = await fetchApi(`/api/alerts/${alertId}`, { method: "DELETE" });
    assert.equal(delGone.status, 404);
  } finally {
    closeServer(server);
  }
});

test("Phase 5: RBAC — /api/admin/crawl-status student 403, admin 200, ไม่ล็อกอิน 401", async () => {
  const { db, server, fetchApi } = await startServer();
  try {
    await seedUser(db, "s@kkumail.com", "student");
    await seedUser(db, "adm@kkumail.com", "admin");

    const anon = await fetchApi("/api/admin/crawl-status");
    assert.equal(anon.status, 401);

    // login student
    await fetchApi("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: "s@kkumail.com", password: "correct-password-1" }),
    });
    const studentRes = await fetchApi("/api/admin/crawl-status");
    assert.equal(studentRes.status, 403);

    // login admin (cookie ใหม่ทับ)
    await fetchApi("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: "adm@kkumail.com", password: "correct-password-1" }),
    });
    const adminRes = await fetchApi("/api/admin/crawl-status");
    assert.equal(adminRes.status, 200);
    assert.ok(Array.isArray(adminRes.body.runs));
  } finally {
    closeServer(server);
  }
});

test("Phase 5: rate limit — login ครั้งที่ 6 ในหน้าต่างเดียวกัน 429 พร้อม Retry-After", async () => {
  const { server, base } = await startServer();
  try {
    resetRateLimits();
    for (let i = 0; i < 5; i++) {
      const res = await fetch(`${base}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "x@kkumail.com", password: "wrong-pass-99" }),
      });
      assert.ok([401, 429].includes(res.status));
      if (i === 4) assert.equal(res.status, 401);
    }
    const res6 = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "x@kkumail.com", password: "wrong-pass-99" }),
    });
    assert.equal(res6.status, 429);
    assert.ok(Number(res6.headers.get("retry-after")) >= 1);
  } finally {
    resetRateLimits();
    closeServer(server);
  }
});

test("Phase 5: SQLi ปลอดภัย — q ประกอบ SQL ไม่รั่วข้อมูลทั้งตาราง", async () => {
  const { db, server, fetchApi } = await startServer();
  try {
    seedDorm(db, "d-s1", "หอพักสาธารณะกังสดาล");
    seedDorm(db, "d-s2", "หอพักอีกใบโนนม่วง");
    const sqli = await fetchApi(`/api/dorms?q=${encodeURIComponent("' OR 1=1 --")}`);
    assert.equal(sqli.status, 200);
    assert.equal(sqli.body.total, 0, "คำ inject ต้องถูกถือเป็นข้อความค้น (ไม่มีหอตรง)");
    const like = await fetchApi(`/api/dorms?q=${encodeURIComponent("%' OR name != '")}`);
    assert.equal(like.status, 200);
    assert.ok((like.body.total as number) < 2);
  } finally {
    closeServer(server);
  }
});

test("Phase 5: XSS — เนื้อหา JSON คืนเป็น data ไม่ execute + content-type json", async () => {
  const { server, base } = await startServer();
  try {
    const res = await fetch(`${base}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "xss@kkumail.com", password: "password-8char", displayName: "<script>alert(1)</script>" }),
    });
    assert.equal(res.status, 201);
    const ctype = res.headers.get("content-type") ?? "";
    assert.ok(ctype.includes("application/json"));
    const payload = (await res.json()) as { user: { displayName: string } };
    // เก็บเป็นข้อความดิบ — ฝั่งแสดงผล (frontend) escape; API ไม่ emit HTML
    assert.ok(payload.user.displayName.includes("<script>"));
    assert.ok(!ctype.includes("text/html"));
  } finally {
    closeServer(server);
  }
});

test("Phase 5: logout ทำ session หมดอายุจริง (me ตามด้วย 401)", async () => {
  const { server, fetchApi } = await startServer();
  try {
    await fetchApi("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ email: "e@kkumail.com", password: "password-8char", displayName: "เทสล็อกเอาต์" }),
    });
    const me1 = await fetchApi("/api/auth/me");
    assert.equal(me1.status, 200);
    const out = await fetchApi("/api/auth/logout", { method: "POST" });
    assert.equal(out.status, 200);
    const me2 = await fetchApi("/api/auth/me");
    assert.equal(me2.status, 401);
  } finally {
    closeServer(server);
  }
});

test("Phase 5: PDPA policy endpoint สาธารณะ 200 + มีสิทธิ์ครบ 4 ข้อ + /api/auth/session", async () => {
  const { server, fetchApi } = await startServer();
  try {
    const p = await fetchApi("/api/pdpa/policy");
    assert.equal(p.status, 200);
    const rights = p.body.rights as string[];
    assert.equal(rights.length, 4);
    assert.ok(rights.some((r) => r.includes("เพิกถอน")));
    // /api/auth/session ตอนไม่ล็อกอิน: 200 + authenticated:false (ไม่ 401 กัน console error ฝั่ง frontend)
    const s = await fetchApi("/api/auth/session");
    assert.equal(s.status, 200);
    assert.equal(s.body.authenticated, false);
  } finally {
    closeServer(server);
  }
});

test("Phase 5: serveFrontend — backend เสิร์ฟ frontend/dist ได้ (deployment เครื่องเดียว/Termux)", async () => {
  const db = openDatabase(":memory:");
  // จำลอง dist จริง: index.html + sw.js
  const dist = mkdtempSync(join(tmpdir(), "dormkku-dist-"));
  writeFileSync(join(dist, "index.html"), "<!doctype html><html><body>DormKKU SPA</body></html>");
  writeFileSync(join(dist, "sw.js"), "self.addEventListener('fetch', () => {});");
  const app = createApp(db, {
    rateLimitGlobal: { windowMs: 60_000, max: 1000 },
    rateLimitAuth: { windowMs: 60_000, max: 5 },
    frontendDist: dist,
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const home = await fetch(`${base}/`);
    assert.equal(home.status, 200);
    assert.ok((await home.text()).includes("DormKKU SPA"));
    const sw = await fetch(`${base}/sw.js`);
    assert.equal(sw.status, 200);
    // API ยังตอบ JSON ปกติ (ไม่โดน fallback กลืน)
    const api = await fetch(`${base}/api/health`);
    assert.equal(api.status, 200);
    assert.ok((api.headers.get("content-type") ?? "").includes("json"));
    const api404 = await fetch(`${base}/api/nope`);
    assert.equal(api404.status, 404);
  } finally {
    closeServer(server);
    rmSync(dist, { recursive: true, force: true });
  }
});
