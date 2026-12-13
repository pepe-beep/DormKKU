// ชั่วคราว: ดึงหน้า detail aroundkku จริง 1 หน้า ดูรูป uploads (ลบก่อน commit หรือเก็บเป็นเครื่องมือ)
import { PoliteHttp } from "../src/extractors/http.js";

(async () => {
  const http = new PoliteHttp({});
  const res = await http.fetchText(
    "http://www.aroundkku.com/property/%e0%b8%ab%e0%b8%ad%e0%b8%9e%e0%b8%b1%e0%b8%81%e0%b8%ab%e0%b8%8d%e0%b8%b4%e0%b8%87%e0%b8%9e%e0%b8%a3%e0%b8%b4%e0%b8%a1%e0%b9%82%e0%b8%a3%e0%b8%aa/"
  );
  console.log("HTTP", res.status, "bytes", res.body.length);
  const srcs = [...res.body.matchAll(/<img[^>]+src="([^"]+uploads[^"]+)"/g)].map((m) => m[1]);
  console.log("รูป uploads ในหน้า:", srcs.length);
  console.log(srcs.slice(0, 3).join("\n"));
  process.exit(0);
})();
