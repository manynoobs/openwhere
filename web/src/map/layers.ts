import type { ExpressionSpecification, FilterSpecification, Map as MLMap } from "maplibre-gl";
import { STEPS, zeroFill } from "../ramp";
import { MARKER_ANCHOR } from "./badges";
import { WAVE_KEY } from "./motion";
import { YEARS, type Filters } from "../types";

export const SRC = "units";

let dark = false;
/** set once from the map's theme before layers are added */
export const setDarkTheme = (on: boolean) => {
  dark = on;
};

const idx = (year: number) => year - YEARS[0];

/** cumulative store changes at the end of `year` */
export const changesAt = (year: number): ExpressionSpecification => [
  "to-number",
  ["slice", ["get", "c"], idx(year), idx(year) + 1],
];
const listedChar = (year: number): ExpressionSpecification => ["slice", ["get", "l"], idx(year), idx(year) + 1];

const stepColor = (year: number): ExpressionSpecification => [
  "step",
  changesAt(year),
  zeroFill(dark),
  1,
  STEPS[1].fill,
  2,
  STEPS[2].fill,
  3,
  STEPS[3].fill,
  4,
  STEPS[4].fill,
];

export function unitFilter(year: number, f: Filters): FilterSpecification {
  const all: unknown[] = ["all", ["!=", listedChar(year), "0"]];
  // a brand search shows every branch, whatever floor it is on
  if (f.brandIds) all.push(["in", ["get", "id"], ["literal", f.brandIds]]);
  else if (f.streetOnly) all.push(["==", ["get", "sl"], 1]);
  if (f.cuisine) all.push(["==", ["get", "cu"], f.cuisine]);
  if (f.price >= 0) all.push(["==", ["get", "pr"], f.price]);
  if (f.type === "RR") all.push(["==", ["get", "rr"], 1]);
  if (f.type === "RL") all.push(["==", ["get", "rr"], 0]);
  if (f.seat) all.push(["==", ["get", "seat"], 1]);
  if (f.prevOnly) all.push(["==", listedChar(year), "2"]);
  if (f.minChanges > 0) all.push([">=", changesAt(year), f.minChanges]);
  return all as FilterSpecification;
}

const badgeImage = (year: number): ExpressionSpecification => [
  "concat",
  "b-",
  ["to-string", changesAt(year)],
  "-",
  ["case", ["==", listedChar(year), "2"], "h", "f"],
];

// below BADGE_FROM the map shows coloured dots; badges with digits fade in above it
export const BADGE_FROM = 15.7;
// At city zoom the shops are a soft glow, one blurred disc per shop in its change colour; it hands
// over to the dots between GLOW_OUT and DOT_IN (a cross-fade by zoom, so there is no moment with
// neither). A brand search keeps its dots at every zoom: a handful of branches reads better as points.
const DOT_IN: [number, number] = [12.2, 13.2];
const GLOW_OUT: [number, number] = [12.4, 13.7];
// dots stay under the badges, so a badge hidden by a busier neighbour still shows as a coloured dot
// while a tool highlights shops (see MapHandle.highlight), the rest fade hard and its context shops
// fade a little, so the highlighted ones read first. Feature state "hl": p primary, s secondary,
// c context, o other.
const siteFade = (full: number): ExpressionSpecification => [
  "match",
  ["coalesce", ["feature-state", "hl"], "none"],
  "o",
  full * 0.15,
  "c",
  full * 0.45,
  full,
];
/** the first-load wave (motion.ts) writes this; shops it never touched are fully shown */
const WAVE: ExpressionSpecification = ["number", ["feature-state", WAVE_KEY], 1];

/** what the shop layers' opacity depends on besides the year */
export interface UnitLook {
  heat: boolean;
  /** the year bar is playing: signs no longer listed step back so the new ones read */
  playing: boolean;
  /** few shops on the map (a brand search): dots at every zoom, no glow */
  sparse: boolean;
  /** footfall is on: the shops step back to small quiet dots under the light */
  foot?: boolean;
}
const LOOK0: UnitLook = { heat: false, playing: false, sparse: false };

const gone = (year: number, look: UnitLook): ExpressionSpecification | number =>
  look.playing ? ["case", ["==", listedChar(year), "2"], 0.38, 1] : 1;
const fade = (full: number, year: number, look: UnitLook): ExpressionSpecification => ["*", WAVE, gone(year, look), siteFade(full)];

function dotOpacity(year: number, look: UnitLook, full = 1): ExpressionSpecification {
  if (look.foot) return ["interpolate", ["linear"], ["zoom"], 13.5, 0, 15, fade(full * 0.32, year, look)];
  if (look.heat) return fade(full * 0.5, year, look);
  if (look.sparse) return fade(full, year, look);
  return ["interpolate", ["linear"], ["zoom"], DOT_IN[0], 0, DOT_IN[1], fade(full, year, look)];
}
const badgeOpacity = (year: number, look: UnitLook): ExpressionSpecification | number =>
  look.heat || look.foot ? 0 : ["interpolate", ["linear"], ["zoom"], BADGE_FROM, 0, BADGE_FROM + 0.5, fade(1, year, look)];
function glowOpacity(year: number, look: UnitLook): ExpressionSpecification | number {
  if (look.heat || look.sparse || look.foot) return 0;
  // quiet shops are a faint haze; the ones whose sign changed glow brighter, so the churn reads first
  const k = dark ? 1.35 : 1;
  const a: ExpressionSpecification = ["step", changesAt(year), 0.13 * k, 1, 0.24 * k, 2, 0.32 * k];
  return ["interpolate", ["linear"], ["zoom"], GLOW_OUT[0], ["*", a, fade(1, year, look)], GLOW_OUT[1], 0];
}
const isZero = (year: number): ExpressionSpecification => ["==", changesAt(year), 0];
// shops with no change step back: smaller, so the ones that changed read first
const DOT_RADIUS = (year: number): ExpressionSpecification => [
  "interpolate", ["linear"], ["zoom"],
  12, ["case", isZero(year), 1.6, 2.6],
  14, ["case", isZero(year), 2.4, 4],
  15.7, ["case", isZero(year), 3.2, 5],
  16.4, ["case", isZero(year), 2.4, 3.2],
];
const badgeSize = (year: number): ExpressionSpecification => [
  "interpolate", ["linear"], ["zoom"],
  BADGE_FROM, ["case", isZero(year), 0.6, 0.78],
  17, ["case", isZero(year), 0.8, 1],
  18.5, ["case", isZero(year), 0.9, 1.12],
];

const glowRadius = (year: number): ExpressionSpecification => {
  const r = (v: number): ExpressionSpecification => ["case", isZero(year), v * 0.8, v];
  return ["interpolate", ["exponential", 1.4], ["zoom"], 9.5, r(4.5), 11, r(6.5), 12, r(8.5), 13, r(10.5), 14, r(12)];
};

export function addUnitLayers(map: MLMap, year: number, f: Filters, look: UnitLook = LOOK0) {
  const filter = unitFilter(year, f);
  // the glow sits under the basemap's labels, so place names stay readable over the busiest districts
  const firstLabel = map.getStyle().layers.find((l) => l.type === "symbol")?.id;
  map.addLayer(
    {
      id: "unit-glow",
      type: "circle",
      source: SRC,
      filter,
      maxzoom: GLOW_OUT[1] + 0.1,
      paint: {
        "circle-radius": glowRadius(year),
        "circle-color": stepColor(year),
        "circle-blur": 1,
        "circle-opacity": glowOpacity(year, look),
        "circle-pitch-alignment": "map",
      },
      // warmer (more changed) shops draw on top
      layout: { "circle-sort-key": changesAt(year) },
    },
    firstLabel,
  );
  map.addLayer({
    id: "unit-dot",
    type: "circle",
    source: SRC,
    filter,
    paint: {
      "circle-radius": DOT_RADIUS(year),
      "circle-color": ["case", ["==", listedChar(year), "2"], "#FFFFFF", stepColor(year)],
      "circle-stroke-color": ["case", ["==", listedChar(year), "2"], stepColor(year), "rgba(255,255,255,0.9)"],
      "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 10, 0.3, 14, 1.2],
      "circle-opacity": dotOpacity(year, look),
      "circle-stroke-opacity": dotOpacity(year, look),
    },
  });
  map.addLayer({
    id: "unit-pulse",
    type: "circle",
    source: SRC,
    filter: ["==", ["get", "id"], -1],
    paint: {
      "circle-radius": 8,
      "circle-color": "rgba(0,0,0,0)",
      "circle-stroke-color": stepColor(year),
      "circle-stroke-width": 2,
      "circle-stroke-opacity": 0,
    },
  });
  // the bloom sets these every frame; the style's transition would smear it
  for (const k of ["circle-radius", "circle-stroke-width", "circle-stroke-opacity"]) map.setPaintProperty("unit-pulse", `${k}-transition`, { duration: 0, delay: 0 });
  // hover: a small soft shadow at the shopfront; selection: a wider soft halo that stays
  map.addLayer({
    id: "unit-halo",
    type: "circle",
    source: SRC,
    filter,
    paint: {
      "circle-radius": [
        "interpolate", ["linear"], ["zoom"],
        12, ["case", ["boolean", ["feature-state", "selected"], false], 10, 6],
        15, ["case", ["boolean", ["feature-state", "selected"], false], 18, 10],
        17, ["case", ["boolean", ["feature-state", "selected"], false], 26, 13],
      ],
      "circle-color": haloColor(),
      "circle-blur": 0.6,
      "circle-stroke-width": 0,
      "circle-opacity": [
        "case",
        ["boolean", ["feature-state", "selected"], false],
        1,
        ["boolean", ["feature-state", "hover"], false],
        0.7,
        0,
      ],
    },
  });
  map.addLayer({
    id: "unit-badge",
    type: "symbol",
    source: SRC,
    filter,
    minzoom: BADGE_FROM,
    layout: {
      "icon-image": badgeImage(year),
      // badges never sit on top of each other; the unit with more changes places first
      "icon-allow-overlap": false,
      "icon-ignore-placement": false,
      "icon-padding": 0,
      "icon-anchor": MARKER_ANCHOR,
      "symbol-sort-key": ["-", 0, changesAt(year)],
      "icon-size": badgeSize(year),
    },
    paint: {
      "icon-opacity": badgeOpacity(year, look),
    },
  });
  // a tool's second set (e.g. a brand's branches no longer listed): an ink ring at every zoom
  map.addLayer({
    id: "unit-hl-ring",
    type: "circle",
    source: SRC,
    filter: ["in", ["get", "id"], ["literal", []]],
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 12, 3.5, 15, 5.5, 17, 7],
      "circle-color": dark ? "rgba(30, 31, 34, 0.55)" : "rgba(255, 255, 255, 0.7)",
      "circle-stroke-color": dark ? "#f2f2f5" : "#1d1d1f",
      "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 12, 1.4, 16, 2],
    },
  });
  // site check: same-cuisine competitors always show their pin, above everything but the selection
  map.addLayer({
    id: "unit-badge-comp",
    type: "symbol",
    source: SRC,
    filter: ["in", ["get", "id"], ["literal", []]],
    layout: {
      "icon-image": badgeImage(year),
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
      "icon-anchor": MARKER_ANCHOR,
      "icon-size": ["interpolate", ["linear"], ["zoom"], 14, 0.8, 17, 1],
      "symbol-sort-key": ["-", 0, changesAt(year)],
    },
  });
  // the selected unit's badge lifts above the rest; in heat mode the hovered one shows too
  map.addLayer({
    id: "unit-badge-focus",
    type: "symbol",
    source: SRC,
    filter: ["in", ["get", "id"], ["literal", []]],
    layout: {
      "icon-image": badgeImage(year),
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
      "icon-anchor": MARKER_ANCHOR,
      "icon-size": 1.3,
    },
  });
}

const haloColor = () => (dark ? "rgba(242, 242, 245, 0.2)" : "rgba(29, 29, 31, 0.16)");

export function updateUnitLayers(map: MLMap, year: number, f: Filters) {
  const filter = unitFilter(year, f);
  for (const id of ["unit-glow", "unit-dot", "unit-halo", "unit-badge"]) map.setFilter(id, filter);
  map.setPaintProperty("unit-glow", "circle-color", stepColor(year));
  map.setPaintProperty("unit-glow", "circle-radius", glowRadius(year));
  map.setLayoutProperty("unit-glow", "circle-sort-key", changesAt(year));
  map.setPaintProperty("unit-dot", "circle-color", ["case", ["==", listedChar(year), "2"], "#FFFFFF", stepColor(year)]);
  map.setPaintProperty("unit-dot", "circle-stroke-color", [
    "case",
    ["==", listedChar(year), "2"],
    stepColor(year),
    "rgba(255,255,255,0.9)",
  ]);
  map.setPaintProperty("unit-pulse", "circle-stroke-color", stepColor(year));
  map.setLayoutProperty("unit-badge", "icon-image", badgeImage(year));
  map.setLayoutProperty("unit-badge", "symbol-sort-key", ["-", 0, changesAt(year)]);
  map.setLayoutProperty("unit-badge", "icon-size", badgeSize(year));
  if (map.getLayoutProperty("unit-badge", "visibility") !== "none") map.setPaintProperty("unit-dot", "circle-radius", DOT_RADIUS(year));
  map.setLayoutProperty("unit-badge-focus", "icon-image", badgeImage(year));
  map.setLayoutProperty("unit-badge-comp", "icon-image", badgeImage(year));
}

const BASE_LAYERS = ["unit-glow", "unit-dot", "unit-pulse", "unit-halo", "unit-badge"];
/** the Restaurants chip: the everyday pins on or off (a tool's highlighted shops stay) */
export function showUnitLayers(map: MLMap, on: boolean) {
  for (const id of BASE_LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
}

/** after the theme changes: recolour what depends on it */
export function themeUnitLayers(map: MLMap, year: number, f: Filters) {
  updateUnitLayers(map, year, f);
  map.setPaintProperty("unit-halo", "circle-color", haloColor());
  map.setPaintProperty("unit-hl-ring", "circle-color", dark ? "rgba(30, 31, 34, 0.55)" : "rgba(255, 255, 255, 0.7)");
  map.setPaintProperty("unit-hl-ring", "circle-stroke-color", dark ? "#f2f2f5" : "#1d1d1f");
}

/** signs first listed in `year`: a shopfront listed for the first time, or a new sign where one was */
export function bloomFilter(year: number, f: Filters): FilterSpecification {
  if (year === YEARS[0]) return ["==", ["get", "id"], -1];
  return [
    "all",
    unitFilter(year, f),
    ["==", listedChar(year), "1"],
    ["any", ["==", listedChar(year - 1), "0"], [">", changesAt(year), changesAt(year - 1)]],
  ] as FilterSpecification;
}

/** opacity of every shop layer: heat mode, playback, a brand search; the style's transition eases it */
export function setUnitLook(map: MLMap, year: number, look: UnitLook) {
  map.setPaintProperty("unit-glow", "circle-opacity", glowOpacity(year, look));
  map.setPaintProperty("unit-badge", "icon-opacity", badgeOpacity(year, look));
  map.setPaintProperty("unit-dot", "circle-opacity", dotOpacity(year, look));
  map.setPaintProperty("unit-dot", "circle-stroke-opacity", look.foot ? 0 : dotOpacity(year, look, look.heat ? 1.2 : 1));
  map.setPaintProperty(
    "unit-dot",
    "circle-radius",
    look.foot
      ? ["interpolate", ["linear"], ["zoom"], 14, 1, 17, 2.4]
      : look.heat ? ["interpolate", ["linear"], ["zoom"], 12, 1.2, 16, 3] : DOT_RADIUS(year),
  );
}
