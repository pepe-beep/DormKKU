// หน้าค้นหา (Phase 7): smart search + ชิปแลนด์มาร์ก + filter + GPS "ใกล้ฉัน"
import { useEffect, useRef, useState } from "react";
import { api, type Dorm, type Landmark, type SearchResponse } from "../api.js";
import { loadLastSearch, saveLastSearch } from "../cache/idb.js";
import { DormCard } from "../components/DormCard.js";
import type { SearchFilters } from "../logic/format.js";

type Gender = "any" | "female" | "male" | "";
type Fresh = "fresh_14d" | "recent_6m" | "stale_6m" | "";

const AMENITY_OPTIONS = [
  "แอร์",
  "พัดลม",
  "ทีวี",
  "ตู้เย็น",
  "เฟอร์นิเจอร์",
  "กล้องวงจรปิด",
  "เครื่องทำน้ำอุ่น",
  "Wi-Fi",
  "ที่จอดรถ",
  "ลิฟต์",
  "คีย์การ์ด",
  "เครื่องซักผ้า",
  "ฟิตเนส",
  "รปภ.",
];

export function SearchPage() {
  const [q, setQ] = useState("");
  const [landmark, setLandmark] = useState<string>("");
  const [maxPrice, setMaxPrice] = useState<string>("");
  const [gender, setGender] = useState<Gender>("");
  const [freshness, setFreshness] = useState<Fresh>("");
  const [maxElectric, setMaxElectric] = useState<string>("");
  const [maxWater, setMaxWater] = useState<string>("");
  const [selectedAmenities, setSelectedAmenities] = useState<string[]>([]);
  const [sort, setSort] = useState("relevance");
  const [gps, setGps] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [gpsError, setGpsError] = useState("");

  const [landmarks, setLandmarks] = useState<Landmark[]>([]);
  const [lmTab, setLmTab] = useState<"zone" | "faculty" | "hub">("zone");
  const [res, setRes] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [offline, setOffline] = useState(false);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    api
      .landmarks()
      .then((r) => setLandmarks(r.landmarks))
      .catch(() => setLandmarks([]));
  }, []);

  useEffect(() => {
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => {
      const f: SearchFilters = {
        q: q || undefined,
        landmark: landmark || undefined,
        maxPrice: maxPrice ? Number(maxPrice) : undefined,
        gender: (gender || undefined) as SearchFilters["gender"],
        freshness: (freshness || undefined) as SearchFilters["freshness"],
        amenities: selectedAmenities.length > 0 ? selectedAmenities : undefined,
        maxElectric: maxElectric ? Number(maxElectric) : undefined,
        maxWater: maxWater ? Number(maxWater) : undefined,
        sort: gps || landmark ? "distance" : sort,
        lat: gps?.lat,
        lng: gps?.lng,
        limit: 30,
      };
      setLoading(true);
      setError("");
      api
        .search(f)
        .then((r) => {
          setRes(r);
          setOffline(false);
          void saveLastSearch({ filters: f, response: r });
        })
        .catch(async (err: unknown) => {
          // ออฟไลน์ → ใช้ผลค้นหาล่าสุดจาก IndexedDB (PWA offline-first)
          const cached = await loadLastSearch<{ filters: SearchFilters; response: SearchResponse }>();
          if (cached?.response) {
            setRes(cached.response);
            setOffline(true);
          } else {
            setError(err instanceof Error ? err.message : "ค้นหาไม่สำเร็จ");
            setRes(null);
          }
        })
        .finally(() => setLoading(false));
    }, debounce.current === null ? 0 : 250);
    return () => {
      if (debounce.current) clearTimeout(debounce.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, landmark, maxPrice, gender, freshness, maxElectric, maxWater, selectedAmenities, sort, gps]);

  const nearMe = () => {
    if (!("geolocation" in navigator)) {
      setGpsError("อุปกรณ์นี้ไม่มี GPS — ใช้ค้นด้วยแลนด์มาร์กแทนได้");
      return;
    }
    setGpsBusy(true);
    setGpsError("");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGps({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGpsBusy(false);
      },
      () => {
        setGpsError("ไม่อนุญาตให้ใช้ตำแหน่ง — เลือกแลนด์มาร์กด้านล่างได้เลย");
        setGpsBusy(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const selectLandmark = (key: string) => {
    setLandmark(landmark === key ? "" : key);
    setGps(null);
  };

  const toggleAmenity = (item: string) => {
    setSelectedAmenities((prev) => (prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]));
  };

  return (
    <div className="page">
      <h1>ค้นหาหอพักรอบ ม.ขอนแก่น</h1>
      <form
        className="search-form"
        onSubmit={(e) => {
          e.preventDefault();
        }}
        role="search"
      >
        <label htmlFor="q" className="sr-only">
          คำค้น (ชื่อหอ, แลนด์มาร์ก, สะกดผิดได้)
        </label>
        <input
          id="q"
          type="search"
          placeholder="เช่น กังสดาล, ค่าไฟไม่เกิน 7, พัดลม ทีวี ตู้เย็น เครื่องทำน้ำอุ่น"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          data-testid="search-input"
        />
        <button type="button" className="btn secondary" onClick={nearMe} disabled={gpsBusy} data-testid="gps-btn">
          {gpsBusy ? "กำลังหาตำแหน่ง…" : "📍 ใกล้ฉัน"}
        </button>
        {gps && (
          <button type="button" className="btn ghost small" onClick={() => setGps(null)}>
            ✕ ยกเลิกตำแหน่งของฉัน
          </button>
        )}
        {gpsError && (
          <p className="hint error" role="alert">
            {gpsError}
          </p>
        )}
      </form>

      <fieldset className="filter-group">
        <legend>แลนด์มาร์ก (แตะเพื่อกรอง + เรียงตามระยะ)</legend>
        <div className="tab-row" role="tablist" aria-label="หมวดแลนด์มาร์ก">
          {(
            [
              ["zone", "ย่าน / ประตู"],
              ["faculty", "คณะ / วิทยาลัย"],
              ["hub", "ศูนย์กลาง / รพ."],
            ] as const
          ).map(([cat, label]) => {
            const count = landmarks.filter((l) => (l.category ?? "zone") === cat).length;
            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={lmTab === cat}
                className={`tab-btn${lmTab === cat ? " active" : ""}`}
                onClick={() => setLmTab(cat)}
              >
                {label} ({count})
              </button>
            );
          })}
        </div>
        {landmark && (
          <p className="card-line muted" style={{ margin: "4px 0 8px" }}>
            เลือกอยู่: <strong>{landmarks.find((l) => l.key === landmark)?.name ?? landmark}</strong>{" "}
            <button type="button" className="btn ghost small" onClick={() => setLandmark("")}>
              ✕ ล้าง
            </button>
          </p>
        )}
        <div className="chip-row landmark-row" data-testid="landmark-chips">
          {landmarks
            .filter((l) => (l.category ?? "zone") === lmTab)
            .map((l) => (
              <button
                key={l.key}
                type="button"
                className={`chip${landmark === l.key ? " active" : ""}`}
                aria-pressed={landmark === l.key}
                onClick={() => selectLandmark(l.key)}
              >
                {l.shortName ?? l.name.split(" ")[0]}
              </button>
            ))}
          {landmarks.length === 0 && <span className="hint">กำลังโหลดแลนด์มาร์ก…</span>}
        </div>
      </fieldset>

      <fieldset className="filter-group">
        <legend>ตัวกรอง</legend>
        <div className="filter-row">
          <label className="filter">
            งบ (บาท/เดือน)
            <select value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} aria-label="งบรายเดือนสูงสุด">
              <option value="">ไม่จำกัด</option>
              <option value="1500">≤ 1,500</option>
              <option value="2500">≤ 2,500</option>
              <option value="3500">≤ 3,500</option>
              <option value="5000">≤ 5,000</option>
            </select>
          </label>
          <label className="filter">
            เพศ
            <select value={gender} onChange={(e) => setGender(e.target.value as Gender)} aria-label="ประเภทเพศ">
              <option value="">ทุกเพศ</option>
              <option value="female">หอหญิง</option>
              <option value="male">หอชาย</option>
            </select>
          </label>
          <label className="filter">
            ความสดข้อมูล
            <select value={freshness} onChange={(e) => setFreshness(e.target.value as Fresh)} aria-label="ความสดของข้อมูล">
              <option value="">ทั้งหมด</option>
              <option value="fresh_14d">อัปเดต ≤14 วัน</option>
              <option value="recent_6m">ภายใน 6 เดือน</option>
            </select>
          </label>
          <label className="filter">
            เรียงด้วย
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              aria-label="เรียงผลลัพธ์"
              disabled={!!gps || !!landmark}
            >
              <option value="relevance">ความตรงคำค้น</option>
              <option value="price_asc">ราคาต่ำ → สูง</option>
              <option value="price_desc">ราคาสูง → ต่ำ</option>
              <option value="freshness">ข้อมูลสดก่อน</option>
            </select>
          </label>
          <label className="filter">
            ค่าไฟสูงสุด (บาท/หน่วย)
            <select value={maxElectric} onChange={(e) => setMaxElectric(e.target.value)} aria-label="ค่าไฟสูงสุด">
              <option value="">ไม่จำกัด</option>
              <option value="7">≤ 7 บาท/หน่วย</option>
              <option value="8">≤ 8 บาท/หน่วย</option>
              <option value="9">≤ 9 บาท/หน่วย</option>
            </select>
          </label>
          <label className="filter">
            ค่าน้ำสูงสุด (บาท)
            <select value={maxWater} onChange={(e) => setMaxWater(e.target.value)} aria-label="ค่าน้ำสูงสุด">
              <option value="">ไม่จำกัด</option>
              <option value="20">≤ 20 บาท/หน่วย</option>
              <option value="30">≤ 30 บาท/หน่วย</option>
              <option value="100">≤ 100 บาท (เหมา)</option>
              <option value="150">≤ 150 บาท (เหมา)</option>
            </select>
          </label>
        </div>
        <div className="chip-row amenity-row" aria-label="สิ่งอำนวยความสะดวก">
          {AMENITY_OPTIONS.map((item) => {
            const active = selectedAmenities.includes(item);
            return (
              <button
                key={item}
                type="button"
                className={`chip compact${active ? " active" : ""}`}
                aria-pressed={active}
                onClick={() => toggleAmenity(item)}
              >
                {item}
              </button>
            );
          })}
        </div>
      </fieldset>

      <p className="result-meta" aria-live="polite" data-testid="result-meta">
        {loading
          ? "กำลังค้นหา…"
          : res
            ? `พบ ${res.total} หอ · ${res.landmark ? `จุดอ้างอิง: ${res.landmark.name} · ` : ""}(${res.tookMs}ms)`
            : "—"}
        {offline && <span className="badge amber">ออฟไลน์ — แสดงผลค้นหาล่าสุดที่เก็บไว้</span>}
      </p>
      {error && (
        <p className="hint error" role="alert">
          {error}
        </p>
      )}

      <div className="results" data-testid="results">
        {!loading &&
          res?.dorms.map((d: Dorm) => <DormCard key={d.id} dorm={d} />)}
        {!loading && res && res.dorms.length === 0 && (
          <p className="hint">
            ไม่พบหอที่ตรง — ลองพิมพ์ใหม่ (สะกดผิดก็จับได้), เลือกแลนด์มาร์ก หรือคลายตัวกรอง
          </p>
        )}
      </div>
    </div>
  );
}
