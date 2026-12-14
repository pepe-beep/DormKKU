// CLI: npm run crawl -- --source=all|<name> --limit=N --force
// ไม่รัน cron อัตโนมัติตอนเปิด dev server — เรียกเองผ่านคำสั่งนี้เท่านั้น
import { config } from "../config.js";
import { openDatabase } from "../db/database.js";
import { ALL_SOURCE_NAMES, getAdapter } from "./index.js";
import { PoliteHttp } from "./http.js";
import { runAlertMatcher } from "../alerts/matcher.js";
import type { SourceName } from "./types.js";

function parseArgs(argv: string[]): { source: SourceName | "all"; limit: number; force: boolean; parallel: boolean } {
  let source: SourceName | "all" = "all";
  let limit = 5;
  let force = false;
  let parallel = false;
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--source") { source = argv[++i] as SourceName | "all"; }
    else if (a.startsWith("--source=")) { source = a.slice("--source=".length) as SourceName | "all"; }
    else if (a === "--limit") { limit = Number(argv[++i]) || 5; }
    else if (a.startsWith("--limit=")) { limit = Number(a.slice("--limit=".length)) || 5; }
    else if (a === "--force") { force = true; }
    else if (a === "--parallel") { parallel = true; }
    else if (!a.startsWith("--")) positional.push(a);
  }
  if (positional.length > 0) source = positional[0] as SourceName | "all";
  const valid: SourceName[] = [...ALL_SOURCE_NAMES];
  if (source !== "all" && !valid.includes(source)) {
    console.error(`ไม่รู้จักแหล่งข้อมูล: ${source} (ที่มี: all, ${valid.join(", ")})`);
    process.exit(2);
  }
  return { source, limit, force, parallel };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const db = openDatabase(config.dbPath);
  const sources: SourceName[] = args.source === "all" ? [...ALL_SOURCE_NAMES] : [args.source];

  console.log(`[crawl] sources=${sources.join(",")} limit=${args.limit} force=${args.force} parallel=${args.parallel}`);
  // watermark ของ alert matcher: ใช้ finished_at ล่าสุดของรอบที่เคย completed (เทียบ string กับ
  // dorms.updated_at ซึ่งเป็น format 'YYYY-MM-DD HH:MM:SS' เดียวกัน) — ครั้งแรกใช้เวลาเริ่มรอบนี้
  // (แก้ค้าง: เดิมใช้ Date ในหน่วยความจำ + toISOString มี 'T' ทำให้เทียบ string ผิดในวันเดียวกัน)
  const crawlStartedAt = new Date();
  const crawlStartedIso = crawlStartedAt.toISOString().slice(0, 19).replace("T", " ");
  const prevDone = db
    .prepare(
      "SELECT MAX(finished_at) AS m FROM crawl_runs WHERE status = 'completed' AND finished_at IS NOT NULL"
    )
    .get() as { m: string | null };
  const matcherSinceIso = prevDone.m ?? crawlStartedIso;

  const t0 = Date.now();
  const runSource = async (sourceName: SourceName) => {
    const adapter = getAdapter(sourceName);
    const runInfo = db
      .prepare(
        "INSERT INTO crawl_runs (source_name, status) VALUES (?, 'running')"
      )
      .run(sourceName);
    const crawlRunId = Number(runInfo.lastInsertRowid);
    const startedAt = Date.now();

    const http = new PoliteHttp({}); // live: gaussian delay 2.5–3.5s + robots.txt ตรวจทุกคำขอ
    const ctx = {
      db,
      limit: args.limit,
      force: args.force,
      http,
      log: (message: string) => console.log(`  [${sourceName}] ${message}`),
      crawlRunId,
    };

    console.log(`[crawl] === ${sourceName} เริ่มดึง (limit ${args.limit}) ===`);
    try {
      const stats = await adapter.run(ctx);
      db.prepare(
        `UPDATE crawl_runs SET
           finished_at = datetime('now'), status = 'completed',
           items_discovered = ?, items_new = ?, items_updated = ?,
           items_skipped = ?, items_failed = ?, error_summary = ?
         WHERE id = ?`
      ).run(
        stats.itemsDiscovered, stats.itemsNew, stats.itemsUpdated,
        stats.itemsSkipped, stats.itemsFailed, stats.errorSummary, crawlRunId
      );
      const secs = ((Date.now() - startedAt) / 1000).toFixed(1);
      console.log(
        `[crawl] === ${sourceName} เสร็จใน ${secs}s — ` +
        `พบ ${stats.itemsDiscovered} · ใหม่ ${stats.itemsNew} · อัปเดต ${stats.itemsUpdated} · ` +
        `ข้าม ${stats.itemsSkipped} · ล้มเหลว ${stats.itemsFailed}` +
        (stats.errorSummary ? ` (เตือน: ${stats.errorSummary.slice(0, 120)})` : "")
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      db.prepare(
        "UPDATE crawl_runs SET finished_at = datetime('now'), status = 'failed', error_summary = ? WHERE id = ?"
      ).run(msg.slice(0, 500), crawlRunId);
      console.error(`[crawl] === ${sourceName} ล้มเหลว: ${msg}`);
    }
  };

  if (args.parallel) {
    await Promise.all(sources.map(runSource));
  } else {
    for (const sourceName of sources) {
      await runSource(sourceName);
    }
  }
  console.log(`[crawl] รวมเวลาทั้งหมด ${((Date.now() - t0) / 1000).toFixed(1)}s`);

  const totals = db.prepare(
    "SELECT source_name, status, items_discovered, items_new, items_updated, items_failed FROM crawl_runs ORDER BY id DESC LIMIT ?"
  ).all(sources.length);
  console.log("\n[crawl] สรุป crawl_runs ล่าสุด:");
  for (const row of totals) console.log("  ", JSON.stringify(row));
  const phoneCount = db.prepare(
    "SELECT COUNT(*) AS n FROM dorms WHERE phone != ''"
  ).get() as { n: number };
  const dormCount = db.prepare("SELECT COUNT(*) AS n FROM dorms").get() as { n: number };
  const imageCount = db.prepare("SELECT COUNT(*) AS n FROM dorms WHERE image_url != ''").get() as { n: number };
  const coordCount = db.prepare("SELECT COUNT(*) AS n FROM dorms WHERE lat IS NOT NULL").get() as { n: number };
  const fakeCheck = db.prepare(
    "SELECT COUNT(*) AS n FROM dorms WHERE phone LIKE '001%' OR phone LIKE '015%' OR phone = '0646954719'"
  ).get() as { n: number };
  console.log(`[crawl] ฐานข้อมูล: หอทั้งหมด ${dormCount.n} · มีเบอร์ ${phoneCount.n} · มีรูป ${imageCount.n} · มีพิกัด ${coordCount.n} · เบอร์ปลอม ${fakeCheck.n} (ต้องเป็น 0)`);

  // ---- Alert Matcher หลัง crawl: จับคู่หอที่เปลี่ยนในรอบนี้กับ alerts ที่ active ----
  try {
    const matcherResult = runAlertMatcher(db, matcherSinceIso);
    console.log(
      `[crawl] alert matcher: ประเมิน ${matcherResult.alertsEvaluated} alert · ` +
      `เพิ่ม ${matcherResult.matchesInserted} match` +
      (Object.keys(matcherResult.byReason).length
        ? ` (${Object.entries(matcherResult.byReason).map(([k, v]) => `${k}=${v}`).join(", ")})`
        : "")
    );
  } catch (err) {
    console.error(`[crawl] alert matcher พัง (ไม่ทำให้ crawl ล้มเหลว): ${err instanceof Error ? err.message : err}`);
  }
  db.close();
}

main().catch((err) => {
  console.error("[crawl] fatal:", err);
  process.exit(1);
});
