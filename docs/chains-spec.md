# OpenWhere for chains: build spec

Branch `chains-product`, worktree `/Users/macbook/Desktop/openwhere/app-chains`. Written 2026-11-30. This file is the contract between the people (and agents) building in parallel. If you need to change a contract, change this file in the same commit and say so in your report.

## Who it is for

1. **Chain site-selection teams** (the buyer). They decide repeatedly where to open, what to pay, and where competitors are moving. They need evidence they can put in an internal approval paper.
2. **The curious public** (the funnel). Anyone should be able to open the map and enjoy poking at a street: what was here before, what is around, how the street has changed.

## Rules that do not change

- Say only what the records show. Never say closed, failed, vacant, operator, tenant. A sign is "listed" or "no longer listed".
- No scores, grades, predictions or advice. Tools *screen* and *compare* on stated facts ("areas with 40+ restaurants and no branch of this brand within 500 m"), and every number names its source and date.
- One stated exception (ADDED 2026-12-03): the footfall estimate (`docs/footfall-brief.md`) is the one modelled figure. It is always labelled an estimate, shown as a class word and a multiple of a typical pavement in the same district (never people counts, never compared across districts), says how it was reached, and is still never a score or advice; lists are sorted by the estimate and say so.
- Unknown is shown as unknown ("No data"), never as zero.
- The app is a static site that makes no network requests beyond its own files.
- Interface text is in Traditional Chinese (Hong Kong) and English, plain and short, switched from the control beside Appearance; every string lives in `web/src/i18n/` and the glossary is in `DESIGN.md`. Shop names and addresses are shown in Chinese and English.
- Follow DESIGN.md tokens. Colour is reserved for data. No gradients, glows, emoji, badges like "New", uppercase tracked labels, or decorative icons.

## Interface structure

Apple Maps is the model: the map is the product, panels float over it as translucent material, one thing opens at a time.

- **Sidebar** (left, 360 px, glass; a bottom sheet with three detents under 720 px wide). Top: logo and search. Under search it shows exactly one of:
  - **Home**: *Explore* (category chips that switch map layers on and off) and *Tools* (a short list: Site check, Brands, Areas, New and gone, Shortlist). Each tool row is an icon, a title and one line saying what it answers.
  - **A tool**: title bar with a back chevron, then the tool's own content. Back returns to Home along the same path it came in.
- **Detail panel** (right, existing UnitPanel) for one shopfront or one place.
- **Map controls** (top right): Shops / Shop lifespan segmented control, Filters, appearance (light, dark, auto), About.
- **Year bar and legend** (bottom), as now.
- Density: a panel shows at most three or four groups before scrolling, each group has one heading, and secondary detail sits behind a disclosure ("Show all 50", "Licence records").

Motion (apple-design skill): feedback on pointer-down; panels and sheets move on critically damped springs and can be grabbed mid-flight; the bottom sheet tracks the finger 1:1, projects momentum to pick its detent, and rubber-bands at the ends; enter and exit follow the same path; `prefers-reduced-motion` swaps movement for a short cross-fade; `prefers-reduced-transparency` makes glass solid.

## Tools

Each tool lives in `web/src/tools/<name>/` and is registered in `web/src/tools/index.ts`. A tool gets a `ToolContext` (the loaded units, meta, map handle for fly-to / highlight / overlay, current filters, and `openUnit(id)`), and renders its sidebar content. A tool must not edit `App.tsx` or `MapView.tsx` beyond what the registry offers; ask for a registry feature instead.

| Tool | Folder | Answers |
| --- | --- | --- |
| Site check | `site/` (existing SiteCheck moved in) | What is around this spot: competitors, prices, rents, turnover, anchors, how close my own branches are, and the footfall estimate outside |
| Brands | `brands/` | Where a chain is, where it opened and stopped being listed each year, what replaced it, busy food areas it is not in, and busy streets (by the footfall estimate) with no branch within 300 m |
| Areas | `areas/` | How station areas and districts compare: restaurants now, openings and signs gone per year, turnover, rent, cuisine and price mix, share of chain branches, and the busiest streets by the footfall estimate |
| New and gone | `feed/` | Which signs were first listed and which stopped being listed, month by month, in an area |
| Shortlist | `shortlist/` | Saved candidate sites side by side, as a table that can be printed or exported as CSV (with a footfall estimate row) |

## Plans (ADDED 2026-11-30)

Free and Teams. `web/public/plans.json` maps each gated feature key to `"free"` or `"teams"` and lists access-code hashes; `web/src/plan.ts` declares the keys (`FEATURES`) and is the only place that answers "may this visitor use X": a tool calls `usePlan().can(key)` and shows `Locked` (in `tools/common.tsx`) when the answer is no, and must not run the feature's own work (overlays, file loads) while locked. A link that asks for a Teams view while locked opens the tool with the locked row in view, never an error. `ToolContext.shortlist` gains `limit` and `full`; `add()` does nothing at the limit. `web/scripts/check-plans.mjs` (run by `npm run build`) fails when a key used in `web/src` is missing from plans.json. The gate runs in the browser and protects nothing: every data file stays public.

**Footfall in the tools** (ADDED 2026-12-03). Shared pieces in `web/src/tools/footfall.tsx` (the street card's swatch, figure and period bars). Free: the shop card's one line ("Pavement outside: Busy, 2.1× typical (estimate)", Show on map), Site check's class word, Areas' top 3 busiest streets with the share of pavement Busy or above, and the Shortlist compare row and CSV line. Teams:
- `site.footfall`: Site check "Footfall outside": multiple, three periods, share of same-district pavement within 300 m it is busier than (by length), the other side when both are medium or high confidence, how it was estimated, and the busiest named streets within 300 m (same district, up to 5), lit with `highlightLines` while their list is open and the map shows Footfall. In the printed page.
- `areas.footfall`: all ten of the area's busiest streets (grouped by district when a station area reaches into two).
- `brands.footfall`: "Busy streets without this brand": streets at Busy or above (level >= 1.25) with no branch listed now within 300 m of the street's bounding box, one district at a time (picker, default the district with the most), with restaurants listed now matched to the street in `footfall/units.json`. Address bar `show=foot&farea=<area id>`.

## Data contracts (`web/public/data/`)

Existing files keep their shape. New files:

**The latest file** (ADDED 2026-11-30). `meta.latest_file` is usually the first file of a month, but `pipeline/extend.py` can add a later list in the same month (FEHD's own list of 2026-11-30 after the archive's 2026-11-01). "Listed now" always means listed in that file: `listed_in_latest_snapshot` in the unit files, the last digit of `l` in units.geojson (`export.listed_flags` compares the latest year with the latest file's day, not its month) and `branches[].to == null` in brands.json (`derive.py` compares the branch's last day with `latest_file`). Months stay months: a sign last seen on 2026-11-01 and missing from 2026-11-30 has `to` "2026-11" and is within `hold_months`, so it is neither listed now nor counted as gone.

### `brands.json`
```ts
interface BrandsFile {
  generated: string;              // ISO date
  min_branches: number;           // a brand needs this many branches ever (3), at 3+ different places (one hotel or mall block counts once)
  hold_months: number;            // a sign missing from fewer than this many latest files is not yet counted as gone (renewal lag; see feed.json)
  brands: Brand[];                // sorted by now desc
}
interface Brand {
  k: string;                      // key: normalised name, stable
  en: string; tc: string;         // display names (trading name, not the licensee company), either may be "" (see "Brand names" below)
  cu: string;                     // most common cuisine group among branches listed now ("" if none)
  now: number;                    // branches listed in the latest file
  ever: number;                   // branches since 2016
  opened: number[];               // 11 numbers, 2016..2026: branches first listed that year
  gone: number[];                 // 11 numbers: branches last listed that year (not counting ones still listed, nor ones last listed within hold_months of the latest file)
  stay_median_months: number | null; // median listed span of branches no longer listed (those first listed after the first 2016 file, so the span is known); null when stay_n < 5 (CHANGED 2026-11-30: was given from any number)
  stay_n: number;                 // ADDED 2026-11-30, optional for readers: how many branches the median rests on (no longer listed, past hold_months, first listed after the first file)
  // unit id, first listed "YYYY-MM", last listed "YYYY-MM" or null if still listed,
  // and for branches no longer listed the sign listed at that unit now ("" if none).
  // CHANGED 2026-11-30: `next` is one sign only (the first sign history listed now at the unit);
  // it used to join every sign at a mall-level unit with " | ". The rest are counted in next_more.
  branches: [id: number, from: string, to: string | null, next: string][];
  next_more?: Record<string, number>; // ADDED 2026-11-30, optional for readers: unit id (as a string) -> how many more signs are listed now at that unit besides `next`; only units with more than one, and the key is absent when no unit has more
}
```

**Brand names** (`en`, `tc`). Each name on a brand's signs is cut to the shortest start that still gives the brand's key, which drops places, branch parts, shop numbers and legal suffixes ("Sushiro Tuen Mun" → "Sushiro", "太平洋咖啡有限公司" → "太平洋咖啡") and keeps a trailing kind-of-place word ("Tsui Wah Restaurant", "翠華餐廳"). The spelling on most shopfronts wins; spellings differing only in case, spaces or punctuation count together, a mixed-case one is preferred, and one only in capitals is title-cased with known stylings kept (KFC, MX, MOS Burger, McDonald's, TamJai SamGor). A name that only names the licensee company ("… Holding Limited") is never shown unless it is named after the brand itself, so a side can be "" rather than wrong. A table in `derive.py` (DISPLAY) fixes about 35 of the largest brands, filling the other language only where the brand's Hong Kong name is certain (Sukiya has no Chinese name, so `tc` is ""). About 300 brands have no English and 330 no Chinese name, because their signs carry only one language.

**Multi-brand signs** (ADDED 2026-11-30). One licence can carry several names ("MX / Starbucks", "Genki Sushi / Dondonya", "KFC / Pizza Hut"). Whether a name is a brand is decided on the first-named brand of each sign alone (MIN_BRANCHES at 3+ places). A sign naming several brands then also counts its unit as a branch of every other brand it names that is a brand on that footing; a name that only ever appears after another brand's name is not made a brand. The same unit can therefore be a branch of two brands, and `areas.json` `top` counts it under each (`chain` counts it once).

### `retail_brands.json`

```ts
interface RetailBrandsFile {
  sources: { key: string; name: string; date: string }[];
  brands: RetailBrand[];
}
interface RetailBrand {
  k: string;                      // retail: + NFKC lowercase brand slug, punctuation → hyphens
  en: string; tc: string;          // canonical brand name; certain bilingual aliases only
  now: number;                    // exactly branches.length; current published records only
  sources: string[];              // distinct representative feature src keys, sorted
  branches: RetailBranch[];
}
interface RetailBranch {
  en: string; tc: string; a: string;
  lon: number; lat: number;
  d: string | null;               // existing areas.json FEHD district code, conservatively inferred
  st: number | null;              // existing areas.json station id, nearest MTR exit within 800 m
}
```

`pipeline/retail_brands.py` reads only published `places/{convenience,supermarket,household,pharmacy}.geojson`, `places/index.json`, `units.geojson`, `facilities.geojson` and `areas.json`. Every feature with a nonempty `b` becomes one branch of that exact brand, with no extra threshold or deduplication. Brand display names never come from branch names or addresses. Certain aliases include Wellcome / 惠康, Mannings / 萬寧 and PARKnSHOP / 百佳; unknown translations stay empty. Keys include `retail:7-eleven`, `retail:wellcome`, `retail:mannings` and `retail:parknshop`. Brands sort by count descending then key; branches by English name, Chinese name, address and coordinates. Generation is deterministic.

Sources are the actual representative `src` values of a brand's canonical features, with their names and dates copied from `places/index.json`. A store-list chain remains credited to its store list, a register-only brand to its register, and a mixed brand retains all representative sources. The index does not reinterpret the canonical layer's store-list/register inclusion rules, recover secondary geocoding sources or imply that every branch has every source. There is no invented common "as of" date or historical retail series.

District assignment uses offline restaurant shopfronts with FEHD district codes: all known shopfronts within 100 m must agree, with at least two records, or a single record within 15 m. No nearby evidence or conflicting districts gives `null`. This is a proximity inference, not a boundary lookup; a wrong or sparse restaurant position can leave a retail branch unassigned or misclassify one near a boundary. District codes are restricted to existing `areas.json` entries, preserving FEHD's separate Yau Tsim and Mong Kok areas. Station assignment measures straight-line distance to the actual `k=mtr` exits in `facilities.geojson`, uses the nearest exit's station name to match the existing area id, and gives `null` beyond 800 m or when that station has no existing area. It never measures to the station centroid.

Rebuild independently from a public checkout with `python3 pipeline/retail_brands.py`. `places.py` also rebuilds it immediately after publishing the four canonical layers and their source index, so a place-layer rebuild cannot leave stale retail counts. After refreshing restaurant district records, MTR exits or `areas.json`, rerun this command after `derive.py`. Only `retail_brands.json` is written by the standalone command; collector files, raw records and network access are unnecessary.

### `areas.json`
```ts
interface AreasFile {
  generated: string;
  hold_months: number;            // as in brands.json
  hk: AreaStats;                  // all Hong Kong, for comparison
  districts: (AreaStats & { code: string })[];   // FEHD district code as in units.geojson `d`
  stations: (AreaStats & { id: number; lon: number; lat: number; d: string })[]; // units grouped by nearest MTR station (not exit), within 800 m; farther units belong to no station area. A unit's station is the station of its nearest exit (units.geojson `mtr`/`mtrx`); lon/lat is the centroid of the station's exits; d is the district most of its units are in; stations with no units are left out
}
interface AreaStats {
  en: string; tc: string;
  now: number;                    // restaurants listed now
  street: number;                 // of which street level
  opened: number[]; gone: number[]; // 11 numbers, 2016..2026, counted on signs (sign histories); signs in the first file are not "opened", gone skips signs within hold_months
  gone3: number | null;           // share of street-level signs first listed 2016..(latest-3y) no longer listed three years later (the map's shop-lifespan definition); null under 20 signs
  cu: Record<string, number>;     // cuisine group -> restaurants listed now ("unknown" included)
  pr: number[];                   // count per meta.price_bands index, listed now
  psf: number | null;             // median street-level lease HK$/sq ft a month, whole dollars (CHANGED 2026-11-30, see below); null under 5 units with rent data or under 3 distinct lease sets
  psf_n: number;                  // ADDED 2026-11-30, optional for readers: street-level units with rent data behind psf
  psf_pools: number;              // ADDED 2026-11-30, optional for readers: distinct sets of nearby leases among those units (the real breadth of the evidence; neighbouring units share one set)
  chain: number;                  // restaurants listed now that belong to a brand in brands.json
  top: string[];                  // up to 8 brand keys with most branches here now
}
```

**How `psf` is counted** (CHANGED 2026-11-30). Each unit's rent figure (`units/<id>.json` `rent.leases`, from `pipeline/rents.py`) is the median of recorded leases on the same level within 150 m, or 300 m when 150 m holds fewer than 5, so units next to each other carry the same set of leases. The area figure used to be the median over units, which let one mall or block with many licensed units outvote the rest (Kwun Tong read HK$215, Kowloon Bay HK$105.5). Now each distinct lease set (same n, median, quartiles, area and rent) counts once, and `psf` is the median over those sets, rounded to whole dollars. Only units whose own rent level is street (`rent.level == "street"`) count; upstairs units never do.
```ts
interface FeedFile {
  generated: string;
  // "g" events only for signs missing from at least this many latest files: licences often drop
  // off the list for a month or two at renewal (meta.renewal_lag), so the newest hold_months - 1
  // months show no "g" yet. Worked out from meta.renewal_lag: the shortest wait after which under
  // 5% of such lapses are still running (3 for the 2026-11 data).
  hold_months: number;
  months: string[];               // the last 24 "YYYY-MM", newest first
  // month index, "n" first listed or "g" no longer listed (the month of the first file without it),
  // unit id, sign (tc · en as available; "" when the records hold only a placeholder),
  // ADDED 2026-11-30, optional for readers (older code reading only the first four keeps working):
  // cu: cuisine group of that sign (see below), "unknown" when nothing says;
  // b: brand key of that sign in brands.json, "" when none (the same per-sign assignment that builds
  //    brands.json `branches`, so no need to match months; a multi-brand sign gives its first-named brand)
  events: [m: number, t: "n" | "g", id: number, sign: string, cu?: string, b?: string][];
}
```

**Cuisine of a feed event's sign**, first that applies: (1) the sign listed now at the unit (the one units.geojson `cu` describes): the unit's `cu` (OpenRice's cuisine where matched, else the guess); (2) the rule-based guess from the sign's own names, with the same keyword rules as `pipeline/cuisine.py` (read from that file, so they stay in step); (3) the `cu` of units where a sign with the same names is listed now; (4) the `cu` of the sign's brand; (5) "unknown". OpenRice cuisines exist only for signs listed now, so older signs rest on (2)-(4). For the 2026-11 data, 32% of events are "unknown" (23% of "n", 41% of "g"; 218 events have no usable sign name at all).

### Added to each feature in `units.geojson`
- `b`: brand key when the sign listed now (or the last sign) belongs to a brand in `brands.json`, else absent. For a multi-brand sign, its first-named brand, else the first other brand it names.
- `st`: station-area id, when within 800 m of a station.

All four are written by `pipeline/derive.py` from the published files alone (no raw archive): `python3 pipeline/derive.py`. `generated` is meta.json's `generated`, so reruns give identical files.

### `places/<category>.geojson`
One file per category, loaded when its chip is first switched on. Point features with properties:
```ts
{ c: string;      // category key
  k: string;      // kind within the category, e.g. "bakery"
  en: string; tc: string;   // names, either may be ""
  b?: string;     // brand display name where known, e.g. "7-Eleven"
  a?: string;     // address where the source gives one
  src: string; }  // short source key, listed with its date in places/index.json
```
`places/index.json`: `{ categories: { key, label, kinds: {key,label,n}[], n, sources: {key,name,date}[], partial?: string }[] }`. `partial` is one sentence shown in the panel when a category is known to be incomplete (for example beauty salons, which have no government list).

Planned categories, in the order chains need them: `food_shop` (bakeries, siu mei, frozen confection, takeaway food factories and other non-restaurant food licences), `convenience`, `supermarket`, `pharmacy` (pharmacies, medicine shops, health and beauty retail), `beauty` (partial), `gym` (partial), `hotel`, `school`, `mall`, `market`, `entertainment`, `transit`. The existing `facilities.geojson` kinds (hotel, school, mall, landmark, hospital, pharmacy, transit, mtr) stay until `places/` replaces them.
