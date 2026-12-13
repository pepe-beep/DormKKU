// รายการโปรด (Phase 8) — เก็บบน IndexedDB ของเครื่องผู้ใช้ (ออฟไลน์ดูได้)
import { useEffect, useState } from "react";
import { listFavorites, toggleFavorite, type Favorite } from "../cache/idb.js";

export function FavoritesPage() {
  const [favs, setFavs] = useState<Favorite[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    listFavorites()
      .then(setFavs)
      .finally(() => setLoaded(true));
  }, []);

  return (
    <div className="page" data-testid="favorites-page">
      <h1>❤ รายการโปรดของฉัน</h1>
      {!loaded ? (
        <p className="hint">กำลังโหลด…</p>
      ) : favs.length === 0 ? (
        <p className="hint">ยังไม่มีรายการโปรด — แตะ ♡ บนการ์ดหอเพื่อบันทึกไว้ (เก็บบนเครื่องคุณ ไม่อัปโหลดขึ้นเซิร์ฟ)</p>
      ) : (
        <ul className="src-list" data-testid="favorite-list">
          {favs.map((f) => (
            <li key={f.id}>
              <a href={`#/dorm/${encodeURIComponent(f.id)}`}>{f.name}</a>{" "}
              <small className="muted">{f.zone}</small>
              {f.phone && (
                <>
                  {" "}
                  <a className="btn primary small" href={`tel:${f.phone}`}>
                    📞 โทร
                  </a>
                </>
              )}{" "}
              <button
                className="btn danger small"
                onClick={async () => {
                  await toggleFavorite({ id: f.id, name: f.name, zone: f.zone, phone: f.phone });
                  setFavs(await listFavorites());
                }}
              >
                นำออก
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
