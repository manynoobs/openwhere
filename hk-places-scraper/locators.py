"""Hong Kong branches of retail chains, from each chain's own store locator.

    python locators.py                       # every chain below -> out/locator_<chain>.csv
    python locators.py seven_eleven aeon     # only these
    python locators.py --list                # the chains and where their lists come from
    python locators.py --no-lookup           # place addresses from cached lookups only
    python locators.py --replace             # place the unplaced rows of the lists in out/ again, no requests

Government registers list a chain's shop only when the shop holds a licence of the right
kind, so chains that need none (snack shops, household stores) are missing from them and
others are listed with stale or second licences. The chain's own store list is the
strongest evidence of where its branches are today.

  seven_eleven   7-Eleven          www.7-eleven.com.hk/{en,zh}/api/store (JSON, with positions)
  circle_k       Circle K          www.circlek.hk/{en,hk}/store (list in the page, with positions)
  wellcome       Wellcome          www.wellcome.com.hk/{en,zh-hant}/store_locator (page data, with positions)
  market_place   Market Place, 3hreeSixty, Oliver's
                                   www.marketplacehk.com/{en,zh-hant}/store_locator (as Wellcome)
  best_mart_360  Best Mart 360     www.bestmart360.com store network (JSON, with positions)
  store_759      759 Store         www.759store.com/shop.php (table, no positions)
  aeon           AEON, AEON STYLE, DAISO Japan, Living PLAZA, AEON Mono Mono
                                   www.aeonstores.com.hk/shop_info/map (page, with positions)
  yata           YATA              www.yata.hk/{tch,eng}/store/<store> (one page a store, map position)
  ds_groceries   DS Groceries      www.dsgroceries.com/location/ (page, with positions)
  kai_bo         Kai Bo            www.kaibo.com.hk/address.php (table, no positions)

Not collected: PARKnSHOP (and Fusion, Taste, International), Watsons and Mannings answer
every request from a script with "Access Denied" (Akamai and Fastly bot walls), so they are
left to the government registers. Nothing here logs in or gets past such a wall.

A list without positions is placed address by address, the way hk-catering-scraper/fehd.py
places FEHD permits: first by matching the written address to a licence, a shopfront or a
shop of the other collectors' files in out/ as pipeline/places.py merges them, without any
store list (`address_match` when the building and the shop number agree,
`building_match` when only the building does), then by the government Address Lookup
Service (`als`), keeping an answer only when the street and number, village or building it
returns is the one written, its score is 60 or more (70 for a building name alone) and the
point lies in the branch's district. Lookups share fehd.py's cache (data/als_cache.json
there). For these store lists only (never for FEHD permits), a building or estate name alone
is also kept from a score of 60 (`als_name`), because the chain's own list already says the
shop is in that named centre: the point must lie in the branch's district, and where a mapped
feature carries the agreed name (iGeoCom, the Housing Authority's shopping centres or
OpenStreetMap, from out/), the point must lie within 300 m of one of them. A branch that
cannot be placed this way keeps blank lat/lon and placed_by.

Every answer is kept in data/locators/<date>/, so a stopped run resumes on the same day
without asking again. One request at a time, 1.5 seconds apart.

Standard library only; Python 3.9 or newer.
"""
import argparse
import csv
import gzip
import html
import http.cookiejar
import json
import math
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent
RAW = ROOT / "data" / "locators"
OUT = ROOT / "out"
CATERING = ROOT.parent / "hk-catering-scraper"
USER_AGENT = "hk-places-scraper/0.1 (store list collection)"
PAUSE = 1.5
COLS = ["chain", "store_id", "banner", "name_en", "name_tc", "address_en", "address_tc", "district", "phone",
        "lat", "lon", "placed_by", "source_url", "collected"]

# the 18 districts as the chains write them -> FEHD district names (fehd_latest.csv `district`)
DISTRICTS = {
    "中西區": ["Central/Western"], "灣仔區": ["Wan Chai"], "東區": ["Eastern"], "南區": ["Southern"],
    "油尖旺區": ["Yau Tsim", "Mong Kok"], "深水埗區": ["Sham Shui Po"], "九龍城區": ["Kowloon City"],
    "黃大仙區": ["Wong Tai Sin"], "觀塘區": ["Kwun Tong"], "葵青區": ["Kwai Tsing"], "荃灣區": ["Tsuen Wan"],
    "屯門區": ["Tuen Mun"], "元朗區": ["Yuen Long"], "北區": ["North"], "大埔區": ["Tai Po"], "沙田區": ["Sha Tin"],
    "西貢區": ["Sai Kung"], "離島區": ["Islands"],
}
REGIONS = {
    "香港": ["Central/Western", "Wan Chai", "Eastern", "Southern"],
    "九龍": ["Yau Tsim", "Mong Kok", "Sham Shui Po", "Kowloon City", "Wong Tai Sin", "Kwun Tong"],
    "新界": ["Kwai Tsing", "Tsuen Wan", "Tuen Mun", "Yuen Long", "North", "Tai Po", "Sha Tin", "Sai Kung", "Islands"],
}


# --------------------------------------------------------------------------- fetching

class Fetcher:
    """One request at a time with a pause; every answer kept under data/locators/<date>/<chain>/."""

    def __init__(self, today):
        self.dir = RAW / today.replace("-", "")
        self.asked = 0
        self.last = 0.0
        self.jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))

    def get(self, chain, name, url, data=None, cache=True):
        path = self.dir / chain / (name + ".gz")
        if cache and path.exists():
            with gzip.open(path, "rb") as f:
                return f.read().decode("utf-8")
        body = urllib.parse.urlencode(data).encode() if data is not None else None
        for attempt in range(5):
            wait = PAUSE - (time.time() - self.last)
            if wait > 0:
                time.sleep(wait)
            self.last = time.time()
            try:
                req = urllib.request.Request(url, data=body, headers={"User-Agent": USER_AGENT})
                with self.opener.open(req, timeout=60) as r:
                    raw = r.read()
                break
            except urllib.error.HTTPError as e:
                if e.code == 403:
                    raise Blocked(f"HTTP 403 from {url}")
                if e.code != 429 and e.code < 500:
                    raise SystemExit(f"HTTP {e.code} from {url}")
            except (urllib.error.URLError, TimeoutError, ConnectionError):
                pass
            time.sleep(10 * 2 ** attempt)
        else:
            raise SystemExit(f"no answer after 5 tries: {url}")
        self.asked += 1
        text = raw.decode("utf-8", errors="replace").lstrip("﻿")
        if cache:
            path.parent.mkdir(parents=True, exist_ok=True)
            tmp = path.with_suffix(".part")
            with gzip.open(tmp, "wb") as f:
                f.write(text.encode("utf-8"))
            tmp.replace(path)
        return text


class Blocked(Exception):
    pass


def clean(s):
    s = re.sub(r"<br\s*/?>", " ", s or "", flags=re.I)
    return " ".join(html.unescape(re.sub(r"<!--.*?-->|<[^>]+>", " ", s, flags=re.S)).split())


def num(x):
    try:
        v = float(x)
    except (TypeError, ValueError):
        return None
    return v if v == v else None


def in_hk(lat, lon):
    return lat is not None and lon is not None and 22.13 <= lat <= 22.58 and 113.82 <= lon <= 114.45


def row(chain, url, today, **kw):
    r = {c: "" for c in COLS}
    r.update(chain=chain, source_url=url, collected=today)
    for k, v in kw.items():
        r[k] = v if isinstance(v, str) else ("" if v is None else v)
    lat, lon = num(kw.get("lat")), num(kw.get("lon"))
    if in_hk(lat, lon):
        r["lat"], r["lon"], r["placed_by"] = round(lat, 6), round(lon, 6), "locator"
    else:
        r["lat"] = r["lon"] = ""
    return r


# --------------------------------------------------------------------------- Nuxt page data

_TOKEN = re.compile(r'''\s*(?:("(?:[^"\\]|\\.)*")|('(?:[^'\\]|\\.)*')|(-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)|'''
                    r'''([A-Za-z_$][\w$]*)|(.))''', re.S)


def _tokens(s):
    out, pos = [], 0
    while pos < len(s):
        m = _TOKEN.match(s, pos)
        if not m:
            break
        pos = m.end()
        dq, sq, number, ident, punct = m.groups()
        if dq is not None:
            out.append(("v", json.loads(dq)))
        elif sq is not None:
            out.append(("v", json.loads('"' + sq[1:-1].replace("\\'", "'").replace('"', '\\"') + '"')))
        elif number is not None:
            out.append(("v", float(number) if re.search(r"[.eE]", number) else int(number)))
        elif ident is not None:
            out.append(("i", ident))
        elif punct and not punct.isspace():
            out.append(("p", punct))
    return out


class _Literal:
    """Reads a JavaScript object literal whose bare names stand for the values in `env`."""

    def __init__(self, toks, env):
        self.t, self.i, self.env = toks, 0, env

    def peek(self):
        return self.t[self.i] if self.i < len(self.t) else ("p", "")

    def take(self):
        self.i += 1
        return self.t[self.i - 1]

    def value(self):
        kind, v = self.take()
        if kind == "v":
            return v
        if (kind, v) == ("p", "{"):
            obj = {}
            while self.peek() != ("p", "}"):
                _, key = self.take()
                if key == ",":
                    continue
                assert self.take() == ("p", ":")
                obj[str(key)] = self.value()
            self.take()
            return obj
        if (kind, v) == ("p", "["):
            arr = []
            while self.peek() != ("p", "]"):
                if self.peek() == ("p", ","):
                    self.take()
                    continue
                arr.append(self.value())
            self.take()
            return arr
        if (kind, v) == ("p", "-"):
            return -self.value()
        if kind == "i":
            if v in ("true", "false", "null"):
                return {"true": True, "false": False, "null": None}[v]
            if v == "void":
                self.take()
                return None
            if v == "Array" and self.peek() == ("p", "("):
                self.take()
                n = self.value()
                self.take()
                return [None] * n
            return self.env.get(v)
        raise ValueError(f"unexpected {v!r} in page data")


def nuxt_data(page):
    """The `window.__NUXT__=(function(a,b,...){return {...}}(1,"x",...))` data of a Nuxt page."""
    s = page[page.index("window.__NUXT__=") + len("window.__NUXT__="):]
    s = s[: s.index("</script>")]
    m = re.match(r"\(function\(([^)]*)\)\{return ", s)
    params = m.group(1).split(",") if m.group(1) else []
    toks = _tokens(s[m.end():])
    depth, j = 0, 0
    while True:
        kind, v = toks[j]
        if kind == "p" and v in "{[(":
            depth += 1
        elif kind == "p" and v in "}])":
            depth -= 1
        j += 1
        if depth == 0:
            break
    args, ap = [], _Literal(toks[j + 2:], {})
    while ap.peek() != ("p", ")"):
        if ap.peek() == ("p", ","):
            ap.take()
            continue
        args.append(ap.value())
    return _Literal(toks[:j], dict(zip(params, args))).value()


def nuxt_stores(page):
    for block in nuxt_data(page).get("data") or []:
        if isinstance(block, dict) and block.get("filterStoreList"):
            return block["filterStoreList"]
    raise SystemExit("store list not found in the page data")


# --------------------------------------------------------------------------- chains

def seven_eleven(fx, today):
    base = "https://www.7-eleven.com.hk/%s/api/store"
    en = json.loads(fx.get("seven_eleven", "en", base % "en"))
    zh = json.loads(fx.get("seven_eleven", "zh", base % "zh"))
    zh_at = {}
    for z in zh:
        zh_at.setdefault(z["latlng"], []).append(z)
    out = []
    for i, e in enumerate(en):
        if e["region"] == "Macau":
            continue
        z = zh[i] if i < len(zh) and zh[i]["latlng"] == e["latlng"] else (zh_at.get(e["latlng"]) or [{}])[0]
        lat, _, lon = e["latlng"].partition("|")
        out.append(row("seven_eleven", base % "en", today, banner="7-Eleven", name_en="7-Eleven", name_tc="7-Eleven",
                       address_en=e["address"], address_tc=z.get("address", ""), district=e["district"],
                       lat=lat, lon=lon))
    return out


def circle_k(fx, today):
    base = "https://www.circlek.hk/%s/store"

    def stores(lang):
        page = fx.get("circle_k", lang, base % lang)
        m = re.search(r"store_list = jQuery\.parseJSON\('(.*?)'\);", page, re.S)
        return {r["store_no"]: r for group in json.loads(m.group(1).replace("\\'", "'")).values() for r in group}
    en, tc = stores("en"), stores("hk")
    out = []
    for no, e in en.items():
        if e["zone"] not in ("Hong Kong Island", "Kowloon", "New Territories"):
            continue
        t = tc.get(no, {})
        out.append(row("circle_k", base % "en", today, store_id=no, banner="Circle K", name_en="Circle K",
                       name_tc="OK便利店", address_en=e["address"], address_tc=t.get("address", ""),
                       district=e["location"], phone="", lat=e["latitude"], lon=e["longitude"]))
    return out


def _superweb(fx, today, chain, host, banner_of):
    """Wellcome and Market Place share one shop platform; the locator page carries every store."""
    url = f"https://{host}/%s/store_locator"
    en = {s["storeId"]: s for s in nuxt_stores(fx.get(chain, "en", url % "en"))}
    tc = {s["storeId"]: s for s in nuxt_stores(fx.get(chain, "zh-hant", url % "zh-hant"))}
    out, seen = [], set()
    for sid in sorted(en):
        e, t = en[sid], tc.get(sid, {})
        # the same shop is sometimes listed twice (an older and a newer store id): keep one
        key = re.sub(r"\W", "", (e.get("storeAddress") or "").upper())
        if key in seen:
            continue
        seen.add(key)
        out.append(row(chain, url % "en", today, store_id=str(sid), banner=banner_of(e.get("storeName", "")),
                       name_en=(e.get("storeName") or "").strip(), name_tc=(t.get("storeName") or "").strip(),
                       address_en=(e.get("storeAddress") or "").strip(),
                       address_tc=(t.get("storeAddress") or "").strip(), phone=e.get("tel") or "",
                       lat=e.get("latitude"), lon=e.get("longitude")))
    return out


def wellcome(fx, today):
    return _superweb(fx, today, "wellcome", "www.wellcome.com.hk", lambda name: "Wellcome")


def market_place(fx, today):
    def banner(name):
        if re.match(r"\s*3hree\s*sixty", name, re.I):
            return "3hreeSixty"
        if re.match(r"\s*oliver", name, re.I):
            return "Oliver's"
        return "Market Place"
    return _superweb(fx, today, "market_place", "www.marketplacehk.com", banner)


def best_mart_360(fx, today):
    site = "https://www.bestmart360.com/index.php?route=%s"
    lists = {}
    for lang in ("zh", "en"):
        if lang == "en" and not (fx.dir / "best_mart_360" / "en_5.gz").exists():
            # the site keeps the language in its session
            fx.get("best_mart_360", "language", site % "common/language/language",
                   {"code": "en-gb", "redirect": "https://www.bestmart360.com/storenetwork"}, cache=False)
        for region in ("5", "6", "4"):  # Hong Kong Island, Kowloon, New Territories (7 is Macau)
            page = fx.get("best_mart_360", f"{lang}_{region}", site % "information/sale_address/getList",
                          {"region_id": region, "sale_address_category": "all", "frozen": "0", "brand": "",
                           "search_sale_address": "", "point": ""})
            for s in json.loads(page)["sale_address_lists"]:
                lists.setdefault(lang, {})[s["sale_address_id"]] = s
    out = []
    for sid, t in lists["zh"].items():
        e = lists.get("en", {}).get(sid, {})
        out.append(row("best_mart_360", "https://www.bestmart360.com/storenetwork", today, store_id=sid,
                       banner=t.get("brand") or "Best Mart 360", name_en=e.get("title", ""), name_tc=t["title"],
                       address_en=clean(e.get("content", "")), address_tc=clean(t["content"]),
                       phone=t.get("telephone", ""), lat=t.get("lat"), lon=t.get("lng")))
    return out


def store_759(fx, today):
    url = "https://www.759store.com/shop.php"

    def table(page):
        rows = {}
        for sid, tr in re.findall(r'data-href="shop_detail\.php\?id=(\d+)[^"]*">(.*?)</tr>', page, re.S):
            cells = [clean(c) for c in re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S)]
            if len(cells) >= 5:
                rows[sid] = cells
        return rows
    tc = table(fx.get("store_759", "tc", url))
    en = table(fx.get("store_759", "en", url + "?lang=eng"))
    banners = {"759阿信屋": "759 Store", "超級市場": "759 Store", "急凍食品市場": "759 Store", "759麵包工房": "759 Bakery"}
    out = []
    for sid, (district, kind, name, address, phone) in tc.items():
        e = en.get(sid, ["", "", "", "", ""])
        out.append(row("store_759", url, today, store_id=sid, banner=banners.get(kind, kind),
                       name_en=" ".join(x for x in ("759 Store" if kind != "759麵包工房" else "759 Bakery", e[2]) if x),
                       name_tc=f"{kind} {name}", address_en=e[3], address_tc=address, district=district, phone=phone))
    return out


def aeon(fx, today):
    url = "https://www.aeonstores.com.hk/shop_info/map"

    def shops(page):
        out = {}
        for block in page.split('<div class="shoplist">')[1:]:
            get = lambda attr: html.unescape((re.search(attr + r'="([^"]*)"', block) or [None, ""])[1])
            ll = re.search(r"LatLng\(([-\d.]+),\s*([-\d.]+)\)", block)
            out[get("data-id")] = {"name": " ".join(get("data-name").split()), "address": " ".join(get("data-address").split()),
                                   "lat": ll.group(1) if ll else "", "lon": ll.group(2) if ll else "",
                                   "phone": clean((re.search(r"<li>(?:電話|Tel)[^<]*<br\s*/>(.*?)</li>", block, re.S)
                                                   or [None, ""])[1])}
        return out
    tc, en = shops(fx.get("aeon", "tc", url)), shops(fx.get("aeon", "en", url + "?lang=en"))

    def banner(name):
        n = name.upper()
        for prefix, b in (("KOMEDA", "KOMEDA's Coffee"), ("DAISO", "Daiso"), ("LIVING PLAZA", "Living Plaza by AEON"),
                          ("AEON MONO MONO", "Mono Mono"), ("AEON", "AEON")):
            if n.startswith(prefix):
                return b
        return name
    out = []
    for sid, e in en.items():
        t = tc.get(sid, {})
        out.append(row("aeon", url + "?lang=en", today, store_id=sid, banner=banner(e["name"]), name_en=e["name"],
                       name_tc=t.get("name", ""), address_en=e["address"], address_tc=t.get("address", ""),
                       phone=t.get("phone") or e["phone"], lat=e["lat"] or t.get("lat"), lon=e["lon"] or t.get("lon")))
    return out


def yata(fx, today):
    base = "https://www.yata.hk/%s/store/"
    slugs = []
    for s in re.findall(r'href="/tch/store/([^"/]+)/"', fx.get("yata", "list", base % "tch")):
        if s not in slugs:
            slugs.append(s)
    out = []
    for slug in slugs:
        page = {}
        for lang in ("tch", "eng"):
            p = fx.get("yata", f"{lang}_{re.sub(r'[^0-9A-Za-z-]', '_', urllib.parse.quote(slug))}",
                       base % lang + urllib.parse.quote(slug) + "/")
            title = clean((re.search(r"<title>(.*?)</title>", p, re.S) or [None, ""])[1]).split("｜")[0]
            i = p.find("mapsection")
            text = [x for x in (clean(y) for y in re.split(r"<[^>]+>", p[i:i + 4000])) if x] if i >= 0 else []
            addr = ""
            for k, x in enumerate(text):
                if x in ("店鋪地址", "Location") and k + 1 < len(text):
                    addr = text[k + 1]
                    break
            ll = re.search(r"!2d([\d.]+)!3d([\d.]+)", p)
            page[lang] = {"name": title, "address": addr, "lat": ll.group(2) if ll else "", "lon": ll.group(1) if ll else ""}
        t, e = page["tch"], page["eng"]
        out.append(row("yata", base % "tch" + urllib.parse.quote(slug) + "/", today, store_id=slug, banner="YATA",
                       name_en=e["name"], name_tc=t["name"], address_en=e["address"], address_tc=t["address"],
                       lat=t["lat"] or e["lat"], lon=t["lon"] or e["lon"]))
    return out


def ds_groceries(fx, today):
    url = "https://www.dsgroceries.com/location/"
    page = fx.get("ds_groceries", "location", url)
    at = {}
    for m in re.finditer(r'data-markers="([^"]*)"', page):
        for mk in json.loads(html.unescape(m.group(1))):
            at[str(mk["id"])] = mk["latLang"]
    parts = re.split(r'(?=<div[^>]*data-post-id="\d+")', page)
    out, seen = [], set()
    for part in parts:
        m = re.match(r'<div[^>]*data-post-id="(\d+)"', part)
        if not m or m.group(1) not in at or m.group(1) in seen:
            continue
        sid = m.group(1)
        seen.add(sid)
        heads = [clean(h) for h in re.findall(r'<h2 class="elementor-heading-title[^"]*">(.*?)</h2>', part, re.S)]
        if len(heads) < 2:
            continue
        name = heads[0]
        tc_name = " ".join(w for w in name.split() if re.search(r"[㐀-鿿]", w))
        en_name = " ".join(w for w in name.split() if not re.search(r"[㐀-鿿]", w))
        out.append(row("ds_groceries", url, today, store_id=sid, banner="DS Groceries", name_en=en_name, name_tc=tc_name,
                       address_tc=heads[1], lat=at[sid].get("lat"), lon=at[sid].get("lng")))
    return out


def kai_bo(fx, today):
    url = "https://www.kaibo.com.hk/address.php"
    page = fx.get("kai_bo", "address", url)
    out = []
    for n, body in enumerate(re.findall(r'<tbody class="addrTBody">(.*?)</tbody>', page, re.S), 1):
        cells = re.findall(r"<td[^>]*>(.*?)</td>", body, re.S)
        if len(cells) < 2:
            continue
        name = clean(cells[0])
        tc, _, en = cells[1].partition("<br")
        en = re.sub(r"^\s*/?>", "", en)
        tc, en = clean(tc), clean(en)
        region = next((r for r in REGIONS if tc.startswith(r)), "")
        out.append(row("kai_bo", url, today, store_id=str(n), banner="Kai Bo", name_en="Kai Bo", name_tc=f"佳寶 {name}",
                       address_en=en, address_tc=tc, district=region))
    return out


CHAINS = {
    "seven_eleven": seven_eleven, "circle_k": circle_k, "wellcome": wellcome, "market_place": market_place,
    "best_mart_360": best_mart_360, "store_759": store_759, "aeon": aeon, "yata": yata,
    "ds_groceries": ds_groceries, "kai_bo": kai_bo,
}


# --------------------------------------------------------------------------- placing addresses

NAME_SCORE = 60  # a building or estate name alone, for store lists only (fehd.ALS_MIN_SCORE_NAME is 70)
NAME_RADIUS = 300  # metres from a mapped feature carrying the agreed name
GENERIC_NAMES = {"SHOPPINGCENTRE", "SHOPPINGCENTER", "COMMERCIALCENTRE", "SHOPPINGARCADE", "SHOPPINGMALL",
                 "購物中心", "商場", "商塲", "商業中心", "停車場"}


def metres(lat1, lon1, lat2, lon2):
    dy = (lat1 - lat2) * 111320
    dx = (lon1 - lon2) * 111320 * math.cos(math.radians((lat1 + lat2) / 2))
    return math.hypot(dx, dy)


def name_key(s, norm):
    """English names as fehd.als_check keys them (letters and digits of hkaddress._norm), Chinese as written."""
    s = s or ""
    if re.search(r"[\u4e00-\u9fff]", s):
        return re.sub(r"\s+", "", s)
    return re.sub(r"[^A-Z0-9]", "", norm(s))


def read_features(norm, out=OUT):
    """Named mapped features (name keys, lat, lon) from the other collectors' files in out/, or
    None when none of them is there (then the name-only rule is not used at all)."""
    feats, seen = [], False
    for fname, cols, lat, lon in (("igeocom_places.csv", ("name_en", "name_zh"), "lat", "lon"),
                                  ("csdi_ha_shopping_centres.csv", ("estate_name_en", "estate_name_tc"), "lat", "lon"),
                                  ("osm_places.csv", ("name", "name_en", "name_zh"), "lat", "lon")):
        path = out / fname
        if not path.exists():
            continue
        seen = True
        with open(path, encoding="utf-8-sig", newline="") as f:
            for r in csv.DictReader(f):
                try:
                    la, lo = float(r[lat]), float(r[lon])
                except (TypeError, ValueError):
                    continue
                keys = {name_key(r.get(c), norm) for c in cols} - {""}
                if keys:
                    feats.append((keys, la, lo))
    return feats if seen else None


def name_accept(res, near, features):
    """The store-list rule for an answer that agrees on a building or estate name alone with a
    score of NAME_SCORE..69: in the branch's district (`near`), and within NAME_RADIUS of a mapped
    feature whose name contains an agreed name wherever such a feature exists."""
    if features is None or not res or not res["agree"] or not set(res["agree"]) <= {"name", "name_tc"}:
        return False
    if not NAME_SCORE <= res["score"] or not near(res["lat"], res["lon"]):
        return False
    names = [n for n in res.get("names", ()) if n not in GENERIC_NAMES]
    if not names:
        return False
    named = [(la, lo) for keys, la, lo in features if any(n in k for n in names for k in keys)]
    return not named or any(metres(res["lat"], res["lon"], la, lo) <= NAME_RADIUS for la, lo in named)


class Placer:
    """Places a written address the way fehd.py places FEHD permits, sharing its lookups; a
    building or estate name alone is accepted from a lower score for store lists (name_accept)."""

    def __init__(self, no_lookup):
        sys.path.insert(0, str(CATERING))
        import fehd  # noqa: E402  (hk-catering-scraper/fehd.py: address matching and lookups)
        self.fehd = fehd
        self.no_lookup = no_lookup
        path = CATERING / "out" / "fehd_latest.csv"
        if not path.exists():
            raise SystemExit(f"{path} is needed to place addresses: cd hk-catering-scraper && python3 fehd.py latest")
        with open(path, encoding="utf-8-sig", newline="") as f:
            rows = list(csv.DictReader(f))
        self.districts = fehd.Districts(rows)
        # the licences, shopfronts and the registers' and OpenStreetMap's shops as places.py merges
        # them, built from the collectors' files without any store list (a branch must not be placed
        # by its own list) and without FEHD permits; the published place layers are not read
        cats = fehd.reference_layers([r for r in rows if r["source"] != "permit"], OUT, with_locators=False)
        self.refs = fehd.reference_points(rows, cats)
        self.by_key = {}
        for i, ref in enumerate(self.refs):
            for k in ref["parsed"]["keys"]:
                self.by_key.setdefault(k, []).append(i)
        self.cache = json.loads(fehd.ALS_CACHE.read_text()) if fehd.ALS_CACHE.exists() else {}
        self.state = {"asked": 0, "fails": 0}
        self.features = read_features(fehd.hkaddress._norm)

    def near(self, districts, lat, lon):
        return not districts or any(self.districts.near(d, lat, lon) for d in districts)

    def place(self, r):
        f, hka = self.fehd, self.fehd.hkaddress
        districts = DISTRICTS.get(r["district"]) or REGIONS.get(r["district"]) or []
        tc = re.sub(r"^(香港|九龍|新界)", "", r["address_tc"]) if r["address_tc"] else ""
        parsed = hka.parse(r["address_en"], r["address_tc"])
        probe = {"district": tuple(districts), "name_en": r["name_en"], "name_tc": r["name_tc"]}

        class Within:
            near = staticmethod(lambda d, lat, lon: self.near(d, lat, lon))
        m = f.match_address(probe, parsed, self.refs, self.by_key, Within)
        if m:
            return m[0], m[1], m[2]
        answers = []
        for q in (hka.query_text(r["address_en"]) if r["address_en"] else "",
                  re.sub(r"\s+", "", r["address_tc"])):
            if not q or self.no_lookup and q not in self.cache:
                continue
            res = f.als_check(f.als_lookup(q, self.cache, self.state), parsed, tc or r["address_tc"], r["address_en"])
            if res and f.als_accept(res) and self.near(districts, res["lat"], res["lon"]):
                return res["lat"], res["lon"], "als"
            answers.append(res)
        for res in answers:  # store lists only: a name alone from a lower score, checked against mapped features
            if name_accept(res, lambda lat, lon: self.near(districts, lat, lon), self.features):
                return res["lat"], res["lon"], "als_name"
        return None

    def save(self):
        self.fehd.save_json(self.fehd.ALS_CACHE, self.cache)


# --------------------------------------------------------------------------- main

def replace(chains):
    """Place again the rows of out/locator_<chain>.csv that have no position, from cached lookups."""
    placer = Placer(True)
    for name in chains:
        path = OUT / f"locator_{name}.csv"
        if not path.exists():
            continue
        with open(path, encoding="utf-8-sig", newline="") as f:
            rows = list(csv.DictReader(f))
        before = Counter(r["placed_by"] or "not placed" for r in rows)
        for r in rows:
            if not r["placed_by"]:
                got = placer.place(r)
                if got:
                    r["lat"], r["lon"], r["placed_by"] = round(got[0], 6), round(got[1], 6), got[2]
        with open(path, "w", newline="", encoding="utf-8-sig") as f:
            w = csv.DictWriter(f, fieldnames=COLS)
            w.writeheader()
            w.writerows(rows)
        after = Counter(r["placed_by"] or "not placed" for r in rows)
        if after != before:
            print(f"{name}: {len(rows)} branches; positions: {', '.join('%s %d' % kv for kv in after.most_common())}")


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("chains", nargs="*", help="chains to collect (default: all)")
    ap.add_argument("--list", action="store_true", help="list the chains")
    ap.add_argument("--no-lookup", action="store_true", help="use cached address lookups only")
    ap.add_argument("--replace", action="store_true",
                    help="place the unplaced rows of the lists already in out/ again (cached lookups only, no requests)")
    args = ap.parse_args()
    if args.list:
        doc = __doc__.split("\n\n")[3]
        print(doc)
        return
    unknown = set(args.chains) - set(CHAINS)
    if unknown:
        raise SystemExit(f"unknown chain(s): {', '.join(sorted(unknown))}; see --list")
    if args.replace:
        return replace(args.chains or list(CHAINS))
    today = date.today().isoformat()
    fx = Fetcher(today)
    placer = None
    OUT.mkdir(exist_ok=True)
    try:
        for name in args.chains or CHAINS:
            try:
                rows = CHAINS[name](fx, today)
            except Blocked as e:
                print(f"{name}: blocked ({e}); not collected")
                continue
            todo = [r for r in rows if not r["placed_by"]]
            if todo:
                placer = placer or Placer(args.no_lookup)
                for r in todo:
                    got = placer.place(r)
                    if got:
                        r["lat"], r["lon"], r["placed_by"] = round(got[0], 6), round(got[1], 6), got[2]
            with open(OUT / f"locator_{name}.csv", "w", newline="", encoding="utf-8-sig") as f:
                w = csv.DictWriter(f, fieldnames=COLS)
                w.writeheader()
                w.writerows(rows)
            how = Counter(r["placed_by"] or "not placed" for r in rows)
            banners = Counter(r["banner"] for r in rows)
            print(f"{name}: {len(rows)} branches ({', '.join('%s %d' % kv for kv in banners.most_common())}); "
                  f"positions: {', '.join('%s %d' % kv for kv in how.most_common())}")
    finally:
        if placer:
            placer.save()
    print(f"{fx.asked} requests; answers kept in {fx.dir}")


if __name__ == "__main__":
    sys.exit(main())
