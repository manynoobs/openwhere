import { loadOptional } from "../data";
import { metres } from "../map/geo";

// Shops for lease (docs/listings-brief.md): the listings file the pipeline writes, the three Free
// filters, and the small helpers the card, the Site check and the Area page share. Only what the
// records show: asking rents, never a verdict.

export type Floor = "street" | "upstairs" | "basement" | "mall" | "other";
export interface Listing {
  id: string;
  lat: number;
  lon: number;
  /** shopfront unit id when a street-level listing snapped to one */
  unit: number | null;
  /** FEHD district code */
  d: string;
  floor: Floor;
  sqft: number | null;
  /** asking rent, HK$ a month */
  rent: number | null;
  /** asking rent, HK$ per sq ft a month */
  psf: number | null;
  /** rent includes rates or management fee */
  incl: boolean;
  /** ISO date */
  since: string;
  addr: { tc: string | null; en: string | null };
  links: { src: string; url: string }[];
  last: { let: string | null; rent: number | null; sqft: number | null } | null;
}
export interface ListingsFile {
  collected: string;
  sources: { id: string; name: string; count: number }[];
  items: Listing[];
}
export interface LeaseDistrict {
  count: number;
  new: number;
  psf: number | null;
  sqft: number | null;
}

export const loadListings = () => loadOptional<ListingsFile>("listings/listings.json");
export const loadLeaseAreas = () => loadOptional<Record<string, LeaseDistrict>>("listings/areas.json");

// ---- the filters (Free) ------------------------------------------------------------------------------

export type FloorFilter = "all" | "street" | "upstairs";
export type Band = "any" | "s" | "m" | "l";
export interface LeaseState {
  on: boolean;
  floor: FloorFilter;
  size: Band;
  rent: Band;
}
export const LEASE_OFF: LeaseState = { on: false, floor: "all", size: "any", rent: "any" };

/** size bands in sq ft and rent bands in HK$ a month: under S, S to L inclusive, over L */
export const SIZE_EDGES: [number, number] = [500, 1500];
export const RENT_EDGES: [number, number] = [30000, 80000];

export const inBand = (v: number | null, b: Band, [lo, hi]: [number, number]) =>
  b === "any" || (v != null && (b === "s" ? v < lo : b === "m" ? v >= lo && v <= hi : v > hi));

export const passes = (l: Listing, s: LeaseState) =>
  (s.floor === "all" || l.floor === s.floor) && inBand(l.sqft, s.size, SIZE_EDGES) && inBand(l.rent, s.rent, RENT_EDGES);

// ---- colours: legible on both basemaps, apart from the shop pins' green to red --------------------------

const HUE: Record<"street" | "upstairs" | "other", [string, string]> = {
  street: ["#0066CC", "#4FA3FF"],
  upstairs: ["#8A3FC7", "#C79BFF"],
  other: ["#6E7076", "#A6A8AF"],
};
export const hueOf = (f: Floor, dark: boolean) => HUE[f === "street" || f === "upstairs" ? f : "other"][dark ? 1 : 0];

export function toCollection(items: Listing[], dark: boolean): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: items.map((l) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [l.lon, l.lat] },
      properties: { id: l.id, color: hueOf(l.floor, dark) },
    })),
  };
}

// ---- figures -----------------------------------------------------------------------------------------

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
/** the pipeline's rule: a median of asking HK$ per sq ft only from this many listings */
export const MIN_FOR_MEDIAN = 5;

export interface Nearby extends Listing {
  /** metres from the spot */
  dist: number;
}
/** listings within r metres of a point, nearest first */
export function within(items: Listing[], lon: number, lat: number, r: number): Nearby[] {
  const out: Nearby[] = [];
  for (const l of items) {
    if (Math.abs(l.lat - lat) > r / 100000 || Math.abs(l.lon - lon) > r / 100000) continue;
    const dist = metres(lon, lat, l.lon, l.lat);
    if (dist <= r) out.push({ ...l, dist });
  }
  return out.sort((a, b) => a.dist - b.dist);
}
