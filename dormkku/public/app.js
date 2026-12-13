// DormKKU demo — client: ค้นฉลาดขั้น 1–2 (แลนด์มาร์กพ้องชื่อ + คาราโอเกะ 2 ภาษา + ทนสะกดผิด + งบ) — ไม่ใช้ AI
const $ = (s) => document.querySelector(s);
let ALL = [];
let markers = new Map(); // id -> L.Marker

// ---------- แลนด์มาร์กใน มข. (พิกัดโดยประมาณ — โครงงานจริงต้องตรวจสอบ/อัปเดต) ----------
// keys = ชื่อพ้อง / สะกดผิดที่พบบ่อย / คาราโอเกะภาษาอังกฤษ — การจับคู่จริงใช้ fuzzy คาราโอเกะอีกชั้น
const LANDMARKS = [
  { keys: ["sc09", "sc 09", "สิริธรรมชัย", "สิริธรรมไชย", "siridhamma", "วิทยวิภาส", "วิทยวิบาส", "withiwiphas"], name: "อาคารวิทยวิภาส / สิริธรรมชัย (SC09) คณะวิทยาศาสตร์", lat: 16.4698, lng: 102.8285 },
  { keys: ["sc08", "เรียนรวม วิทยาศาสตร์"], name: "อาคารเรียนรวม คณะวิทยาศาสตร์ (SC08)", lat: 16.4692, lng: 102.8276 },
  { keys: ["หอสมุด", "สมุดกลาง", "สำนักหอสมุด", "library", "lib"], name: "สำนักหอสมุดกลาง", lat: 16.4705, lng: 102.8245 },
  { keys: ["โรงพยาบาล", "รพ", "ศรีนครินทร์", "ศรีนขริน", "ศรีนคริน", "สีนครินทร์", "แพท", "แพทย์", "แพทยศาสตร์", "อาคารแพท", "hospital", "srinagarind", "srinakarin", "sri"], name: "โรงพยาบาลศรีนครินทร์ / ศูนย์แพทยศาสตร์ศึกษา (อาคารแพท)", lat: 16.4652, lng: 102.8283 },
  { keys: ["บึงสีฐาน", "บึงสีถาร", "สีฐาน", "สีถาร", "บึงแก่นนคร", "มอเก่า", "บึงขอนแก่น", "บึง", "bueng"], name: "บึงสีฐาน (มอเก่า)", lat: 16.4720, lng: 102.8289 },
  { keys: ["วิศวะ", "วิศวกรรม", "วิศวกรรมศาสตร์", "engineering", "eng"], name: "คณะวิศวกรรมศาสตร์", lat: 16.4758, lng: 102.8255 },
];

// ---------- ตัวช่วยพื้นฐาน ----------
const fmtPrice = (p) => (p ? `${p.toLocaleString("th-TH")} ฿/เดือน` : "ไม่ระบุราคา");
const fmtDate = (s) => (s ? new Date(s).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric" }) : "—");
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const stripTone = (s) => s.replace(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g, "");
const normName = (n) => stripTone(n.toLowerCase().replace(/(หอพัก|อพาร์ทเม้นท์|อพาร์ทเมนท์|apartment|residence|เรสซิเดนซ์|เรสซิเด้นท์)/g, "")).replace(/[^ก-๙a-z0-9\s]/g, "").trim();

function haversine(a, b) { // กม.
  const R = 6371, rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function levenshtein(a, b) { // DP — ข้อความสั้น พอใช้ client-side
  const m = a.length, n = b.length;
  if (!m || !n) return m + n;
  let prev = Array.from({ length: n + 1 }, (_, i) => i), cur = new Array(n + 1);
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    [prev, cur] = [cur, prev];
  }
  return prev[n];
}
const sim = (a, b) => (a || b) ? 1 - levenshtein(a, b) / Math.max(a.length, b.length, 1) : 0;

// ---------- คาราโอเกะ: ไทย → ละติน (เทียบคำค้สองภาษา โดยไม่ใช้ AI) ----------
const TH_CONS = { "ก": "g", "ข": "k", "ฃ": "k", "ค": "k", "ง": "ng", "จ": "j", "ฉ": "ch", "ช": "ch", "ซ": "s", "ฌ": "ch", "ญ": "n", "ฎ": "d", "ฏ": "t", "ฐ": "t", "ฑ": "t", "ฒ": "t", "ณ": "n", "ด": "d", "ต": "t", "ถ": "t", "ท": "t", "ธ": "t", "น": "n", "บ": "b", "ป": "p", "ผ": "p", "ฝ": "f", "พ": "p", "ฟ": "f", "ภ": "p", "ม": "m", "ย": "y", "ร": "r", "ฤ": "r", "ล": "l", "ฬ": "l", "ว": "w", "ศ": "s", "ษ": "s", "ส": "s", "ห": "h", "ฮ": "h", "อ": "a" };
const TH_VOW = { "ะ": "a", "า": "a", "ิ": "i", "ี": "i", "ึ": "u", "ื": "u", "ุ": "u", "ู": "u", "เ": "e", "แ": "ae", "โ": "o", "ไ": "ai", "ใ": "ai", "ํ": "a" };
function karaoke(s) {
  s = stripTone(s);
  let out = "";
  for (const ch of s) {
    if (TH_CONS[ch]) out += TH_CONS[ch];
    else if (ch in TH_VOW) out += TH_VOW[ch];
    else if (/[a-z0-9]/i.test(ch)) out += ch.toLowerCase();
  }
  return out;
}

// ---------- จับคู่แลนด์มาร์กแบบ fuzzy (ชื่อพ้อง + สะกดผิด + คาราโอเกะ) ----------
function findLandmark(key) {
  const qk = karaoke(key);
  const qt = stripTone(key).replace(/\s+/g, "");
  let best = null, bestScore = 0, bestWith = "";
  for (const l of LANDMARKS) {
    for (const c of [...l.keys, l.name]) {
      let score = 0;
      const ct = stripTone(c).replace(/\s+/g, "");
      if (ct.includes(qt) || qt.includes(ct)) score = Math.max(score, 0.9);                    // ตรง/ตรงบางส่วน
      score = Math.max(score, sim(qt.replace(/[^ก-๙a-z0-9]/g, ""), ct.replace(/[^ก-๙a-z0-9]/g, ""))); // ไทย↔ไทยสะกดเพี้ยน
      score = Math.max(score, sim(qk, karaoke(ct.replace(/\s+/g, ""))));                       // คาราโอเกะ (ไทย/อังกฤษ)
      if (score > bestScore) { bestScore = score; best = l; bestWith = c; }
    }
  }
  return { best, bestScore, bestWith };
}

// ---------- parser คำค้ฉลาด (ขั้น 1–2 ของบันไดค้นหา) ----------
function parseSmart(raw) {
  let text = " " + stripTone(raw.trim()) + " ";
  const ctx = { near: null, nearUnknown: "", maxp: 0, words: [] };

  // 1) งบ: "ไม่เกิน 3000", "งบ 2500", "<=3000"
  const pm = text.match(/(?:ไม่เกิน|งบ|<=|≤)\s*([0-9,]{3,})/);
  if (pm) { ctx.maxp = Number(pm[1].replace(/,/g, "")); text = text.replace(pm[0], " "); }

  // 2) แลนด์มาร์ก: "ใกล้/ใกลอ/ใกล + [อาคาร|ตึก|โรงพยาบาล|บึง|...] + ชื่อ/รหัส" (สะกดพังก็ fuzzy จับ)
  const lm = text.match(/\s(?:ใกล|near)\s*(?:อาจารย์|อาคาร|ตึก|หอสมุด|โรงพยาบาล|รพ|บึง|มอ)?\s*([a-z0-9ก-๙]{2,})/i);
  if (lm) {
    const hit = findLandmark(stripTone(lm[1]));
    if (hit.best && hit.bestScore >= 0.5) {
      ctx.near = { ...hit.best, matched: hit.bestWith, score: Math.round(hit.bestScore * 100) };
      text = text.replace(lm[0], " ");
    } else {
      ctx.nearUnknown = stripTone(lm[1]); // แจ้งอย่างซื่อสัตย์ว่ายังไม่รู้จัก
      text = text.replace(lm[0], " ");
    }
  }

  // 3) คำที่เหลือ → ค้นชื่อ/โซน (include + ทนพิมพ์ผิด + คาราโอเกะ)
  ctx.words = text.trim().split(/\s+/).filter((w) => w.length >= 2).map(stripTone);
  return ctx;
}

function smartMatch(d, ctx) {
  if (ctx.maxp && d.price && d.price > ctx.maxp) return null;
  const hay = normName(d.name + " " + d.zone + " " + d.source);
  const hayK = karaoke(hay);
  if (ctx.words.length) {
    const hit = ctx.words.some((w) => {
      const wk = karaoke(w);
      return hay.includes(w) || (wk.length >= 4 && hayK.includes(wk))                 // คาราโอเกะ 2 ภาษา
        || (w.length >= 4 && hay.split(/\s+/).some((t) => t.length >= 4 && sim(normName(t), normName(w)) >= 0.72)); // สะกดเพี้ยน
    });
    if (!hit) return null;
  }
  const out = { ...d };
  if (ctx.near && d.lat) {
    out.distKm = haversine({ lat: d.lat, lng: d.lng }, ctx.near);
    if (out.distKm > 5) return null; // "ใกล้" = ไม่เกิน 5 กม.
  }
  return out;
}

// ---------- แผนที่ ----------
const map = L.map("map").setView([16.452, 102.825], 13);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "&copy; OpenStreetMap contributors" }).addTo(map);

function dormPopup(d) {
  return `<b>${esc(d.name)}</b><br>
    ${d.price ? `<span style="color:#B45309;font-weight:700">${d.price.toLocaleString("th-TH")} ฿/เดือน</span><br>` : ""}
    ${d.zone ? `โซน: ${esc(d.zone)}<br>` : ""}
    ${d.vacant === true ? '<span style="color:#1B5E20;font-weight:700">มีห้องว่าง</span><br>' : d.vacant === false ? '<span style="color:#6B6B6B">ห้องเต็ม</span><br>' : ""}
    ${d.phone ? `โทร: ${esc(d.phone)}<br>` : ""}
    อัปเดต: ${fmtDate(d.updatedAt)}<br>
    <a href="${d.url}" target="_blank" rel="noopener">ดูต้นทาง (${d.source})</a>`;
}

function addMarker(d) {
  const m = L.marker([d.lat, d.lng], { title: d.name }).addTo(map);
  m.bindPopup(dormPopup(d));
  m.on("click", () => focusCard(d.id));
  markers.set(d.id, m);
}

function flyToDorm(d) {
  if (!d.lat) return;
  map.flyTo([d.lat, d.lng], 16, { duration: 0.8 });
  const m = markers.get(d.id);
  if (m) m.openPopup();
}

function focusCard(id) {
  const el = document.querySelector(`[data-id="${CSS.escape(id)}"]`);
  if (!el) return;
  el.classList.add("focus");
  el.scrollIntoView({ behavior: "smooth", block: "nearest" });
  setTimeout(() => el.classList.remove("focus"), 1800);
}

// ---------- เรนเดอร์ ----------
function currentList() {
  const ctx = parseSmart($("#q").value);
  const zone = $("#zone").value;
  const maxp = Number($("#maxp").value || 0) || ctx.maxp;
  const onlypin = $("#onlypin").checked;
  const sort = $("#sort").value;

  let list = ALL.map((d) => smartMatch(d, { ...ctx, maxp })).filter(Boolean);
  if (zone && !ctx.near) list = list.filter((d) => d.zone === zone);
  if (onlypin) list = list.filter((d) => d.lat);
  if (ctx.near) list.sort((a, b) => (a.distKm ?? 9) - (b.distKm ?? 9));
  else {
    const by = {
      "price-asc": (a, b) => (a.price ?? 1e9) - (b.price ?? 1e9),
      "price-desc": (a, b) => (b.price ?? -1) - (a.price ?? -1),
      name: (a, b) => a.name.localeCompare(b.name, "th"),
      updated: (a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""),
    };
    list.sort(by[sort] || by.updated);
  }
  return { list, ctx };
}

function render() {
  const { list, ctx } = currentList();

  let note = "";
  if (ctx.near) note = `โหมด "ใกล้ ${ctx.near.name}" — เรียงตามระยะทาง (จับคู่จาก "${ctx.near.matched}" · ความคล้าย ${ctx.near.score}%)${ctx.maxp ? ` · งบ ≤ ${ctx.maxp.toLocaleString("th-TH")} ฿` : ""}`;
  else if (ctx.nearUnknown) note = `ยังไม่รู้จักแลนด์มาร์ก "${ctx.nearUnknown}" — ที่รู้จักตอนนี้: SC09 วิทยาศาสตร์ · บึงสีฐาน(สีถาร) · ศรีนครินทร์/อาคารแพท · หอสมุดกลาง · วิศวะ`;
  else if (ctx.maxp) note = `กรองงบ ≤ ${ctx.maxp.toLocaleString("th-TH")} ฿/เดือน`;
  $("#smart").textContent = note;

  $("#list").innerHTML = list.length
    ? list.map((d) => `
      <article class="card" data-id="${esc(d.id)}">
        ${d.image ? `<img src="${esc(d.image)}" alt="" loading="lazy">` : ""}
        <div class="b">
          <h3>${esc(d.name)}</h3>
          <div>
            ${d.vacant === true ? '<span class="badge ok">ว่าง</span>' : d.vacant === false ? '<span class="badge no">เต็ม</span>' : ""}
            <span class="badge src">${d.source}</span>
            <span class="meta">อัปเดต ${fmtDate(d.updatedAt)}</span>
          </div>
          <p class="meta"><span class="price">${fmtPrice(d.price)}</span>${d.zone ? " · " + esc(d.zone) : ""}${ctx.near && d.distKm != null ? ` · <b>ห่าง ${d.distKm.toFixed(2)} กม.</b>` : ""}${d.lat ? ` · <a href="#" data-fly="${esc(d.id)}">📍 พิกัด</a>` : ""}</p>
          ${d.phone ? `<p class="meta">โทร ${esc(d.phone)}</p>` : ""}
        </div>
      </article>`).join("")
    : `<div class="empty">ไม่พบหอพักตามเงื่อนไข — ลอง "ใกล้บึงสีถาร" · "ใกล้อาคารแพท" · "ไม่เกิน 3000 หอหญิง"</div>`;

  for (const m of markers.values()) m.remove();
  markers.clear();
  const pts = [];
  for (const d of list) if (d.lat) { addMarker(d); pts.push([d.lat, d.lng]); }
  if (ctx.near) {
    L.circle([ctx.near.lat, ctx.near.lng], { radius: 3000, color: "#B45309", weight: 1, fillOpacity: 0.05 }).addTo(map);
    L.marker([ctx.near.lat, ctx.near.lng], {
      title: ctx.near.name,
      icon: L.divIcon({ className: "landmark", html: `<div class="lm">${esc(ctx.near.name)}</div>`, iconSize: [10, 10] }),
    }).addTo(map).bindPopup(`<b>แลนด์มาร์ก:</b> ${esc(ctx.near.name)}<br><small>พิกัดโดยประมาณ — ตรวจสอบต่อในโครงงานจริง</small>`);
    pts.push([ctx.near.lat, ctx.near.lng]);
  }
  if (pts.length) map.fitBounds(pts, { padding: [24, 24] });
}

function renderStats() {
  const t = ALL.length, wp = ALL.filter((d) => d.price).length,
        wi = ALL.filter((d) => d.image).length, pin = ALL.filter((d) => d.lat).length,
        ph = ALL.filter((d) => d.phone).length, vac = ALL.filter((d) => d.vacant === true).length;
  $("#stats").textContent =
    `พบ ${t} หอจริง · มีรูป ${wi} · มีราคา ${wp} · มีพิกัด ${pin} · มีเบอร์ ${ph} · ป้ายว่าง ${vac} · แหล่ง: aroundkku (${ALL.filter(d=>d.source==="aroundkku").length}), hongpak (${ALL.filter(d=>d.source==="hongpak").length})`;
}

// ---------- เชื่อมต่อ ----------
["#q", "#zone", "#maxp", "#sort", "#onlypin"].forEach((s) => {
  $(s).addEventListener(s === "#q" ? "input" : "change", render);
});
$("#list").addEventListener("click", (e) => {
  const fly = e.target.closest("[data-fly]");
  if (fly) { e.preventDefault(); flyToDorm(ALL.find((d) => d.id === fly.dataset.fly)); return; }
  const card = e.target.closest(".card");
  if (card) flyToDorm(ALL.find((d) => d.id === card.dataset.id));
});

(async () => {
  const res = await fetch("/api/dorms");
  const data = await res.json();
  const seen = new Set();
  ALL = data.dorms.filter((d) => (seen.has(d.id) ? false : (seen.add(d.id), true)));
  renderStats();
  render();
})();
