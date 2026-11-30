"""Tests for pipeline/places.py: name cleaning, brand table and de-duplication.

    python3 -m unittest pipeline/tests/test_places.py
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import places as P  # noqa: E402


def item(src, en="", b="", lat=22.3, lon=114.17, a="", tc=""):
    return {"c": "x", "k": "x", "en": en, "tc": tc, "b": b, "a": a, "src": src, "lat": lat, "lon": lon}


def north(lat, metres):
    return lat + metres / 111320.0


class CleanName(unittest.TestCase):
    def test_title_cases_shouting(self):
        self.assertEqual(P.clean_name("FORTUNE PHARMACY"), "Fortune Pharmacy")
        self.assertEqual(P.clean_name("HONG KONG ACADEMY OF FINE ARTS"), "Hong Kong Academy of Fine Arts")

    def test_keeps_acronyms_and_tokens_with_digits(self):
        self.assertEqual(P.clean_name("MTR TAI PO MARKET STATION"), "MTR Tai Po Market Station")
        self.assertEqual(P.clean_name("SHOP 2A, G/F, 1 GAGE STREET"), "Shop 2A, G/F, 1 Gage Street")
        self.assertEqual(P.clean_name("YMCA COLLEGE"), "YMCA College")

    def test_apostrophe_and_hyphen(self):
        self.assertEqual(P.clean_name("WATSON'S THE CHEMIST"), "Watson's the Chemist")
        self.assertEqual(P.clean_name("TSUEN WAN-NORTH"), "Tsuen Wan-North")

    def test_brand_spellings(self):
        self.assertEqual(P.clean_name("7-ELEVEN FOOD STORE"), "7-Eleven Food Store")
        self.assertEqual(P.clean_name("PARK'N SHOP"), "PARKnSHOP")
        self.assertEqual(P.clean_name("Park'N Shop"), "PARKnSHOP")
        self.assertEqual(P.clean_name("AEON STYLE KORNHILL"), "AEON Style Kornhill")
        self.assertEqual(P.clean_name("YATA SUPERMARKET"), "YATA Supermarket")

    def test_leaves_mixed_case_alone(self):
        self.assertEqual(P.clean_name("Market Place by Jasons"), "Market Place by Jasons")
        self.assertEqual(P.clean_name("惠康"), "惠康")

    def test_placeholders_become_blank(self):
        for t in ("No Record", "(NO RECORD FOUND)", "(沒有記錄)", "沒有記錄", "N.A.", ""):
            self.assertEqual(P.clean_name(t), "", t)

    def test_split_names(self):
        self.assertEqual(P.split_names("百佳", "百佳"), ("", "百佳"))
        self.assertEqual(P.split_names("PARKnSHOP", "PARKnSHOP"), ("PARKnSHOP", ""))
        self.assertEqual(P.split_names("Wellcome", "惠康"), ("Wellcome", "惠康"))


class Brands(unittest.TestCase):
    def check(self, expected, *fields):
        self.assertEqual(P.match_brand(*fields)[0], expected, fields)

    def test_convenience(self):
        self.check("7-Eleven", "7-ELEVEN FOOD STORE (TAI PO)")
        self.check("7-Eleven", "", "七.十一便利店")
        self.check("7-Eleven", "7-11")
        self.check("Circle K", "CIRCLE K CONV. STORES")
        self.check("Circle K", "", "OK便利店-翠寧花園")

    def test_supermarket_banners_before_parent(self):
        self.check("Fusion", "fusion by PARKnSHOP")
        self.check("International", "International by PARKnSHOP")
        self.check("PARKnSHOP", "PARK'N SHOP")
        self.check("PARKnSHOP", "", "百佳超級市場")
        self.check("Living Plaza by AEON", "LIVING PLAZA BY AEON")
        self.check("AEON", "AEON STYLE Kornhill-Supermarket")
        self.check("Market Place", "Market Place by Jasons")
        self.check("Wellcome", "WELLCOME SUPERMARKET")
        self.check("759 Store", "", "759阿信屋")

    def test_health_and_beauty(self):
        self.check("Mannings", "MANNINGS PLUS")
        self.check("Watsons", "WATSON'S THE CHEMIST")
        self.check("Sa Sa", "SA SA COSMETIC COMPANY LIMITED")
        self.check("Japan Home Centre", "JHC")

    def test_no_false_matches(self):
        self.check("", "Taste of Asia Restaurant")
        self.check("", "Welcome Restaurant")
        self.check("", "FU MING DISPENSARY")
        self.check("", "Watsons Water")
        self.check("", "No. 7590 Lot")

    def test_inferred_brand_needs_five(self):
        fs = [item("fehd", en="Tong Shing Bakery") for _ in range(5)] + [item("fehd", en="Bakery")] * 6
        fs += [item("fehd", en="Lonely Shop") for _ in range(4)]
        added = P.infer_brands(fs)
        self.assertEqual(added, {"Tong Shing Bakery": 5})
        self.assertEqual(fs[-1]["b"], "")


class Dedupe(unittest.TestCase):
    def test_same_brand_within_40m_merges_and_keeps_first(self):
        gov = item("igeocom", en="7-Eleven-Tai Po", b="7-Eleven", a="Shop 1, Tai Po")
        osm = item("osm", en="7-Eleven", b="7-Eleven", lat=north(22.3, 30), tc="7-11")
        out = P.dedupe([gov, osm])
        self.assertEqual(len(out), 1)
        self.assertEqual(out[0]["src"], "igeocom")
        self.assertEqual(out[0]["lat"], 22.3)
        self.assertEqual(out[0]["tc"], "7-11")  # blank filled from the merged row

    def test_far_apart_stays_two(self):
        out = P.dedupe([item("igeocom", b="7-Eleven"), item("osm", b="7-Eleven", lat=north(22.3, 60))])
        self.assertEqual(len(out), 2)

    def test_different_brand_stays_two(self):
        out = P.dedupe([item("igeocom", b="7-Eleven"), item("osm", b="Circle K", lat=north(22.3, 5))])
        self.assertEqual(len(out), 2)

    def test_same_source_never_merges(self):
        out = P.dedupe([item("igeocom", b="7-Eleven"), item("igeocom", b="7-Eleven", lat=north(22.3, 10))])
        self.assertEqual(len(out), 2)

    def test_one_row_per_source_closest_first(self):
        a = item("igeocom", b="Wellcome")
        b = item("igeocom", b="Wellcome", lat=north(22.3, 35))
        c = item("drugoffice", b="Wellcome", lat=north(22.3, 33))
        out = P.dedupe([a, b, c])
        self.assertEqual(len(out), 2)
        merged = [k for k in out if len(k["_srcs"]) == 2]
        self.assertEqual(merged[0]["lat"], b["lat"])  # c went to the nearer b

    def test_unbranded_merges_on_name(self):
        out = P.dedupe([item("drugoffice", en="FU MING DISPENSARY"),
                        item("osm", en="Fu Ming Dispensary", lat=north(22.3, 20))])
        self.assertEqual(len(out), 1)

    def test_far_apart_with_matching_address_merges(self):
        a = item("igeocom", b="7-Eleven", a="Shop No. 96, Level 1, Uptown Plaza, Tai Po, N.T.")
        b = item("drugoffice", b="7-Eleven", lat=north(22.3, 300), a="SHOP NO.96, LEVEL 1, UPTOWN PLAZA, TAI PO, NT")
        self.assertEqual(len(P.dedupe([a, b])), 1)
        c = item("drugoffice", b="7-Eleven", lat=north(22.3, 300), a="G/F, 7 SHING ON STREET, SHAU KEI WAN")
        self.assertEqual(len(P.dedupe([a, c])), 2)

    def test_merge_loose_and_register_only(self):
        kept = P.dedupe([item("igeocom", b="7-Eleven"), item("drugoffice", b="7-Eleven", lat=north(22.3, 120))])
        self.assertEqual(len(kept), 2)
        self.assertEqual(len(P.merge_loose(kept, 150)), 1)
        many = [item("igeocom", b="7-Eleven", lon=114.0 + i * 0.01) for i in range(20)]
        many.append(item("osm", b="7-Eleven", lat=22.45))
        kept, dropped = P.register_only(P.dedupe(many))
        self.assertEqual(len(kept), 20)
        self.assertEqual(dropped["7-Eleven"], 1)


if __name__ == "__main__":
    unittest.main()
