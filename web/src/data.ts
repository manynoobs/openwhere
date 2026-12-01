import type { Meta, SearchRow, UnitDetail } from "./types";
import { fmt, licenceTypeLabel } from "./i18n";

const url = (p: string) => new URL(`data/${p}`, document.baseURI).href;
export const dataUrl = url;

async function json<T>(p: string): Promise<T> {
  const r = await fetch(url(p));
  if (!r.ok) throw new Error(`Could not load ${p} (${r.status})`); // i18n-ok: developer detail after a translated sentence
  return r.json() as Promise<T>;
}

/**
 * A data file that may not exist yet (brands.json, areas.json, places/...): resolves to null on a 404
 * (or when a static host answers a missing file with an HTML page), throws on other failures.
 */
const optional = new Map<string, Promise<unknown>>();
export function loadOptional<T>(p: string): Promise<T | null> {
  if (!optional.has(p)) {
    const req = fetch(url(p)).then(async (r) => {
      if (r.status === 404 || (r.ok && (r.headers.get("content-type") ?? "").includes("text/html"))) return null;
      if (!r.ok) throw new Error(`Could not load ${p} (${r.status})`); // i18n-ok: developer detail after a translated sentence
      return (await r.json()) as T;
    });
    // a failed request may succeed later (the file is being built), so don't cache failures
    req.catch(() => optional.delete(p));
    optional.set(p, req);
  }
  return optional.get(p) as Promise<T | null>;
}

export const unitsUrl = url("units.geojson");
export const heatUrl = (image: string) => url(image);
export const loadMeta = () => json<Meta & { heat: Meta["heat"] & { stops: [number, string][] } }>("meta.json");

const details = new Map<number, Promise<UnitDetail>>();
export function loadUnit(id: number) {
  if (!details.has(id)) details.set(id, json<UnitDetail>(`units/${id}.json`));
  return details.get(id)!;
}

let searchIndex: Promise<SearchRow[]> | null = null;
export const loadSearch = () => (searchIndex ??= json<SearchRow[]>("search.json"));

/** the lifespan readout, kept only for cells with colour on the map */
export interface HeatGrid {
  x0: number;
  y1: number;
  cell: number;
  stride: number; // cell key = row * stride + col
  i: number[]; // cell keys, ascending
  v: number[]; // share of new shops still listed after three years
  median: (number | null)[]; // years until half stopped being listed, where reached
  n: number[]; // shops the estimate rests on
  at?: Map<number, number>; // cell key -> position in the arrays, built on load
}
let heatGrid: Promise<HeatGrid> | null = null;
export const loadHeatGrid = () =>
  (heatGrid ??= json<HeatGrid>("heat/grid.json").then((g) => ({ ...g, at: new Map(g.i.map((k, j) => [k, j])) })));

/** how long shops last around a lon/lat, from the readout grid */
export function heatAt(g: HeatGrid, lon: number, lat: number) {
  const R = 6378137;
  const x = (R * lon * Math.PI) / 180;
  const y = R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
  const col = Math.floor((x - g.x0) / g.cell);
  const row = Math.floor((g.y1 - y) / g.cell);
  const j = g.at?.get(row * g.stride + col);
  if (j == null) return null;
  return { v: g.v[j] as number | null, median: g.median[j], n: g.n[j] };
}

// --- formatting -------------------------------------------------------------

/** "2026-11-01" -> "Nov 2026" / "2026年11月", in the interface language */
export const monthYear = (iso: string) => fmt.month(iso);
export const yearOf = (iso: string) => iso.slice(0, 4);

const PLACEHOLDER = /^\(?\s*(no record( found)?|沒有記錄|没有記錄|沒有紀錄|---+|-|n\/?a|nil)\s*\)?$/i;
export const isPlaceholder = (s: string | null | undefined) => !s || PLACEHOLDER.test(s.trim());

/** the two names of a sign, Chinese first, without placeholders or repeats */
export function signNames(s: { en: string | null; tc: string | null }) {
  const names = [s.tc, s.en].filter((n): n is string => !isPlaceholder(n));
  const uniq = names.filter((n, i) => names.findIndex((m) => m.toLowerCase() === n.toLowerCase()) === i);
  return uniq;
}

/** licence type code -> name, in the interface language (reads go through licenceTypeLabel) */
export const TYPE_LABEL: Record<string, string> = Object.defineProperties({} as Record<string, string>, {
  RL: { get: () => licenceTypeLabel("RL"), enumerable: true },
  RR: { get: () => licenceTypeLabel("RR"), enumerable: true },
  MR: { get: () => licenceTypeLabel("MR"), enumerable: true },
});
