# Footfall in the app: brief and contracts (Dec 2026)

The footfall model is OpenWhere's headline: an estimate of how busy every pavement in Hong Kong is, one side of one street at a time. This file is the contract between the people (and agents) building it in. Branch `footfall`, worktree `app-chains`.

## What the model gives us (read-only source)

`/Users/macbook/Desktop/openwhere/app/` is another checkout with uncommitted work. **Read it, never write to it.**

- `app/data/raw/footfall/<area>/` for 19 areas (`app/pipeline/footfall/areas.py`: `AREAS`, `ORDER`, `owns`).
  - `segments.geojson`: LineStrings, props `id, route, part, kind, indoor, weather, st_en, st_tc, name, m, opp, side`.
  - `fused.csv`: `seg,level,source,confidence`. `level` is relative: 1.0 = the median observed pavement, but only within an area: the median observed level is about 1.0 in ytm, wch, cw, ssp, kc and tm and up to 2.2 elsewhere (st 1.99, yl 1.77, kwt 2.24, south 2.2, tc 1.44). `pipeline/footfall.py` therefore divides every level of an area (and so its period levels) by the median level of that area's observed segments (rows whose source is not `model`, all rows of the area's file, before ownership) before classing; fewer than 200 observed segments keeps 1.0. The divisor is `meta.areas[].scale`. `source` is `model`, `model+streetview`, `model+street`, `streetview+model`. `confidence` low / medium / high.
  - `flows.csv`: `seg,flow_wd_lunch,flow_wd_eve,flow_we_pm` (routed flows for weekday lunch, weekday evening, weekend afternoon).
- `handoff/map/build_hk.py` (in `/Users/macbook/Desktop/openwhere/handoff/map/`) shows the rules to follow: a segment is drawn once, by the first area in `ORDER` that owns its midpoint (as built: Yau Tsim Mong owns its whole box, since the pilot was collected over all of it, so Hung Hom and Ho Man Tin are drawn as ytm's; `areas.json` district keys still follow the district the pavement lies in); indoor segments and kinds `crossing, crossing_signal, island, run_in` are skipped; consecutive pieces of one route / class / street are chained into lines. (As built, Dec 2026: the model's routes average about 1.2 segments, so `pipeline/footfall.py` then also joins lines of one *named* street with the same class, confidence and flags where they meet end to end, walking one backwards if needed; unnamed pavements chain by route only. A line's levels are the length-weighted means of its segments'. Without this second pass the tiles came to 13 MB.)
- Class thresholds on `level`: `[0.5, 0.8, 1.25, 2, 3]` → six classes 0..5.
- Accuracy is uneven. Six districts reach 0.8 rank agreement on 100 m stretches; Tung Chung is weakest (0.36); no district reaches the targets for 300 m squares or for "which side of the street is busier". The model session's notes: `/Users/macbook/Desktop/openwhere/docs/footfall-model-plan.md` and `app/data/raw/footfall/*/` validation outputs.

## Wording rules (an explicit exception to "no forecasts")

Footfall is the one modelled figure in the product. It is allowed on these terms:

- Always called an **estimate** (估算). Never people counts, never "footfall of 3,200/hour": the absolute numbers have not passed their test. Show the **class word** and the **multiple of a typical pavement in the same district** ("2.4× a typical pavement in this district" / 「區內一般行人路的 2.4 倍」), one decimal, and say "over 8×" above 8. The multiple and the class compare pavements within one district only: levels are scaled per area, so districts are never compared with each other (no city-wide "busiest" ranking across districts, no district-vs-district wording).
- Class words (en / zh): Very quiet 很少人 · Quiet 較少人 · Typical 一般 · Busy 多人 · Very busy 很多人 · Among the busiest 最多人.
- Every figure can show how it was reached: "Model only" / "Model, checked against street photos" (source contains `streetview` or `street`), and confidence Low / Medium / High.
- "The other side of the street" is shown only when both sides are medium or high confidence, and worded as two estimates side by side, not as a verdict.
- Still no advice, no "best street", no score. Lists are sorted by the estimate and say so.
- Unknown is "No data" / 「沒有資料」.
- About gains a short, honest "How footfall is estimated" section with the uneven accuracy by district.

## Data contract: `web/public/data/footfall/`

Written by `pipeline/footfall.py` (standard library only, deterministic, byte-identical across `PYTHONHASHSEED`). Target: under 12 MB in total.

### `meta.json`
```ts
interface FootMeta {
  generated: string;            // ISO date
  thresholds: number[];         // [0.5, 0.8, 1.25, 2, 3]
  periods: ["wd_lunch", "wd_eve", "we_pm"];
  detail: { z: number; tiles: string[] };    // "x_y" keys that exist under z<z>/
  overview: { z: number; tiles: string[] };  // low-zoom set
  lines: number; km: number;                 // totals drawn
  areas: { id: string; en: string; tc: string; lines: number; km: number;
           checked: number;                  // share of length whose source includes street photos, 0..1
           agree100: number | null;          // rank agreement on 100 m stretches from the model's validation, null if not measured
           scale: number }[];                // the area's levels were divided by this (median observed level), 1 if too few observed
}
```

### Tiles: `z<z>/<x>_<y>.bin` (little-endian)
Web-mercator tile grid. A line belongs to the tile holding its first point; it is not clipped. Lines longer than a tile are split, so every point lies within one tile of its own tile (readers must look at the ring of neighbouring tiles too; `tileKeysFor` includes it). Detail lines are simplified to 0.5 m.
```
header (24 bytes): u32 magic 0x4646574F ("OWFF") · u16 version = 2 · u16 z · u32 x · u32 y · u32 nLines · u32 nPoints
lines  (nLines × 28 bytes):
  u32 first      index of the line's first point
  u16 n          number of points (>= 2)
  u8  conf       0 low, 1 medium, 2 high
  u8  flags      bit0 checked against street photos · bit1 off the ground (footbridge, subway, escalator, stairs, ramp) · bit2 park path
  u16 level      overall level × 100, capped at 65535
  u16 lunch      weekday lunch level × 100
  u16 eve        weekday evening level × 100
  u16 weekend    weekend afternoon level × 100
  u32 street     index into streets.json `streets`, 0xFFFFFFFF if unnamed
  u32 id         line id, unique across all detail tiles, stable between runs
  u32 opp        line id of the pavement on the other side of the same street (from the model's `opp` segments: the line holding most of them by length), 0xFFFFFFFF if none; always none in overview tiles
points (nPoints × 4 bytes): i16 x, i16 y; the tile spans 0..16384 on each axis (x east, y south); values outside are in the neighbouring tile
```
Period levels: the fused `level` shared out by that period's routed flow relative to the mean of the three (so the three average to `level`); if flows are missing, all three equal `level`.

Detail tiles hold every drawn line. Overview tiles (one low zoom, about z9 or z10) hold only lines with class >= 3 (level >= 1.25), simplified to about 8 m and chained as long as possible, so the whole city can be drawn at once from under 1 MB. (As built: lines are joined end to end within one class, across streets and areas; joined runs shorter than 25 m, a pixel or two at overview zooms, are left out, about a fifth of the busy length; the detail tiles keep them.)

### `streets.json`
```ts
interface FootStreets {
  streets: { en: string; tc: string; area: string;   // area id from meta.areas
             km: number; level: number;              // length-weighted median over its lines
             lunch: number; eve: number; weekend: number;
             conf: 0 | 1 | 2;                         // the most common confidence by length
             c: [number, number];                     // lng, lat of the middle of the street
             b: [number, number, number, number] }[]; // bbox w,s,e,n
}
```
A street is one name within one area, with at least 150 m of drawn pavement. Index order is stable (sorted by area order, then English name).

### `units.json`
For every shopfront in `web/public/data/units.geojson` (snapped by this pipeline to the nearest drawn pavement within 40 m, preferring one whose street name appears in the unit's address):
```ts
interface FootUnits {
  // unit id -> [level, lunch, eve, weekend, conf, checked 0|1, within300, oppLevel | null, street | -1, snap metres]
  // level etc. are the snapped line's; oppLevel is the line holding the segment's `opp`, null unless both sides are medium or high confidence
  // within300: share (0..100) of pavement length within 300 m that has a lower level than this one
  units: Record<string, [number, number, number, number, number, number, number, number | null, number, number]>;
}
```
Shopfronts with no pavement within 40 m are left out (shown as "No data").

### `areas.json`
```ts
interface FootAreas {
  // keys are the Areas tool's refs for web/public/data/areas.json: "d:<district code>" and "st:<station id>"
  areas: Record<string, { km: number; median: number; busyShare: number;   // share of pavement length with class >= 3
                          top: number[] }>;                                 // up to 10 street indexes, busiest first
}
```

## Web module contract: `web/src/footfall/data.ts`

Owned by the pipeline builder; the map and the tools only import from it.
```ts
export const CLASS_KEYS: readonly Key[];                 // i18n keys of the six class words
export function classOf(level: number): 0|1|2|3|4|5;
export function times(level: number): string;            // "2.4×", "over 8×" in the language in force
export type Period = "all" | "wd_lunch" | "wd_eve" | "we_pm";
export interface FootTile { z: number; x: number; y: number; nLines: number; nPoints: number;
  first: Uint32Array; n: Uint16Array; conf: Uint8Array; flags: Uint8Array;
  level: Uint16Array; lunch: Uint16Array; eve: Uint16Array; weekend: Uint16Array;
  street: Uint32Array; id: Uint32Array; xy: Int16Array; }
export function loadMeta(): Promise<FootMeta>;
export function loadTile(set: "detail" | "overview", key: string): Promise<FootTile>;   // cached
export function tileKeysFor(set, bounds: [w, s, e, n]): string[];
export function lngLatOf(tile: FootTile, pointIndex: number): [number, number];
export function loadStreets(): Promise<FootStreets>;
export function loadUnits(): Promise<FootUnits>;
export function loadAreas(): Promise<FootAreas>;
export interface FootHit { tile: FootTile; line: number; metres: number; at: [number, number]; }
/** nearest drawn pavement to a point, loading the detail tiles it needs; null beyond `within` metres */
export function nearest(lng: number, lat: number, within?: number): Promise<FootHit | null>;
/** every line with a point within `radius` metres: for "within 300 m" lists and highlights */
export function around(lng: number, lat: number, radius: number): Promise<{ tile: FootTile; line: number }[]>;
```

## The experience

One memorable thing: **Hong Kong's pavements lit like the city seen from the air at night, with light moving along them.** Everything else stays calm.

Map
- A third map mode beside Shops and Shop lifespan: **Footfall / 人流**. Address bar `mode=footfall`, period `&when=lunch|eve|weekend`.
- A MapLibre custom WebGL layer draws the lines. Width and brightness grow with level. Small beads of light travel along each pavement; busier pavements carry more beads, closer together. Animate in the shader from one time uniform: no per-frame buffer uploads. Pause when the tab is hidden and when the mode is off.
- The basemap dims toward night while the mode is on so the lines read as light (in both themes if it holds together with the light panels; otherwise a per-theme ramp). Shop pins fall back to small quiet dots.
- City zoom draws the overview set; the detail set fades in as you zoom in (about zoom 13.5 up). No popping.
- Entering the mode: the network lights up outward from the middle of the view in under a second. Leaving: it fades. Changing period: each line cross-fades to its new brightness (mix two period attributes by a uniform, 400 ms). A "play the day" button steps lunch → evening → weekend once.
- Reduced motion: no beads, no ignition; steady lines and plain cross-fades.
- Tap or hover a pavement: it brightens, and a card says the street, the class word, the multiple, three small bars for the three periods, the other side (when allowed), and how it was estimated.
- Legend at the bottom: six steps with the class words, and the word "estimate".
- Low confidence lines are drawn thinner and dimmer, not hidden.

Tools (Free unless marked)
- Home: Footfall is the first thing offered, in one line.
- Shop card: one line, "Pavement outside: Busy, 2.1× typical (estimate)".
- Site check, group "Footfall outside" (**Teams** `site.footfall`): the pavement at the spot, three periods, where it stands among pavements within 300 m, and the busiest pavements within 300 m (listed and highlighted on the map). Free sees the class word only.
- Areas: "Busiest streets" for the chosen area: top 3 free, all 10 with **Teams** `areas.footfall`; a click flies to the street.
- Brands (**Teams** `brands.footfall`): "Busy streets without this brand": streets of class Busy or above with no branch of the chosen brand within 300 m, sorted by the estimate, with the number of restaurants listed on each.
- Shortlist compare table: a Footfall row (class word and multiple).

Quality floor: both languages, light and dark, 1440×900, 390×844 and 360×740; keyboard reachable; no outside network requests; all text through `web/src/i18n/`; `npm run build` passes (i18n and plans checks); 60 fps while panning on the laptop.

## Map handle additions

Built with the map (branch `footfall`). Types in `web/src/map/handle.ts`; tools reach them as `ctx.map.footfall`.

```ts
type MapMode = "shops" | "lifespan" | "footfall";
interface FootState { on: boolean; period: Period }
interface FootfallHandle {
  enter(period?: Period): void;          // switch to Footfall (ignites from the middle of the view); keeps the period unless given
  leave(): void;                         // back to Shops
  setPeriod(period: Period): void;       // 400 ms cross-fade; the period switch and `&when=` follow
  state(): FootState;
  onChange(fn: (s: FootState) => void): () => void;   // mode or period changed; returns unsubscribe
  showStreet(target: number | [w, s, e, n], o?: { fly?: boolean; maxZoom?: number }): void;
      // a streets.json index lights every line of that street (the rest step back) and frames its bbox;
      // a bbox only frames; fly: false lights without moving
  highlightLines(ids: number[] | null): void;   // light these line ids (tile `id`), the rest step back; null clears
  clear(): void;                                 // clears showStreet and highlightLines lighting
}
interface MapHandle { /* ... */ footfall: FootfallHandle }
```

- Mode and period are app state (`App.tsx`), in the address bar as `mode=footfall&when=lunch|eve|weekend`; back/forward move between them. `ToolContext.mode` (`web/src/tools/types.ts`) now includes `"footfall"`.
- Lighting belongs to the tool that set it: the tool scope's map wrapper clears it when the tool closes, as overlays are.
- Lighting shows only while the mode is on; a tool that wants it seen calls `enter()` first.
- In Footfall the shop layer stays but falls back to quiet dots (no badges, no glow); shop hover and click give way to the pavements.
