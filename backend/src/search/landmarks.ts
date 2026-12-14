// DormKKU Landmarks (Phase 4)
// พิกัดแลนด์มาร์กจริงรอบ ม.ขอนแก่น จาก OpenStreetMap (ครบ 21 คณะ/วิทยาลัย วิทยาเขตขอนแก่น + 8 ย่าน/ประตู + 6 ศูนย์กลาง/รพ.)
import { stringSimilarity } from "../extractors/validators.js";

export type LandmarkCategory = "zone" | "faculty" | "hub";

export interface Landmark {
  key: string;
  name: string;
  shortName: string;
  category: LandmarkCategory;
  aliases: string[];
  lat: number;
  lng: number;
}

export const LANDMARKS: Landmark[] = [
  // ---- A) ย่านหอพัก & ประตู มข. (8) ----
  {
    key: "kangsadan",
    name: "ย่านกังสดาล (หน้า มข.)",
    shortName: "กังสดาล",
    category: "zone",
    aliases: ["กังสดาล", "กังสดาลคอกควาย", "ประตูกังสดาล", "kangsadan", "gungsadan", "kang sadan", "gung sadan"],
    lat: 16.46550, lng: 102.82450,
  },
  {
    key: "langmor",
    name: "หลังมอ (ตลาดมอดินแดง)",
    shortName: "หลังมอ",
    category: "zone",
    aliases: ["หลังมอ", "ตลาดมอดินแดง", "หลังสวนกีฬา", "langmor", "lang mor", "langmor khonkaen"],
    lat: 16.47950, lng: 102.82297,
  },
  {
    key: "nonmuang",
    name: "โนนม่วง (ถ.มะลิวัลย์)",
    shortName: "โนนม่วง",
    category: "zone",
    aliases: ["โนนม่วง", "มะลิวัลย์", "บ้านโนนม่วง", "nonmuang", "non muang", "nonmung"],
    lat: 16.48313, lng: 102.82047,
  },
  {
    key: "columbo",
    name: "โคลัมโบ (หลังมอฝั่งตะวันตก)",
    shortName: "โคลัมโบ",
    category: "zone",
    aliases: ["โคลัมโบ", "ประตูโคลัมโบ", "ถนนโคลัมโบ", "columbo", "co lum bo"],
    lat: 16.47961, lng: 102.80395,
  },
  {
    key: "samliam",
    name: "สามเหลี่ยมศรีธัญญา",
    shortName: "สามเหลี่ยม",
    category: "zone",
    aliases: ["สามเหลี่ยม", "ศรีธัญญา", "samliam", "sam liam", "samliang", "sithanya"],
    lat: 16.45350, lng: 102.83100,
  },
  {
    key: "sithan",
    name: "ประตูสีฐาน / บึงสีฐาน",
    shortName: "ประตูสีฐาน",
    category: "zone",
    aliases: ["ประตูสีฐาน", "สีฐาน", "บึงสีฐาน", "ประตู 3", "sithan", "seethan", "si than"],
    lat: 16.44217, lng: 102.81453,
  },
  {
    key: "modindaeng_gate",
    name: "ประตูมอดินแดง (ถ.มิตรภาพ)",
    shortName: "ประตูมอดินแดง",
    category: "zone",
    aliases: ["ประตูมอดินแดง", "ศาลเจ้าพ่อมอดินแดง", "มอดินแดง", "modindaeng", "mo din daeng"],
    lat: 16.47680, lng: 102.83207,
  },
  {
    key: "lotus_nonmuang",
    name: "โลตัส เอ็กซ์ตร้า โนนม่วง",
    shortName: "โลตัส โนนม่วง",
    category: "zone",
    aliases: ["โลตัสโนนม่วง", "โลตัสเอ็กซ์ตร้า", "โลตัส เอ็กซ์ตร้า โนนม่วง", "lotus nonmuang"],
    lat: 16.49162, lng: 102.83229,
  },

  // ---- B) คณะและวิทยาลัย มข. วิทยาเขตขอนแก่น (21) ----
  {
    key: "engineering",
    name: "คณะวิศวกรรมศาสตร์ มข.",
    shortName: "วิศวกรรมฯ",
    category: "faculty",
    aliases: ["วิศวกรรมศาสตร์", "วิศวะ", "วิดวะ", "engineering", "eng kku", "wisawa"],
    lat: 16.47255, lng: 102.82291,
  },
  {
    key: "science",
    name: "คณะวิทยาศาสตร์ มข.",
    shortName: "วิทยาศาสตร์",
    category: "faculty",
    aliases: ["วิทยาศาสตร์", "วิทยา", "คณะวิทย์", "sc06", "sc08", "science"],
    lat: 16.47563, lng: 102.82358,
  },
  {
    key: "computing",
    name: "วิทยาลัยการคอมพิวเตอร์ (อาคารวิทยวิภาส)",
    shortName: "วิทยาลัยคอมฯ",
    category: "faculty",
    aliases: ["วิทยาลัยการคอมพิวเตอร์", "วิทยวิภาส", "อาคารวิทยวิภาส", "sc09", "sc 09", "computing", "coc", "cp", "วิทยาการคอมพิวเตอร์", "witayawipat"],
    lat: 16.47568, lng: 102.82512,
  },
  {
    key: "agriculture",
    name: "คณะเกษตรศาสตร์ มข.",
    shortName: "เกษตรศาสตร์",
    category: "faculty",
    aliases: ["เกษตรศาสตร์", "เกษตร", "agriculture", "kaset"],
    lat: 16.47641, lng: 102.82187,
  },
  {
    key: "technology",
    name: "คณะเทคโนโลยี มข.",
    shortName: "เทคโนโลยี",
    category: "faculty",
    aliases: ["เทคโนโลยี", "เทคโน", "technology", "techno"],
    lat: 16.47399, lng: 102.82144,
  },
  {
    key: "architecture",
    name: "คณะสถาปัตยกรรมศาสตร์ มข.",
    shortName: "สถาปัตย์",
    category: "faculty",
    aliases: ["สถาปัตยกรรมศาสตร์", "สถาปัตย์", "ถาปัตย์", "architecture", "arch"],
    lat: 16.47178, lng: 102.82764,
  },
  {
    key: "medicine",
    name: "คณะแพทยศาสตร์ มข.",
    shortName: "แพทยศาสตร์",
    category: "faculty",
    aliases: ["แพทยศาสตร์", "คณะแพทย์", "แพทย์", "medicine", "med"],
    lat: 16.47023, lng: 102.82843,
  },
  {
    key: "dentistry",
    name: "คณะทันตแพทยศาสตร์ มข.",
    shortName: "ทันตแพทย์",
    category: "faculty",
    aliases: ["ทันตแพทยศาสตร์", "ทันตแพทย์", "ทันตะ", "dentistry", "dent"],
    lat: 16.46652, lng: 102.82830,
  },
  {
    key: "pharmacy",
    name: "คณะเภสัชศาสตร์ มข.",
    shortName: "เภสัชศาสตร์",
    category: "faculty",
    aliases: ["เภสัชศาสตร์", "เภสัช", "pharmacy", "pharm"],
    lat: 16.47059, lng: 102.82771,
  },
  {
    key: "nursing",
    name: "คณะพยาบาลศาสตร์ มข.",
    shortName: "พยาบาลศาสตร์",
    category: "faculty",
    aliases: ["พยาบาลศาสตร์", "คณะพยาบาล", "nursing", "nurse"],
    lat: 16.46955, lng: 102.82509,
  },
  {
    key: "ams",
    name: "คณะเทคนิคการแพทย์ มข.",
    shortName: "เทคนิคการแพทย์",
    category: "faculty",
    aliases: ["เทคนิคการแพทย์", "ams", "associated medical"],
    lat: 16.46870, lng: 102.82753,
  },
  {
    key: "public_health",
    name: "คณะสาธารณสุขศาสตร์ มข.",
    shortName: "สาธารณสุข",
    category: "faculty",
    aliases: ["สาธารณสุขศาสตร์", "สาธารณสุข", "สาสุข", "public health"],
    lat: 16.47048, lng: 102.82518,
  },
  {
    key: "vet",
    name: "คณะสัตวแพทยศาสตร์ มข.",
    shortName: "สัตวแพทย์",
    category: "faculty",
    aliases: ["สัตวแพทยศาสตร์", "สัตวแพทย์", "veterinary", "vet"],
    lat: 16.47840, lng: 102.83120,
  },
  {
    key: "education",
    name: "คณะศึกษาศาสตร์ มข.",
    shortName: "ศึกษาศาสตร์",
    category: "faculty",
    aliases: ["ศึกษาศาสตร์", "ศึกษา", "education", "edu"],
    lat: 16.47311, lng: 102.82674,
  },
  {
    key: "huso",
    name: "คณะมนุษยศาสตร์และสังคมศาสตร์ มข.",
    shortName: "มนุษยศาสตร์",
    category: "faculty",
    aliases: ["มนุษยศาสตร์และสังคมศาสตร์", "มนุษยศาสตร์", "คณะมนุษย์", "huso", "humanities"],
    lat: 16.47551, lng: 102.82629,
  },
  {
    key: "kkbs",
    name: "คณะบริหารธุรกิจและการบัญชี (KKBS)",
    shortName: "บริหาร (KKBS)",
    category: "faculty",
    aliases: ["บริหารธุรกิจและการบัญชี", "บริหารธุรกิจ", "บัญชี", "kkbs", "business"],
    lat: 16.47394, lng: 102.82561,
  },
  {
    key: "fine_arts",
    name: "คณะศิลปกรรมศาสตร์ มข.",
    shortName: "ศิลปกรรมฯ",
    category: "faculty",
    aliases: ["ศิลปกรรมศาสตร์", "ศิลปกรรม", "fine arts", "faa"],
    lat: 16.46933, lng: 102.81766,
  },
  {
    key: "economics",
    name: "คณะเศรษฐศาสตร์ มข.",
    shortName: "เศรษฐศาสตร์",
    category: "faculty",
    aliases: ["เศรษฐศาสตร์", "เศรษฐ", "economics", "econ"],
    lat: 16.47420, lng: 102.82964,
  },
  {
    key: "law",
    name: "คณะนิติศาสตร์ มข.",
    shortName: "นิติศาสตร์",
    category: "faculty",
    aliases: ["นิติศาสตร์", "นิติ", "law"],
    lat: 16.45020, lng: 102.81527,
  },
  {
    key: "cola",
    name: "วิทยาลัยการปกครองท้องถิ่น (COLA)",
    shortName: "ปกครองท้องถิ่น",
    category: "faculty",
    aliases: ["วิทยาลัยการปกครองท้องถิ่น", "ปกครองท้องถิ่น", "cola", "local administration"],
    lat: 16.47359, lng: 102.83128,
  },
  {
    key: "kkuic",
    name: "วิทยาลัยนานาชาติ (KKUIC)",
    shortName: "นานาชาติ (IC)",
    category: "faculty",
    aliases: ["วิทยาลัยนานาชาติ", "นานาชาติ", "kkuic", "international college"],
    lat: 16.47418, lng: 102.82908,
  },

  // ---- C) ศูนย์กลางนักศึกษา & โรงพยาบาล (6) ----
  {
    key: "complex",
    name: "คอมเพล็กซ์ มข. (ศูนย์อาหารและบริการ 1)",
    shortName: "คอมเพล็กซ์",
    category: "hub",
    aliases: ["คอมเพล็กซ์", "คอมเพล็ก", "ศูนย์อาหาร มข.", "complex", "komplek", "c complex"],
    lat: 16.47772, lng: 102.82310,
  },
  {
    key: "srinagarind",
    name: "โรงพยาบาลศรีนครินทร์",
    shortName: "รพ.ศรีนครินทร์",
    category: "hub",
    aliases: ["ศรีนครินทร์", "รพ.ศรีนครินทร์", "โรงพยาบาลศรีนครินทร์", "srinagarind", "srinakarin", "sri nakarin"],
    lat: 16.46826, lng: 102.83023,
  },
  {
    key: "library",
    name: "สำนักหอสมุดกลาง มข.",
    shortName: "หอสมุดกลาง",
    category: "hub",
    aliases: ["สำนักหอสมุดกลาง", "หอสมุดกลาง", "หอสมุด มข.", "library"],
    lat: 16.47655, lng: 102.82323,
  },
  {
    key: "stadium",
    name: "สนามกีฬากลาง มข.",
    shortName: "สนามกีฬากลาง",
    category: "hub",
    aliases: ["สนามกีฬากลาง", "สนามกีฬา มข.", "stadium", "sports complex"],
    lat: 16.47664, lng: 102.81769,
  },
  {
    key: "science_park",
    name: "อุทยานวิทยาศาสตร์ฯ มข.",
    shortName: "อุทยานวิทย์ฯ",
    category: "hub",
    aliases: ["อุทยานวิทยาศาสตร์", "อุทยานวิทย์", "science park", "nsp"],
    lat: 16.45603, lng: 102.81916,
  },
  {
    key: "vet_hospital",
    name: "โรงพยาบาลสัตว์ มข.",
    shortName: "รพ.สัตว์ มข.",
    category: "hub",
    aliases: ["โรงพยาบาลสัตว์", "รพ.สัตว์", "vet hospital"],
    lat: 16.48011, lng: 102.83136,
  },
];

/** คาราโอเกะ: คำ latin → ไทย (ใช้แทนที่ใน query ก่อน fuzzy match) */
export const KARAOKE_MAP: Record<string, string> = {
  gungsadan: "กังสดาล", kangsadan: "กังสดาล", "gung sadan": "กังสดาล", "kang sadan": "กังสดาล",
  langmor: "หลังมอ", "lang mor": "หลังมอ",
  nonmuang: "โนนม่วง", "non muang": "โนนม่วง", nonmung: "โนนม่วง",
  columbo: "โคลัมโบ", "co lum bo": "โคลัมโบ",
  modindaeng: "มอดินแดง", "mo din daeng": "มอดินแดง",
  samliam: "สามเหลี่ยม", "sam liam": "สามเหลี่ยม", samliang: "สามเหลี่ยม",
  komplek: "คอมเพล็กซ์",
  srinagarind: "ศรีนครินทร์", srinakarin: "ศรีนครินทร์", "sri nakarin": "ศรีนครินทร์",
  sithan: "สีฐาน", seethan: "สีฐาน", "si than": "สีฐาน",
  gasalong: "กาซะลอง", gadsalong: "กาซะลอง",
  air: "แอร์", wifi: "ไวไฟ", "wi-fi": "ไวไฟ",
  fan: "พัดลม", tv: "ทีวี", fridge: "ตู้เย็น", refrigerator: "ตู้เย็น",
  furniture: "เฟอร์นิเจอร์", cctv: "กล้องวงจรปิด",
  heater: "เครื่องทำน้ำอุ่น", waterheater: "เครื่องทำน้ำอุ่น",
  parking: "ที่จอดรถ", elevator: "ลิฟต์", lift: "ลิฟต์",
  keycard: "คีย์การ์ด", washing: "เครื่องซักผ้า",
  fitness: "ฟิตเนส", gym: "ฟิตเนส", security: "รปภ",
  engineering: "วิศวกรรมศาสตร์", wisawa: "วิศวะ",
  science: "วิทยาศาสตร์", computing: "วิทยาลัยการคอมพิวเตอร์",
  medicine: "แพทยศาสตร์", dentistry: "ทันตแพทยศาสตร์",
  pharmacy: "เภสัชศาสตร์", nursing: "พยาบาลศาสตร์",
  architecture: "สถาปัตยกรรมศาสตร์", agriculture: "เกษตรศาสตร์",
  education: "ศึกษาศาสตร์", economics: "เศรษฐศาสตร์",
  library: "หอสมุดกลาง", malivan: "มะลิวัลย์",
};

export interface LandmarkHit {
  landmark: Landmark;
  score: number;
  matchedAlias: string;
}

/** normalize ข้อความค้น: ตัวเล็ก + ตัดวรรณยุกต์ + เหลือ ก-๙ a-z 0-9 เว้นวรรคเดียว */
export function normalizeSearchText(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g, "")
    .replace(/[^ก-๙a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Pre-normalize aliases ครั้งเดียวตอนโหลดโมดูล (กันช้าเมื่อมี 35 แลนด์มาร์ก)
const NORMALIZED_ENTRIES = LANDMARKS.map((lm) => ({
  lm,
  aliases: [lm.name, ...lm.aliases]
    .map((raw) => ({ raw, norm: normalizeSearchText(raw) }))
    .filter((a) => a.norm.length > 0),
}));

/**
 * หาแลนด์มาร์กในข้อความ (ทนสะกดผิด):
 * 1) alias สั้น (<4 ตัว) จับเฉพาะคำเดี่ยว (word boundary) กัน false positive
 * 2) alias ยาว ≥4 ตัว: ตรงตัว → 1.0, ไม่ตรง → sliding-window Levenshtein
 * 3) คะแนนเท่ากันเลือก alias ที่ยาวกว่า (เช่น "วิทยาลัยการคอมพิวเตอร์" ชนะ "วิทยาศาสตร์")
 */
export function findLandmark(text: string): LandmarkHit | null {
  const norm = normalizeSearchText(text);
  if (!norm) return null;
  const tokens = norm.split(" ");
  let best: LandmarkHit | null = null;
  let bestAliasLen = 0;

  // Fast path: exact token/substring match first (avoids Levenshtein on 90% of queries)
  for (const entry of NORMALIZED_ENTRIES) {
    for (const a of entry.aliases) {
      const hit = a.norm.length < 4 ? tokens.includes(a.norm) : norm.includes(a.norm);
      if (hit && a.norm.length > bestAliasLen) {
        best = { landmark: entry.lm, score: 1, matchedAlias: a.raw };
        bestAliasLen = a.norm.length;
      }
    }
  }
  if (best) return best;

  for (const entry of NORMALIZED_ENTRIES) {
    for (const a of entry.aliases) {
      if (a.norm.length < 4) continue;
      let score = 0;
      const minSim = a.norm.length <= 5 ? 0.78 : 0.75;
      for (let i = 0; i + a.norm.length <= norm.length; i++) {
        const sim = stringSimilarity(norm.slice(i, i + a.norm.length), a.norm);
        if (sim >= minSim && sim > score) score = sim;
      }
      if (score >= 0.75 && (!best || score > best.score || (score === best.score && a.norm.length > bestAliasLen))) {
        best = { landmark: entry.lm, score, matchedAlias: a.raw };
        bestAliasLen = a.norm.length;
      }
    }
  }
  return best;
}

/** แทนที่คาราโอเกะ (คำ latin ยาวก่อน) ด้วยคำไทยใน query */
export function applyKaraoke(query: string): string {
  let out = ` ${query.toLowerCase()} `;
  const entries = Object.entries(KARAOKE_MAP).sort((x, y) => y[0].length - x[0].length);
  for (const [latin, thai] of entries) {
    const re = new RegExp(`(?<![a-z])${latin.replace(/\s/g, "\\s+")}(?![a-z])`, "g");
    out = out.replace(re, ` ${thai} `);
  }
  return out.replace(/\s+/g, " ").trim();
}
