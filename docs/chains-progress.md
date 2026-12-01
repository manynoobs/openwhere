# Chains product: where the work stands

Updated 2026-11-30. Worktree `/Users/macbook/Desktop/openwhere/app-chains`, branch `chains-product` (from `origin/main` + `origin/hk-catering-scraper`). Nothing pushed. Specs: `docs/chains-spec.md`, `docs/chains-tools.md`.

## Built and committed
- Data: `pipeline/derive.py` (1,760 brands, 96 station areas, 19 districts, 24-month feed) and `pipeline/places.py` (12 place categories, about 34,000 places), both with tests.
- FEHD permits on the map (2026-11-30): `hk-catering-scraper/fehd.py permits` places 8,151 of 9,167 permits (118 by exact address as before, 3,536 by matching building and shop, 1,660 by building only, 2,837 by the government Address Lookup Service, kept only when the street, village or building agrees, score 60+, 70+ for a name alone, and in the permit's district); 1,016 stay unplaced. `places.py` adds 2,395 food shop markers from them (herbal tea 318, drinks and juice 175, cut fruit 195, sushi/sashimi/oyster/seafood 271, frozen confection 975, milk and other 461) and 131 supermarket/snack markers; 4,210 permits are add-ons to a premises already on the map (food licence, restaurant shopfront, food shop, convenience store, supermarket or pharmacy) and add none. 618 premises holding only vending-machine permits are not shown.
- Interface: sidebar with Home and tools, Explore layers, light/dark, spring motion, phone bottom sheet.
- Tools: Site check (my brand, chains nearby, shops and services, rent nearby, print), Brands, Areas, New and gone (CSV), Shortlist (compare 2–5 sites, print, CSV).
- One shared tool vocabulary (`web/src/tools/common.tsx`, `tools.css`); README, PRODUCT.md, DESIGN.md updated.
- Plans: Free and Teams (`web/public/plans.json`, `web/src/plan.ts`), 13 Teams features, unlocked by an access code.
- Languages: Traditional Chinese (Hong Kong) and English (`web/src/i18n/`, 716 keys, glossary in `DESIGN.md`); the build fails on hard-coded interface text.
- Checked: `npm --prefix web run build` passes; 81 data tests pass (`pipeline/tests/test_histories.py` needs `duckdb`, which is not installed here). Every tool was opened headless in Chromium in Chinese and English at 1440×900 and 390×844, light and dark, Free and Teams (296 screenshots, no page errors, no outside requests), and all 296 were read by reviewers; the defects found were fixed. The place card was opened on desktop in both languages and on a phone in English.

## Not in git (ignored data)
- Scraper outputs collected 2026-11-30 in `hk-*-scraper/out/` (about 116 MB). `osm.py` and `igeocom.py` need `~/.local/bin/python3.12`.

## Known limits
- Retail chains with no government list are under-counted (759 Store, Best Mart 360, AEON, YATA, Watsons); 7-Eleven and Circle K are about 8% over-counted.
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
