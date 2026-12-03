import { nameOf, namePair } from "../i18n";

// The derived data files the tools read (web/public/data/), as docs/chains-spec.md defines them.
// One definition for every tool. Fields marked optional may be missing from older builds of the data;
// tools must work without them.

export type BranchRow = [id: number, from: string, to: string | null, next: string];

export interface Brand {
  k: string;
  en: string;
  tc: string;
  cu: string;
  now: number;
  ever: number;
  opened: number[];
  gone: number[];
  stay_median_months: number | null;
  /** how many branches the median stay rests on */
  stay_n?: number;
  branches: BranchRow[];
  /** unit id -> how many more signs are listed now at that unit besides `next` */
  next_more?: Record<string, number>;
}

export interface BrandsFile {
  generated: string;
  min_branches: number;
  hold_months: number;
  brands: Brand[];
}

/** Current mapped retail records; these have no licence-unit IDs or history. */
export interface RetailBranch {
  en: string;
  tc: string;
  a: string;
  lon: number;
  lat: number;
  d: string | null;
  st: number | null;
}
export interface RetailBrand {
  k: string;
  en: string;
  tc: string;
  now: number;
  sources: string[];
  branches: RetailBranch[];
}
export interface RetailBrandsFile {
  sources: { key: string; name: string; date: string }[];
  brands: RetailBrand[];
}
export type CurrentBrand = Brand | RetailBrand;
export const isRetailBrand = (b: CurrentBrand): b is RetailBrand => b.k.startsWith("retail:");
/** A real unit reference for restaurants, a coordinate-only record for retail. */
export type CurrentBranch = RetailBranch & ({ kind: "restaurant"; unitId: number } | { kind: "retail" });
export function currentBranches(b: CurrentBrand, unitById: Map<number, import("../types").UnitProps>): CurrentBranch[] {
  if (isRetailBrand(b)) return b.branches.map((r) => ({ ...r, kind: "retail" }));
  return b.branches.filter((r) => r[2] == null).flatMap(([id]) => {
    const u = unitById.get(id);
    return u?.lon != null && u.lat != null ? [{ kind: "restaurant" as const, unitId: id, en: u.en, tc: u.tc, a: u.en, lon: u.lon, lat: u.lat, d: u.d ?? null, st: u.st ?? null }] : [];
  });
}

export interface AreaStats {
  en: string;
  tc: string;
  now: number;
  street: number;
  opened: number[];
  gone: number[];
  gone3: number | null;
  cu: Record<string, number>;
  pr: number[];
  psf: number | null;
  /** how many units with lease records the median rent rests on */
  psf_n?: number;
  /** distinct sets of nearby leases among those units (neighbouring units share one) */
  psf_pools?: number;
  chain: number;
  top: string[];
}
export type Station = AreaStats & { id: number; lon: number; lat: number; d: string };
export type District = AreaStats & { code: string };
export interface AreasFile {
  generated: string;
  hold_months: number;
  hk: AreaStats;
  districts: District[];
  stations: Station[];
}

/**
 * month index, "n" first listed or "g" no longer listed, unit id, sign; newer builds add the cuisine
 * group of the sign and the brand key it belongs to ("" when none).
 */
export type FeedEvent = [m: number, t: "n" | "g", id: number, sign: string, cu?: string, brand?: string];
export interface FeedFile {
  generated: string;
  hold_months: number;
  months: string[];
  events: FeedEvent[];
}

/** a brand's name on one line: the interface language's name first, then the other */
export const brandName = (b: Pick<Brand, "en" | "tc" | "k">) => namePair(b).filter(Boolean).join(" ") || b.k;
/** a brand's name where space is short: the interface language's name, else the other */
export const brandShort = (b: Pick<Brand, "en" | "tc" | "k">) => nameOf(b) || b.k;
