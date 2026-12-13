# Phase 7–9 — Frontend Audit (13 ธ.ค. 2569)

> เกณฑ์ตาม `.ai_memory/05_roadmap_next_phases_handoff.md` §7 + ข้อกำหนดวิชา SC310006 (React+TS, Mobile First + WCAG 2.2 AA, ความฉลาด ≥2, device capability ≥1, ข้อมูลจริง, PWA+offline+Android, PDPA)

## A. เกณฑ์ตรวจตาม Roadmap

| ข้อ | ผลลัพธ์ | สถานะ |
|---|---|---|
| A1 `npm run typecheck` (frontend) | 0 errors (strict + noUncheckedIndexedAccess) | ✅ |
| A2 `npm run build` | dist/ 179KB (gzip 56KB) + SW + manifest + icons | ✅ |
| A3 `npm test` (vitest, logic ล้วน) | **13/13 ผ่าน** (buildQuery, ป้ายราคา, กฎความซื่อสัตย์, ระยะ) | ✅ |
| A4 backend suite ยังเขียว | **56/56 ผ่าน** (เพิ่ม assert `/api/auth/session`) | ✅ |
| A5 E2E viewport **375×812** browser จริง | 7 เคสผ่าน (ดู §B) | ✅ |
| A6 **Lighthouse Mobile** | **Performance 100 · Accessibility 100 · Best Practices 100 · SEO 100** · CLS 0.032 · FCP 0.8s | ✅ |
| A7 Offline-first ทดสอบจริง | ปิด backend → reload + ค้นซ้ำ → **ได้ 22 หอครบจาก SW cache** (`dormkku-v1-api`) | ✅ |
| A8 PWA installability | SW active + scope ถูก + manifest + icons 192/512 + theme-color (ตรวจด้วย evaluate บน production build) | ✅ |

## B. E2E ผ่าน browser จริง (iab, 375×812)

| เคส | ผล |
|---|---|
| T1 โหลดหน้าแรก | 22 หอจริง + ชิปแลนด์มาร์ก 9 ปุ่ม + ตัวกรองครบ |
| T2 smart search "ใกล้อาคารวิทยวิภาส" | resolve แลนด์มาร์ก SC09 (9.5ms) — คาราโอเกะ/alias ทำงาน |
| T3 ชิป "ย่านกังสดาล" | จุดอ้างอิง + ระยะจริงเรียง asc (314 ม → 505 ม → 893 ม → 2.5 → 3.5 กม.) |
| T4 หน้ารายละเอียด | badge ซื่อสัตย์ + แหล่งข้อมูลลิงก์จริง + ปุ่ม tel: + LoginPrompt |
| T5 สมัครสมาชิก → กลับหน้าเดิม | สำเร็จ (cookie HttpOnly) — จับบั๊ก router query แล้วแก้ |
| T6 รายงานสถานะ → PDPA gate → ยินยอม → สำเร็จ | รายงานโชว์ "ว่าง 'ยังว่าง 2 ห้อง ชั้น 2' — นิสิตทดสอบ E2E" |
| T7 สร้างแจ้งเตือน (PDPA แยกวัตถุประสงค์) | "หอหญิงกังสดาล ไม่เกิน 3500 — ≤3500 บาท · ใกล้ย่านกังสดาล (≤3 กม.)" |
| T8 รายการโปรด (IndexedDB) | ♡ → หน้าโปรดโชว์ + ปุ่มโทร + นำออก |
| T9 Offline (ปิด backend) | reload + ค้นซ้ำ = 22 หอจาก SW cache |

## C. บั๊กที่ E2E/Audit จับได้และแก้แล้ว

1. **Router hash query** — `#/auth?next=…` ไม่ตรง `===` → หลุดไปหน้าค้นหา; แก้ parse ก่อน `?` + AuthPage ใช้ `next` กลับหน้าเดิม
2. **ชิปแลนด์มาร์กเรียงผิดสัญญา** — legend บอกเรียงระยะแต่ยังใช้ relevance (หอ fresh 505 ม. มาก่อน stale 314 ม.); แก้: มี anchor → sort=distance + ล็อก select
3. **Console error 401** `/api/auth/me` ตอนยังไม่ล็อกอิน → Best Practices 96; แก้ถูกทาง: เพิ่ม backend `GET /api/auth/session` (200 เสมอ) + frontend สลับมาใช้
4. **CLS 0.131 → 0.032** — reserve พื้นที่ chip-row ระหว่างโหลดแลนด์มาร์ก
5. **color-contrast / heading-order** — nav-link `#e7fffb`→`#ffffff` บน header เขียวเข้ม + การ์ด h3→h2 (ลำดับ heading ถูกต้อง)
6. **robots.txt 404 (SEO)** — เพิ่ม `public/robots.txt`
7. **โปรเซส backend เก่าครองพอร์ต** (tsx spawn child) — ทำ Lighthouse เห็น 404; แก้ด้วย taskkill PID จริงจาก netstat (เรียนรู้เครื่อง Windows)
8. **UI nit** — รายการแจ้งเตือนแสดง key `kangsadan` → แสดงชื่อไทยจากรายการแลนด์มาร์ก

## D. เช็กลิสต์ส่งงานวิชา SC310006 (Final — สัปดาห์ 15)

| ข้อกำหนดวิชา | หลักฐานในระบบ | สถานะ |
|---|---|---|
| React + TypeScript | Vite + React 18 + TS strict (0 errors) | ✅ |
| Mobile First + WCAG 2.2 AA | 375×812 ทดสอบจริง + Lighthouse Accessibility **100** (contrast/focus-visible/44px targets/aria-live) | ✅ |
| ความฉลาด ≥2 ข้อ | ① ค้นสะกดผิด/คาราโอเกะ/แลนด์มาร์ก ② แจ้งเตือน new/price_drop/vacant ③ GPS เรียงระยะ | ✅ 3 ข้อ |
| Device capability ≥1 | GPS (geolocation "ใกล้ฉัน") + touch (ปุ่มโทร/LINE 1 แตะ) | ✅ |
| ข้อมูลจริง | crawl 6 แหล่งเคารพ robots.txt — 22 หอใน DB + ระบบอัปเดตด้วย `npm run crawl` | ✅ |
| PWA + offline + Android | manifest+SW+icons · offline test ผ่านจริง · Android Chrome "เพิ่มในหน้าจอหลัก" ติดตั้งได้ | ✅ |
| PDPA | policy + consent/revoke รายวัตถุประสงค์ + server enforce 403 | ✅ |
| ทดสอบผู้ใช้ 3 คน | **ค้างสำหรับสัปดาห์ 15 (ผู้ใช้ทำเองตามแผนเรียน)** | ⏳ |

## E. ลายเซ็นตรวจรับ

- [ ] ผู้ใช้ (ปกรณ์เกียรติ) ตรวจรับรายงานนี้
