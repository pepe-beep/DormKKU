// ชั่วคราว: ยืนยัน parser ต่อไฟล์ HTML จริงที่เคยจับไว้ (ลบก่อน commit)
import { readFileSync } from "node:fs";
import { parseNayooList, parseNayooDetail } from "../src/extractors/nayoo.js";
import { parseRentKrubCards, parseRentKrubMaxPage } from "../src/extractors/rentkrub.js";
import { PoliteHttp } from "../src/extractors/http.js";
import { parseDormKkuDetail } from "../src/extractors/dormkku_official.js";

const dir = "D:/เตรียมตัวสอบ/โปรเจค/_scratch_sc310006/dormkku_inspect";
const nl = parseNayooList(readFileSync(`${dir}/nayoo_list.html`, "utf8"));
console.log("nayoo list จริง:", nl.length, "|", nl[0]?.name, "|", nl[1]?.name);
const nd = parseNayooDetail(readFileSync(`${dir}/nayoo_detail.html`, "utf8"));
console.log("nayoo detail จริง:", JSON.stringify(nd));
const rc = parseRentKrubCards(readFileSync(`${dir}/rentkrub_list.html`, "utf8"));
console.log("rentkrub การ์ดจริง:", rc.length, "|", rc[0]?.name, rc[0]?.priceMin, "|", rc[29]?.name, rc[29]?.priceMin);
console.log("rentkrub maxPage:", parseRentKrubMaxPage(readFileSync(`${dir}/rentkrub_list.html`, "utf8")));

// หน้า dorm-1 จริง → ทดสอบ parser ค่าภาค
const http = new PoliteHttp({});
const dorm1 = await http.fetchText("https://dorm.kku.ac.th/dorm-1/");
console.log("dorm-1 HTTP", dorm1.status, "bytes", dorm1.body.length);
const pd = parseDormKkuDetail(dorm1.body);
console.log("dorm-1 parsed:", JSON.stringify({
  name: pd.name, gender: pd.genderPolicy, monthly: pd.monthlyEquivMin,
  amen: (pd.amenities ?? []).slice(0, 3),
}));
const text = dorm1.body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const ats = [...text.matchAll(/บาท/g)].map((m) => m.index ?? 0).slice(0, 5);
for (const at of ats) console.log("บาท@", at, ":", text.slice(Math.max(0, at - 100), at + 40));
process.exit(0);
