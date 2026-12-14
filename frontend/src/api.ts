// API client — ทุก request ผ่าน vite proxy (same-origin) → cookie session ทำงานโดยอัตโนมัติ
import { buildQuery, type SearchFilters } from "./logic/format.js";

export interface Landmark {
  key: string;
  name: string;
  shortName?: string;
  category?: "zone" | "faculty" | "hub";
  lat: number;
  lng: number;
}

export interface Dorm {
  id: string;
  name: string;
  zone: string;
  address: string;
  gender_policy: string;
  dorm_type: string;
  price_min: number | null;
  price_max: number | null;
  monthly_equiv_min: number | null;
  water_rate: string;
  electric_rate: string;
  deposit: string;
  phone: string;
  line_id: string;
  lat: number | null;
  lng: number | null;
  image_url: string;
  images_json?: string;
  amenities_json: string;
  description?: string;
  extra_json?: string;
  rooms_json?: string;
  availability_status: string;
  availability_source: string;
  freshness_tier: string;
  effectivePrice?: number | null;
  distKm?: number | null;
  matchedLandmark?: string | null;
  score?: number;
}

export interface SearchResponse {
  total: number;
  count: number;
  landmark: { key: string; name: string } | null;
  tookMs: number;
  dorms: Dorm[];
}

export interface DormDetail {
  dorm: Dorm;
  sources: Array<{
    source_name: string;
    source_url: string;
    raw_name: string;
    raw_price_min: number | null;
    source_updated_at: string | null;
    fetched_at: string;
  }>;
  communityReports: Array<{
    reported_status: string;
    note: string;
    created_at: string;
    display_name: string;
  }>;
}

export interface User {
  id: number;
  email: string;
  displayName: string;
  role: string;
}

export interface ConsentRow {
  purpose: string;
  accepted: number;
  consented_at: string;
  revoked_at: string | null;
}

export interface MeResponse {
  user: User;
  consents: ConsentRow[];
}

export interface AlertRow {
  id: number;
  name: string;
  query_text: string;
  max_price: number | null;
  gender_policy: string;
  landmark_key: string;
  max_dist_km: number | null;
  active: number;
  created_at: string;
}

export interface AlertMatch {
  id: number;
  alert_id: number;
  dorm_id: string;
  dorm_name: string;
  match_reason: string;
  seen: number;
  matched_at: string;
  phone: string;
}

export class ApiError extends Error {
  status: number;
  body: Record<string, unknown>;
  constructor(status: number, body: Record<string, unknown>) {
    super(String(body.error ?? `HTTP ${status}`));
    this.status = status;
    this.body = body;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: "include",
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
    ...init,
  });
  let body: Record<string, unknown> = {};
  try {
    body = res.status === 204 ? {} : ((await res.json()) as Record<string, unknown>);
  } catch {
    body = {};
  }
  if (!res.ok) throw new ApiError(res.status, body);
  return body as T;
}

export const api = {
  health: () => request<{ status: string }>("/api/health"),
  search: (f: SearchFilters) => {
    const q = buildQuery(f);
    return request<SearchResponse>(`/api/dorms${q ? `?${q}` : ""}`);
  },
  dorm: (id: string) => request<DormDetail>(`/api/dorms/${encodeURIComponent(id)}`),
  reports: (id: string) =>
    request<{ reports: DormDetail["communityReports"] }>(`/api/dorms/${encodeURIComponent(id)}/status-reports`),
  landmarks: () => request<{ landmarks: Landmark[] }>("/api/landmarks"),
  stats: () =>
    request<{
      dorms: number;
      withPhone: number;
      withCoords: number;
      reportedVacant: number;
      sources: Array<{ source_name: string; n: number }>;
      lastCrawl: { source_name: string; status: string; finished_at: string | null } | null;
    }>("/api/stats"),
  policy: () =>
    request<{ version: string; controller: string; purposes: Record<string, string>; rights: string[] }>("/api/pdpa/policy"),
  me: () => request<MeResponse>("/api/auth/me"),
  /** ตรวจสถานะล็อกอินตอนเปิดแอป — 200 เสมอ ไม่กระตุ้น console error */
  session: () => request<{ authenticated: boolean } & Partial<MeResponse>>("/api/auth/session"),
  register: (b: { email: string; password: string; displayName: string }) =>
    request<{ user: User }>("/api/auth/register", { method: "POST", body: JSON.stringify(b) }),
  login: (b: { email: string; password: string }) =>
    request<{ user: User }>("/api/auth/login", { method: "POST", body: JSON.stringify(b) }),
  logout: () => request<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),
  giveConsent: (purpose: string) =>
    request<{ ok: boolean }>("/api/pdpa/consent", { method: "POST", body: JSON.stringify({ purpose }) }),
  revokeConsent: (purpose: string) =>
    request<{ ok: boolean }>(`/api/pdpa/consent/${encodeURIComponent(purpose)}`, { method: "DELETE" }),
  submitReport: (dormId: string, b: { reportedStatus: "vacant" | "full"; note?: string }) =>
    request<{ id: number }>(`/api/dorms/${encodeURIComponent(dormId)}/status-reports`, {
      method: "POST",
      body: JSON.stringify(b),
    }),
  alerts: () => request<{ alerts: AlertRow[] }>("/api/alerts"),
  createAlert: (b: {
    name: string;
    maxPrice?: number | null;
    genderPolicy?: string;
    landmarkKey?: string;
    maxDistKm?: number | null;
  }) => request<{ id: number }>("/api/alerts", { method: "POST", body: JSON.stringify(b) }),
  deleteAlert: (id: number) => request<{ ok: boolean }>(`/api/alerts/${id}`, { method: "DELETE" }),
  alertMatches: () => request<{ matches: AlertMatch[] }>("/api/alerts/matches"),
  seenMatch: (id: number) =>
    request<{ ok: boolean }>(`/api/alerts/matches/${id}/seen`, { method: "PATCH" }),
};
