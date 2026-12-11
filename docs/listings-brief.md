# Shops for lease: data contract

OpenWhere shows shopfronts that are advertised for lease now, placed on the shopfront map, with what the
records say about the spot around them. This file is the contract between the scrapers (one per source,
run on any machine), the merge pipeline (`pipeline/listings.py`) and the web app.

## Rules for every scraper

- Read only pages and JSON that a visitor's browser reads without signing in. Check `robots.txt` first and
  skip any path it disallows. At most one request a second; back off on 429 or 5xx.
- If a site shows a CAPTCHA, a bot wall, a login wall or blocks the requests, stop that source and write
  down what happened. Do not work around it (no CAPTCHA solving, no stealth browsers, no proxies).
- Keep no agent names, phone numbers, emails, descriptions written by the agent, or photos. A photo's
  address may be kept in the raw snapshot but never reaches the app.
- No credentials, no paid services, no installs beyond `pip install` into the project's `.venv`.
- Raw answers go under `hk-rent-scraper/data/<source>/<YYYYMMDD>.json.gz`, one file per run, so later runs
  show units coming on and off the market. `data/` and `out/` are gitignored: never commit them.
- Do not call the government Address Lookup Service (ALS) from a scraper. Placing is done in the merge.
- Each scraper is one file, `hk-rent-scraper/<source>.py`, standard library only if possible, with
  `python3 <source>.py listings` writing `hk-rent-scraper/out/listings_<source>.csv`, and a section in
  `hk-rent-scraper/README.md` in the same style as the others (what it reads, counts on the run date,
  columns, limits, the site's terms).

## Source CSV: `out/listings_<source>.csv`

UTF-8, header row, one row per unit advertised for lease (rent, not sale-only). Empty string for unknown.

| Column | Meaning |
| --- | --- |
| `source` | short id: `centaline`, `midland`, `ricacorp`, `hkp`, `28hse`, `squarefoot`, `spacious`, `link`, `ha`, `gpa` |
| `id` | the source's own id for the listing, stable between runs |
| `url` | the public page of the listing |
| `collected` | date of this run, `YYYY-MM-DD` |
| `published` | the date the source gives for the listing, if any |
| `building_tc`, `building_en` | building or estate name as given |
| `address_tc`, `address_en` | the fullest address given (street number if present) |
| `street_tc`, `street_en` | street name alone |
| `street_no` | street number alone, e.g. `23` or `23-25` |
| `district` | district or area name as the source gives it |
| `floor_class` | `street` (ground-floor shop facing the street), `upstairs`, `basement`, `mall` (inside a shopping centre), `other`, or empty |
| `floor_text` | the floor as given, e.g. `G/F`, `地舖`, `Low Floor` |
| `unit_text` | shop or unit number as given |
| `size_sqft` | area in square feet |
| `size_basis` | `saleable`, `gross` or empty when not said |
| `rent` | asking rent, HK$ a month |
| `rent_per_sqft` | as the source states it, else empty (the merge computes it) |
| `rent_inclusive` | `1` when the rent includes rates and/or management fees |
| `lat`, `lon` | WGS84 when the source gives a position, else empty |
| `suited_to` | trades the listing says the unit suits, `|`-separated, as given |
| `frontage_ft` | shop front width in feet, when given |

`centaline` is converted from `out/centaline_listings.csv` by the merge, so it needs no new scraper.

## Merge: `pipeline/listings.py`

Runs after `footfall.py`. Reads every `hk-rent-scraper/out/listings_*.csv` plus Centaline, and the latest
snapshot of each source.

1. Place each listing: the source's own position first; else match `street_tc` + `street_no` (or the
   building name) against the addresses the pipeline already knows (`pipeline/hkaddress.py`, the
   shopfront units). Record `placed_by`: `source`, `address`, `building`, `street`; drop unplaced rows
   from the map but count them.
2. Snap street-level listings to the nearest shopfront unit within 25 m on the same street when one
   exists (`unit`), so the unit's licence history and footfall apply.
3. The same unit listed by several agents is one listing with several `links`: same unit (or within
   15 m), floor class equal, size within 8%, rent within 10%.
4. `first_seen` is the earliest snapshot that holds the listing; `gone` listings are those in the
   previous snapshot but not the latest (kept 90 days for history only).

Output in `web/public/data/listings/`:

- `listings.json`: `{ "collected": "YYYY-MM-DD", "sources": [{ "id", "name", "count" }],
  "items": [ ... ] }`, each item
  `{ "id", "lat", "lon", "unit", "d", "floor", "sqft", "rent", "psf", "incl", "since", "addr": {"tc","en"},
  "suits": [...], "links": [{"src","url"}], "last": {"let","rent","sqft"} | null }`.
  `d` is the FEHD district code used everywhere else in the app. `last` is the unit's latest recorded lease
  (Centaline `last_*` columns) when there is one.
- `areas.json`: per district, street-level listings only: count, median asking HK$/sq ft (only with 5 or
  more listings), median size, and the count new in the last 30 days.
- `history.json`: per district, per week since the first snapshot: listed, new, gone.

Only medians and counts are summarised; nothing is scored or ranked.

## In the app

Wording follows the rest of the app: only what the records show; rents are always "asking rent"; unknown is
"No data" / 「沒有資料」. No advice, no scores, no "cheap" or "good value". All text through `web/src/i18n/en.ts`
and `zh.ts`. Links out to the source listing are fine; the app itself makes no outside requests. No photos.

**Free**
1. A "For lease" / 「放租」 toggle button beside Filters (top right, same `iconbtn glass` style, `aria-pressed`,
   a count badge). On when the app opens; Shops mode only; switching to Survival time or Footfall turns it off. Address bar `lease=0` turns it off, plus
   `lf=street|upstairs` and `ls=s|m|l` and `lr=s|m|l` when filters are set.
2. When on, the listings are an overlay (`MapHandle.setOverlay("lease", ...)`), one colour for street-level, a second
   for upstairs, a neutral one for other/mall, drawn above shop pins; the shop pins stay at full strength so everything shows at once.
3. A small legend panel (like the footfall legend): floor (All / Street level / Upstairs), size (Any / under 500 /
   500 to 1,500 / over 1,500 sq ft), asking rent (Any / under HK$30,000 / HK$30,000 to 80,000 / over HK$80,000),
   the count shown, the sources and the collection date.
4. Tapping a listing opens a card: address, floor, size, asking rent a month, HK$ per sq ft, "rent includes rates
   or management fee" when `incl`, listed since; the pavement outside (the footfall estimate, as the shop card shows
   it); "Open this shopfront" when `unit` is set (opens the existing shop card with its sign history); a link per
   source ("See the listing on Centaline"). Teams adds the latest recorded lease of the unit (`last`) and the
   district's median asking HK$ per sq ft for street-level listings (`areas.json`), as plain figures.

**Teams** (new features in `plan.ts` and `public/plans.json`)
- `site.lease`: Site check gains "For lease within 300 m": the count by floor and the nearest eight (address, floor,
  size, asking rent, distance); tapping one flies there and opens its card.
- `areas.lease`: an Area page gains "Shops for lease": street-level count, median asking HK$ per sq ft (5 or more
  listings, else "No data"), median size, and the collection date.
