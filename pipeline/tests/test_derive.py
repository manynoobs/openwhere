"""Checks for brand names and grouping, and the year and feed counting rules in derive.py.

    cd pipeline && python -m unittest discover tests

Everything here runs on small hand-made units, so it needs neither the licence archive nor
the published app data.
"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import derive as D  # noqa: E402

LATEST = "2026-11"
FIRST = "2016-01"


def sign(en, tc, first, last):
    return {"en": en, "tc": tc, "first_seen": f"{first}-01", "last_seen": f"{last}-01"}


def hist(*signs, not_seen=None):
    first = min(s["first_seen"] for s in signs)
    last = max(s["last_seen"] for s in signs)
    return {"signs": list(signs), "first_seen": first, "last_seen": last,
            "listed_before_2016": first[:7] == FIRST,
            "listed_in_latest_snapshot": last[:7] == LATEST,
            "first_not_seen": not_seen}


_next_id = [0]


def unit(*hists, lon=None, street=True, addr_en="", addr_tc="", rent_psf=None):
    _next_id[0] += 1
    i = _next_id[0]
    return {"id": i, "lon": lon if lon is not None else 114.0 + i * 0.01, "lat": 22.3,
            "address_en": addr_en, "address_tc": addr_tc, "street_level": street,
            "listed_now": any(h["listed_in_latest_snapshot"] for h in hists),
            "sign_histories": list(hists),
            "rent": {"level": "street" if street else "upstairs",
                     "leases": {"psf": rent_psf} if rent_psf is not None else None}}


def key(name, addr_en="", addr_tc=""):
    return D.name_key(name, D.unit_ctx({"address_en": addr_en, "address_tc": addr_tc}))


class NameKeys(unittest.TestCase):
    def test_case_width_punctuation_accents(self):
        self.assertEqual(key("McDonald's"), "mcdonalds")
        self.assertEqual(key("ＭＣＤＯＮＡＬＤ’Ｓ"), "mcdonalds")
        self.assertEqual(key("Café de Coral"), key("CAFE DE CORAL"))
        self.assertEqual(key("Tam Jai  Sam-Gor"), "tamjaisamgor")

    def test_generic_names_are_not_brands(self):
        for n in ["茶餐廳", "Kitchen", "Cafe", "CAFÉ", "Restaurant", "The Coffee Shop", "冰室", "No record",
                  "(no record found)", "(沒有記錄)", "沒有紀錄", "---", "", None, "Hong Kong Cafe", "麵家",
                  "新記", "明記", "Ming Kee", "Thai Restaurant", "12"]:
            self.assertIsNone(key(n), n)

    def test_cafe_de_coral_is_not_cafe(self):
        self.assertEqual(key("Café de Coral"), "cafedecoral")
        self.assertNotEqual(key("Café de Coral"), key("Café"))

    def test_branch_and_legal_suffixes(self):
        self.assertEqual(key("譚仔三哥米線(旺角分店)"), "譚仔三哥米線")
        self.assertEqual(key("譚仔三哥米線 第二分店"), "譚仔三哥米線")
        self.assertEqual(key("來多碗香港車仔麵-荃灣分店"), "來多碗香港車仔麵")
        self.assertEqual(key("麵屋一京 旺角女人街店"), "麵屋一京")
        self.assertEqual(key("McDonald's Restaurant"), "mcdonalds")
        self.assertEqual(key("麥當勞餐廳"), "麥當勞")
        self.assertEqual(key("Pacific Coffee Company Limited"), "pacificcoffee")
        self.assertEqual(key("大家樂有限公司"), "大家樂")
        self.assertEqual(key("Sushiro (Fanling Centre)"), "sushiro")
        self.assertEqual(key("Baheli Beef Hot Pot - New Town Plaza Shop"), "bahelibeefhotpot")
        self.assertEqual(key("BAY VENTURE LIMITED T/A CAFE SAUSALITO"), "cafesausalito")
        self.assertEqual(key("MX / GENKI SUSHI"), key("美心MX"))

    def test_limited_kept_when_nothing_distinctive_is_left(self):
        # "Kitchen Limited" without "Limited" is generic, so the name stays whole (and is generic)
        self.assertIsNone(key("Kitchen Limited"))

    def test_place_after_the_name(self):
        self.assertEqual(key("Sushiro Kai Tak Mall 2", "KAI TAK MALL 2, 38 SHING KAI ROAD"), "sushiro")
        self.assertEqual(key("Sushiro Tsim Sha Tsui Granville Road", "20 GRANVILLE ROAD"), "sushiro")
        self.assertEqual(key("壽司郎沙田新城市廣場3期店", "", "沙田新城市廣場三期"), "壽司郎")
        self.assertEqual(key("壽司郎禾輋店", "", "沙田禾輋邨"), "壽司郎")
        # a place word that is part of the name, with nothing distinctive left without it
        self.assertEqual(key("Tai Hing", "TAI HING GARDENS, TUEN MUN"), "taihing")
        self.assertEqual(key("海皇粥店"), "海皇粥店")

    def test_different_brands_stay_apart(self):
        self.assertNotEqual(key("譚仔雲南米線"), key("譚仔三哥米線"))
        self.assertNotEqual(key("Pacific Coffee"), key("Bar Pacific"))
        self.assertNotEqual(key("Genki Sushi"), key("Sushi Express"))


class Grouping(unittest.TestCase):
    def groups(self, units):
        return D.group_keys(units)

    def test_english_and_chinese_join_through_signs(self):
        us = [unit(hist(sign("TAMJAI SAMGOR", "譚仔三哥米線", "2018-01", LATEST))),
              unit(hist(sign("TamJai SamGor", "譚仔三哥米線(荃灣分店)", "2019-01", LATEST))),
              unit(hist(sign("譚仔三哥米線", "譚仔三哥米線", "2019-01", LATEST))),
              unit(hist(sign("譚仔雲南米線", "譚仔雲南米線", "2019-01", LATEST)))]
        g = self.groups(us)
        self.assertEqual(g["tamjaisamgor"], g["譚仔三哥米線"])
        self.assertNotEqual(g["譚仔三哥米線"], g["譚仔雲南米線"])

    def test_one_odd_sign_does_not_join_two_brands(self):
        us = [unit(hist(sign("Katoya", "加藤屋", "2018-01", LATEST))) for _ in range(2)]
        us += [unit(hist(sign("譚仔三哥米線", "譚仔三哥米線", "2018-01", LATEST))) for _ in range(3)]
        us += [unit(hist(sign("Katoya", "譚仔三哥米線", "2020-01", LATEST)))]
        g = self.groups(us)
        self.assertNotEqual(g["katoya"], g["譚仔三哥米線"])

    def test_common_english_name_with_unlike_chinese_names(self):
        us = [unit(hist(sign("Lucky Dragon House", "龍運館", "2018-01", LATEST))) for _ in range(3)]
        us += [unit(hist(sign("Lucky Dragon House", "開心小館", "2018-01", LATEST))) for _ in range(2)]
        g = self.groups(us)
        self.assertEqual(g["luckydragonhouse"], g["龍運館"])
        self.assertNotEqual(g["龍運館"], g["開心小館"])

    def test_spelling_variants_still_join(self):
        us = [unit(hist(sign("KFC", "肯德基", "2018-01", LATEST))) for _ in range(3)]
        us += [unit(hist(sign("KFC", "肯德雞", "2018-01", LATEST))) for _ in range(2)]
        g = self.groups(us)
        self.assertEqual(g["肯德基"], g["肯德雞"])

    def test_three_places_needed(self):
        same_building = [unit(hist(sign("Grand Hotel Lounge", "大酒店", "2018-01", LATEST)), lon=114.2)
                         for _ in range(3)]
        brands, _, _ = D.build_brands(same_building)
        self.assertEqual(brands, {})
        spread = [unit(hist(sign("Noodle Lab", "麵研所", "2018-01", LATEST))) for _ in range(3)]
        brands, _, _ = D.build_brands(spread)
        self.assertEqual([b["key"] for b in brands.values()], ["noodlelab"])

    def test_runs_within_a_history(self):
        # one licence: Cafe de Coral, a placeholder, then Super Super under the same number
        u = unit(hist(sign("Cafe de Coral", "大家樂", "2016-01", "2019-12"),
                      sign("No Record", "沒有記錄", "2020-01", "2020-02"),
                      sign("Super Super", "一粥麵", "2020-03", LATEST)))
        g = D.group_keys([u])
        runs = D.brand_runs(u, g)
        self.assertEqual([(r[0], r[1][:7], r[2][:7]) for r in runs],
                         sorted([(g["cafedecoral"], "2016-01", "2019-12"), (g["supersuper"], "2020-03", LATEST)]))

    def test_same_brand_back_within_a_year_is_one_branch(self):
        u = unit(hist(sign("Pizza Hut", "必勝客", "2017-01", "2018-03")),
                 hist(sign("Pizza Hut", "必勝客", "2018-09", LATEST)))
        g = D.group_keys([u])
        runs = D.brand_runs(u, g)
        self.assertEqual(len(runs), 1)
        self.assertEqual((runs[0][1][:7], runs[0][2][:7]), ("2017-01", LATEST))


class Counting(unittest.TestCase):
    def setUp(self):
        self.us = [
            # listed in the first file and still listed: neither opened nor gone
            unit(hist(sign("Old Shop", "老店", FIRST, LATEST)), rent_psf=50),
            # opened 2018, gone 2019 (lasted 18 months: within three years)
            unit(hist(sign("Quick One", "快閃", "2018-03", "2019-08")), rent_psf=60),
            # opened 2019, still listed
            unit(hist(sign("Stayer", "長情", "2019-05", LATEST)), rent_psf=70),
            # opened 2020, last listed two months ago: a lapse, not counted as gone yet
            unit(hist(sign("Lapsed", "失約", "2020-01", "2026-09")), rent_psf=80),
            # opened 2016-02 (after the first file), gone 2021 (more than three years)
            unit(hist(sign("Long Stay", "長駐", "2016-02", "2021-06")), street=False),
        ]
        self.props = {u["id"]: {"cu": "chinese" if u["listed_now"] else "", "pr": 1 if u["listed_now"] else -1,
                                "d": "61", "sl": 1 if u["street_level"] else 0} for u in self.us}
        self.ctx = {"units": {u["id"]: u for u in self.us}, "props": self.props, "brand_now": {},
                    "first_m": FIRST, "latest_m": LATEST, "hold": 3, "price_bands": ["a", "b", "c"]}

    def stats(self):
        return D.area_stats([u["id"] for u in self.us], self.ctx)

    def test_opened_and_gone_by_year(self):
        s = self.stats()
        y = {yr: i for i, yr in enumerate(D.YEARS)}
        expect_opened = [0] * 11
        for yr in (2018, 2019, 2020, 2016):
            expect_opened[y[yr]] += 1
        self.assertEqual(s["opened"], expect_opened)
        expect_gone = [0] * 11
        expect_gone[y[2019]] += 1
        expect_gone[y[2021]] += 1
        self.assertEqual(s["gone"], expect_gone)

    def test_now_street_cuisine_price(self):
        s = self.stats()
        self.assertEqual((s["now"], s["street"]), (2, 2))
        self.assertEqual(s["cu"], {"chinese": 2})
        self.assertEqual(s["pr"], [0, 2, 0])

    def test_gone3_needs_twenty_signs(self):
        self.assertIsNone(self.stats()["gone3"])

    def test_gone3_mirrors_the_map(self):
        # 20 street-level signs first listed 2020: 5 last listed within 36 months, 15 still listed
        us = [unit(hist(sign(f"Shop {i}", f"店{i}", "2020-01", "2022-06" if i < 5 else LATEST))) for i in range(20)]
        # signs too recent for a three-year look, upstairs signs and signs listed before 2016 do not count
        us += [unit(hist(sign("Late", "遲", "2024-01", "2024-05")))]
        us += [unit(hist(sign("Up", "上", "2018-01", "2018-05")), street=False)]
        us += [unit(hist(sign("Before", "前", FIRST, "2016-05")))]
        ctx = dict(self.ctx, units={u["id"]: u for u in us},
                   props={u["id"]: {"cu": "", "pr": -1} for u in us})
        self.assertEqual(D.area_stats([u["id"] for u in us], ctx)["gone3"], 0.25)

    def test_psf_needs_five_street_leases(self):
        self.assertIsNone(self.stats()["psf"])  # four street-level units with leases
        self.us.append(unit(hist(sign("More", "多", "2019-01", LATEST)), rent_psf=90))
        self.props[self.us[-1]["id"]] = {"cu": "", "pr": -1}
        self.ctx["units"] = {u["id"]: u for u in self.us}
        self.assertEqual(self.stats()["psf"], 70)

    def test_brand_years_and_next_sign(self):
        us = [unit(hist(sign("Noodle Lab", "麵研所", FIRST, LATEST))),
              unit(hist(sign("Noodle Lab", "麵研所", "2018-01", "2020-06")),
                   hist(sign("Rice Bar", "飯吧", "2021-01", LATEST))),
              unit(hist(sign("Noodle Lab", "麵研所", "2019-01", "2026-10"))),  # lapse: not gone yet
              unit(hist(sign("Noodle Lab", "麵研所", "2022-02", LATEST)))]
        brands, _, _ = D.build_brands(us)
        rows = D.brand_records(brands, {u["id"]: u for u in us}, {u["id"]: {"cu": "noodles"} for u in us},
                               FIRST, LATEST, 3)
        r = rows[0]
        self.assertEqual((r["now"], r["ever"]), (2, 4))
        y = {yr: i for i, yr in enumerate(D.YEARS)}
        self.assertEqual([i for i, n in enumerate(r["opened"]) for _ in range(n)], [y[2018], y[2019], y[2022]])
        self.assertEqual([i for i, n in enumerate(r["gone"]) for _ in range(n)], [y[2020]])
        # one branch no longer listed: too few for a median stay
        self.assertEqual((r["stay_median_months"], r["stay_n"]), (None, 1))
        by_unit = {b[0]: b for b in r["branches"]}
        self.assertEqual(by_unit[us[0]["id"]][2], None)
        self.assertEqual(by_unit[us[1]["id"]][2:], ["2020-06", "飯吧 · Rice Bar"])
        self.assertEqual(by_unit[us[2]["id"]][2:], ["2026-10", ""])
        self.assertEqual(r["cu"], "noodles")


class TwoFilesInOneMonth(unittest.TestCase):
    def test_branch_missing_from_the_later_file_is_not_listed_now(self):
        """With files of 1 and 30 November, a sign last seen on 1 November is no longer listed,
        though its last month is the latest month."""
        def u(name, last, listed):
            s = {"en": name, "tc": "", "first_seen": "2020-01-01", "last_seen": last}
            return unit({"signs": [s], "first_seen": "2020-01-01", "last_seen": last, "listed_before_2016": False,
                         "listed_in_latest_snapshot": listed, "first_not_seen": None if listed else "2026-11-30"})
        us = [u("Noodle Lab", "2026-11-30", True), u("Noodle Lab", "2026-11-30", True),
              u("Noodle Lab", "2026-11-01", False)]
        brands, _, _ = D.build_brands(us)
        rows = D.brand_records(brands, {x["id"]: x for x in us}, {x["id"]: {"cu": ""} for x in us},
                               FIRST, LATEST, 3, "2026-11-30")
        r = rows[0]
        self.assertEqual((r["now"], r["ever"]), (2, 3))
        self.assertEqual({b[0]: b[2] for b in r["branches"]}[us[2]["id"]], "2026-11")
        self.assertEqual(r["gone"], [0] * 11)  # within the hold: not counted as gone


class Feed(unittest.TestCase):
    def test_events_and_renewal_hold(self):
        us = [unit(hist(sign("New One", "新開", "2026-10", LATEST))),
              unit(hist(sign("Gone One", "已去", "2019-01", "2026-05"), not_seen="2026-06-01")),
              unit(hist(sign("Lapsed", "失約", "2019-01", "2026-09"), not_seen="2026-10-01")),
              unit(hist(sign("Old", "舊", "2019-01", "2023-01"), not_seen="2023-02-01")),
              unit(hist(sign("No Record", "沒有記錄", "2026-08", LATEST)))]
        months, events = D.feed_events(us, FIRST, LATEST, 3)
        self.assertEqual(months[0], LATEST)
        self.assertEqual(len(months), 24)
        self.assertEqual(months[-1], "2024-12")
        self.assertEqual([e[:4] for e in events], [[1, "n", us[0]["id"], "新開 · New One"],
                                                   [3, "n", us[4]["id"], ""],
                                                   [5, "g", us[1]["id"], "已去 · Gone One"]])
        self.assertTrue(all(len(e) == 6 for e in events))

    def test_hold_from_renewal_lag(self):
        meta = {"renewal_lag": {"months": [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 16, 18],
                                "n": [14393, 2891, 868, 279, 87, 46, 19, 13, 4, 3, 1, 1, 1]}}
        self.assertEqual(D.hold_months(meta), 3)


def brand_rows(us, cu="noodles"):
    brands, _, _ = D.build_brands(us)
    return D.brand_records(brands, {u["id"]: u for u in us}, {u["id"]: {"cu": cu} for u in us}, FIRST, LATEST, 3)


class DisplayNames(unittest.TestCase):
    def names(self, signs):
        """one unit per (en, tc) pair, all listed now"""
        us = [unit(hist(sign(en, tc, "2018-01", LATEST))) for en, tc in signs]
        rows = brand_rows(us)
        self.assertEqual(len(rows), 1, [r["k"] for r in rows])
        return rows[0]["en"], rows[0]["tc"]

    def test_company_suffix_and_branch_cut(self):
        self.assertEqual(self.names([("Noodle Lab Company Limited", "麵研所有限公司"),
                                     ("Noodle Lab (Tsuen Wan)", "麵研所(荃灣分店)"),
                                     ("Noodle Lab - Olympian City Shop", "麵研所 - 奧海城店")]),
                         ("Noodle Lab", "麵研所"))

    def test_place_after_the_name_is_cut(self):
        self.assertEqual(self.names([("Sushiro Tuen Mun", "壽司郎屯門店"), ("Sushiro Kwai Fong", "壽司郎葵芳店"),
                                     ("SUSHIRO (MARITIME SQUARE 1)", "壽司郎(青衣城1)")]),
                         ("Sushiro", "壽司郎"))

    def test_kind_of_place_word_is_kept(self):
        self.assertEqual(self.names([("Tsui Wah Restaurant", "翠華餐廳")] * 3), ("Tsui Wah Restaurant", "翠華餐廳"))

    def test_only_a_company_name_is_not_shown(self):
        # the English side carries only the licensee company, which is not the shop's name
        en, tc = self.names([("Fresh Field Holdings Limited", "農田湘菜"), ("農田湘菜", "農田湘菜"),
                             ("農田湘菜", "農田湘菜")])
        self.assertEqual((en, tc), ("", "農田湘菜"))

    def test_trading_name_preferred_to_company_name(self):
        en, _ = self.names([("Pacific Coffee Company Limited", "Pacific Coffee Company Limited"),
                            ("PACIFIC COFFEE", "PACIFIC COFFEE"), ("Pacific Coffee", "Pacific Coffee")])
        self.assertEqual(en, "Pacific Coffee")

    def test_shouting_is_title_cased(self):
        self.assertEqual(self.names([("BAFANG YUNJI", "八方雲集")] * 3), ("Bafang Yunji", "八方雲集"))
        # a mixed-case spelling is preferred when there is one, even if rarer
        self.assertEqual(self.names([("YU MAI", "魚米")] * 3 + [("Yu Mai", "魚米")]), ("Yu Mai", "魚米"))

    def test_generic_english_name_still_shown(self):
        self.assertEqual(self.names([("Milk Cafe", "牛奶冰室")] * 3), ("Milk Cafe", "牛奶冰室"))

    def test_display_table_overrides(self):
        en, tc = self.names([("McDonald's Restaurant", "麥當勞餐廳")] * 3)
        self.assertEqual((en, tc), ("McDonald's", "麥當勞"))

    def test_smart_case(self):
        self.assertEqual(D.smart_case("KFC"), "KFC")
        self.assertEqual(D.smart_case("MOS BURGER"), "MOS Burger")
        self.assertEqual(D.smart_case("MAK'S NOODLE"), "Mak's Noodle")
        self.assertEqual(D.smart_case("GING SUN HO KING OF BUN"), "Ging Sun Ho King of Bun")
        self.assertEqual(D.smart_case("PRET A MANGER"), "Pret A Manger")
        self.assertEqual(D.smart_case("HAAGEN-DAZS"), "Haagen-Dazs")
        self.assertEqual(D.smart_case("Lok Yuen MASTER OF FISH BALL"), "Lok Yuen Master of Fish Ball")
        self.assertEqual(D.smart_case("CHICHA San Chen"), "CHICHA San Chen")
        self.assertEqual(D.smart_case("Café de Coral"), "Café de Coral")


class MultiBrandSigns(unittest.TestCase):
    def test_sign_naming_two_brands_counts_for_both(self):
        us = [unit(hist(sign("Noodle Lab", "麵研所", "2018-01", LATEST))) for _ in range(3)]
        us += [unit(hist(sign("Rice Bar", "飯吧", "2018-01", LATEST))) for _ in range(3)]
        us += [unit(hist(sign("Noodle Lab / Rice Bar", "麵研所 / 飯吧", "2019-01", LATEST)))]
        rows = {r["k"]: r for r in brand_rows(us)}
        self.assertEqual((rows["noodlelab"]["now"], rows["ricebar"]["now"]), (4, 4))

    def test_second_name_alone_does_not_make_a_brand(self):
        # "Pop Up" is named only after another brand on shared signs: not a brand of its own
        us = [unit(hist(sign("Noodle Lab", "麵研所", "2018-01", LATEST))) for _ in range(3)]
        us += [unit(hist(sign("Noodle Lab / Pop Up Kiosk", "麵研所 / 快閃亭", "2019-01", LATEST))) for _ in range(3)]
        self.assertEqual([r["k"] for r in brand_rows(us)], ["noodlelab"])


class BrandFields(unittest.TestCase):
    def test_stay_median_needs_five(self):
        def gone(first, last):
            return unit(hist(sign("Noodle Lab", "麵研所", first, last)))
        us = [gone("2017-01", "2017-12"), gone("2018-01", "2018-06"), gone("2018-01", "2019-12"),
              gone("2019-01", "2020-12"), unit(hist(sign("Noodle Lab", "麵研所", FIRST, "2019-01")))]
        r = brand_rows(us)[0]
        # the branch listed in the first file has no known start, so it does not count
        self.assertEqual((r["stay_n"], r["stay_median_months"]), (4, None))
        us.append(gone("2020-01", "2022-12"))
        r = brand_rows(us)[0]
        self.assertEqual((r["stay_n"], r["stay_median_months"]), (5, 24))

    def test_next_keeps_one_sign_and_counts_the_rest(self):
        mall = unit(hist(sign("Noodle Lab", "麵研所", "2018-01", "2020-06")),
                    hist(sign("Rice Bar", "飯吧", "2021-01", LATEST)),
                    hist(sign("Soup Hut", "湯屋", "2021-01", LATEST)),
                    hist(sign("Tea Spot", "茶點", "2022-01", LATEST)))
        us = [mall] + [unit(hist(sign("Noodle Lab", "麵研所", "2018-01", LATEST))) for _ in range(2)]
        r = brand_rows(us)[0]
        row = next(b for b in r["branches"] if b[0] == mall["id"])
        self.assertEqual(row[3], "飯吧 · Rice Bar")
        self.assertEqual(r["next_more"], {str(mall["id"]): 2})
        self.assertTrue(all(len(b) == 4 for b in r["branches"]))


class AreaRent(unittest.TestCase):
    def ctx(self, us):
        return {"units": {u["id"]: u for u in us}, "props": {u["id"]: {"cu": "", "pr": -1} for u in us},
                "brand_now": {}, "first_m": FIRST, "latest_m": LATEST, "hold": 3, "price_bands": []}

    def test_shared_lease_sets_count_once(self):
        def shop(psf, n):
            u = unit(hist(sign("Shop", "店", "2019-01", LATEST)))
            u["rent"]["leases"] = {"n": n, "psf": psf, "psf_low": psf - 5, "psf_high": psf + 5, "area": 500, "rent": 1}
            return u
        # six units in one building share one set of nearby leases at $20; three other places
        us = [shop(20, 7) for _ in range(6)] + [shop(60, 5), shop(80, 6), shop(100, 8)]
        s = D.area_stats([u["id"] for u in us], self.ctx(us))
        self.assertEqual((s["psf_n"], s["psf_pools"]), (9, 4))
        self.assertEqual(s["psf"], 70)  # median of 20, 60, 80, 100; a median of units would say 20

    def test_one_lease_set_is_not_enough(self):
        us = []
        for _ in range(6):
            u = unit(hist(sign("Shop", "店", "2019-01", LATEST)))
            u["rent"]["leases"] = {"n": 5, "psf": 30, "psf_low": 25, "psf_high": 35, "area": 500, "rent": 1}
            us.append(u)
        s = D.area_stats([u["id"] for u in us], self.ctx(us))
        self.assertEqual((s["psf"], s["psf_n"], s["psf_pools"]), (None, 6, 1))

    def test_upstairs_units_are_left_out(self):
        us = [unit(hist(sign("Up", "上", "2019-01", LATEST)), street=False, rent_psf=p) for p in (10, 20, 30, 40, 50)]
        s = D.area_stats([u["id"] for u in us], self.ctx(us))
        self.assertEqual((s["psf"], s["psf_n"]), (None, 0))


class FeedSignFacts(unittest.TestCase):
    def test_cuisine_and_brand_of_each_sign(self):
        noodle = [unit(hist(sign("Noodle Lab", "麵研所", "2018-01", LATEST))) for _ in range(3)]
        # a sign no longer listed, named after nothing the rules know; its brand says noodles
        nl_gone = unit(hist(sign("Noodle Lab", "麵研所", "2019-01", "2026-03"), not_seen="2026-04-01"))
        # a sign no longer listed whose name says what it is
        sushi_gone = unit(hist(sign("Sushi Taro", "太郎壽司", "2019-01", "2026-03"), not_seen="2026-04-01"),
                          hist(sign("Plain", "平凡", "2026-06", LATEST)))
        # a sign first listed and listed now: the unit's own cu (from OpenRice in the app)
        new_now = unit(hist(sign("Plain Two", "平凡二", "2026-06", LATEST)))
        # nothing to go on
        odd_gone = unit(hist(sign("Zzyzx", "怪", "2019-01", "2026-03"), not_seen="2026-04-01"))
        us = noodle + [nl_gone, sushi_gone, new_now, odd_gone]
        brands, _, groups = D.build_brands(us)
        kog = {g: b["key"] for g, b in brands.items()}
        cu_of = {u["id"]: "" for u in us}
        cu_of[new_now["id"]] = "korean"
        cu_of[sushi_gone["id"]] = "western"  # describes "Plain", listed now, not the sushi sign
        _, events = D.feed_events(us, FIRST, LATEST, 3, cu_of=cu_of,
                                  brand_of=lambda u, s: D.sign_brand(s, groups, D.unit_ctx(u), kog),
                                  brand_cu={"noodlelab": "noodles"})
        got = {(e[1], e[2]): (e[4], e[5]) for e in events}
        self.assertEqual(got[("g", nl_gone["id"])], ("noodles", "noodlelab"))
        self.assertEqual(got[("g", sushi_gone["id"])], ("japanese", ""))
        self.assertEqual(got[("n", sushi_gone["id"])], ("western", ""))
        self.assertEqual(got[("n", new_now["id"])], ("korean", ""))
        self.assertEqual(got[("g", odd_gone["id"])], ("unknown", ""))

    def test_rules_match_cuisine_py(self):
        self.assertEqual(D.guess_cuisine({"en": "McDonald's", "tc": "麥當勞"}), "fast_food")
        self.assertEqual(D.guess_cuisine({"en": "Ichiran", "tc": "一蘭拉麵"}), "fast_food")  # first rule wins
        self.assertEqual(D.guess_cuisine({"en": "No Record", "tc": "沒有記錄"}), "unknown")


if __name__ == "__main__":
    unittest.main()
