// PropertyHub adapter — คอนโดให้เช่ารอบ มข. (__NEXT_DATA__ SSR, robots.txt: Allow: /)
// รวมประกาศรายห้องของโครงการเดียวกันเป็น 1 canonical record ต่อโครงการ พร้อมช่วงราคา min–max
import type { CrawlContext, CrawlStats, DormRoomInfo, RawDormRecord } from "./types.js";
import { inferZoneFromText, isPlaceholderImage } from "./geoZone.js";

const ORIGIN = "https://propertyhub.in.th";
const LIST_URL = `${ORIGIN}/เช่าคอนโด/ม-ขอนแก่น`;
const CDN_BASE = "https://bcdn.propertyhub.in.th";

export interface PropertyHubProjectGroup {
  externalId: string;
  name: string;
  slug: string;
  address: string;
  zone: string;
  priceMin: number | null;
  priceMax: number | null;
  imageUrl: string;
  images: string[];
  rooms: DormRoomInfo[];
  extra: Record<string, string>;
  sourceUpdatedAt: string | null;
}

export function parsePropertyHubNextList(html: string): {
  projects: PropertyHubProjectGroup[];
  totalPages: number;
} {
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return { projects: [], totalPages: 1 };
  try {
    const nd = JSON.parse(m[1]) as {
      props?: {
        pageProps?: {
          listings?: {
            listings?: Array<Record<string, unknown>>;
            pagination?: { totalPages?: number };
          };
        };
      };
    };
    const box = nd.props?.pageProps?.listings;
    const rawListings = Array.isArray(box?.listings) ? box.listings : [];
    const totalPages = Number(box?.pagination?.totalPages ?? 1) || 1;

    const groups = new Map<string, PropertyHubProjectGroup>();
    for (const item of rawListings) {
      const proj = (item.project ?? null) as Record<string, unknown> | null;
      const projId = proj?.id ? String(proj.id) : String(item.id ?? "");
      const projName = String(proj?.name ?? item.title ?? "").trim();
      if (!projId || !projName) continue;

      const priceObj = (item.price as Record<string, unknown> | undefined)?.forRent as
        | { monthly?: { price?: number } }
        | undefined;
      const monthly = typeof priceObj?.monthly?.price === "number" && priceObj.monthly.price >= 1000
        ? priceObj.monthly.price
        : null;

      const rawPic = String(proj?.coverPicture ?? item.coverPicture ?? "").trim();
      const pic = rawPic && !isPlaceholderImage(rawPic)
        ? (rawPic.startsWith("http") ? rawPic : `${CDN_BASE}${rawPic}`)
        : "";
      const itemPicRaw = String(item.coverPicture ?? "").trim();
      const itemPic = itemPicRaw && !isPlaceholderImage(itemPicRaw)
        ? (itemPicRaw.startsWith("http") ? itemPicRaw : `${CDN_BASE}${itemPicRaw}`)
        : "";

      const rInfo = (item.roomInformation ?? null) as { numberOfBed?: number; roomArea?: number } | null;
      const roomName = rInfo?.numberOfBed ? `${rInfo.numberOfBed} ห้องนอน` : "ห้องเช่า";
      const sizeSqm = typeof rInfo?.roomArea === "number" && rInfo.roomArea > 0 ? `${rInfo.roomArea} ตร.ม.` : undefined;
      const roomEntry: DormRoomInfo = {
        name: roomName,
        sizeSqm,
        monthlyPrice: monthly ? `${monthly.toLocaleString("en-US")} บาท` : undefined,
      };

      const updatedRaw = String(item.refreshedAt ?? item.updatedAt ?? "");
      const upd = /^\d{4}-\d{2}-\d{2}/.test(updatedRaw) ? updatedRaw.slice(0, 10) : null;

      const addr = String(proj?.address ?? "").trim();
      const title = String(item.title ?? "");
      const zone = inferZoneFromText(`${addr} ${projName} ${title}`) || "รอบ มข.";

      const existing = groups.get(projId);
      if (!existing) {
        const imgs = [pic, itemPic].filter((u, i, a) => Boolean(u) && a.indexOf(u) === i);
        groups.set(projId, {
          externalId: `proj-${projId}`,
          name: projName,
          slug: String(proj?.slug ?? "").trim(),
          address: addr,
          zone,
          priceMin: monthly,
          priceMax: monthly,
          imageUrl: imgs[0] ?? "",
          images: imgs,
          rooms: [roomEntry],
          extra: sizeSqm ? { "ขนาดห้อง": sizeSqm } : {},
          sourceUpdatedAt: upd,
        });
      } else {
        if (monthly !== null) {
          existing.priceMin = existing.priceMin === null ? monthly : Math.min(existing.priceMin, monthly);
          existing.priceMax = existing.priceMax === null ? monthly : Math.max(existing.priceMax, monthly);
        }
        for (const u of [pic, itemPic]) {
          if (u && !existing.images.includes(u) && existing.images.length < 12) existing.images.push(u);
        }
        if (!existing.imageUrl && existing.images[0]) existing.imageUrl = existing.images[0];
        if (!existing.rooms.some((r) => r.name === roomEntry.name && r.sizeSqm === roomEntry.sizeSqm) && existing.rooms.length < 10) {
          existing.rooms.push(roomEntry);
        }
        if (upd && (!existing.sourceUpdatedAt || upd > existing.sourceUpdatedAt)) {
          existing.sourceUpdatedAt = upd;
        }
        if (existing.zone === "รอบ มข." && zone !== "รอบ มข.") existing.zone = zone;
      }
    }
    return { projects: [...groups.values()], totalPages };
  } catch {
    return { projects: [], totalPages: 1 };
  }
}

export const propertyhubAdapter = {
  name: "propertyhub" as const,
  async run(ctx: CrawlContext): Promise<CrawlStats> {
    const stats: CrawlStats = {
      sourceName: "propertyhub",
      itemsDiscovered: 0,
      itemsNew: 0,
      itemsUpdated: 0,
      itemsSkipped: 0,
      itemsFailed: 0,
      errorSummary: "",
    };

    const merged = new Map<string, PropertyHubProjectGroup>();
    try {
      let totalPages = 1;
      for (let page = 1; page <= 5; page++) {
        const url = page === 1 ? LIST_URL : `${LIST_URL}/${page}`;
        const res = await ctx.http.fetchText(url);
        if (res.status !== 200) break;
        const parsed = parsePropertyHubNextList(res.body);
        totalPages = Math.min(parsed.totalPages, 5);
        for (const p of parsed.projects) {
          const prev = merged.get(p.externalId);
          if (!prev) {
            merged.set(p.externalId, p);
          } else {
            if (p.priceMin !== null) {
              prev.priceMin = prev.priceMin === null ? p.priceMin : Math.min(prev.priceMin, p.priceMin);
            }
            if (p.priceMax !== null) {
              prev.priceMax = prev.priceMax === null ? p.priceMax : Math.max(prev.priceMax, p.priceMax);
            }
            if (!prev.imageUrl && p.imageUrl) prev.imageUrl = p.imageUrl;
          }
        }
        if (page >= totalPages) break;
      }
    } catch (err) {
      stats.errorSummary = `discovery: ${err instanceof Error ? err.message : err}`;
    }

    const projects = [...merged.values()].slice(0, ctx.limit);
    stats.itemsDiscovered = projects.length;
    ctx.log(`propertyhub: discovered ${projects.length} KKU condo projects`);

    for (const p of projects) {
      try {
        const sourceUrl = p.slug ? new URL(`/เช่าคอนโด/${p.slug}`, ORIGIN).href : LIST_URL;
        const record: RawDormRecord = {
          sourceName: "propertyhub",
          sourceExternalId: p.externalId,
          sourceUrl,
          name: p.name,
          zone: p.zone,
          address: p.address,
          genderPolicy: "any",
          dormType: "private",
          priceMin: p.priceMin,
          priceMax: p.priceMax,
          monthlyEquivMin: null,
          waterRate: "",
          electricRate: "",
          deposit: "",
          leaseMinMonths: null,
          phone: "",
          lineId: "",
          lat: null,
          lng: null,
          imageUrl: p.imageUrl,
          images: p.images,
          amenities: [],
          extra: p.extra,
          rooms: p.rooms,
          availabilityStatus: "unverified",
          availabilitySource: "",
          sourceUpdatedAt: p.sourceUpdatedAt,
        };
        const r = upsert(ctx, record);
        bump(stats, r);
      } catch (err) {
        stats.itemsFailed += 1;
        const msg = `${p.name}: ${err instanceof Error ? err.message : err}`;
        stats.errorSummary = stats.errorSummary ? `${stats.errorSummary}; ${msg}` : msg;
      }
    }

    return stats;
  },
};

import { upsertExtractedDorm } from "./dedupe.js";
function upsert(ctx: CrawlContext, record: RawDormRecord) {
  return upsertExtractedDorm(ctx.db, record, { force: ctx.force });
}
function bump(stats: CrawlStats, r: { status: string }): void {
  if (r.status === "new") stats.itemsNew += 1;
  else if (r.status === "updated") stats.itemsUpdated += 1;
  else stats.itemsSkipped += 1;
}
