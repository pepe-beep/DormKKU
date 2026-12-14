// หน้าแจ้งเตือน (Phase 8): สร้าง/ลบ alert + รายการ match และปุ่มอ่านแล้ว — Auth + PDPA guided
import { useCallback, useEffect, useState } from "react";
import { api, ApiError, type AlertMatch, type AlertRow, type Landmark } from "../api.js";
import { LoginPrompt, useUser } from "../App.js";

const REASON_TH: Record<string, string> = {
  new_dorm: "หอใหม่",
  price_drop: "ราคาลด",
  status_vacant: "มีห้องว่าง",
};

export function AlertsPage() {
  const { me, refresh } = useUser();
  const [alerts, setAlerts] = useState<AlertRow[]>([]);
  const [matches, setMatches] = useState<AlertMatch[]>([]);
  const [landmarks, setLandmarks] = useState<Landmark[]>([]);
  const [err, setErr] = useState("");
  const [needConsent, setNeedConsent] = useState(false);
  const [form, setForm] = useState({ name: "แจ้งเตือนหอในงบที่รับไหว", maxPrice: "3000", landmarkKey: "", maxDistKm: "3", genderPolicy: "any" });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!me) return;
    try {
      const [a, m, l] = await Promise.all([api.alerts(), api.alertMatches().catch(() => ({ matches: [] as AlertMatch[] })), api.landmarks()]);
      setAlerts(a.alerts);
      setMatches(m.matches);
      setLandmarks(l.landmarks);
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) setNeedConsent(true);
      else setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ");
    }
  }, [me]);

  useEffect(() => {
    void load();
  }, [load]);

  const create = async () => {
    setErr("");
    setNeedConsent(false);
    setBusy(true);
    try {
      await api.createAlert({
        name: form.name.trim() || "แจ้งเตือนของฉัน",
        maxPrice: form.maxPrice ? Number(form.maxPrice) : null,
        landmarkKey: form.landmarkKey,
        maxDistKm: form.landmarkKey ? Number(form.maxDistKm) : null,
        genderPolicy: form.genderPolicy,
      });
      await load();
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.status === 401) setErr("ต้องเข้าสู่ระบบก่อน");
        else if (e.status === 403 && String(e.body.error).includes("PDPA")) setNeedConsent(true);
        else setErr(`สร้างไม่สำเร็จ (${e.status})`);
      } else setErr("เชื่อมต่อไม่ได้");
    } finally {
      setBusy(false);
    }
  };

  const giveConsent = async () => {
    try {
      await api.giveConsent("alert_subscription");
      await refresh();
      setNeedConsent(false);
      await load();
    } catch {
      setErr("ยินยอมไม่สำเร็จ ลองอีกครั้ง");
    }
  };

  if (!me) {
    return (
      <div className="page">
        <h1>🔔 แจ้งเตือนหอว่าง</h1>
        <p className="hint">ตั้งเงื่อนไขไว้ เราจะจับคู่หอใหม่/ราคาลด/ห้องว่างให้ทุกครั้งที่อัปเดตข้อมูล</p>
        <LoginPrompt after="#/alerts" />
      </div>
    );
  }

  return (
    <div className="page" data-testid="alerts-page">
      <h1>🔔 แจ้งเตือนหอว่าง</h1>

      {needConsent && (
        <div className="report-form">
          <p className="hint error" role="alert">
            การแจ้งเตือนต้องใช้ความยินยอมของคุณ (เปลี่ยนใจภายหลังได้ที่{" "}
            <a className="footer-link" href="#/privacy">นโยบายความเป็นส่วนตัว</a>)
          </p>
          <button className="btn primary" onClick={giveConsent} data-testid="alert-consent-btn">
            ยินยอมรับการแจ้งเตือน
          </button>
        </div>
      )}

      <section>
        <h2>สร้างแจ้งเตือนใหม่</h2>
        <div className="report-form">
          <label>
            ชื่อเรียก
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={80} data-testid="alert-name" />
          </label>
          <label>
            งบไม่เกิน (บาท/เดือน)
            <input
              type="number"
              min={0}
              max={100000}
              value={form.maxPrice}
              onChange={(e) => setForm({ ...form, maxPrice: e.target.value })}
              data-testid="alert-max-price"
            />
          </label>
          <label>
            ใกล้แลนด์มาร์ก
            <select value={form.landmarkKey} onChange={(e) => setForm({ ...form, landmarkKey: e.target.value })} data-testid="alert-landmark">
              <option value="">ไม่ระบุ</option>
              {(
                [
                  ["zone", "ย่าน / ประตู มข."],
                  ["faculty", "คณะและวิทยาลัย มข."],
                  ["hub", "ศูนย์กลาง / โรงพยาบาล"],
                ] as const
              ).map(([cat, label]) => {
                const items = landmarks.filter((l) => (l.category ?? "zone") === cat);
                if (items.length === 0) return null;
                return (
                  <optgroup key={cat} label={label}>
                    {items.map((l) => (
                      <option key={l.key} value={l.key}>
                        {l.name}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
          </label>
          {form.landmarkKey && (
            <label>
              รัศมี (กม.)
              <input type="number" min={0.5} max={20} step={0.5} value={form.maxDistKm} onChange={(e) => setForm({ ...form, maxDistKm: e.target.value })} />
            </label>
          )}
          <label>
            เพศ
            <select value={form.genderPolicy} onChange={(e) => setForm({ ...form, genderPolicy: e.target.value })}>
              <option value="any">ทุกเพศ</option>
              <option value="female">หอหญิง</option>
              <option value="male">หอชาย</option>
            </select>
          </label>
          <button className="btn primary" onClick={create} disabled={busy || needConsent} data-testid="alert-create">
            {busy ? "กำลังสร้าง…" : "สร้างแจ้งเตือน"}
          </button>
          {err && (
            <p className="hint error" role="alert">
              {err}
            </p>
          )}
        </div>
      </section>

      <section>
        <h2>ของฉัน ({alerts.length})</h2>
        {alerts.length === 0 && <p className="hint">ยังไม่มีแจ้งเตือน</p>}
        <ul className="src-list" data-testid="alert-list">
          {alerts.map((a) => (
            <li key={a.id}>
              <strong>{a.name}</strong> — ≤{a.max_price ?? "—"} บาท
              {a.landmark_key
                ? ` · ใกล้ ${landmarks.find((l) => l.key === a.landmark_key)?.name ?? a.landmark_key} (≤${a.max_dist_km ?? 3} กม.)`
                : ""}
              {a.gender_policy !== "any" ? ` · ${a.gender_policy === "female" ? "หอหญิง" : "หอชาย"}` : ""}{" "}
              <button className="btn danger small" onClick={async () => { await api.deleteAlert(a.id); await load(); }}>
                ลบ
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2>ผลจับคู่ล่าสุด ({matches.length})</h2>
        {matches.length === 0 ? (
          <p className="hint">ยังไม่มีผลจับคู่ — จะอัปเดตหลังระบบดึงข้อมูลรอบใหม่ (npm run crawl)</p>
        ) : (
          <ul className="src-list" data-testid="match-list">
            {matches.map((m) => (
              <li key={m.id} className={m.seen ? "seen" : ""}>
                <span className={`badge ${m.match_reason === "new_dorm" ? "green" : m.match_reason === "price_drop" ? "amber" : "green"}`}>
                  {REASON_TH[m.match_reason] ?? m.match_reason}
                </span>{" "}
                <a href={`#/dorm/${encodeURIComponent(m.dorm_id)}`}>{m.dorm_name}</a>{" "}
                <small className="muted">{m.matched_at.slice(0, 16).replace("T", " ")}</small>{" "}
                {!m.seen && (
                  <button className="btn ghost small" onClick={async () => { await api.seenMatch(m.id); await load(); }}>
                    อ่านแล้ว
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
