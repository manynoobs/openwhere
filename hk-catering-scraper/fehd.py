"""Hong Kong food-business licences from the Food and Environmental Hygiene Department.

    python fehd.py latest                         # today's lists -> out/fehd_latest.csv
    python fehd.py history --start 2016-01-01     # archived monthly lists since then
    python fehd.py spans                          # out/fehd_spans.csv from every list on disk
    python fehd.py positions                      # give the licences a map position
    python fehd.py permits                        # give the permits a map position (after positions and the
                                                  # hk-places-scraper collectors, before pipeline/places.py)
    python fehd.py permits --no-lookup            # the same from cached address lookups only (no network)

Four public lists are read, each in English and Chinese:
  restaurant   general, light refreshment and marine restaurant licences
  food         food factory, bakery, siu mei, fresh provision, factory canteen and others
  permit       restricted-food permits (sushi, oysters, frozen confections, ...)
  liquor       liquor licences and club liquor licences, with the permitted head-count
               where the licence states one

Downloaded lists are kept in data/raw/<source>/<lang>/YYYYMMDD-HHMM.xml. `latest` adds
today's; `history` adds past ones from the DATA.GOV.HK historical archive (daily versions
since 2016, liquor since November 2019). `spans` turns them into one row per licence per
unbroken run with the same name, address and type, so openings, closures and name changes
can be dated.

`positions` reads the map position the department publishes for every restaurant, food and
liquor licence in force (point data on portal.csdi.gov.hk, joined by licence number), keeps
it in data/positions.json and writes both CSVs again with `lat`, `lon` and `placed_by`:
`licence` when the position is the licence's own, `address` when it is that of another
licence at the same written address. Positions are kept from run to run, so a licence that
later lapses keeps the one it had. Permits have no published position.

`permits` places the permits the department does not: by matching the written address to a
licence or a shop already placed (`address_match` when the building and the shop number
agree, `building_match` when only the building does), then by the government Address Lookup
Service (`als`), keeping a lookup only when the building or street number it returns is the
one written and the point lies in the permit's district, and last by a shopping centre or
market that the address names (`building_match`): the written building name must be that
place's English name exactly (not a generic one such as "Commercial Complex"), every place of
that name must lie within 150 m of the others, and at least three licences of the permit's
district must lie within about a kilometre of it. Lookups are cached in data/als_cache.json,
so a rerun asks nothing again.

A permit none of these places gets four more offline tries, in this order (they never change
a permit the steps above place):
  station    a kiosk or shop in a railway station: the written station name, directly before
             "STATION" (after AT, OF, MTR, KCR or a shop code), is one iGeoCom railway station's
             name; the permit takes the station's point (`building_match`). Addresses naming a
             bus terminus or transport interchange next to a station are not read this way.
  transport  a bus terminus, public transport interchange or pier the address names exactly as
             iGeoCom names it (`building_match`), every point of that name within 150 m.
  more refs  the written address matched (as above) to the other iGeoCom records with an address
             (car parks, schools, petrol stations, post boxes, clinics, ...) and to the Drug Office
             register: an iGeoCom record may agree on the building, a Drug Office row must name
             the same shop. Building names made only of generic words ("MTR STATION", "CAR PARK")
             do not count.
  venue      last, a venue the address names in one comma part exactly as iGeoCom names it (a
             leading "The", "Hong Kong Jockey Club" or a trailing "Hong Kong" aside; a college
             with its university, "SHAW COLLEGE, THE CHINESE UNIVERSITY OF HONG KONG"): a theme
             park, racecourse, the airport's passenger terminals, a campus, club, school, hotel,
             park, beach, stadium or sports ground, exhibition venue, market or cooked food centre
             (VENUE_TYPES). Every iGeoCom point of that name must lie within the venue type's
             distance of the others (1.5 km for a theme park, racecourse or the airport, 800 m for
             a campus, 500 m for a park or beach, 150-300 m for a building), and generic, area,
             promenade and trail names do not count. The permit takes the venue's point
             (`venue`): like a station's, it marks the venue, not the stall. Boats, and stalls
             whose address names no venue, are not placed.
Each needs at least three licences of the permit's district within about a kilometre of the
point, as for a named centre.

What a permit is matched against never depends on permit positions: FEHD licences with their
own published position, the restaurant shopfronts (web/public/data/units.geojson), and the
convenience, supermarket, pharmacy, household, mall and market places that pipeline/places.py builds from
the other collectors' files (hk-places-scraper/out: the chains' store lists, iGeoCom, the Drug
Office register, OpenStreetMap, the Housing Authority's shopping centres, FEHD's public
markets) and FEHD's licences, without the permits (places.reference_layers). The published
place layers (web/public/data/places/) are not read. So the order is fixed (collectors, then
`fehd.py permits`, then places.py) and a full run, which places every permit afresh, gives the
same files every time from the same inputs. `--unplaced-only` keeps earlier positions and
tries only the rest (not part of the reproducible rebuild).

Standard library only; Python 3.9 or newer.
"""
import argparse
import csv
import gzip
import json
import math
import os
import random
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent
RAW = ROOT / "data" / "raw"
OUT = ROOT / "out"
ARCHIVE = "https://api.data.gov.hk/v1/historical-archive"
POINTS = "https://portal.csdi.gov.hk/csdi-webpage/file-api"
POSITIONS = ROOT / "data" / "positions.json"
ALS_CACHE = ROOT / "data" / "als_cache.json"
PERMIT_LOG = ROOT / "data" / "permit_positions.json"
ALS = "https://www.als.gov.hk/lookup"
ALS_MIN_SCORE = 60       # below this the service is guessing; above it the street or building must still agree
ALS_MIN_SCORE_NAME = 70  # when only a building or estate name agrees
SITE_DATA = ROOT.parent / "web" / "public" / "data"
sys.path.insert(0, str(ROOT.parent / "pipeline"))
import hkaddress  # noqa: E402  (shared with pipeline/places.py)
HOST = "www.fehd.gov.hk"
TEXT = "licensing/license/text"
SOURCES = {
    "restaurant": {"en": f"english/{TEXT}/LP_Restaurants_EN.XML", "tc": f"tc_chi/{TEXT}/LP_Restaurants_TC.XML"},
    "food": {"en": f"english/{TEXT}/LP_OtherFood_EN.XML", "tc": f"tc_chi/{TEXT}/LP_OtherFood_TC.XML"},
    "permit": {"en": f"english/{TEXT}/LP_Permits_EN.XML", "tc": f"tc_chi/{TEXT}/LP_Permits_TC.XML"},
    "liquor": {"en": f"english/{TEXT}/edatabase_liquor.xml", "tc": f"tc_chi/{TEXT}/database_liquor.xml"},
}
POINT_LISTS = {  # source: (dataset id, layer) on the CSDI portal
    "restaurant": ("fehd_rcd_1630036390312_58893", "FEHD_RL"),
    "food": ("fehd_rcd_1630036111498_75446", "FEHD_FL"),
    "liquor": ("fehd_rcd_1695972959083_79626", "FEHD_LL"),
}
CAPACITY = re.compile(r"Not more than\s*\(?\s*(\d+)\s*\)?\s*persons", re.I)

LATEST_COLS = ["source", "licence_no", "type_code", "type", "district_code", "district",
               "name_en", "name_tc", "address_en", "address_tc", "info_codes", "expiry",
               "capacity", "list_date", "lat", "lon", "placed_by"]
SPAN_COLS = ["source", "licence_no", "type_code", "type", "district_code", "district",
             "name_en", "name_tc", "address_en", "address_tc",
             "first_seen", "last_seen", "gone_by", "lists", "lat", "lon", "placed_by"]


def http_get(url, tries=6):
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "hk-catering-scraper/0.1"})
            with urllib.request.urlopen(req, timeout=120) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 429 or e.code >= 500:
                time.sleep(2 ** attempt + random.random())
                continue
            raise SystemExit(f"HTTP {e.code} for {url}")
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            time.sleep(2 ** attempt + random.random())
    raise SystemExit(f"network error after {tries} tries: {url}")


def save(source, lang, stamp, data):
    out = RAW / source / lang / f"{stamp}.xml"
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_suffix(".part")
    tmp.write_bytes(data)
    tmp.rename(out)
    return out


def clean(s):
    return " ".join((s or "").split())


def parse(path):
    """Return (codes, rows): code tables by field, and one dict per licence."""
    root = ET.parse(path).getroot()
    codes = {t.tag[:-5]: {c.get("ID"): clean(c.text) for c in t}
             for t in root if t.tag.endswith("_CODE")}
    rows = [{f.tag: (f.text or "") for f in lp} for lp in root.iter() if lp.find("LICNO") is not None]
    return codes, rows


def records(en_path, tc_path):
    """Licences of one list, English joined to Chinese by licence number."""
    codes, en = parse(en_path)
    tc = {r["LICNO"].strip(): r for r in parse(tc_path)[1]} if tc_path else {}
    for r in en:
        lic = r["LICNO"].strip()
        t = tc.get(lic, {})
        coded = "TYPE" in r  # the liquor list spells type and district out instead
        cap = CAPACITY.search(r.get("ALC", ""))
        yield {
            "licence_no": lic,
            "type_code": r["TYPE"].strip() if coded else "",
            "type": codes.get("TYPE", {}).get(r["TYPE"].strip(), "") if coded else clean(r.get("LICTYPE")),
            "district_code": r["DIST"].strip() if coded else "",
            "district": codes.get("DIST", {}).get(r["DIST"].strip(), "") if coded else clean(r.get("DIST")),
            "name_en": clean(r.get("SS")), "name_tc": clean(t.get("SS")),
            "address_en": clean(r.get("ADR")), "address_tc": clean(t.get("ADR")),
            "info_codes": clean(r.get("INFO")),
            "expiry": clean(r.get("EXPDATE") or r.get("LVU")),
            "capacity": cap.group(1) if cap else "",
        }


def write_csv(path, cols, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", newline="", encoding="utf-8-sig") as f:  # BOM so Excel reads the Chinese
        w = csv.DictWriter(f, fieldnames=cols, extrasaction="ignore")
        w.writeheader()
        w.writerows(rows)


def place(rows, positions=None):
    """Fill lat, lon and placed_by from the saved positions (or `positions`)."""
    if positions is None:
        positions = json.loads(POSITIONS.read_text()) if POSITIONS.exists() else {}
    written = lambda r: "".join(r["address_tc"].split())
    at_address = {}
    for r in rows:
        r["at"] = positions.get(r["source"], {}).get(r["licence_no"])
        if r["at"] and len(r["at"]) == 2 and r["address_tc"]:
            at_address.setdefault(written(r), r["at"])
    for r in rows:
        at = r.pop("at")
        if at and len(at) > 2:       # a permit placed by `permits`: [lat, lon, method]
            r["lat"], r["lon"], r["placed_by"] = at[0], at[1], at[2]
            continue
        by = "licence" if at else "address" if written(r) in at_address else ""
        r["lat"], r["lon"] = at or at_address.get(written(r), ("", ""))
        r["placed_by"] = by
    return rows


def iso(stamp):
    return f"{stamp[:4]}-{stamp[4:6]}-{stamp[6:8]}"


def cmd_latest(args):
    stamp = datetime.now().strftime("%Y%m%d-%H%M")
    rows = []
    for source in args.source:
        paths = {lang: save(source, lang, stamp, http_get(f"https://{HOST}/{p}"))
                 for lang, p in SOURCES[source].items()}
        mine = [{"source": source, "list_date": iso(stamp), **r} for r in records(paths["en"], paths["tc"])]
        print(f"{source}: {len(mine)} licences")
        rows += mine
    write_csv(OUT / "fehd_latest.csv", LATEST_COLS, place(rows))
    print(f"{len(rows)} rows -> {OUT / 'fehd_latest.csv'}")


def versions(source, lang, start, end):
    """Archived versions as {stamp: url}. The archive files them under http:// in its
    early years and https:// later, so both are asked."""
    found = {}
    for scheme in ("http", "https"):
        url = f"{scheme}://{HOST}/{SOURCES[source][lang]}"
        q = urllib.parse.urlencode({"url": url, "start": start, "end": end})
        for ts in json.loads(http_get(f"{ARCHIVE}/list-file-versions?{q}"))["timestamps"]:
            found.setdefault(ts, url)
    return found


def first_per(stamps, step):
    seen, out = set(), []
    for ts in sorted(stamps):
        d = date(int(ts[:4]), int(ts[4:6]), int(ts[6:8]))
        key = {"monthly": (d.year, d.month), "weekly": d.isocalendar()[:2], "daily": d}[step]
        if key not in seen:
            seen.add(key)
            out.append(ts)
    return out


def cmd_history(args):
    start = args.start.replace("-", "")
    end = (args.end or (date.today() - timedelta(days=1)).isoformat()).replace("-", "")
    jobs = []
    for source in args.source:
        en, tc = (versions(source, lang, start, end) for lang in ("en", "tc"))
        tc_day = {ts[:8]: ts for ts in sorted(tc, reverse=True)}
        for ts in first_per(en, args.step):  # pair by day so both languages describe one list
            if ts[:8] in tc_day:
                jobs += [(source, "en", ts, en[ts]), (source, "tc", tc_day[ts[:8]], tc[tc_day[ts[:8]]])]
        print(f"{source}: {len(en)} versions in the archive", flush=True)
    jobs = [j for j in jobs if not (RAW / j[0] / j[1] / f"{j[2]}.xml").exists()]
    print(f"{len(jobs)} files to download ({args.step})", flush=True)

    def fetch(job):
        source, lang, ts, url = job
        time.sleep(random.uniform(0.2, 0.8))
        q = urllib.parse.urlencode({"url": url, "time": ts})
        save(source, lang, ts, http_get(f"{ARCHIVE}/get-file?{q}"))

    with ThreadPoolExecutor(max_workers=3) as ex:
        for n, _ in enumerate(ex.map(fetch, jobs), 1):
            if n % 20 == 0:
                print(f"  {n}/{len(jobs)}", flush=True)


def good_lists(source):
    """Yield (stamp, records) for each day on disk with a usable English and Chinese list.
    A list is skipped if it does not parse, repeats a licence number, or has lost more than
    8% of its rows against the previous good one: read as real, a cut-off file would look
    like hundreds of closures."""
    tc_day = {p.stem[:8]: p for p in sorted((RAW / source / "tc").glob("*.xml"), reverse=True)}
    prev, last_day = None, None
    for en in sorted((RAW / source / "en").glob("*.xml")):
        day = en.stem[:8]
        if day == last_day or day not in tc_day:
            continue
        try:
            recs = list(records(en, tc_day[day]))
        except ET.ParseError as e:
            print(f"  skipped {source} {en.stem}: {e}")
            continue
        n = len(recs)
        if n == 0 or len({r["licence_no"] for r in recs}) != n or (prev and n < prev * 0.92):
            print(f"  skipped {source} {en.stem}: {n} rows after {prev}")
            continue
        prev, last_day = n, day
        yield en.stem, recs


def build_spans(source):
    keys = ("type_code", "name_en", "name_tc", "address_en", "address_tc")
    done, open_, before = [], {}, None
    for stamp, recs in good_lists(source):
        seen = set()
        for r in recs:
            lic = r["licence_no"]
            seen.add(lic)
            cur = open_.get(lic)
            if cur and cur["last"] == before and all(cur[k] == r[k] for k in keys):
                cur["last"] = stamp
                cur["lists"] += 1
                continue
            if cur:
                cur["gone"] = stamp
                done.append(cur)
            open_[lic] = {**r, "source": source, "first": stamp, "last": stamp, "gone": "", "lists": 1}
        for lic in [l for l in open_ if l not in seen]:
            s = open_.pop(lic)
            s["gone"] = stamp
            done.append(s)
        before = stamp
    done += open_.values()
    for s in done:
        s["first_seen"], s["last_seen"] = iso(s["first"]), iso(s["last"])
        s["gone_by"] = iso(s["gone"]) if s["gone"] else ""
    return sorted(done, key=lambda s: (s["licence_no"], s["first"]))


def cmd_spans(args):
    rows = []
    for source in args.source:
        mine = build_spans(source)
        still = sum(1 for s in mine if not s["gone_by"])
        print(f"{source}: {len(mine)} spans, {len({s['licence_no'] for s in mine})} licences, "
              f"{still} on the newest list")
        rows += mine
    write_csv(OUT / "fehd_spans.csv", SPAN_COLS, place(rows))
    print(f"{len(rows)} rows -> {OUT / 'fehd_spans.csv'}")


def cmd_positions(args):
    positions = json.loads(POSITIONS.read_text()) if POSITIONS.exists() else {}
    today = date.today().strftime("%Y%m%d")
    for source, (dataset, layer) in POINT_LISTS.items():
        q = urllib.parse.urlencode({"dataset_id": dataset, "format": "geojson", "layer_name": layer})
        body = http_get(f"{POINTS}?{q}")
        out = RAW.parent / "positions" / f"{today}_{source}.geojson.gz"
        out.parent.mkdir(parents=True, exist_ok=True)
        with gzip.open(out, "wb") as f:
            f.write(body)
        features = json.loads(body)["features"]
        for feature in features:
            lon, lat = feature["geometry"]["coordinates"][:2]
            positions.setdefault(source, {})[feature["properties"]["SEARCH02_EN"]] = [lat, lon]
        print(f"{source}: {len(features)} positions")
        time.sleep(1)
    POSITIONS.write_text(json.dumps(positions))
    for name, cols in (("fehd_latest.csv", LATEST_COLS), ("fehd_spans.csv", SPAN_COLS)):
        if (OUT / name).exists():
            with open(OUT / name, encoding="utf-8-sig", newline="") as f:
                rows = place(list(csv.DictReader(f)))
            write_csv(OUT / name, cols, rows)
            how = Counter(r["placed_by"] for r in rows)
            print(f"{name}: {how['licence']} placed by licence, {how['address']} by address, "
                  f"{how['']} without a position")


# --------------------------------------------------------------------------- permits

def metres(lat1, lon1, lat2, lon2):
    dy = (lat2 - lat1) * 111320.0
    dx = (lon2 - lon1) * 111320.0 * math.cos(math.radians((lat1 + lat2) / 2))
    return math.hypot(dx, dy)


def name_key(*names):
    out = set()
    for n in names:
        k = re.sub(r"[^0-9A-Z㐀-鿿]", "", re.sub(r"\b(COMPANY|CO|LIMITED|LTD)\b", "", (n or "").upper()))
        if k and k not in ("NORECORD", "NORECORDFOUND", "沒有記錄", "沒有紀錄", "没有紀錄", "NOTPROVIDED"):
            out.add(k)
    return out


class Districts:
    """Where each FEHD district's placed licences are, to tell a point in the wrong district."""
    CELL = 0.005

    def __init__(self, rows):
        self.cells = {}
        for r in rows:
            if r["placed_by"] == "licence" and r["district"]:
                c = (int(float(r["lat"]) / self.CELL), int(float(r["lon"]) / self.CELL))
                self.cells.setdefault(r["district"], set()).add(c)

    def near(self, district, lat, lon, reach=3):
        """True when a licence of `district` is within about `reach` cells (500 m each)."""
        cells = self.cells.get(district)
        if not cells:
            return True
        gy, gx = int(lat / self.CELL), int(lon / self.CELL)
        return any((gy + dy, gx + dx) in cells for dy in range(-reach, reach + 1) for dx in range(-reach, reach + 1))


def reference_layers(rows, places_dir=None, with_locators=True):
    """The place layers permits are matched against, built by pipeline/places.py from the
    collectors' files in hk-places-scraper/out (or `places_dir`) and the licences of `rows`,
    never from permit positions or the published layers (places.reference_layers).
    `with_locators=False` leaves the chains' store lists out (to place a store list's own rows)."""
    import places as layers  # pipeline/places.py
    missing = [k for k in layers.REFERENCE_INPUTS
               if not os.path.exists(os.path.join(places_dir or layers.PLACES_DIR,
                                                  os.path.basename(layers.INPUTS[k][0])))]
    if missing:
        raise SystemExit("needed to place addresses, missing: " + "; ".join(
            f"{os.path.basename(layers.INPUTS[k][0])} ({layers.INPUTS[k][1]})" for k in missing))
    data = {k: layers.read_csv(k, places_dir) for k in layers.REFERENCE_INPUTS}
    data["locators"] = layers.read_locators(places_dir) if with_locators else {}
    data["fehd"] = rows
    return layers.reference_layers(data)


def reference_points(rows, cats, site_data=SITE_DATA):
    """Placed things whose written address a permit can be matched to: FEHD licences with a
    published position, restaurant shopfronts (units.geojson in `site_data`) and the convenience
    stores, supermarkets, pharmacies and household stores of `cats` (reference_layers). A place
    of several rows counts under its own address and under that of the row whose position it
    shows (a chain's list and the Drug Office often write one shop's address differently; the
    row that gave the position and its address belong together)."""
    refs = []
    for r in rows:
        if r["placed_by"] == "licence":
            refs.append({"lat": float(r["lat"]), "lon": float(r["lon"]), "en": r["address_en"], "tc": r["address_tc"],
                         "names": name_key(r["name_en"], r["name_tc"]), "from": r["source"]})
    units = Path(site_data) / "units.geojson"
    if units.exists():
        for f in json.loads(units.read_text())["features"]:
            p = f["properties"]
            lon, lat = f["geometry"]["coordinates"][:2]
            refs.append({"lat": lat, "lon": lon, "en": p.get("en", ""), "tc": p.get("tc", ""),
                         "names": name_key(*(p.get("s") or "").split(" · ")), "from": "unit"})
    for cat in ("convenience", "supermarket", "pharmacy", "household"):
        for p in cats.get(cat, ()):
            if p["src"] in ("fehd", "fehd_permit"):
                continue
            names = name_key(p.get("en"), p.get("tc"), p.get("b"))
            addrs = [p.get("a")] + [a for a, lat, lon in p.get("_addrs") or ()
                                    if (round(lat, 5), round(lon, 5)) == (p["lat"], p["lon"])]
            for a in dict.fromkeys(a for a in addrs if a):
                refs.append({"lat": p["lat"], "lon": p["lon"], "en": a, "tc": "", "from": cat, "names": names})
    for ref in refs:
        ref["parsed"] = hkaddress.parse(ref["en"], ref["tc"])
    return refs


def match_address(r, parsed, refs, by_key, districts, spread=150):
    """(lat, lon, method, ref) for a permit whose building is already on the map, else None."""
    cands = {i for k in parsed["keys"] for i in by_key.get(k, ())}
    cands = [refs[i] for i in sorted(cands)
             if districts.near(r["district"], refs[i]["lat"], refs[i]["lon"])]
    if not cands:
        return None
    names = name_key(r["name_en"], r["name_tc"])
    rel = [(hkaddress.relation(parsed, c["parsed"]), c) for c in cands]
    premises = [c for how, c in rel if how == "premises"]
    pool = premises or [c for how, c in rel if how == "building"]
    if not pool:
        return None
    pool.sort(key=lambda c: (not (names & c["names"]), c["from"] not in ("restaurant", "food", "liquor")))
    best = pool[0]
    if any(metres(best["lat"], best["lon"], c["lat"], c["lon"]) > spread for c in pool):
        return None   # the key names buildings far apart: not one building
    return best["lat"], best["lon"], "address_match" if premises else "building_match", best


NAMED_KINDS = {"mall", "ha_mall", "public_market", "cooked_food", "other_market"}
GENERIC_PLACE_KEYS = {"n:COMMERCIALCOMPLEX", "n:COMMERCIALCENTRE", "n:SHOPPINGCENTRE", "n:SHOPPINGARCADE",
                      "n:SHOPPINGMALL", "n:COMMERCIALBUILDING", "n:MARKETBUILDING", "n:COOKEDFOODCENTRE",
                      "n:COOKEDFOODMARKET", "n:MUNICIPALSERVICESBUILDING"}


def named_places(cats):
    """Shopping centres and markets of `cats` (reference_layers: "mall" and "market"), by
    building-name key ("n:" + the letters and digits of the English name, as hkaddress.parse
    keys a written building): key -> [(lat, lon, name, layer)]."""
    out = {}
    for layer in ("mall", "market"):
        for p in cats.get(layer, ()):
            if p.get("k") not in NAMED_KINDS:
                continue
            k = "n:" + re.sub(r"[^A-Z0-9]", "", hkaddress._norm(p.get("en") or ""))
            if len(k) < 10 or k in GENERIC_PLACE_KEYS:
                continue
            out.setdefault(k, []).append((p["lat"], p["lon"], p.get("en") or "", layer))
    # A hotel lobby can share a street address with a mall next door. Match
    # accommodation only under its full name *and* its numbered street.
    for p in cats.get("lodging", ()):
        name = hkaddress._norm(p["en"])
        for street in hkaddress.parse(p["a"])["keys"]:
            if street.startswith("s:") and name:
                out.setdefault(("lodging", name, street), []).append((p["lat"], p["lon"], p["en"], "lodging"))
    return out


class DistrictCounts:
    """Placed licences per FEHD district on a grid of about 550 m, to ask whether a point lies
    among a district's licences (Districts.near is true next to a single stray licence)."""
    CELL = 0.005

    def __init__(self, rows):
        self.cells = Counter()
        for r in rows:
            if r["placed_by"] == "licence" and r["district"]:
                self.cells[(r["district"], int(float(r["lat"]) / self.CELL), int(float(r["lon"]) / self.CELL))] += 1

    def around(self, district, lat, lon):
        """Licences of `district` in the 5 x 5 cells around the point (about 1.1 km each way)."""
        gy, gx = int(lat / self.CELL), int(lon / self.CELL)
        reach = 2
        return sum(self.cells[(district, gy + dy, gx + dx)] for dy in range(-reach, reach + 1)
                   for dx in range(-reach, reach + 1))


def match_named_place(r, parsed, named, counts, spread=150, min_licences=3):
    """(lat, lon, "building_match", place) for a permit whose written building is a shopping
    centre, market or named hotel at the same numbered street address, else None."""
    keys = sorted(k for k in parsed["keys"] if k in named)
    for _, segment, _ in hkaddress.segments(r.get("address_en", "")):
        name = segment.removesuffix(" LOBBY")
        if re.search(r" .*(?:HOTEL|HOSTEL|GUEST ?HOUSE)$", name):
            for street in sorted(k for k in parsed["keys"] if k.startswith("s:")):
                key = ("lodging", name, street)
                if key in named:
                    keys.append(key)
    if not keys:
        return None
    cands = [c for k in keys for c in named[k]]
    if any(metres(a[0], a[1], b[0], b[1]) > spread for a in cands for b in cands):
        return None   # one name for places far apart (zones of a large centre, or two centres)
    if any(counts.around(r["district"], c[0], c[1]) < min_licences for c in cands):
        return None   # not among the permit's district's licences
    best = cands[0]
    return best[0], best[1], "building_match", best


def _letters(text):
    return re.sub(r"[^A-Z0-9]", "", hkaddress._norm(text))


def railway_stations(ig_rows):
    """iGeoCom's railway stations ("Mass Transit Railway Tsing Yi Station", "Hong Kong West
    Kowloon Station") by the letters of the station name: key -> [(lat, lon, name)]."""
    out = {}
    for x in ig_rows:
        if x.get("type") in ("RSN", "HSN"):
            n = re.sub(r"^(?:MASS TRANSIT RAILWAY|MTR)\s+", "", (x.get("name_en") or "").upper())
            k = _letters(re.sub(r"\s+STATION$", "", n))
            if len(k) >= 4:
                out.setdefault(k, []).append((float(x["lat"]), float(x["lon"]), x["name_en"]))
    return out


STATION_LEAD = {"AT", "OF", "IN", "MTR", "KCR", "CONCOURSE"}
TRANSPORT_WORDS = re.compile(r"\b(?:BUS|MINIBUS|TRANSPORT|TERMINUS|INTERCHANGE|TERMINAL|TAXI|PIER)\b")


def station_named(address_en, stations):
    """The key of the one station `address_en` names ("KIOSK TSY 3, AT UNPAID CONCOURSE MTR
    TSING YI STATION", "SHOP 1, SHATIN KCR STATION"), else None. The name must stand directly
    before STATION, alone in its comma part or after AT, OF, IN, MTR, KCR, CONCOURSE or a shop
    code, so "HONG KONG UNIVERSITY STATION" is not University station; an address that names a
    bus terminus, interchange, pier or terminal is not read."""
    hits = set()
    for seg in hkaddress._norm(address_en).split(","):
        seg = re.sub(r"(\d)([A-Z]{3,})", r"\1 \2", seg.strip())   # "12CHAI WAN": a code run into the name
        if TRANSPORT_WORDS.search(seg):
            return None
        m = re.match(r"^(.*?)\s*STATION(?:\s+(?:KCR\b.*|WEST ?RAIL.*|EAST RAIL.*|MTR))?$", seg)
        if not m:
            continue
        words = m.group(1).split()
        while words and words[-1] in ("MTR", "KCR", "RAILWAY"):
            words.pop()
        for j in range(len(words)):
            k = "".join(words[j:])
            if k in stations:
                if j == 0 or words[j - 1] in STATION_LEAD or re.search(r"\d", words[j - 1]):
                    hits.add(k)
                break
    return hits.pop() if len(hits) == 1 else None


def match_station(r, stations, counts, min_licences=3):
    """(lat, lon, "building_match", (lat, lon, name, "station")) for a permit in a railway
    station that iGeoCom has once, among the permit's district's licences, else None."""
    k = station_named(r.get("address_en", ""), stations)
    if not k or len(stations[k]) != 1:
        return None
    lat, lon, name = stations[k][0]
    if counts.around(r["district"], lat, lon) < min_licences:
        return None
    return lat, lon, "building_match", (lat, lon, name, "station")


TRANSPORT_TYPES = ("BUS", "MIN", "FER", "FET", "PIE")


def transport_places(ig_rows):
    """iGeoCom bus and minibus termini, transport interchanges and piers whose name says so
    ("MEI FOO BUS TERMINUS", "Central Pier No. 8"), by the letters and digits of the name,
    brackets included ("MONG KOK (PARK AVENUE) BUS TERMINUS"): key -> [(lat, lon, name)]."""
    out = {}
    for x in ig_rows:
        if x.get("type") in TRANSPORT_TYPES and TRANSPORT_WORDS.search(hkaddress._norm(x.get("name_en"))):
            k = re.sub(r"[^A-Z0-9]", "", x["name_en"].upper())
            if len(k) >= 10:
                out.setdefault(k, []).append((float(x["lat"]), float(x["lon"]), x["name_en"]))
    return out


def match_transport(r, transport, counts, spread=150, min_licences=3):
    """(lat, lon, "building_match", (lat, lon, name, "transport")) for a permit at a terminus,
    interchange or pier its address names exactly, else None. A bracket inside the name is part
    of it ("YUEN LONG (FUNG CHEUNG ROAD) BUS TERMINUS" is not "YUEN LONG (WEST) BUS TERMINUS");
    one after it is a note ("TAI PO CENTRAL BUS TERMINUS (OUTSIDE STAFF REST KIOSK)")."""
    for part in (r.get("address_en") or "").upper().split(","):
        for text in (part, re.sub(r"\s*\([^()]*\)\s*$", "", part)):
            pts = transport.get(re.sub(r"[^A-Z0-9]", "", text))
            if not pts:
                continue
            if any(metres(a[0], a[1], b[0], b[1]) > spread for a in pts for b in pts):
                return None
            if any(counts.around(r["district"], p[0], p[1]) < min_licences for p in pts):
                return None
            lat, lon, name = pts[0]
            return lat, lon, "building_match", (lat, lon, name, "transport")
    return None


# iGeoCom records that cover an area rather than a building: country and marine parks, beaches,
# scenic spots, the airport, racecourses, theme parks, golf courses, cemeteries, holiday camps
AREA_TYPES = {"CPB", "CSA", "SPA", "MPB", "MRA", "CRA", "SIG", "VPT", "AIR", "RCO", "AMK", "GCO", "CEM", "HCV", "BBS"}
GENERIC_NAME = re.compile(r"n:(?:THE|MTR|KCR|RAILWAY|STATION|BUS|TERMINUS|PUBLIC|TRANSPORT|INTERCHANGE|FERRY|PIER|"
                          r"CAR|PARK|SHOPPING|CENTRE|COMMERCIAL|COMPLEX|BUILDING|MARKET|COOKED|FOOD|MUNICIPAL|"
                          r"SERVICES|ARCADE|PLAZA|MALL|BLOCK|ANCILLARY|FACILITIES|FACILITY|MAIN|OFFICE|STAFF|"
                          r"CANTEEN|UNPAID|PAID|CONCOURSE|OF|AT|HOUSE|TOWER|WING|EAST|WEST|NORTH|SOUTH|CENTRAL|"
                          r"PHASE|PODIUM|LEVEL|INDUSTRIAL|ESTATE|GARDEN|COURT|HALL|SCHOOL|HOSPITAL|STAND|TERMINAL|"
                          r"ARRIVALS?|DEPARTURES?|\d+)+")
# a whole site, not one building: a name like this places a permit only with a street number
SITE_NAME = re.compile(r"AIRPORT|UNIVERSITY|SCIENCEPARK|PRISON|HOSPITAL|CAMPUS|COLLEGE|RACECOURSE|DISNEY|OCEANPARK")


def more_reference_points(ig_rows, drug_rows):
    """The second set of placed addresses, for permits nothing else places: iGeoCom's records
    with an address (other than AREA_TYPES) and the Drug Office register's rows, keyed as
    reference_points keys its own."""
    refs = []

    def add(src, en, tc, lat, lon, name):
        try:
            lat, lon = float(lat), float(lon)
        except (TypeError, ValueError):
            return
        if en or tc:
            refs.append({"lat": lat, "lon": lon, "en": en or "", "tc": tc or "", "names": name_key(name),
                         "from": src, "parsed": hkaddress.parse(en or "", tc or "")})
    for x in ig_rows:
        if x.get("type") not in AREA_TYPES:
            add("igeocom", x.get("address_en"), x.get("address_zh"), x.get("lat"), x.get("lon"), x.get("name_en"))
    for x in drug_rows:
        add("drugoffice", x.get("address_en"), "", x.get("lat"), x.get("lon"), x.get("name_en"))
    return refs


def locality_keys(ig_rows):
    """Area and district names as building-name keys ("n:KOWLOONCITY"): hkaddress reads
    "KOWLOON CITY" as a building, but in an address it is the place, not a premises."""
    out = set()
    for x in ig_rows:
        for name in (x.get("area_en"), re.sub(r"\s+District$", "", x.get("district_en") or "")):
            k = _letters(name)
            if k:
                out.add("n:" + k)
    return out


def match_more(r, parsed, refs, by_key, districts, counts, localities=frozenset(), min_licences=3):
    """match_address against more_reference_points, without building names made of generic
    words, area names (`localities`) or a whole site's name (an airport, campus, prison or
    hospital: there the street number must agree); a Drug Office row must name the same shop
    (its positions are less often the building's own)."""
    keys = {k for k in parsed["keys"] if not k.startswith("n:")
            or not (GENERIC_NAME.fullmatch(k) or k in localities or SITE_NAME.search(k))}
    if not keys:
        return None
    m = match_address(r, dict(parsed, keys=keys), refs, by_key, districts)
    if not m or (m[2] != "address_match" and m[3]["from"] != "igeocom"):
        return None
    if counts.around(r["district"], m[0], m[1]) < min_licences:
        return None
    return m


# The venue rule (module notes, "venue"): iGeoCom record types that name one venue, with what
# the permit's log calls it and how far apart that name's points may lie (a theme park, racecourse
# or the airport is a site of a kilometre or more, a campus most of one, a school one building).
VENUE_TYPES = {
    "AMK": ("theme park", 1500), "RCO": ("racecourse", 1500), "AIR": ("airport", 1500),
    "TEI": ("campus", 800), "SCM": ("campus", 800),
    "ACS": ("club", 300), "CCS": ("club", 300),
    "PAR": ("park", 500), "RGD": ("park", 500), "BBS": ("beach", 500), "EXB": ("venue", 500),
    "STD": ("stadium", 500), "SGD": ("sports ground", 500), "IGH": ("sports venue", 300),
    "PRS": ("school", 150), "SES": ("school", 150), "SEC": ("school", 150),
    "HTL": ("hotel", 150),
    "MKT": ("market", 200), "CFS": ("cooked food centre", 200), "CSC": ("municipal complex", 200),
    "BAZ": ("bazaar", 200),
}
# Names FEHD writes for a venue that iGeoCom names otherwise, each only with the words that put
# the premises inside the venue itself: the resort's theme park lands (not its hotels, which
# iGeoCom names, nor its offices); the airport's passenger terminals (not cargo, maintenance,
# the north satellite or the midfield concourse, a kilometre or more away); Ocean Park, but not
# its Water World a kilometre away. A promenade or trail is a line, not a place: its one point
# can be far from a stall on it (Tsim Sha Tsui Promenade's is 700 m from the Avenue of Stars).
LINEAR_VENUE = re.compile(r"(?:PROMENADE|TRAIL|WATERFRONT|HARBOURFRONT)$")
VENUE_ALIASES = {"HONGKONGDISNEYLANDRESORT": "HONGKONGDISNEYLAND"}
VENUE_NEEDS = {
    "HONGKONGDISNEYLAND": (r"\b(?:ADVENTURELAND|FANTASYLAND|TOMORROWLAND|TOY STORY LAND|GRIZZLY GULCH|"
                           r"MYSTIC POINT|MAIN STREET)\b", None),
    "HONGKONGINTERNATIONALAIRPORT": (r"\b(?:TERMINAL [12]|T[12]|GROUND TRANSPORTATION CENTRE|ARRIVALS? HALL|"
                                     r"DEPARTURES?(?: CHECK-IN)? HALL)\b", r"MIDFIELD|NORTH CONCOURSE|SATELLITE|CARGO|HAECO|APRON"),
    "OCEANPARK": (None, r"\bWATER WORLD\b"),
}


def _venue_letters(text):
    t = (text or "").upper().replace("&", " AND ").replace("’", "'")
    t = re.sub(r"^\s*THE\s+", "", t.strip())
    return re.sub(r"[^A-Z0-9]", "", t)


def venue_names(ig_rows):
    """iGeoCom records of VENUE_TYPES by the letters of their English name, also without a
    leading "The", "Hong Kong Jockey Club" or a trailing "Hong Kong" ("Ocean Park Hong Kong",
    "Hong Kong Jockey Club Sha Tin Racecourse"): key -> [(lat, lon, name, type)]. Also, under
    "*" + key, every iGeoCom record of any type with exactly that name, to see that a name does
    not stand for places far apart."""
    out = {}
    for x in ig_rows:
        name = (x.get("name_en") or "").strip()
        try:
            pt = (float(x["lat"]), float(x["lon"]), name, x.get("type"))
        except (KeyError, TypeError, ValueError):
            continue
        k = _venue_letters(name)
        if len(k) >= 6:
            out.setdefault("*" + k, []).append(pt)
        if x.get("type") not in VENUE_TYPES:
            continue
        keys = {k}
        short = re.sub(r"^(?:THE\s+)?(?:HONG KONG\s+)?JOCKEY CLUB\s+", "", name.upper())
        short = re.sub(r"(?<!\bOF)\s+HONG KONG$", "", short)
        keys.add(_venue_letters(short))
        for key in sorted(keys):
            if len(key) >= 8:
                out.setdefault(key, []).append(pt)
    return out


def _venue_parts(address_en):
    """The comma parts of an address as venue keys, most specific first: each part alone (a note
    in brackets, "TUCK SHOP OF" or "(TUCK SHOP)" taken off) and, for a branch campus written
    before its university ("SHAW COLLEGE, THE CHINESE UNIVERSITY OF HONG KONG"), the two together
    in iGeoCom's order. Yields (key, the part as written)."""
    parts = []
    for part in (address_en or "").upper().split(","):
        part = re.sub(r"\([^()]*\)", " ", part)
        part = re.sub(r"^\s*(?:THE\s+)?(?:NEW\s+)?TUCK\s?SHOP(?:\s+(?:OF|AT))?\s+", "", part)
        part = re.sub(r"\s+TUCK\s?SHOP\s*$", "", part)
        part = re.sub(r"\s+", " ", part).strip()
        if part:
            parts.append(part)
    for i, part in enumerate(parts):
        if i + 1 < len(parts):
            yield _venue_letters(parts[i + 1]) + _venue_letters(part), part
        yield _venue_letters(part), part


def match_venue(r, venues, counts, localities=frozenset(), min_licences=3):
    """(lat, lon, "venue", (lat, lon, name, kind)) for a permit whose address names a venue
    (VENUE_TYPES) exactly as iGeoCom does, else None. The first comma part that names one
    decides; a name of generic words only or an area's name does not count. Every iGeoCom point
    of that name must lie within the venue type's distance of the others, and at least
    `min_licences` licences of the permit's district within about a kilometre of the point."""
    address = (r.get("address_en") or "").upper()
    for key, _ in _venue_parts(address):
        key = VENUE_ALIASES.get(key, key)
        pts = venues.get(key)
        if not pts:
            continue
        if GENERIC_NAME.fullmatch("n:" + key) or "n:" + key in localities or LINEAR_VENUE.search(key):
            return None
        need, refuse = VENUE_NEEDS.get(key, (None, None))
        if (need and not re.search(need, address)) or (refuse and re.search(refuse, address)):
            return None
        spread = max(VENUE_TYPES[p[3]][1] for p in pts)
        same = pts + [p for p in venues.get("*" + key, []) if p not in pts]
        if any(metres(a[0], a[1], b[0], b[1]) > spread for a in same for b in same):
            return None
        best = min(pts, key=lambda p: (list(VENUE_TYPES).index(p[3]), p[0], p[1], p[2]))
        if counts.around(r["district"], best[0], best[1]) < min_licences:
            return None
        return best[0], best[1], "venue", (best[0], best[1], best[2], VENUE_TYPES[best[3]][0])
    return None


def als_lookup(q, cache, state):
    if q in cache:
        return cache[q]
    url = f"{ALS}?{urllib.parse.urlencode({'q': q, 'n': 1})}"
    for attempt in range(5):
        try:
            req = urllib.request.Request(url, headers={"Accept": "application/json",
                                                       "User-Agent": "hk-catering-scraper/0.1"})
            with urllib.request.urlopen(req, timeout=60) as resp:
                body = json.loads(resp.read())
            break
        except urllib.error.HTTPError as e:
            if e.code in (429,) or e.code >= 500:
                time.sleep(2 ** attempt * 2)
                continue
            body = {"error": e.code}
            break
        except (OSError, ValueError) as e:  # URLError, socket timeouts, resets, bad JSON
            state["fails"] += 1
            if state["fails"] >= 10:
                raise SystemExit(f"Address Lookup Service unreachable ({e}); stopped, answers so far are cached")
            time.sleep(2 ** attempt * 2)
    else:
        raise SystemExit("Address Lookup Service keeps failing; stopped, answers so far are cached")
    state["fails"] = 0
    cache[q] = body
    state["asked"] += 1
    if state["asked"] % 25 == 0:
        save_json(ALS_CACHE, cache)
    time.sleep(0.4)
    return body


def als_check(body, parsed, tc, en=""):
    """The answer's point, score, address and how it agrees with the written address
    (street and number, village and number, or building or estate name; [] when it does
    not), or None when there is no answer."""
    sugg = (body or {}).get("SuggestedAddress") or []
    if not sugg:
        return None
    s = sugg[0]
    score = float(s.get("ValidationInformation", {}).get("Score", 0))
    pa = s.get("Address", {}).get("PremisesAddress", {})
    geo = pa.get("GeospatialInformation") or {}
    if isinstance(geo, list):
        geo = geo[0] if geo else {}
    try:
        lat, lon = float(geo["Latitude"]), float(geo["Longitude"])
    except (KeyError, TypeError, ValueError):
        return None
    eng, chi = pa.get("EngPremisesAddress") or {}, pa.get("ChiPremisesAddress") or {}
    agree = []
    es, cs = eng.get("EngStreet") or {}, chi.get("ChiStreet") or {}

    def nums(st):
        a, b = st.get("BuildingNoFrom", ""), st.get("BuildingNoTo", "")
        return hkaddress._expand(f"{a}-{b}" if b else a) if a else set()

    def base(n):
        return re.sub(r"\D+$", "", n)
    # house numbers compared without a trailing letter: the service often has "30" for "30B"
    written = {(k.rsplit(":", 1)[0], base(k.rsplit(":", 1)[1])) for k in parsed["keys"] if k[:2] in ("s:", "t:")}
    if es.get("StreetName"):
        street = "s:" + hkaddress._norm(es["StreetName"])
        if any((street, base(n)) in written for n in nums(es)):
            agree.append("street")
    if cs.get("StreetName"):
        if any(("t:" + cs["StreetName"][-3:], base(n)) in written for n in nums(cs)):
            agree.append("street_tc")
    # villages and other places the service files as streets ("257 TIN SAM TSUEN" for
    # "新界沙田大圍田心村257號"): the returned number written right next to the returned name
    tcs = re.sub(r"\s+", "", tc or "")
    norm_en = hkaddress._norm(en)
    if "street" not in agree and "street_tc" not in agree:
        for st, text, pat in ((es, norm_en, r"(?<![A-Z0-9])(?:NO )?{n}[A-Z]?,? {name}\b"),
                              (cs, tcs, r"{name}第?{n}[A-Z]?號")):
            name, n = st.get("StreetName", ""), base(st.get("BuildingNoFrom", ""))
            if len(name) >= 2 and n and re.search(pat.format(n=n, name=re.escape(hkaddress._norm(name) if st is es else name)), text):
                agree.append("number_by_name")
                break
    names = []  # the building or estate names that agreed, as written (English as a key)
    for nm in (eng.get("BuildingName"), (eng.get("EngEstate") or {}).get("EstateName")):
        k = re.sub(r"[^A-Z0-9]", "", hkaddress._norm(nm or ""))
        if len(k) >= 8 and ("n:" + k) in parsed["keys"]:
            agree.append("name")
            names.append(k)
    for nm in (chi.get("BuildingName"), (chi.get("ChiEstate") or {}).get("EstateName")):
        if nm and len(nm) >= 3 and nm in tcs:
            agree.append("name_tc")
            names.append(nm)
    returned = " ".join(x for x in (eng.get("BuildingName", ""), (eng.get("EngEstate") or {}).get("EstateName", ""),
                                    es.get("BuildingNoFrom", ""), es.get("StreetName", "")) if x)
    return {"lat": lat, "lon": lon, "score": score, "returned": returned, "agree": agree, "names": names}


def als_accept(res):
    """A street, village or house number that agrees is enough from ALS_MIN_SCORE; a building or
    estate name alone (which can be a whole campus or estate) needs ALS_MIN_SCORE_NAME."""
    if not res["agree"] or res["score"] < ALS_MIN_SCORE:
        return False
    if set(res["agree"]) <= {"name", "name_tc"}:
        return res["score"] >= ALS_MIN_SCORE_NAME
    return True


def save_json(path, obj):
    tmp = path.with_suffix(".part")
    tmp.write_text(json.dumps(obj, ensure_ascii=False))
    os.replace(tmp, path)


class PermitPlacer:
    """What permits are placed against (see the module notes): built from `rows` (fehd_latest.csv
    with licence positions), the collectors' files in `places_dir` and units.geojson in
    `site_data`; nothing here reads a permit position or the published place layers."""

    def __init__(self, rows, places_dir=None, site_data=SITE_DATA):
        cats = reference_layers([r for r in rows if r["source"] != "permit"], places_dir)
        self.districts, self.counts = Districts(rows), DistrictCounts(rows)
        self.refs = reference_points(rows, cats, site_data)
        self.by_key = {}
        for i, ref in enumerate(self.refs):
            for k in ref["parsed"]["keys"]:
                self.by_key.setdefault(k, []).append(i)
        self.named = named_places(cats)
        import places as layers  # pipeline/places.py (reference_layers above has checked the files)
        ig, drug = layers.read_csv("igeocom", places_dir), layers.read_csv("drugoffice", places_dir)
        self.stations, self.transport = railway_stations(ig), transport_places(ig)
        self.more, self.localities = more_reference_points(ig, drug), locality_keys(ig)
        self.venues = venue_names(ig)
        self.more_by_key = {}
        for i, ref in enumerate(self.more):
            for k in ref["parsed"]["keys"]:
                self.more_by_key.setdefault(k, []).append(i)

    def fallback(self, r, parsed):
        """(position, log entry, count key) from the four last tries (module notes), else None."""
        for key, m in (("station", lambda: match_station(r, self.stations, self.counts)),
                       ("transport", lambda: match_transport(r, self.transport, self.counts)),
                       ("more_refs", lambda: match_more(r, parsed, self.more, self.more_by_key,
                                                        self.districts, self.counts, self.localities)),
                       ("venue", lambda: match_venue(r, getattr(self, "venues", {}), self.counts,
                                                     self.localities))):
            got = m()
            if got:
                lat, lon, method, ref = got
                if key == "more_refs":
                    return [lat, lon, method], {"how": method, "ref": ref["en"] or ref["tc"], "from": ref["from"]}, key
                if key == "venue":
                    return [lat, lon, method], {"how": method, "ref": ref[2], "from": "igeocom", "kind": ref[3]}, key
                return [lat, lon, method], {"how": method, "ref": ref[2], "from": ref[3]}, key
        return None

    def place(self, r, cache, state, no_lookup):
        """(position [lat, lon, method] or None, log entry, count key) for one permit row; a lookup
        not in `cache` is asked only when `no_lookup` is false (state["missing"] counts the others)."""
        parsed = hkaddress.parse(r["address_en"], r["address_tc"])
        m = match_address(r, parsed, self.refs, self.by_key, self.districts)
        named = match_named_place(r, parsed, self.named, self.counts)
        # A register can put the right shop number several kilometres from the
        # shopping centre the permit names. Keep the point within that building.
        if m and (not named or metres(m[0], m[1], named[0], named[1]) <= 300):
            lat, lon, method, ref = m
            return [lat, lon, method], {"how": method, "ref": ref["en"] or ref["tc"], "from": ref["from"]}, method
        got, entry = None, None
        for q in (hkaddress.query_text(r["address_en"]), re.sub(r"\s+", "", r["address_tc"])):
            if not q:
                continue
            if no_lookup and q not in cache:
                state["missing"] = state.get("missing", 0) + 1
                continue
            res = als_check(als_lookup(q, cache, state), parsed, r["address_tc"], r["address_en"])
            if (res and als_accept(res) and self.districts.near(r["district"], res["lat"], res["lon"])
                    and (not named or metres(res["lat"], res["lon"], named[0], named[1]) <= 300)):
                got = dict(res, q=q)
                break
            if res:
                entry = {"how": "", "q": q, "score": res["score"], "returned": res["returned"], "agree": res["agree"]}
        if got:
            return [got["lat"], got["lon"], "als"], {"how": "als", "q": got["q"], "score": got["score"],
                                                     "returned": got["returned"], "agree": got["agree"]}, "als"
        if named:
            lat, lon, method, place_ = named
            return [lat, lon, method], {"how": method, "ref": place_[2], "from": place_[3]}, "named_place"
        last = self.fallback(r, parsed)
        if last:
            return last
        return None, entry, ""


def cmd_permits(args):
    path = OUT / "fehd_latest.csv"
    positions = json.loads(POSITIONS.read_text()) if POSITIONS.exists() else {}
    if not args.unplaced_only:
        positions["permit"] = {}   # a full run places every permit afresh, from nothing earlier runs left
    with open(path, encoding="utf-8-sig", newline="") as f:
        rows = place(list(csv.DictReader(f)), positions)
    placer = PermitPlacer(rows)
    cache = json.loads(ALS_CACHE.read_text()) if ALS_CACHE.exists() else {}
    state = {"asked": 0, "fails": 0, "missing": 0}
    mine = positions.setdefault("permit", {})
    log = json.loads(PERMIT_LOG.read_text()) if args.unplaced_only and PERMIT_LOG.exists() else {}
    how = Counter()
    todo = [r for r in rows if r["source"] == "permit" and r["placed_by"] == ""]
    print(f"{len(todo)} permits to place; {len(placer.refs)} placed addresses to match against", flush=True)
    try:
        for n, r in enumerate(todo, 1):
            if n % 250 == 0:
                print(f"  {n}/{len(todo)}  {dict(how)}  ({state['asked']} lookups asked)", flush=True)
            lic = r["licence_no"]
            at, entry, key = placer.place(r, cache, state, args.no_lookup)
            how[key] += 1
            if at:
                mine[lic] = at
            else:
                mine.pop(lic, None)
            if entry:
                log[lic] = entry
            else:
                log.pop(lic, None)
    finally:
        if state["asked"]:
            save_json(ALS_CACHE, cache)
        save_json(POSITIONS, positions)
        save_json(PERMIT_LOG, log)
    print(f"permits: {dict(how)}; {state['asked']} new lookups"
          + (f"; {state['missing']} lookups not in the cache and not asked (--no-lookup)" if state["missing"] else ""))
    with open(path, encoding="utf-8-sig", newline="") as f:
        rows = place(list(csv.DictReader(f)))
    write_csv(path, LATEST_COLS, rows)
    c = Counter(r["placed_by"] for r in rows if r["source"] == "permit")
    print(f"fehd_latest.csv permits by placed_by: {dict(c)}")


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("positions").set_defaults(fn=cmd_positions)
    pp = sub.add_parser("permits")
    pp.add_argument("--no-lookup", action="store_true", help="use cached lookups only, ask the service nothing")
    pp.add_argument("--unplaced-only", action="store_true", help="try again only the permits without a position")
    pp.set_defaults(fn=cmd_permits)
    for name, fn in (("latest", cmd_latest), ("history", cmd_history), ("spans", cmd_spans)):
        p = sub.add_parser(name)
        p.add_argument("--source", nargs="+", choices=list(SOURCES), default=list(SOURCES))
        p.set_defaults(fn=fn)
        if name == "history":
            p.add_argument("--start", default="2016-01-01", help="YYYY-MM-DD")
            p.add_argument("--end", help="YYYY-MM-DD, default yesterday")
            p.add_argument("--step", choices=["monthly", "weekly", "daily"], default="monthly")
    args = ap.parse_args()
    args.fn(args)


if __name__ == "__main__":
    sys.exit(main())
