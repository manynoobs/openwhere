import { t } from "../i18n";
import type { Map as MLMap, StyleSpecification } from "maplibre-gl";
import { layers, namedFlavor, type Flavor } from "@protomaps/basemaps";

// Apple Maps–like light basemap: warm pale ground, white roads, quiet labels,
// so the change colours are the only saturated thing on screen.
const LIGHT: Flavor = {
  ...namedFlavor("light"),
  background: "#F2F0EB",
  earth: "#F2F0EB",
  park_a: "#DCEBD3",
  park_b: "#D3E6C8",
  wood_a: "#DCEBD3",
  wood_b: "#D3E6C8",
  scrub_a: "#E2EDD9",
  scrub_b: "#DCE9D2",
  water: "#B9D9EE",
  buildings: "#E6E2DA",
  pedestrian: "#EEEBE5",
  pier: "#E8E5DF",
  minor_a: "#FFFFFF",
  minor_b: "#FFFFFF",
  minor_service: "#FBFAF8",
  other: "#FBFAF8",
  link: "#FFFFFF",
  major: "#FFFFFF",
  highway: "#FFE7A8",
  minor_casing: "#E3DFD7",
  major_casing_early: "#DDD8CE",
  major_casing_late: "#DDD8CE",
  highway_casing_early: "#E9C979",
  highway_casing_late: "#E9C979",
  railway: "#D5D1C9",
  roads_label_minor: "#8A8780",
  roads_label_minor_halo: "#FFFFFF",
  roads_label_major: "#6E6B65",
  roads_label_major_halo: "#FFFFFF",
  subplace_label: "#8A8780",
  subplace_label_halo: "#F2F0EB",
  city_label: "#55524C",
  city_label_halo: "#F2F0EB",
  address_label: "#A9A59D",
  address_label_halo: "#F2F0EB",
};

const DARK: Flavor = {
  ...namedFlavor("dark"),
  background: "#1E1F22",
  earth: "#1E1F22",
  park_a: "#22302A",
  park_b: "#22302A",
  wood_a: "#22302A",
  wood_b: "#22302A",
  water: "#17263A",
  buildings: "#2A2B2F",
  minor_a: "#3A3B40",
  minor_b: "#3A3B40",
  major: "#46474D",
  highway: "#5C5546",
  roads_label_minor: "#8E8F95",
  roads_label_minor_halo: "#1E1F22",
  roads_label_major: "#A3A4AA",
  roads_label_major_halo: "#1E1F22",
};

// Night, for the footfall mode: a cool near-black ground with the streets as faint silhouettes, so
// the pavements read as light. Water sits darker than land, as it does from the air at night.
const G = "#0D1015";
const NIGHT: Flavor = {
  ...DARK,
  background: G,
  earth: G,
  park_a: "#0F1613",
  park_b: "#0F1613",
  wood_a: "#0F1613",
  wood_b: "#0F1613",
  scrub_a: "#0F1613",
  scrub_b: "#0F1613",
  hospital: G,
  industrial: G,
  school: G,
  sand: G,
  beach: G,
  zoo: G,
  military: G,
  aerodrome: "#101318",
  runway: "#161A20",
  glacier: G,
  water: "#070B11",
  buildings: "#14181F",
  pedestrian: "#11151B",
  pier: "#151920",
  other: "#161A20",
  minor_service: "#151920",
  minor_a: "#171B22",
  minor_b: "#171B22",
  link: "#1B2028",
  major: "#1B2028",
  highway: "#20252D",
  minor_service_casing: G,
  minor_casing: G,
  link_casing: G,
  major_casing_early: G,
  major_casing_late: G,
  highway_casing_early: G,
  highway_casing_late: G,
  tunnel_other_casing: G,
  tunnel_minor_casing: G,
  tunnel_link_casing: G,
  tunnel_major_casing: G,
  tunnel_highway_casing: G,
  tunnel_other: "#12161C",
  tunnel_minor: "#12161C",
  tunnel_link: "#12161C",
  tunnel_major: "#12161C",
  tunnel_highway: "#12161C",
  bridges_other_casing: G,
  bridges_minor_casing: G,
  bridges_link_casing: G,
  bridges_major_casing: G,
  bridges_highway_casing: G,
  bridges_other: "#171B22",
  bridges_minor: "#171B22",
  bridges_link: "#1B2028",
  bridges_major: "#1B2028",
  bridges_highway: "#20252D",
  railway: "#191D24",
  boundaries: "#2A2F38",
  roads_label_minor: "#5C636E",
  roads_label_minor_halo: G,
  roads_label_major: "#707784",
  roads_label_major_halo: G,
  ocean_label: "#46505F",
  subplace_label: "#7A818C",
  subplace_label_halo: G,
  city_label: "#A6ACB6",
  city_label_halo: G,
  address_label: "#4A505A",
  address_label_halo: G,
};

/** the basemap's look: the appearance's, or night while footfall is on */
export type BaseLook = "light" | "dark" | "night";
const FLAVORS: Record<BaseLook, Flavor> = { light: LIGHT, dark: DARK, night: NIGHT };
const lookOf = (l: boolean | BaseLook): BaseLook => (l === true ? "dark" : l === false ? "light" : l);

type AnyLayer = ReturnType<typeof layers>[number];
/**
 * A colour that depends on a feature's kind makes MapLibre re-parse every tile of the source whenever it
 * changes, which blanks the map for a moment after each mode or appearance switch. Such a layer becomes
 * one layer per colour, each with a fixed colour and its own filter, so a switch only repaints.
 */
function splitDataColours(base: AnyLayer[]) {
  for (let i = 0; i < base.length; i++) {
    const l = base[i] as AnyLayer & { paint?: Record<string, unknown>; filter?: unknown };
    if (l.type !== "fill") continue;
    const colour = l.paint?.["fill-color"];
    if (!Array.isArray(colour) || colour[0] !== "case" || !JSON.stringify(colour).includes('"get"')) continue;
    const f = l.filter as unknown[] | undefined;
    // the layer's own filter, in expression form (protomaps writes ["in", "kind", ...values])
    const own = Array.isArray(f) && f[0] === "in" && typeof f[1] === "string" ? ["in", ["get", f[1]], ["literal", f.slice(2)]] : f;
    const conds: unknown[] = [];
    const parts: AnyLayer[] = [];
    for (let k = 1; k < colour.length - 1; k += 2) {
      const cond = colour[k];
      parts.push({
        ...l,
        id: parts.length ? `${l.id}_${parts.length}` : l.id,
        filter: ["all", ...(own ? [own] : []), cond, ...conds.map((c) => ["!", c])],
        paint: { ...l.paint, "fill-color": colour[k + 1] },
      } as AnyLayer);
      conds.push(cond);
    }
    parts.push({
      ...l,
      id: `${l.id}_${parts.length}`,
      filter: ["all", ...(own ? [own] : []), ...conds.map((c) => ["!", c])],
      paint: { ...l.paint, "fill-color": colour[colour.length - 1] },
    } as AnyLayer);
    base.splice(i, 1, ...parts);
    i += parts.length - 1;
  }
}

export function basemapStyle(look: boolean | BaseLook): StyleSpecification {
  const flavor = FLAVORS[lookOf(look)];
  const base = layers("protomaps", flavor, { lang: "en" }).filter(
    (l) => !l.id.startsWith("pois") && !l.id.includes("landcover") && l.id !== "places_country" && l.id !== "places_region",
  );
  splitDataColours(base);
  // at city zoom only towns are named; villages and estates appear as you move in, so the whole-city
  // view stays calm around the glow
  for (const l of base) {
    if (l.id !== "places_locality" || l.type !== "symbol" || !l.layout?.["text-field"]) continue;
    const name = l.layout["text-field"];
    l.layout["text-field"] = ["step", ["zoom"], ["case", [">=", ["get", "population_rank"], 6], name, ""], 12, name] as typeof name;
  }
  return {
    version: 8,
    // paint changes (heat cross-fade, mode switch) ease over this duration
    transition: { duration: 450, delay: 0 },
    // built by hand: URL() would percent-encode the {fontstack} and {range} tokens
    glyphs: new URL(".", document.baseURI).href + "fonts/{fontstack}/{range}.pbf",
    sources: {
      protomaps: {
        type: "vector",
        url: "pmtiles://" + new URL("tiles/hk.pmtiles", document.baseURI).href,
        attribution:
          '© <a href="https://openstreetmap.org/copyright">OpenStreetMap</a> · <a href="https://protomaps.com">Protomaps</a> · <span class="ow-attr-lic">' + t("map.attrLicence") + "</span>",
      },
    },
    layers: base,
  };
}

/**
 * Switch the basemap between light and dark in place: the two flavours share their layers, so only
 * paint and layout values change and the style's 450 ms transition eases them. A full setStyle would
 * drop the shop, place and overlay layers.
 */
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function applyBasemap(map: MLMap, look: boolean | BaseLook) {
  const now = lookOf(look);
  const next = basemapStyle(now).layers;
  const others = (Object.keys(FLAVORS) as BaseLook[]).filter((k) => k !== now).map((k) => new Map(basemapStyle(k).layers.map((l) => [l.id, l])));
  for (const l of next) {
    if (!map.getLayer(l.id)) continue;
    const paint = ((l as { paint?: Record<string, unknown> }).paint ?? {}) as Record<string, unknown>;
    const layout = ((l as { layout?: Record<string, unknown> }).layout ?? {}) as Record<string, unknown>;
    for (const [k, v] of Object.entries(paint)) if (!same(map.getPaintProperty(l.id, k), v)) map.setPaintProperty(l.id, k, v);
    for (const prev of others) {
      const was = prev.get(l.id) as { paint?: Record<string, unknown> } | undefined;
      for (const k of Object.keys(was?.paint ?? {})) if (!(k in paint) && map.getPaintProperty(l.id, k) !== undefined) map.setPaintProperty(l.id, k, undefined);
    }
    // a layout change makes MapLibre re-parse every tile of the source, which empties the map for a
    // moment on the next move; the flavours share their layout, so only a real difference is set
    for (const [k, v] of Object.entries(layout)) if (k !== "visibility" && !same(map.getLayoutProperty(l.id, k), v)) map.setLayoutProperty(l.id, k, v);
  }
}
