// นำเข้ารูป + พิกัด จากข้อมูลจริงที่เดโมเก่า (dormkku/) เก็บไว้
// ที่มา: aroundkku_dorms.json (139 รูป featuredmedia + 138 พิกัด geocode) และ hongpak_dorms.json
// เขียนลง dormkku.db ของระบบใหม่ — match ด้วย normalizeDormName + ความคล้าย ≥ 0.8
// รัน: npx tsx scripts/import-demo-assets.ts
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { openDatabase } from "../src/db/database.js";
import { normalizeDormName, stringSimilarity } from "../src/extractors/validators.js";

const DEMO_DIR = "../../dormkku/data"; // เทียบจาก backend/scripts → โครงงาน/dormkku/data

interface DemoDorm {
  id: string;
  name: string;
  image?: string;
  images?: string[];
  lat?: number | null;
  lng?: number | null;
}

function loadDemo(file: string): DemoDorm[] {
  try {
    return JSON.parse(readFileSync(join(import.meta.dirname, DEMO_DIR, file), "utf8")) as DemoDorm[];
  } catch {
    return [];
  }
}

function pickImage(d: DemoDorm): string {
  return d.image ?? d.images?.[0] ?? "";
}

async function main() {
  const db = openDatabase();
  const demo = [...loadDemo("aroundkku_dorms.json"), ...loadDemo("hongpak_dorms.json")];
  console.log("demo entries:", demo.length);

  const dorms = db
    .prepare("SELECT id, name, image_url, lat, lng FROM dorms")
    .all() as Array<{ id: string; name: string; image_url: string; lat: number | null; lng: number | null }>;

  const isLogo = (u: string) => /logo|lokk/i.test(u); // จับ cropped-aroundkkulogo.png และ cropped-aroundkkulokkk.png (placeholder ประกาศไม่มีรูป)
  let imgUpd = 0, coordUpd = 0, matched = 0, unmatchedDorms: string[] = [];

  for (const dorm of dorms) {
    const dn = normalizeDormName(dorm.name);
    if (!dn) continue;
    let best: { d: DemoDorm; sim: number } | null = null;
    for (const d of demo) {
      const sim = stringSimilarity(dn, normalizeDormName(d.name));
      if (sim >= 0.8 && (!best || sim > best.sim)) best = { d, sim };
    }
    if (!best) {
      unmatchedDorms.push(dorm.name);
      continue;
    }
    matched += 1;
    const img = pickImage(best.d);
    const sets: string[] = [];
    const args: (string | number)[] = [];
    // กรอง logo ทั้งสองฝั่ง: ของ dorm เดิม และของ demo (เจ้าของโพสต์ไม่ใส่รูป → featuredmedia กลายเป็นโลโก้เว็บ)
    if (img && !isLogo(img) && (dorm.image_url === "" || isLogo(dorm.image_url))) {
      sets.push("image_url = ?");
      args.push(img);
      imgUpd += 1;
    }
    if (best.d.lat != null && best.d.lng != null && (dorm.lat === null || dorm.lng === null)) {
      sets.push("lat = ?", "lng = ?");
      args.push(best.d.lat, best.d.lng);
      coordUpd += 1;
    }
    if (sets.length > 0) {
      db.prepare(`UPDATE dorms SET ${sets.join(", ")} WHERE id = ?`).run(...args, dorm.id);
    }
  }

  const after = {
    withImage: (db.prepare("SELECT COUNT(*) n FROM dorms WHERE image_url != ''").get() as { n: number }).n,
    withCoords: (db.prepare("SELECT COUNT(*) n FROM dorms WHERE lat IS NOT NULL").get() as { n: number }).n,
    total: (db.prepare("SELECT COUNT(*) n FROM dorms").get() as { n: number }).n,
  };
  console.log(`match ได้ ${matched}/${dorms.length} · อัปเดตรูป ${imgUpd} · อัปเดตพิกัด ${coordUpd}`);
  console.log("หลัง import:", JSON.stringify(after));
  if (unmatchedDorms.length > 0) console.log("ไม่ match:", unmatchedDorms.slice(0, 8).join(" | "));
  db.close();
  process.exit(0);
}
main();
