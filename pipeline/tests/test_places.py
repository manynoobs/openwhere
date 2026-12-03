"""Tests for pipeline/places.py: name cleaning, brand table and de-duplication.

    python3 -m unittest pipeline/tests/test_places.py
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import places as P  # noqa: E402
import hkaddress as H  # noqa: E402

SCRAPER = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
                       "hk-catering-scraper")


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
        for t in ("No Record", "(NO RECORD FOUND)", "(沒有記錄)", "沒有記錄", "沒有紀錄", "(Not provided)", "N.A.", ""):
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



def loc_row(banner, name_en="", name_tc="", addr_en="", addr_tc="", lat="22.3", lon="114.17", how="locator"):
    return {"banner": banner, "name_en": name_en, "name_tc": name_tc, "address_en": addr_en, "address_tc": addr_tc,
            "lat": lat, "lon": lon, "placed_by": how if lat else ""}


class Locators(unittest.TestCase):
    """A chain's own store list decides where its branches are."""

    def loc(self, *rows, src="loc_wellcome"):
        placed, unplaced = P.locator_rows(list(rows), src)
        return placed, unplaced

    def test_same_premises_register_overrides_remote_locator(self):
        address = "Shop 103, G/F, Example Plaza, 18 Example Road"
        listed, _ = self.loc(loc_row("7-Eleven", addr_en=address), src="loc_7eleven")
        gov = item("igeocom", b="7-Eleven", lat=north(22.3, 3400), a=address)
        kept, _, _ = P.finish(listed + [gov], ("igeocom",), {"7-Eleven"})
        self.assertEqual(len(kept), 1)
        self.assertEqual(kept[0]["lat"], gov["lat"])

    def test_remote_locator_defers_to_same_address_licence(self):
        address = "Shop 103, G/F, Example Plaza, 18 Example Road"
        for distance in (100, 3400):
            with self.subTest(distance=distance):
                listed, _ = self.loc(loc_row("7-Eleven", addr_en=address), src="loc_7eleven")
                licence = item("fehd", b="7-Eleven", lat=north(22.3, distance), a=address)
                kept, _, _ = P.finish(listed + [licence], (), {"7-Eleven"})
                self.assertEqual(len(kept), 1)
                self.assertEqual(kept[0]["lat"], licence["lat"] if distance > 300 else listed[0]["lat"])

    def test_same_address_beats_nearby_unrelated_locator(self):
        address = "Room VA206, 2/F, Example University Building"
        listed, _ = self.loc(loc_row("7-Eleven", addr_en=address),
                            loc_row("7-Eleven", addr_en="Kiosk 9, Other Station", lat=str(north(22.3, 4000))),
                            src="loc_7eleven")
        gov = item("igeocom", b="7-Eleven", a=address)
        wrong = item("drugoffice", b="7-Eleven", a=address, lat=north(22.3, 4000))
        kept, _, _ = P.finish(listed + [gov, wrong], ("igeocom",), {"7-Eleven"})
        self.assertEqual(len(kept), 2)
        branch = next(p for p in kept if p["a"] == address)
        kiosk = next(p for p in kept if p["a"] != address)
        self.assertEqual(branch["_srcs"], {"loc_7eleven", "igeocom", "drugoffice"})
        self.assertEqual(kiosk["_srcs"], {"loc_7eleven"})
        self.assertEqual(branch["lat"], gov["lat"])
        self.assertEqual(kiosk["_addrs"], [(kiosk["a"], kiosk["lat"], kiosk["lon"])])

    def test_repeated_listed_premises_is_one_branch(self):
        listed, _ = self.loc(loc_row("7-Eleven", addr_en="Shop 3, G/F, Example Plaza"),
                            loc_row("7-Eleven", addr_en="Shop No. 3, Ground Floor, Example Plaza",
                                    lat=str(north(22.3, 4000))), src="loc_7eleven")
        kept, _, _ = P.finish(listed, (), {"7-Eleven"})
        self.assertEqual(len(kept), 1)

    def test_shared_mall_or_generic_building_name_does_not_merge_distinct_sites(self):
        pairs = [
            ("Shop 3, Example Plaza, Phase 1, 10 Example Road", "Shop 3, Example Plaza, Phase 2, 20 Example Road"),
            ("Shop 1, Carpark Building, East Court", "Shop 1, Carpark Building, West Court"),
        ]
        for a, b in pairs:
            with self.subTest(a=a, b=b):
                listed, _ = self.loc(loc_row("Wellcome", addr_en=a), loc_row("Wellcome", addr_en=b))
                kept, _, _ = P.finish(listed, (), {"Wellcome"})
                self.assertEqual(len(kept), 2)

    def test_exact_unparsed_premises_prefers_address_position_for_large_disagreement(self):
        address = "Kiosk XYZ-11 at the Campus"
        own = loc_row("Wellcome", addr_en=address)
        resolved = loc_row("Wellcome", addr_en=address, how="als", lat=str(north(22.3, 1600)))
        for rows in ((own, resolved), (resolved, own)):
            with self.subTest(rows=rows):
                listed, _ = self.loc(*rows)
                kept, _, _ = P.finish(listed, (), {"Wellcome"})
                self.assertEqual(len(kept), 1)
                self.assertAlmostEqual(kept[0]["lat"], float(resolved["lat"]))

    def test_nearby_distinct_shops_and_floors_stay_separate(self):
        for other in ("Shop 1116, 1/F, Example Mall, 8 Example Road",
                      "Shop G19, 1/F, Example Mall, 8 Example Road",
                      "Shop G19, G/F, Other Mall, 10 Other Road"):
            with self.subTest(other=other):
                listed, _ = self.loc(loc_row("7-Eleven", addr_en="Shop G19, G/F, Example Mall, 8 Example Road"),
                                    loc_row("7-Eleven", addr_en=other, lat=str(north(22.3, 20))), src="loc_7eleven")
                gov = item("igeocom", b="7-Eleven", a=other, lat=north(22.3, 1))
                kept, _, _ = P.finish(listed + [gov], (), {"7-Eleven"})
                self.assertEqual(len(kept), 2)
                matching = next(p for p in kept if p["a"] == other)
                self.assertIn("igeocom", matching["_srcs"])
                # Both matching passes must refuse a near row naming a different unit.
                self.assertEqual(len(P.merge_loose(P.dedupe([listed[0], gov]))), 2)

    def test_rows_take_brand_category_and_names(self):
        placed, unplaced = self.loc(loc_row("Wellcome", "Belcher's Street", "卑路乍街", "G/F, 46A Belcher's Street"),
                                    loc_row("Daiso", "DAISO Japan Tai Po Shop", "", "Shop 1, Tai Po", lat=""),
                                    loc_row("KOMEDA's Coffee", "KOMEDA'S Coffee AEON STYLE Kornhill"))
        self.assertEqual(len(placed), 1)
        w = placed[0]
        self.assertEqual((w["c"], w["k"], w["b"]), ("supermarket", "supermarket", "Wellcome"))
        self.assertEqual((w["en"], w["tc"]), ("Wellcome Belcher's Street", "惠康 卑路乍街"))
        self.assertEqual([(u["c"], u["b"]) for u in unplaced], [("household", "Daiso")])  # cafe counter left out
        snack, _ = self.loc(loc_row("759 Store", "759 Store Tai Po Store"), src="loc_759")
        self.assertEqual((snack[0]["c"], snack[0]["k"]), ("supermarket", "snack"))

    def test_listed_branch_absorbs_register_rows_and_unlisted_place_is_dropped(self):
        listed, _ = self.loc(loc_row("Wellcome", "Tai Po", addr_en="Shop 1, G/F, Uptown Plaza, Tai Po"))
        gov = item("igeocom", en="Wellcome", b="Wellcome", lat=north(22.3, 25), a="Shop 1, Uptown Plaza, Tai Po")
        permit = item("fehd_permit", en="Wellcome", b="Wellcome", lat=north(22.3, 900), a="Shop 9, Fu Heng, Tai Po")
        osm = item("osm", en="Wellcome", b="Wellcome", lat=north(22.3, 2000))
        other = item("igeocom", en="PARKnSHOP", b="PARKnSHOP", lat=north(22.3, 5000))
        kept, dropped, stale = P.finish(listed + [gov, permit, osm, other], ("igeocom",), {"Wellcome"})
        brands = sorted(k["b"] for k in kept)
        self.assertEqual(brands, ["PARKnSHOP", "Wellcome"])
        w = next(k for k in kept if k["b"] == "Wellcome")
        self.assertEqual(w["src"], "loc_wellcome")
        self.assertEqual(w["_srcs"], {"loc_wellcome", "igeocom"})
        self.assertEqual(w["lat"], gov["lat"])  # the register's position ranks before the list's own
        self.assertEqual(stale["Wellcome"], 2)  # the permit-only and the OSM-only place
        self.assertEqual(sum(dropped.values()), 0)

    def test_every_listed_branch_stays_even_when_close(self):
        a = loc_row("7-Eleven", addr_en="Shop A, 1 Nathan Road")
        b = loc_row("7-Eleven", addr_en="Shop B, 5 Nathan Road", lat=str(north(22.3, 20)))
        listed, _ = self.loc(a, b, src="loc_7eleven")
        gov = item("igeocom", en="7-Eleven", b="7-Eleven", lat=north(22.3, 10))
        kept, _d, stale = P.finish(listed + [gov], ("igeocom",), {"7-Eleven"})
        self.assertEqual(len(kept), 2)
        self.assertEqual(sum(stale.values()), 0)
        self.assertEqual(sum("igeocom" in k["_srcs"] for k in kept), 1)

    def test_place_with_a_listed_position_keeps_it_over_an_address_lookup(self):
        listed, _ = self.loc(loc_row("Kai Bo", addr_en="G/F, 210 Aberdeen Main Road", how="als"), src="loc_kai_bo")
        lic = item("fehd", en="Kai Bo", b="Kai Bo", lat=north(22.3, 30))
        kept, _d, _s = P.finish(listed + [lic], ("fehd",), {"Kai Bo"})
        self.assertEqual(kept[0]["lat"], lic["lat"])  # a licence's position ranks before a looked-up address

    def test_register_rule_still_applies_to_chains_without_a_list(self):
        many = [item("igeocom", b="PARKnSHOP", lon=114.0 + i * 0.01) for i in range(20)]
        many.append(item("fehd_permit", b="PARKnSHOP", lat=22.45))
        kept, dropped, stale = P.finish(many, ("igeocom",), {"Wellcome"})
        self.assertEqual((len(kept), dropped["PARKnSHOP"], sum(stale.values())), (20, 1, 0))

    def test_unplaced_branch_takes_position_of_same_brand_row_at_same_premises(self):
        _, unplaced = self.loc(loc_row("759 Store", "Wan Tsui", addr_en="Shop No. 111, 1/F., Wan Tsui Shopping Centre, "
                                       "Chai Wan", lat=""),
                               loc_row("759 Store", "Lok Wah", addr_en="Shop No. 306, 3/F., Lok Wah Shopping Centre", lat=""),
                               src="loc_759")
        permit = item("fehd_permit", b="759 Store", lat=22.26, lon=114.24,
                      a="SHOP 111, 1/F, WAN TSUI SHOPPING CENTRE, WAN TSUI ESTATE, CHAI WAN")
        other_shop = item("osm", b="759 Store", lat=22.32, lon=114.22, a="Shop 101, Lok Wah Shopping Centre")
        placed = P.place_by_brand(unplaced, [permit, other_shop])
        self.assertEqual([p["en"] for p in placed], ["759 Store Wan Tsui"])
        self.assertEqual((placed[0]["lat"], placed[0]["lon"]), (22.26, 114.24))
        self.assertIsNone(unplaced[1]["lat"])  # another shop in the same centre is not the same branch


def fehd_row(source, code, en, tc, addr_en, addr_tc="", lat="22.3", lon="114.17", lic="1"):
    return {"source": source, "type_code": code, "licence_no": lic, "name_en": en, "name_tc": tc,
            "address_en": addr_en, "address_tc": addr_tc, "lat": lat, "lon": lon}


class Addresses(unittest.TestCase):
    def test_same_shop_written_two_ways(self):
        a = H.parse("PORTION OF SHOP NOS 19 AND 20A (PORTION) 1/F, INDIHOME, 138 YEUNG UK ROAD, TSUEN WAN")
        b = H.parse("PORTION OF SHOP NOS. 19 & 20A (PORTION A), 1/F, INDIHOME, 138 YEUNG UK RD, TSUEN WAN, NT")
        self.assertEqual(H.relation(a, b), "premises")

    def test_same_building_other_shop(self):
        a = H.parse("SHOP 10, G/F, POLLY COURT, 53 BULKELEY STREET, HUNG HOM, KOWLOON")
        b = H.parse("SHOP NO.2, G/F, POLLY COURT, 53 BULKELEY ST, HUNGHOM, KOWLOON")
        self.assertEqual(H.relation(a, b), "building")

    def test_other_building(self):
        a = H.parse("G/F, 286 LAI CHI KOK ROAD, SHAM SHUI PO")
        b = H.parse("G/F, 290 LAI CHI KOK ROAD, SHAM SHUI PO")
        self.assertEqual(H.relation(a, b), "")

    def test_number_ranges_and_lists(self):
        p = H.parse("SHOP NOS. G26-G31 (PORTION) ON GROUND FLOOR, TAI ON BUILDING, NO. 57-87 SHAU KEI WAN ROAD")
        self.assertIn("s:SHAU KEI WAN ROAD:61", p["keys"])
        self.assertIn("G28", p["shops"])
        self.assertEqual(p["floors"], {"GF"})
        p = H.parse("SHOP NO. 1, G/F, WINDLAND BUILDING, 1A-1F, 1, 3, 13, SHIU CHE KWUN STREET, YUEN LONG")
        self.assertIn("s:SHIU CHE KWUN STREET:13", p["keys"])
        self.assertIn("s:SHIU CHE KWUN STREET:1A", p["keys"])
        self.assertEqual(p["shops"], {"1"})
        p = H.parse("Shop Nos. A2, A3 & A4, G/F, Yun Kai Building, Nos. 466-472 Nathan Road")
        self.assertEqual(p["shops"], {"A2", "A3", "A4"})

    def test_bare_shop_code_before_floor_is_not_the_whole_ground_floor(self):
        shop = H.parse("G19, Ground Floor, One Sky Mall, 8 Tin Sau Road")
        lobby = H.parse("G/F, Sky One Hostel Lobby, 8 Tin Sau Road")
        self.assertEqual(shop["shops"], {"G19"})
        self.assertEqual(H.relation(shop, lobby), "building")
        self.assertEqual(H.relation(shop, H.parse("Shop G19, G/F, 8 Tin Sau Road")), "premises")

    def test_chinese_street_number(self):
        a = H.parse("", "新界元朗鳳翔路 69 號 建輝大廈地下18號舖位")
        b = H.parse("", "元朗鳳翔路69號地下")
        self.assertTrue(a["keys"] & b["keys"])

    def test_no_shop_no_floor_detail_is_building_only(self):
        a = H.parse("G/F, 22 YEE ON STREET, KWUN TONG")
        b = H.parse("1/F, 22 YEE ON STREET, KWUN TONG")
        self.assertEqual(H.relation(a, b), "building")
        self.assertEqual(H.relation(a, H.parse("G/F., 22 YEE ON ST, KWUN TONG, KOWLOON")), "premises")

    def test_query_text_drops_shop_and_floor(self):
        self.assertEqual(H.query_text("SHOP NO. 18, G/F, KIN FAI BUILDING, 69 FUNG CHEUNG ROAD, YUEN LONG"),
                         "KIN FAI BUILDING, 69 FUNG CHEUNG ROAD, YUEN LONG")


class AddressLookupCheck(unittest.TestCase):
    """fehd.py keeps an Address Lookup Service answer only when it names the written building or street number."""

    @classmethod
    def setUpClass(cls):
        sys.path.insert(0, SCRAPER)
        import fehd  # noqa: E402
        cls.fehd = fehd

    @staticmethod
    def answer(street, no, building="", score=85.0, chi_street="", lat="22.31544", lon="114.22249"):
        return {"SuggestedAddress": [{"Address": {"PremisesAddress": {
            "EngPremisesAddress": {"BuildingName": building, "EngStreet": {"StreetName": street, "BuildingNoFrom": no}},
            "ChiPremisesAddress": {"ChiStreet": {"StreetName": chi_street, "BuildingNoFrom": no}},
            "GeospatialInformation": {"Latitude": lat, "Longitude": lon}}},
            "ValidationInformation": {"Score": score}}]}

    def test_agreeing_street_number(self):
        parsed = H.parse("G/F, 22-26 YEE ON STREET, KWUN TONG, KOWLOON")
        got = self.fehd.als_check(self.answer("YEE ON STREET", "23"), parsed, "")
        self.assertEqual(got["agree"], ["street"])
        self.assertAlmostEqual(got["lat"], 22.31544)

    def test_other_street_is_not_agreement(self):
        # the service's best guess for a shopping centre it does not know: a village street far away
        parsed = H.parse("SHOP NO. S101, 1/F, CHUK YUEN SHOPPING CENTRE, CHUK YUEN ESTATE, WONG TAI SIN")
        got = self.fehd.als_check(self.answer("WONG CHUK YUEN", "101", score=77.0), parsed, "")
        self.assertEqual(got["agree"], [])

    def test_building_name_agreement(self):
        parsed = H.parse("SHOP NO. 18, G/F, KIN FAI BUILDING, YUEN LONG")
        got = self.fehd.als_check(self.answer("FUNG CHEUNG ROAD", "69", building="KIN FAI BUILDING"), parsed, "")
        self.assertIn("name", got["agree"])

    def test_no_answer(self):
        self.assertIsNone(self.fehd.als_check({"SuggestedAddress": []}, H.parse("1 X ROAD"), ""))


class PinToBuildings(unittest.TestCase):
    MALL = (22.46483, 114.00302)

    def unit(self, shop, lat=MALL[0], lon=MALL[1]):
        return {"geometry": {"coordinates": [lon, lat]},
                "properties": {"en": "SHOP %s, 1/F, ONE SKY MALL, 8 TIN SAU ROAD, TIN SHUI WAI" % shop}}

    def pin(self, lat, lon, src="loc_7eleven"):
        return {"b": "7-Eleven", "src": src, "lat": lat, "lon": lon,
                "a": "Shop No. 1116, 1/F, One Sky Mall, No. 8 Tin Sau Road, Tin Shui Wai"}

    def anchors(self, units):
        return P.building_anchors(units)

    def test_moves_a_pin_a_few_hundred_metres_off(self):
        a = self.anchors([self.unit(s) for s in ("1010", "1012", "1017")])
        p = self.pin(22.46548, 113.99897)  # about 420 m west of the mall
        moved, held = P.pin_to_buildings([p], a)
        self.assertEqual((moved, held), ([p], []))
        self.assertEqual((p["lat"], p["lon"]), self.MALL)

    def test_leaves_a_close_pin_alone(self):
        a = self.anchors([self.unit(s) for s in ("1010", "1012", "1017")])
        p = self.pin(22.4650, 114.0040)  # about 100 m
        self.assertEqual(P.pin_to_buildings([p], a), ([], []))
        self.assertEqual(p["lon"], 114.0040)

    def test_holds_a_long_move_for_a_person(self):
        a = self.anchors([self.unit(s) for s in ("1010", "1012", "1017")])
        p = self.pin(22.37, 114.10)
        moved, held = P.pin_to_buildings([p], a)
        self.assertEqual(moved, [])
        self.assertEqual(len(held), 1)
        self.assertEqual(p["lat"], 22.37)

    def test_needs_three_licences_that_agree(self):
        self.assertEqual(self.anchors([self.unit("1010"), self.unit("1012")]), {})
        split = [self.unit("1010"), self.unit("1012"), self.unit("1017", 22.37, 114.10)]
        self.assertEqual(self.anchors(split), {})

    def test_a_merged_licence_keeps_the_pin(self):
        a = self.anchors([self.unit(s) for s in ("1010", "1012", "1017")])
        p = self.pin(22.46548, 113.99897)
        p["_srcs"] = {"loc_7eleven", "fehd"}
        self.assertEqual(P.pin_to_buildings([p], a), ([], []))

    def test_only_store_list_pins(self):
        a = self.anchors([self.unit(s) for s in ("1010", "1012", "1017")])
        p = self.pin(22.46548, 113.99897, src="igeocom")
        self.assertEqual(P.pin_to_buildings([p], a), ([], []))


class LocatorNameRule(unittest.TestCase):
    """Store lists only: a building or estate name alone is kept from a score of 60, in the branch's
    district and within 300 m of a mapped feature carrying that name where one exists; FEHD permits
    keep needing 70 for a name alone."""

    @classmethod
    def setUpClass(cls):
        sys.path.insert(0, SCRAPER)
        sys.path.insert(0, os.path.join(os.path.dirname(SCRAPER), "hk-places-scraper"))
        import fehd  # noqa: E402
        import locators  # noqa: E402
        cls.fehd, cls.loc = fehd, locators

    def check(self, score, building="WAN TSUI SHOPPING CENTRE", chi_building="環翠商場", lat="22.26288", lon="114.23825"):
        body = AddressLookupCheck.answer("WAH HA STREET", "1", building=building, score=score, lat=lat, lon=lon)
        body["SuggestedAddress"][0]["Address"]["PremisesAddress"]["ChiPremisesAddress"]["BuildingName"] = chi_building
        parsed = H.parse("Shop No. 111, 1/F., Wan Tsui Shopping Centre, Chai Wan", "柴灣環翠商場1樓111號舖")
        return self.fehd.als_check(body, parsed, "柴灣環翠商場1樓111號舖", "Shop No. 111, 1/F., Wan Tsui Shopping Centre")

    def feats(self, lat=22.2627, lon=114.2387, name="Wan Tsui Shopping Centre", tc="環翠商場"):
        return [({self.loc.name_key(name, H._norm), self.loc.name_key(tc, H._norm)}, lat, lon)]

    def test_names_that_agreed_are_reported(self):
        res = self.check(63.29)
        self.assertEqual(set(res["agree"]), {"name", "name_tc"})
        self.assertEqual(res["names"], ["WANTSUISHOPPINGCENTRE", "環翠商場"])

    def test_permits_still_need_70_for_a_name_alone(self):
        self.assertFalse(self.fehd.als_accept(self.check(63.29)))
        self.assertTrue(self.fehd.als_accept(self.check(70.0)))

    def test_store_list_name_from_60_near_the_named_centre(self):
        near = lambda lat, lon: True  # noqa: E731
        self.assertTrue(self.loc.name_accept(self.check(63.29), near, self.feats()))
        self.assertTrue(self.loc.name_accept(self.check(60.0), near, self.feats()))
        self.assertFalse(self.loc.name_accept(self.check(59.9), near, self.feats()))

    def test_store_list_name_needs_the_district(self):
        self.assertFalse(self.loc.name_accept(self.check(63.29), lambda lat, lon: False, self.feats()))

    def test_store_list_name_needs_the_named_centre_within_300_m(self):
        near = lambda lat, lon: True  # noqa: E731
        far = self.feats(lat=22.2627 + 0.004)  # about 450 m north
        self.assertFalse(self.loc.name_accept(self.check(63.29), near, far))
        # a feature of another name far away does not count against it; no named feature at all is enough
        self.assertTrue(self.loc.name_accept(self.check(63.29), near, self.feats(lat=22.4, name="Fu Shin Shopping Centre",
                                                                                   tc="富善商場")))

    def test_store_list_rule_needs_name_only_agreement_and_features(self):
        near = lambda lat, lon: True  # noqa: E731
        res = self.check(63.29, building="SOMEWHERE ELSE", chi_building="別處")
        self.assertFalse(self.loc.name_accept(res, near, self.feats()))  # nothing agreed
        self.assertFalse(self.loc.name_accept(self.check(63.29), near, None))  # feature files missing: not used

    def test_generic_names_do_not_count(self):
        res = {"lat": 22.3, "lon": 114.2, "score": 65.0, "agree": ["name_tc"], "names": ["購物中心"]}
        self.assertFalse(self.loc.name_accept(res, lambda lat, lon: True, []))


class PermitNamedPlaces(unittest.TestCase):
    """fehd.py permits, last step: a permit whose written building is a shopping centre or market of
    the map's own layers takes that place's position (building_match)."""

    @classmethod
    def setUpClass(cls):
        sys.path.insert(0, SCRAPER)
        import fehd  # noqa: E402
        cls.fehd = fehd

    def layers(self, tmp, malls=(), markets=()):
        cats = {layer: [{"c": layer, "k": k, "en": en, "tc": "", "lat": lat, "lon": lon} for en, k, lat, lon in rows]
                for layer, rows in (("mall", malls), ("market", markets))}
        return self.fehd.named_places(cats)

    def counts(self, district="Yau Tsim", lat=22.2984, lon=114.1681, n=5):
        rows = [{"placed_by": "licence", "district": district, "lat": str(lat), "lon": str(lon)}] * n
        return self.fehd.DistrictCounts(rows)

    def permit(self, address, district="Yau Tsim"):
        return {"district": district}, H.parse(address)

    def test_shop_far_from_its_named_centre_uses_the_centre(self):
        from unittest.mock import patch
        placer = self.fehd.PermitPlacer.__new__(self.fehd.PermitPlacer)
        placer.named = self.layers(None, malls=[("Example Shopping Centre", "mall", 22.2984, 114.1681)])
        placer.counts = self.counts()
        placer.refs, placer.by_key, placer.districts = [], {}, self.fehd.Districts([])
        permit = {"address_en": "G8, G/F, Example Shopping Centre", "address_tc": "", "district": "Yau Tsim"}
        stray = (22.36, 114.2, "address_match", {"en": permit["address_en"], "from": "pharmacy"})
        with patch.object(self.fehd, "match_address", return_value=stray):
            point, _, _ = placer.place(permit, {}, {"missing": 0}, no_lookup=True)
        self.assertEqual(point, [22.2984, 114.1681, "building_match"])

    def test_hostel_lobby_needs_matching_name_and_street_number(self):
        named = self.fehd.named_places({"lodging": [{"en": "Harbour Hostel", "a": "8 Sample Road",
                                                     "lat": 22.2984, "lon": 114.1681}]})
        for name, street, matches in (("Harbour Hostel", "8", True), ("Harbour Hostel", "18", False),
                                      ("Hill Hostel", "8", False)):
            address = f"G/F, {name} Lobby, {street} Sample Road"
            r, parsed = self.permit(address)
            r["address_en"] = address
            got = self.fehd.match_named_place(r, parsed, named, self.counts())
            self.assertEqual(bool(got), matches)

    def test_named_centre_gives_its_position(self):
        import tempfile
        with tempfile.TemporaryDirectory() as t:
            named = self.layers(t, malls=[("Harbour City", "mall", 22.29835, 114.1681),
                                          ("AEON Store-Department store", "department_store", 22.3, 114.2)],
                                markets=[("Shun Lee Market", "other_market", 22.33187, 114.22537)])
        r, parsed = self.permit("SHOP 3001-A8, LEVEL 3 , HARBOUR CITY, TSIM SHA TSUI, KOWLOON")
        got = self.fehd.match_named_place(r, parsed, named, self.counts())
        self.assertEqual((got[0], got[1], got[2]), (22.29835, 114.1681, "building_match"))
        self.assertNotIn("n:AEONSTOREDEPARTMENTSTORE", named)  # department stores are not buildings
        r, parsed = self.permit("SHOP NO. 25, SHUN LEE MARKET, KWUN TONG, KOWLOON", "Kwun Tong")
        got = self.fehd.match_named_place(r, parsed, named, self.counts("Kwun Tong", 22.332, 114.225))
        self.assertEqual(got[3][2], "Shun Lee Market")

    def test_other_district_or_stray_licence_is_refused(self):
        import tempfile
        with tempfile.TemporaryDirectory() as t:
            named = self.layers(t, malls=[("Harbour City", "mall", 22.29835, 114.1681)])
        r, parsed = self.permit("SHOP 1, HARBOUR CITY, TSIM SHA TSUI", "Tai Po")
        self.assertIsNone(self.fehd.match_named_place(r, parsed, named, self.counts()))
        stray = self.counts("Tai Po", n=1)  # one Tai Po licence placed there is not enough
        self.assertIsNone(self.fehd.match_named_place(r, parsed, named, stray))

    def test_generic_or_scattered_names_are_refused(self):
        import tempfile
        with tempfile.TemporaryDirectory() as t:
            named = self.layers(t, malls=[("Commercial Complex", "mall", 22.2829, 114.2217),
                                          ("Ching Long Shopping Centre", "ha_mall", 22.3316, 114.2031),
                                          ("Ching Long Shopping Centre", "mall", 22.3331, 114.2040)])
        self.assertNotIn("n:COMMERCIALCOMPLEX", named)
        r, parsed = self.permit("SHOP A028, G/F, CHING LONG SHOPPING CENTRE, KOWLOON CITY", "Kowloon City")
        near = self.counts("Kowloon City", 22.332, 114.203)
        self.assertIsNone(self.fehd.match_named_place(r, parsed, named, near))  # two points about 190 m apart

    def test_address_naming_no_mapped_centre_is_left(self):
        import tempfile
        with tempfile.TemporaryDirectory() as t:
            named = self.layers(t, malls=[("Harbour City", "mall", 22.29835, 114.1681)])
        r, parsed = self.permit("SHOP NO. 48, T.M. PARIS LONDON NEW YORK CINEMA SHOPPING CENTRE, TUEN MUN", "Tuen Mun")
        self.assertIsNone(self.fehd.match_named_place(r, parsed, named, self.counts("Tuen Mun")))


class PermitLastTries(unittest.TestCase):
    """fehd.py permits, after every other step: a railway station, a bus terminus or pier named
    exactly, or a further iGeoCom record or Drug Office row at the written address."""

    @classmethod
    def setUpClass(cls):
        sys.path.insert(0, SCRAPER)
        import fehd  # noqa: E402
        cls.fehd = fehd

    IG = [{"type": "RSN", "name_en": "Mass Transit Railway Tsim Sha Tsui Station", "lat": "22.2975", "lon": "114.1722"},
          {"type": "RSN", "name_en": "Mass Transit Railway East Tsim Sha Tsui Station", "lat": "22.2952", "lon": "114.1747"},
          {"type": "RSN", "name_en": "Mass Transit Railway University Station", "lat": "22.4136", "lon": "114.2101"},
          {"type": "RSN", "name_en": "Mass Transit Railway Sha Tin Station", "lat": "22.3826", "lon": "114.1873"},
          {"type": "RSN", "name_en": "Mass Transit Railway Kowloon Station", "lat": "22.3049", "lon": "114.1615"},
          {"type": "BUS", "name_en": "MONG KOK (PARK AVENUE) BUS TERMINUS", "lat": "22.3205", "lon": "114.1640"},
          {"type": "BUS", "name_en": "TAI PO CENTRAL BUS TERMINUS", "lat": "22.4442", "lon": "114.1697"},
          {"type": "BUS", "name_en": "SAMPLE BUS TERMINUS", "lat": "22.30", "lon": "114.17"},
          {"type": "MIN", "name_en": "SAMPLE BUS TERMINUS", "lat": "22.31", "lon": "114.17"}]

    def counts(self, district, lat, lon, n=5):
        return self.fehd.DistrictCounts([{"placed_by": "licence", "district": district, "lat": str(lat),
                                          "lon": str(lon)}] * n)

    def station(self, address):
        return self.fehd.station_named(address, self.fehd.railway_stations(self.IG))

    def test_station_name_directly_before_station(self):
        for address, key in (("KIOSK TST 5 AT UNPAID CONCOURSE OF TSIM SHA TSUI MTR STATION, KOWLOON", "TSIMSHATSUI"),
                             ("SHOP NO. 25, EAST TSIM SHA TSUI STATION, KOWLOON", "EASTTSIMSHATSUI"),
                             ("SHOP 1, UNPAID CONCOURSE SHATIN KCR STATION, SHA TIN", "SHATIN"),
                             ("KIOSK NO. TST 12TSIM SHA TSUI MTR STATION, KOWLOON", "TSIMSHATSUI"),
                             ("SHOP KOW 88, KOWLOON STATION, AIRPORT EXPRESS LINE, TSIM SHA TSUI", "KOWLOON")):
            self.assertEqual(self.station(address), key, address)

    def test_station_inside_a_longer_name_or_next_to_a_terminus_is_not_read(self):
        for address in ("CONCESSION NO. HKU 3 AT HONG KONG UNIVERSITY STATION, HONG KONG",
                        "NEAR STAFF LOUNGE, G/F, WEST KOWLOON STATION BUS TERMINUS, WEST KOWLOON, KOWLOON",
                        "G/F, UNIVERSITY STATION PUBLIC TRANSPORT INTERCHANGE, SHA TIN",
                        "SHELL PETROLEUM FILING STATION, 3 SAN TAK STREET, TUEN MUN",
                        "SHOP TKW 4, MTR TO KWAN WAN STATION, KOWLOON CITY"):   # no such station
            self.assertIsNone(self.station(address), address)

    def test_station_point_must_be_among_the_districts_licences(self):
        stations = self.fehd.railway_stations(self.IG)
        r = {"address_en": "KIOSK TST 5, TSIM SHA TSUI MTR STATION, KOWLOON", "district": "Yau Tsim"}
        got = self.fehd.match_station(r, stations, self.counts("Yau Tsim", 22.2975, 114.1722))
        self.assertEqual(got[:3], (22.2975, 114.1722, "building_match"))
        self.assertIsNone(self.fehd.match_station(r, stations, self.counts("Sha Tin", 22.2975, 114.1722)))
        self.assertIsNone(self.fehd.match_station(r, stations, self.counts("Yau Tsim", 22.2975, 114.1722, n=2)))

    def test_terminus_named_exactly(self):
        transport = self.fehd.transport_places(self.IG)
        near = self.counts("Mong Kok", 22.3205, 114.1640)
        r = {"address_en": "G/F, MONG KOK (PARK AVENUE) BUS TERMINUS, HOI WANG ROAD", "district": "Mong Kok"}
        self.assertEqual(self.fehd.match_transport(r, transport, near)[3][2], "MONG KOK (PARK AVENUE) BUS TERMINUS")
        r = {"address_en": "G/F, MONG KOK (SAI YEE STREET) BUS TERMINUS, MONG KOK", "district": "Mong Kok"}
        self.assertIsNone(self.fehd.match_transport(r, transport, near))   # the bracket is part of the name
        r = {"address_en": "TAI PO CENTRAL BUS TERMINUS (OUTSIDE STAFF REST KIOSK), ON PO ROAD", "district": "Tai Po"}
        got = self.fehd.match_transport(r, transport, self.counts("Tai Po", 22.4442, 114.1697))
        self.assertEqual(got[:2], (22.4442, 114.1697))                    # a note after the name is not
        r = {"address_en": "SAMPLE BUS TERMINUS, KOWLOON", "district": "Yau Tsim"}
        self.assertIsNone(self.fehd.match_transport(r, transport, self.counts("Yau Tsim", 22.30, 114.17)))  # 1 km apart

    def more(self, ig=(), drug=()):
        refs = self.fehd.more_reference_points(list(ig), list(drug))
        by_key = {}
        for i, ref in enumerate(refs):
            for k in ref["parsed"]["keys"]:
                by_key.setdefault(k, []).append(i)
        return refs, by_key

    def match_more(self, address, refs, by_key, district="Kowloon City", lat=22.33, lon=114.19, localities=()):
        r = {"address_en": address, "address_tc": "", "district": district, "name_en": "", "name_tc": ""}
        return self.fehd.match_more(r, H.parse(address), refs, by_key, self.fehd.Districts([]),
                                    self.counts(district, lat, lon), set(localities))

    def test_igeocom_record_at_the_written_street_number(self):
        refs, by_key = self.more(ig=[{"type": "PFS", "name_en": "Esso", "address_en": "7 Kai Fuk Road, Kowloon Bay",
                                      "lat": "22.3301", "lon": "114.1952"}])
        got = self.match_more("ESSO MOBIL STATION, 7 KAI FUK ROAD, KOWLOON BAY, KOWLOON", refs, by_key, "Kwun Tong")
        self.assertEqual(got[:3], (22.3301, 114.1952, "building_match"))
        self.assertIsNone(self.match_more("ESSO STATION, 9 KAI FUK ROAD, KOWLOON BAY", refs, by_key, "Kwun Tong"))
        # Tai Po's licences are far from the point: another district's 7 Kai Fuk Road
        self.assertIsNone(self.match_more("ESSO MOBIL STATION, 7 KAI FUK ROAD", refs, by_key, "Tai Po", 22.45, 114.17))

    def test_drug_office_row_must_name_the_same_shop(self):
        refs, by_key = self.more(drug=[{"name_en": "X", "address_en": "SHOP NO. G01, G/F, KO LAI HOUSE, KO WANG COURT",
                                        "lat": "22.2980", "lon": "114.2360"}])
        at = ("Kwun Tong", 22.2980, 114.2360)
        got = self.match_more("SHOP NO. G01, G/F, KO LAI HOUSE, KO WANG COURT, YAU TONG", refs, by_key, *at)
        self.assertEqual(got[2], "address_match")
        self.assertIsNone(self.match_more("SHOP NO. G05, G/F, KO LAI HOUSE, KO WANG COURT", refs, by_key, *at))

    def test_generic_area_and_site_names_do_not_count(self):
        refs, by_key = self.more(
            ig=[{"type": "CVS", "name_en": "Circle K", "address_en": "Kiosk 1, MTR Station, Kowloon City",
                 "lat": "22.33", "lon": "114.19", "area_en": "Kowloon City"},
                {"type": "POB", "name_en": "Box", "address_en": "G/F, Core Building 2, Hong Kong Science Park",
                 "lat": "22.33", "lon": "114.19"}])
        localities = self.fehd.locality_keys([{"area_en": "Kowloon City", "district_en": "Kowloon City District"}])
        self.assertIn("n:KOWLOONCITY", localities)
        for address in ("SHOP TKW 4, MTR STATION, KOWLOON CITY, KOWLOON",
                        "G/F, BUILDING 8W, HONG KONG SCIENCE PARK, SHA TIN"):
            self.assertIsNone(self.match_more(address, refs, by_key, localities=localities), address)

    def test_last_tries_only_when_nothing_else_places(self):
        from unittest.mock import patch
        placer = self.fehd.PermitPlacer.__new__(self.fehd.PermitPlacer)
        placer.named, placer.counts = {}, self.counts("Yau Tsim", 22.2975, 114.1722)
        placer.refs, placer.by_key, placer.districts = [], {}, self.fehd.Districts([])
        placer.stations, placer.transport = self.fehd.railway_stations(self.IG), {}
        placer.more, placer.more_by_key, placer.localities = [], {}, set()
        permit = {"address_en": "KIOSK TST 5, TSIM SHA TSUI MTR STATION, KOWLOON", "address_tc": "",
                  "district": "Yau Tsim", "name_en": "", "name_tc": ""}
        point, entry, key = placer.place(permit, {}, {"missing": 0}, no_lookup=True)
        self.assertEqual((point, key), ([22.2975, 114.1722, "building_match"], "station"))
        shop = (22.2990, 114.1720, "address_match", {"en": "KIOSK TST 5", "tc": "", "from": "convenience"})
        with patch.object(self.fehd, "match_address", return_value=shop):
            point, _, key = placer.place(permit, {}, {"missing": 0}, no_lookup=True)
        self.assertEqual((point[2], key), ("address_match", "address_match"))


class PermitVenues(unittest.TestCase):
    """fehd.py permits, the very last try: a venue (theme park, racecourse, airport terminal,
    campus, club, school, park, market ...) named exactly as iGeoCom names it gives the permit the
    venue's point, method `venue`."""

    @classmethod
    def setUpClass(cls):
        sys.path.insert(0, SCRAPER)
        import fehd  # noqa: E402
        cls.fehd = fehd

    IG = [{"type": "AMK", "name_en": "Ocean Park Hong Kong", "lat": "22.24486", "lon": "114.17644"},
          {"type": "CPO", "name_en": "OCEAN PARK", "lat": "22.24821", "lon": "114.17468"},
          {"type": "AMK", "name_en": "Hong Kong Disneyland", "lat": "22.31274", "lon": "114.04212"},
          {"type": "HTL", "name_en": "DISNEY'S HOLLYWOOD HOTEL", "lat": "22.30895", "lon": "114.03704"},
          {"type": "RCO", "name_en": "Hong Kong Jockey Club Sha Tin Racecourse", "lat": "22.40115", "lon": "114.2063"},
          {"type": "AIR", "name_en": "Hong Kong International Airport", "lat": "22.30895", "lon": "113.916"},
          {"type": "TEI", "name_en": "The Chinese University of Hong Kong", "lat": "22.41951", "lon": "114.20516"},
          {"type": "SCM", "name_en": "The Chinese University of Hong Kong Shaw College", "lat": "22.42291",
           "lon": "114.20157"},
          {"type": "TEI", "name_en": "The Hong Kong University of Science and Technology", "lat": "22.33681",
           "lon": "114.26405"},
          {"type": "PRS", "name_en": "S.K.H. CHU YAN PRIMARY SCHOOL", "lat": "22.36111", "lon": "114.12104"},
          {"type": "MKT", "name_en": "Ching Long Market", "lat": "22.33146", "lon": "114.20334"},
          {"type": "PAR", "name_en": "Tsim Sha Tsui Promenade", "lat": "22.29748", "lon": "114.17864"},
          {"type": "PAR", "name_en": "Central Park", "lat": "22.28", "lon": "114.16"},
          {"type": "PAR", "name_en": "Sample Garden", "lat": "22.30", "lon": "114.17"},
          {"type": "BUS", "name_en": "Sample Garden", "lat": "22.32", "lon": "114.17"}]

    def counts(self, district, lat, lon, n=5):
        return self.fehd.DistrictCounts([{"placed_by": "licence", "district": district, "lat": str(lat),
                                          "lon": str(lon)}] * n)

    def venue(self, address, district, lat, lon, n=5):
        r = {"address_en": address, "district": district}
        return self.fehd.match_venue(r, self.fehd.venue_names(self.IG), self.counts(district, lat, lon, n))

    def test_theme_parks_racecourse_and_campus_by_their_names(self):
        for address, district, at, name, kind in (
                ("K10M1, HEADLAND, OCEAN PARK, SOUTHERN, HONG KONG", "Southern", (22.24486, 114.17644),
                 "Ocean Park Hong Kong", "theme park"),
                ("VENDING CART (F4), FANTASYLAND, HONG KONG DISNEYLAND RESORT, LANTAU ISLAND", "Islands",
                 (22.31274, 114.04212), "Hong Kong Disneyland", "theme park"),
                ("3/F., SHA TIN CLUBHOUSE, GRANDSTAND I & II, SHATIN RACECOURSE, SHA TIN", "Sha Tin",
                 (22.40115, 114.2063), "Hong Kong Jockey Club Sha Tin Racecourse", "racecourse"),
                ("GRANDSTAND I, THE HONG KONG JOCKEY CLUB, SHA TIN RACE COURSE, SHA TIN", "Sha Tin",
                 (22.40115, 114.2063), "Hong Kong Jockey Club Sha Tin Racecourse", "racecourse"),
                ("G/F, KUO MOU HALL, SHAW COLLEGE, THE CHINESE UNIVERSITY OF HONG KONG, SHA TIN", "Sha Tin",
                 (22.42291, 114.20157), "The Chinese University of Hong Kong Shaw College", "campus"),
                ("SHOP 14, BENJAMIN FRANKLIN CENTRE, CHINESE UNIVERSITY OF HONG KONG, SHA TIN", "Sha Tin",
                 (22.41951, 114.20516), "The Chinese University of Hong Kong", "campus"),
                ("SHOP 2, LG 7, THE HONG KONG UNIVERSITY OF SCIENCE & TECHNOLOGY, CLEAR WATER BAY", "Sai Kung",
                 (22.33681, 114.26405), "The Hong Kong University of Science and Technology", "campus"),
                ("TUCK SHOP OF SKH CHU YAN PRIMARY SCHOOL, AREA 10, TSING YI", "Kwai Tsing",
                 (22.36111, 114.12104), "S.K.H. CHU YAN PRIMARY SCHOOL", "school"),
                ("STALL NO. M19, 1/F, CHING LONG MARKET, CHING LONG SHOPPING CENTRE, KAI TAK", "Kowloon City",
                 (22.33146, 114.20334), "Ching Long Market", "market"),
                ("UNIT 7T044, LEVEL 7, TERMINAL 1, HONG KONG INTERNATIONAL AIRPORT, LANTAU", "Islands",
                 (22.30895, 113.916), "Hong Kong International Airport", "airport")):
            got = self.venue(address, district, *at)
            self.assertEqual(got, (at[0], at[1], "venue", (at[0], at[1], name, kind)), address)

    def test_the_most_specific_named_venue_decides(self):
        got = self.venue("FOOD CART DHH1, DISNEY'S HOLLYWOOD HOTEL, HONG KONG DISNEYLAND RESORT, LANTAU", "Islands",
                         22.30895, 114.03704)
        self.assertEqual(got[3][2:], ("DISNEY'S HOLLYWOOD HOTEL", "hotel"))

    def test_only_the_parts_of_a_site_its_point_stands_for(self):
        for address, at in (
                ("SPACE A, G/F, TEAM DISNEY TWO BUILDING, HONG KONG DISNEYLAND RESORT, LANTAU", (22.31274, 114.04212)),
                ("OUTSIDE PANTRY, LEVEL 1 OF WATER WORLD, OCEAN PARK, TAI SHUE WAN, ABERDEEN", (22.24486, 114.17644)),
                ("RMA304, LEVEL 3, OFFICE BLOCK CATHAY PACIFIC CARGO TERMINAL, HONG KONG INTERNATIONAL AIRPORT",
                 (22.30895, 113.916)),
                ("UNIT NO. 6MC151A, MIDFIELD CONCOURSE, TERMINAL 1, HONG KONG INTERNATIONAL AIRPORT",
                 (22.30895, 113.916)),
                ("AREA B, HONG KONG INTERNATIONAL AIRPORT, CHEK LAP KOK", (22.30895, 113.916))):
            self.assertIsNone(self.venue(address, "Islands", *at), address)

    def test_names_that_are_not_one_place_are_not_read(self):
        for address, at in (
                ("STALL NO. 1, TSIM SHA TSUI PROMENADE, TSIM SHA TSUI", (22.29748, 114.17864)),  # a line
                ("KIOSK, CENTRAL PARK, HONG KONG", (22.28, 114.16)),                             # generic words
                ("KIOSK, SAMPLE GARDEN, KOWLOON", (22.30, 114.17)),                       # same name 2 km apart
                ("KIOSK, SHA TIN CLUBHOUSE, SHA TIN", (22.40115, 114.2063)),              # no such venue
                ("CONCESSION, CHINESE UNIVERSITY STATION, SHA TIN", (22.41951, 114.20516))):  # part of a part
            self.assertIsNone(self.venue(address, "Yau Tsim", *at), address)

    def test_venue_point_must_be_among_the_districts_licences(self):
        address = "K10M1, HEADLAND, OCEAN PARK, SOUTHERN, HONG KONG"
        self.assertIsNotNone(self.venue(address, "Southern", 22.24486, 114.17644))
        self.assertIsNone(self.venue(address, "Southern", 22.24486, 114.17644, n=2))
        r = {"address_en": address, "district": "Southern"}
        self.assertIsNone(self.fehd.match_venue(r, self.fehd.venue_names(self.IG),
                                                self.counts("Wan Chai", 22.24486, 114.17644)))

    def test_venue_only_when_nothing_else_places(self):
        placer = self.fehd.PermitPlacer.__new__(self.fehd.PermitPlacer)
        placer.named, placer.counts = {}, self.counts("Sha Tin", 22.41951, 114.20516)
        placer.refs, placer.by_key, placer.districts = [], {}, self.fehd.Districts([])
        placer.stations = self.fehd.railway_stations([{"type": "RSN", "name_en": "MTR University Station",
                                                       "lat": "22.4136", "lon": "114.2101"}])
        placer.transport, placer.more, placer.more_by_key, placer.localities = {}, [], {}, set()
        placer.venues = self.fehd.venue_names(self.IG)
        permit = {"address_en": "SHOP 1, G/F, BENJAMIN FRANKLIN CENTRE, THE CHINESE UNIVERSITY OF HONG KONG, SHA TIN",
                  "address_tc": "", "district": "Sha Tin", "name_en": "", "name_tc": ""}
        point, entry, key = placer.place(permit, {}, {"missing": 0}, no_lookup=True)
        self.assertEqual((point, key), ([22.41951, 114.20516, "venue"], "venue"))
        self.assertEqual((entry["how"], entry["kind"]), ("venue", "campus"))
        permit = dict(permit, address_en="KIOSK 1, UNIVERSITY STATION, THE CHINESE UNIVERSITY OF HONG KONG")
        point, _, key = placer.place(permit, {}, {"missing": 0}, no_lookup=True)
        self.assertEqual((point[2], key), ("building_match", "station"))


class PermitReferencesIndependent(unittest.TestCase):
    """fehd.py permits must not read its own earlier output: what a permit is matched against is
    built from the collectors' files and FEHD's licences (places.reference_layers), never from the
    published place layers that places.py builds partly from the permits. Two different places/
    folders next to the same inputs must give the same positions."""

    @classmethod
    def setUpClass(cls):
        sys.path.insert(0, SCRAPER)
        import fehd  # noqa: E402
        cls.fehd = fehd

    HEADERS = {
        "igeocom_places.csv": ["type", "name_en", "name_zh", "address_en", "address_zh", "lat", "lon", "data_date"],
        "osm_places.csv": ["kind", "category", "brand", "name", "name_en", "name_zh", "house_number", "street",
                           "building", "lat", "lon", "collected"],
        "drugoffice.csv": ["licence_type", "name_en", "name_tc", "address_en", "lat", "lon", "list_date"],
        "csdi_ha_shopping_centres.csv": ["estate_name_en", "estate_name_tc", "lat", "lon", "collected"],
        "csdi_public_markets.csv": ["NAME_EN", "NAME_TC", "ADDRESS_EN", "lat", "lon", "collected"],
    }

    def inputs(self, folder):
        import csv
        rows = {"igeocom_places.csv": [
            {"type": "CVS", "name_en": "7-Eleven", "address_en": "Shop 3, G/F, No. 9 Y Road", "lat": "22.2991",
             "lon": "114.1690"},
            {"type": "MAL", "name_en": "Harbour City", "address_en": "Canton Road", "lat": "22.29835", "lon": "114.1681"}]}
        for name, cols in self.HEADERS.items():
            with open(os.path.join(folder, name), "w", newline="", encoding="utf-8-sig") as f:
                w = csv.DictWriter(f, fieldnames=cols, restval="")
                w.writeheader()
                w.writerows(rows.get(name, []))

    def site(self, folder, store_address=None):
        """A web/public/data folder; with `store_address`, its places/convenience.geojson (what the
        permit step used to read) has a store there, at a position no input gives."""
        import json
        os.makedirs(os.path.join(folder, "places"))
        if store_address:
            f = {"type": "Feature", "geometry": {"type": "Point", "coordinates": [114.1802, 22.3102]},
                 "properties": {"c": "convenience", "k": "convenience", "en": "Circle K", "tc": "", "b": "Circle K",
                                "a": store_address, "src": "igeocom"}}
            with open(os.path.join(folder, "places", "convenience.geojson"), "w") as fh:
                json.dump({"type": "FeatureCollection", "features": [f]}, fh)

    def rows(self):
        out = []
        for n in range(4):  # licences of the district around the permits
            out.append(dict(fehd_row("food", "FB", "BAKERY %d" % n, "", "G/F, %d X STREET" % (n + 1), lat="22.2990",
                                     lon="114.1685", lic="f%d" % n), district="Yau Tsim", placed_by="licence"))
        for lic, addr in (("p1", "SHOP 3, G/F, 9 Y ROAD, TSIM SHA TSUI"),
                          ("p2", "SHOP 3001, LEVEL 3, HARBOUR CITY, TSIM SHA TSUI"),
                          ("p3", "SHOP 7, G/F, 77 Q STREET, TSIM SHA TSUI")):
            out.append(dict(fehd_row("permit", "IG", "", "", addr, lat="", lon="", lic=lic), district="Yau Tsim",
                            placed_by=""))
        return out

    def place_all(self, places_dir, site):
        placer = self.fehd.PermitPlacer(self.rows(), places_dir, site)
        state = {"asked": 0, "fails": 0}
        return {r["licence_no"]: placer.place(r, {}, state, no_lookup=True)[0]
                for r in self.rows() if r["source"] == "permit"}

    def test_published_layers_do_not_change_permit_positions(self):
        import tempfile
        with tempfile.TemporaryDirectory() as t:
            inputs, a, b = (os.path.join(t, x) for x in ("out", "site_a", "site_b"))
            os.makedirs(inputs)
            self.inputs(inputs)
            self.site(a)
            self.site(b, store_address="Shop 7, G/F, 77 Q Street, Tsim Sha Tsui")
            got_a, got_b = self.place_all(inputs, a), self.place_all(inputs, b)
        self.assertEqual(got_a, got_b)
        self.assertEqual(got_a["p1"], [22.2991, 114.169, "address_match"])   # iGeoCom's store, read from out/
        self.assertEqual(got_a["p2"], [22.29835, 114.1681, "building_match"])  # iGeoCom's mall, read from out/
        self.assertIsNone(got_a["p3"])  # only the published layer had a store there

    def test_place_counts_under_the_address_of_its_position_row(self):
        import tempfile
        branch = {"c": "household", "k": "household", "en": "AEON Mono Mono Tin Shui Wai Store", "tc": "", "b": "Mono Mono",
                  "src": "loc_aeon", "lat": 22.44901, "lon": 114.00275,
                  "a": "Shop L126, 1/F, Tin Shing Shopping Centre 3 Tin Ching Street",
                  "_addrs": [("Shop L126, 1/F, Tin Shing Shopping Centre 3 Tin Ching Street", 22.4493, 114.0031),
                             ("Shop No.L126, 1/F, Tin Shing Shoppingcentre, 3 Tin Ching St", 22.449012, 114.002751),
                             ("Shop 9, Somewhere Else", 22.45, 114.01)]}
        with tempfile.TemporaryDirectory() as t:
            refs = self.fehd.reference_points([], {"household": [branch]}, t)
        self.assertEqual([r["en"] for r in refs], [branch["a"], branch["_addrs"][1][0]])
        self.assertTrue(all((r["lat"], r["lon"]) == (22.44901, 114.00275) for r in refs))

    def test_permit_step_reads_no_published_place_layer(self):
        import inspect
        src = inspect.getsource(self.fehd)
        self.assertNotIn('/ "places"', src)
        self.assertNotIn("places/", src.split('"""', 2)[2])  # outside the module notes


class Permits(unittest.TestCase):
    def test_permit_kinds(self):
        self.assertEqual(P.food_kind({"IT", "IG"}), "herbal_tea")
        self.assertEqual(P.food_kind({"IB"}), "drinks")
        self.assertEqual(P.food_kind({"XC", "IG"}), "cut_fruit")
        self.assertEqual(P.food_kind({"XS", "XO"}), "seafood")
        self.assertEqual(P.food_kind({"IS"}), "seafood")
        self.assertEqual(P.food_kind({"IG"}), "frozen_confection")
        self.assertEqual(P.food_kind({"XM"}), "other")
        self.assertEqual(P.food_kind({"IC"}), "vending")
        self.assertEqual(P.food_kind({"IC", "XM"}), "other")
        # a licence names the shop; a permit does not change it
        self.assertEqual(P.food_kind({"FF", "IG"}), "food_factory")
        self.assertEqual(P.food_kind({"FB", "IT"}), "bakery")

    def test_kinds_have_labels(self):
        labels = {k for k, _l in dict((c, ks) for c, _lab, ks in P.CATEGORIES)["food_shop"]}
        for k in P.LICENCE_ORDER + P.PERMIT_ORDER:
            self.assertIn(k, labels)

    def test_build_fehd_collapses_permit_into_licence(self):
        rows = [fehd_row("food", "FB", "TONG SHING BAKERY", "", "G/F, 1 X STREET", lic="a"),
                fehd_row("permit", "IG", "TONG SHING BAKERY", "", "G/F, 1 X STREET", lic="b"),
                fehd_row("permit", "IT", "", "海天堂", "SHOP 3, G/F, 9 Y ROAD", lat="22.31", lic="c")]
        out = P.build_fehd(rows)
        self.assertEqual(len(out), 2)
        bakery = [p for p in out if p["k"] == "bakery"][0]
        self.assertEqual(bakery["_permits"], 1)
        self.assertFalse(P.permit_only(bakery))
        tea = [p for p in out if p["k"] == "herbal_tea"][0]
        self.assertTrue(P.permit_only(tea))

    def permit(self, en="", tc="", addr="SHOP 3, G/F, 9 Y ROAD", lat=22.3, b=""):
        p = P.place("food_shop", "other", en, tc, lat, 114.17, "fehd", b, addr)
        p.update(_codes=["XM"], _permits=1, _addr=(addr, ""), _group="")
        return p

    def test_absorbed_by_restaurant_of_same_name(self):
        unit = {"type": "Feature", "geometry": {"type": "Point", "coordinates": [114.17, north(22.3, 25)]},
                "properties": {"en": "SHOP 1, G/F, 9 Y ROAD", "tc": "", "s": "壽司郎 · SUSHIRO"}}
        kept, absorbed = P.absorb_permits([self.permit("Sushiro")], P.unit_refs([unit]))
        self.assertEqual(kept, [])
        self.assertEqual(absorbed["restaurant"], 1)

    def test_absorbed_by_same_premises_without_name(self):
        store = P.place("convenience", "convenience", "7-Eleven", "", north(22.3, 10), 114.17, "igeocom", "7-Eleven",
                        "Shop 3, G/F, No. 9 Y Road")
        kept, absorbed = P.absorb_permits([self.permit("No Record")], P.ref_points([store], "convenience"))
        self.assertEqual(kept, [])
        self.assertEqual(absorbed["convenience"], 1)

    def test_company_name_absorbed_by_its_chain(self):
        store = P.place("supermarket", "supermarket", "Wellcome", "", north(22.3, 30), 114.17, "igeocom", "Wellcome",
                        "Shop 8, G/F, 20 Z Street")
        kept, _ = P.absorb_permits([self.permit("The Dairy Farm Company, Limited", addr="Shop 8 (Portion), G/F, 20 Z St")],
                                   P.ref_points([store], "supermarket"))
        self.assertEqual(kept, [])

    def test_other_shop_in_same_building_stays(self):
        store = P.place("convenience", "convenience", "7-Eleven", "", north(22.3, 10), 114.17, "igeocom", "7-Eleven",
                        "Shop 1, G/F, No. 9 Y Road")
        kept, absorbed = P.absorb_permits([self.permit("", "好好涼茶")], P.ref_points([store], "convenience"))
        self.assertEqual(len(kept), 1)
        self.assertEqual(sum(absorbed.values()), 0)

    def test_same_name_far_away_stays(self):
        store = P.place("convenience", "convenience", "7-Eleven", "", north(22.3, 80), 114.17, "igeocom", "7-Eleven",
                        "Shop 3, G/F, No. 9 Y Road")
        kept, _ = P.absorb_permits([self.permit("7-Eleven", b="7-Eleven")], P.ref_points([store], "convenience"))
        self.assertEqual(len(kept), 1)

    def test_licensed_shop_never_absorbed(self):
        shop = self.permit("Sushiro")
        shop["_codes"] = ["FF", "XS"]
        unit = {"type": "Feature", "geometry": {"type": "Point", "coordinates": [114.17, 22.3]},
                "properties": {"en": "", "tc": "", "s": "SUSHIRO"}}
        kept, _ = P.absorb_permits([shop], P.unit_refs([unit]))
        self.assertEqual(len(kept), 1)


if __name__ == "__main__":
    unittest.main()
