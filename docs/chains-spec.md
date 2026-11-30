# OpenWhere for chains: build spec

Branch `chains-product`, worktree `/Users/macbook/Desktop/openwhere/app-chains`. Written 2026-11-30. This file is the contract between the people (and agents) building in parallel. If you need to change a contract, change this file in the same commit and say so in your report.

## Who it is for

1. **Chain site-selection teams** (the buyer). They decide repeatedly where to open, what to pay, and where competitors are moving. They need evidence they can put in an internal approval paper.
2. **The curious public** (the funnel). Anyone should be able to open the map and enjoy poking at a street: what was here before, what is around, how the street has changed.

## Rules that do not change

- Say only what the records show. Never say closed, failed, vacant, operator, tenant. A sign is "listed" or "no longer listed".
- No scores, grades, predictions or advice. Tools *screen* and *compare* on stated facts ("areas with 40+ restaurants and no branch of this brand within 500 m"), and every number names its source and date.
- Unknown is shown as unknown ("No data"), never as zero.
- The app is a static site that makes no network requests beyond its own files.
- Interface text is English, plain and short; shop names and addresses are shown in Chinese and English.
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
| Site check | `site/` (existing SiteCheck moved in) | What is around this spot: competitors, prices, rents, turnover, anchors, and how close my own branches are |
| Brands | `brands/` | Where a chain is, where it opened and stopped being listed each year, what replaced it, and busy food areas it is not in |
| Areas | `areas/` | How station areas and districts compare: restaurants now, openings and signs gone per year, turnover, rent, cuisine and price mix, share of chain branches |
| New and gone | `feed/` | Which signs were first listed and which stopped being listed, month by month, in an area |
| Shortlist | `shortlist/` | Saved candidate sites side by side, as a table that can be printed or exported as CSV |

## Data contracts (`web/public/data/`)

Existing files keep their shape. New files:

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
  en: string; tc: string;         // display names, either may be ""
  cu: string;                     // most common cuisine group among branches listed now ("" if none)
  now: number;                    // branches listed in the latest file
  ever: number;                   // branches since 2016
  opened: number[];               // 11 numbers, 2016..2026: branches first listed that year
  gone: number[];                 // 11 numbers: branches last listed that year (not counting ones still listed, nor ones last listed within hold_months of the latest file)
  stay_median_months: number | null; // median listed span of branches no longer listed (those first listed after the first 2016 file, so the span is known)
  // unit id, first listed "YYYY-MM", last listed "YYYY-MM" or null if still listed,
  // and for branches no longer listed the sign listed at that unit now ("" if none)
  branches: [id: number, from: string, to: string | null, next: string][];
}
```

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
  psf: number | null;             // median street-level lease HK$/sq ft a month across units with rent data; null under 5
  chain: number;                  // restaurants listed now that belong to a brand in brands.json
  top: string[];                  // up to 8 brand keys with most branches here now
}
```

### `feed.json`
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
  // unit id, sign (tc · en as available; "" when the records hold only a placeholder)
  events: [m: number, t: "n" | "g", id: number, sign: string][];
}
```

### Added to each feature in `units.geojson`
- `b`: brand key when the sign listed now (or the last sign) belongs to a brand in `brands.json`, else absent.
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
