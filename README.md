<img src="docs/brand/openwhere-logo.svg" alt="OpenWhere" width="260">

**Ten years of Hong Kong shop licence records on one map.** OpenWhere shows every shopfront that has held a restaurant licence since 2016, with the food shops, stores and services around it, and turns the public records into the evidence a chain's site-selection team needs: where a brand is and has been, how areas compare, what opened and what stopped being listed last month, and what surrounds a candidate site.

**Live demo: https://manynoobs.github.io/openwhere/** (nothing to install; works on a phone too)

![OpenWhere: Tsim Sha Tsui with numbered pins](docs/desktop.png)

It reports what the records show, with the source and date beside every figure. It does not score sites, rank areas, predict how a business will do, or say why a shop left. Unknown values say "No data".

## What you can do with it

**Explore** (the map, from the sidebar's Home)
- **Restaurants**: every licensed shopfront since 2016 (14,920 listed now) as a pin with one number, its **store changes since 2016**. Green means the same sign the whole time, rising through lime, yellow and orange to red at four or more. A white pin has no licence listed now.
- **Places**, switched on by chip, each with its count: Food shops (16,489: bakeries, siu mei, fresh provisions, frozen confections, takeaway food factories, canteens, herbal tea shops, drinks and juice, cut fruit, sushi and seafood), Convenience stores (1,716), Supermarkets (1,299, with snack and grocery chains), Pharmacies and health and beauty (2,418), and behind "More": household and variety stores (351), hair and beauty, gyms, hotels and guesthouses, schools, malls, markets, entertainment, transport. At street zoom each food shop kind has its own glyph. A place's card gives its names, kind, brand (with how many of that brand are on the map, and a button to show them all), address and source.
- **Shop lifespan** colours the streets by the share of new shops no longer listed three years after they were first listed. Paler colour means fewer shops to go on.
- **Open a shop** by clicking a pin or searching in English or Chinese (`砵蘭街100`, `Hau Fook`, a shop name). The card leads with what a future occupier needs: the shop listed now with cuisine and price per person, the brand it belongs to (one tap opens Brands), store changes, how long the current shop has been there, the nearest MTR exit, its station area (one tap opens Areas), the licences on record (full kitchen or light refreshment, and a liquor licence where one is listed), rent medians nearby, every past shop at the address and the licence records behind it.
- **Filter** by cuisine, price, floor, licence type, outside seating or store changes; **play** 2016 to 2026 on the year bar; **pin** up to three shops to compare their histories on one time axis.

**Tools** (one tap from Home; every view is in the address bar, so a link reopens it)
- **Site check**: click any spot, choose a cuisine and radius. Same-cuisine shops listed now, nearest first; the count around a typical restaurant in the district; the three-year share no longer listed nearby beside Hong Kong's; licences, MTR exit; **my brand** (nearest branch and how many within 500 m and 1 km); chains nearby; shops and services in the radius; rent medians with their sample size. Save to the shortlist or print an A4 page.
- **Brands**: 1,771 restaurant brands (a name listed at three or more places since 2016). Branches listed now and since 2016, first listed and no longer listed by year, where it is by district and station area, every branch with what is listed there now, station areas without a branch (with a second brand to exclude), and a comparison with another brand.
- **Areas**: 96 MTR station areas and 19 districts in a table you sort yourself (alphabetical by default), with Hong Kong pinned for reference. An area shows change by year, four figures beside Hong Kong's (three-year share no longer listed, median street rent, chain share, typical price), its cuisine mix and the chains there.
- **New and gone**: signs first listed and no longer listed, month by month for 24 months, filtered by area, cuisine or chains only, exported as CSV.
- **Shortlist**: sites saved from Site check or a shop's card, kept in the browser, with a name and note each. Compare two to five side by side (surroundings, stability, cost, access, own network, anchors), print the table or export it as CSV.

**Language.** The interface is in Traditional Chinese (Hong Kong) or English: Chinese when the browser asks for any Chinese, otherwise English, and "中 | EN" beside Appearance switches it (kept in the browser; links stay language-neutral). CSV exports and printed pages follow the interface language. Every string lives in `web/src/i18n/en.ts` and `zh.ts`, and `npm run build` fails on interface text written into a component (`web/scripts/check-i18n.mjs`). The Chinese glossary is in DESIGN.md.

**Plans.** Everything above is free except the parts site-selection teams use for approval papers, which are marked **Teams** where they sit: in Site check, my brand, chains nearby, shops and services, rent nearby and print; in Brands, where it is not and the comparison with another brand; in Areas, sorting by a figure and the comparison with Hong Kong; in New and gone, the area and chains filters and the CSV; in Shortlist, more than three sites and the Compare sheet with its print and CSV. A locked part keeps its heading and one sentence on what it answers; tapping it opens the Teams sheet, where an access code unlocks Teams on that device. See [Plans](#plans).

![Site check: Japanese competitors within 200 m](docs/site.png)

![History panel for G/F, 100 Portland Street](docs/panel.png)

<img src="docs/phone-panel.png" alt="History panel on a phone" width="320">

## Run it

Use Node.js 24. All the data the app needs is in the repository, and the app runs offline: it makes no network requests at all, not even for map tiles.

```bash
cd web
npm ci
npm run dev
```

Open http://localhost:5173. For a static build, run `npm run build` and serve `web/dist` from a web server that supports HTTP range requests for the map tiles, or run `npm run preview`.

## Plans

`web/public/plans.json` sets which features are Free and which are Teams, so the split can change without touching code:

```json
{
  "version": 1,
  "contact": "Set contact in plans.json",
  "codes": ["<sha-256 of an access code>"],
  "free_shortlist_sites": 3,
  "features": { "site.mybrand": "teams", "brands.notin": "teams", "...": "teams" }
}
```

- `features`: each gated feature and its plan, `"free"` or `"teams"`. The keys, and the words the interface uses for each, are listed once in `web/src/plan.ts` (`FEATURES`). Moving a feature to `"free"` unlocks it for everyone; the Teams sheet lists whatever is left in Teams.
- `free_shortlist_sites`: how many sites the Free shortlist keeps.
- `codes`: SHA-256 hashes (hex) of `openwhere-teams:` followed by an access code in capitals without hyphens. Never the codes themselves. Removing a hash withdraws that code: devices that unlocked with it go back to Free on their next visit. The demo code is in `docs/teams-demo-code.local.md`, which is not committed.
- `contact`: who to ask for access. The Teams sheet shows an "Ask for access" line only once this is changed from the placeholder. No prices are shown anywhere.

`npm run build` runs `web/scripts/check-plans.mjs` first, which fails the build when `plans.json` is malformed, when a hash is not a hash, or when a feature key used in `web/src` is missing from it.

Tools ask one question, `usePlan().can("brands.notin")`, and show the shared `Locked` piece when the answer is no. The answer comes from an entitlement provider (`EntitlementProvider` in `plan.ts`: `redeem(input)` and `verify(saved)`); the one in use, `AccessCodeProvider`, checks the code in the browser against the hashes. An account service can replace it through `setEntitlementProvider()` without touching any tool.

**This is a courtesy gate for demos and pilots, not security.** OpenWhere is a static site: every data file is public on the host, and the code is checked in the visitor's browser, so anyone with the developer tools can read the data or flip the switch. Protecting Teams for real needs a server that withholds the Teams data (or the files Teams features read) from visitors without an account.

## How the numbers are made

### Store changes

The source is the Food and Environmental Hygiene Department's restaurant licence list, which DATA.GOV.HK has archived daily since 2016 in English and Chinese. The map reads the first file of each month from that archive, and the latest list, of 30 Nov 2026, as FEHD published it that day (`pipeline/extend.py`). Each row gives a licence number, a sign, an address, a licence type and an expiry date. Nothing in it names an operator or a tenant, so the app never does either.

Counting licence numbers would overstate how often shops change: a new restaurant usually gets a six-month provisional licence (numbers starting 38 or 39), then a full licence (22 or 31). The pipeline links records into **sign histories** using only these named rules:

| Records show | Treated as |
| --- | --- |
| Same licence number, sign text changes | One history |
| Provisional number, then a full number within 9 months, signs match in either language | One history (inferred link) |
| As above, but the first sign is a placeholder such as "No Record" | One history, marked unresolved |
| As above, but the signs differ | Two histories, flagged as possibly linked |
| Different numbers, matching sign, gap under 12 months | One history (inferred link) |
| Anything else | Separate histories |

A **store change** is a history with a different sign listed after the previous one at that unit stopped being listed. A shop that opens beside another is not a change. Hand-checked examples:
- **G/F, 100 Portland Street:** 7 licence numbers, 4 sign histories, **3 store changes**.
- **G/F, 11A Hau Fook Street:** 6 licence numbers, **4 store changes**.

### Shop lifespan

Only shops that opened after January 2016 are used, so each one's start date is known: 9,726 at street level across Hong Kong in the files up to 30 Nov 2026. Shops that are still listed today count as lasting *at least* as long as they have so far; they are not dropped. This is the Kaplan–Meier method, weighted by distance (σ ≈ 150 m) around every point.

- Across Hong Kong, the share still listed three years after opening is **76%**.
- The legend reads this as turnover, the share no longer listed within three years: yellow is the Hong Kong average (24%), 39% and above is red, 9% and below is green. One scale covers the whole territory, so a street in Sha Tin and one in Mong Kok read alike.
- The surface is drawn as 4 km tiles at 8 m a pixel, so it stays sharp at street level anywhere.
- Colour fades toward white as the number of nearby shops falls from 15 to 3. Below 3 shops nothing is drawn.

### Cuisine

The licence lists carry no cuisine, so it is guessed from each current shop's sign, in two passes:
1. Keyword rules on the Chinese and English names labelled 8,235 of the 14,928 shops listed in the 1 Nov 2026 file.
2. Hand labels from `data/cuisine_manual.json` labelled 1,142 more. The 687 labels were written by Claude, the AI assistant this project was built with, reading each Chinese and English sign in Yau Tsim; they apply wherever the same sign appears. No person checked them all.

The other 5,551 stay "unclear from the name" rather than being guessed. A spot check of 45 rule labels found 41 right; the patterns behind the misses were then added.

OpenRice (next section) then replaces the guess where a shop has a matched listing, which fills in most of the unclear ones: **12,719 of 14,920 shops listed now (85%)** have a cuisine. Where the cuisine comes only from the name, the app says so.

### Price and cuisine from OpenRice

The project's OpenRice collector gathered every restaurant and beverage listing in Hong Kong (name in Chinese and English, address, coordinates, price range, cuisines); 28,764 of them are marked as still trading. `pipeline/openrice.py` attaches a listing to one of our current shops only when they clearly describe the same place:
- the names match closely and the points are within 150 m; or
- the street number and street agree and the names are similar; or
- the names are fairly close and the points are within 60 m.

Each listing and each shop is used once, best match first, and a listing's Chinese and English names are both tried.

**10,870 of the 14,744 named shops listed now (74%) have an OpenRice price and cuisine.** Shops without a match say "No data". OpenRice's cuisine replaces the guess from the name, except for dish types OpenRice doesn't record (hot pot, bar, café, noodles, fast food).

OpenRice's terms restrict copying, so the raw listings stay out of this repository. Only the matched price band and cuisine labels reach the app, credited to OpenRice.

### Places

`pipeline/places.py` builds one file per category from the team's collectors' output (nothing is downloaded at build time):
- **Food shops**: FEHD food licences and permits (bakeries, siu mei and lo mei, fresh provision shops, frozen confection, food factories, factory canteens, herbal tea, non-bottled drinks, cut fruit, sushi, oysters and seafood), latest list. The department publishes no position for permits, so `fehd.py permits` gives them one from the written address (matched to a licence, a restaurant shopfront or a shop of the collectors' files, else the government Address Lookup Service when the street or building it returns agrees, else a shopping centre or market that the address names, or a hotel or hostel with the same full name and numbered street address, and last a railway station, bus terminus or pier the address names as iGeoCom names it, or another iGeoCom record or Drug Office row at the same address, and very last a venue the address names exactly as iGeoCom does (a theme park, racecourse, the airport's passenger terminals, a campus, club, school, hotel, park, beach or market), whose point then marks the venue, not the stall, each among the licences of the permit's own district; never to a permit's own earlier position, see "Rebuilding the place layers"); 8,637 of 9,167 are placed. The 530 left are mostly ordinary street addresses with no other record at that number (where the lookup returns another building), at lot and village addresses, at bus interchanges and piers written another way, on boats, or at a venue written otherwise than iGeoCom names it (racecourse stands, "CUHK", "HKUST") or in a part of a site its point does not stand for (the airport's cargo areas and outer concourses, Disneyland's offices, Ocean Park's Water World). A permit at a premises already on the map (a restaurant, food shop, convenience store, supermarket or pharmacy, by name or brand within 40 m or by the same building and shop number) adds no marker, and premises holding only vending-machine permits are left off.
- **Convenience stores, supermarkets and household stores**: the chains' own store lists (`hk-places-scraper/locators.py`: 7-Eleven, Circle K, Wellcome, Market Place, Best Mart 360, 759 Store, AEON with Daiso, Living PLAZA and Mono Mono, YATA, DS Groceries, Kai Bo), the Drug Office register (most chain stores hold a poison licence), FEHD licences and permits, iGeoCom and OpenStreetMap, merged by brand, distance and written address. For a chain with a store list, its branches on the map are the list's branches: each one takes the rows of other sources for the same shop (and a position from iGeoCom, the Drug Office, the chain, a licence or an address lookup, in that order), and a place of that chain the list does not hold is dropped. Chains without a list keep the register rule: a place seen only in OpenStreetMap or a food permit is dropped once the registers list 20+ of the chain's shops (checked against Wellcome's list: none of 25 permit-only Wellcome places is a listed branch). Rows of one brand naming the same premises count once, including repeat listings. A licence or address-matched listing for those premises takes precedence when the chain puts its pin more than 300 m away. Distinct shop numbers, floors and street numbers can identify separate branches in the same complex. For permits that name a centre with a consistent local position, a candidate point must also be within 300 m of the centre. Household and variety chains (Japan Home Centre, Daiso, Living PLAZA, Mono Mono) have their own layer instead of sitting among pharmacies.
- **Pharmacies and health and beauty**: the Drug Office register of medicine sellers, and OpenStreetMap.
- **Hotels and guesthouses, clubs, karaoke** (Home Affairs Department), **schools** (Education Bureau), **fitness rooms and sports centres** (Leisure and Cultural Services Department), **cinemas** (Culture, Sports and Tourism Bureau), **public markets, hawker pitches and trade licences** (FEHD), **Housing Authority shopping centres**, all through the Common Spatial Data Infrastructure portal; other malls, stations and MTR exits from iGeoCom.
- **Hair and beauty, private gyms**: OpenStreetMap only, and marked in the app as incomplete.

Each place keeps its source key; `places/index.json` lists every source with its date. MTR exits and distances are straight-line, not walking routes: the median shop is 244 m from its nearest exit.

### Rent nearby

Each shop's card gives the rents of shops let around it, from the leases Centaline Commercial records. `pipeline/rents.py` takes recorded (not estimated) retail leases of the last three years on the shop's own level: street-level shops for a street-level shopfront, upstairs shops otherwise. It uses the leases within 150 m, or within 300 m where 150 m holds fewer than five. Leases that Centaline places only by street are left out.

The panel shows:
- the median rent per square foot a month, with the middle half of the range;
- the median lease, in HK$ a month and square feet;
- the median asking rent of units advertised now within 300 m;
- the Rating and Valuation Department's latest average for the shop's area (Hong Kong Island, Kowloon or the New Territories), to read the street against.

Only these medians reach the app, never a single lease. **12,209 of the 20,036 shopfronts (61%)** have five or more leases nearby; Centaline's records are densest in the main shopping streets. Street-level medians run from $17 to $433 per square foot, with $65 the middle shopfront; upstairs, from $16 to $80, with $33 in the middle.

### Brands, areas and the monthly feed

`pipeline/derive.py` reads only the published app files and writes `brands.json`, `areas.json`, `feed.json` and two fields on each shopfront (its brand and station area). The rules are in its docstring and in `docs/chains-spec.md`; in short:
- A **brand** is a sign name, normalised (branch names, legal suffixes and generic words such as 餐廳 removed), listed at three or more places since 2016; one hotel or mall block counts once.
- A sign counts as **no longer listed** only after it has been missing from three monthly files, because licences often drop off for a month or two at renewal. The newest months therefore show new signs only.
- A **station area** is the shopfronts whose nearest MTR exit belongs to that station, within 800 m.
- **Rent** in Areas and Site check is a median of street-level lease records with the number of units it rests on, shown only from five.

## Numbers for Hong Kong

| | |
| --- | --- |
| Licence files read, Jan 2016 to 30 Nov 2026 (EN + TC) | 264: the first of each month from the archive, and FEHD's own list of 30 Nov 2026; none set aside as damaged |
| Shopfronts on the map, all floors | 20,036 (14,920 listed now) |
| Street-level shopfronts placed on the map | 12,384 of 12,970 (95%) |
| New street-level shops since 2016 still listed after 3 years | 76% (shop lifespan tiles, 30 Nov 2026 list) |
| Current shops with a cuisine label | 12,719 of 14,920 (85%), from OpenRice or the name |
| Current shops with an OpenRice price per person | 10,870 of 14,744 named shops (74%) |
| Shopfronts with a rent median nearby | 12,209 of 20,036 (61%) |
| Restaurant brands (3+ places) | 1,771 |
| Station areas, districts | 96, 19 |
| Places | 16,489 food shops, 1,716 convenience stores, 1,299 supermarkets, 2,418 pharmacies and health and beauty, 351 household and variety stores, 1,492 hotels and guesthouses, 5,337 schools, 859 malls, 362 markets, 1,002 entertainment, 2,714 transport, 430 hair and beauty, 163 gyms |

## Rebuild the data

The public checkout includes the app's exported data. The licence pipeline needs Python 3.12 with DuckDB; a full run downloads about 1.3 GB and takes around an hour. OpenRice listings, places and rents come from the collectors in `hk-catering-scraper/`, `hk-places-scraper/` and `hk-rent-scraper/` (each has a README; `osm.py` and `igeocom.py` need Python 3.12), whose output stays out of this repository. Without them, skip `openrice.py`, `places.py` and `rents.py`: prices, places and rents will be missing and cuisine will come from shop names.

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r pipeline/requirements.txt
cd pipeline
python gate0.py probe                  # check the archive answers, EN and TC
python gate0.py pull --step monthly    # first good file of each month, EN + TC
python ingest.py                       # dated spans per licence number
python units.py parse
python units.py geocode --workers 6    # Address Lookup Service, cached
python units.py build                  # addresses -> units
python histories.py                    # link rules, store changes
python cuisine.py                      # cuisine guessed from current signs
python openrice.py                     # optional: match OpenRice listings
python export.py                       # web/public/data
python facilities.py                   # MTR exits and their distance
python relocate.py                     # shopfronts drawn in another district (needs igeocom_places.csv; see below)
python heat.py                         # shop lifespan tiles, from web/public/data/units
python rents.py                        # rent medians (needs hk-rent-scraper/out)
python places.py                       # places layers (needs hk-places-scraper/out, hk-catering-scraper/out; see below)
python derive.py                       # brands, areas, the monthly feed; brand and station area on each shop
python retail_brands.py                # current retail brands, using the final published areas and place layers
python footfall.py                     # footfall estimate tiles (reads the model outputs in ../app; see below)
python listings.py                     # shops advertised for lease (needs hk-rent-scraper/out)
```

`footfall.py` needs the footfall model's outputs, which live in another checkout: `<source>/data/raw/footfall/<area>/segments.geojson`, `fused.csv` and `flows.csv` for the 19 areas, and `hk/src/tpedm_dcd.geojson` (`--source` defaults to `../app`, read only). Without them it prints why and writes nothing, leaving `web/public/data/footfall/` as it is. It also reads `units.geojson`, `facilities.geojson` and `areas.json`, so run it after `derive.py`. The contract is `docs/footfall-brief.md`.

### Rebuilding the place layers

The place layers (`web/public/data/places/`) come from the collectors' output, which stays out of this repository. Run these in this order, from the repository root; with the collectors' files and the lookup cache (`hk-catering-scraper/data/als_cache.json`) present, no step needs the network, and running the sequence again changes no file:

```bash
# 1. collectors (network; skip any whose output in out/ you keep)
(cd hk-catering-scraper && python3 fehd.py latest && python3 fehd.py positions)
(cd hk-places-scraper && python3 csdi.py && python3 drugoffice.py)
(cd hk-places-scraper && ~/.local/bin/python3.12 osm.py && ~/.local/bin/python3.12 igeocom.py)
(cd hk-places-scraper && python3 locators.py)   # last: it places addresses against the files above
# 2. permits, from the files above and units.geojson only
(cd hk-catering-scraper && python3 fehd.py permits --no-lookup)
# 3. the layers
python3 pipeline/places.py              # also refreshes retail_brands.json from the published layers
```

The current retail brand index can also be rebuilt without collector files or network access: `python3 pipeline/retail_brands.py`. It reads the four published convenience, supermarket, household and pharmacy layers, their source dates, restaurant district records, MTR exits and existing area ids. Rerun it after `derive.py` if district records, exits or area ids changed. Its contract and conservative district inference are documented in `docs/chains-spec.md`.

`fehd.py permits` never reads the published place layers or an earlier permit position: what a permit is matched against (FEHD licences with their own position, the restaurant shopfronts, and the shops, shopping centres and markets that `places.py` merges from the collectors' files without the permits) is built by `places.reference_layers`, and a full run places every permit afresh. Leave out `--no-lookup` to ask the Address Lookup Service for addresses not yet in its cache. `pipeline/tests/test_places.py` (`PermitReferencesIndependent`) fails if the permit step comes to depend on the published layers again.

To add a newer licence list without the full rebuild (for example FEHD's own `LP_Restaurants_EN.XML` and `_TC.XML` as `hk-catering-scraper/fehd.py` saves them), `extend.py` keeps the published units, positions, rents and OpenRice matches and reruns only the licence part: `ingest.py`'s spans over every file in `data/raw/` plus the new one, then `histories.py`'s link and store-change rules. A licence not on the map joins the shopfront filed under the same address, or one within 150 m that its address names as the same premises; otherwise it becomes a new shopfront at FEHD's position. A shopfront whose current sign changes loses its OpenRice match and gets a cuisine guessed from the new name; price is "No data". New shopfronts have no rent median.

`relocate.py` (offline, run after `export.py` or `extend.py` and before `heat.py`) moves a shopfront whose point lies in another district than its FEHD district code to the building its address names in its own district. The unit step used to accept a lookup answer with the right street and number in any district, so dozens of Castle Peak Road licences of Tsuen Wan, Tuen Mun, Yuen Long and Kwai Chung were drawn in Cheung Sha Wan. A shopfront moves only when the iGeoCom records around its point put it in another district, few shopfronts of its own code on other streets are nearby, no place its address names is in another district, and an iGeoCom record or three shopfronts of its district with the same building name or street number agree on a point at least 1 km away. The rest are listed in `data/relocate.log`. A moved shopfront gets its nearest MTR exit again and loses its rent median until `rents.py` runs; rerunning changes nothing. Its rules are in the module's docstring and `pipeline/tests/test_relocate.py`.

```bash
python extend.py --check                                   # rebuild the published histories from data/raw; must report no differences
python extend.py --add EN.xml TC.xml                       # the new list becomes the latest file
python relocate.py                                         # shopfronts drawn in another district
python heat.py                                             # shop lifespan tiles from the updated unit files
python derive.py
```

The link rules and the derived files have tests: `cd pipeline && python -m unittest discover tests`.

`PRODUCT.md` records who the product is for and what it must never claim; `DESIGN.md` records the design system and the shared tool vocabulary; `docs/chains-spec.md` holds the data contracts.

## Repository layout

```
pipeline/            download, ingest, address resolution, link rules, cuisine, places, rents, derive
  tests/             link-rule tests, the hand-checked shopfronts, derived files
hk-*-scraper/        collectors for OpenRice, places and rents (outputs not committed)
web/                 Vite + React + TypeScript + MapLibre GL app
  public/data/       exported data: units, histories, places, brands, areas, feed
  public/tiles/      Hong Kong basemap (Protomaps PMTiles extract)
  src/map/           map layers, pins, places, basemap style
  src/components/    sidebar, search, shop and place cards, filters, legend, year bar
  src/tools/         Site check, Brands, Areas, New and gone, Shortlist, and their shared pieces
  src/plan.ts        Free and Teams: feature keys, the entitlement provider, usePlan()
  public/plans.json  which features are Teams, access code hashes, contact
docs/                spec, tool designs, screenshots, brand files
```

## Limits

- Monthly sampling misses a shop that opened and stopped being listed between two monthly files.
- 586 street-level addresses (5%) could not be placed reliably and are left off the map.
- Link rules can be wrong. Every link is labelled with the rule that made it, and the card lists the records behind it.
- Brands are grouped by the name on the restaurant licence. Chains whose shops hold no restaurant licence (many coffee kiosks, takeaway counters) are under-counted or missing, and small groups can be unrelated shops sharing a name.
- Ten chains are counted from their own store lists of 30 Nov 2026. 759 Store shows 151 of its 165 listed branches (for the other 14 the government Address Lookup Service returned another building or street, or nothing that agrees with the written address) and Kai Bo 105 of 107. PARKnSHOP (with Fusion, Taste, International), Watsons and Mannings refuse scripted requests, and Japan Home Centre, Sasa and the smaller chains publish no reachable list, so they still come from the government registers and may be over- or under-counted. Wellcome's list holds 283 rows for 282 distinct mapped premises where the press reported "over 320" in April 2026.
- Hair and beauty salons and private gyms have no government list; those on the map are the ones mapped on OpenStreetMap, which is far from complete.
- Where OpenRice has no match, cuisine is a guess from the name, and about 2,200 current shops can't be guessed at all. OpenRice prices are the listing's own band and may be out of date.
- Rent nearby is what shops around a unit let for, not the rent of that unit. Centaline records the leases it hears of; large malls and outlying areas have few. Every rent figure gives its sample size.
- Shop lifespan's colours are centred on Hong Kong's own average.
- The Teams plan is checked in the browser. It keeps the free product calm and gives pilots a way in; it does not stop anyone determined from reading the Teams figures, which come from the same public files.

## Sources and credits

- Contains data from the Government of the Hong Kong SAR: Food and Environmental Hygiene Department (restaurant, food, trade and hawker licences, public markets); Lands Department (iGeoCom); Department of Health Drug Office (register of medicine sellers); Home Affairs Department (hotels and guesthouses, clubs, karaoke); Education Bureau (schools); Leisure and Cultural Services Department (fitness rooms, sports centres); Culture, Sports and Tourism Bureau (cinemas); Housing Authority (shopping centres); Rating and Valuation Department (area rents); via [DATA.GOV.HK](https://data.gov.hk) and the [Common Spatial Data Infrastructure portal](https://portal.csdi.gov.hk). Building locations from the [Address Lookup Service](https://www.als.gov.hk).
- Price per person and cuisine for matched shops: [OpenRice](https://www.openrice.com). Shop rents: [Centaline Commercial](https://oir.centanet.com) leases and listings, as medians.
- © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, available under the Open Database Licence; basemap rendered with [Protomaps](https://protomaps.com) and [MapLibre GL JS](https://maplibre.org).

Reconstructed from public records. Not a record of ownership, tenure or trade.

## Licence

The code is under the [MIT licence](LICENSE). The data keeps the terms of its sources listed above.
