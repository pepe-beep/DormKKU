// ดึงหน้า detail nayoo จริง 1 หน้า (robots อนุญาต) เพื่อออกแบบ parser — ดึงครั้งเดียว
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { PoliteHttp } from "../src/extractors/http.js";

const OUT = "D:/เตรียมตัวสอบ/โปรเจค/_scratch_sc310006/dormkku_inspect";

async function main() {
  const http = new PoliteHttp({});
  const url = "https://nayoo.co/rent/apartment-detail/khonkaen/หอพักกมลเพลส-193fagad";
  const allowed = await http.isUrlAllowed(url);
  console.log("allowed:", allowed);
  if (!allowed) process.exit(1);
  const res = await http.fetchText(url);
  console.log(`detail: HTTP ${res.status} (${res.body.length} bytes)`);
  if (res.status === 200) writeFileSync(join(OUT, "nayoo_detail.html"), res.body);
  process.exit(0);
}
main().catch((e) => {
  console.error("fatal:", e);
  process.exit(1);
});
