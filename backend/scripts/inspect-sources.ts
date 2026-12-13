// สำรวจ robots.txt + โครงสร้าง HTML จริงของ rentkrub / nayoo (สุภาพ: UA ตัวจริง + delay)
// ผลลัพธ์บันทึก _scratch เพื่อวิเคราะห์ selector — ไม่ยิงซ้ำ, ไม่แตะ path ที่ robots ห้าม
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PoliteHttp } from "../src/extractors/http.js";

const OUT = "D:/เตรียมตัวสอบ/โปรเจค/_scratch_sc310006/dormkku_inspect";
mkdirSync(OUT, { recursive: true });

const TARGETS = {
  rentkrub: {
    robots: "https://www.rentkrub.com/robots.txt",
    list: "https://www.rentkrub.com/ที่พัก/อำเภอ/อพาร์ทเม้นท์-ห้องพัก-หอพัก/เมืองขอนแก่น",
  },
  nayoo: {
    robots: "https://nayoo.co/robots.txt",
    list: "https://nayoo.co/rent/apartments/khonkaen/kangsadan-samliam",
  },
};

async function main() {
  const http = new PoliteHttp({});
  for (const [name, t] of Object.entries(TARGETS)) {
    console.log(`\n===== ${name} =====`);
    const robots = await http.fetchText(t.robots);
    console.log(`robots.txt: HTTP ${robots.status} (${robots.body.length} bytes)`);
    writeFileSync(join(OUT, `${name}_robots.txt`), robots.body);
    const allowed = await http.isUrlAllowed(t.list);
    console.log(`list URL allowed by robots: ${allowed}`);
    if (!allowed) {
      console.log("→ robots ห้าม — ข้าม (ไม่ดึง)");
      continue;
    }
    const page = await http.fetchText(t.list);
    console.log(`list: HTTP ${page.status} (${page.body.length} bytes)`);
    if (page.status === 200) writeFileSync(join(OUT, `${name}_list.html`), page.body);
  }
  console.log(`\nบันทึกไว้ที่ ${OUT}`);
  process.exit(0);
}
main().catch((e) => {
  console.error("fatal:", e);
  process.exit(1);
});
