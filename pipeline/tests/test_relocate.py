"""Checks for relocate.py, which moves shopfronts drawn in another district to the building their
address names in their own district.

    cd pipeline && python -m unittest discover tests

Everything runs on small hand-made iGeoCom records and shopfronts, never on the published data.
"""
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import relocate as R  # noqa: E402

SSP = "Sham Shui Po District"
TW = "Tsuen Wan District"
IS = "Islands District"
E = "Eastern District"
WC = "Wan Chai District"
# a point in Cheung Sha Wan, in Tsuen Wan town, in Cheung Chau, in Tai Hang
CSW, TSW, CHC, TAIHANG = (22.3328, 114.1633), (22.3717, 114.1016), (22.2086, 114.0301), (22.2800, 114.1924)


def ig(lat, lon, district, address="", name="", area=""):
    return {"name_en": name, "address_en": address, "address_zh": "", "lat": str(lat), "lon": str(lon),
            "district_en": district, "area_en": area}


def block(centre, district, area, n=12):
    """n plain records within about 100 m of `centre`, all in `district`"""
    lat, lon = centre
    return [ig(lat + 0.0003 * (i % 4 - 1.5), lon + 0.0003 * (i // 4 - 1), district, f"{i} SOME LANE", area=area)
            for i in range(n)]


def unit(i, d, en, at, tc=""):
    return {"id": i, "d": d, "en": en, "tc": tc, "lat": at[0], "lon": at[1]}


BASE = block(CSW, SSP, "Cheung Sha Wan") + block(TSW, TW, "Tsuen Wan") + block(CHC, IS, "Cheung Chau") \
    + block((TAIHANG[0], TAIHANG[1] - 0.0015), WC, "Tai Hang") + block((22.2890, 114.2100), E, "Quarry Bay")
BELVEDERE = ig(TSW[0] + 0.0001, TSW[1] + 0.0001, TW,
               "BLOCK 1, PODIUM FLOOR, BELVEDERE GARDEN, PHASE 3, 625 CASTLE PEAK ROAD, TSUEN WAN, NEW TERRITORIES",
               "ST. ANTHONY'S KINDERGARTEN")


class Moves(unittest.TestCase):

    def test_licence_in_another_district_moves_to_the_building_its_address_names(self):
        u = unit(1, "92", "SHOP 5, G/F, BELVEDERE SQUARE, 625 CASTLE PEAK ROAD, TSUEN WAN, NEW TERRITORIES", CSW)
        moves, holds = R.relocate([u], BASE + [BELVEDERE])
        self.assertIn(1, moves)
        self.assertLess(R.metres(*moves[1][:2], float(BELVEDERE["lat"]), float(BELVEDERE["lon"])), 5)
        self.assertEqual(moves[1][2], "building")
        self.assertEqual(holds, {})

    def test_the_same_street_number_in_the_wrong_district_is_no_evidence(self):
        csw_625 = ig(CSW[0], CSW[1] + 0.0002, SSP, "625 CASTLE PEAK ROAD, CHEUNG SHA WAN, KOWLOON")
        u = unit(1, "92", "G/F, 625 CASTLE PEAK ROAD, TSUEN WAN, NEW TERRITORIES", CSW)
        moves, holds = R.relocate([u], BASE + [csw_625])
        self.assertEqual(moves, {})
        self.assertIn(1, holds)  # listed for a person

    def test_three_licences_of_the_district_make_an_anchor_two_do_not(self):
        there = (TSW[0] + 0.0005, TSW[1])
        others = [unit(10 + k, "92", f"SHOP {k}, G/F, LUCKY BUILDING, 12 CHUEN LUNG STREET, TSUEN WAN", there)
                  for k in range(3)]
        u = unit(1, "92", "SHOP 9, G/F, LUCKY BUILDING, 12 CHUEN LUNG STREET, TSUEN WAN", CSW)
        moves, _ = R.relocate([u] + [dict(o) for o in others], BASE)
        self.assertEqual(sorted(moves), [1])
        moves, _ = R.relocate([dict(u)] + [dict(o) for o in others[:2]], BASE)
        self.assertEqual(moves, {})

    def test_a_cluster_of_misplaced_licences_does_not_vouch_for_itself(self):
        units = [unit(k, "92", f"SHOP {k}, G/F, BELVEDERE SQUARE, 625 CASTLE PEAK ROAD, TSUEN WAN", CSW)
                 for k in range(1, 7)]
        moves, _ = R.relocate(units, BASE + [BELVEDERE])
        self.assertEqual(sorted(moves), [1, 2, 3, 4, 5, 6])

    def test_scattered_building_name_is_no_anchor(self):
        far = [ig(TSW[0] + 0.01 * k, TSW[1], TW, "LUCKY COURT, TSUEN WAN") for k in range(2)]
        u = unit(1, "92", "G/F, LUCKY COURT, TSUEN WAN, NEW TERRITORIES", CSW)
        moves, holds = R.relocate([u], BASE + far)
        self.assertEqual(moves, {})
        self.assertIn(1, holds)

    def test_second_run_moves_nothing(self):
        units = [unit(k, "92", f"SHOP {k}, BELVEDERE SQUARE, 625 CASTLE PEAK ROAD, TSUEN WAN", CSW)
                 for k in range(1, 4)]
        moves, _ = R.relocate(units, BASE + [BELVEDERE])
        self.assertEqual(len(moves), 3)
        again, _ = R.relocate(units, BASE + [BELVEDERE])
        self.assertEqual(again, {})


class Stays(unittest.TestCase):

    def test_address_naming_the_district_it_is_drawn_in_stays(self):
        # FEHD codes it Tsuen Wan, but the address says Sham Shui Po, where it is drawn
        u = unit(1, "92", "2/F, 155-181 CASTLE PEAK RD, SHAM SHUI PO, KOWLOON", CSW)
        tw = ig(TSW[0], TSW[1], TW, "160 CASTLE PEAK ROAD, TSUEN WAN")
        moves, holds = R.relocate([u], BASE + [tw])
        self.assertEqual(moves, {})
        self.assertIn("SHAM SHUI PO", holds[1].upper())

    def test_island_licence_on_its_island_is_not_touched(self):
        u = unit(1, "17", "G/F, 84 TUNG WAN ROAD, CHEUNG CHAU, NEW TERRITORIES", CHC)
        moves, holds = R.relocate([u], BASE)
        self.assertEqual((moves, holds), ({}, {}))

    def test_island_licence_drawn_in_the_city_moves_to_the_island(self):
        rec = ig(CHC[0] + 0.0002, CHC[1], IS, "84 TUNG WAN ROAD, CHEUNG CHAU, NEW TERRITORIES", "B & B")
        u = unit(1, "17", "G/F., 84 TUNG WAN ROAD, CHEUNG CHAU, NEW TERRITORIES", CSW)
        moves, _ = R.relocate([u], BASE + [rec])
        self.assertLess(R.metres(*moves[1][:2], CHC[0] + 0.0002, CHC[1]), 5)

    def test_licence_among_its_district_codes_licences_on_other_streets_stays(self):
        # FEHD codes Tai Hang as Eastern; iGeoCom puts it in Wan Chai
        streets = ["ELECTRIC ROAD", "LAU LI STREET", "TSING FUNG STREET", "NGAN MOK STREET", "MERCURY STREET"]
        around = [unit(10 + k, "11", f"G/F, {k + 1} {s}, TIN HAU, HONG KONG", (TAIHANG[0] + 0.001, TAIHANG[1]))
                  for k, s in enumerate(streets)]
        court = ig(22.2810, 114.2239, E, "SHOP 1, WING HING COURT, 50 HING MAN STREET, SAI WAN HO")
        u = unit(1, "11", "SHOP 1, G/F., WING HING COURT, 110-114 TUNG LO WAN ROAD, HONG KONG", TAIHANG)
        moves, _ = R.relocate([u] + around, BASE + [court])
        self.assertNotIn(1, moves)
        moves, _ = R.relocate([dict(u)] + [dict(a) for a in around[:3]], BASE + [court])
        self.assertIn(1, moves)  # with fewer such neighbours the name decides

    def test_short_moves_are_left(self):
        near = ig(TSW[0] + 0.004, TSW[1], TW, "12 CHUEN LUNG STREET, TSUEN WAN")
        u = unit(1, "92", "G/F, 12 CHUEN LUNG STREET, TSUEN WAN", (TSW[0] - 0.002, TSW[1]))
        self.assertEqual(R.relocate([u], BASE + [near])[0], {})


def answer(lat, lon, district, street="TUNG WAN ROAD", no="84", score=80):
    return {"SuggestedAddress": [{"Address": {"PremisesAddress": {
        "EngPremisesAddress": {"EngStreet": {"StreetName": street, "BuildingNoFrom": no},
                               "EngDistrict": {"DcDistrict": district.upper()}},
        "GeoAddress": f"G{no}", "GeospatialInformation": {"Latitude": str(lat), "Longitude": str(lon)}}},
        "ValidationInformation": {"Score": score}}]}


class Lookups(unittest.TestCase):
    EN = "G/F., 84 TUNG WAN ROAD, CHEUNG CHAU, NEW TERRITORIES"

    def test_query_names_the_district(self):
        self.assertEqual(R.query(self.EN, "17"), "84 TUNG WAN ROAD, CHEUNG CHAU, NEW TERRITORIES, ISLANDS DISTRICT")

    def test_cached_answer_in_the_district_moves_it(self):
        cache = {R.query(self.EN, "17"): answer(CHC[0], CHC[1], IS)}
        moves, _ = R.relocate([unit(1, "17", self.EN, CSW)], BASE, cache)
        self.assertEqual(moves[1][2], "lookup")

    def test_cached_answer_elsewhere_or_disagreeing_is_refused(self):
        for body in (answer(CSW[0], CSW[1], SSP), answer(CHC[0], CHC[1], IS, street="OTHER ROAD")):
            moves, holds = R.relocate([unit(1, "17", self.EN, CSW)], BASE, {R.query(self.EN, "17"): body})
            self.assertEqual(moves, {})
            self.assertIn(1, holds)


class UnitsLookupDistrict(unittest.TestCase):
    """units.py takes an Address Lookup Service answer only in the licence's district."""

    def test_answer_in_another_district_is_skipped(self):
        try:
            import units as U
        except ImportError as e:  # duckdb missing
            self.skipTest(str(e))
        body = {"SuggestedAddress": [
            answer(CSW[0], CSW[1], SSP, "CASTLE PEAK ROAD", "625")["SuggestedAddress"][0],
            answer(TSW[0], TSW[1], TW, "CASTLE PEAK ROAD", "625")["SuggestedAddress"][0]]}
        hit = U.accept(json.dumps(body), "CASTLE PEAK ROAD", "625", "92")
        self.assertEqual((hit["lat"], hit["lon"]), TSW)
        self.assertEqual(U.accept(json.dumps(body), "CASTLE PEAK ROAD", "625")["lat"], CSW[0])


if __name__ == "__main__":
    unittest.main()
