import { heatAt, type HeatGrid } from "../../data";
import { metres } from "../../map/geo";
import type { PlaceCollection } from "../../places";
import type { Meta, RentSummary, UnitDetail, UnitProps } from "../../types";

// Every figure Site check and the Shortlist compare show is worked out here, so the two can never
// disagree. Pure functions over the loaded data; loading lives in data.ts.

/** a shopfront as units.geojson gives it, with the brand key the pipeline adds */
export type Unit = UnitProps & { b?: string; st?: number };
export type Near<T> = T & { dist: number };

export const listedNow = (u: UnitProps) => u.l[u.l.length - 1] === "1";

/** shopfronts within `radius` metres, nearest first */
export function unitsWithin(units: Unit[], lon: number, lat: number, radius: number): Near<Unit>[] {
  // a cheap box first: 1 degree of latitude is ~111 km
  const dLat = radius / 110_000;
  const dLon = radius / (110_000 * Math.cos((lat * Math.PI) / 180));
  const out: Near<Unit>[] = [];
  for (const u of units) {
    if (u.lon == null || u.lat == null || Math.abs(u.lat - lat) > dLat || Math.abs(u.lon - lon) > dLon) continue;
    const dist = metres(lon, lat, u.lon, u.lat);
    if (dist <= radius) out.push({ ...u, dist });
  }
  return out.sort((a, b) => a.dist - b.dist);
}

export interface Surroundings {
  radius: number;
  /** restaurants listed now, nearest first */
  inside: Near<Unit>[];
  /** of those, the chosen cuisine ([] when none is chosen) */
  comp: Near<Unit>[];
  /** shopfronts licensed before with none listed now */
  prev: number;
  general: number;
  light: number;
  /** restaurants listed now that belong to a brand in brands.json */
  chain: number;
  /** brand key -> branches listed now inside, most first */
  chains: { key: string; n: number }[];
}

export function surroundings(units: Unit[], lon: number, lat: number, radius: number, cuisine: string): Surroundings {
  const near = unitsWithin(units, lon, lat, radius);
  const inside = near.filter(listedNow);
  const by = new Map<string, number>();
  for (const u of inside) if (u.b) by.set(u.b, (by.get(u.b) ?? 0) + 1);
  return {
    radius,
    inside,
    comp: cuisine ? inside.filter((u) => u.cu === cuisine) : [],
    prev: near.filter((u) => u.l[u.l.length - 1] === "2").length,
    general: inside.filter((u) => u.t === "RL").length,
    light: inside.filter((u) => u.t === "RR").length,
    chain: inside.filter((u) => u.b).length,
    chains: [...by].map(([key, n]) => ({ key, n })).sort((a, b) => b.n - a.n || a.key.localeCompare(b.key)),
  };
}

// ---- brands --------------------------------------------------------------------------------------------

export interface Brand {
  k: string;
  en: string;
  tc: string;
  cu: string;
  now: number;
  ever: number;
  branches: [id: number, from: string, to: string | null, next: string][];
}
export interface BrandsFile {
  generated: string;
  hold_months: number;
  min_branches: number;
  brands: Brand[];
}

export const brandName = (b: Pick<Brand, "en" | "tc" | "k">) => b.tc || b.en || b.k;

export interface Network {
  /** nearest branch listed now */
  nearest: Near<Unit> | null;
  within500: Near<Unit>[];
  within1k: Near<Unit>[];
}

/** a brand's branches listed now around a spot, straight-line */
export function network(brand: Brand, unitById: Map<number, UnitProps>, lon: number, lat: number): Network {
  const all: Near<Unit>[] = [];
  for (const [id, , to] of brand.branches) {
    if (to != null) continue;
    const u = unitById.get(id) as Unit | undefined;
    if (!u || u.lon == null || u.lat == null) continue;
    all.push({ ...u, dist: metres(lon, lat, u.lon, u.lat) });
  }
  all.sort((a, b) => a.dist - b.dist);
  return { nearest: all[0] ?? null, within500: all.filter((u) => u.dist <= 500), within1k: all.filter((u) => u.dist <= 1000) };
}

// ---- places ---------------------------------------------------------------------------------------------

/** the place categories Site check counts, in the order the panel lists them */
export const SITE_PLACES = ["convenience", "supermarket", "pharmacy", "food_shop", "school", "hotel", "mall"] as const;
/** the anchors the Shortlist compare counts (no food shops: that file is large and they are not anchors) */
export const ANCHORS = ["convenience", "supermarket", "pharmacy", "school", "hotel", "mall"] as const;
export const PLACE_LABEL: Record<string, string> = {
  convenience: "Convenience stores",
  supermarket: "Supermarkets",
  pharmacy: "Pharmacies, health and beauty",
  food_shop: "Food shops",
  school: "Schools",
  hotel: "Hotels",
  mall: "Malls",
};

export interface NearPlace {
  k: string;
  en: string;
  tc: string;
  b?: string;
  a?: string;
  lon: number;
  lat: number;
  dist: number;
}

export function placesWithin(fc: PlaceCollection, lon: number, lat: number, radius: number): NearPlace[] {
  const dLat = radius / 110_000;
  const dLon = radius / (110_000 * Math.cos((lat * Math.PI) / 180));
  const out: NearPlace[] = [];
  for (const f of fc.features) {
    const [x, y] = f.geometry.coordinates;
    if (Math.abs(y - lat) > dLat || Math.abs(x - lon) > dLon) continue;
    const dist = metres(lon, lat, x, y);
    if (dist <= radius) out.push({ k: f.properties.k, en: f.properties.en, tc: f.properties.tc, b: f.properties.b, a: f.properties.a, lon: x, lat: y, dist });
  }
  return out.sort((a, b) => a.dist - b.dist);
}

export interface Exit {
  name: string;
  dist: number;
}
/** nearest MTR exit from facilities.geojson (kind "mtr"); null when the file has none */
export function nearestExit(facilities: PlaceCollection | null, lon: number, lat: number): Exit | null {
  let best: Exit | null = null;
  for (const f of facilities?.features ?? []) {
    if (f.properties.k !== "mtr") continue;
    const d = metres(lon, lat, f.geometry.coordinates[0], f.geometry.coordinates[1]);
    if (!best || d < best.dist) best = { name: [f.properties.st, f.properties.en].filter(Boolean).join(" ") || "MTR exit", dist: d };
  }
  return best;
}

// ---- stability -------------------------------------------------------------------------------------------

export interface Turnover {
  /** share of new shops here no longer listed three years after first listed; null when too few */
  share: number | null;
  /** shops the estimate rests on */
  n: number;
  /** the same share across Hong Kong */
  hk: number | null;
}
export function turnover(grid: HeatGrid | null, meta: Meta | null, lon: number, lat: number): Turnover | null {
  if (!grid) return null;
  const h = heatAt(grid, lon, lat);
  const hk = meta?.heat.district != null ? 1 - meta.heat.district : null;
  return { share: h && h.v != null ? 1 - h.v : null, n: h?.n ?? 0, hk };
}

// ---- rent ------------------------------------------------------------------------------------------------

export interface RentNear {
  /** the leases summary of the nearest street-level shopfront that has one (itself a median of leases within its radius) */
  leases: (RentSummary & { dist: number; unitId: number; address: string }) | null;
  /** asking rents, from the nearest street-level shopfront that has them */
  asking: (RentSummary & { dist: number }) | null;
  /** Rating and Valuation Department area of the nearest shopfront checked, and its average */
  area: string | null;
  areaPsf: number | null;
  areaPeriod: string | null;
  areaProvisional: boolean;
  since: string | null;
  /** how many street-level shopfronts were read */
  checked: number;
  /** lowest and highest lease figure among the shopfronts read that have one, and how many have one */
  spread: { low: number; high: number; n: number } | null;
}

/** how many of the nearest street-level shopfronts' records are read for a rent figure */
export const RENT_CANDIDATES = 8;

/**
 * Rent near a spot without reading hundreds of files: read the records of the nearest few street-level
 * shopfronts inside `radius` and take the nearest one with lease data. Its figure is already a median of
 * street-level leases within 150 m of it (300 m where 150 m holds fewer than five).
 */
export async function rentNear(
  units: Unit[],
  lon: number,
  lat: number,
  radius: number,
  meta: Meta | null,
  load: (id: number) => Promise<UnitDetail>,
): Promise<RentNear> {
  const cands = unitsWithin(units, lon, lat, radius)
    .filter((u) => u.sl === 1)
    .slice(0, RENT_CANDIDATES);
  const details = await Promise.all(cands.map((u) => load(u.id).catch(() => null)));
  let leases: RentNear["leases"] = null;
  let asking: RentNear["asking"] = null;
  let area: string | null = null;
  let since: string | null = null;
  const psfs: number[] = [];
  for (let i = 0; i < details.length; i++) {
    const d = details[i];
    const r = d?.rent;
    if (!d || !r || r.level !== "street") continue;
    area ??= r.area;
    since ??= r.since;
    if (r.leases) psfs.push(r.leases.psf);
    if (!leases && r.leases) leases = { ...r.leases, dist: cands[i].dist, unitId: cands[i].id, address: d.address_en };
    if (!asking && r.asking) asking = { ...r.asking, dist: cands[i].dist };
  }
  const rm = meta?.rent;
  return {
    leases,
    asking,
    area,
    areaPsf: area && rm?.area_psf?.[area] != null ? rm.area_psf[area] : null,
    areaPeriod: rm?.area_period ?? null,
    areaProvisional: !!rm?.area_provisional,
    since: since ?? rm?.since ?? null,
    checked: cands.length,
    spread: psfs.length > 1 ? { low: Math.min(...psfs), high: Math.max(...psfs), n: psfs.length } : null,
  };
}

// ---- formatting -------------------------------------------------------------------------------------------

export const fmtDist = (m: number) => (m < 1000 ? `${Math.round(m / 5) * 5} m` : `${(m / 1000).toFixed(1)} km`);
export const fmtPct = (x: number) => `${Math.round(x * 100)}%`;
export const hkd = (n: number) => `$${Math.round(n).toLocaleString("en-HK")}`;
export const AREA_LABEL: Record<string, string> = { "Hong Kong": "Hong Kong Island" };
export const areaLabel = (a: string) => AREA_LABEL[a] ?? a;

/** "Basement, Shop 3, 51 Sai Yeung Choi St, Mong Kok" -> "51 Sai Yeung Choi St, Mong Kok" */
export function streetPart(a: string) {
  let s = a;
  for (let i = 0; i < 5; i++) s = s.replace(/^(basement|shop|unit|flat|portion|part|ground|g\/f|[^,]*\/f|[^,]*floor|[^,]*galleria)[^,]*,\s*/i, "");
  return s || a;
}
/** "40 m away", or "here" when the record is this spot's own shopfront */
export const awayFrom = (m: number, what = "a shopfront") => (m < 5 ? "this shopfront" : `${what} ${fmtDist(m)} away`);
