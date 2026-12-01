import { loadOptional } from "./data";
import { categoryLabel, kindLabel as kindName, partialLabel, sourceLabel } from "./i18n";

// Place categories for the Explore chips. The pipeline will write places/index.json and one
// places/<category>.geojson per category (see docs/chains-spec.md). Until it does, the categories
// come from the kinds in facilities.geojson, so the chips work today.

export interface PlaceKindInfo {
  key: string;
  label: string;
  n: number;
}
export interface PlaceSource {
  key: string;
  name: string;
  date: string; // "" when the source gives none
}
export interface PlaceCategory {
  key: string;
  label: string;
  kinds: PlaceKindInfo[];
  n: number;
  sources: PlaceSource[];
  /** one sentence shown when the category is known to be incomplete */
  partial?: string;
}
export interface PlaceProps {
  c: string;
  k: string;
  en: string;
  tc: string;
  b?: string;
  a?: string;
  src: string;
  st?: string; // MTR station, on exits
}
export type PlaceFeature = GeoJSON.Feature<GeoJSON.Point, PlaceProps>;
export type PlaceCollection = GeoJSON.FeatureCollection<GeoJSON.Point, PlaceProps>;

export interface PlaceIndex {
  categories: PlaceCategory[];
  /** true while the categories come from facilities.geojson */
  fallback: boolean;
}

// ---- styling: one quiet hue per category, kept clear of the green-to-red change ramp ---------------

// 20 x 20 icon paths, 1.6 px strokes, the interface icon grammar
const PATH: Record<string, string> = {
  mtr: "M6 3.5h8a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zM4 9.5h12M7.5 12h.01M12.5 12h.01M7 14.5l-1.5 2.5M13 14.5l1.5 2.5",
  transit: "M5 4h10a1.5 1.5 0 0 1 1.5 1.5V13a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 13V5.5A1.5 1.5 0 0 1 5 4zM3.5 10h13M6.5 14.5V16M13.5 14.5V16",
  hotel: "M3 15.5V5M3 12h14v3.5M3 9h5.5a2 2 0 0 1 2 2v1M10.5 9H15a2 2 0 0 1 2 2v1M5.8 7.8h.01",
  school: "M10 4 2.5 8 10 12l7.5-4L10 4zM5.5 9.6v3.6c1.2 1.3 2.7 2 4.5 2s3.3-.7 4.5-2V9.6M17.5 8v4.5",
  mall: "M5 7h10l-1 9.5H6L5 7zM7.5 7V6a2.5 2.5 0 0 1 5 0v1",
  landmark: "M10 3.5l1.9 4 4.3.5-3.2 3 .9 4.3L10 13.2l-3.9 2.1.9-4.3-3.2-3 4.3-.5L10 3.5z",
  hospital: "M4 4h12v12H4zM10 6.8v6.4M6.8 10h6.4",
  pharmacy: "M7.4 16.4a3.2 3.2 0 0 1-4.5-4.5l5-5a3.2 3.2 0 0 1 4.5 4.5zM5.4 9.4l4.5 4.5M13.5 4.5h4M15.5 2.5v4",
  household: "M3.5 9 10 3.5 16.5 9M5 7.7v8.8h10V7.7M8.2 16.5v-4.2h3.6v4.2",
  food_shop: "M3.5 10h13a6.5 6.5 0 0 1-13 0zM7.5 7.5c0-1.2 1.2-1.6 1.2-3M11.5 7.5c0-1.2 1.2-1.6 1.2-3",
  convenience: "M3.5 8h13l-1.6 8H5.1zM7 8l2.2-4M13 8l-2.2-4",
  supermarket: "M2.5 4h2l1.8 8.5h8.4l1.6-6H5.3M7.2 16a.8.8 0 1 0 1.6 0 .8.8 0 1 0-1.6 0M13.2 16a.8.8 0 1 0 1.6 0 .8.8 0 1 0-1.6 0",
  beauty: "M6 7.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6 16.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM7.6 6.2 16 14M7.6 13.8 16 6",
  gym: "M3 10h14M5 7v6M7.5 5.5v9M12.5 5.5v9M15 7v6",
  market: "M3.5 8.5 5 4h10l1.5 4.5M3.5 8.5a2.2 2.2 0 0 0 4.3 0 2.2 2.2 0 0 0 4.4 0 2.2 2.2 0 0 0 4.3 0M5 10.5V16h10v-5.5",
  entertainment: "M3.5 6.5h13v2.2a1.8 1.8 0 0 0 0 3.6v2.2h-13v-2.2a1.8 1.8 0 0 0 0-3.6zM11.5 6.5v8",
};
const DOT_PATH = "M10 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6z";

// Food shops are the biggest and most varied layer, so at street zoom each kind gets its own glyph
// (a bakery reads differently from a siu mei shop); every other category keeps one glyph.
const KIND_PATH: Record<string, Record<string, string>> = {
  food_shop: {
    bakery: "M3.5 10a6.5 4.2 0 0 1 13 0v5.5h-13zM7.2 8.2l1.1 2.6M10.4 7.6l1.1 2.6M13.4 8.4l.8 2",
    siu_mei: "M10 2.5v3.2M8.2 5.7h3.6M10 5.7c-2.8 0-4.4 2.6-4.4 5.6 0 3 1.9 5.2 4.4 5.2s4.4-2.2 4.4-5.2c0-3-1.6-5.6-4.4-5.6z",
    frozen_confection: "M6.3 8.6a3.7 3.7 0 0 1 7.4 0zM6.3 8.6 10 17l3.7-8.4",
    fresh_provision: "M4.5 15.5c0-6.5 4.5-11 11-11 0 6.5-4.5 11-11 11zM4.5 15.5l6.5-6.5",
    food_factory: "M3.8 7.6h12.4l-1.6 8.9H5.4zM3.8 7.6l2.1-3.1h8.2l2.1 3.1M10 4.5v3.1",
    canteen: "M6.5 3.5v13M4.5 3.5v4a2 2 0 0 0 4 0v-4M13.5 16.5v-13c2 1 2.6 3.6 2.6 6.6h-2.6",
    herbal_tea: "M4.5 9.5h11a5.5 5.5 0 0 1-11 0zM5.5 7.5h9M10 5v2.5M6.5 16.5h7",
    drinks: "M6 7h8l-1.1 9.5H7.1zM10 7l1.8-4h2.2",
    cut_fruit: "M3.5 8.5h13a6.5 6.5 0 0 1-13 0zM7.5 11h.01M10 12.5h.01M12.5 11h.01",
    seafood: "M2.5 10c2.6-3.6 7.6-4.6 11.2 0-3.6 4.6-8.6 3.6-11.2 0zM13.7 10l3.8-3.2v6.4zM6.3 9.4h.01",
  },
};
/** the glyph for a kind within a category, when that category draws kinds apart */
export const kindPath = (category: string, kind: string) => KIND_PATH[category]?.[kind] ?? null;
export const kindsWithGlyphs = (category: string) => Object.keys(KIND_PATH[category] ?? {});

// [light, dark]; blues, violets, magentas, cyans, taupe and slate only
const HUE: Record<string, [string, string]> = {
  food_shop: ["#7D6A5B", "#B3A08F"],
  convenience: ["#16879A", "#4DB3C3"],
  supermarket: ["#46709F", "#7FA3CF"],
  pharmacy: ["#BC4C84", "#DE80AE"],
  household: ["#5C7C8A", "#93B2BF"],
  beauty: ["#9B55B5", "#C38AD8"],
  gym: ["#4F5BC8", "#8890E6"],
  hotel: ["#7E58C6", "#AA8BE6"],
  school: ["#2482AE", "#62AED6"],
  mall: ["#A8478F", "#D07DBB"],
  market: ["#985176", "#C987A9"],
  entertainment: ["#6655C2", "#9C8FE3"],
  transit: ["#3C78C8", "#76A4E6"],
  mtr: ["#25549A", "#6D9AE0"],
  landmark: ["#626B78", "#A0A7B2"],
  hospital: ["#4A62BE", "#8297DF"],
};
const SPARE: [string, string][] = [
  ["#5A6FA8", "#93A5D6"],
  ["#8B5E9E", "#B994CA"],
  ["#4D7F95", "#86B3C6"],
];

export function placeHue(key: string, dark: boolean) {
  const h = HUE[key] ?? SPARE[[...key].reduce((a, c) => a + c.charCodeAt(0), 0) % SPARE.length];
  return h[dark ? 1 : 0];
}
export const placePath = (key: string) => PATH[key] ?? DOT_PATH;

// ---- loading ------------------------------------------------------------------------------------------

const FALLBACK_LABEL: Record<string, string> = {
  mtr: "MTR exits",
  transit: "Stations",
  hotel: "Hotels",
  school: "Schools",
  mall: "Malls & markets",
  landmark: "Landmarks",
  hospital: "Hospitals",
  pharmacy: "Pharmacies",
};
const FALLBACK_KIND: Record<string, string> = {
  mtr: "MTR exit",
  transit: "Station or terminus", // i18n-ok: English fallback, Chinese from i18n/labels.ts
  hotel: "Hotel",
  school: "School or university", // i18n-ok: English fallback, Chinese from i18n/labels.ts
  mall: "Mall or market", // i18n-ok: English fallback, Chinese from i18n/labels.ts
  landmark: "Landmark or venue", // i18n-ok: English fallback, Chinese from i18n/labels.ts
  hospital: "Hospital",
  pharmacy: "Pharmacy or medicine shop", // i18n-ok: English fallback, Chinese from i18n/labels.ts
};
const FALLBACK_ORDER = ["pharmacy", "hotel", "school", "mall", "transit", "mtr", "landmark", "hospital"];
const IGEOCOM: PlaceSource = { key: "igeocom", name: "Lands Department iGeoCom", date: "" }; // i18n-ok: English fallback, Chinese from i18n/labels.ts
const DRUG_OFFICE: PlaceSource = { key: "drugoffice", name: "Drug Office register of pharmacies and medicine shops", date: "" }; // i18n-ok: English fallback, Chinese from i18n/labels.ts

let facilities: Promise<PlaceCollection> | null = null;
/** the older combined file; Site check still counts places from it */
export function loadFacilities() {
  facilities ??= loadOptional<GeoJSON.FeatureCollection<GeoJSON.Point, { k: string; en: string; tc: string; st?: string }>>(
    "facilities.geojson",
  ).then((g) => ({
    type: "FeatureCollection" as const,
    features: (g?.features ?? []).map((f) => ({
      ...f,
      properties: { ...f.properties, c: f.properties.k, src: f.properties.k === "pharmacy" ? DRUG_OFFICE.key : IGEOCOM.key },
    })),
  }));
  return facilities;
}

let index: Promise<PlaceIndex> | null = null;
export function loadPlaceIndex(): Promise<PlaceIndex> {
  index ??= loadOptional<{ categories: PlaceCategory[] }>("places/index.json")
    .catch(() => null)
    .then(async (ix) => {
      if (ix?.categories?.length) return { categories: ix.categories, fallback: false };
      const fc = await loadFacilities();
      const n: Record<string, number> = {};
      for (const f of fc.features) n[f.properties.k] = (n[f.properties.k] ?? 0) + 1;
      const categories = FALLBACK_ORDER.filter((k) => n[k]).map((k) => ({
        key: k,
        label: FALLBACK_LABEL[k],
        kinds: [{ key: k, label: FALLBACK_KIND[k], n: n[k] }],
        n: n[k],
        sources: [k === "pharmacy" ? DRUG_OFFICE : IGEOCOM],
      }));
      return { categories, fallback: true };
    });
  return index;
}

const cats = new Map<string, Promise<PlaceCollection>>();
/** a category's points, fetched the first time its chip is switched on */
export function loadPlaceCategory(key: string): Promise<PlaceCollection> {
  if (!cats.has(key)) {
    const req = loadPlaceIndex().then(async (ix) => {
      if (!ix.fallback) {
        const fc = await loadOptional<PlaceCollection>(`places/${key}.geojson`);
        return fc ?? { type: "FeatureCollection" as const, features: [] };
      }
      const all = await loadFacilities();
      return { type: "FeatureCollection" as const, features: all.features.filter((f) => f.properties.k === key) };
    });
    req.catch(() => cats.delete(key));
    cats.set(key, req);
  }
  return cats.get(key)!;
}

/** a kind's name in the interface language (English from places/index.json, Chinese from i18n/labels.ts) */
export const kindLabel = (cat: PlaceCategory | undefined, k: string) =>
  kindName(cat?.key ?? k, k, cat?.kinds.find((x) => x.key === k)?.label ?? FALLBACK_KIND[k] ?? k.replace(/_/g, " "));

/** a category's name in the interface language */
export const categoryName = (cat: PlaceCategory) => categoryLabel(cat.key, cat.label);
/** a source's name in the interface language */
export const sourceName = (src: PlaceSource) => sourceLabel(src.key, src.name);
/** the category's "known to be incomplete" sentence in the interface language */
export const partialText = (cat: PlaceCategory) => (cat.partial ? partialLabel(cat.key, cat.partial) : "");
