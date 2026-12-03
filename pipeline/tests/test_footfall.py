"""Checks for footfall.py, which turns the footfall model's outputs into the map's tiles and files.

    cd pipeline && python -m unittest discover tests

Everything runs on small hand-made segments, districts and shopfronts, never on the model's data.
"""
import json
import os
import subprocess
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import footfall as F  # noqa: E402

# a square district around the whole ytm box, and one around kc's
YTM_SQ = [[[[114.15, 22.29], [114.19, 22.29], [114.19, 22.33], [114.15, 22.33], [114.15, 22.29]]]]
KC_SQ = [[[[114.17, 22.29], [114.22, 22.29], [114.22, 22.35], [114.17, 22.35], [114.17, 22.29]]]]
DISTRICTS = {"Yau Tsim Mong": F.District(YTM_SQ), "Kowloon City": F.District(KC_SQ)}

LON, LAT = 114.1694, 22.3150  # on Nathan Road, Mong Kok
STEP = 0.0002  # about 20 m


def feature(i, coords, route=1, part=0, kind="footway", indoor=0, st=("Nathan Road", "彌敦道"), opp=None):
    return {"type": "Feature", "geometry": {"type": "LineString", "coordinates": coords},
            "properties": {"id": i, "route": route, "part": part, "kind": kind, "indoor": indoor,
                           "st_en": st[0], "st_tc": st[1], "m": 20, "opp": opp, "side": None}}


def street(n, lon=LON, lat=LAT, route=1, first_id=0, **kw):
    """n consecutive segments running north from (lon, lat)"""
    return [feature(first_id + k, [[lon, lat + k * STEP], [lon, lat + (k + 1) * STEP]], route=route, part=k, **kw)
            for k in range(n)]


def fused(ids, level=1.0, source="model+streetview", conf="medium"):
    return {i: (level, source, conf) for i in ids}


def drawn(feats, fz, flows=None, area="ytm", done=()):
    return F.drawn_segments(area, feats, fz, flows or {}, DISTRICTS, done)


def tiny_build(units=(), detail_z=13, overview_z=10):
    east = street(10, route=1, first_id=0, opp=None)
    west = street(10, lon=LON - 0.0002, route=2, first_id=100, st=("Nathan Road", "彌敦道"))
    lane = street(3, lon=LON + 0.002, route=3, first_id=200, st=("Quiet Lane", "靜巷"))
    for k, f in enumerate(east):
        f["properties"]["opp"] = 100 + k
    fz = {**fused(range(10), 3.5, conf="high"), **fused(range(100, 110), 2.4), **fused(range(200, 203), 0.3, "model", "low")}
    flows = {i: (100.0, 200.0, 300.0) for i in range(10)}
    segs = drawn(east + west + lane, fz, flows)
    unit_feats = {"type": "FeatureCollection", "features": [
        {"type": "Feature", "geometry": {"type": "Point", "coordinates": list(c)},
         "properties": {"id": i, "en": en, "tc": "", "d": "62"}} for i, c, en in units]}
    facilities = {"features": [{"type": "Feature", "geometry": {"type": "Point", "coordinates": [LON + 0.001, LAT]},
                                "properties": {"k": "mtr", "st": "Mong Kok", "en": "Exit E2"}}]}
    areas_doc = {"districts": [{"code": "61"}, {"code": "62"}], "stations": [{"id": 50, "en": "Mong Kok"}]}
    return F.assemble(segs, ["ytm"], unit_feats, facilities, areas_doc, detail_z, overview_z, "2026-12-01")


class Tiles(unittest.TestCase):

    def test_encode_decode_round_trip(self):
        lines = [{"conf": 2, "flags": 5, "level": 240, "lunch": 200, "eve": 260, "weekend": 260,
                  "street": 7, "id": 123456, "opp": 77, "pts": [(0, 0), (100, -200), (16383, 32000)]},
                 {"conf": 0, "flags": 0, "level": 65535, "lunch": 1, "eve": 2, "weekend": 3,
                  "street": F.NO_STREET, "id": 9, "opp": F.NO_LINE, "pts": [(-16384, 5), (7, 8)]}]
        buf = F.encode_tile(13, 6853, 3653, lines)
        self.assertEqual(len(buf), 24 + 2 * 28 + 5 * 4)
        t = F.decode_tile(buf)
        self.assertEqual((t["z"], t["x"], t["y"]), (13, 6853, 3653))
        for a, b in zip(lines, t["lines"]):
            for k in a:
                self.assertEqual(a[k], b[k], k)
        self.assertEqual(buf[:4], b"OWFF")

    def test_long_line_is_split_so_every_point_fits_its_tile(self):
        # a line across three tiles in 2 km steps at z13 (tiles are about 4.5 km)
        g = [F.grid_point(114.10 + k * 0.02, 22.30, 13) for k in range(8)]
        pieces = F.split_to_tiles(g)
        self.assertGreater(len(pieces), 1)
        for (tx, ty), pts in pieces:
            for x, y in pts:
                self.assertTrue(-32768 <= x <= 32767 and -32768 <= y <= 32767)
            self.assertTrue(0 <= pts[0][0] < F.EXTENT and 0 <= pts[0][1] < F.EXTENT)
        # consecutive pieces share their joining point
        for (t0, p0), (t1, p1) in zip(pieces, pieces[1:]):
            self.assertEqual((p0[-1][0] + t0[0] * F.EXTENT, p0[-1][1] + t0[1] * F.EXTENT),
                             (p1[0][0] + t1[0] * F.EXTENT, p1[0][1] + t1[1] * F.EXTENT))


class Ownership(unittest.TestCase):

    def test_first_area_in_order_owns_the_overlap(self):
        p = (114.180, 22.310)  # inside both the ytm and the kc box, and both square districts
        self.assertTrue(F.owns("ytm", *p, DISTRICTS))
        self.assertFalse(F.owns("kc", *p, DISTRICTS, [F.AREAS["ytm"][2]]))
        self.assertTrue(F.owns("kc", 114.200, 22.310, DISTRICTS, [F.AREAS["ytm"][2]]))

    def test_outside_the_district_is_not_owned(self):
        self.assertFalse(F.owns("kc", 114.2000, 22.3100, {"Kowloon City": F.District(YTM_SQ)}))

    def test_ytm_owns_its_whole_box_and_keeps_the_real_district(self):
        hung_hom = (114.1830, 22.3050)  # in ytm's box, in the Kowloon City square only
        d = {"Yau Tsim Mong": F.District([[[[114.15, 22.29], [114.18, 22.29], [114.18, 22.33], [114.15, 22.33],
                                             [114.15, 22.29]]]]), "Kowloon City": F.District(KC_SQ)}
        self.assertTrue(F.owns("ytm", *hung_hom, d))
        self.assertFalse(F.owns("kc", *hung_hom, d, [F.AREAS["ytm"][2]]))
        self.assertEqual(F.district_of("ytm", *hung_hom, d), "Kowloon City")
        self.assertEqual(F.district_of("ytm", 114.165, 22.31, d), "Yau Tsim Mong")
        self.assertEqual(F.district_of("kc", 114.165, 22.31, d), "Kowloon City")

    def test_district_holes_are_outside(self):
        holed = [[KC_SQ[0][0], [[114.19, 22.30], [114.20, 22.30], [114.20, 22.31], [114.19, 22.31], [114.19, 22.30]]]]
        d = {"Kowloon City": F.District(holed)}
        self.assertFalse(F.owns("kc", 114.195, 22.305, d))
        self.assertTrue(F.owns("kc", 114.205, 22.315, d))

    def test_indoor_crossings_and_unfused_segments_are_skipped(self):
        feats = street(6)
        feats[1]["properties"]["indoor"] = 1
        feats[2]["properties"]["kind"] = "crossing"
        feats[3]["properties"]["kind"] = "run_in"
        feats[4]["properties"]["kind"] = "footbridge"
        segs = drawn(feats, fused([0, 1, 2, 3, 4]))  # 5 is not in fused.csv
        self.assertEqual([s["id"] for s in segs], [0, 4])
        self.assertEqual(segs[1]["flags"], F.CHECKED | F.RAISED)

    def test_a_segment_is_owned_by_its_midpoint(self):
        # starts in ytm's box, ends well outside it: the midpoint decides
        f = feature(0, [[114.184, 22.31], [114.190, 22.31]])
        self.assertEqual(drawn([f], fused([0])), [])


class Chaining(unittest.TestCase):

    def test_consecutive_pieces_of_one_route_and_class_join(self):
        segs = drawn(street(5), fused(range(5), 1.0))
        lines = F.chain(segs)
        self.assertEqual(len(lines), 1)
        self.assertEqual(len(lines[0]["coords"]), 6)
        self.assertAlmostEqual(lines[0]["level"], 1.0)

    def test_a_change_of_class_confidence_or_check_breaks_the_line(self):
        fz = {**fused([0, 1], 1.0), 2: (2.5, "model+streetview", "medium"), 3: (1.0, "model", "medium"),
              4: (1.0, "model+streetview", "high")}
        lines = F.chain(drawn(street(5), fz))
        self.assertEqual(len(lines), 4)

    def test_same_class_levels_average_by_length(self):
        feats = street(2)
        feats[1]["geometry"]["coordinates"][1][1] += 2 * STEP  # three times as long
        fz = {0: (1.0, "model+streetview", "medium"), 1: (1.2, "model+streetview", "medium")}
        (ln,) = F.chain(drawn(feats, fz))
        self.assertAlmostEqual(ln["level"], (1.0 + 3 * 1.2) / 4, places=3)

    def test_routes_of_one_named_street_join_even_walked_backwards(self):
        a = street(2, route=1)
        b = street(2, lat=LAT + 2 * STEP, route=2, first_id=10)
        for f in b:  # route 2 is drawn north to south
            f["geometry"]["coordinates"].reverse()
        b.reverse()
        for k, f in enumerate(b):
            f["properties"]["part"] = k
        unnamed = street(2, lat=LAT + 4 * STEP, route=3, first_id=20, st=("", ""))
        lines = F.chain(drawn(a + b + unnamed, fused([0, 1, 10, 11, 20, 21])))
        self.assertEqual(len(lines), 2)  # one Nathan Road line; the unnamed route keeps its own
        nathan = [ln for ln in lines if ln["street"][0]][0]
        self.assertEqual(len(nathan["coords"]), 5)
        self.assertEqual(nathan["coords"][0], (LON, LAT))
        self.assertEqual(nathan["first"], 0)

    def test_gaps_and_other_streets_break_the_line(self):
        a = street(2)
        b = street(2, lat=LAT + 5 * STEP, first_id=10)
        for f in b:
            f["properties"]["part"] += 5
        c = street(2, lat=LAT + 2 * STEP, first_id=20, st=("Other Street", ""))
        for f in c:
            f["properties"]["part"] += 2
        lines = F.chain(drawn(a + b + c, fused([0, 1, 10, 11, 20, 21])))
        self.assertEqual(len(lines), 3)


class Periods(unittest.TestCase):

    def test_period_levels_average_to_the_level(self):
        for level, flows in ((1.7, (100, 250, 400)), (0.4, (3, 0, 9)), (2.0, (1, 1, 1))):
            p = F.period_levels(level, flows)
            self.assertAlmostEqual(sum(p) / 3, level)
        self.assertEqual(F.period_levels(1.3, None), (1.3, 1.3, 1.3))
        self.assertEqual(F.period_levels(1.3, (0, 0, 0)), (1.3, 1.3, 1.3))

    def test_period_order_follows_the_flows(self):
        lunch, eve, weekend = F.period_levels(1.0, (100, 200, 300))
        self.assertLess(lunch, eve)
        self.assertLess(eve, weekend)

    def test_one_scale_per_area(self):
        fz = {i: (2.0 + (i % 3) * 0.5, "streetview+model", "medium") for i in range(201)}  # observed: 2, 2.5, 3
        fz.update({1000 + i: (9.0, "model", "low") for i in range(500)})  # model-only rows do not count
        self.assertEqual(F.area_scale(fz), 2.5)
        few = {i: (3.0, "model+street", "medium") for i in range(199)}
        self.assertEqual(F.area_scale(few), 1.0)
        segs = F.drawn_segments("ytm", street(2), {0: (5.0, "model", "low"), 1: (2.5, "model", "low")}, {0: (1, 2, 3)},
                                DISTRICTS, (), scale=2.5)
        self.assertEqual([s["level"] for s in segs], [2.0, 1.0])
        self.assertAlmostEqual((segs[0]["lunch"] + segs[0]["eve"] + segs[0]["weekend"]) / 3, 2.0)
        self.assertEqual(F.class_of(segs[0]["level"]), 4)  # 5.0 unscaled would be class 5

    def test_classes(self):
        self.assertEqual([F.class_of(v) for v in (0.1, 0.5, 0.79, 0.8, 1.249, 1.25, 2, 2.99, 3, 50)],
                         [0, 1, 1, 2, 2, 3, 4, 4, 5, 5])


class Build(unittest.TestCase):

    def test_tiles_streets_units_and_areas(self):
        units = [(1, (LON + 0.00008, LAT + 3 * STEP), "G/F, 600 NATHAN ROAD, MONG KOK"),
                 (2, (LON - 0.00015, LAT + 3 * STEP), "G/F, 1 QUIET LANE"),  # by the west side; Quiet Lane is too far
                 (3, (LON + 0.0019, LAT + STEP), "SHOP A, 2 QUIET LANE"),
                 (4, (LON + 0.01, LAT), "FAR AWAY")]
        files, rep = tiny_build(units)
        meta = json.loads(files["meta.json"])
        self.assertEqual(meta["lines"], 3)
        self.assertEqual(meta["areas"][0]["agree100"], 0.72)
        self.assertEqual(meta["areas"][0]["scale"], 1.0)
        self.assertEqual(meta["detail"]["z"], 13)
        # every detail line decodes back with its levels
        got = []
        for key in meta["detail"]["tiles"]:
            t = F.decode_tile(files[f"z13/{key}.bin"])
            got += t["lines"]
        self.assertEqual(sorted(ln["level"] for ln in got), [30, 240, 350])
        self.assertEqual(len({ln["id"] for ln in got}), 3)
        busy = [ln for ln in got if ln["level"] == 350][0]
        west = [ln for ln in got if ln["level"] == 240][0]
        self.assertEqual(busy["conf"], 2)
        self.assertEqual(busy["opp"], west["id"])  # the east side's segments name the west side's
        self.assertEqual(west["opp"], F.NO_LINE)
        self.assertAlmostEqual((busy["lunch"] + busy["eve"] + busy["weekend"]) / 3, 350, delta=1)
        # overview: class >= 3 only
        ov = [ln for key in meta["overview"]["tiles"] for ln in F.decode_tile(files[f"z10/{key}.bin"])["lines"]]
        self.assertEqual(sorted(ln["level"] for ln in ov), [240, 350])
        # streets: Nathan Road (two sides, 400 m), Quiet Lane is under 150 m
        streets = json.loads(files["streets.json"])["streets"]
        self.assertEqual([s["en"] for s in streets], ["Nathan Road"])
        self.assertEqual(streets[0]["level"], 2.4)  # equal lengths at 2.4 and 3.5: the lower one at the half
        # units
        u = json.loads(files["units.json"])["units"]
        self.assertEqual(u["1"][0], 3.5)
        self.assertEqual(u["1"][7], 2.4)  # the other side, both medium or high
        self.assertEqual(u["1"][8], 0)
        self.assertLessEqual(u["1"][9], 10)
        self.assertEqual(u["2"][0], 2.4)  # the nearest, as the lane it names is beyond 40 m
        self.assertEqual(u["3"][0], 0.3)
        self.assertEqual(u["3"][4], 0)
        self.assertIsNone(u["3"][7])
        self.assertEqual(u["3"][8], -1)  # Quiet Lane is not in streets.json
        self.assertNotIn("4", u)
        self.assertEqual(u["1"][6], 57)  # lower: the west side and the lane, (221 + 66) / (221 + 221 + 66) m
        self.assertEqual((rep["snapped"], rep["missed"]), (3, 1))
        # areas
        a = json.loads(files["areas.json"])["areas"]
        self.assertEqual(sorted(a), ["d:62", "st:50"])
        self.assertEqual(a["d:62"]["top"], [0])
        self.assertAlmostEqual(a["d:62"]["busyShare"], 400 / 460, places=2)

    def test_address_names_the_street(self):
        lines = F.chain(drawn(street(2) + street(2, lon=LON + 0.0003, route=2, first_id=10, st=("Fa Yuen Street", "花園街")),
                              fused([0, 1, 10, 11])))
        for ln in lines:
            ln["lid"], ln["l100"] = ln["first"], F.l100(ln["level"])
        grid = F.EdgeGrid(lines)
        at = (LON + 0.0001, LAT + STEP)  # 10 m from Nathan Road, 20 m from Fa Yuen Street
        d, li, _ = F.snap_unit(grid, lines, *at, "12 FA YUEN STREET", "")
        self.assertEqual(lines[li]["street"][0], "Fa Yuen Street")
        d, li, _ = F.snap_unit(grid, lines, *at, "SOMEWHERE ELSE", "")
        self.assertEqual(lines[li]["street"][0], "Nathan Road")
        d, li, _ = F.snap_unit(grid, lines, *at, "", "花園街12號")
        self.assertEqual(lines[li]["street"][0], "Fa Yuen Street")
        self.assertIsNone(F.snap_unit(grid, lines, LON + 0.01, LAT, "", ""))


SCRIPT = """
import hashlib, sys
sys.path.insert(0, {tests!r}); sys.path.insert(0, {pipeline!r})
import test_footfall as T
files, _ = T.tiny_build([(1, (T.LON + 0.00008, T.LAT + 0.0006), "600 NATHAN ROAD")])
h = hashlib.sha256()
for k in sorted(files):
    h.update(k.encode()); h.update(files[k])
print(h.hexdigest())
"""


class Determinism(unittest.TestCase):

    def test_same_bytes_whatever_the_hash_seed(self):
        here = Path(__file__).resolve()
        code = SCRIPT.format(tests=str(here.parent), pipeline=str(here.parents[1]))
        out = set()
        for seed in ("1", "777", "31337"):
            env = dict(os.environ, PYTHONHASHSEED=seed)
            out.add(subprocess.run([sys.executable, "-c", code], env=env, capture_output=True, text=True,
                                   check=True).stdout.strip())
        self.assertEqual(len(out), 1)


if __name__ == "__main__":
    unittest.main()
