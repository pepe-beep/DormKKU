// DormKKU App (Phase 7–8) — hash router ขั้นต่ำ + user context
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api, type MeResponse } from "./api.js";
import { SearchPage } from "./pages/SearchPage.js";
import { DormDetailPage } from "./pages/DormDetailPage.js";
import { AuthPage } from "./pages/AuthPage.js";
import { AlertsPage } from "./pages/AlertsPage.js";
import { PrivacyPage } from "./pages/PdpaPage.js";
import { FavoritesPage } from "./pages/FavoritesPage.js";

interface UserCtx {
  me: MeResponse | null;
  refresh: () => Promise<void>;
}
const UserContext = createContext<UserCtx>({ me: null, refresh: async () => {} });
export const useUser = () => useContext(UserContext);

function useHashRoute(): string {
  const [route, setRoute] = useState(() => window.location.hash || "#/");
  useEffect(() => {
    const on = () => setRoute(window.location.hash || "#/");
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}

import { ConsentDialog } from "./components/ConsentDialog.js";

function Nav({ route }: { route: string }) {
  const { me, refresh } = useUser();
  const path = route.split("?")[0] ?? "#/";
  const link = (hash: string, label: string) => (
    <a
      href={hash}
      className={`nav-link${path === hash ? " active" : ""}`}
      aria-current={path === hash ? "page" : undefined}
    >
      {label}
    </a>
  );
  return (
    <header className="app-header">
      <div className="brand-row">
        <a href="#/" className="brand">
          🏠 DormKKU
        </a>
        {me ? (
          <button
            className="btn ghost small"
            onClick={async () => {
              await api.logout();
              await refresh();
              window.location.hash = "#/";
            }}
          >
            ออกจากระบบ ({me.user.displayName.length > 12 ? `${me.user.displayName.slice(0, 10)}…` : me.user.displayName})
          </button>
        ) : (
          <a className="btn ghost small" href="#/auth">
            เข้าสู่ระบบ
          </a>
        )}
      </div>
      {/* UX 14 ธ.ค.: เอาแท็บ "PDPA" ออกจากเมนูหลัก — นโยบายอยู่ที่ลิงก์ footer ตามธรรมเนียมเว็บมาตรฐาน */}
      <nav className="nav-row" aria-label="เมนูหลัก">
        {link("#/", "ค้นหาหอ")}
        {link("#/favorites", "❤ โปรด")}
        {link("#/alerts", "แจ้งเตือน")}
      </nav>
    </header>
  );
}

function Router({ route }: { route: string }) {
  const path = route.split("?")[0] ?? "#/"; // hash มี query ได้ (#/auth?next=…) — แก้บั๊กที่ E2E จับได้
  if (path.startsWith("#/dorm/")) {
    return <DormDetailPage dormId={decodeURIComponent(path.slice("#/dorm/".length))} />;
  }
  if (path === "#/auth") return <AuthPage />;
  if (path === "#/alerts") return <AlertsPage />;
  if (path === "#/pdpa") return <PrivacyPage />; // ลิงก์เก่ายังเปิดได้
  if (path === "#/privacy") return <PrivacyPage />;
  if (path === "#/favorites") return <FavoritesPage />;
  return <SearchPage />;
}

export function App() {
  const route = useHashRoute();
  const [me, setMe] = useState<MeResponse | null>(null);
  const [consentOpen, setConsentOpen] = useState(false);
  const refresh = async () => {
    try {
      const s = await api.session();
      setMe(s.authenticated ? ((s as unknown) as MeResponse) : null);
    } catch {
      setMe(null);
    }
  };
  useEffect(() => {
    void refresh();
  }, []);

  // Consent dialog: เด้งครั้งเดียวต่อ user เมื่อยังไม่เคยตัดสินใจเรื่องความยินยอมเลย
  useEffect(() => {
    if (!me) return;
    const decided = me.consents.some(
      (c) => ["status_report", "alert_subscription"].includes(c.purpose) && (c.accepted || c.revoked_at)
    );
    const seenKey = `dormkku_consent_seen_${me.user.id}`;
    if (!decided && !localStorage.getItem(seenKey)) {
      setConsentOpen(true);
      localStorage.setItem(seenKey, "1");
    }
  }, [me]);

  const hasActive = (purpose: string) =>
    !!me?.consents.some((c) => c.purpose === purpose && c.accepted && !c.revoked_at);

  return (
    <UserContext.Provider value={{ me, refresh }}>
      <div className="app-shell">
        <Nav route={route} />
        <main id="main" className="app-main">
          <Router route={route} />
        </main>
        <footer className="app-footer">
          <div>
            <a href="#/privacy" className="footer-link" data-testid="privacy-link">
              🔒 นโยบายความเป็นส่วนตัว
            </a>
            {me && (
              <>
                {" · "}
                <span className="muted">
                  {hasActive("status_report") && hasActive("alert_subscription")
                    ? "ยินยอมใช้ฟีเจอร์ชุมชนครบ"
                    : hasActive("status_report") || hasActive("alert_subscription")
                      ? "ยินยอมบางส่วน"
                      : "ยังไม่ยินยอมฟีเจอร์ชุมชน"}
                </span>
                <button className="btn ghost small" onClick={() => setConsentOpen(true)} data-testid="open-consent">
                  ตั้งค่า
                </button>
              </>
            )}
          </div>
          <small>
            โครงงาน SC310006 กลุ่ม “เว็บตามหาหอว่าง” · ข้อมูลจาก 6 แหล่งสาธารณะ ·
            สถานะห้องว่างแสดงอย่างซื่อสัตย์ (ยังไม่ยืนยัน = ควรโทรถามก่อนไป)
          </small>
        </footer>
        <ConsentDialog
          open={consentOpen}
          onClose={() => {
            setConsentOpen(false);
            void refresh(); // footer ต้องโชว์สถานะความยินยอมล่าสุดทันที
          }}
        />
      </div>
    </UserContext.Provider>
  );
}

/** helper สำหรับหน้าที่ต้องล็อกอิน (ใช้ซ้ำหลายจุด) */
export function LoginPrompt({ after }: { after?: string }) {
  return (
    <p className="prompt">
      ต้องเข้าสู่ระบบก่อนใช้ฟีเจอร์นี้{" "}
      <a className="btn primary small" href={after ? `#/auth?next=${encodeURIComponent(after)}` : "#/auth"}>
        เข้าสู่ระบบ / สมัครสมาชิก
      </a>
    </p>
  );
}

export type { ReactNode };
