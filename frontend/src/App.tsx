// DormKKU App (Phase 7–8) — hash router ขั้นต่ำ + user context
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api, type MeResponse } from "./api.js";
import { SearchPage } from "./pages/SearchPage.js";
import { DormDetailPage } from "./pages/DormDetailPage.js";
import { AuthPage } from "./pages/AuthPage.js";
import { AlertsPage } from "./pages/AlertsPage.js";
import { PdpaPage } from "./pages/PdpaPage.js";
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
      <nav className="nav-row" aria-label="เมนูหลัก">
        {link("#/", "ค้นหาหอ")}
        {link("#/favorites", "❤ โปรด")}
        {link("#/alerts", "แจ้งเตือน")}
        {link("#/pdpa", "PDPA")}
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
  if (path === "#/pdpa") return <PdpaPage />;
  if (path === "#/favorites") return <FavoritesPage />;
  return <SearchPage />;
}

export function App() {
  const route = useHashRoute();
  const [me, setMe] = useState<MeResponse | null>(null);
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

  return (
    <UserContext.Provider value={{ me, refresh }}>
      <div className="app-shell">
        <Nav route={route} />
        <main id="main" className="app-main">
          <Router route={route} />
        </main>
        <footer className="app-footer">
          <small>
            โครงงาน SC310006 กลุ่ม “เว็บตามหาหอว่าง” · ข้อมูลจาก 6 แหล่งสาธารณะ ·
            สถานะห้องว่างแสดงอย่างซื่อสัตย์ (ยังไม่ยืนยัน = ควรโทรถามก่อนไป)
          </small>
        </footer>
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
