// หน้ารายละเอียดหอ (Phase 7) + ฟอร์มรายงานสถานะชุมชน (Phase 8 — Auth + PDPA guided)
import { useCallback, useEffect, useState } from "react";
import { api, ApiError, type DormDetail } from "../api.js";
import { StatusBadge } from "../components/StatusBadge.js";
import { useUser } from "../App.js";
import { LoginPrompt } from "../App.js";
import { formatPrice } from "../logic/format.js";

const SOURCE_TH: Record<string, string> = {
  aroundkku: "AroundKKU",
  hongpak: "HongPak",
  renthub: "RentHub",
  dormkku_official: "หอพัก มข. (ทางการ)",
  rentkrub: "RentKrub",
  nayoo: "NaYoo",
  propertyhub: "PropertyHub",
};

export function DormDetailPage({ dormId }: { dormId: string }) {
  const { me, refresh } = useUser();
  const [detail, setDetail] = useState<DormDetail | null>(null);
  const [error, setError] = useState("");
  const [reportStatus, setReportStatus] = useState<"vacant" | "full">("vacant");
  const [note, setNote] = useState("");
  const [reportMsg, setReportMsg] = useState("");
  const [reportErr, setReportErr] = useState("");
  const [needConsent, setNeedConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [activeImgIdx, setActiveImgIdx] = useState(0);

  const load = useCallback(async () => {
    try {
      setDetail(await api.dorm(dormId));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "โหลดไม่สำเร็จ");
    }
  }, [dormId]);

  useEffect(() => {
    void load();
  }, [load]);

  const submitReport = async () => {
    setReportErr("");
    setReportMsg("");
    setNeedConsent(false);
    setBusy(true);
    try {
      await api.submitReport(dormId, { reportedStatus: reportStatus, note: note.trim() });
      setReportMsg("บันทึกรายงานของคุณแล้ว — ขอบคุณที่ช่วยเพื่อน ๆ 🙏");
      setNote("");
      await load();
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.status === 401) setReportErr("ต้องเข้าสู่ระบบก่อนรายงานสถานะ");
        else if (e.status === 403 && String(e.body.error).includes("PDPA")) {
          setNeedConsent(true);
          setReportErr("รายงานจะแสดงชื่อของคุณ — กรุณายินยอมก่อน (เปลี่ยนใจภายหลังได้)");
        } else if (e.status === 400) setReportErr("ข้อมูลไม่ครบ/ไม่ถูกต้อง");
        else setReportErr(`ส่งไม่สำเร็จ (${e.status})`);
      } else setReportErr("เชื่อมต่อไม่ได้ — ลองอีกครั้ง");
    } finally {
      setBusy(false);
    }
  };

  const giveConsent = async () => {
    try {
      await api.giveConsent("status_report");
      await refresh();
      setNeedConsent(false);
      setReportErr("");
      setReportMsg("ยินยอมแล้ว — กดส่งรายงานอีกครั้งได้เลย");
    } catch {
      setReportErr("ยินยอมไม่สำเร็จ ลองอีกครั้ง");
    }
  };

  if (error) return <div className="page"><p className="hint error">{error}</p><a className="btn ghost" href="#/">← กลับ</a></div>;
  if (!detail) return <div className="page"><p className="hint">กำลังโหลด…</p></div>;

  const d = detail.dorm;
  const extra: Record<string, string> = (() => {
    try {
      return JSON.parse(d.extra_json ?? "{}") as Record<string, string>;
    } catch {
      return {};
    }
  })();
  const rooms: Array<{
    name: string;
    sizeSqm?: string;
    monthlyPrice?: string;
    dailyPrice?: string;
    availability?: string;
  }> = (() => {
    try {
      return JSON.parse(d.rooms_json ?? "[]");
    } catch {
      return [];
    }
  })();
  const images: string[] = (() => {
    try {
      const arr = JSON.parse(d.images_json ?? "[]") as string[];
      if (Array.isArray(arr) && arr.length > 0) return arr;
    } catch {
      // ignore
    }
    return d.image_url ? [d.image_url] : [];
  })();
  const mainImg = images[activeImgIdx] ?? images[0] ?? d.image_url;
  const amenities: string[] = (() => {
    try {
      return JSON.parse(d.amenities_json) as string[];
    } catch {
      return [];
    }
  })();
  const gender = d.gender_policy === "female" ? "หอหญิง" : d.gender_policy === "male" ? "หอชาย" : "รับทุกเพศ";
  const dormType =
    d.dorm_type === "kku_central" ? "หอพักส่วนกลาง มข." : d.dorm_type === "kku_network" ? "หอเครือข่าย มข." : "หอพักเอกชน";

  const mapsQuery =
    d.lat !== null && d.lng !== null && d.lat !== undefined && d.lng !== undefined
      ? `${d.lat},${d.lng}`
      : `${d.name} ${d.zone}`.trim();
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}`;

  return (
    <div className="page" data-testid="dorm-detail">
      <a className="btn ghost small" href="#/">
        ← กลับไปค้นหา
      </a>
      <h1>{d.name}</h1>
      {mainImg && (
        <a href={mainImg} target="_blank" rel="noreferrer" title="กดเพื่อดูรูปขนาดเต็ม">
          <img
            className="detail-img"
            src={mainImg}
            alt={`รูป ${d.name}`}
            loading="lazy"
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
        </a>
      )}
      {images.length > 1 && (
        <div>
          <p className="muted" style={{ margin: "4px 0 6px", fontSize: "0.85rem" }}>
            รูปตัวอย่างภายใน ({images.length} รูป)
          </p>
          <div className="gallery-strip">
            {images.map((u, idx) => (
              <button
                key={u}
                type="button"
                className={`gallery-thumb${idx === activeImgIdx ? " active" : ""}`}
                onClick={() => setActiveImgIdx(idx)}
                aria-label={`ดูรูปที่ ${idx + 1}`}
              >
                <img src={u} alt="" loading="lazy" />
              </button>
            ))}
          </div>
        </div>
      )}
      <StatusBadge status={d.availability_status} source={d.availability_source} freshness={d.freshness_tier} />
      <p className="card-line price">{formatPrice(d.monthly_equiv_min ?? d.price_min ?? null, d.price_max)}</p>
      <p className="card-line">
        {gender} · {dormType} · {d.zone}
      </p>
      {d.deposit && <p className="card-line">มัดจำ: {d.deposit}</p>}
      {(d.water_rate || d.electric_rate) && (
        <p className="card-line">
          {d.water_rate && <>ค่าน้ำ {d.water_rate} </>}
          {d.electric_rate && <>· ค่าไฟ {d.electric_rate}</>}
        </p>
      )}
      {amenities.length > 0 && (
        <div className="chip-row amenity-row">
          {amenities.map((a) => (
            <span key={a} className="chip static">
              {a}
            </span>
          ))}
        </div>
      )}
      <div className="card-actions">
        {d.phone && (
          <a className="btn primary" href={`tel:${d.phone}`} data-testid="tel-link">
            📞 โทร {d.phone}
          </a>
        )}
        {d.line_id && (
          <a className="btn secondary" href={`https://line.me/ti/p/~${d.line_id}`} target="_blank" rel="noreferrer">
            💬 LINE
          </a>
        )}
        <a
          className="btn secondary"
          href={mapsUrl}
          target="_blank"
          rel="noreferrer"
          data-testid="gmaps-link"
          title="เปิดตำแหน่งหอใน Google Maps"
        >
          🗺 เปิดใน Google Maps
        </a>
      </div>

      {d.description && (
        <section>
          <h2>รายละเอียดเพิ่มเติม</h2>
          <p className="dorm-desc">{d.description}</p>
        </section>
      )}

      {Object.keys(extra).length > 0 && (
        <section>
          <h2>ข้อมูลอาคารและเงื่อนไขเพิ่มเติม</h2>
          <dl className="info-grid">
            {Object.entries(extra).map(([k, v]) => (
              <div key={k} className="info-item">
                <dt>{k}</dt>
                <dd>
                  {/^https?:\/\//.test(v) ? (
                    <a href={v} target="_blank" rel="noreferrer">
                      เปิดลิงก์
                    </a>
                  ) : (
                    v
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {rooms.length > 0 && (
        <section>
          <h2>ประเภทห้องพัก ({rooms.length} แบบ)</h2>
          <div className="table-wrap">
            <table className="room-table">
              <thead>
                <tr>
                  <th>ประเภทห้อง</th>
                  <th>ขนาด</th>
                  <th>รายเดือน</th>
                  <th>สถานะ</th>
                </tr>
              </thead>
              <tbody>
                {rooms.map((rm) => (
                  <tr key={rm.name}>
                    <td>{rm.name}</td>
                    <td>{rm.sizeSqm || "—"}</td>
                    <td>{rm.monthlyPrice || "—"}</td>
                    <td>
                      {rm.availability === "vacant" ? (
                        <span className="badge green">ว่าง</span>
                      ) : rm.availability === "full" ? (
                        <span className="badge red">เต็ม</span>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section>
        <h2>พบในแหล่งข้อมูล {detail.sources.length} แหล่ง</h2>
        <ul className="src-list" data-testid="sources-list">
          {detail.sources.map((s) => (
            <li key={`${s.source_name}-${s.raw_name}`}>
              <a href={s.source_url} target="_blank" rel="noreferrer">
                {SOURCE_TH[s.source_name] ?? s.source_name}
              </a>{" "}
              <small className="muted">
                {s.source_updated_at ? `อัปเดต ${s.source_updated_at.slice(0, 10)}` : ""}
              </small>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2>รายงานสถานะจากชุมชน</h2>
        {detail.communityReports.length === 0 ? (
          <p className="hint">ยังไม่มีรายงานจากผู้ใช้ — เป็นคนแรกที่ช่วยรายงานได้เลย</p>
        ) : (
          <ul className="src-list" data-testid="community-reports">
            {detail.communityReports.map((r, i) => (
              <li key={i}>
                <span className={`badge ${r.reported_status === "vacant" ? "green" : "red"}`}>
                  {r.reported_status === "vacant" ? "ว่าง" : "เต็ม"}
                </span>{" "}
                {r.note && <span>“{r.note}” </span>}
                <small className="muted">
                  — {r.display_name} ({r.created_at.slice(0, 10)})
                </small>
              </li>
            ))}
          </ul>
        )}
        {!me ? (
          <LoginPrompt after={`#/dorm/${dormId}`} />
        ) : (
          <div className="report-form">
            <label>
              สถานะที่คุณเห็นตอนนี้
              <select value={reportStatus} onChange={(e) => setReportStatus(e.target.value as "vacant" | "full")}>
                <option value="vacant">มีห้องว่าง</option>
                <option value="full">เต็มแล้ว</option>
              </select>
            </label>
            <label>
              โน้ตเพิ่มเติม (ไม่บังคับ)
              <input
                type="text"
                maxLength={500}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="เช่น ห้องละ 2 คน ยังว่าง 3 ห้อง"
                data-testid="report-note"
              />
            </label>
            <button className="btn primary" onClick={submitReport} disabled={busy} data-testid="report-submit">
              {busy ? "กำลังส่ง…" : "ส่งรายงานสถานะ"}
            </button>
            {needConsent && (
              <button className="btn secondary" onClick={giveConsent} data-testid="pdpa-consent-btn">
                ยินยอมให้แสดงชื่อผู้รายงาน (เปลี่ยนใจภายหลังได้)
              </button>
            )}
            {reportMsg && <p className="hint ok" role="status">{reportMsg}</p>}
            {reportErr && (
              <p className="hint error" role="alert">
                {reportErr}
              </p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
