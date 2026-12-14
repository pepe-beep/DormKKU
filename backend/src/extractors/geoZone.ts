// Shared KKU geo-fence (7 km radius), zone inference, HTML entity decoding, and placeholder image filter
import { haversineKm } from "./validators.js";

export const KKU_CENTER = { lat: 16.4720, lng: 102.8235 };
export const KKU_RADIUS_KM = 7;

const KKU_AREA_RE =
  /กังสดาล|หลังมอ|โนนม่วง|โคลัมโบ|สามเหลี่ยม|ศรีฐาน|ศรีมารัตน์|ม\.?\s*ขอนแก่น|มข\.?|kku|ศิลา|บ้านเป็ด|ในเมือง|มิตรภาพ|กัลปพฤกษ์|มอดินแดง|สีฐาน/i;
const FAR_DISTRICT_RE =
  /น้ำพอง|บ้านไผ่|ชุมแพ|อำเภอพล|กระนวน|ภูเวียง|หนองเรือ|มัญจาคีรี|บ้านฝาง|เขาสวนกวาง|แวงใหญ่|แวงน้อย|ชนบท|เปือยน้อย|โคกโพธิ์ไชย|ซำสูง|โนนศิลา|เวียงเก่า|หนองนาคำ|พระยืน|อุบลรัตน์/i;

export function isNearKKU(
  lat: number | null,
  lng: number | null,
  text = "",
  radiusKm = KKU_RADIUS_KM
): boolean {
  if (lat !== null && lng !== null) {
    return haversineKm(lat, lng, KKU_CENTER.lat, KKU_CENTER.lng) <= radiusKm;
  }
  const trimmed = text.trim();
  if (!trimmed) return true;
  if (FAR_DISTRICT_RE.test(trimmed) && !KKU_AREA_RE.test(trimmed)) return false;
  return KKU_AREA_RE.test(trimmed);
}

export function inferZoneFromText(text: string): string {
  if (!text) return "";
  if (/กังสดาล|สามเหลี่ยม|ศรีมารัตน์/i.test(text)) return "กังสดาล";
  if (/โคลัมโบ/i.test(text)) return "โคลัมโบ";
  if (/หลังมอ|หลัง\s*มข|มอดินแดง/i.test(text)) return "หลังมอ";
  if (/โนนม่วง|โนนเรือง|ศิลา/i.test(text)) return "โนนม่วง";
  if (/ศรีฐาน|สีฐาน|กัลปพฤกษ์/i.test(text)) return "ศรีฐาน";
  if (/บ้านเป็ด|มะลิวัลย์/i.test(text)) return "บ้านเป็ด";
  if (/ในเมือง|มิตรภาพ|เซ็นทรัล/i.test(text)) return "ในเมือง";
  return "";
}

export function decodeHtmlEntities(s: string): string {
  return s
    .replace(/&#0*38;|&amp;/gi, "&")
    .replace(/&#8211;|&ndash;/gi, "–")
    .replace(/&#8212;|&mdash;/gi, "—")
    .replace(/&#8217;|&#0*39;|&apos;/gi, "'")
    .replace(/&#8220;|&#8221;|&quot;/gi, '"')
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)));
}

export function isPlaceholderImage(url: string): boolean {
  return /logo|lokk|default[-_]?img|no[-_]?image/i.test(url);
}
