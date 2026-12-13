// สร้างไอคอน PNG (พื้นเขียว teal + บ้านสีขาว) ล้วน node:zlib — ไม่มี dependency
// รัน: node scripts/gen-icons.mjs
import { deflateSync } from "node:zlib";
import { writeFileSync, mkdirSync } from "node:fs";

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(width, height, rgba) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const scanlines = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) {
    scanlines[y * (width * 4 + 1)] = 0; // filter none
    rgba.copy(scanlines, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([sig, chunk("IHDR", ihdr), chunk("IDAT", deflateSync(scanlines)), chunk("IEND", Buffer.alloc(0))]);
}

function drawIcon(size) {
  const px = Buffer.alloc(size * size * 4);
  const bg = [15, 118, 110]; // teal-700
  const fg = [255, 255, 255];
  const set = (x, y, c) => {
    const i = (y * size + x) * 4;
    px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; px[i + 3] = 255;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      set(x, y, bg);
    }
  }
  // บ้าน: หลังคาสามเหลี่ยม + ตัวบ้านสี่เหลี่ยม (สัดส่วนกลางไอคอน)
  const cx = size / 2;
  const roofTop = size * 0.18;
  const roofBottom = size * 0.52;
  const roofHalf = size * 0.36;
  const bodyTop = roofBottom;
  const bodyBottom = size * 0.86;
  const bodyHalf = size * 0.26;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const inRoof =
        y >= roofTop && y < roofBottom &&
        Math.abs(x - cx) <= ((y - roofTop) / (roofBottom - roofTop)) * roofHalf;
      const inBody = y >= bodyTop && y <= bodyBottom && Math.abs(x - cx) <= bodyHalf;
      const inDoor =
        y >= size * 0.62 && y <= bodyBottom && Math.abs(x - cx) <= size * 0.09 && x >= cx - size * 0.09;
      if ((inRoof || inBody) && !inDoor) set(x, y, fg);
    }
  }
  return png(size, size, px);
}

mkdirSync(new URL("../public/icons/", import.meta.url), { recursive: true });
for (const s of [192, 512]) {
  const out = new URL(`../public/icons/icon-${s}.png`, import.meta.url);
  writeFileSync(out, drawIcon(s));
  console.log(`icon-${s}.png เขียนแล้ว`);
}
