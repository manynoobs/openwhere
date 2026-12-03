"""Footfall: the estimate of how busy each pavement is, for the map and the tools.

    python3 pipeline/footfall.py                    # reads the model outputs from ../app
    python3 pipeline/footfall.py --source PATH      # another checkout holding data/raw/footfall/
    python3 pipeline/footfall.py --report           # also print counts, km and levels per area

Run after retail_brands.py (it reads web/public/data/units.geojson, facilities.geojson and
areas.json as derive.py left them). The footfall model lives in another checkout; its outputs are
read, never written: <source>/data/raw/footfall/<area>/{segments.geojson, fused.csv, flows.csv}
for the 19 areas, and the district boundaries <source>/data/raw/footfall/hk/src/tpedm_dcd.geojson.
Without them the step prints why and writes nothing. Standard library only; the same inputs give
byte-identical files whatever PYTHONHASHSEED is.

The contract is docs/footfall-brief.md. In short:

- A segment is drawn once, by the first area in ORDER that owns its midpoint (inside the area's
  box and district, and outside the boxes of the areas before it). Indoor segments and the kinds
  crossing, crossing_signal, island and run_in are not drawn. A segment the fused file does not
  cover is not drawn. (The rules of the model checkout's handoff/map/build_hk.py.)
  Yau Tsim Mong owns its whole box (the pilot was collected over all of it, Hung Hom and Ho Man
  Tin included), so those pavements are drawn as ytm's.
- One scale per area: every level of an area is divided by the median level of that area's
  observed segments (fused.csv rows whose source is not "model", before ownership), so 1.0 is a
  typical observed pavement of the same area; meta.json records it as areas[].scale. With fewer
  than 200 observed segments an area keeps 1.0. Areas are not compared with each other.
- `level` (fused.csv) is relative: 1.0 is the median observed pavement. Classes 0..5 split it at
  0.5, 0.8, 1.25, 2 and 3. Each period's level is `level` shared out by that period's routed flow
  relative to the mean of the three periods (flows.csv), so the three average to `level`.
- Consecutive segments of one route with the same street, class, confidence and flags are chained
  into one line, then lines of one named street with the same class, confidence and flags are
  joined where they meet end to end (the model's routes are short, about 1.2 segments). A line's
  levels are the length-weighted means of its segments'. Detail lines are simplified to 0.5 m.

Writes web/public/data/footfall/:

  meta.json          zooms, tile keys, totals, per-area figures (agree100 from the model's
                     validation table, AGREE100 below)
  z<D>/<x>_<y>.bin   detail tiles: every drawn line
  z<O>/<x>_<y>.bin   overview tiles: class >= 3 only, joined end to end within a class, runs under
                     25 m left out, simplified to about 8 m
  streets.json       named streets with 150 m or more of drawn pavement in one area
  units.json         each shopfront in units.geojson snapped to a pavement within 40 m
  areas.json         per district (d:<FEHD code>) and station area (st:<id>) of data/areas.json

Districts are the FEHD districts of areas.json: a pavement takes the code of the district it
lies in (its area's, except where ytm's box reaches into Kowloon City or Sham Shui Po); Yau Tsim Mong's two codes (61 Yau Tsim, 62 Mong Kok) are told apart by the
nearest shopfront of either. A station area holds the pavements whose nearest MTR exit is one of
the station's and is within 800 m, as derive.py does for shopfronts. A street is in an area's
"top" when 100 m or more of it lies in the area; busiest first by the street's level.
"""
import argparse
import bisect
import csv
import json
import math
import os
import shutil
import struct
import sys
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "web" / "public" / "data"
OUT = DATA / "footfall"

THRESHOLDS = [0.5, 0.8, 1.25, 2, 3]
PERIODS = ["wd_lunch", "wd_eve", "we_pm"]
SKIP_KIND = {"crossing", "crossing_signal", "island", "run_in"}
RAISED_KIND = {"footbridge", "subway", "escalator", "stairs", "ramp"}
PARK_KIND = {"park"}
CONF = {"low": 0, "medium": 1, "high": 2}
CHECKED, RAISED, PARK = 1, 2, 4

DETAIL_Z = 13
OVERVIEW_Z = 10
EXTENT = 16384
MAGIC = 0x4646574F  # "OWFF"
VERSION = 2
NO_STREET = 0xFFFFFFFF
NO_LINE = 0xFFFFFFFF
HEADER = struct.Struct("<IHHIIII")
LINE = struct.Struct("<IHBBHHHHIII")

SNAP_M = 40.0
WITHIN_M = 300.0
STREET_MIN_M = 150.0
TOP_MIN_M = 100.0
TOP_N = 10
STATION_M = 800.0
OVERVIEW_TOL_M = 8.0
OVERVIEW_MIN_M = 25.0  # shorter runs are a pixel or two at the zooms the overview is drawn at
DETAIL_TOL_M = 0.5
CELL_M = 50.0

# The model's areas (copied from the model checkout's pipeline/footfall/areas.py: AREAS, ORDER).
# id: English name, Chinese name, box (S, W, N, E), TPEDM district, FEHD district codes.
AREAS = {
    "ytm": ("Yau Tsim Mong", "油尖旺", (22.292, 114.155, 22.325, 114.185), "Yau Tsim Mong", ["61", "62"]),
    "cw": ("Central and Western", "中西區", (22.270, 114.120, 22.298, 114.168), "Central and Western", ["18"]),
    "wch": ("Wan Chai", "灣仔", (22.260, 114.163, 22.294, 114.207), "Wan Chai", ["12"]),
    "ssp": ("Sham Shui Po", "深水埗", (22.314, 114.130, 22.349, 114.177), "Sham Shui Po", ["63"]),
    "kc": ("Kowloon City", "九龍城", (22.294, 114.173, 22.345, 114.219), "Kowloon City", ["52"]),
    "kt": ("Kwun Tong", "觀塘", (22.282, 114.202, 22.335, 114.246), "Kwun Tong", ["51"]),
    "east": ("Eastern", "東區", (22.255, 114.186, 22.300, 114.255), "Eastern", ["11"]),
    "wts": ("Wong Tai Sin", "黃大仙", (22.330, 114.179, 22.358, 114.224), "Wong Tai Sin", ["53"]),
    "st": ("Sha Tin (Tai Wai, Sha Tin, Fo Tan, Ma On Shan)", "沙田", (22.360, 114.170, 22.432, 114.250),
           "Sha Tin", ["97"]),
    "tw": ("Tsuen Wan town", "荃灣", (22.358, 114.090, 22.385, 114.132), "Tsuen Wan", ["92"]),
    "kwt": ("Kwai Chung and Tsing Yi", "葵青", (22.335, 114.090, 22.385, 114.150), "Kwai Tsing", ["91"]),
    "yl": ("Yuen Long town and Tin Shui Wai", "元朗", (22.435, 113.990, 22.475, 114.045), "Yuen Long", ["94"]),
    "tm": ("Tuen Mun town", "屯門", (22.368, 113.955, 22.418, 113.995), "Tuen Mun", ["93"]),
    "tko": ("Tseung Kwan O", "將軍澳", (22.290, 114.240, 22.335, 114.280), "Sai Kung", ["98"]),
    "tp": ("Tai Po town", "大埔", (22.437, 114.150, 22.462, 114.185), "Tai Po", ["95"]),
    "north": ("Sheung Shui and Fanling", "北區", (22.486, 114.115, 22.515, 114.150), "North", ["96"]),
    "south": ("Aberdeen, Ap Lei Chau, Wong Chuk Hang", "南區", (22.238, 114.140, 22.256, 114.180),
              "Southern", ["15"]),
    "tc": ("Tung Chung", "東涌", (22.280, 113.925, 22.300, 113.950), "Islands", ["17"]),
    "skt": ("Sai Kung town", "西貢市", (22.375, 114.265, 22.388, 114.280), "Sai Kung", ["98"]),
}
ORDER = ["ytm", "wch", "cw", "east", "ssp", "kc", "kt", "st", "tw", "yl", "tm", "wts",
         "tp", "kwt", "north", "tko", "south", "skt", "tc"]

# Rank agreement on 100 m stretches, validation blocks only (the "100 米街段" column of the
# accuracy table in the model checkout's handoff/map/hk_tpl.html, "準確度（只計未用來擬合的驗證方格）").
# ytm and wch agree with docs/footfall-model-plan.md ("灣仔校準" table: 0.72, 0.73).
# tc and skt are marked there as small samples (樣本少); skt has only 10 stretches.
AGREE100 = {"ytm": 0.72, "wch": 0.73, "ssp": 0.71, "st": 0.54, "wts": 0.75, "north": 0.55,
            "cw": 0.82, "east": 0.84, "kt": 0.57, "tp": 0.73, "yl": 0.66, "kwt": 0.82,
            "tw": 0.60, "kc": 0.49, "tm": 0.47, "south": 0.86, "tc": 0.36, "tko": 0.82, "skt": 0.82}

# local metres, good to well under 1% across Hong Kong
LON0, LAT0 = 114.1, 22.35
MX = 111320.0 * math.cos(math.radians(LAT0))
MY = 110574.0


def local(lon, lat):
    return (lon - LON0) * MX, (lat - LAT0) * MY


def class_of(level):
    return sum(level >= t for t in THRESHOLDS)


def period_levels(level, flows):
    """(lunch, eve, weekend) sharing `level` by each period's routed flow; they average to level"""
    if flows:
        mean = sum(flows) / 3
        if mean > 0:
            return tuple(level * f / mean for f in flows)
    return (level, level, level)


def l100(v):
    return min(65535, max(0, int(round(v * 100))))


def wmedian(pairs):
    """length-weighted median of (value, weight) pairs (the lower one at an exact half)"""
    pairs = sorted(pairs)
    total = sum(w for _, w in pairs)
    if not total:
        return None
    acc = 0.0
    for v, w in pairs:
        acc += w
        if acc >= total / 2:
            return v
    return pairs[-1][0]


def plen(pts):
    """length in metres of a list of local (x, y) points"""
    return sum(math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(pts, pts[1:]))


# ---- districts (copied from areas.py, with edges bucketed by latitude so tests are fast) ----------

class Ring:
    BAND = 0.002

    def __init__(self, pts):
        self.bands = defaultdict(list)
        n = len(pts)
        for i in range(n):
            (x1, y1), (x2, y2) = pts[i][:2], pts[(i + 1) % n][:2]
            if y1 == y2:
                continue
            for b in range(int(math.floor(min(y1, y2) / self.BAND)), int(math.floor(max(y1, y2) / self.BAND)) + 1):
                self.bands[b].append((x1, y1, x2, y2))
        xs = [p[0] for p in pts]
        ys = [p[1] for p in pts]
        self.bbox = (min(xs), min(ys), max(xs), max(ys))

    def contains(self, x, y):
        w, s, e, n = self.bbox
        if not (w <= x <= e and s <= y <= n):
            return False
        inside = False
        for x1, y1, x2, y2 in self.bands.get(int(math.floor(y / self.BAND)), ()):
            if (y1 > y) != (y2 > y) and x < x1 + (y - y1) * (x2 - x1) / (y2 - y1):
                inside = not inside
        return inside


class District:
    def __init__(self, multipoly):
        self.polys = [(Ring(p[0]), [Ring(h) for h in p[1:]]) for p in multipoly]

    def contains(self, lon, lat):
        return any(o.contains(lon, lat) and not any(h.contains(lon, lat) for h in holes)
                   for o, holes in self.polys)


def load_districts(footfall_dir):
    path = footfall_dir / "hk" / "src" / "tpedm_dcd.geojson"
    if not path.exists():
        path = footfall_dir / "ytm" / "src" / "tpedm_dcd.geojson"
    out = {}
    for f in json.loads(path.read_text())["features"]:
        g = f["geometry"]
        out[f["properties"]["Name_Eng"]] = District(
            g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]])
    return out


def in_box(lon, lat, box):
    s, w, n, e = box
    return s <= lat <= n and w <= lon <= e


WHOLE_BOX = {"ytm"}  # the pilot was collected over its whole box, Hung Hom and Ho Man Tin included


def owns(area_id, lon, lat, districts, done_boxes=()):
    """areas.py's rule: in the area's box and district, not in the box of an area before it.
    An area in WHOLE_BOX owns its whole box, whatever district a point is in."""
    box, district = AREAS[area_id][2], AREAS[area_id][3]
    if not in_box(lon, lat, box) or any(in_box(lon, lat, b) for b in done_boxes):
        return False
    if area_id in WHOLE_BOX:
        return True
    return district in districts and districts[district].contains(lon, lat)


def district_of(area_id, lon, lat, districts):
    """the TPEDM district a drawn point is in: its area's, unless the area owns its whole box and
    the point lies in another district"""
    own = AREAS[area_id][3]
    if area_id not in WHOLE_BOX or (own in districts and districts[own].contains(lon, lat)):
        return own
    for name in sorted(districts):
        if districts[name].contains(lon, lat):
            return name
    return own


SCALE_MIN = 200  # observed segments needed to set an area's scale


def area_scale(fused):
    """the median level of an area's observed segments (source other than "model"), all rows of its
    fused.csv; 1.0 when fewer than SCALE_MIN are observed. Returned rounded to 3 places."""
    obs = sorted(v[0] for v in fused.values() if v[1] != "model")
    if len(obs) < SCALE_MIN:
        return 1.0
    n = len(obs)
    med = obs[n // 2] if n % 2 else (obs[n // 2 - 1] + obs[n // 2]) / 2
    return round(med, 3) if med > 0 else 1.0


# ---- reading the model's outputs ---------------------------------------------------------------

def read_area(folder):
    """(segments, fused, flows) of one area folder; None when a file is missing"""
    seg_path, fused_path, flows_path = folder / "segments.geojson", folder / "fused.csv", folder / "flows.csv"
    if not seg_path.exists() or not fused_path.exists():
        return None
    segs = json.loads(seg_path.read_text())["features"]
    with open(fused_path, newline="") as fh:
        fused = {int(r["seg"]): (float(r["level"]), r["source"], r["confidence"]) for r in csv.DictReader(fh)}
    flows = {}
    if flows_path.exists():
        with open(flows_path, newline="") as fh:
            for r in csv.DictReader(fh):
                flows[int(r["seg"])] = tuple(float(r["flow_" + p]) for p in PERIODS)
    return segs, fused, flows


def drawn_segments(area_id, segs, fused, flows, districts, done_boxes, scale=1.0):
    """the segments this area draws, as dicts, in file order, levels divided by the area's scale"""
    out = []
    for f in segs:
        q = f["properties"]
        if q.get("indoor") or q.get("kind") in SKIP_KIND:
            continue
        c = f["geometry"]["coordinates"]
        if len(c) < 2:
            continue
        mx, my = (c[0][0] + c[-1][0]) / 2, (c[0][1] + c[-1][1]) / 2
        if not owns(area_id, mx, my, districts, done_boxes):
            continue
        i = q["id"]
        if i not in fused:
            continue
        level, source, conf = fused[i]
        level /= scale
        kind = q.get("kind") or ""
        flags = (CHECKED if "street" in source else 0) | (RAISED if kind in RAISED_KIND else 0) \
            | (PARK if kind in PARK_KIND else 0)
        lunch, eve, weekend = period_levels(level, flows.get(i))
        out.append({
            "area": area_id, "id": i, "route": q.get("route"), "part": q.get("part") or 0,
            "street": ((q.get("st_en") or "").strip(), (q.get("st_tc") or "").strip()),
            "coords": [(float(x), float(y)) for x, y in ((p[0], p[1]) for p in c)],
            "level": level, "lunch": lunch, "eve": eve, "weekend": weekend,
            "conf": CONF.get(conf, 0), "flags": flags, "opp": q.get("opp"), "mid": (mx, my),
            "district": district_of(area_id, mx, my, districts),
        })
    return out


# ---- chaining ----------------------------------------------------------------------------------

def join(items, allow_reverse=True):
    """Join items (dicts with "coords") of one kind into runs, each item's end meeting the next
    one's start (or, with allow_reverse, its end: that one is then walked backwards). Runs begin
    at items nothing runs into, then at whatever is left, in the order given. Returns
    [[(item index, reversed)]]."""
    starts, ends = defaultdict(list), defaultdict(list)
    for k, it in enumerate(items):
        starts[it["coords"][0]].append(k)
        ends[it["coords"][-1]].append(k)
    used = [False] * len(items)
    heads = [k for k, it in enumerate(items) if not any(j != k for j in ends[it["coords"][0]])]
    runs = []
    for k in heads + list(range(len(items))):
        if used[k]:
            continue
        used[k] = True
        run = [(k, False)]
        tail = items[k]["coords"][-1]
        while True:
            nxt = next((j for j in starts[tail] if not used[j]), None)
            rev = False
            if nxt is None and allow_reverse:
                nxt = next((j for j in ends[tail] if not used[j]), None)
                rev = True
            if nxt is None:
                break
            used[nxt] = True
            run.append((nxt, rev))
            tail = items[nxt]["coords"][0 if rev else -1]
        runs.append(run)
    return runs


def joined_coords(items, run):
    out = []
    for k, rev in run:
        c = items[k]["coords"][::-1] if rev else items[k]["coords"]
        out.extend(c if not out else c[1:])
    return out


def chain(segments):
    """Lines from segments, in two passes. First, consecutive pieces of one route with the same
    street, class, confidence and flags, joined where one ends at the next one's start. Then
    lines of one named street with the same class, confidence and flags, joined where they meet
    end to end (a named street's pavement runs over several of the model's short routes)."""
    groups = defaultdict(list)
    for s in segments:
        groups[(s["area"], str(s["route"]), s["street"], class_of(s["level"]), s["conf"], s["flags"])].append(s)
    first = []
    for key in sorted(groups, key=lambda k: (ORDER.index(k[0]) if k[0] in ORDER else 99,) + k[1:]):
        pieces = sorted(groups[key], key=lambda s: (s["part"], s["id"]))
        cur = None
        for s in pieces:
            if cur and cur["coords"][-1] == s["coords"][0]:
                cur["coords"].extend(s["coords"][1:])
                cur["segs"].append(s)
            else:
                cur = {"area": key[0], "street": key[2], "cls": key[3], "conf": key[4], "flags": key[5],
                       "coords": list(s["coords"]), "segs": [s]}
                first.append(cur)
    by_key = defaultdict(list)
    lines = []
    for ln in first:
        if ln["street"][0] or ln["street"][1]:
            by_key[(ln["area"], ln["street"], ln["cls"], ln["conf"], ln["flags"])].append(ln)
        else:
            lines.append(ln)
    for key in sorted(by_key, key=lambda k: (ORDER.index(k[0]) if k[0] in ORDER else 99,) + k[1:]):
        items = by_key[key]
        for run in join(items):
            ln = dict(items[run[0][0]])
            ln["coords"] = joined_coords(items, run)
            ln["segs"] = [s for k, _ in run for s in items[k]["segs"]]
            lines.append(ln)
    for ln in lines:
        lens = [max(plen([local(*p) for p in s["coords"]]), 1e-6) for s in ln["segs"]]
        total = sum(lens)
        for k in ("level", "lunch", "eve", "weekend"):
            ln[k] = sum(s[k] * w for s, w in zip(ln["segs"], lens)) / total
        ln["m"] = total
        ln["first"] = min(s["id"] for s in ln["segs"])
        del ln["cls"]
    lines.sort(key=lambda ln: (ORDER.index(ln["area"]) if ln["area"] in ORDER else 99, ln["first"]))
    return lines


# ---- tiles -------------------------------------------------------------------------------------

def world(lon, lat):
    s = math.sin(math.radians(max(-85.05, min(85.05, lat))))
    return (lon + 180) / 360, 0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)


def unworld(wx, wy):
    return wx * 360 - 180, math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * wy))))


def grid_point(lon, lat, z):
    wx, wy = world(lon, lat)
    s = EXTENT * (1 << z)
    return int(round(wx * s)), int(round(wy * s))


def split_to_tiles(gpts):
    """Pieces of a line in global tile units, each with the tile of its first point, so every
    point fits an i16 relative to that tile (at most one tile beyond it). Pieces share their
    joining point."""
    pieces = []
    i = 0
    n = len(gpts)
    while i < n - 1:
        tx, ty = gpts[i][0] // EXTENT, gpts[i][1] // EXTENT
        ox, oy = tx * EXTENT, ty * EXTENT
        j = i + 1
        while j < n and -EXTENT <= gpts[j][0] - ox < 2 * EXTENT and -EXTENT <= gpts[j][1] - oy < 2 * EXTENT:
            j += 1
        if j == i + 1:  # one edge longer than a tile: not in this data; refuse rather than wrap
            raise ValueError("an edge longer than a tile")
        pieces.append(((tx, ty), [(x - ox, y - oy) for x, y in gpts[i:j]]))
        i = j - 1
    return pieces


def dedupe(pts):
    out = [pts[0]]
    for p in pts[1:]:
        if p != out[-1]:
            out.append(p)
    return out


def encode_tile(z, x, y, lines):
    """lines: dicts with first-free fields conf, flags, level, lunch, eve, weekend (×100 ints),
    street, id and pts [(x, y) i16]; returns the tile's bytes"""
    head = HEADER.pack(MAGIC, VERSION, z, x, y, len(lines), sum(len(ln["pts"]) for ln in lines))
    rec, pts = [], []
    first = 0
    for ln in lines:
        rec.append(LINE.pack(first, len(ln["pts"]), ln["conf"], ln["flags"], ln["level"], ln["lunch"],
                             ln["eve"], ln["weekend"], ln["street"], ln["id"], ln.get("opp", NO_LINE)))
        for px, py in ln["pts"]:
            pts.append(struct.pack("<hh", px, py))
        first += len(ln["pts"])
    return head + b"".join(rec) + b"".join(pts)


def decode_tile(buf):
    magic, version, z, x, y, n_lines, n_points = HEADER.unpack_from(buf, 0)
    if magic != MAGIC or version != VERSION:
        raise ValueError("not a footfall tile")
    lines = []
    o = HEADER.size
    for _ in range(n_lines):
        first, n, conf, flags, level, lunch, eve, weekend, street, lid, opp = LINE.unpack_from(buf, o)
        lines.append({"first": first, "n": n, "conf": conf, "flags": flags, "level": level, "lunch": lunch,
                      "eve": eve, "weekend": weekend, "street": street, "id": lid, "opp": opp})
        o += LINE.size
    xy = struct.unpack_from("<%dh" % (2 * n_points), buf, o)
    for ln in lines:
        ln["pts"] = [(xy[2 * k], xy[2 * k + 1]) for k in range(ln["first"], ln["first"] + ln["n"])]
    return {"z": z, "x": x, "y": y, "lines": lines}


def tile_lines(lines, z, ids=True, tol=0.0):
    """{(tx, ty): [encoded line dicts]} for lines with lon/lat coords, simplified to tol metres"""
    tiles = defaultdict(list)
    for k, ln in enumerate(lines):
        g = dedupe([grid_point(lon, lat, z) for lon, lat in (simplify(ln["coords"], tol) if tol else ln["coords"])])
        if len(g) < 2 or (len(g) == 2 and len(ln["coords"]) > 2 and g[0] == g[-1]):  # a loop simplified away
            g = dedupe([grid_point(lon, lat, z) for lon, lat in ln["coords"]])
        if len(g) < 2:
            continue
        for piece, ((tx, ty), pts) in enumerate(split_to_tiles(g)):
            if ids:
                if piece >= 128:
                    raise ValueError("a line split into more than 128 pieces")
                lid = ln["lid"] | piece
            else:
                lid = k
            tiles[(tx, ty)].append({
                "conf": ln["conf"], "flags": ln["flags"], "level": l100(ln["level"]),
                "lunch": l100(ln["lunch"]), "eve": l100(ln["eve"]), "weekend": l100(ln["weekend"]),
                "street": ln.get("sidx", NO_STREET), "id": lid,
                "opp": ln.get("opp_lid", NO_LINE) if ids else NO_LINE, "pts": pts})
    for v in tiles.values():
        v.sort(key=lambda r: r["id"])
    return tiles


# ---- overview ----------------------------------------------------------------------------------

def simplify(coords, tol):
    """Douglas-Peucker on lon/lat points, tolerance in metres"""
    if len(coords) < 3:
        return list(coords)
    p = [local(*c) for c in coords]
    keep = [False] * len(p)
    keep[0] = keep[-1] = True
    stack = [(0, len(p) - 1)]
    while stack:
        a, b = stack.pop()
        ax, ay = p[a]
        bx, by = p[b]
        dx, dy = bx - ax, by - ay
        L = math.hypot(dx, dy)
        best, bi = -1.0, -1
        for i in range(a + 1, b):
            px, py = p[i]
            d = abs(dy * (px - ax) - dx * (py - ay)) / L if L else math.hypot(px - ax, py - ay)
            if d > best:
                best, bi = d, i
        if best > tol:
            keep[bi] = True
            stack.append((a, bi))
            stack.append((bi, b))
    return [c for c, k in zip(coords, keep) if k]


def overview_lines(lines, min_m=0.0):
    """class >= 3 lines, joined end to end as long as possible within one class (across streets
    and areas), runs shorter than min_m left out, simplified to OVERVIEW_TOL_M"""
    by_class = defaultdict(list)
    for ln in lines:
        if class_of(ln["level"]) >= 3:
            by_class[class_of(ln["level"])].append(ln)
    out = []
    for c in sorted(by_class):
        group = by_class[c]
        for run in join(group):
            parts = [group[k] for k, _ in run]
            coords = joined_coords(group, run)
            w = [q["m"] for q in parts]
            tot = sum(w)
            conf_len = Counter()
            flag_len = Counter()
            for q, m in zip(parts, w):
                conf_len[q["conf"]] += m
                for bit in (CHECKED, RAISED, PARK):
                    if q["flags"] & bit:
                        flag_len[bit] += m
            streets = {q.get("sidx", NO_STREET) for q in parts}
            if tot < min_m:
                continue
            ov = {"coords": simplify(coords, OVERVIEW_TOL_M),
                  "conf": sorted(conf_len.items(), key=lambda kv: (-kv[1], kv[0]))[0][0],
                  "flags": sum(bit for bit in (CHECKED, RAISED, PARK) if flag_len[bit] * 2 > tot),
                  "sidx": streets.pop() if len(streets) == 1 else NO_STREET, "m": tot}
            for key in ("level", "lunch", "eve", "weekend"):
                ov[key] = sum(q[key] * m for q, m in zip(parts, w)) / tot
            out.append(ov)
    out.sort(key=lambda o: (o["coords"][0], o["coords"][-1], -o["level"]))
    return out


# ---- grids for snapping and the 300 m comparison -----------------------------------------------

class EdgeGrid:
    """Edges of the drawn lines in local metres, bucketed in CELL_M cells."""

    def __init__(self, lines):
        self.cells = defaultdict(list)
        self.edges = []  # (line index, seg index in line, ax, ay, bx, by, length, level100)
        for li, ln in enumerate(lines):
            for si, s in enumerate(ln["segs"]):
                p = [local(*c) for c in s["coords"]]
                for a, b in zip(p, p[1:]):
                    e = (li, si, a[0], a[1], b[0], b[1], math.hypot(b[0] - a[0], b[1] - a[1]), ln["l100"])
                    k = len(self.edges)
                    self.edges.append(e)
                    for cx in range(int(math.floor(min(a[0], b[0]) / CELL_M)), int(math.floor(max(a[0], b[0]) / CELL_M)) + 1):
                        for cy in range(int(math.floor(min(a[1], b[1]) / CELL_M)), int(math.floor(max(a[1], b[1]) / CELL_M)) + 1):
                            self.cells[(cx, cy)].append(k)
        # by midpoint, for the length comparison: per cell, sorted levels with cumulative lengths
        mids = defaultdict(list)
        for e in self.edges:
            mx, my = (e[2] + e[4]) / 2, (e[3] + e[5]) / 2
            mids[(int(math.floor(mx / CELL_M)), int(math.floor(my / CELL_M)))].append((e[7], e[6], mx, my))
        self.mids = {}
        for k, v in mids.items():
            v.sort()
            cum, acc = [], 0.0
            for lev, ln, _, _ in v:
                acc += ln
                cum.append(acc)
            self.mids[k] = (v, [x[0] for x in v], cum)

    def near(self, x, y, r):
        seen = set()
        for cx in range(int(math.floor((x - r) / CELL_M)), int(math.floor((x + r) / CELL_M)) + 1):
            for cy in range(int(math.floor((y - r) / CELL_M)), int(math.floor((y + r) / CELL_M)) + 1):
                for k in self.cells.get((cx, cy), ()):
                    if k not in seen:
                        seen.add(k)
                        e = self.edges[k]
                        d = seg_dist(x, y, e[2], e[3], e[4], e[5])
                        if d <= r:
                            yield d, e

    def share_lower(self, x, y, level, r=WITHIN_M):
        """share (0..100) of pavement length with its midpoint within r that has a lower level"""
        low = tot = 0.0
        c0x, c1x = int(math.floor((x - r) / CELL_M)), int(math.floor((x + r) / CELL_M))
        c0y, c1y = int(math.floor((y - r) / CELL_M)), int(math.floor((y + r) / CELL_M))
        for cx in range(c0x, c1x + 1):
            for cy in range(c0y, c1y + 1):
                cell = self.mids.get((cx, cy))
                if not cell:
                    continue
                x0, y0 = cx * CELL_M, cy * CELL_M
                fx = max(abs(x0 - x), abs(x0 + CELL_M - x))
                fy = max(abs(y0 - y), abs(y0 + CELL_M - y))
                items, levels, cum = cell
                if fx * fx + fy * fy <= r * r:  # the whole cell is inside
                    j = bisect.bisect_left(levels, level)
                    low += cum[j - 1] if j else 0.0
                    tot += cum[-1]
                    continue
                for lev, ln, mx, my in items:
                    if (mx - x) ** 2 + (my - y) ** 2 <= r * r:
                        tot += ln
                        if lev < level:
                            low += ln
        return int(round(100 * low / tot)) if tot else 0


def seg_dist(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    L = dx * dx + dy * dy
    u = 0.0 if not L else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / L))
    return math.hypot(ax + u * dx - px, ay + u * dy - py)


def addr_has(street, en, tc):
    s_en, s_tc = street
    return bool((s_en and s_en.upper() in (en or "").upper()) or (s_tc and s_tc in (tc or "")))


def snap_unit(grid, lines, lon, lat, en, tc, within=SNAP_M):
    """(metres, line index, seg index) of the pavement a shopfront is snapped to, or None:
    the nearest within `within` whose street its address names, else the nearest"""
    x, y = local(lon, lat)
    best = {}
    for d, e in grid.near(x, y, within):
        li = e[0]
        cand = (d, lines[li]["lid"], e[1])
        if li not in best or cand < best[li]:
            best[li] = cand
    if not best:
        return None
    named = [(c, li) for li, c in best.items() if addr_has(lines[li]["street"], en, tc)]
    pool = named or [(c, li) for li, c in best.items()]
    (d, _, si), li = min(pool)
    return d, li, si


# ---- areas of data/areas.json --------------------------------------------------------------------

class PointGrid:
    def __init__(self, items, cell):
        self.cell = cell
        self.cells = defaultdict(list)
        for x, y, v in items:
            self.cells[(int(math.floor(x / cell)), int(math.floor(y / cell)))].append((x, y, v))

    def nearest(self, x, y, rmax):
        """(distance, value) of the nearest item within rmax (ties to the smaller value), or None"""
        c = self.cell
        cx, cy = int(math.floor(x / c)), int(math.floor(y / c))
        best = None
        rings = int(math.ceil(rmax / c)) + 1
        for ring in range(rings + 1):
            for i in range(cx - ring, cx + ring + 1):
                for j in range(cy - ring, cy + ring + 1):
                    if max(abs(i - cx), abs(j - cy)) != ring:
                        continue
                    for px, py, v in self.cells.get((i, j), ()):
                        d = math.hypot(px - x, py - y)
                        if d <= rmax and (best is None or (d, v) < best):
                            best = (d, v)
            if best and best[0] <= ring * c:
                break
        return best


# ---- the build ---------------------------------------------------------------------------------

def build(footfall_dir, units, facilities, areas_doc, detail_z=DETAIL_Z, overview_z=OVERVIEW_Z, log=print):
    """Everything to write, as {relative path: bytes}, plus a report dict."""
    districts = load_districts(footfall_dir)
    segments, done, present, inputs_dates, scales = [], [], [], [], {}
    for aid in ORDER:
        folder = footfall_dir / aid
        got = read_area(folder)
        if got is None:
            log(f"footfall: {aid}: no segments.geojson or fused.csv in {folder}; skipped")
        else:
            segs, fused, flows = got
            scales[aid] = area_scale(fused)
            n_obs = sum(1 for v in fused.values() if v[1] != "model")
            if n_obs < SCALE_MIN:
                log(f"footfall: {aid}: only {n_obs} observed segments; levels left unscaled (1.0)")
            mine = drawn_segments(aid, segs, fused, flows, districts, done, scales[aid])
            segments.extend(mine)
            present.append(aid)
            for name in ("segments.geojson", "fused.csv", "flows.csv"):
                p = folder / name
                if p.exists():
                    inputs_dates.append(date.fromtimestamp(p.stat().st_mtime).isoformat())
        done.append(AREAS[aid][2])
    return assemble(segments, present, units, facilities, areas_doc, detail_z, overview_z,
                    max(inputs_dates) if inputs_dates else "", scales)


def assemble(segments, present, units, facilities, areas_doc, detail_z, overview_z, generated, scales=None):
    # lines shorter than a step of the detail grid are not drawn
    lines = [ln for ln in chain(segments)
             if len(dedupe([grid_point(lon, lat, detail_z) for lon, lat in ln["coords"]])) >= 2]
    area_idx = {a: i for i, a in enumerate(ORDER)}
    for ln in lines:
        if ln["first"] >= 1 << 20:
            raise ValueError("segment id too large for a line id")
        ln["lid"] = (area_idx[ln["area"]] << 27) | (ln["first"] << 7)
        ln["l100"] = l100(ln["level"])
    # the other side: the line holding most (by length) of the segments' `opp` segments
    seg_at = {(s["area"], s["id"]): li for li, ln in enumerate(lines) for s in ln["segs"]}
    for li, ln in enumerate(lines):
        acc = Counter()
        for s in ln["segs"]:
            o = seg_at.get((s["area"], s["opp"])) if s["opp"] is not None else None
            if o is not None and o != li:
                acc[o] += plen([local(*c) for c in s["coords"]])
        if acc:
            o = sorted(acc.items(), key=lambda kv: (-kv[1], lines[kv[0]]["lid"]))[0][0]
            ln["opp_lid"] = lines[o]["lid"]

    # streets: one name in one area with STREET_MIN_M or more of drawn pavement
    by_street = defaultdict(list)
    for ln in lines:
        if ln["street"][0] or ln["street"][1]:
            by_street[(ln["area"], ln["street"])].append(ln)
    keys = sorted((k for k, v in by_street.items() if sum(ln["m"] for ln in v) >= STREET_MIN_M),
                  key=lambda k: (area_idx[k[0]], k[1][0], k[1][1]))
    streets = []
    for si, k in enumerate(keys):
        ls = by_street[k]
        for ln in ls:
            ln["sidx"] = si
        m = sum(ln["m"] for ln in ls)
        conf_len = Counter()
        for ln in ls:
            conf_len[ln["conf"]] += ln["m"]
        pts = [local(*c) for ln in ls for c in ln["coords"]]
        cx = sum(((ln["coords"][0][0] + ln["coords"][-1][0]) / 2) * ln["m"] for ln in ls) / m
        cy = sum(((ln["coords"][0][1] + ln["coords"][-1][1]) / 2) * ln["m"] for ln in ls) / m
        gx, gy = local(cx, cy)
        allc = [c for ln in ls for c in ln["coords"]]
        mid = min(zip(pts, allc), key=lambda pc: ((pc[0][0] - gx) ** 2 + (pc[0][1] - gy) ** 2, pc[1]))[1]
        streets.append({
            "en": k[1][0], "tc": k[1][1], "area": k[0], "km": round(m / 1000, 3),
            "level": round(wmedian([(ln["level"], ln["m"]) for ln in ls]), 2),
            "lunch": round(wmedian([(ln["lunch"], ln["m"]) for ln in ls]), 2),
            "eve": round(wmedian([(ln["eve"], ln["m"]) for ln in ls]), 2),
            "weekend": round(wmedian([(ln["weekend"], ln["m"]) for ln in ls]), 2),
            "conf": sorted(conf_len.items(), key=lambda kv: (-kv[1], -kv[0]))[0][0],
            "c": [round(mid[0], 5), round(mid[1], 5)],
            "b": [round(min(c[0] for c in allc), 5), round(min(c[1] for c in allc), 5),
                  round(max(c[0] for c in allc), 5), round(max(c[1] for c in allc), 5)],
        })

    files = {}
    # detail and overview tiles
    detail = tile_lines(lines, detail_z, tol=DETAIL_TOL_M)
    for (tx, ty), tl in sorted(detail.items()):
        files[f"z{detail_z}/{tx}_{ty}.bin"] = encode_tile(detail_z, tx, ty, tl)
    ov = overview_lines(lines, OVERVIEW_MIN_M)
    overview = tile_lines(ov, overview_z, ids=False)
    for (tx, ty), tl in sorted(overview.items()):
        files[f"z{overview_z}/{tx}_{ty}.bin"] = encode_tile(overview_z, tx, ty, tl)

    # units: snap, compare within 300 m, the other side
    grid = EdgeGrid(lines)
    seg_line = {}
    for li, ln in enumerate(lines):
        for si, s in enumerate(ln["segs"]):
            seg_line[(s["area"], s["id"])] = (li, si)
    out_units = {}
    snapped = missed = 0
    for f in sorted(units["features"], key=lambda f: f["properties"]["id"]):
        p = f["properties"]
        lon, lat = f["geometry"]["coordinates"][:2]
        hit = snap_unit(grid, lines, lon, lat, p.get("en"), p.get("tc"))
        if hit is None:
            missed += 1
            continue
        snapped += 1
        d, li, si = hit
        ln = lines[li]
        s = ln["segs"][si]
        opp = None
        if s["opp"] is not None and (s["area"], s["opp"]) in seg_line:
            o = lines[seg_line[(s["area"], s["opp"])][0]]
            if o is not ln and o["conf"] >= 1 and ln["conf"] >= 1:
                opp = round(o["level"], 2)
        x, y = local(lon, lat)
        out_units[str(p["id"])] = [
            round(ln["level"], 2), round(ln["lunch"], 2), round(ln["eve"], 2), round(ln["weekend"], 2),
            ln["conf"], 1 if ln["flags"] & CHECKED else 0, grid.share_lower(x, y, ln["l100"]),
            opp, ln.get("sidx", -1), int(round(d))]

    # areas of data/areas.json: districts by FEHD code, station areas by nearest exit
    station_by_name = {s["en"]: s["id"] for s in areas_doc.get("stations", [])}
    exits = []
    for f in facilities["features"]:
        q = f["properties"]
        if q.get("k") == "mtr" and q.get("st") in station_by_name:
            x, y = local(*f["geometry"]["coordinates"][:2])
            exits.append((x, y, station_by_name[q["st"]]))
    exit_grid = PointGrid(exits, 400.0)
    codes_of = {AREAS[a][3]: AREAS[a][4] for a in AREAS}  # TPEDM district -> FEHD codes
    multi = {d: c for d, c in codes_of.items() if len(c) > 1}
    unit_pts = defaultdict(list)
    for f in units["features"]:
        d = f["properties"].get("d")
        for a, codes in multi.items():
            if d in codes:
                x, y = local(*f["geometry"]["coordinates"][:2])
                unit_pts[a].append((x, y, d))
    unit_grids = {a: PointGrid(v, 200.0) for a, v in unit_pts.items()}
    known = {d["code"] for d in areas_doc.get("districts", [])}
    agg = defaultdict(list)  # key -> [(level, metres, sidx)]
    for ln in lines:
        for s in ln["segs"]:
            m = plen([local(*c) for c in s["coords"]])
            x, y = local(*s["mid"])
            dist = s.get("district") or AREAS[s["area"]][3]
            codes = codes_of.get(dist, AREAS[s["area"]][4])
            code = codes[0]
            if len(codes) > 1:
                near = unit_grids[dist].nearest(x, y, 5000.0) if dist in unit_grids else None
                code = near[1] if near else codes[0]
            keys_ = []
            if code in known:
                keys_.append(f"d:{code}")
            st = exit_grid.nearest(x, y, STATION_M)
            if st:
                keys_.append(f"st:{st[1]}")
            for k in keys_:
                agg[k].append((s["level"], m, ln.get("sidx")))
    out_areas = {}
    for k in sorted(agg, key=lambda k: (k.split(":")[0], int(k.split(":")[1]))):
        rows = agg[k]
        tot = sum(m for _, m, _ in rows)
        if tot <= 0:
            continue
        st_len = Counter()
        for _, m, si in rows:
            if si is not None:
                st_len[si] += m
        top, names = [], set()
        for si in sorted((si for si, m in st_len.items() if m >= TOP_MIN_M),
                         key=lambda si: (-streets[si]["level"], -streets[si]["km"], si)):
            name = (streets[si]["en"], streets[si]["tc"])  # one street name once, where two areas meet
            if name not in names and len(top) < TOP_N:
                names.add(name)
                top.append(si)
        out_areas[k] = {"km": round(tot / 1000, 2), "median": round(wmedian([(v, m) for v, m, _ in rows]), 2),
                        "busyShare": round(sum(m for v, m, _ in rows if class_of(v) >= 3) / tot, 3), "top": top}

    # meta
    per_area = []
    for aid in present:
        ls = [ln for ln in lines if ln["area"] == aid]
        m = sum(ln["m"] for ln in ls)
        per_area.append({"id": aid, "en": AREAS[aid][0], "tc": AREAS[aid][1], "lines": len(ls),
                         "km": round(m / 1000, 1),
                         "checked": round(sum(ln["m"] for ln in ls if ln["flags"] & CHECKED) / m, 3) if m else 0,
                         "agree100": AGREE100.get(aid), "scale": (scales or {}).get(aid, 1.0)})
    meta = {
        "generated": generated, "thresholds": THRESHOLDS, "periods": PERIODS,
        "detail": {"z": detail_z, "tiles": [f"{x}_{y}" for x, y in sorted(detail)]},
        "overview": {"z": overview_z, "tiles": [f"{x}_{y}" for x, y in sorted(overview)]},
        "lines": len(lines), "km": round(sum(ln["m"] for ln in lines) / 1000, 1), "areas": per_area,
    }
    dump = lambda o: json.dumps(o, ensure_ascii=False, separators=(",", ":")).encode()
    files["meta.json"] = dump(meta)
    files["streets.json"] = dump({"streets": streets})
    files["units.json"] = dump({"units": out_units})
    files["areas.json"] = dump({"areas": out_areas})
    report = {"lines": lines, "streets": streets, "snapped": snapped, "missed": missed, "meta": meta,
              "overview_lines": len(ov)}
    return files, report


def write(files, out=OUT):
    """replace the folder's tiles and files with these, writing only what changed"""
    out.mkdir(parents=True, exist_ok=True)
    for d in sorted(out.glob("z*")):
        if d.is_dir():
            keep = {Path(p).name for p in files if p.startswith(d.name + "/")}
            for f in sorted(d.iterdir()):
                if f.name not in keep:
                    f.unlink()
            if not keep:
                shutil.rmtree(d)
    for rel, data in sorted(files.items()):
        path = out / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        if not path.exists() or path.read_bytes() != data:
            path.write_bytes(data)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--source", default=str(ROOT.parent / "app"),
                    help="checkout holding the model's data/raw/footfall/ (read only; default ../app)")
    ap.add_argument("--detail-z", type=int, default=DETAIL_Z)
    ap.add_argument("--overview-z", type=int, default=OVERVIEW_Z)
    ap.add_argument("--report", action="store_true")
    args = ap.parse_args(argv)
    footfall_dir = Path(args.source).expanduser().resolve() / "data" / "raw" / "footfall"
    if not footfall_dir.is_dir() or not any((footfall_dir / a / "fused.csv").exists() for a in ORDER):
        print(f"footfall: skipped, the model's outputs are not in {footfall_dir} "
              f"(need <area>/segments.geojson, fused.csv, flows.csv; pass --source)", file=sys.stderr)
        return 0
    units = json.loads((DATA / "units.geojson").read_text())
    facilities = json.loads((DATA / "facilities.geojson").read_text())
    areas_doc = json.loads((DATA / "areas.json").read_text())
    files, rep = build(footfall_dir, units, facilities, areas_doc, args.detail_z, args.overview_z,
                       log=lambda s: print(s, file=sys.stderr))
    write(files)
    meta = rep["meta"]
    sizes = {k: len(v) for k, v in files.items()}
    det = [v for k, v in sizes.items() if k.startswith(f"z{args.detail_z}/")]
    ovs = [v for k, v in sizes.items() if k.startswith(f"z{args.overview_z}/")]
    print(f"footfall: {meta['lines']:,} lines, {meta['km']:,} km in {len(meta['areas'])} areas; "
          f"{len(det)} detail tiles (z{args.detail_z}, largest {max(det) // 1024} KB), "
          f"{len(ovs)} overview tiles (z{args.overview_z}, {sum(ovs) // 1024} KB); "
          f"{len(rep['streets'])} streets; shopfronts {rep['snapped']:,} snapped, {rep['missed']:,} without "
          f"a pavement within {SNAP_M:.0f} m; {sum(sizes.values()) / 1e6:.1f} MB in all", file=sys.stderr)
    if args.report:
        for a in meta["areas"]:
            ls = [ln for ln in rep["lines"] if ln["area"] == a["id"]]
            dist = Counter()
            for ln in ls:
                dist[class_of(ln["level"])] += ln["m"]
            tot = sum(dist.values()) or 1
            print(f"  {a['id']:6} {a['lines']:>6} lines {a['km']:>7.1f} km  checked {a['checked']:.2f}  "
                  f"agree100 {a['agree100']}  classes " + " ".join(f"{100 * dist[c] / tot:4.1f}%" for c in range(6)),
                  file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
