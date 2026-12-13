# คู่มือรัน DormKKU บน Android (Termux) — สำหรับ demo ไม่ต้องพก laptop

ระบบทั้งหมด = **คำสั่งเดียว พอร์ตเดียว**: backend เสิร์ฟทั้ง API และหน้าเว็บ (frontend build) ที่ `http://localhost:3001`

## สิ่งที่ต้องเตรียมบน tablet (ครั้งแรกครั้งเดียว)

เปิดแอป Termux แล้วพิมพ์ทีละบรรทัด:

```bash
pkg update -y && pkg upgrade -y
pkg install nodejs unzip -y
node --version
```

- `node --version` ต้องขึ้น **v22.5 ขึ้นไป** (Termux `nodejs` ปัจจุบัน = v24 ✓ มี `node:sqlite` ในตัว)
- ถ้าเป็น v18/v20 ให้ `pkg install nodejs` (ตัว current) — อย่าใช้ `nodejs-lts`

## วิธีที่ 1 (แนะนำ) — ใช้แพ็ก `DormKKU_termux.zip` ที่เตรียมไว้

แพ็กมีครบ: โค้ด backend (compile แล้ว) + หน้าเว็บ (build แล้ว) + **ฐานข้อมูล 31 หอจริง** (ไม่ต้อง crawl บน tablet)

1. ย้าย `DormKKU_termux.zip` ไป tablet ด้วยวิธีใดก็ได้ (Google Drive / ส่งไฟล์ / สาย USB)
2. ใน Termux:

```bash
cd ~
# สมมติ zip อยู่ใน Download (Termux ต้องได้สิทธิ์ storage ก่อน: termux-setup-storage)
termux-setup-storage
unzip ~/storage/downloads/DormKKU_termux.zip -d ~
cd ~/DormKKU/backend
npm install --omit=dev --no-audit --no-fund
node dist/server.js
```

3. จบ! เปิด **Chrome บน tablet** ไปที่ `http://localhost:3001`
   - ป้าย LAN IP จะขึ้นบนหน้าจอ Termux (เช่น `http://192.168.1.44:3001`) — มือถือเครื่องอื่นใน WiFi เดียวกันเข้าได้ผ่านลิงก์นี้

## วิธีที่ 2 — git clone จาก GitHub

```bash
pkg install git -y
git clone https://github.com/pepe-beep/DormKKU.git ~/DormKKU
cd ~/DormKKU/backend
npm install --omit=dev --no-audit --no-fund
node dist/server.js
```

- ถ้า repo เป็น private จะขอ user/password → user = username GitHub, password = **Personal Access Token**
  (สร้างที่ GitHub → Settings → Developer settings → Personal access tokens → ติ๊ก `repo`)
- ทางนี้**ยังไม่มีฐานข้อมูลสำเร็จ** — ต้อง: `npm run crawl -- --source=all --limit=10` (~3 นาที, ใช้เน็ต) หรือคัดลอก `dormkku.db` จากเครื่องหลักไปวางที่ `backend/data/`

## กัน Termux โดนปิดตอน demo

```bash
termux-wake-lock        # ห้ามหลับ (ปิดด้วย termux-wake-unlock เมื่อเลิก)
```

+ ตั้ง Termux เป็น "ไม่ปรับปรุงแบตเตอรี่" ใน Android Settings → Apps → Termux → Battery

## คำสั่งใช้ประจำ

| ทำอะไร | คำสั่ง (ใน `~/DormKKU/backend`) |
|---|---|
| เปิดระบบ | `node dist/server.js` |
| อัปเดตข้อมูลประจำ (~2-3 นาที) | `npm run crawl -- --source=all --limit=10` |
| **ดึงครบทุกประกาศ** (~15-20 นาที แนะนำคืนก่อน demo) | `npm run crawl -- --source=all --limit=200 --force` |
| รันเทสทั้งหมด (ต้องติดตั้ง dev deps: `npm install` แบบไม่ตัด dev) | `npm test` |
| หยุด server | Ctrl + C |

## หมายเหตุ PWA

- เปิดจาก **tablet เอง ผ่าน `localhost:3001`** → ติดตั้ง "เพิ่มในหน้าจอหลัก" ได้ (SW/PWA ทำงานเต็มรูปแบบ)
- เปิดจากเครื่องอื่นผ่าน LAN IP → ใช้งานได้ปกติ แต่ Chrome จะไม่ให้ติดตั้ง PWA (ต้อง https/localhost ตามมาตรฐานเว็บ)
