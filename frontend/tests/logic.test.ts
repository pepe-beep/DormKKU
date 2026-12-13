// DormKKU Frontend unit tests (Phase 8) — logic ล้วน (vitest, node environment)
import { describe, expect, it } from "vitest";
import { buildQuery, distLabel, formatPrice, freshnessLabel, statusBadge, zoneLabel } from "../src/logic/format.js";

describe("buildQuery", () => {
  it("รวมเฉพาะค่าที่มี + encode ภาษาไทย", () => {
    expect(buildQuery({ q: "กังสดาล", maxPrice: 3000 })).toBe("q=%E0%B8%81%E0%B8%B1%E0%B8%87%E0%B8%AA%E0%B8%94%E0%B8%B2%E0%B8%A5&maxPrice=3000");
  });
  it("ตัด undefined/ค่าว่างออกทั้งหมด", () => {
    expect(buildQuery({ q: "  ", gender: undefined, limit: 30 })).toBe("limit=30");
  });
  it("GPS + sort เรียงตามลำดับคงที่", () => {
    const q = buildQuery({ lat: 16.4445, lng: 102.828, sort: "distance" });
    expect(q).toBe("sort=distance&lat=16.4445&lng=102.828");
  });
  it("ไม่มี filter = string ว่าง", () => {
    expect(buildQuery({})).toBe("");
  });
});

describe("formatPrice", () => {
  it("min–max", () => expect(formatPrice(2800, 3500)).toBe("2,800–3,500 บาท/เดือน"));
  it("ราคาเดียว", () => expect(formatPrice(660, null)).toBe("660 บาท/เดือน"));
  it("ไม่ระบุ", () => expect(formatPrice(null, null)).toBe("ไม่ระบุราคา"));
});

describe("statusBadge — กฎความซื่อสัตย์", () => {
  it("vacant จาก renthub-room-table = มีห้องว่าง (เขียว)", () => {
    const b = statusBadge("vacant", "renthub-room-table");
    expect(b.tone).toBe("green");
    expect(b.label).toContain("มีห้องว่าง");
    expect(b.hint).toContain("renthub-room-table");
  });
  it("full = เต็ม (แดง)", () => {
    expect(statusBadge("full", "renthub-room-table").tone).toBe("red");
  });
  it("unverified = ยังไม่ยืนยัน (เหลือง) + บอกให้โทรถาม เสมอ", () => {
    const b = statusBadge("unverified", "");
    expect(b.tone).toBe("amber");
    expect(b.hint).toContain("โทร");
  });
});

describe("freshnessLabel / distLabel / zoneLabel", () => {
  it("fresh tier แผนภาพ", () => {
    expect(freshnessLabel("fresh_14d")).toContain("14");
    expect(freshnessLabel("recent_6m")).toContain("6");
    expect(freshnessLabel("stale_6m")).toContain("6");
  });
  it("ระยะ <1 กม. แสดงเมตร", () => {
    expect(distLabel(0.07)).toContain("ม.");
    expect(distLabel(2.35)).toContain("กม.");
    expect(distLabel(null)).toBeNull();
  });
  it("โซนยาวตัดด้วย ellipsis", () => {
    expect(zoneLabel("x".repeat(50))).toContain("…");
    expect(zoneLabel("สั้น")).toBe("สั้น");
  });
});
