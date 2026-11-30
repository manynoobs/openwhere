# Chains product: where the work stands

Paused 2026-11-30 at the user's request. Worktree `/Users/macbook/Desktop/openwhere/app-chains`, branch `chains-product` (from `origin/main` + `origin/hk-catering-scraper`). Nothing pushed. Spec: `docs/chains-spec.md`.

## Done and committed
- Build spec.
- `pipeline/derive.py` + tests: `brands.json` (1,760 brands), `areas.json` (96 station areas, 19 districts), `feed.json`, and `b` / `st` on `units.geojson`.

## Done, not in git (ignored data)
- Scraper outputs collected 2026-11-30 in `hk-*-scraper/out/` (about 116 MB). `osm.py` and `igeocom.py` need `~/.local/bin/python3.12` (system 3.9 has LibreSSL).

## Stopped part-way, uncommitted, NOT verified
- Interface shell (agent stopped mid-edit): sidebar, tool registry (`web/src/tools/`), Explore chips, theme, spring motion. `tsc` passed at the stop, but nothing was checked in a browser and the agent was repairing a bad edit when stopped. Review the diff before trusting it.
- `pipeline/places.py` and `web/public/data/places/` (agent stopped while still working on FEHD licence types; some category files exist, no tests yet, outputs unchecked).

## Next
1. Finish and verify the shell in a browser (desktop, phone, light, dark), then commit.
2. Finish `places.py`, validate against the contract, commit.
3. Build the tools, one folder each: Brands, Areas, New and gone, Shortlist; extend Site check (own-brand distance, anchors, save, print report).
4. Design review against the apple-design skill and the spec's wording rules.
5. Merge the uncommitted work sitting in `app/` (footfall, for-rent listings, budget sheet) and settle the diverged `main`.

Dev server: launch config `chains` in `/Users/macbook/Desktop/openwhere/.claude/launch.json` (port 5183).
