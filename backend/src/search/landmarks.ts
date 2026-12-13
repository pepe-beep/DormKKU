// DormKKU Landmarks (Phase 4)
// พิกัดแลนด์มาร์กจริงรอบ ม.ขอนแก่น (bbox 16.43–16.48 N, 102.79–102.84 E — ตรวจจริงตอนทำเดโม 8 ธ.ค. 2569)
// พร้อมพจนานุกรมพ้องไทย–คาราโอเกะ (ทนพิมพ์ latin แทนไทย เช่น "gungsadan")
import { stringSimilarity } from "../extractors/validators.js";

export interface Landmark {
  key: string;
  name: string;
  aliases: string[];
  lat: number;
  lng: number;
}

export const LANDMARKS: Landmark[] = [
  {
    key: "kangsadan",
    name: "ย่านกังสดาล (หน้า มข.)",
    aliases: ["กังสดาล", "กังสดาลคอกควาย", "kangsadan", "gungsadan", "kang sadan", "gung sadan"],
    lat: 16.4655, lng: 102.8245,
  },
  {
    key: "langmor",
    name: "หลังมอ (ทุ่งแสงอัครา)",
    aliases: ["หลังมอ", "หลังสวนกีฬา", "ทุ่งแสงอัครา", "langmor", "lang mor", "langmor khonkaen"],
    lat: 16.4385, lng: 102.8235,
  },
  {
    key: "nonmuang",
    name: "โนนม่วง (ถ.มะลิวัลย์)",
    aliases: ["โนนม่วง", "มะลิวัลย์", "nonmuang", "non muang", "nonmung"],
    lat: 16.4815, lng: 102.8195,
  },
  {
    key: "samliam",
    name: "สามเหลี่ยมศรีธัญญา",
    aliases: ["สามเหลี่ยม", "ศรีธัญญา", "samliam", "sam liam", "samliang", "sithanya"],
    lat: 16.4675, lng: 102.8265,
  },
  {
    key: "complex",
    name: "คอมเพล็กซ์ มข. (ศูนย์อาหารกลาง)",
    aliases: ["คอมเพล็กซ์", "คอมเพล็ก", "ศูนย์อาหาร มข.", "complex", "komplek", "c complex"],
    lat: 16.4520, lng: 102.8230,
  },
  {
    key: "srinagarind",
    name: "โรงพยาบาลศรีนครินทร์",
    aliases: ["ศรีนครินทร์", "รพ.ศรีนครินทร์", "โรงพยาบาลศรีนครินทร์", "ศิริมงคล", "srinagarind", "srinakarin", "sri nakarin"],
    lat: 16.4350, lng: 102.8355,
  },
  {
    key: "sithan",
    name: "ประตูสีฐาน (ประตู 3 มข.)",
    aliases: ["ประตูสีฐาน", "สีฐาน", "ประตู 3", "sithan", "seethan", "si than"],
    lat: 16.4700, lng: 102.8185,
  },
  {
    key: "engineering",
    name: "คณะวิศวกรรมศาสตร์ มข.",
    aliases: ["วิศวกรรมศาสตร์", "วิศวะ", "ป.ปล.", "engineering", "eng kku", "wisawa"],
    lat: 16.4475, lng: 102.8145,
  },
  {
    key: "science",
    name: "คณะวิทยาศาสตร์ มข. (วิทยวิภาส/สิริธรรมชัย SC09)",
    aliases: ["วิทยาศาสตร์", "วิทยวิภาส", "สิริธรรมชัย", "sc09", "sc 09", "science", "witayawipat", "sirithamchai"],
    lat: 16.4440, lng: 102.8280,
  },
];

/** คาราโอเกะ: คำ latin → ไทย (ใช้แทนที่ใน query ก่อน fuzzy match) */
export const KARAOKE_MAP: Record<string, string> = {
  gungsadan: "กังสดาล", kangsadan: "กังสดาล", "gung sadan": "กังสดาล", "kang sadan": "กังสดาล",
  langmor: "หลังมอ", "lang mor": "หลังมอ",
  nonmuang: "โนนม่วง", "non muang": "โนนม่วง", nonmung: "โนนม่วง",
  samliam: "สามเหลี่ยม", "sam liam": "สามเหลี่ยม", samliang: "สามเหลี่ยม",
  komplek: "คอมเพล็กซ์",
  srinagarind: "ศรีนครินทร์", srinakarin: "ศรีนครินทร์", "sri nakarin": "ศรีนครินทร์",
  sithan: "สีฐาน", seethan: "สีฐาน", "si than": "สีฐาน",
  gasalong: "กาซะลอง", gadsalong: "กาซะลอง",
  air: "แอร์", wifi: "ไวไฟ",
  engineering: "วิศวกรรมศาสตร์", wisawa: "วิศวะ",
  science: "วิทยาศาสตร์",
  malivan: "มะลิวัลย์",
};

export interface LandmarkHit {
  landmark: Landmark;
  score: number;
  matchedAlias: string;
}

/**
 * หาแลนด์มาร์กในข้อความ (ทนสะกดผิด):
 * 1) ถ้าข้อความมี alias ตรงตัว (หลัง strip วรรณยุกต์) → 1.0
 * 2) ไม่งั้นเลื่อนหน้าต่างความยาว alias บนข้อความ เทียบ Levenshtein ≥ 0.75
 * คืน hit คะแนนสูงสุด หรือ null
 */
export function findLandmark(text: string): LandmarkHit | null {
  const norm = normalizeSearchText(text);
  if (!norm) return null;
  let best: LandmarkHit | null = null;
  for (const lm of LANDMARKS) {
    for (const alias of [lm.name, ...lm.aliases]) {
      const a = normalizeSearchText(alias);
      if (!a) continue;
      let score = 0;
      if (norm.includes(a)) {
        score = 1;
      } else if (a.length >= 4) {
        for (let i = 0; i + a.length <= norm.length; i++) {
          const sim = stringSimilarity(norm.slice(i, i + a.length), a);
          if (sim > score) score = sim;
        }
      }
      if (score >= 0.75 && (!best || score > best.score)) {
        best = { landmark: lm, score, matchedAlias: alias };
      }
    }
  }
  return best;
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
