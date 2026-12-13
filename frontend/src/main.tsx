import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.js";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

// PWA: ลงทะเบียน Service Worker เฉพาะ production build (dev ไม่ cache กัน HMR ตีกัน)
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => {
    // ลงทะเบียนไม่สำเร็จ = ใช้แบบออนไลน์ธรรมดา ไม่ทำแอปพัง
  });
}
