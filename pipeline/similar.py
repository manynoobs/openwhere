"""Streets like this: for every street stretch with enough shopfronts, the stretches elsewhere in
Hong Kong whose records look most alike. A Teams group in Site check ("site.similar").

    python3 pipeline/similar.py              # after footfall.py, heat.py, rents.py and retail_brands.py
    python3 pipeline/similar.py --check      # also print the validation table

Reads only files the pipeline has already published under web/public/data/ and writes
web/public/data/similar/streets.json. Deterministic: the same inputs give the same bytes.

Stretch
    The footfall model's named pavements (footfall/z13 tiles; lines with a street name, not off the
    ground and not park paths) are sampled every 10 m. The samples of one named street (a footfall
    streets.json entry: one name in one footfall area, both sides of the road) are cut where the
    street has a gap of more than 80 m, then halved along their longest direction until each part
    spans at most 300 m along the street and 150 m across it, so stretches run about 150 to 300 m.
    Shopfronts are given to the stretch of the nearest sample: a restaurant to its own street (the
    street footfall.py snapped it to, within 60 m), anything else to any street within 30 m. A
    stretch is kept when it holds 5 or more shopfronts. Its line is the middle of its samples
    (the street's centre), at most 6 points; its district is that of most of its restaurants.

Shopfronts
    Restaurants listed in the latest FEHD file at street level (units.geojson), and the places of
    places/: convenience stores, supermarkets, pharmacies and medicine shops, beauty, household,
    and the walk-in food shops (bakery, siu mei, fresh provisions, herbal tea, seafood, cut fruit,
    drinks; not food factories, canteens or frozen confection permits).

Features (key: what, source)
    fl, fe, fw   footfall estimate for weekday lunch, weekday evening, weekend afternoon: the
                 median of the stretch's samples, as a multiple of a typical pavement in its own
                 footfall area (footfall/z13 tiles). Compared on a log scale. Because levels are scaled
                 per area, "alike" means "as busy for its district", never a city-wide count.
    dens         shopfronts per 100 m of street (length at least 80 m). Log scale.
    r, cu:*, fs, cv, sm, ph, be, hh
                 the mix: how many of the shopfronts are restaurants, restaurants by cuisine group
                 (cha chaan teng, Chinese incl. hotpot, western, Japanese and Korean, noodles, fast
                 food, cafe, other Asian, bar; units.geojson `cu`), food shops, convenience stores,
                 supermarkets, pharmacies, beauty, household (places/). Stored as counts; compared as
                 the square root of the share of the stretch's shopfronts.
    life         share of new shops still listed three years after opening around the stretch: the
                 mean of the "How long shops last" readout (heat/grid.json) over the stretch's line.
    rent         median recorded street-level lease rent, HK$ per sq ft a month, of the stretch's
                 restaurants (units/<id>.json `rent.leases`, rents.py: leases within 150-300 m). Log.
    mtr          straight-line metres from the stretch's line to the nearest MTR exit
                 (facilities.geojson). Compared as log(50 m + distance).
    chain        how many of the shopfronts are branches of a chain: a restaurant whose sign belongs
                 to a brand with 3 or more branches now (brands.json, units.geojson `b`), or a shop
                 of the places matched to a branch in retail_brands.json on the same stretch (the
                 nearest one; a branch with no place to match is not counted twice). Compared as the
                 square root of the share.

Method
    Each compared value becomes a robust z-score (minus the median of all stretches, over 1.4826 x
    the median absolute deviation; the standard deviation when that is 0), clipped to +-4. Groups
    are weighted so none dominates: footfall 1.5, density 1, mix 1.5, how long shops last 0.75,
    rent 1, MTR 0.75, chains 0.75, each group's weight shared equally by its features. The
    distance is the weighted root mean square of z differences over the features both stretches
    have (rent and how long shops last may be missing). For each stretch the 12 nearest are kept,
    leaving out stretches within 400 m of it (so the answers are elsewhere) and keeping one stretch
    per street. For each pair: up to 3 features that match most closely (z difference under 0.75;
    a part of the mix counts only when both stretches have 2 or more and more than is typical) and
    up to 2 that differ most (z difference over 1), at most one per group except the mix (two).
    The app shows these as words with both values; no score or distance is published.

Output: web/public/data/similar/streets.json
    keys    the feature keys above, in order
    names   [en, tc] street names
    s       one row per stretch: [name index, FEHD district code, lon, lat (middle), length m,
            shopfronts, line as x, y metre offsets from lon/lat (east, north), values in `keys` order]
            values: footfall x100 (1.00 = a typical pavement of its area), dens per 100 m, mix and
            chain as counts of the stretch's shopfronts, life as %, rent HK$/sq ft, mtr metres; null
            where the records have nothing
    near    per stretch, up to 12: [stretch index, alike keys, differ keys] (indices into keys),
            nearest first; both values of each key are the two stretches' rows in `s`

Validation (`--check`; the run of 2026-12-04: 1,012 stretches from 5,942 parts, 11,061 shopfronts)
    1. Held out by group. Leave one group out of the distance, take the median of that group's value
       over the 12 nearest stretches, and compare it with the stretch's own value (rank correlation;
       "nearby" is the 12 nearest on the map beyond 400 m, "random" 12 at random):
           footfall 0.33 (nearby 0.08, random -0.03)   shop density 0.39 (0.06, 0.04)
           rent 0.31 (0.19, -0.06)                     chain share 0.57 (0.07, -0.02)
           MTR distance 0.18 (0.09, -0.01)              how long shops last 0.06 (-0.01, -0.06)
       So streets that look alike in the other records also tend to share footfall, rents and chain
       share, far more than streets that are merely near each other. How long shops last is not
       echoed (0.06): it is kept as a record to show, not as evidence.
    2. Held out by chain. For 15 large chains (10 restaurant brands, 6 retail, one too small to test)
       the chain's own branches are taken out of every profile, then for each stretch with a branch
       the chain's other stretches (beyond 400 m) are looked for among the 12 nearest.
           they turn up 1.71x as often as among all stretches (mean over chains; footfall alone 1.15x;
           from 0.76x for Pacific Coffee and 1.08x for 7-Eleven, which is on 409 of the 1,012
           stretches, to 3.7x for Genki Sushi)
           their mean percentile among all stretches by distance is 47.0 (random 50, footfall alone 49.7)
       The 12 nearest are enriched for a chain's other streets, but its branch streets as a whole are
       varied; the list shows where the records look alike, not where a chain will do well.
"""
import argparse
import json
import math
import sys
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import footfall as F  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "web" / "public" / "data"
OUT = DATA / "similar"

STEP_M = 10.0
GAP_M = 80.0
SPLIT_M = 300.0
ACROSS_M = 150.0
NAMED_SNAP_M = 60.0
ANY_SNAP_M = 30.0
MIN_SHOPS = 5
MIN_LEN_M = 80.0
APART_M = 400.0
K = 12
LINE_PTS = 6
OFF_GROUND, PARK = 2, 4

CUISINE_GROUP = {"cha_chaan_teng": "cct", "chinese": "chi", "hotpot_bbq": "chi", "western": "wes",
                 "japanese": "jpk", "korean": "jpk", "noodles": "noo", "fast_food": "ff", "cafe": "caf",
                 "se_asian": "asi", "south_asian": "asi", "bar": "bar"}
FOOD_SHOP_KINDS = {"bakery", "siu_mei", "fresh_provision", "herbal_tea", "seafood", "cut_fruit", "drinks"}
PLACE_KEY = {"food_shop": "fs", "convenience": "cv", "supermarket": "sm", "pharmacy": "ph", "beauty": "be",
             "household": "hh"}
MIX = ["r", "cu:cct", "cu:chi", "cu:wes", "cu:jpk", "cu:noo", "cu:ff", "cu:caf", "cu:asi", "cu:bar",
       "fs", "cv", "sm", "ph", "be", "hh"]
KEYS = ["fl", "fe", "fw", "dens"] + MIX + ["life", "rent", "mtr", "chain"]
GROUP = {**{k: "foot" for k in ("fl", "fe", "fw")}, "dens": "dens", **{k: "mix" for k in MIX},
         "life": "life", "rent": "rent", "mtr": "mtr", "chain": "chain"}
GROUP_W = {"foot": 1.5, "dens": 1.0, "mix": 1.5, "life": 0.75, "rent": 1.0, "mtr": 0.75, "chain": 0.75}
ALIKE_MAX_Z = 0.75
DIFFER_MIN_Z = 1.0
PER_GROUP = {"mix": 2}

# chains held out in the validation: restaurant brand keys (brands.json) and retail brand names
CHECK_RESTAURANTS = ["mcdonalds", "大家樂", "fairwoodfastfood", "starbuckscoffee", "譚仔雲南米線", "genkisushi",
                     "saizeriyaitalian", "pacificcoffee", "吉野家", "太興"]
CHECK_RETAIL = ["7-Eleven", "Circle K", "Mannings", "Wellcome", "Watsons", "Best Mart 360"]


# ---- geometry -----------------------------------------------------------------------------------

def tile_samples(buf):
    """(street, x, y, weight m, lunch, eve, weekend) every ~10 m along a tile's named ground-level lines"""
    t = F.decode_tile(buf)
    z, ox, oy = t["z"], t["x"] * F.EXTENT, t["y"] * F.EXTENT
    s = F.EXTENT * (1 << z)
    out = []
    for ln in t["lines"]:
        if ln["street"] == F.NO_STREET or ln["flags"] & (OFF_GROUND | PARK):
            continue
        pts = [F.local(*F.unworld((ox + px) / s, (oy + py) / s)) for px, py in ln["pts"]]
        lv = (ln["lunch"] / 100, ln["eve"] / 100, ln["weekend"] / 100)
        for (ax, ay), (bx, by) in zip(pts, pts[1:]):
            d = math.hypot(bx - ax, by - ay)
            if d <= 0:
                continue
            n = max(1, math.ceil(d / STEP_M))
            for k in range(n):
                f = (k + 0.5) / n
                out.append((ln["street"], ax + (bx - ax) * f, ay + (by - ay) * f, d / n) + lv)
    return out


def axes(xy, w):
    c = (xy * w[:, None]).sum(0) / w.sum()
    d = xy - c
    cov = (d * w[:, None]).T @ d / w.sum()
    vals, vecs = np.linalg.eigh(cov)
    major = vecs[:, 1]
    if major[0] < 0 or (major[0] == 0 and major[1] < 0):  # a fixed sense, so runs are repeatable
        major = -major
    return c, major, np.array([-major[1], major[0]])


def split_street(xy, w):
    """index arrays of the parts of one street's samples (see the module docstring)"""
    out = []
    stack = [np.arange(len(xy))]
    while stack:
        idx = stack.pop()
        if len(idx) < 2:
            out.append(idx)
            continue
        c, major, minor = axes(xy[idx], w[idx])
        t = (xy[idx] - c) @ major
        u = (xy[idx] - c) @ minor
        order = np.argsort(t, kind="stable")
        ts = t[order]
        gaps = np.diff(ts)
        g = int(np.argmax(gaps)) if len(gaps) else 0
        if len(gaps) and gaps[g] > GAP_M:
            cut = (ts[g] + ts[g + 1]) / 2
            stack += [idx[t > cut], idx[t <= cut]]
        elif ts[-1] - ts[0] > SPLIT_M:
            cut = (ts[0] + ts[-1]) / 2
            stack += [idx[t > cut], idx[t <= cut]]
        elif u.max() - u.min() > ACROSS_M:
            cut = (u.min() + u.max()) / 2
            stack += [idx[u > cut], idx[u <= cut]]
        else:
            out.append(idx)
    # a stable order along the street
    out.sort(key=lambda ix: (round(float(xy[ix, 0].mean()), 1), round(float(xy[ix, 1].mean()), 1)))
    return out


def centre_line(xy, w):
    """the middle of a part's samples as up to LINE_PTS points, and its length along the street"""
    c, major, minor = axes(xy, w)
    t = (xy - c) @ major
    u = (xy - c) @ minor
    t0, t1 = float(t.min()), float(t.max())
    span = t1 - t0
    k = max(2, min(LINE_PTS, int(round(span / 50)) + 1))
    edges = np.linspace(t0, t1, k)
    pts = []
    for e in edges:
        near = np.abs(t - e) <= max(25.0, span / (2 * (k - 1)) if k > 1 else 25.0)
        off = float(np.average(u[near], weights=w[near])) if near.any() else 0.0
        pts.append(c + major * e + minor * off)
    return np.array(pts), span


def seg_dist(p, line):
    """metres from points p (n x 2) to a polyline (m x 2)"""
    best = np.full(len(p), np.inf)
    if len(line) == 1:
        return np.hypot(*(p - line[0]).T)
    for a, b in zip(line, line[1:]):
        ab = b - a
        L = float(ab @ ab)
        f = np.clip(((p - a) @ ab) / L, 0, 1) if L > 0 else np.zeros(len(p))
        q = a + f[:, None] * ab
        best = np.minimum(best, np.hypot(*(p - q).T))
    return best


class Grid:
    """nearest sample to a point, optionally on one street"""

    def __init__(self, xy, street, cell=60.0):
        self.xy, self.street, self.cell = xy, street, cell
        self.cells = defaultdict(list)
        for i, (x, y) in enumerate(xy):
            self.cells[(int(x // cell), int(y // cell))].append(i)

    def nearest(self, x, y, r, street=None):
        cx, cy, n = int(x // self.cell), int(y // self.cell), int(math.ceil(r / self.cell))
        best, bd = None, r
        for i in range(cx - n, cx + n + 1):
            for j in range(cy - n, cy + n + 1):
                for k in self.cells.get((i, j), ()):
                    if street is not None and self.street[k] != street:
                        continue
                    d = math.hypot(self.xy[k, 0] - x, self.xy[k, 1] - y)
                    if d < bd or (d == bd and best is not None and k < best):
                        best, bd = k, d
        return best


# ---- stretches and their shopfronts ----------------------------------------------------------------

def build_stretches(samples):
    """parts of named streets: [{street, idx (sample indices), line (local m), m}], and per-sample part"""
    arr = np.array([s[1:] for s in samples], dtype=float).reshape(-1, 6)
    street = np.array([s[0] for s in samples], dtype=np.int64)
    parts = []
    part_of = np.full(len(samples), -1, dtype=np.int64)
    for st in sorted(set(street.tolist())):
        ix = np.nonzero(street == st)[0]
        for sub in split_street(arr[ix, :2], arr[ix, 2]):
            gi = ix[sub]
            line, span = centre_line(arr[gi, :2], arr[gi, 2])
            part_of[gi] = len(parts)
            parts.append({"street": st, "idx": gi, "line": line, "m": span})
    return arr, street, parts, part_of


def assign(items, grid, part_of):
    """items: dicts with x, y, street (or -1); returns {part: [item, ...]}"""
    by = defaultdict(list)
    for it in items:
        k = None
        if it.get("street", -1) >= 0:
            k = grid.nearest(it["x"], it["y"], NAMED_SNAP_M, street=it["street"])
        if k is None:
            k = grid.nearest(it["x"], it["y"], ANY_SNAP_M)
        if k is not None:
            by[int(part_of[k])].append(it)
    return by


def raw_profile(part, arr, shops, heat_at, exits_xy, exclude=frozenset(), around=None):
    """the compared features of one stretch, before standardising (None where the records have nothing)"""
    shops = [s for s in shops if s.get("brand") not in exclude]
    n = len(shops)
    mixed = shops if around is None else [s for s in around if s.get("brand") not in exclude]
    w = arr[part["idx"], 2]
    v = {}
    for key, col in (("fl", 3), ("fe", 4), ("fw", 5)):
        v[key] = F.wmedian(list(zip(arr[part["idx"], col].tolist(), w.tolist())))
    v["dens"] = n / max(part["m"], MIN_LEN_M) * 100
    cnt = Counter(s["mix"] for s in mixed)
    v["r"] = sum(c for k, c in cnt.items() if k == "r" or k.startswith("cu:"))
    for key in MIX[1:]:
        v[key] = cnt.get(key, 0)
    life = [h for h in (heat_at(x, y) for x, y in part["line"]) if h is not None]
    v["life"] = sum(life) / len(life) if life else None
    rents = sorted(s["rent"] for s in shops if s.get("rent"))
    v["rent"] = rents[(len(rents) - 1) // 2] if rents else None
    if len(exits_xy):
        v["mtr"] = float(min(seg_dist(exits_xy, part["line"]).min(), 5000.0))
    else:
        v["mtr"] = None
    v["chain"] = sum(1 for s in mixed if s.get("chain"))
    v["n"] = n
    v["na"] = len(mixed)
    return v


def compared(v):
    """the value each feature is compared on"""
    n = max(v.get("na", v["n"]), 1)
    out = []
    for k in KEYS:
        x = v[k]
        if x is None:
            out.append(np.nan)
        elif k in ("fl", "fe", "fw"):
            out.append(math.log(max(x, 0.05)))
        elif k == "dens":
            out.append(math.log1p(x))
        elif k in MIX or k == "chain":
            out.append(math.sqrt(min(x, n) / n))
        elif k == "rent":
            out.append(math.log(max(x, 1)))
        elif k == "mtr":
            out.append(math.log(50 + x))
        else:
            out.append(float(x))
    return out


def standardise(X):
    Z = np.empty_like(X)
    for j in range(X.shape[1]):
        col = X[:, j]
        ok = ~np.isnan(col)
        med = float(np.median(col[ok])) if ok.any() else 0.0
        mad = float(np.median(np.abs(col[ok] - med))) * 1.4826 if ok.any() else 0.0
        sc = mad if mad > 1e-9 else (float(col[ok].std()) if ok.sum() > 1 else 0.0)
        Z[:, j] = np.clip((col - med) / (sc if sc > 1e-9 else 1.0), -4, 4)
    return Z


def weights(keys=KEYS, groups=GROUP_W):
    size = Counter(GROUP[k] for k in keys)
    return np.array([groups.get(GROUP[k], 0.0) / size[GROUP[k]] for k in keys])


def distances(Z, rows, w):
    """weighted RMS of z differences between Z[rows] and every stretch, over features both have"""
    A = Z[rows][:, None, :]
    D = A - Z[None, :, :]
    ok = ~np.isnan(D)
    W = np.where(ok, w, 0.0)
    num = np.where(ok, D * D, 0.0) * W
    den = W.sum(-1)
    with np.errstate(invalid="ignore", divide="ignore"):
        return np.sqrt(num.sum(-1) / den)


def apart(lines, centres, i, cand=None):
    """mask of stretches at least APART_M from stretch i (closest points of their lines)"""
    d = np.hypot(*(centres - centres[i]).T)
    mask = d >= APART_M
    close = np.nonzero((d < APART_M + 400))[0]
    for j in close:
        if j == i:
            mask[j] = False
            continue
        mask[j] = seg_dist(lines[j], lines[i]).min() >= APART_M
    return mask


def explain(za, zb, va, vb):
    """(alike keys, differ keys) for a pair, as indices into KEYS"""
    alike, differ = [], []
    used_a, used_d = Counter(), Counter()
    diffs = []
    for j, k in enumerate(KEYS):
        if np.isnan(za[j]) or np.isnan(zb[j]):
            continue
        diffs.append((abs(za[j] - zb[j]), j, k))
    for d, j, k in sorted(diffs):
        g = GROUP[k]
        if d >= ALIKE_MAX_Z or len(alike) >= 3 or used_a[g] >= PER_GROUP.get(g, 1):
            continue
        if g == "mix" and not (va[k] >= 2 and vb[k] >= 2 and za[j] > 0 and zb[j] > 0):
            continue
        if k == "chain" and not (va[k] and vb[k]):
            continue
        alike.append(j)
        used_a[g] += 1
    for d, j, k in sorted(diffs, key=lambda x: (-x[0], x[1])):
        g = GROUP[k]
        if d <= DIFFER_MIN_Z or len(differ) >= 2 or used_d[g] >= PER_GROUP.get(g, 1):
            continue
        if g == "mix" and max(va[k], vb[k]) < 2:
            continue
        differ.append(j)
        used_d[g] += 1
    return alike, differ


def neighbours(Z, w, lines, centres, streets, block=256):
    """per stretch: up to K (index, alike, differ) nearest, apart and one per street"""
    n = len(Z)
    out = []
    for b0 in range(0, n, block):
        rows = np.arange(b0, min(n, b0 + block))
        D = distances(Z, rows, w)
        for r, i in enumerate(rows):
            mask = apart(lines, centres, i)
            d = np.where(mask & ~np.isnan(D[r]), D[r], np.inf)
            order = np.lexsort((np.arange(n), np.round(d, 9)))
            picked, seen = [], set()
            for j in order:
                if not np.isfinite(d[j]) or len(picked) >= K:
                    break
                if streets[j] in seen:
                    continue
                seen.add(streets[j])
                picked.append(int(j))
            out.append(picked)
    return out


# ---- inputs ----------------------------------------------------------------------------------------

def heat_reader(grid):
    at = {k: j for j, k in enumerate(grid["i"])}

    def heat_at(x, y):
        lon, lat = x / F.MX + F.LON0, y / F.MY + F.LAT0
        mx = 6378137 * math.radians(lon)
        my = 6378137 * math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))
        col = math.floor((mx - grid["x0"]) / grid["cell"])
        row = math.floor((grid["y1"] - my) / grid["cell"])
        j = at.get(row * grid["stride"] + col)
        return None if j is None or grid["v"][j] is None else grid["v"][j]
    return heat_at


def shop_items(units, foot_units, unit_rent, places, retail, chain_brands):
    """shopfronts as dicts with x, y, street, mix, chain, brand, rent; and retail chain branches"""
    items = []
    for f in sorted(units["features"], key=lambda f: f["properties"]["id"]):
        p = f["properties"]
        if not p.get("sl") or not p.get("l", "0").endswith("1"):
            continue
        x, y = F.local(*f["geometry"]["coordinates"][:2])
        fu = foot_units.get(str(p["id"]))
        g = CUISINE_GROUP.get(p.get("cu") or "")
        b = p.get("b")
        items.append({"x": x, "y": y, "street": fu[8] if fu else -1, "mix": f"cu:{g}" if g else "r",
                      "chain": b in chain_brands, "brand": b if b in chain_brands else None,
                      "rent": unit_rent.get(p["id"]), "d": p.get("d")})
    for cat in sorted(places):
        for f in places[cat]["features"]:
            p = f["properties"]
            if cat == "food_shop" and p.get("k") not in FOOD_SHOP_KINDS:
                continue
            x, y = F.local(*f["geometry"]["coordinates"][:2])
            items.append({"x": x, "y": y, "street": -1, "mix": PLACE_KEY[cat], "chain": False, "brand": None})
    branches = []
    for b in sorted(retail["brands"], key=lambda b: b["k"]):
        for br in b["branches"]:
            x, y = F.local(br["lon"], br["lat"])
            branches.append({"x": x, "y": y, "street": -1, "brand": b["en"]})
    return items, branches


def attach_branches(by, branches, grid, part_of):
    """mark retail chain branches: the nearest unmarked non-restaurant shopfront of the stretch,
    or count it on its own when none is left"""
    for part, brs in sorted(assign(branches, grid, part_of).items()):
        shops = by.get(part, [])
        for br in brs:
            free = [s for s in shops if not s["chain"] and not s["mix"].startswith(("cu:", "r"))]
            if free:
                s = min(free, key=lambda s: (s["x"] - br["x"]) ** 2 + (s["y"] - br["y"]) ** 2)
                s["chain"], s["brand"] = True, br["brand"]
            # a branch with no matching place is left out rather than counted twice


# ---- build -----------------------------------------------------------------------------------------

def build(samples, street_names, items, branches, heat_at, exits, check=False, log=print):
    arr, street, parts, part_of = build_stretches(samples)
    grid = Grid(arr[:, :2], street)
    by = assign(items, grid, part_of)
    attach_branches(by, branches, grid, part_of)
    keep = [i for i in range(len(parts)) if len(by.get(i, ())) >= MIN_SHOPS]
    exits_xy = np.array([F.local(*e) for e in exits], dtype=float).reshape(-1, 2)
    S = [parts[i] for i in keep]
    shops = [by[i] for i in keep]
    vals = [raw_profile(p, arr, sh, heat_at, exits_xy) for p, sh in zip(S, shops)]
    X = np.array([compared(v) for v in vals], dtype=float).reshape(-1, len(KEYS))
    Z = standardise(X)
    w = weights()
    lines = [p["line"] for p in S]
    centres = np.array([l.mean(0) for l in lines]).reshape(-1, 2)
    st_ids = [p["street"] for p in S]
    near = neighbours(Z, w, lines, centres, st_ids)

    dist_of = sorted((it["x"], it["y"], it["d"]) for it in items if it.get("d"))
    names, name_ix = [], {}
    rows, nrows = [], []
    for i, (p, v, sh) in enumerate(zip(S, vals, shops)):
        en = street_names[p["street"]]["en"]
        nm = (en.title() if en.isupper() else en, street_names[p["street"]]["tc"])
        if nm not in name_ix:
            name_ix[nm] = len(names)
            names.append(list(nm))
        c = centres[i]
        ds = Counter(s["d"] for s in sh if s.get("d"))
        if ds:
            top = ds.most_common()
            d = sorted(k for k, cn in top if cn == top[0][1])[0]
        else:  # no restaurant on it: the district of the nearest restaurant
            d = min(dist_of, key=lambda q: ((q[0] - c[0]) ** 2 + (q[1] - c[1]) ** 2, q[2]))[2] if dist_of else ""
        lon, lat = c[0] / F.MX + F.LON0, c[1] / F.MY + F.LAT0
        rel = [int(round(q)) for pt in lines[i] for q in (pt - c)]
        rows.append([name_ix[nm], d, round(lon, 5), round(lat, 5), int(round(p["m"])), v["n"], rel,
                     [shown(k, v[k]) for k in KEYS]])
    for i, js in enumerate(near):
        out = []
        for j in js:
            a, dif = explain(Z[i], Z[j], vals[i], vals[j])
            out.append([j, a, dif])
        nrows.append(out)
    doc = {"keys": KEYS, "names": names, "s": rows, "near": nrows}
    report = {"stretches": len(S), "parts": len(parts), "shops": sum(len(s) for s in shops)}
    if check:
        report["check"] = validate(S, arr, shops, heat_at, exits_xy, lines, centres, log=log)
    return doc, report


def shown(k, x):
    """the value as published: footfall x100, density one decimal, life %, the rest whole numbers"""
    if x is None:
        return None
    if k in ("fl", "fe", "fw"):
        return int(round(x * 100))
    if k == "dens":
        return round(x, 1)
    if k == "life":
        return int(round(x * 100))
    return int(round(x))


# ---- validation ------------------------------------------------------------------------------------

def validate(S, arr, shops, heat_at, exits_xy, lines, centres, log=print):
    """held out by chain; see the module docstring. Per chain: the mean percentile of its other branch
    stretches among all stretches by distance (random: 50), and how much more often a branch stretch
    turns up among the 12 nearest than among all stretches (random: 1.0x)"""
    n = len(S)
    masks = {}
    per = []
    setups = (("model", weights()), ("foot", weights(groups={"foot": 1.0})))
    for brand in CHECK_RESTAURANTS + CHECK_RETAIL:
        has = [i for i in range(n) if any(s.get("brand") == brand for s in shops[i])]
        if len(has) < 5:
            continue
        vals = [raw_profile(p, arr, sh, heat_at, exits_xy, exclude={brand}) for p, sh in zip(S, shops)]
        Z = standardise(np.array([compared(v) for v in vals], dtype=float))
        hs = set(has)
        row = {"brand": brand, "stretches": len(has)}
        for name, w in setups:
            D = distances(Z, np.array(has), w)
            pcts, top_share, base = [], [], []
            for r, i in enumerate(has):
                if i not in masks:
                    masks[i] = apart(lines, centres, i)
                cand = np.nonzero(masks[i])[0]
                pos = np.array([int(j) in hs for j in cand])
                if not pos.any():
                    continue
                order = np.argsort(D[r, cand], kind="stable")
                rank = np.empty(len(cand))
                rank[order] = np.arange(len(cand))
                pcts += (rank[pos] / max(1, len(cand) - 1)).tolist()
                top_share.append(float(pos[order[:K]].mean()))
                base.append(float(pos.mean()))
            row[name] = round(100 * float(np.mean(pcts)), 1)
            row[name + "_lift"] = round(float(np.mean(top_share)) / float(np.mean(base)), 2)
            if name == "model":
                row["pairs"] = len(pcts)
        per.append(row)
    mean = lambda k: round(float(np.mean([r[k] for r in per])), 2 if k.endswith("lift") else 1)
    held = held_out_groups(S, arr, shops, heat_at, exits_xy, lines, centres, masks)
    out = {"stretches": n, "chains": len(per), "branch_stretches": sum(r["stretches"] for r in per),
           "pairs": sum(r["pairs"] for r in per), "pct": mean("model"), "pct_foot": mean("foot"),
           "lift": mean("model_lift"), "lift_foot": mean("foot_lift"), "per": per, "held_out": held}
    log(json.dumps(out, ensure_ascii=False, indent=1))
    return out


def spearman(a, b):
    ok = ~np.isnan(a) & ~np.isnan(b)
    ra = np.argsort(np.argsort(a[ok], kind="stable"), kind="stable")
    rb = np.argsort(np.argsort(b[ok], kind="stable"), kind="stable")
    return float(np.corrcoef(ra, rb)[0, 1])


def held_out_groups(S, arr, shops, heat_at, exits_xy, lines, centres, masks):
    """leave one group out of the distance; does the median of the 12 nearest stretches' values follow
    the stretch's own? Rank correlation, against the 12 nearest on the map (beyond 400 m) and 12 at random"""
    n = len(S)
    vals = [raw_profile(p, arr, sh, heat_at, exits_xy) for p, sh in zip(S, shops)]
    X = np.array([compared(v) for v in vals], dtype=float)
    Z = standardise(X)
    rng = np.random.default_rng(0)
    for i in range(n):
        if i not in masks:
            masks[i] = apart(lines, centres, i)
    out = {}
    for g in ("foot", "dens", "rent", "life", "mtr", "chain"):
        cols = [j for j, k in enumerate(KEYS) if GROUP[k] == g]
        own = X[:, cols].mean(1)
        D = distances(Z, np.arange(n), weights(groups={**GROUP_W, g: 0.0}))
        model, geo, rand = [], [], []
        for i in range(n):
            cand = np.nonzero(masks[i])[0]
            cand = cand[~np.isnan(own[cand])]
            model.append(np.median(own[cand[np.argsort(D[i, cand], kind="stable")[:K]]]))
            gd = np.hypot(*(centres[cand] - centres[i]).T)
            geo.append(np.median(own[cand[np.argsort(gd, kind="stable")[:K]]]))
            rand.append(np.median(own[rng.choice(cand, K, replace=False)]))
        out[g] = {"model": round(spearman(own, np.array(model)), 2), "nearby": round(spearman(own, np.array(geo)), 2),
                  "random": round(spearman(own, np.array(rand)), 2)}
    return out


# ---- files -----------------------------------------------------------------------------------------

def load_inputs(data=DATA):
    meta = json.load(open(data / "footfall" / "meta.json"))
    z = meta["detail"]["z"]
    samples = []
    for key in meta["detail"]["tiles"]:
        samples += tile_samples((data / "footfall" / f"z{z}" / f"{key}.bin").read_bytes())
    street_names = json.load(open(data / "footfall" / "streets.json"))["streets"]
    units = json.load(open(data / "units.geojson"))
    foot_units = json.load(open(data / "footfall" / "units.json"))["units"]
    unit_rent = {}
    for f in units["features"]:
        uid = f["properties"]["id"]
        p = data / "units" / f"{uid}.json"
        if not f["properties"].get("sl") or not p.exists():
            continue
        r = json.load(open(p)).get("rent") or {}
        if r.get("level") == "street" and (r.get("leases") or {}).get("psf"):
            unit_rent[uid] = r["leases"]["psf"]
    places = {c: json.load(open(data / "places" / f"{c}.geojson")) for c in PLACE_KEY}
    retail = json.load(open(data / "retail_brands.json"))
    brands = json.load(open(data / "brands.json"))
    chain_brands = {b["k"] for b in brands["brands"] if b.get("now", 0) >= brands.get("min_branches", 3)}
    items, branches = shop_items(units, foot_units, unit_rent, places, retail, chain_brands)
    heat_at = heat_reader(json.load(open(data / "heat" / "grid.json")))
    fac = json.load(open(data / "facilities.geojson"))
    exits = sorted(tuple(f["geometry"]["coordinates"][:2]) for f in fac["features"] if f["properties"].get("k") == "mtr")
    return {"samples": samples, "street_names": street_names, "items": items, "branches": branches,
            "heat_at": heat_at, "exits": exits, "generated": meta.get("generated", "")}


def write(doc, out=OUT):
    out.mkdir(parents=True, exist_ok=True)
    body = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode()
    (out / "streets.json").write_bytes(body)
    return len(body)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--check", action="store_true", help="print the held-out validation")
    args = ap.parse_args(argv)
    if not (DATA / "footfall" / "meta.json").exists():
        print("similar: skipped, run footfall.py first", file=sys.stderr)
        return 0
    inp = load_inputs()
    doc, report = build(inp["samples"], inp["street_names"], inp["items"], inp["branches"], inp["heat_at"],
                        inp["exits"], check=args.check)
    doc = {"generated": inp["generated"], **doc}
    size = write(doc)
    print(f"similar: {report['stretches']} stretches of {report['parts']} parts, {report['shops']} shopfronts; "
          f"streets.json {size / 1e6:.2f} MB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
