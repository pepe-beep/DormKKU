// หน้า "นโยบายความเป็นส่วนตัว" (เดิมชื่อหน้า PDPA — UX feedback 14 ธ.ค.: เปลี่ยนเป็นภาษาผู้ใช้)
// ยังครบเกณฑ์ PDPA: วัตถุประสงค์ + สิทธิ์ + ให้/เพิกถอนความยินยอมรายวัตถุประสงค์
import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "../api.js";
import { useUser } from "../App.js";
import { LoginPrompt } from "../App.js";

interface Policy {
  version: string;
  controller: string;
  purposes: Record<string, string>;
  rights: string[];
}

const PURPOSE_TH: Record<string, string> = {
  account: "จัดการบัญชีผู้ใช้ (จำเป็น)",
  status_report: "รายงานสถานะห้องว่าง (แสดงชื่อผู้รายงาน)",
  alert_subscription: "รับการแจ้งเตือนหอว่าง",
};

export function PrivacyPage() {
  const { me, refresh } = useUser();
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    api
      .policy()
      .then(setPolicy)
      .catch(() => setPolicy(null));
  }, []);

  const active = useCallback(
    (purpose: string) => me?.consents.some((c) => c.purpose === purpose && c.accepted && !c.revoked_at) ?? false,
    [me]
  );

  const act = async (purpose: string, give: boolean) => {
    setMsg("");
    try {
      if (give) await api.giveConsent(purpose);
      else await api.revokeConsent(purpose);
      await refresh();
      setMsg(give ? "บันทึกความยินยอมแล้ว" : "ถอนความยินยอมแล้ว — ผลมีผลทันที");
    } catch (e) {
      if (e instanceof ApiError && String(e.body.error).includes("PDPA")) {
        setMsg("ความยินยอม 'account' จำเป็นต่อการใช้บัญชี จึงถอนไม่ได้");
      } else setMsg("ทำรายการไม่สำเร็จ ลองอีกครั้ง");
    }
  };

  if (!me) {
    return (
      <div className="page">
        <h1>ความเป็นส่วนตัวของคุณ</h1>
        {policy && (
          <p className="hint">
            เวอร์ชันนโยบาย {policy.version} — {policy.controller}
          </p>
        )}
        <LoginPrompt after="#/pdpa" />
      </div>
    );
  }

  return (
    <div className="page" data-testid="privacy-page">
      <h1>PDPA / ความเป็นส่วนตัว</h1>
      {policy && (
        <>
          <p className="hint">
            เวอร์ชันนโยบาย {policy.version} — {policy.controller} · เพิกถอนความยินยอมได้ทุกเมื่อ ผลมีผลทันที
          </p>
          <h2>วัตถุประสงค์การเก็บใช้ข้อมูล</h2>
          <ul className="src-list">
            {Object.entries(policy.purposes).map(([k, v]) => (
              <li key={k}>
                <strong>{PURPOSE_TH[k] ?? k}</strong> — {v}
              </li>
            ))}
          </ul>
          <h2>สิทธิ์ของคุณ</h2>
          <ul className="src-list">
            {policy.rights.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </>
      )}
      <h2>จัดการความยินยอม</h2>
      <div className="report-form" data-testid="consent-controls">
        {["status_report", "alert_subscription"].map((p) => (
          <div key={p} className="consent-row">
            <span>{PURPOSE_TH[p]}</span>
            {active(p) ? (
              <button className="btn danger" onClick={() => act(p, false)}>
                เพิกถอนความยินยอม
              </button>
            ) : (
              <button className="btn primary" onClick={() => act(p, true)}>
                ให้ความยินยอม
              </button>
            )}
          </div>
        ))}
      </div>
      {msg && (
        <p className="hint ok" role="status">
          {msg}
        </p>
      )}
    </div>
  );
}
