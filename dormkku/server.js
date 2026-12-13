// DormKKU demo server — zero-dependency (node:http) ตามวิชาแต่ลด dependency ให้รันได้ทันที
// ใช้งาน: node server.js  → http://localhost:3000
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { extname, join } from "node:path";

const PORT = process.env.PORT || 3000;
const ROOT = import.meta.dirname;

function readJsonSafe(p) {
  try {
    return { ok: true, data: JSON.parse(readFileSync(p, "utf-8")) };
  } catch (e) {
    return { ok: false, retry: e.code !== "ENOENT" }; // ENOENT = ยังไม่มีไฟล์, อื่น ๆ = กำลังถูกเขียน ให้ลองใหม่
  }
}

const clean = (s) => String(s ?? "").replace(/[\uDC80-\uDCFF]|[\u0000-\u001F\u007F-\u009F\uFFFD]/g, "").trim();

function loadDorms() {
  const list = [];
  for (const f of ["aroundkku_dorms.json", "hongpak_dorms.json"]) {
    const p = join(ROOT, "data", f);
    for (let attempt = 0; attempt < 3; attempt++) {
      const r = readJsonSafe(p);
      if (!r.ok && !r.retry) break;            // ยังไม่มีไฟล์ — ข้าม
      if (!r.ok) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); continue; } // รอ 150ms แล้วอ่านซ้ำ
      for (const d of r.data) {
        list.push({
          id: d.id, source: d.source, name: clean(d.name) || "(ไม่ทราบชื่อ)",
          price: d.price ?? null, zone: d.zone || "", vacant: d.vacant ?? null,
          image: d.image || "", phone: d.phone || "",
          lat: d.lat ?? null, lng: d.lng ?? null,
          updatedAt: d.updatedAt || null, url: d.url,
        });
      }
      break;
    }
  }
  return list;
}

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".ico": "image/x-icon" };

createServer(async (req, res) => {
  const u = new URL(req.url, "http://x");
  if (u.pathname === "/api/dorms") {
    const dorms = loadDorms();
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ count: dorms.length, fetchedAt: new Date().toISOString(), dorms }));
    return;
  }
  if (u.pathname === "/api/stats") {
    const dorms = loadDorms();
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({
      total: dorms.length,
      withPrice: dorms.filter(d => d.price).length,
      withImg: dorms.filter(d => d.image).length,
      withPin: dorms.filter(d => d.lat).length,
      withPhone: dorms.filter(d => d.phone).length,
      bySource: dorms.reduce((a, d) => (a[d.source] = (a[d.source] || 0) + 1, a), {}),
    }));
    return;
  }
  let path = u.pathname === "/" ? "/index.html" : u.pathname;
  path = path.replace(/\\/g, "/").replace(/\.\./g, ""); // กัน path traversal เบื้องต้น
  try {
    const body = readFileSync(join(ROOT, "public", path));
    res.writeHead(200, { "Content-Type": MIME[extname(path)] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("404");
  }
}).listen(PORT, "0.0.0.0", () => console.log(`DormKKU demo → http://localhost:${PORT}`));
