# Phase 6 — Final Backend Audit (13 ธ.ค. 2569)

> เกณฑ์ตาม `.ai_memory/05_roadmap_next_phases_handoff.md` §6 + mutation test 5 จุด (แนวทาง verification-first ของทีม)

## A. เกณฑ์ตรวจตาม Roadmap

| ข้อ | ผลลัพธ์ | สถานะ |
|---|---|---|
| A1 `npm run typecheck` | 0 errors | ✅ |
| A2 `npm run build` | `dist/server.js` + `dist/db/schema.sql` ครบ | ✅ |
| A3 `npm test` | **56/56 ผ่าน** (Phase 1: 5 · Phase 2: 16 · Phase 3: 10 · Phase 4: 7 · Phase 5: 18) | ✅ |
| A3a Phase 4 benchmark | 20/20 คำค้น (100% ≥ 95%) · เฉลี่ย 1.3–1.9ms/query (< 10ms) | ✅ |
| A3b Phase 5 integration | 200/201/400/401/403/404/429 ครบ · PDPA ยินยอม→ถอน→403 · RBAC · SQLi ไม่รั่ว · XSS JSON · cookie HttpOnly+SameSite=Lax · logout ไร้ผล | ✅ |
| A3c server จริงบูต (production path) | `tsx src/server.ts` → health 200 (10 ตาราง) · ค้น "กังสดาล" resolve แลนด์มาร์ก 5.53ms · stats ถูกต้อง | ✅ |
| A4 คุณภาพ DB `data/dormkku.db` | dorms 22 · dorm_sources 22 · crawl_runs 6 (completed ทั้งหมด failed=0) · เบอร์ถูกรูปแบบ **10/10** · เบอร์ปลอม **0** · freshness fresh_14d=5 / recent_6m=2 / stale_6m=15 | ✅ |
| A5 `git check-ignore` | `.ai_memory` · `backend/data/dormkku.db` · `backend/dist/server.js` · `backend/node_modules` ถูก ignore ครบ | ✅ |

หมายเหตุ A4: `price_history = 0` เพราะ DB ปัจจุบันเป็นผล crawl ก่อนตารางนี้เกิด (Phase 5) — crawl รอบถัดไป dedupe จะเริ่มบันทึกประวัติราคาให้ alert matcher ใช้ตรวจ price_drop

## B. Mutation Test (พิสูจน์ว่าชุดเทสจับบั๊กได้จริง)

วิธี: แก้โค้ดจุดยุทธศาสตร์ 1 จุด → รันเทสที่เกี่ยว → **ต้องล้ม** → restore

| MT | Mutation | เทสที่ล้ม | สถานะ |
|---|---|---|---|
| M1 | ปิด phone blocklist (`validators.ts`) | phase2 fake-phone (1/16 ล้ม) | ✅ จับได้ |
| M2 | ขยับพิกัดกังสดาล 3.7 กม. (`landmarks.ts`) | รอบแรก **ไม่จับ** → เพิ่มเทส pin ระยะ (`distKm < 0.2`) → รอบสองล้ม 1/7 | ✅ จับได้ (หลังแก้ checker gap) |
| M3 | `verifyPassword` คืน true เสมอ (`auth.ts`) | phase5 login 401 (1/14 ล้ม) | ✅ จับได้ |
| M4 | rateLimit ไม่นับยอด (`rateLimit.ts`) | phase5 429 (1/14 ล้ม) | ✅ จับได้ |
| M5 | `hasPriceDrop` คืน false (`matcher.ts`) | phase5.matcher price_drop (1/5 ล้ม) | ✅ จับได้ |

**บทเรียนจาก M2 (เหมือน Proposal รอบแรก):** mutation ที่รอด = checker มีรู — เทสเดิมยืนยัน "อันดับผลค้น" ซึ่ง tolerance กว้าง ไม่ได้ pin ค่าระยะ จึงเพิ่มเทสยืนยัน `distKm` ตรงพิกัดจริง ครอบคลุมพิกัดทั้ง 9 แลนด์มาร์กแบบตัวแทน 2 จุด (กังสดาล, รพ.ศรีนครินทร์)

## C. บั๊กที่พบและแก้ตลอด Phase 4–6 (ย่อ)

1. **Phase 4:** gender intent ไม่กรองหอ 'any' · ตัวกรอง `score > 0` ไม่ตัดหอไม่เกี่ยว (freshScore ให้คะแนนเสมอ → เปลี่ยนเป็น flag `matchedText`) · KARAOKE_MAP ขาด key แบบเว้นวรรค `"lang mor"`
2. **Phase 5:** rate-limit store module-global กินยอดข้ามเทส (register โดน 429 เงียบ) → `resetRateLimits()` ต่อเทส · `server.address()` null ก่อน event `listening` → รอ promise · fetch keep-alive ทำ `server.close()` ค้าง → `closeAllConnections()` · FK consent_id ในเทส seed ต้องมีแถว pdpa_consents จริง · authRouter ถูก mount ซ้ำ 2 รอบ (ตัวแรกไม่มี rate limit ชนะ) → mount ครั้งเดียวส่ง limiter เป็นพารามิเตอร์
3. **Phase 6:** mutation M2 เปิดเผย checker gap → เพิ่มเทส pin ระยะแลนด์มาร์ก

## D. ข้อจำกัดที่ยังเปิดไว้ (ส่งต่อ Phase 7–9)

- renthub: SSR จริง JS-rendered → ได้ batch marker (ต้อง headless/GraphQL ซึ่งห้ามตามกติกา → คง status quo)
- ~~rentkrub/nayoo: list selector ยัง draft — ต้องจับ HTML จริงมาแก้ (เคารพ robots 100% ตลอด)~~ **ปิดแล้ว 13 ธ.ค. (รอบซ่อม backend — ดู §F)**
- ~~matcher `new_dorm` ใช้ watermark ในหน่วยความจำ~~ **ปิดแล้ว 13 ธ.ค. — เปลี่ยนเป็น MAX(finished_at) จาก crawl_runs**

## F. รอบซ่อม backend ค้าง/บั๊ก (13 ธ.ค. 2569 — ทำตาม objective "แก้ backend ที่ค้าง")

จับ HTML จริงมาวิเคราะห์ก่อนทุกครั้ง (`scripts/inspect-sources.ts` — เคารพ robots.txt ทุกคำขอ, gaussian delay):

| งาน | ก่อน → หลัง | รายละเอียด |
|---|---|---|
| rentkrub | ดึงได้ 0 → **การ์ดต่อการ์ด 30 ใบ/หน้า** | SSR จริงมี `#rkResults > a.rk-listing` พร้อม `data-compare-id` + ชื่อ/ที่อยู่/ราคา/รูป — record ต่อการ์ดโดยไม่แตะ `/Apt-view/` (robots ห้าม) · เบอร์/พิกัดเป็นค่าว่างตามจริง |
| nayoo | batch 1 marker → **ต่อหอ** | list = ld+json ItemList (array ระดับบน!) 30 รายการ · detail = h1 + og:title→โซน + meta description→ที่อยู่+ราคาเริ่มต้น · **กับดักจริง:** `tel:` เดียวในหน้าคือเบอร์ platform NaYoo → ห้ามเก็บเป็นเบอร์หอ |
| dormkku_official | fetch แล้วทิ้งเนื้อหา (ชื่อ generic "หอพัก มข. N") → **parse จริง** | ชื่อจริง "หอพักนักศึกษาหญิงที่ 1" · ค่าภาค 3,300 → 660/เดือน · เพศจาก h1 · กรองเมนู nav ออกจาก amenities |
| matcher watermark | Date ในหน่วยความจำ → **MAX(finished_at) จาก crawl_runs** | อยู่รอดข้าม process + format 'YYYY-MM-DD HH:MM:SS' ตรงกับ updated_at (เดิม toISOString มี 'T' เทียบ string ผิด) |
| cli parseArgs | รองรับเฉพาะ `--source X` → **รองรับ `--source=X` ด้วย** | บั๊กจริง: `--source=renthub` ถูกข้าม → วิ่ง all |
| **dedupe 3 บั๊ก PK/canonical** (พบจาก crawl --force จริง) | | ① batch ชื่อคงที่ → id ซ้ำ → **UNIQUE constraint failed** (TTL เคยซ่อนไว้) → ตรวจ id ซ้ำก่อน INSERT ② **source row เดิมต้องเป็น canonical สูงสุด** (ชื่อแก้ใหม่ → id ใหม่ → สร้างหอซ้ำทิ้งกาก orphan) ③ ชื่อ same-source ต้อง prefer-new |
| ทำความสะอาด | orphan 5 + nayoo batch marker เก่า 1 ล้างแล้ว | สถานะสุดท้าย: หอ 31 = dorm_sources 31 (ทุกหอมีต้นทางจริง) · price_history 24 |

**เกณฑ์รับรอบซ่อม:** `59/59 tests` (เพิ่ม regression 2 เคส PK/canonical) · typecheck คลีน · crawl `--force` 6/6 แหล่ง **ล้มเหลว 0** · rentkrub พบ 30 ใหม่ 5 · nayoo ต่อหอ 30→ใหม่ 5 (ชื่อจริง+โซน+ราคา) · เบอร์ปลอม/ผิดรูปแบบ 0 (รวมเบอร์ platform NaYoo ไม่หลุด) · parser ยืนยันต่อไฟล์ HTML จริง (ไม่ใช่แค่ fixture) · renthub SSR JS-rendered คง status quo ตามกติกา

## E. ลายเซ็นตรวจรับ

- [ ] ผู้ใช้ (ปกรณ์เกียรติ) ตรวจรับรายงานนี้
