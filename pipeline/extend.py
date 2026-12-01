"""Add a further FEHD restaurant licence list to the published shopfront files.

    python pipeline/extend.py --check                      # rebuild the published histories, report differences
    python pipeline/extend.py --add EN.xml TC.xml          # take the list in as a snapshot, update web/public/data

Why this exists: the shopfront pipeline (ingest.py -> units.py -> histories.py -> export.py, then
facilities.py, heat.py, rents.py) builds web/public/data from scratch, and its address-to-unit step
(units.py build, with the Address Lookup Service cache and fan-out positions), its OpenRice input and
the rent collector's output are not all on every machine. This step keeps what was published
(unit ids, positions, rents, OpenRice matches, MTR distances) and reruns only the licence part:

  1. The new list is checked like any archive file (gate0.validate, and no more than an 8% drop in
     rows) and copied into data/raw/<lang>/ with a row in data/snapshots.csv.
  2. ingest.build_spans reads every good file in data/raw, the new one last, so each licence's spans
     are exactly what ingest.py would make.
  3. Every licence already on the map stays at its unit. A licence not on the map joins a unit when
     its English address is one already filed at that unit, else when hkaddress.relation says it is
     the same premises (same building key and shop, or same floor with no shop) as an address at a
     unit within MATCH_RADIUS metres of FEHD's own position for it, in the same FEHD district, and
     the shop numbers do not contradict it (shops_disagree). Otherwise it becomes a new unit at FEHD's position, keyed and parsed as units.py would
     (units.parse floors and shops, FEHD|lat,lon building key), with any other unmapped licence at
     the same written address.
  4. histories.build_licences and histories.unit_record rebuild every unit's record, so the link
     rules, store changes (histories.succession_changes) and gaps are histories.py's own.
  5. export.listed_flags / change_digits / last_sign rebuild the slim properties. Cuisine and price
     stay as published while the sign listed now is unchanged; a unit whose sign listed now changes
     loses its OpenRice match (that matched the old sign) and gets cuisine.py's guess from the new
     name, else "unknown"; price is "No data" (-1). New units get `mtr`/`mtrx` from
     facilities.geojson as facilities.py computes them, and no rent.

Then run heat.py (it reads the unit files) and derive.py. `--check` rebuilds the histories from the files already published and compares
them with web/public/data/units/<id>.json; run it before `--add` to see the rebuild is faithful.
"""
import argparse
import csv
import json
import re
import shutil
import sys
from collections import Counter, defaultdict
from pathlib import Path

import gate0
import histories as H
import hkaddress
from export import change_digits, last_sign, listed_flags
from ingest import ROOT, build_spans

DATA = ROOT / "web" / "public" / "data"
SNAPSHOTS = ROOT / "data" / "snapshots.csv"
MATCH_RADIUS = 150  # metres between FEHD's position for a licence and a unit it may join
DETAIL_KEYS = ("unit_id", "resolution", "lat", "lon", "dist", "floors", "shops", "street_level", "address_en",
               "address_tc", "store_changes", "shared", "changes", "change_years", "listed_now",
               "previously_licensed_none_now", "current_listed_since", "lic_type_now", "lic_types_ever",
               "outside_seating_ever", "unlisted_gaps", "sign_histories", "first_file", "latest_file")


# ---------------------------------------------------------------- inputs

def good_snaps(lang):
    rows = list(csv.DictReader(open(SNAPSHOTS)))
    return sorted(r["snap"] for r in rows if r["lang"] == lang and r["status"] == "good")


def register(paths, stamp=None):
    """Validate the new list (EN, TC), copy it into data/raw and add it to data/snapshots.csv.

    Returns the snapshot name. A list already registered is left as it is."""
    rows = list(csv.DictReader(open(SNAPSHOTS)))
    stamp = stamp or Path(paths["en"]).stem
    for lang, src in paths.items():
        n, reason = gate0.validate(src)
        prev = [int(r["rows"]) for r in rows if r["lang"] == lang and r["status"] == "good"
                and r["snap"] < stamp]
        if reason is None and prev and n < prev[-1] * 0.92:
            reason = f"row count fell {prev[-1]} -> {n} (more than 8%)"
        if reason:
            raise SystemExit(f"{src}: {reason}")
        dest = gate0.RAW / lang / f"{stamp}.xml"
        if not dest.exists():
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(src, dest)
        if not any(r["lang"] == lang and r["snap"] == stamp for r in rows):
            rows.append({"lang": lang, "snap": stamp, "rows": str(n), "status": "good", "reason": ""})
    rows.sort(key=lambda r: (["en", "tc"].index(r["lang"]), r["snap"]))
    with open(SNAPSHOTS, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["lang", "snap", "rows", "status", "reason"])
        w.writeheader()
        w.writerows(rows)
    return stamp


def load_published():
    gj = json.load(open(DATA / "units.geojson"))
    props = {f["properties"]["id"]: f["properties"] for f in gj["features"]}
    details = {i: json.load(open(DATA / "units" / f"{i}.json")) for i in props}
    return gj, props, details


def licence_units(details):
    """licence number -> unit id, for every licence on the map"""
    out = {}
    for i, d in details.items():
        for h in d["sign_histories"]:
            for l in h["licences"]:
                out[l["licno"]] = i
    return out


def read_spans(snaps_en, snaps_tc):
    en = build_spans("en", snaps_en)
    tc = defaultdict(list)
    for s in build_spans("tc", snaps_tc):
        tc[s["licno"]].append((s["first_snap"][:8], s["last_snap"][:8], s["sign"], s["address"]))
    return en, tc


def span_row(s, unit):
    return (s["licno"], s["type"], s["dist"], s["sign"], s["address"], s["info"], s["first_snap"],
            s["last_snap"], s["first_snap_not_matching"], s["expdate_at_last"], s["n_snaps"], unit)


def unit_row(d):
    """the units-table row histories.unit_record wants, from a published unit file"""
    return {"unit_id": d["unit_id"], "resolution": d["resolution"], "lat": d["lat"], "lon": d["lon"],
            "geocode_score": None, "dist": d["dist"], "floors": json.dumps(d["floors"]),
            "shops": json.dumps(d["shops"])}


# ---------------------------------------------------------------- placing licences not on the map

def dist_m(lat1, lon1, lat2, lon2):
    import math
    k = 111320.0
    return math.hypot((lat1 - lat2) * k, (lon1 - lon2) * k * math.cos(math.radians((lat1 + lat2) / 2)))


class Placer:
    """Finds the published unit a licence's address belongs to."""

    def __init__(self, details):
        self.details = details
        # an English address -> unit, from licences filed under one address only (exact);
        # an address seen only on licences with several addresses is the fallback
        single, multi = {}, defaultdict(Counter)
        for i, d in details.items():
            for h in d["sign_histories"]:
                for l in h["licences"]:
                    addrs = [a["en"] for a in l["addresses"]]
                    for a in addrs:
                        if len(addrs) == 1:
                            single.setdefault(a, set()).add(i)
                        else:
                            multi[a][i] += 1
        self.by_address = {a: min(us) for a, us in single.items() if len(us) == 1}
        for a, c in multi.items():
            if a not in self.by_address and a not in single:
                self.by_address[a] = sorted(c.items(), key=lambda kv: (-kv[1], kv[0]))[0][0]
        self.parsed = {}  # unit id -> [(address en, parsed)]
        self.grid = defaultdict(list)
        for i, d in details.items():
            seen = set()
            for h in d["sign_histories"]:
                for l in h["licences"]:
                    for a in l["addresses"]:
                        if a["en"] not in seen:
                            seen.add(a["en"])
                            self.parsed.setdefault(i, []).append((a["en"], hkaddress.parse(a["en"], a["tc"] or "")))
            self.grid[self.cell(d["lat"], d["lon"])].append(i)

    @staticmethod
    def cell(lat, lon):
        return (int(lat / 0.002), int(lon / 0.002))

    def near(self, lat, lon, radius):
        cy, cx = self.cell(lat, lon)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                for i in self.grid.get((cy + dy, cx + dx), ()):
                    d = self.details[i]
                    m = dist_m(lat, lon, d["lat"], d["lon"])
                    if m <= radius:
                        yield i, m

    def place(self, address_en, address_tc, dist, lat, lon):
        """(unit id, how) or (None, why not)"""
        if address_en in self.by_address:
            return self.by_address[address_en], "same_address"
        if lat is None:
            return None, "no_position"
        mine = hkaddress.parse(address_en, address_tc or "")
        best = []
        for i, m in self.near(lat, lon, MATCH_RADIUS):
            if self.details[i]["dist"] != dist:
                continue
            for text, p in self.parsed.get(i, ()):
                if hkaddress.relation(mine, p) == "premises" and not shops_disagree(address_en, mine, text, p):
                    exact = bool(mine["shops"]) and mine["shops"] == p["shops"]
                    best.append((not exact, m, i))
                    break
        if not best:
            return None, "no_premises_match"
        best.sort()
        return best[0][2], "same_premises"


SHOP_WORD = re.compile(r"\b(?:SHOPS?|UNITS?|STALLS?|KIOSKS?|ROOMS?|RMS?|FLATS?|CUBICLES?)\b")


def shops_disagree(a_text, a, b_text, b):
    """Cases where hkaddress.relation() says "premises" but the shop numbers do not support it:
    - one side names a shop that hkaddress cannot read ("UNIT 7TL030" gives no shop), so two
      shops on one floor would count as one;
    - the only shared identifier is a letter ("PORTION A OF UNIT 126" and "PORTION A OF SHOP 143")
      while both sides also give numbered shops that differ."""
    if any(not p["shops"] and SHOP_WORD.search(t.upper()) for t, p in ((a_text, a), (b_text, b))):
        return True
    numbered = lambda ids: {x for x in ids if re.search(r"\d", x)}
    na, nb = numbered(a["shops"]), numbered(b["shops"])
    return bool(na and nb and not (na & nb))


def new_unit(address_en, dist, lat, lon):
    """A unit row for a licence that matches no published unit, keyed as units.py keys one placed by
    FEHD's position (building FEHD|lat,lon, then floors and shops from units.parse)."""
    from units import parse
    r = parse(address_en)
    bkey = f"FEHD|{lat:.5f},{lon:.5f}"
    floors = r["floors"]
    return {"unit_id": f"{bkey}|{'+'.join(floors) or '-'}|{'+'.join(r['shops']) or '-'}",
            "resolution": "building_only" if r["portion"] else "resolved",
            "lat": lat, "lon": lon, "geocode_score": None, "dist": dist,
            "floors": json.dumps(floors), "shops": json.dumps(r["shops"])}


# ---------------------------------------------------------------- rebuild

def rebuild(details, en_spans, tc, snaps_en, extra_units=None, extra_map=None):
    """unit id -> record as histories.unit_record writes it, for every published unit plus extra_units.

    extra_map: licence -> unit id for licences not on the map."""
    lic_unit = licence_units(details)
    lic_unit.update(extra_map or {})
    rows = [span_row(s, lic_unit[s["licno"]]) for s in en_spans if s["licno"] in lic_unit]
    rows.sort(key=lambda r: (r[0], r[6]))
    nxt = {s: snaps_en[i + 1] if i + 1 < len(snaps_en) else None for i, s in enumerate(snaps_en)}
    per_unit = H.build_licences(rows, tc)
    units = {i: unit_row(d) for i, d in details.items()}
    units.update(extra_units or {})
    return {i: H.unit_record(units[i], lics, snaps_en[0], snaps_en[-1], nxt) for i, lics in per_unit.items()}


def differences(details, recs):
    out = Counter()
    examples = defaultdict(list)
    for i, d in details.items():
        r = recs.get(i)
        if r is None:
            out["unit has no licence after rebuild"] += 1
            examples["unit has no licence after rebuild"].append(i)
            continue
        for k in DETAIL_KEYS:
            if k in ("lat", "lon"):
                continue
            if json.dumps(d.get(k), sort_keys=True) != json.dumps(r.get(k), sort_keys=True):
                out[k] += 1
                if len(examples[k]) < 5:
                    examples[k].append(i)
    return out, examples


# ---------------------------------------------------------------- export-side properties

def guess_cuisine(rec, manual):
    """cuisine.py's label for the sign listed now: the hand list first, then its keyword rules."""
    import cuisine
    names = cuisine.current_names(rec)
    if not names:
        return ""
    key = " · ".join(dict.fromkeys(n for n in names if n))
    return manual.get(key) or cuisine.classify(names) or "unknown"


def slim_props(i, rec, old, latest, cu, pr):
    """units.geojson properties as export.py writes them; mtr/mtrx/b/st are carried or added later"""
    p = {
        "id": i,
        "en": rec["address_en"],
        "tc": rec["address_tc"] or "",
        "s": last_sign(rec),
        "chg": rec["store_changes"],
        "c": change_digits(rec),
        "l": listed_flags(rec, latest),
        "res": "b" if rec["resolution"] != "resolved" or rec["shared"] else "r",
        "t": rec["lic_type_now"] or (rec["lic_types_ever"][-1] if rec["lic_types_ever"] else ""),
        "rr": 1 if rec["lic_types_ever"] == ["RR"] else 0,
        "seat": 1 if rec["outside_seating_ever"] else 0,
        "sl": 1 if rec["street_level"] else 0,
        "d": rec["dist"],
        "cu": cu,
        "pr": pr,
    }
    for k in ("mtr", "mtrx", "st", "b"):
        if old and k in old:
            p[k] = old[k]
    return p


def nearest_exit(lon, lat, exits):
    from facilities import dist_m as fdist
    d, props = min(((fdist([lon, lat], e), p) for e, p in exits), key=lambda x: x[0])
    return int(round(d)), f"{props['st']} {props['en']}"


def renewal_lag(en_spans):
    """ingest.py's renewal_lag table from the English spans: months missing -> licences"""
    by_lic = defaultdict(list)
    for s in en_spans:
        by_lic[s["licno"]].append(s)
    c = Counter()
    for spans in by_lic.values():
        spans.sort(key=lambda s: s["first_snap"])
        for a, b in zip(spans, spans[1:]):
            miss, back = a["first_snap_not_matching"], b["first_snap"]
            if miss and miss < back:
                m = (H.day(back) - H.day(miss)).days / 30.4
                c[int(m + 0.5)] += 1  # DuckDB's round(): halves away from zero
    months = sorted(c)
    return {"months": months, "n": [c[m] for m in months]}


def fehd_positions():
    """licence -> (lat, lon), FEHD's own map position (the file units.py reads)"""
    from units import FEHD_POSITIONS
    if not FEHD_POSITIONS.exists():
        return {}
    return {k: tuple(v) for k, v in json.load(open(FEHD_POSITIONS)).get("restaurant", {}).items()}


def spread(lat, lon, taken):
    """Where a new unit's pin goes: FEHD's point when no pin is within 2 m of it, else the first
    free place on units.py's sunflower around that point (units.fan), so every pin can be clicked.
    taken: (lat, lon) of the pins already nearby, published and new."""
    from units import fan
    free = lambda la, lo: all(dist_m(la, lo, a, b) >= 2 for a, b in taken)
    if free(lat, lon):
        return lat, lon
    i = 0
    while not free(*fan(lat, lon, i, i + 2)):
        i += 1
    return fan(lat, lon, i, i + 2)


def place_new(details, en_spans, tc, stamp, positions):
    """Licences listed in `stamp` and not on the map -> (licence -> unit id, new unit rows, log)."""
    on_map = licence_units(details)
    last = {}
    for s in en_spans:
        if s["licno"] not in on_map and (s["licno"] not in last or s["first_snap"] > last[s["licno"]]["first_snap"]):
            last[s["licno"]] = s
    todo = sorted(l for l, s in last.items() if s["last_snap"] == stamp)
    placer = Placer(details)
    assign, log, new_rows = {}, [], {}
    by_key = {}
    next_id = max(details) + 1
    for licno in todo:
        s = last[licno]
        tca = next((a for a0, b0, _, a in tc.get(licno, []) if a0 <= stamp[:8] <= b0), "")
        pos = positions.get(licno)
        uid, how = placer.place(s["address"], tca, s["dist"], *(pos or (None, None)))
        if uid is None:
            if not pos:
                log.append((licno, "not_placed", None, s["address"]))
                continue
            row = new_unit(s["address"], s["dist"], *pos)
            if row["unit_id"] in by_key:
                uid, how = by_key[row["unit_id"]], "new_unit_shared"
            else:
                uid, how = next_id, "new_unit"
                next_id += 1
                # every pin the spiral could reach (it grows past 15 m in a crowded building)
                taken = [(details[i]["lat"], details[i]["lon"]) for i, _ in placer.near(*pos, 60)]
                taken += [(r["lat"], r["lon"]) for r in new_rows.values() if dist_m(*pos, r["lat"], r["lon"]) < 60]
                row["lat"], row["lon"] = spread(row["lat"], row["lon"], taken)
                by_key[row["unit_id"]] = uid
                new_rows[uid] = row
        assign[licno] = uid
        log.append((licno, how, uid, s["address"]))
    # older licences off the map filed at exactly a new unit's address join it, as units.py would
    new_addr = {last[l]["address"]: u for l, u in assign.items() if u in new_rows}
    for licno, s in last.items():
        if licno not in assign and s["address"] in new_addr:
            assign[licno] = new_addr[s["address"]]
            log.append((licno, "older_licence_same_address", assign[licno], s["address"]))
    return assign, new_rows, log


def add(args, gj, props, details, meta):
    stamp = register({"en": args.add[0], "tc": args.add[1]})
    snaps_en, snaps_tc = good_snaps("en"), good_snaps("tc")
    if snaps_en[-1] != stamp or snaps_tc[-1] != stamp:
        raise SystemExit(f"{stamp} is not the latest good file in data/snapshots.csv")
    latest = H.day(stamp)
    en, tc = read_spans(snaps_en, snaps_tc)
    assign, new_rows, log = place_new(details, en, tc, stamp, fehd_positions())
    recs = rebuild(details, en, tc, snaps_en, new_rows, assign)
    lost = [i for i in details if i not in recs]
    if lost:
        raise SystemExit(f"units left with no licence after the rebuild: {lost[:10]}")

    manual_path = ROOT / "data" / "cuisine_manual.json"
    manual = json.load(open(manual_path)) if manual_path.exists() else {}
    import cuisine
    facilities = json.load(open(DATA / "facilities.geojson"))
    exits = [(f["geometry"]["coordinates"], f["properties"]) for f in facilities["features"]
             if f["properties"]["k"] == "mtr"]
    old_coords = {f["properties"]["id"]: f["geometry"]["coordinates"] for f in gj["features"]}
    features, search, stats = [], [], Counter()
    (DATA / "units").mkdir(exist_ok=True)
    for i in sorted(recs):
        rec, old, oldp = recs[i], details.get(i), props.get(i)
        if not rec["listed_now"]:
            cu, pr, openrice = "", -1, None
        elif old and old["listed_now"] and cuisine.current_names(old) == cuisine.current_names(rec):
            cu, pr, openrice = oldp["cu"], oldp["pr"], old.get("openrice")
        else:
            cu, pr, openrice = guess_cuisine(rec, manual), -1, None
            stats["cuisine guessed again (sign listed now changed or new)"] += 1
        p = slim_props(i, rec, oldp, latest, cu, pr)
        if oldp is None:
            p["mtr"], p["mtrx"] = nearest_exit(rec["lon"], rec["lat"], exits)
            coords = [round(rec["lon"], 6), round(rec["lat"], 6)]
        else:
            coords = old_coords[i]
        features.append({"type": "Feature", "id": i, "geometry": {"type": "Point", "coordinates": coords},
                         "properties": p})
        search.append(search_row(i, rec, coords))
        detail = {k: v for k, v in rec.items() if k != "geocode_score"}
        detail["id"] = i
        detail["cuisine"] = cu or None
        detail["openrice"] = openrice
        if old and "rent" in old:
            detail["rent"] = old["rent"]
        if detail != old:
            stats["unit files rewritten"] += 1
            with open(DATA / "units" / f"{i}.json", "w") as f:
                json.dump(detail, f, ensure_ascii=False, separators=(",", ":"))

    gj["features"] = features
    with open(DATA / "units.geojson", "w") as f:
        json.dump(gj, f, ensure_ascii=False, separators=(",", ":"))
    with open(DATA / "search.json", "w") as f:
        json.dump(search, f, ensure_ascii=False, separators=(",", ":"))

    rows = list(csv.DictReader(open(SNAPSHOTS)))
    new_street = sum(1 for i in new_rows if recs[i]["street_level"])
    meta.update({
        "latest_file": H.iso(stamp),
        "files_good": sum(r["status"] == "good" for r in rows),
        "files_quarantined": sum(r["status"] != "good" for r in rows),
        "units": len(features),
        "units_street_level": sum(f["properties"]["sl"] for f in features),
        # units new to the map: none was in the published histories, so each adds to both counts
        "street_units_total": meta["street_units_total"] + new_street,
        "street_units_mapped": meta["street_units_mapped"] + new_street,
        "units_resolved": sum(1 for f in features if f["properties"]["res"] == "r"),
        "renewal_lag": renewal_lag(en),
        "openrice_matched": sum(1 for f in features if f["properties"]["pr"] >= 0),
        "generated": H.iso(stamp),
    })
    json.dump(meta, open(DATA / "meta.json", "w"), ensure_ascii=False, indent=1)

    how = Counter(h for _, h, _, _ in log)
    print(f"{stamp}: {len(log)} licences not on the map placed: {dict(how)}")
    print(f"units {len(details)} -> {len(features)}; listed now "
          f"{sum(d['listed_now'] for d in details.values())} -> {sum(r['listed_now'] for r in recs.values())}; "
          f"store changes {sum(d['store_changes'] for d in details.values())} -> "
          f"{sum(r['store_changes'] for r in recs.values())}")
    print(dict(stats))
    with open(ROOT / "data" / f"extend_{stamp}.log", "w") as f:
        for row in log:
            f.write("\t".join(str(x) for x in row) + "\n")
    return 0


def search_row(i, rec, coords):
    """one search.json entry, as export.py writes it"""
    signs = sorted({n for h in rec["sign_histories"] for s in h["signs"] for n in (s["en"], s["tc"]) if n})
    return [i, rec["address_en"], rec["address_tc"] or "", " | ".join(signs), rec["store_changes"],
            coords[0], coords[1]]


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--add", nargs=2, metavar=("EN_XML", "TC_XML"))
    args = ap.parse_args(argv)
    if not args.check and not args.add:
        ap.error("--check or --add")

    gj, props, details = load_published()
    meta = json.load(open(DATA / "meta.json"))
    published_latest = meta["latest_file"]

    if args.check:
        snaps_en = [s for s in good_snaps("en") if H.iso(s) <= published_latest]
        snaps_tc = [s for s in good_snaps("tc") if H.iso(s) <= published_latest]
        en, tc = read_spans(snaps_en, snaps_tc)
        recs = rebuild(details, en, tc, snaps_en)
        diff, ex = differences(details, recs)
        print(f"{len(details)} published units rebuilt; fields that differ (units): {dict(diff) or 'none'}")
        for k, ids in ex.items():
            print(f"  {k}: e.g. units {ids}")
        lag_ok = renewal_lag(en) == meta.get("renewal_lag")
        print(f"renewal lag {'matches' if lag_ok else 'differs from'} meta.json")
        published = json.load(open(DATA / "search.json"))
        coords = {f["properties"]["id"]: f["geometry"]["coordinates"] for f in gj["features"]}
        mine = [search_row(i, recs[i], coords[i]) for i in sorted(recs)]
        search_ok = mine == published
        print(f"search.json {'matches' if search_ok else 'differs'}")
        return 0 if not diff and lag_ok and search_ok else 1
    return add(args, gj, props, details, meta)


if __name__ == "__main__":
    sys.exit(main())
