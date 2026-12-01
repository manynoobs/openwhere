"""Checks for extend.py, which adds a further licence list to the published shopfront files.

    cd pipeline && python -m unittest discover tests

Needs the pipeline's requirements (duckdb, rapidfuzz), because extend.py runs histories.py's own
link and succession rules; without them the tests are skipped. Everything runs on small hand-made
units and spans, never on the archive or the published data.
"""
import json
import sys
import unittest
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

try:
    import extend as E  # noqa: E402
    import histories as H  # noqa: E402
except ImportError as e:  # duckdb / rapidfuzz missing
    E = None
    MISSING = str(e)

SNAPS = ["20260801-1000", "20260901-1000", "20261001-1000", "20261101-1000", "20261130-0718"]
NOV30 = SNAPS[-1]


def span(licno, sign, address, first, last, typ="RL", dist="61", info=""):
    i, j = SNAPS.index(first), SNAPS.index(last)
    return {"lang": "en", "licno": licno, "type": typ, "dist": dist, "sign": sign, "address": address,
            "info": info, "first_snap": first, "last_snap": last,
            "first_snap_not_matching": SNAPS[j + 1] if j + 1 < len(SNAPS) else None,
            "expdate_at_last": "2027-06-30", "n_snaps": j - i + 1}


def published(i, licnos, address="G/F, 10 NATHAN ROAD, KOWLOON", lat=22.3, lon=114.17, dist="61"):
    """the parts of a published unit file extend.py reads"""
    return {"id": i, "unit_id": f"B{i}|G|-", "resolution": "resolved", "lat": lat, "lon": lon, "dist": dist,
            "floors": ["G"], "shops": [], "listed_now": True,
            "sign_histories": [{"licences": [{"licno": l, "addresses": [{"en": address, "tc": ""}]}]}
                               for l in licnos]}


@unittest.skipIf(E is None, "pipeline requirements not installed: %s" % (None if E else MISSING))
class Rebuild(unittest.TestCase):
    """A further file is read as one more snapshot, with histories.py's rules."""

    def rebuild(self, details, spans, new=None, new_map=None):
        return E.rebuild(details, spans, {}, SNAPS, new, new_map)

    def test_continuing_licence_runs_to_the_new_file(self):
        d = {1: published(1, ["2211111111"])}
        r = self.rebuild(d, [span("2211111111", "TEA HOUSE", "G/F, 10 NATHAN ROAD, KOWLOON", SNAPS[0], NOV30)])[1]
        h = r["sign_histories"][0]
        self.assertTrue(h["listed_in_latest_snapshot"])
        self.assertEqual(h["last_seen"], "2026-11-30")
        self.assertEqual(r["latest_file"], "2026-11-30")

    def test_licence_missing_from_new_file_is_no_longer_listed(self):
        d = {1: published(1, ["2211111111"])}
        r = self.rebuild(d, [span("2211111111", "TEA HOUSE", "G/F, 10 NATHAN ROAD, KOWLOON", SNAPS[0], SNAPS[3])])[1]
        h = r["sign_histories"][0]
        self.assertFalse(h["listed_in_latest_snapshot"])
        self.assertEqual((h["last_seen"], h["first_not_seen"]), ("2026-11-01", "2026-11-30"))
        self.assertFalse(r["listed_now"])

    def test_new_sign_after_old_one_drops_is_a_store_change(self):
        d = {1: published(1, ["2211111111"])}
        spans = [span("2211111111", "TEA HOUSE", "G/F, 10 NATHAN ROAD, KOWLOON", SNAPS[0], SNAPS[3]),
                 span("2299999999", "SUSHI BAR", "G/F, 10 NATHAN ROAD, KOWLOON", NOV30, NOV30)]
        r = self.rebuild(d, spans, new_map={"2299999999": 1})[1]
        self.assertEqual(len(r["sign_histories"]), 2)
        self.assertEqual(r["store_changes"], 1)
        self.assertEqual(r["changes"][0]["year"], 2026)
        self.assertEqual(r["changes"][0]["first_seen"], "2026-11-30")
        self.assertEqual(r["current_listed_since"], "2026-11-30")

    def test_new_sign_while_old_one_still_listed_is_an_additional_shop(self):
        d = {1: published(1, ["2211111111"])}
        spans = [span("2211111111", "TEA HOUSE", "G/F, 10 NATHAN ROAD, KOWLOON", SNAPS[0], NOV30),
                 span("2299999999", "SUSHI BAR", "G/F, 10 NATHAN ROAD, KOWLOON", NOV30, NOV30)]
        r = self.rebuild(d, spans, new_map={"2299999999": 1})[1]
        self.assertEqual(len(r["sign_histories"]), 2)
        self.assertEqual(r["store_changes"], 0)

    def test_full_licence_after_provisional_with_same_sign_continues_the_history(self):
        d = {1: published(1, ["3811111111"])}
        spans = [span("3811111111", "TEA HOUSE", "G/F, 10 NATHAN ROAD, KOWLOON", SNAPS[1], SNAPS[3]),
                 span("2299999999", "TEA HOUSE", "G/F, 10 NATHAN ROAD, KOWLOON", NOV30, NOV30)]
        r = self.rebuild(d, spans, new_map={"2299999999": 1})[1]
        self.assertEqual(len(r["sign_histories"]), 1)
        h = r["sign_histories"][0]
        self.assertEqual([l["licno"] for l in h["licences"]], ["3811111111", "2299999999"])
        self.assertEqual(h["links"][0]["rule"], "prov_then_full_same_sign")
        self.assertEqual(h["first_seen"], "2026-09-01")
        self.assertEqual(r["store_changes"], 0)

    def test_returning_licence_keeps_its_history_and_records_the_gap(self):
        d = {1: published(1, ["2211111111"])}
        spans = [span("2211111111", "TEA HOUSE", "G/F, 10 NATHAN ROAD, KOWLOON", SNAPS[0], SNAPS[1]),
                 span("2211111111", "TEA HOUSE", "G/F, 10 NATHAN ROAD, KOWLOON", NOV30, NOV30)]
        r = self.rebuild(d, spans)[1]
        h = r["sign_histories"][0]
        self.assertTrue(h["listed_in_latest_snapshot"])
        self.assertEqual(h["licences"][0]["gaps"], [{"from": "2026-10-01", "to": "2026-11-30"}])

    def test_sign_missing_from_the_later_november_file_is_not_listed_for_2026(self):
        d = {1: published(1, ["2211111111"])}
        r = self.rebuild(d, [span("2211111111", "TEA HOUSE", "G/F, 10 NATHAN ROAD, KOWLOON", SNAPS[0], SNAPS[3])])[1]
        self.assertEqual(E.listed_flags(r, date(2026, 11, 30))[-1], "2")
        # with 1 Nov as the latest file the same sign was listed then
        self.assertEqual(E.listed_flags(r, date(2026, 11, 1))[-1], "1")

    def test_new_unit_first_listed_in_the_new_file(self):
        d = {1: published(1, ["2211111111"])}
        row = E.new_unit("SHOP 3, G/F, 20 PEEL STREET, CENTRAL, HONG KONG", "18", 22.28, 114.15)
        spans = [span("2211111111", "TEA HOUSE", "G/F, 10 NATHAN ROAD, KOWLOON", SNAPS[0], NOV30),
                 span("2299999999", "SUSHI BAR", "SHOP 3, G/F, 20 PEEL STREET, CENTRAL, HONG KONG", NOV30, NOV30,
                      dist="18")]
        r = self.rebuild(d, spans, {2: row}, {"2299999999": 2})[2]
        self.assertEqual(r["sign_histories"][0]["first_seen"], "2026-11-30")
        self.assertFalse(r["sign_histories"][0]["listed_before_2016"])
        self.assertEqual(r["store_changes"], 0)
        self.assertTrue(r["street_level"])
        flags = E.listed_flags(r, date(2026, 11, 30))
        self.assertEqual(flags, "0" * 10 + "1")


@unittest.skipIf(E is None, "pipeline requirements not installed")
class Placing(unittest.TestCase):
    def setUp(self):
        self.details = {
            1: published(1, ["2211111111"], "SHOP 5, G/F, KIN FAI BUILDING, 69 FUNG CHEUNG ROAD, YUEN LONG",
                         22.4450, 114.0300, "94"),
            2: published(2, ["2222222222"], "SHOP 6, G/F, KIN FAI BUILDING, 69 FUNG CHEUNG ROAD, YUEN LONG",
                         22.4450, 114.0301, "94"),
        }
        for d in self.details.values():
            d["sign_histories"][0]["licences"][0]["addresses"][0]["tc"] = ""
        self.placer = E.Placer(self.details)

    def test_same_written_address(self):
        self.assertEqual(self.placer.place("SHOP 6, G/F, KIN FAI BUILDING, 69 FUNG CHEUNG ROAD, YUEN LONG", "",
                                           "94", None, None), (2, "same_address"))

    def test_same_premises_written_differently(self):
        self.assertEqual(self.placer.place("SHOP NO. 5, GROUND FLOOR, KIN FAI BLDG, 69 FUNG CHEUNG RD, YUEN LONG",
                                           "", "94", 22.4451, 114.0300), (1, "same_premises"))

    def test_other_shop_in_the_building_is_not_joined(self):
        self.assertEqual(self.placer.place("SHOP 7, G/F, KIN FAI BUILDING, 69 FUNG CHEUNG ROAD, YUEN LONG",
                                           "", "94", 22.4450, 114.0300), (None, "no_premises_match"))

    def test_unit_numbers_the_address_reader_cannot_read_are_not_joined(self):
        """hkaddress reads no shop in "UNIT 7TL030", so on its own it would call two airport units on
        one level the same premises."""
        details = {9: published(9, ["2233333333"], "UNIT NOS. 7TL050 & 7TL056, LEVEL 7, MAIN BUILDING, TERMINAL 2 "
                                "EXPANSION, HONG KONG INTERNATIONAL AIRPORT", 22.3130, 113.9300, "17")}
        placer = E.Placer(details)
        self.assertEqual(placer.place("UNIT 7TL030 & 7TL031, LEVEL 7, TERMINAL 2 EXPANSION, HONG KONG INTERNATIONAL "
                                      "AIRPORT", "", "17", 22.3130, 113.9300), (None, "no_premises_match"))

    def test_shared_portion_letter_alone_does_not_make_one_premises(self):
        details = {9: published(9, ["2233333333"], "PORTION A OF SHOP NO. 143, LEVEL 1, PACIFIC PLACE, 88 QUEENSWAY, "
                                "ADMIRALTY, HONG KONG", 22.2770, 114.1650, "12")}
        details[9]["sign_histories"][0]["licences"][0]["addresses"][0]["tc"] = "香港金鐘金鐘道88號 太古廣場第1層143號鋪A部份"
        placer = E.Placer(details)
        self.assertEqual(placer.place("PORTION A OF UNIT 126, LEVEL 1, PACIFIC PLACE PHASE 2, 88 QUEENSWAY, ADMIRALTY",
                                      "香港金鐘金鐘道88號太古廣場二期 1樓126號舖A部份", "12", 22.2770, 114.1650)[0], None)
        # the same shop number written another way still joins
        self.assertEqual(placer.place("PORTION A OF SHOP 143, 1/F, PACIFIC PLACE, 88 QUEENSWAY, ADMIRALTY",
                                      "", "12", 22.2770, 114.1650), (9, "same_premises"))

    def test_far_away_or_other_district_is_not_joined(self):
        addr = "SHOP NO. 5, GROUND FLOOR, KIN FAI BLDG, 69 FUNG CHEUNG RD, YUEN LONG"
        self.assertEqual(self.placer.place(addr, "", "94", 22.4600, 114.0300)[0], None)
        self.assertEqual(self.placer.place(addr, "", "93", 22.4450, 114.0300)[0], None)

    def test_new_pins_at_one_point_are_spread_apart(self):
        self.assertEqual(E.spread(22.3, 114.17, []), (22.3, 114.17))
        taken = []
        for _ in range(4):
            taken.append(E.spread(22.3, 114.17, taken))
        for i, a in enumerate(taken):
            for b in taken[i + 1:]:
                self.assertGreaterEqual(E.dist_m(*a, *b), 2)

    def test_new_unit_key_and_resolution(self):
        r = E.new_unit("PORTION OF SHOP 3 & 4, 1/F, 20 PEEL STREET, CENTRAL", "18", 22.281234, 114.151234)
        self.assertEqual(r["unit_id"], "FEHD|22.28123,114.15123|1|3+4")
        self.assertEqual(r["resolution"], "building_only")
        self.assertEqual(json.loads(r["floors"]), ["1"])


@unittest.skipIf(E is None, "pipeline requirements not installed")
class Counts(unittest.TestCase):
    def test_renewal_lag_rounds_halves_up_like_duckdb(self):
        s = [span("2211111111", "A", "X", SNAPS[0], SNAPS[0]), span("2211111111", "A", "X", SNAPS[2], SNAPS[2]),
             span("2222222222", "B", "Y", SNAPS[0], SNAPS[3]), span("2222222222", "B", "Y", NOV30, NOV30)]
        # 1 Sep -> 1 Oct is 30 days (1 month); 30 Nov -> 30 Nov is no lapse
        self.assertEqual(E.renewal_lag(s), {"months": [1], "n": [1]})

    def test_slim_properties_of_a_new_unit(self):
        rec = {"address_en": "G/F, 1 A ST", "address_tc": None, "store_changes": 0, "changes": [],
               "resolution": "resolved", "shared": False, "lic_type_now": "RL", "lic_types_ever": ["RL"],
               "outside_seating_ever": False, "street_level": True, "dist": "18",
               "sign_histories": [{"signs": [{"en": "SUSHI BAR", "tc": "壽司吧", "first_seen": "2026-11-30",
                                              "last_seen": "2026-11-30"}],
                                   "first_seen": "2026-11-30", "last_seen": "2026-11-30"}]}
        p = E.slim_props(20000, rec, None, date(2026, 11, 30), "japanese", -1)
        self.assertEqual((p["s"], p["chg"], p["c"], p["l"], p["res"], p["pr"], p["tc"]),
                         ("壽司吧 · SUSHI BAR", 0, "0" * 11, "0" * 10 + "1", "r", -1, ""))
        self.assertNotIn("mtr", p)


if __name__ == "__main__":
    unittest.main()
