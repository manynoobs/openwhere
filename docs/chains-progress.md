# Chains product: where the work stands

Updated 2026-11-30. Worktree `/Users/macbook/Desktop/openwhere/app-chains`, branch `chains-product` (from `origin/main` + `origin/hk-catering-scraper`). Nothing pushed. Specs: `docs/chains-spec.md`, `docs/chains-tools.md`.

## Built and committed
- Data: `pipeline/derive.py` (1,760 brands, 96 station areas, 19 districts, 24-month feed) and `pipeline/places.py` (12 place categories, about 32,000 places), both with tests.
- Interface: sidebar with Home and tools, Explore layers, light/dark, spring motion, phone bottom sheet.
- Tools: Site check (my brand, chains nearby, shops and services, rent nearby, print), Brands, Areas, New and gone (CSV), Shortlist (compare 2–5 sites, print, CSV).
- One shared tool vocabulary (`web/src/tools/common.tsx`, `tools.css`); README, PRODUCT.md, DESIGN.md updated.
- Checked: `npm --prefix web run build` passes; 60 data tests pass; fresh loads verified headless at 1440×900 and 390×844 in light and dark with no page errors and no outside requests.

## Not in git (ignored data)
- Scraper outputs collected 2026-11-30 in `hk-*-scraper/out/` (about 116 MB). `osm.py` and `igeocom.py` need `~/.local/bin/python3.12`.

## Known limits
- Retail chains with no government list are under-counted (759 Store, Best Mart 360, AEON, YATA, Watsons); 7-Eleven and Circle K are about 8% over-counted.
- Hair, beauty and private gyms come from OpenStreetMap only.
- 41% of signs no longer listed have no cuisine; about 300 brands lack an English or a Chinese name; a few small brand groups mix unrelated shops.
- Area rent counts overlapping lease sets separately; the fix belongs in `pipeline/rents.py`.
- Printing the map picture is tested in Chromium only.
- On a phone, a brand's network is only partly framed when it opens.
- Interface is English only; there is no sign-in or payment. Free and Teams plans exist (`web/public/plans.json`, `web/src/plan.ts`), unlocked by an access code checked in the browser: a courtesy gate, not protection, since every data file is public.

## Next
1. Push `chains-product` and open a pull request against `main` (needs the user's go-ahead; `main` has diverged locally in `app/`).
2. Merge the uncommitted work sitting in `app/` (footfall model, for-rent listings, budget sheet).
3. Chinese interface; accounts, plans and payment; store locators for the under-counted chains.

Dev server: launch config `chains` in `/Users/macbook/Desktop/openwhere/.claude/launch.json` (port 5183).
