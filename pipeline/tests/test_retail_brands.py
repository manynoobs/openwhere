"""Synthetic published-data fixtures for the retail network export."""
import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import retail_brands as R


def feature(x=114.17, y=22.3, **properties):
    return {"geometry": {"type": "Point", "coordinates": [x, y]}, "properties": properties}


def fc(*features):
    return {"type": "FeatureCollection", "features": list(features)}


class RetailBrands(unittest.TestCase):
    def setUp(self):
        self.layers = {c: fc() for c in R.CATEGORIES}
        self.layers["supermarket"] = fc(
            feature(b="Wellcome", en="Shop 1, 20 Long Address Street", src="loc_wellcome"),
            feature(x=114.18, b="Wellcome", tc="惠康分店", a="Address", src="drugoffice"),
            feature(en="Unbranded", src="drugoffice"))
        self.layers["pharmacy"] = fc(feature(b="Mannings", src="drugoffice"))
        self.index = {"categories": [{"key": c, "sources": [
            {"key": "loc_wellcome", "name": "Store list", "date": "2026-11-29"},
            {"key": "drugoffice", "name": "Register", "date": "2026-11-27"},
            {"key": "osm", "name": "OSM", "date": "2026-11-20"}]} for c in R.CATEGORIES]}
        self.units = fc(feature(d="61"), feature(x=114.1701, d="61"))
        self.facilities = fc(feature(x=114.1701, k="mtr", st="Station A"),
                             feature(x=114.18, k="mtr", st="Station B"))
        # Centres intentionally point the other way: exits must decide membership.
        self.areas = {"districts": [{"code": "61"}, {"code": "62"}], "stations": [
            {"id": 7, "en": "Station A", "lon": 114.18, "lat": 22.3},
            {"id": 9, "en": "Station B", "lon": 114.17, "lat": 22.3}]}

    def build(self):
        return R.build(self.layers, self.index, self.units, self.facilities, self.areas)

    def first_location(self):
        return next(b for b in self.build()["brands"][0]["branches"] if b["lon"] == 114.17)

    def test_counts_brand_names_sources_and_dates(self):
        result = self.build()
        wellcome, mannings = result["brands"]
        self.assertEqual((wellcome["k"], wellcome["en"], wellcome["tc"], wellcome["now"]),
                         ("retail:wellcome", "Wellcome", "惠康", 2))
        self.assertEqual((mannings["tc"], mannings["now"]), ("萬寧", 1))
        self.assertEqual(wellcome["sources"], ["drugoffice", "loc_wellcome"])
        self.assertEqual(mannings["sources"], ["drugoffice"])
        self.assertEqual({s["key"]: s["date"] for s in result["sources"]},
                         {"drugoffice": "2026-11-27", "loc_wellcome": "2026-11-29"})
        self.assertEqual(sum(b["now"] for b in result["brands"]), 3)

    def test_area_keys_exit_radius_and_district_conflicts(self):
        branches = self.build()["brands"][0]["branches"]
        self.assertEqual({b["lon"]: (b["d"], b["st"]) for b in branches},
                         {114.17: ("61", 7), 114.18: (None, 9)})
        self.units["features"].append(feature(x=114.1702, d="62"))
        self.assertIsNone(self.first_location()["d"])
        self.facilities = fc(feature(x=114.3, k="mtr", st="Station A"))
        self.assertTrue(all(b["st"] is None for b in self.build()["brands"][0]["branches"]))
        self.facilities = fc(feature(k="mtr", st="Not in areas"))
        self.assertIsNone(self.first_location()["st"])

    def test_isolated_district_evidence(self):
        self.units = fc(feature(x=114.1705, d="61"))
        self.assertIsNone(self.first_location()["d"])
        self.units = fc(feature(d="61"))
        self.assertEqual(self.first_location()["d"], "61")

    def test_deterministic_from_published_files(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "places").mkdir()
            files = {f"places/{c}.geojson": self.layers[c] for c in R.CATEGORIES}
            files.update({"places/index.json": self.index, "units.geojson": self.units,
                          "facilities.geojson": self.facilities, "areas.json": self.areas})
            for name, obj in files.items():
                (root / name).write_text(json.dumps(obj), encoding="utf-8")
            R.generate(root)
            first = (root / "retail_brands.json").read_bytes()
            R.generate(root)
            self.assertEqual(first, (root / "retail_brands.json").read_bytes())
        expected = self.build()
        for layer in self.layers.values():
            layer["features"].reverse()
        self.facilities["features"].reverse()
        self.units["features"].reverse()
        self.assertEqual(expected, self.build())


if __name__ == "__main__":
    unittest.main()
