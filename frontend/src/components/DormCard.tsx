import { useEffect, useState } from "react";
import type { Dorm } from "../api.js";
import { distLabel, formatPrice, zoneLabel } from "../logic/format.js";
import { StatusBadge } from "./StatusBadge.js";
import { isFavorite, toggleFavorite } from "../cache/idb.js";

export function DormCard({ dorm }: { dorm: Dorm }) {
  const [fav, setFav] = useState(false);
  useEffect(() => {
    void isFavorite(dorm.id).then(setFav);
  }, [dorm.id]);

  const amenities: string[] = (() => {
    try {
      return JSON.parse(dorm.amenities_json) as string[];
    } catch {
      return [];
    }
  })();

  const onFav = async () => {
    const next = await toggleFavorite({ id: dorm.id, name: dorm.name, zone: dorm.zone, phone: dorm.phone });
    setFav(next);
  };

  const gender =
    dorm.gender_policy === "female" ? "หอหญิง" : dorm.gender_policy === "male" ? "หอชาย" : "รับทุกเพศ";

  // Google Maps: มีพิกัด → เปิดจุดนั้นตรง ๆ; ไม่มี → ค้นด้วยชื่อ+ที่อยู่ (แสดงปุ่มเมื่อมีข้อมูลพอค้น)
  const hasLocatable = dorm.lat !== null || dorm.address.trim() !== "";
  const mapsQuery =
    dorm.lat !== null && dorm.lng !== null && dorm.lat !== undefined && dorm.lng !== undefined
      ? `${dorm.lat},${dorm.lng}`
      : `${dorm.name} ${dorm.address}`.trim();
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}`;

  return (
    <article className="card" data-testid="dorm-card">
      {dorm.image_url && (
        <img
          className="card-img"
          src={dorm.image_url}
          alt={`รูป ${dorm.name}`}
          loading="lazy"
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
        />
      )}
      <div className="card-head">
        <a href={`#/dorm/${encodeURIComponent(dorm.id)}`} className="card-title">
          <h2>{dorm.name}</h2>
        </a>
        <button
          className={`btn fav small${fav ? " active" : ""}`}
          aria-pressed={fav}
          aria-label={fav ? `นำ ${dorm.name} ออกจากรายการโปรด` : `บันทึก ${dorm.name} ในรายการโปรด`}
          onClick={onFav}
        >
          {fav ? "♥" : "♡"}
        </button>
      </div>
      <StatusBadge status={dorm.availability_status} source={dorm.availability_source} freshness={dorm.freshness_tier} />
      <p className="card-line price" data-testid="dorm-price">
        {formatPrice(dorm.effectivePrice ?? dorm.monthly_equiv_min ?? dorm.price_min ?? null, dorm.price_max)}
        {dorm.monthly_equiv_min !== null && dorm.monthly_equiv_min !== undefined && (
          <span className="badge kku">เทียบเท่ารายเดือน</span>
        )}
      </p>
      <p className="card-line">
        {gender} · {zoneLabel(dorm.zone)}
      </p>
      {dorm.distKm !== null && dorm.distKm !== undefined && (
        <p className="card-line dist" data-testid="dorm-dist">
          📍 {distLabel(dorm.distKm)}
        </p>
      )}
      {(dorm.water_rate || dorm.electric_rate) && (
        <p className="card-line muted">
          {[dorm.water_rate ? `ค่าน้ำ ${dorm.water_rate}` : "", dorm.electric_rate ? `ค่าไฟ ${dorm.electric_rate}` : ""]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
      {amenities.length > 0 && <p className="card-line muted">{amenities.join(" · ")}</p>}
      <div className="card-actions">
        {dorm.phone && (
          <a className="btn primary" href={`tel:${dorm.phone}`} data-testid="tel-link">
            📞 โทร {dorm.phone}
          </a>
        )}
        {dorm.line_id && (
          <a className="btn secondary" href={`https://line.me/ti/p/~${dorm.line_id}`} target="_blank" rel="noreferrer">
            💬 LINE
          </a>
        )}
        {hasLocatable && (
          <a
            className="btn secondary"
            href={mapsUrl}
            target="_blank"
            rel="noreferrer"
            data-testid="gmaps-link"
            title="เปิดตำแหน่งหอใน Google Maps"
          >
            🗺 แผนที่
          </a>
        )}
        <a className="btn ghost" href={`#/dorm/${encodeURIComponent(dorm.id)}`}>
          รายละเอียด →
        </a>
      </div>
    </article>
  );
}
