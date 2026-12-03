"""Move shopfronts drawn in another district to the building their address names there.

    python pipeline/relocate.py                  # after export.py or extend.py, before heat.py

Why: the unit step (units.py) took the first Address Lookup Service answer with the written street
name and number, wherever it was. Some streets run through several districts with their own
numbers (Castle Peak Road from Sham Shui Po to Yuen Long, Main Street in Ap Lei Chau, Lam Tei and
Sai Kung), so "625 CASTLE PEAK ROAD, TSUEN WAN" could be drawn at 625 Castle Peak Road in Cheung
Sha Wan. This step finds such shopfronts and moves them, offline, using only:

  - the district of the point, from the nearest Lands Department iGeoCom records
    (hk-places-scraper/out/igeocom_places.csv, which carry their district);
  - the licence's own FEHD district code `d`;
  - the buildings its written address names (hkaddress keys: street and number, Chinese street
    and number, building or estate name), found among iGeoCom records of that district and among
    other shopfronts of that district that sit in it;
  - optionally, a cached Address Lookup Service answer for the address with its district
    (hk-catering-scraper/data/als_cache.json, under `query()`); this step never asks the service.

A shopfront moves only when all of these hold:
  1. Its point is in another district than its code `d` (7 of the 9 nearest iGeoCom records agree),
     and fewer than OWN_LEAST shopfronts coded `d` within FAR_OWN metres name a street, none of
     them its own (FEHD's districts do not follow the District Council lines everywhere: it codes
     Tai Hang as Eastern, among dozens of Eastern licences on many streets; the wrongly placed
     Castle Peak Road shopfronts in Cheung Sha Wan have only each other, all on that road).
  2. No place its address names (Tsuen Wan, Sham Shui Po, Cheung Chau ...) lies in another
     district than `d`: an address saying Sham Shui Po with a Tsuen Wan code stays where it is,
     since the code, not the point, is then the odd one.
  3. A building its address names is anchored inside its district: one iGeoCom record, or three
     shopfronts, carry the key, and all of that key's points lie within SPREAD metres of their
     median. Building and estate names are used before street numbers (a street can have several
     numbered sections in one district); anchors of the kind used must agree within SPREAD metres.
     Failing an anchor, a cached lookup answer is used when it agrees with the written street
     number or building name (hk-catering-scraper/fehd.py als_check, als_accept) and lies in the
     district by both the service's own district and the iGeoCom records; when both exist they
     must agree within SPREAD metres.
  4. The anchor lies in the district and at least MIN_MOVE metres from the current point.
The rule is repeated until nothing moves, so a second run changes nothing. A moved shopfront is
placed on units.py's sunflower around the anchor (extend.spread), gets its nearest MTR exit again
and loses its rent median (rents.py measured it at the old point; rerun rents.py where its input is
present). Shopfronts that meet 1 but not the rest are listed in data/relocate.log for a person.
"""
import csv
import json
import math
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import hkaddress  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "web" / "public" / "data"
IGEOCOM = ROOT / "hk-places-scraper" / "out" / "igeocom_places.csv"
ALS_CACHE = ROOT / "hk-catering-scraper" / "data" / "als_cache.json"
LOG = ROOT / "data" / "relocate.log"

K_NEAREST, K_AGREE = 9, 7  # iGeoCom records that decide a point's district
FAR_OWN = 500              # metres, and
OWN_LEAST = 5              # shopfronts of its own district code on other streets that keep the point
MIN_MOVE = 1000            # metres: shorter moves are not this rule's business
SPREAD = 300               # metres: an anchor's points, and anchors used together, agree within this
LEAST_UNITS = 3            # shopfronts that make an anchor without an iGeoCom record

# iGeoCom district -> FEHD district codes (FEHD splits Yau Tsim Mong into Yau Tsim and Mong Kok)
DISTRICTS = {
    "Central & Western District": ("18",), "Wan Chai District": ("12",), "Eastern District": ("11",),
    "Southern District": ("15",), "Islands District": ("17",), "Yau Tsim Mong District": ("61", "62"),
    "Sham Shui Po District": ("63",), "Kowloon City District": ("52",), "Wong Tai Sin District": ("53",),
    "Kwun Tong District": ("51",), "Kwai Tsing District": ("91",), "Tsuen Wan District": ("92",),
    "Tuen Mun District": ("93",), "Yuen Long District": ("94",), "North District": ("96",),
    "Tai Po District": ("95",), "Sha Tin District": ("97",), "Sai Kung District": ("98",),
}
CODE_DISTRICT = {c: d for d, codes in DISTRICTS.items() for c in codes}


def metres(lat1, lon1, lat2, lon2):
    k = 111320.0
    return math.hypot((lat1 - lat2) * k, (lon1 - lon2) * k * math.cos(math.radians((lat1 + lat2) / 2)))


def median_point(pts):
    lats, lons = sorted(p[0] for p in pts), sorted(p[1] for p in pts)
    return lats[len(lats) // 2], lons[len(lons) // 2]


# ---------------------------------------------------------------- districts

class DistrictMap:
    """The district of a point, from the nearest iGeoCom records (None where they are split)."""
    CELL = 0.01

    def __init__(self, points):
        self.grid = defaultdict(list)
        for lat, lon, district in points:
            self.grid[(int(lat / self.CELL), int(lon / self.CELL))].append((lat, lon, district))

    def at(self, lat, lon):
        gy, gx = int(lat / self.CELL), int(lon / self.CELL)
        near = []
        for r in range(1, 8):
            near = [p for dy in range(-r, r + 1) for dx in range(-r, r + 1)
                    for p in self.grid.get((gy + dy, gx + dx), ())]
            if len(near) >= 3 * K_NEAREST:
                break
        near.sort(key=lambda p: (metres(lat, lon, p[0], p[1]), p[2]))
        votes = Counter(p[2] for p in near[:K_NEAREST]).most_common()
        if votes and votes[0][1] >= K_AGREE:
            return votes[0][0]
        return None


def place_names(rows, least=10, share=0.8):
    """Locality name (iGeoCom `area_en`, its first part, and the district names) -> district,
    where at least `share` of `least`+ records of that name are in one district."""
    seen = defaultdict(Counter)
    for r in rows:
        name = r["area_en"].split(",")[0].strip().upper()
        if name:
            seen[name][r["district_en"]] += 1
    out = {}
    for name, c in seen.items():
        (district, n), total = c.most_common(1)[0], sum(c.values())
        if total >= least and n >= share * total:
            out[name] = district
    for district in DISTRICTS:
        name = district.replace(" District", "").upper()
        out[name] = district
        out[name.replace("&", "AND")] = district
    return out


def named_districts(address_en, names):
    """Districts of the places an English address names (its comma parts that are locality names)."""
    out = set()
    for part in re.split(r",", (address_en or "").upper()):
        part = re.sub(r"\s+", " ", re.sub(r"[^A-Z&' ]", " ", part)).strip()
        if part in names:
            out.add(names[part])
    return out


# ---------------------------------------------------------------- evidence

def read_igeocom(path=IGEOCOM):
    if not Path(path).exists():
        return []
    with open(path, encoding="utf-8-sig", newline="") as fh:
        return [r for r in csv.DictReader(fh) if r["district_en"] in DISTRICTS and r["lat"] and r["lon"]]


def key_kind(key):
    return "name" if key.startswith("n:") else "number"


def streets(parsed):
    """English street names of a parsed address, letters only ("CASTLEPEAKROADTSUENWAN")."""
    return frozenset(filter(None, (re.sub(r"[^A-Z]", "", s) for s in parsed["streets"])))


def same_street(a, b):
    """Whether two street sets share a street, one name holding the other ("CASTLE PEAK ROAD",
    "CASTLE PEAK ROAD YUEN LONG", "277/287 CASTLE PEAK ROAD TSUEN WAN")."""
    return any(x in y or y in x for x in a for y in b)


class Evidence:
    """Where each building key is, per district (iGeoCom records, and shopfronts sitting in their own
    district), and where the shopfronts of each district code are."""

    def __init__(self, ig_rows, units, dmap):
        self.ig = defaultdict(list)     # (district, key) -> [(lat, lon)]
        self.units = defaultdict(list)  # (district, key) -> [(lat, lon, unit id)]
        for r in ig_rows:
            # the record's name first: "Kwai Chung Shopping Centre" is often in the name only
            parsed = hkaddress.parse(f"{r['name_en']}, {r['address_en']}", r.get("address_zh", ""))
            for k in parsed["keys"]:
                self.ig[(r["district_en"], k)].append((float(r["lat"]), float(r["lon"])))
        self.coded = defaultdict(lambda: defaultdict(list))  # district -> grid cell -> [unit]
        for u in units:
            district = CODE_DISTRICT.get(u["d"])
            if not district:
                continue
            self.coded[district][self.cell(u["lat"], u["lon"])].append(u)
            if dmap.at(u["lat"], u["lon"]) == district:
                for k in u["keys"]:
                    self.units[(district, k)].append((u["lat"], u["lon"], u["id"]))

    CELL = 0.01

    def cell(self, lat, lon):
        return int(lat / self.CELL), int(lon / self.CELL)

    def own_near(self, u, district, radius):
        """Shopfronts coded `district` within `radius` of u that name a street, none of them u's.
        FEHD's districts do not follow the District Council lines everywhere (it codes Tai Hang as
        Eastern), and such neighbours show u's point is among its district's licences; a run of
        shopfronts put on the wrong Castle Peak Road all name that street, so they do not count."""
        gy, gx = self.cell(u["lat"], u["lon"])
        out = 0
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                for v in self.coded[district].get((gy + dy, gx + dx), ()):
                    if (v["id"] != u["id"] and v["streets"] and not same_street(v["streets"], u["streets"])
                            and metres(u["lat"], u["lon"], v["lat"], v["lon"]) <= radius):
                        out += 1
        return out

    def anchor(self, district, key, skip_id):
        """(lat, lon) of `key` in `district`, or None when too few or scattered points carry it."""
        ig = self.ig.get((district, key), [])
        us = [(a, b) for a, b, i in self.units.get((district, key), []) if i != skip_id]
        if not ig and len(us) < LEAST_UNITS:
            return None
        pts = ig + us
        mid = median_point(pts)
        if any(metres(mid[0], mid[1], a, b) > SPREAD for a, b in pts):
            return None
        return mid


def building_anchor(keys, district, ev, skip_id):
    """Where the buildings an address names are in `district`: building names first, then street
    numbers; None when none is anchored or the anchors used disagree."""
    for kind in ("name", "number"):
        hits = [ev.anchor(district, k, skip_id) for k in sorted(keys) if key_kind(k) == kind]
        hits = [h for h in hits if h]
        if not hits:
            continue
        mid = median_point(hits)
        if any(metres(mid[0], mid[1], a, b) > SPREAD for a, b in hits):
            return None
        return mid
    return None


# ---------------------------------------------------------------- address lookup answers (cached)

def query(address_en, code):
    """The lookup text for a licence address with its district ("..., TSUEN WAN DISTRICT"), as the
    cache holds it. The district is always written out, so the text is never a permit's
    (fehd.py asks for permit addresses as written)."""
    return f"{hkaddress.query_text(address_en)}, {CODE_DISTRICT[code].upper()}"


def lookup_point(unit, cache, dmap):
    """A cached Address Lookup Service answer for the unit's address that agrees with the written
    street number or building name and lies in the unit's district, or None."""
    body = cache.get(query(unit["en"], unit["d"])) if cache else None
    if not body:
        return None
    if str(ROOT / "hk-catering-scraper") not in sys.path:
        sys.path.insert(0, str(ROOT / "hk-catering-scraper"))
    import fehd  # standard library only
    res = fehd.als_check(body, hkaddress.parse(unit["en"], unit["tc"]), unit["tc"], unit["en"])
    if not res or not fehd.als_accept(res):
        return None
    district = CODE_DISTRICT[unit["d"]]
    pa = (body.get("SuggestedAddress") or [{}])[0].get("Address", {}).get("PremisesAddress", {})
    said = ((pa.get("EngPremisesAddress") or {}).get("EngDistrict") or {}).get("DcDistrict", "")
    if said.upper() != district.upper() or dmap.at(res["lat"], res["lon"]) != district:
        return None
    return res["lat"], res["lon"]


# ---------------------------------------------------------------- the rule

def judge(u, ev, dmap, names, cache=None):
    """("move", (lat, lon), how) or ("hold", None, why) for a shopfront in another district,
    or None when its point is in its own district (or no district can be told)."""
    district = CODE_DISTRICT.get(u["d"])
    here = dmap.at(u["lat"], u["lon"])
    if not district or not here or here == district:
        return None
    if ev.own_near(u, district, FAR_OWN) >= OWN_LEAST:
        return None
    named = named_districts(u["en"], names)
    if named - {district}:
        return ("hold", None, "address names %s" % ", ".join(sorted(named)))
    target = building_anchor(u["keys"], district, ev, u["id"])
    looked = lookup_point(u, cache, dmap) if cache else None
    how = "building"
    if target and looked and metres(*target, *looked) > SPREAD:
        return ("hold", None, "building and lookup disagree")
    if not target and looked:
        target, how = looked, "lookup"
    if not target:
        return ("hold", None, "no building of the address in %s" % district)
    if dmap.at(*target) != district:
        return ("hold", None, "anchor not in %s" % district)
    if metres(u["lat"], u["lon"], *target) < MIN_MOVE:
        return ("hold", None, "anchor within %d m" % MIN_MOVE)
    return ("move", target, how)


def relocate(units, ig_rows, cache=None):
    """units: dicts with id, d, en, tc, lat, lon. Returns (moves {id: (lat, lon, how)}, holds
    {id: why}); positions in `units` are updated. Repeats until nothing moves."""
    dmap = DistrictMap([(float(r["lat"]), float(r["lon"]), r["district_en"]) for r in ig_rows])
    names = place_names(ig_rows)
    for u in units:
        parsed = hkaddress.parse(u["en"], u["tc"])
        u["keys"], u["streets"] = parsed["keys"], streets(parsed)
    moves, holds = {}, {}
    while True:
        ev = Evidence(ig_rows, units, dmap)
        step, holds = {}, {}
        for u in sorted(units, key=lambda u: u["id"]):
            verdict = judge(u, ev, dmap, names, cache)
            if verdict and verdict[0] == "move":
                step[u["id"]] = verdict[1] + (verdict[2],)
            elif verdict:
                holds[u["id"]] = verdict[2]
        if not step:
            return moves, holds
        for u in units:
            if u["id"] in step:
                u["lat"], u["lon"] = step[u["id"]][:2]
                moves[u["id"]] = step[u["id"]]


# ---------------------------------------------------------------- published files

def main():
    from extend import nearest_exit, spread

    if not IGEOCOM.exists():
        raise SystemExit(f"{IGEOCOM} is missing (cd hk-places-scraper && python3 igeocom.py); nothing moved")
    gj = json.loads((DATA / "units.geojson").read_text())
    ig_rows = read_igeocom()
    cache = json.loads(ALS_CACHE.read_text()) if ALS_CACHE.exists() else {}
    units = []
    for f in gj["features"]:
        p = f["properties"]
        lon, lat = f["geometry"]["coordinates"]
        units.append({"id": p["id"], "d": p["d"], "en": p["en"], "tc": p.get("tc", ""), "lat": lat, "lon": lon})
    old = {u["id"]: (u["lat"], u["lon"]) for u in units}
    moves, holds = relocate(units, ig_rows, cache)

    facilities = json.loads((DATA / "facilities.geojson").read_text())
    exits = [(f["geometry"]["coordinates"], f["properties"]) for f in facilities["features"]
             if f["properties"]["k"] == "mtr"]
    by_id = {f["properties"]["id"]: f for f in gj["features"]}
    pins = [(lat, lon, i) for i, (lat, lon) in old.items() if i not in moves]
    placed = {}
    for i in sorted(moves):
        lat, lon, _how = moves[i]
        taken = [(a, b) for a, b, j in pins if abs(a - lat) < 0.001 and metres(lat, lon, a, b) < 60]
        taken += [p for p in placed.values() if metres(lat, lon, *p) < 60]
        placed[i] = spread(lat, lon, taken)
    search = json.loads((DATA / "search.json").read_text())
    rows = {r[0]: r for r in search}
    lost_leases = 0
    for i, (lat, lon) in placed.items():
        coords = [round(lon, 6), round(lat, 6)]
        f = by_id[i]
        f["geometry"]["coordinates"] = coords
        f["properties"]["mtr"], f["properties"]["mtrx"] = nearest_exit(coords[0], coords[1], exits)
        path = DATA / "units" / f"{i}.json"
        detail = json.loads(path.read_text())
        detail["lat"], detail["lon"] = coords[1], coords[0]
        lost_leases += bool((detail.pop("rent", None) or {}).get("leases"))
        path.write_text(json.dumps(detail, ensure_ascii=False, separators=(",", ":")))
        rows[i][5], rows[i][6] = coords[0], coords[1]
    if lost_leases:
        meta = json.loads((DATA / "meta.json").read_text())
        if "rent" in meta:
            meta["rent"]["units_with_leases"] -= lost_leases  # as rents.py counts them
            (DATA / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1))
    if placed:
        (DATA / "units.geojson").write_text(json.dumps(gj, ensure_ascii=False, separators=(",", ":")))
        (DATA / "search.json").write_text(json.dumps(search, ensure_ascii=False, separators=(",", ":")))

    LOG.parent.mkdir(exist_ok=True)
    with open(LOG, "w") as fh:
        for i in sorted(moves):
            p = by_id[i]["properties"]
            fh.write(f"moved\t{i}\t{p['d']}\t{old[i][0]:.5f},{old[i][1]:.5f}\t{placed[i][0]:.5f},{placed[i][1]:.5f}"
                     f"\t{round(metres(*old[i], *placed[i]))}\t{moves[i][2]}\t{p['en']}\n")
        for i in sorted(holds):
            p = by_id[i]["properties"]
            fh.write(f"held\t{i}\t{p['d']}\t{old[i][0]:.5f},{old[i][1]:.5f}\t\t\t{holds[i]}\t{p['en']}\n")
    print(f"{len(moves)} shopfronts moved into their own district "
          f"({dict(Counter(m[2] for m in moves.values()))}); {len(holds)} in another district left for a person "
          f"({LOG.relative_to(ROOT)})")


if __name__ == "__main__":
    main()
