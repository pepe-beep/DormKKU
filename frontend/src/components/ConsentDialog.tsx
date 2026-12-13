// ConsentDialog (14 ธ.ค. 2569) — หน้าต่างขอความยินยอมมาตรฐานเว็บ
// เด้งครั้งแรกหลังสมัครสมาชิก (ต่อ user) — opt-in รายวัตถุประสงค์ ข้ามได้ ตามหลัก PDPA
import { useState } from "react";
import { api } from "../api.js";

interface Props {
  open: boolean;
  onClose: () => void;
}

const PURPOSES: Array<{ key: "status_report" | "alert_subscription"; title: string; desc: string }> = [
  {
    key: "status_report",
    title: "รายงานสถานะห้องว่าง",
    desc: "แสดงชื่อของคุณใต้รายงานสถานะห้อง ให้เพื่อน ๆ รู้ว่าใครแจ้ง",
  },
  {
    key: "alert_subscription",
    title: "แจ้งเตือนหอว่าง/ราคาลด",
    desc: "จับคู่หอตามเงื่อนไขที่คุณตั้ง แล้วแสดงในหน้า “แจ้งเตือน”",
  },
];

export function ConsentDialog({ open, onClose }: Props) {
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  if (!open) return null;

  const toggle = (k: string) => setPicked((p) => ({ ...p, [k]: !p[k] }));

  const save = async () => {
    setBusy(true);
    try {
      for (const p of PURPOSES) {
        if (picked[p.key]) await api.giveConsent(p.key);
      }
    } finally {
      setBusy(false);
      onClose();
    }
  };

  return (
    <div className="consent-overlay" role="presentation">
      <div className="consent-box" role="dialog" aria-modal="true" aria-label="ความเป็นส่วนตัวของคุณ" data-testid="consent-dialog">
        <h2>ความเป็นส่วนตัวของคุณ 🔒</h2>
        <p className="hint">
          DormKKU เก็บเพียง <b>ชื่อที่แสดงและอีเมล</b> — ส่วนนี้ให้คุณเลือกเองว่าจะให้เราใช้ทำอะไร
          (ยินยอมบางส่วนได้, เปลี่ยนใจภายหลังได้ที่หน้า “นโยบายความเป็นส่วนตัว”)
        </p>
        {PURPOSES.map((p) => (
          <label key={p.key} className="consent-choice">
            <input
              type="checkbox"
              checked={!!picked[p.key]}
              onChange={() => toggle(p.key)}
              data-testid={`consent-${p.key}`}
            />
            <span>
              <b>{p.title}</b>
              <small>{p.desc}</small>
            </span>
          </label>
        ))}
        <div className="card-actions">
          <button className="btn primary" onClick={save} disabled={busy} data-testid="consent-save">
            {busy ? "กำลังบันทึก…" : "บันทึกการยินยอม"}
          </button>
          <button className="btn ghost" onClick={onClose} disabled={busy} data-testid="consent-skip">
            ข้าม — ตั้งค่าภายหลัง
          </button>
        </div>
        <p className="hint" style={{ margin: "4px 0 0", fontSize: ".82rem" }}>
          ยินยอมแบบใดแบบหนึ่งไม่ได้บังคับใช้ฟีเจอร์อื่น · ถอนได้ทุกเมื่อ ตามสิทธิ์ของ
          พ.ร.บ.คุ้มครองข้อมูลส่วนบุคคล (PDPA) — <a href="#/privacy">อ่านนโยบายเต็ม</a>
        </p>
      </div>
    </div>
  );
}
