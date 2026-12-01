# Chains product: where the work stands

Updated 2026-11-30. Worktree `/Users/macbook/Desktop/openwhere/app-chains`, branch `chains-product` (from `origin/main` + `origin/hk-catering-scraper`). Nothing pushed. Specs: `docs/chains-spec.md`, `docs/chains-tools.md`.

## Built and committed
- Data: `pipeline/derive.py` (1,772 brands, 96 station areas, 19 districts, 24-month feed) and `pipeline/places.py` (12 place categories, about 34,000 places), both with tests.
- FEHD permits on the map (2026-11-30): `hk-catering-scraper/fehd.py permits` places 8,151 of 9,167 permits (118 by exact address as before, 3,536 by matching building and shop, 1,660 by building only, 2,837 by the government Address Lookup Service, kept only when the street, village or building agrees, score 60+, 70+ for a name alone, and in the permit's district); 1,016 stay unplaced. `places.py` adds 2,395 food shop markers from them (herbal tea 318, drinks and juice 175, cut fruit 195, sushi/sashimi/oyster/seafood 271, frozen confection 975, milk and other 461) and 131 supermarket/snack markers; 4,210 permits are add-ons to a premises already on the map (food licence, restaurant shopfront, food shop, convenience store, supermarket or pharmacy) and add none. 618 premises holding only vending-machine permits are not shown.
- Store locators (2026-11-30): `hk-places-scraper/locators.py` collects ten chains' own store lists and `places.py` makes them decide those chains' branches (stale places dropped, positions from the best source). 7-Eleven 1,179 → 1,092 (148 places no longer listed dropped), Circle K 421 → 389, Wellcome 298 → 283, Best Mart 360 65 → 181, 759 Store 65 → 131 (165 listed, 34 not placed), DS Groceries 40 → 82, Kai Bo 111 → 105 (107 listed), Market Place 45 → 42, AEON 18 → 12, YATA 22 → 19; Japan Home Centre, Daiso, Living PLAZA and Mono Mono moved to a new Household and variety stores layer (351). Tests in `pipeline/tests/test_places.py` (`Locators`).
- FEHD's list of 30 Nov 2026 on the map (`pipeline/extend.py`): it is read as one more licence file after the archive's 1 Nov file, with `ingest.py`'s spans and `histories.py`'s own link and store-change rules; units, positions, rents and OpenRice matches stay as published (`--check` rebuilds all 19,967 published histories, search.json and the renewal lag from `data/raw` with no difference). All 17,264 restaurant licences in the list are on the map and listed now (before: 16,977). The 287 missing were 181 licences first listed on 30 Nov, 7 in the archive for years whose address the unit step never placed, and 99 on the map but missing from the 1 Nov file (last seen 1 Oct: 77, 1 Sep: 11, 1 Aug: 10, 1 Jun: 1; all listed again on 30 Nov, in the same sign history). 118 of the new licences joined a published shopfront (81 same address, 37 same premises within 150 m), 69 shopfronts are new at FEHD's position. Shopfronts 19,967 → 20,036, listed now 14,928 → 14,920, store changes 5,460 → 5,500. New shopfronts have no rent median and no OpenRice price.
- Shop lifespan tiles rebuilt from the 30 Nov 2026 shopfronts (2026-12-01): `heat.py` now reads the published unit files by default (`--from histories` keeps the old input); on the 1 Nov unit files it rebuilt the committed tiles pixel for pixel. New street-level sign histories 9,663 → 9,726 (no longer listed 3,552 → 3,607), street-level shopfronts 12,347 → 12,384; the Hong Kong three-year figure 76.1% → 75.8% (still 76%, so the colour stops are unchanged); 32 of 54 tile images changed, readout cells 15,516 → 15,563 (47 added), 3,098 cells moved by a point or more and 555 by five or more. Test: `test_heat.py`.
- Interface: sidebar with Home and tools, Explore layers, light/dark, spring motion, phone bottom sheet.
- Tools: Site check (my brand, chains nearby, shops and services, rent nearby, print), Brands, Areas, New and gone (CSV), Shortlist (compare 2–5 sites, print, CSV).
- One shared tool vocabulary (`web/src/tools/common.tsx`, `tools.css`); README, PRODUCT.md, DESIGN.md updated.
- Plans: Free and Teams (`web/public/plans.json`, `web/src/plan.ts`), 13 Teams features, unlocked by an access code.
- Languages: Traditional Chinese (Hong Kong) and English (`web/src/i18n/`, 716 keys, glossary in `DESIGN.md`); the build fails on hard-coded interface text.
- Checked: `npm --prefix web run build` passes; 119 data tests pass in `.venv` (`pip install -r pipeline/requirements.txt`); with the system Python, `test_histories.py` cannot import `duckdb` and `test_extend.py` is skipped. Every tool was opened headless in Chromium in Chinese and English at 1440×900 and 390×844, light and dark, Free and Teams (296 screenshots, no page errors, no outside requests), and all 296 were read by reviewers; the defects found were fixed. The place card was opened on desktop in both languages and on a phone in English.

## Not in git (ignored data)
- Scraper outputs collected 2026-11-30 in `hk-*-scraper/out/` (about 116 MB). `osm.py` and `igeocom.py` need `~/.local/bin/python3.12`.

## Known limits
- PARKnSHOP (and Fusion, Taste, International), Watsons and Mannings block scripted requests to their store locators, so they still come from the registers (PARKnSHOP 173, Fusion 80, Watsons 162, Mannings 313 on the map); Japan Home Centre, Sasa, Okashi Land, U Select, Bonjour, Colourmix and HKTVmall shops have no reachable list.
- 759 Store shows 131 of 165 listed branches: 34 addresses name only an estate shopping centre and the Address Lookup Service's answers fall under the acceptance score. Wellcome's own list (283) is below the "over 320" reported in the press in April 2026; not explained.
- Hair, beauty and private gyms come from OpenStreetMap only.
- 41% of signs no longer listed have no cuisine; about 300 brands lack an English or a Chinese name; a few small brand groups mix unrelated shops.
- Area rent counts overlapping lease sets separately; the fix belongs in `pipeline/rents.py`.
- Printing the map picture is tested in Chromium only.
- On a phone, a brand's network is only partly framed when it opens.
- There is no sign-in or payment. The Teams access code is checked in the browser: a courtesy gate, not protection, since every data file is public.
- The Chinese wording has not been read by a native Hong Kong reader. Labels drawn on the map stay English (the offline glyph files are Latin-only).

## Next
1. Push `chains-product` and open a pull request against `main` (needs the user's go-ahead; `main` has diverged locally in `app/`).
2. Merge the uncommitted work sitting in `app/` (footfall model, for-rent listings, budget sheet).
3. Accounts and payment behind the plans; store locators for the under-counted chains; Chinese map labels.

Dev server: launch config `chains` in `/Users/macbook/Desktop/openwhere/.claude/launch.json` (port 5183).
