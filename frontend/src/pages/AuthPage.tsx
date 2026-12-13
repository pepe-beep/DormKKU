// หน้าเข้าสู่ระบบ/สมัครสมาชิก (Phase 8) + สถานะความยินยอมย่อ
import { useState } from "react";
import { api, ApiError, type User } from "../api.js";
import { useUser } from "../App.js";

const ERR_TH: Record<string, string> = {
  EMAIL_EXISTS: "อีเมลนี้ถูกใช้แล้ว — ไปหน้าเข้าสู่ระบบได้เลย",
  INVALID_CREDENTIALS: "อีเมลหรือรหัสผ่านไม่ถูกต้อง",
};

export function AuthPage() {
  const { me, refresh } = useUser();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  if (me) {
    return (
      <div className="page" data-testid="auth-profile">
        <h1>บัญชีของคุณ</h1>
        <p>
          {me.user.displayName} ({me.user.email}) — สิทธิ์ {me.user.role}
        </p>
        <h2>ความยินยอม PDPA</h2>
        <ul className="src-list">
          {me.consents.map((c) => (
            <li key={c.purpose}>
              {c.purpose}:{" "}
              {c.accepted && !c.revoked_at ? (
                <span className="badge green">ยินยอมอยู่</span>
              ) : (
                <span className="badge plain">ถอน/ไม่ยินยอม</span>
              )}
            </li>
          ))}
        </ul>
        <a className="btn ghost" href="#/privacy">
          จัดการนโยบายความเป็นส่วนตัว →
        </a>
      </div>
    );
  }

  const submit = async () => {
    setErr("");
    setBusy(true);
    try {
      const fn = mode === "login" ? api.login : api.register;
      const body = mode === "login" ? { email, password } : { email, password, displayName };
      await fn(body as Parameters<typeof fn>[0]);
      await refresh();
      // กลับหน้าที่พยายามใช้ก่อนล็อกอิน (แก้บั๊กที่ E2E จับ: next ใน hash query)
      const next = new URLSearchParams(window.location.hash.split("?")[1] ?? "").get("next");
      window.location.hash = next && next.startsWith("#") ? next : "#/";
    } catch (e) {
      if (e instanceof ApiError) {
        const code = String(e.body.error ?? "");
        setErr(ERR_TH[code] ?? (e.status === 400 ? "ข้อมูลไม่ครบ (รหัสผ่านต้องยาว ≥8 ตัวอักษร)" : `ผิดพลาด ${e.status}`));
      } else setErr("เชื่อมต่อไม่ได้ ลองอีกครั้ง");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page" data-testid="auth-page">
      <h1>{mode === "login" ? "เข้าสู่ระบบ" : "สมัครสมาชิก"}</h1>
      <p className="hint">
        สมาชิกใช้ได้: รายงานสถานะห้องว่างให้เพื่อน ๆ + ตั้งแจ้งเตือนหอว่างตามเงื่อนไข (หลักการ PDPA — ยินยอมก่อน ถอนได้ทุกเมื่อ)
      </p>
      <form
        className="report-form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {mode === "register" && (
          <label>
            ชื่อที่แสดง
            <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} required minLength={2} maxLength={80} data-testid="display-name" />
          </label>
        )}
        <label>
          อีเมล
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required data-testid="email" />
        </label>
        <label>
          รหัสผ่าน (≥8 ตัวอักษร)
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} data-testid="password" />
        </label>
        <button className="btn primary" type="submit" disabled={busy} data-testid="auth-submit">
          {busy ? "กำลัง…" : mode === "login" ? "เข้าสู่ระบบ" : "สมัครสมาชิก"}
        </button>
      </form>
      {err && (
        <p className="hint error" role="alert">
          {err}
        </p>
      )}
      <button
        className="btn ghost"
        onClick={() => {
          setMode(mode === "login" ? "register" : "login");
          setErr("");
        }}
        data-testid="auth-toggle"
      >
        {mode === "login" ? "ยังไม่มีบัญชี? สมัครสมาชิกที่นี่" : "มีบัญชีแล้ว? เข้าสู่ระบบ"}
      </button>
    </div>
  );
}

export type { User };
