// DormKKU Extractor HTTP (Phase 2)
// Polite fetch: User-Agent เฉพาะ, Gaussian delay 2.5–3.5s, retry/backoff (429/503/timeout),
// robots.txt cache + isUrlAllowed ตรวจทุกครั้งก่อนยิง request
import { config } from "../config.js";

export interface HttpTextResponse {
  status: number;
  body: string;
}

export interface PoliteHttpOptions {
  /** ตั้ง 0 ใน unit test เพื่อข้าม delay */
  delayMs?: number;
  jitterMinMs?: number;
  jitterMaxMs?: number;
  maxRetries?: number;
  timeoutMs?: number;
  /** ตั้ง false ได้เมื่อทดสอบ parser กับ fixture ในเครื่อง (ไม่ยิงเว็บจริง) */
  respectRobots?: boolean;
}

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
type SleepLike = (ms: number) => Promise<void>;

interface RobotsRuleSet {
  disallow: string[];
  allow: string[];
}

interface RobotsCacheEntry {
  rules: RobotsRuleSet | null; // null = ดึงไม่ได้ (404/500) → ถือว่าอนุญาต
  fetchedAt: number;
}

const ROBOTS_TTL_MS = 24 * 60 * 60 * 1000; // 1 วัน

export class PoliteHttp {
  private readonly jitterMinMs: number;
  private readonly jitterMaxMs: number;
  private readonly maxRetries: number;
  private readonly timeoutMs: number;
  private readonly respectRobots: boolean;
  private readonly fetchImpl: FetchLike;
  private readonly sleepImpl: SleepLike;
  private readonly robotsCache = new Map<string, RobotsCacheEntry>();
  /** จำนวน request จริงที่ยิงออกไป (เอาไว้ตรวจความสุภาพใน test) */
  public requestCount = 0;

  constructor(options: PoliteHttpOptions = {}, deps: { fetchImpl?: FetchLike; sleepImpl?: SleepLike } = {}) {
    this.jitterMinMs = options.jitterMinMs ?? 2500;
    this.jitterMaxMs = options.jitterMaxMs ?? 3500;
    this.maxRetries = options.maxRetries ?? 3;
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.respectRobots = options.respectRobots ?? true;
    this.fetchImpl = deps.fetchImpl ?? ((url, init) => fetch(url, init));
    this.sleepImpl = deps.sleepImpl ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  private async delay(): Promise<void> {
    if (this.jitterMinMs <= 0) return;
    // Gaussian กลาง 3,000ms sd 300 ตัดช่วงที่ [min, max]
    let u = 0, v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    const normal = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    const ms = Math.min(this.jitterMaxMs, Math.max(this.jitterMinMs, 3000 + normal * 300));
    await this.sleepImpl(ms);
  }

  private async fetchRaw(url: string): Promise<Response> {
    this.requestCount += 1;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      return await this.fetchImpl(url, {
        headers: { "User-Agent": config.crawlerUa, Accept: "text/html,application/json,*/*" },
        signal: controller.signal,
        redirect: "follow",
      });
    } finally {
      clearTimeout(timer);
    }
  }

  private async fetchRobots(origin: string): Promise<RobotsRuleSet | null> {
    const cached = this.robotsCache.get(origin);
    if (cached && Date.now() - cached.fetchedAt < ROBOTS_TTL_MS) return cached.rules;
    let rules: RobotsRuleSet | null = null;
    try {
      const res = await this.fetchRaw(`${origin}/robots.txt`);
      if (res.status === 200) {
        rules = parseRobotsTxt(await res.text());
      }
    } catch {
      rules = null;
    }
    this.robotsCache.set(origin, { rules, fetchedAt: Date.now() });
    return rules;
  }

  /** ตรวจว่า url อนุญาตตาม robots.txt ของ origin นั้น (กลุ่ม '*' และ UA ของเรา) */
  async isUrlAllowed(url: string): Promise<boolean> {
    if (!this.respectRobots) return true;
    const parsed = new URL(url);
    const origin = parsed.origin;
    const rules = await this.fetchRobots(origin);
    if (!rules) return true; // ไม่มี robots.txt → อนุญาต
    const path = parsed.pathname + (parsed.search || "");
    let matchedLen = -1;
    let matchedAllow = true;
    for (const prefix of rules.allow) {
      if (prefix && path.startsWith(prefix) && prefix.length > matchedLen) {
        matchedLen = prefix.length;
        matchedAllow = true;
      }
    }
    for (const prefix of rules.disallow) {
      if (prefix && path.startsWith(prefix) && prefix.length > matchedLen) {
        matchedLen = prefix.length;
        matchedAllow = false;
      }
    }
    return matchedAllow;
  }

  /** GET แบบสุภาพ: delay → robots ตรวจ → retry/backoff เมื่อ 429/503/timeout
   *  คืน response ไม่ว่า status อะไร (adapter เลือกเองว่าจะทำอย่างไร)
   *  throw Error เมื่อ robots.txt ห้าม */
  async fetchText(url: string): Promise<HttpTextResponse> {
    if (!(await this.isUrlAllowed(url))) {
      throw new Error(`ROBOTS_DISALLOW: ${url}`);
    }
    let last: HttpTextResponse | null = null;
    let lastError = "";
    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      await this.delay();
      try {
        const res = await this.fetchRaw(url);
        const body = await res.text();
        if (res.status === 429 || res.status === 503) {
          last = { status: res.status, body };
          const backoff = 1000 * 2 ** (attempt - 1) + Math.random() * 500;
          await this.sleepImpl(backoff);
          continue;
        }
        return { status: res.status, body };
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
        await this.sleepImpl(1000 * 2 ** (attempt - 1));
      }
    }
    if (last) return last;
    throw new Error(`FETCH_FAILED: ${url} (${lastError || "exhausted retries"})`);
  }
}

/** แปลง robots.txt เป็นกลุ่มกฎของ '*' และ UA ที่ขึ้นต้นด้วยชื่อ crawler ของเรา */
export function parseRobotsTxt(text: string, uaToken = "DormKKU"): RobotsRuleSet {
  const disallow: string[] = [];
  const allow: string[] = [];
  let appliesToUs = false;
  let sawAnyGroup = false;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (field === "user-agent") {
      const agent = value.toLowerCase();
      const startsNewGroup = sawAnyGroup && agent !== "";
      const isWildcard = agent === "*";
      const isOurs = uaToken !== "" && agent.includes(uaToken.toLowerCase());
      if (startsNewGroup && !isWildcard && !isOurs) {
        appliesToUs = false;
      } else if (isWildcard || isOurs) {
        appliesToUs = true;
        sawAnyGroup = true;
      }
      continue;
    }
    if (!appliesToUs) continue;
    if (field === "disallow") disallow.push(value);
    else if (field === "allow") allow.push(value);
  }
  return { disallow, allow };
}
