import { normName, type UnitProps } from "../../types";

// brands.json and areas.json as docs/chains-spec.md describes them, and the sums the Brands tool
// works out from them. Nothing here touches React.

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
  branches: BranchRow[];
}

export interface BrandsFile {
  generated: string;
  min_branches: number;
  hold_months: number;
  brands: Brand[];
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

/** units.geojson carries these two beyond UnitProps (chains-spec.md) */
export type Unit = UnitProps & { st?: number; b?: string };

/** the brand's name as one line: Chinese first, then English */
export const brandName = (b: Pick<Brand, "en" | "tc" | "k">) => (b.tc && b.en ? `${b.tc} ${b.en}` : b.tc || b.en || b.k);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "2018-04" -> "Apr 2018" */
export const monthYear = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
export const monthName = (ym: string) => MONTHS_LONG[Number(ym.slice(5, 7)) - 1];
/** "2026-11" minus n months */
export function addMonths(ym: string, n: number) {
  const t = Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1 + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
}

// ---- search ---------------------------------------------------------------------------------------

export interface SearchIndex {
  brands: Brand[];
  keys: string[][]; // normalised en, tc, key per brand
}
export const buildIndex = (brands: Brand[]): SearchIndex => ({
  brands,
  keys: brands.map((b) => [normName(b.en), normName(b.tc), normName(b.k)].filter(Boolean)),
});

/**
 * Brands whose English or Chinese name contains the query, ignoring case, spaces and punctuation.
 * Names that start with it come first; within each, the file's order (most branches now first).
 */
export function searchBrands(ix: SearchIndex, q: string, exclude?: string): Brand[] {
  const n = normName(q.trim());
  if (!n) return [];
  const starts: Brand[] = [];
  const contains: Brand[] = [];
  ix.brands.forEach((b, i) => {
    if (b.k === exclude) return;
    const ks = ix.keys[i];
    if (ks.some((k) => k.startsWith(n))) starts.push(b);
    else if (ks.some((k) => k.includes(n))) contains.push(b);
  });
  return [...starts, ...contains];
}

// ---- one brand --------------------------------------------------------------------------------------

/** an area filter as written in the address bar: "d:12" (district) or "s:31" (station area) */
export type AreaPick = { kind: "d"; code: string } | { kind: "s"; id: number } | null;
export function parseArea(v: string | undefined): AreaPick {
  if (!v) return null;
  if (v.startsWith("d:")) return { kind: "d", code: v.slice(2) };
  if (v.startsWith("s:") && Number.isFinite(Number(v.slice(2)))) return { kind: "s", id: Number(v.slice(2)) };
  return null;
}
export const areaParam = (a: AreaPick) => (a ? (a.kind === "d" ? `d:${a.code}` : `s:${a.id}`) : "");
export const inArea = (u: Unit | undefined, a: AreaPick) => !a || (!!u && (a.kind === "d" ? u.d === a.code : u.st === a.id));

export interface Split {
  now: BranchRow[]; // listed in the latest file
  gone: BranchRow[]; // counted as no longer listed
  pending: BranchRow[]; // missing from the latest file, not yet counted (fewer than hold_months files)
}
/** split a brand's branches by the hold rule: a branch last listed after `latest - hold` is not yet counted */
export function splitBranches(b: Brand, latest: string, hold: number): Split {
  const cutoff = addMonths(latest, -hold); // last listed this month or earlier: counted
  const s: Split = { now: [], gone: [], pending: [] };
  for (const r of b.branches) {
    if (r[2] == null) s.now.push(r);
    else if (r[2] <= cutoff) s.gone.push(r);
    else s.pending.push(r);
  }
  return s;
}

/** months a branch was listed, counting both end months, as brands.json's median does */
export const stayMonths = (from: string, to: string) =>
  (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7)) + 1;

/** the branches behind stay_median_months: no longer listed and first listed after the first file */
export const stayCount = (gone: BranchRow[], firstMonth: string) => gone.filter((r) => r[1] > firstMonth).length;

/** "肯德基 · KFC | 牛奶冰室" -> first sign and how many more */
export function nextSign(next: string): { first: string; more: number } | null {
  if (!next.trim()) return null;
  const parts = next.split(" | ").map((s) => s.trim()).filter(Boolean);
  return { first: parts[0], more: parts.length - 1 };
}

export interface Tally {
  key: string;
  n: number;
}
/** count units by a key, most first, ties by key */
export function tally(ids: number[], unitById: Map<number, Unit>, keyOf: (u: Unit) => string | null): Tally[] {
  const m = new Map<string, number>();
  for (const id of ids) {
    const u = unitById.get(id);
    if (!u) continue;
    const k = keyOf(u);
    if (k == null) continue;
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m].map(([key, n]) => ({ key, n })).sort((a, b) => b.n - a.n || a.key.localeCompare(b.key));
}

/** station-area ids where a set of units has at least one */
export function stationSet(ids: number[], unitById: Map<number, Unit>) {
  const s = new Set<number>();
  for (const id of ids) {
    const st = unitById.get(id)?.st;
    if (st != null) s.add(st);
  }
  return s;
}

export const pct = (x: number | null | undefined) => (x == null ? "No data" : `${Math.round(x * 100)}%`);
export const fmt = (n: number) => n.toLocaleString("en-GB");
export const plural = (n: number, one: string, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;
