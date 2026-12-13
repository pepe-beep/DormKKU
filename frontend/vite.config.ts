import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true, // ฟังทุก interface → มือถือใน WiFi เดียวกันเข้าผ่าน LAN IP ได้ (demo หน้าชั้น)
    proxy: {
      // ยิง /api ผ่าน dev server → backend :3001 (same-origin สำหรับ browser = cookie ทำงานลื่น)
      "/api": { target: "http://localhost:3001", changeOrigin: false },
    },
  },
  preview: { port: 4173, host: true, proxy: { "/api": { target: "http://localhost:3001", changeOrigin: false } } },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
