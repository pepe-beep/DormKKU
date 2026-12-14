// Logic ล้วน (ไม่แตะ DOM/fetch) — unit test ได้ด้วย vitest node environment

export interface SearchFilters {
  q?: string;
  landmark?: string;
  maxPrice?: number;
  gender?: "any" | "female" | "male";
  freshness?: "fresh_14d" | "recent_6m" | "stale_6m";
  maxDistKm?: number;
  amenities?: string[];
  maxElectric?: number;
  maxWater?: number;
  sort?: string;
  lat?: number;
  lng?: number;
  limit?: number;
  offset?: number;
}

/** สร้าง query string จาก filter — ตัดค่าว่าง/undefined, ระบุเรียงคงที่ (พร้อมทดสอบ) */
export function buildQuery(f: SearchFilters): string {
  const parts: string[] = [];
  const push = (k: string, v: string | number | undefined) => {
    if (v === undefined) return;
    const s = String(v).trim();
    if (!s) return;
    parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(s)}`);
  };
  push("q", f.q);
  push("landmark", f.landmark);
  push("maxPrice", f.maxPrice);
  push("gender", f.gender);
  push("freshness", f.freshness);
  if (f.amenities && f.amenities.length > 0) push("amenities", f.amenities.join(","));
  push("maxElectric", f.maxElectric);
  push("maxWater", f.maxWater);
  push("sort", f.sort);
  push("lat", f.lat);
  push("lng", f.lng);
  push("limit", f.limit);
  push("offset", f.offset);
  return parts.join("&");
}

/** ราคาแสดงผล: null → "ไม่ระบุ", มี max → "min–max" */
export function formatPrice(min: number | null, max: number | null): string {
  const fmt = (n: number) => n.toLocaleString("th-TH");
  if (min === null && max === null) return "ไม่ระบุราคา";
  if (min !== null && max !== null && min !== max) return `${fmt(min)}–${fmt(max)} บาท/เดือน`;
  const v = min ?? max ?? 0;
  return `${fmt(v)} บาท/เดือน`;
}

export type BadgeTone = "green" | "amber" | "red";

/** ป้ายสถานะซื่อสัตย์: ว่างเฉพาะเมื่อแหล่งมีตารางจริง (renthub-room-table), อื่น ๆ = ยังไม่ยืนยัน */
export function statusBadge(
  status: string,
  source: string
): { label: string; tone: BadgeTone; hint: string } {
  if (status === "vacant") {
    return {
      label: "มีห้องว่าง",
      tone: "green",
      hint: `ตามตารางประเภทห้องของ ${source || "แหล่งข้อมูล"} (สมควรโทรยืนยันก่อนไป)`,
    };
  }
  if (status === "full") {
    return { label: "เต็ม", tone: "red", hint: `ตามตารางของ ${source || "แหล่งข้อมูล"}` };
  }
  return {
    label: "ยังไม่ยืนยันห้องว่าง",
    tone: "amber",
    hint: "แหล่งข้อมูลไม่มีตารางห้องว่างจริง — แนะนำโทร/LINE ถามก่อนเดินทาง",
  };
}

/** คำอธิบายความสดของข้อมูลตาม freshness tier */
export function freshnessLabel(tier: string): string {
  if (tier === "fresh_14d") return "อัปเดต ≤14 วัน";
  if (tier === "recent_6m") return "อัปเดตภายใน 6 เดือน";
  return "ข้อมูลเก่ากว่า 6 เดือน";
}

/** ป้ายระยะทาง: <1 กม. แสดงเมตร */
export function distLabel(distKm: number | null): string | null {
  if (distKm === null) return null;
  if (distKm < 1) return `${Math.round(distKm * 1000)} ม. จากจุดอ้างอิง`;
  return `${distKm.toFixed(1)} กม. จากจุดอ้างอิง`;
}

/** เขตที่ควรโชว์: ตัดคำยาวให้พอดีการ์ด */
export function zoneLabel(zone: string): string {
  return zone.length > 40 ? `${zone.slice(0, 38)}…` : zone;
}
