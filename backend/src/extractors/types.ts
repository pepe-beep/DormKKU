// DormKKU Extractor Types (Phase 2)
import type { DatabaseSync } from "node:sqlite";

/** ความสดของข้อมูลตามวันที่อัปเดตของแหล่งต้นทาง */
export type FreshnessTier = "fresh_14d" | "recent_6m" | "stale_6m";

/** สถานะห้องว่าง — ใช้ 'unverified' เสมอ เมื่อแหล่งไม่มีตารางห้องว่างจริง (กฎความซื่อสัตย์) */
export type AvailabilityStatus = "vacant" | "full" | "unverified";

export type SourceName =
  | "aroundkku"
  | "hongpak"
  | "renthub"
  | "dormkku_official"
  | "rentkrub"
  | "nayoo"
  | "propertyhub";

export interface DormRoomInfo {
  name: string;
  sizeSqm?: string;
  monthlyPrice?: string;
  dailyPrice?: string;
  availability?: "vacant" | "full" | "unverified";
}

/** ข้อมูลดิบ 1 หอ จาก 1 แหล่ง — adapter ต้องเติมให้ครบทุกฟิลด์ที่แหล่งนั้นมี (ที่เหลือ null/ค่าว่าง) */
export interface RawDormRecord {
  sourceName: SourceName;
  sourceExternalId: string;
  sourceUrl: string;
  name: string;
  zone: string;
  address: string;
  /** 'female' | 'male' | 'any' */
  genderPolicy: string;
  /** 'private' | 'kku_central' | 'kku_network' */
  dormType: string;
  priceMin: number | null;
  priceMax: number | null;
  /** ค่าเทียบเท่ารายเดือนขั้นต่ำ (หอ มข. คิดรายภาค → ÷5 เพื่อเทียบยุติธรรม) */
  monthlyEquivMin: number | null;
  waterRate: string;
  electricRate: string;
  deposit: string;
  leaseMinMonths: number | null;
  phone: string;
  lineId: string;
  lat: number | null;
  lng: number | null;
  imageUrl: string;
  images?: string[];
  amenities: string[];
  description?: string;
  extra?: Record<string, string>;
  rooms?: DormRoomInfo[];
  availabilityStatus: AvailabilityStatus;
  /** เว็บ/ระบบที่ให้สถานะนี้ (ว่าง → ระบุแหล่ง, ไม่รู้ → ค่าว่าง) */
  availabilitySource: string;
  /** วันที่อัปเดตตามแหล่งต้นทาง (ISO) หรือ null */
  sourceUpdatedAt: string | null;
}

/** ผล 1 รายการหลัง upsert ลงฐานข้อมูล */
export interface UpsertResult {
  status: "new" | "updated" | "skipped";
  dormId: string;
  reason?: string;
}

/** อินเตอร์เฟซ HTTP แบบ polite — PoliteHttp ใน http.ts implement โครงสร้างนี้ */
export interface HttpAgent {
  fetchText(url: string): Promise<{ status: number; body: string }>;
  isUrlAllowed(url: string): Promise<boolean>;
}

export interface CrawlContext {
  db: DatabaseSync;
  /** จำกัดจำนวนหอสูงสุดต่อการ crawl 1 รอบ (--limit) */
  limit: number;
  /** บังคับดึงซ้ำแม้ TTL ยังไม่หมด */
  force: boolean;
  http: HttpAgent;
  log: (message: string) => void;
}

export interface CrawlStats {
  sourceName: string;
  itemsDiscovered: number;
  itemsNew: number;
  itemsUpdated: number;
  itemsSkipped: number;
  itemsFailed: number;
  errorSummary: string;
}

/** Adapter ของแต่ละแหล่ง — 1 เว็บ 1 ไฟล์ */
export interface DormSourceAdapter {
  name: SourceName;
  run(ctx: CrawlContext): Promise<CrawlStats>;
}
