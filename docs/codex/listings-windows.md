# Codex job: shops for lease, windows machine

Goal: collect every shopfront advertised for lease in Hong Kong from these sources, in the shared CSV format.

**Your sources:** Agency sites: Midland ICI (midlandici.com.hk, shops for lease), Ricacorp Commercial (ricacorp.com.hk, shops), Hongkong Property Services (hkp.com.hk, shops). Source ids: `midland`, `ricacorp`, `hkp`. These are the biggest after Centaline, so do Midland first.

## How to work
- If Codex says the configured model is not supported with a ChatGPT account, run it with `-m gpt-5.6-sol` (that one works on this account).
- Repository: https://github.com/manynoobs/openwhere . Clone it (or `git fetch`) and create branch `listings-windows` from `origin/main`.
  Work only inside `hk-rent-scraper/`. Do not touch any other folder.
- Write one script per source as described in the contract below, run it once for real, and fill the README section with the real counts.
- Before writing each scraper, open the site in a normal way, find how its listing pages or its JSON load, and read its robots.txt.
  If a source is blocked, behind a login or shows a CAPTCHA, stop that source and write why in `hk-rent-scraper/out/REPORT_windows.md`; go on with the next.
- Shop listings only (retail / 商舖 / 舖位), for lease. Skip offices, industrial, residential and sale-only.
- Add a tiny self-check in each script (`python3 <source>.py check`) that parses a saved snapshot and asserts the columns.
- When done: commit the scripts and README on `listings-windows` (never commit `data/` or `out/`), and write `out/REPORT_windows.md`
  with, per source: rows, rows with a position, rows with a street number, floor_class counts, problems.
  Then zip `hk-rent-scraper/out/listings_*.csv`, `hk-rent-scraper/out/REPORT_windows.md` and `hk-rent-scraper/data/<your sources>/`
  into `listings_windows.zip`. The owner will copy that zip to the Mac. Do not push unless the owner tells you to.

---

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

## In the app (built after the data)

Wording follows the rest of the app: only what the records show, asking rents are "asking", unknown is
"No data". No advice, no scores.
