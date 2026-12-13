# -*- coding: utf-8 -*-
"""ดึงพิกัด+เบอร์จากหน้ารายหอ: aroundkku 139 + hongpak 35 — เขียนทีละรอบเพื่อให้ใช้บางส่วนได้"""
import sys, json, re, time, html, urllib.request, urllib.parse, os
sys.stdout.reconfigure(encoding='utf-8')
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120"}
BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data")
COORD = re.compile(r"(-?1[67]\.\d{3,})\D+(10[0-3]\.\d{3,})")
PHONE = re.compile(r"0[0-9]{1,2}[- ]?[0-9]{3}[- ]?[0-9]{4}")

def get(url, timeout=45):
    req = urllib.request.Request(url, headers=UA)
    return urllib.request.urlopen(req, timeout=timeout).read().decode("utf-8", "replace")

def save(path, arr):
    json.dump(arr, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)

# ---------- A) aroundkku ----------
ak = json.load(open(os.path.join(BASE, "aroundkku_dorms.json"), encoding="utf-8"))
got = 0
for i, d in enumerate(ak):
    if d.get("lat"): continue
    try:
        raw = get(d["url"])
        m = COORD.search(raw)
        if m:
            d["lat"] = float(m.group(1)); d["lng"] = float(m.group(2))
        ph = sorted(set(PHONE.findall(raw)))[:2]
        if ph: d["phone"] = ph[0]
        got += 1
    except Exception as e:
        d["err"] = repr(e)[:50]
    if i % 20 == 19 or i == len(ak) - 1:
        save(os.path.join(BASE, "aroundkku_dorms.json"), ak)
        print(f"aroundkku {i+1}/{len(ak)} | coords ใหม่รวม {got}")
    time.sleep(2.5)
print("aroundkku done, coords:", sum(1 for d in ak if d.get('lat')))

# ---------- B) hongpak ----------
hp = json.load(open(os.path.join(BASE, "hongpak_kk_page1.json"), encoding="utf-8"))
hp_dorms = []
for i, r in enumerate(hp["rooms"]):
    path = r if r.startswith("/") else "/" + r
    url = "https://www.hongpak.in.th" + urllib.parse.quote(path)
    rec = {"id": "hp-" + re.sub(r"\W+", "-", path.split("/")[-1])[:40], "source": "hongpak", "url": "https://www.hongpak.in.th" + path}
    try:
        raw = get(url)
        m = COORD.search(raw)
        if m: rec["lat"] = float(m.group(1)); rec["lng"] = float(m.group(2))
        ph = sorted(set(PHONE.findall(raw)))[:1]
        if ph: rec["phone"] = ph[0]
        rec["vacant"] = "ห้องว่าง" in raw
        t = re.search(r"<title>([^<]{5,90})</title>", raw)
        if t: rec["name"] = html.unescape(t.group(1)).split("|")[0].strip()
        pm = re.findall(r"([\d,]{4,7})\s*(?:-|–)?\s*([\d,]{4,7})?\s*บาท", raw)
        if pm:
            nums = sorted(float(a.replace(",", "")) for a, b in pm for a in [a] ) or []
            rec["price"] = min(int(n) for n in nums) if nums else None
        got += 1
    except Exception as e:
        rec["err"] = repr(e)[:50]
    hp_dorms.append(rec)
    if i % 15 == 14 or i == len(hp["rooms"]) - 1:
        save(os.path.join(BASE, "hongpak_dorms.json"), hp_dorms)
        print(f"hongpak {i+1}/{len(hp['rooms'])}")
    time.sleep(3)
print("hongpak done:", len(hp_dorms), "| coords:", sum(1 for d in hp_dorms if d.get('lat')))
