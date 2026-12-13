# DormKKU Frontend (Phase 7–9) — Vite + React + TypeScript PWA

หน้าเว็บค้นหาหอพักรอบ ม.ขอนแก่น — Mobile First, WCAG 2.2 AA, Offline-first PWA

## ติดตั้ง (ครั้งแรก)

```bash
cd frontend
npm install
```

## รันระบบ (ต้องเปิด backend ก่อน)

```bash
# ทางที่ 1: dev mode (HMR เร็ว) — เปิด 2 หน้าต่าง
cd ../backend && npm run dev      # API + DB ที่ :3001 (bind 0.0.0.0 มือถือ LAN เข้าได้)
cd frontend && npm run dev        # เว็บที่ http://localhost:5173 (proxy /api → :3001)

# ทางที่ 2: production build (SW/PWA ทำงานเต็มรูปแบบ)
cd frontend && npm run build && npm run preview   # http://localhost:4173
```

**เปิดบนมือถือจริง:** มือถือต่อ WiFi เดียวกับเครื่อง → เปิด `http://<LAN-IP>:5173`
(backend พิมพ์ LAN IP ตอนบูต; frontend dev server เปิด `host: true` ให้แล้ว)
Android Chrome → เมนู → "เพิ่มในหน้าจอหลัก" = ติดตั้ง PWA ได้ทันที

## คำสั่ง

| คำสั่ง | ทำอะไร |
|---|---|
| `npm run dev` | dev server :5173 (proxy API) |
| `npm run build` | typecheck + build ลง `dist/` |
| `npm run preview` | เสิร์ฟ build จริง :4173 (SW ทำงาน) |
| `npm run typecheck` | ตรวจ TypeScript strict |
| `npm test` | unit tests (vitest, logic ล้วน 13 เคส) |

## โครงสร้าง

```
src/
├── App.tsx            # hash router + user context + แถบนำทาง
├── api.ts             # client จริง (typed) — /api ทั้งหมดผ่าน proxy
├── logic/format.ts    # logic ล้วน (buildQuery, ป้ายราคา/สถานะ/ระยะ) — test ครอบ
├── cache/idb.ts       # IndexedDB: รายการโปรด + ผลค้นหาล่าสุด (ออฟไลน์)
├── pages/             # Search / DormDetail / Auth / Alerts / Pdpa / Favorites
└── components/        # DormCard, StatusBadge (กฎความซื่อสัตย์ 3 ระดับ)
public/
├── manifest.webmanifest + icons/   # ติดตั้ง PWA
├── sw.js               # app shell = stale-while-revalidate, /api GET = network-first + cache
└── robots.txt
```

## ความฉลาด (ไม่ใช้ AI ตามหลัก "เลือกขั้นต่ำที่พอ")

1. **ค้นแบบพิมพ์ยังไงก็เจอ** — สะกดผิดไทย (`ใก้ล`/`ศรีนขริน`), คาราโอเกะอังกฤษ (`gungsadan`, `wifi`), แลนด์มาร์ก 9 จุดพิกัดจริง + เรียงระยะ Haversine
2. **แจ้งเตือนอัตโนมัติ** — จับหอใหม่ / ราคาลด (จากประวัติราคาจริง) / ห้องว่าง ตามเงื่อนไขงบ+เพศ+แลนด์มาร์ก
3. **GPS "ใกล้ฉัน"** — device capability (geolocation) + fallback แลนด์มาร์กเมื่อปฏิเสธสิทธิ์

## ความซื่อสัตย์สถานะห้องว่าง

- มีห้องว่าง (เขียว) = เฉพาะเมื่อแหล่งมีตารางห้องจริง (`renthub-room-table`)
- ยังไม่ยืนยัน (เหลือง) = แหล่งไม่มีตาราง → หน้าบังคับบอก "โทรถามก่อนเดินทาง"
- รายงานชุมชนแสดงแยก **ห้ามทับ** สถานะจากแหล่งข้อมูล

## PDPA

ยินยอมก่อนใช้ (รายงานสถานะ / รับแจ้งเตือน) → ถอนได้ทุกเมื่อหน้า PDPA ผลมีผลทันที (server บังคับ 403 ถ้าไม่ยินยอม)
