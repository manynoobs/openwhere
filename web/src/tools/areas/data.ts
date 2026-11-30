import { useLayoutEffect, useRef } from "react";
import { circlePolygon } from "../../map/geo";
import { crossFade, prefersReducedMotion, Spring } from "../../motion/spring";
import type { UnitProps } from "../../types";

// Shared by Areas and New and gone: the derived files' shapes (docs/chains-spec.md), area keys,
// and small formatting helpers.

/** units.geojson adds `b` (brand key) and `st` (station-area id) to every feature */
export type Unit = UnitProps & { b?: string; st?: number | null };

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
export interface AreasFile {
  generated: string;
  hold_months: number;
  hk: AreaStats;
  districts: (AreaStats & { code: string })[];
  stations: (AreaStats & { id: number; lon: number; lat: number; d: string })[];
}
export interface FeedFile {
  generated: string;
  hold_months: number;
  months: string[];
  events: [m: number, t: "n" | "g", id: number, sign: string][];
}
export interface Brand {
  k: string;
  en: string;
  tc: string;
  cu: string;
  now: number;
  branches: [id: number, from: string, to: string | null, next: string][];
}
export interface BrandsFile {
  generated: string;
  min_branches: number;
  hold_months: number;
  brands: Brand[];
}

export type AreaKind = "st" | "d";
/** one area, whichever kind: what both tools need to name it, find its units and frame it */
export interface Area {
  kind: AreaKind;
  key: string; // station id or district code, as a string
  ref: string; // "st:12" or "d:18", the form used in the address bar
  en: string;
  tc: string;
  stats: AreaStats;
  /** station areas: the station's centre and district */
  lon?: number;
  lat?: number;
  d?: string;
}

export const RING_M = 800;
export const YEAR_LABELS = ["2016", "2017", "2018", "2019", "2020", "2021", "2022", "2023", "2024", "2025", "2026"];

export function allAreas(f: AreasFile): Area[] {
  return [
    ...f.stations.map((s) => ({ kind: "st" as const, key: String(s.id), ref: `st:${s.id}`, en: s.en, tc: s.tc, stats: s, lon: s.lon, lat: s.lat, d: s.d })),
    ...f.districts.map((d) => ({ kind: "d" as const, key: d.code, ref: `d:${d.code}`, en: d.en, tc: d.tc, stats: d })),
  ];
}
export const findArea = (areas: Area[], ref: string | undefined) => (ref ? areas.find((a) => a.ref === ref) ?? null : null);

export const inArea = (u: Unit, a: Pick<Area, "kind" | "key">) => (a.kind === "st" ? u.st != null && String(u.st) === a.key : u.d === a.key);
export const listedNow = (u: UnitProps) => u.l[u.l.length - 1] === "1";

export const fmt = (n: number) => n.toLocaleString("en-GB");
export const pct = (x: number | null) => (x == null ? "No data" : `${Math.round(x * 100)}%`);
export const money = (x: number | null) => (x == null ? "No data" : `HK$${fmt(Math.round(x))}`);
export const signed = (n: number) => (n > 0 ? `+${fmt(n)}` : n < 0 ? `−${fmt(-n)}` : "0");

const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
export const word = (n: number) => WORDS[n] ?? String(n);

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "2026-11" -> "November 2026" */
export const longMonth = (ym: string) => `${MONTH[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
/** "2026-11" -> "Nov 2026" */
export const shortMonth = (ym: string) => `${MON[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
/** "2026-11" -> "Nov" (chart ticks; the chart's note gives the years) */
export const tickMonth = (ym: string) => MON[Number(ym.slice(5, 7)) - 1];
export function prevMonth(ym: string, back = 1) {
  const n = Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1 - back;
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`;
}

/** the price band with most restaurants, or -1 when none has a price */
export function busiestBand(pr: number[]) {
  let best = -1;
  pr.forEach((n, i) => {
    if (n > 0 && (best < 0 || n > pr[best])) best = i;
  });
  return best;
}

const CJK = /[㐀-鿿豈-﫿]/;
/** a feed sign "tc · en" split into its Chinese and English parts; either may be "" */
export function signParts(sign: string): [tc: string, en: string] {
  const parts = sign.split(" · ").map((s) => s.trim()).filter(Boolean);
  if (parts.length >= 2) return [parts[0], parts.slice(1).join(" · ")];
  if (!parts.length) return ["", ""];
  return CJK.test(parts[0]) ? [parts[0], ""] : ["", parts[0]];
}
export const brandName = (b: Pick<Brand, "en" | "tc" | "k">) => (b.tc && b.en ? `${b.tc} ${b.en}` : b.tc || b.en || b.k);

/** the units of an area as [lon, lat] points, for framing */
export const pointsOf = (us: Unit[]) => us.filter((u) => u.lon != null && u.lat != null).map((u) => [u.lon!, u.lat!] as [number, number]);

/** the 800 m ring and the station's centre, as an overlay */
export function ringOverlay(a: Area): GeoJSON.FeatureCollection | null {
  if (a.kind !== "st" || a.lon == null || a.lat == null) return null;
  return {
    type: "FeatureCollection",
    features: [
      { type: "Feature", properties: {}, geometry: circlePolygon(a.lon, a.lat, RING_M) },
      { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [a.lon, a.lat] } },
    ],
  };
}
/** the corners of a station's ring, so fitting frames the whole of it */
export function ringBounds(a: Area): [number, number][] {
  const dLat = RING_M / 111_320;
  const dLon = RING_M / (111_320 * Math.cos(((a.lat ?? 22.3) * Math.PI) / 180));
  return [
    [a.lon! - dLon, a.lat! - dLat],
    [a.lon! + dLon, a.lat! + dLat],
  ];
}

/**
 * A view that replaces another inside a tool slides in a short way on the house spring (and can be
 * redirected mid-way, because the spring starts from wherever it is); reduced motion cross-fades.
 */
export function useEnter<T extends HTMLElement>(key: string) {
  const ref = useRef<T>(null);
  const spring = useRef<Spring | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (prefersReducedMotion()) {
      crossFade(el);
      return;
    }
    const s = (spring.current ??= new Spring(1, { response: 0.36, restDelta: 0.002, restSpeed: 0.02 }));
    s.set(0);
    const off = s.subscribe((p) => {
      el.style.transform = p >= 1 ? "" : `translate3d(${(1 - p) * 18}px,0,0)`;
      el.style.opacity = String(Math.min(1, 0.35 + 0.65 * p));
    });
    s.to(1);
    return () => {
      off();
      s.stop();
      el.style.transform = "";
      el.style.opacity = "";
    };
  }, [key]);
  return ref;
}

/** brand lookups: by key, and each unit's branch spans (for naming the brand of a feed event) */
export function brandIndex(f: BrandsFile | null) {
  const byKey = new Map<string, Brand>();
  const atUnit = new Map<number, { k: string; from: string; to: string | null }[]>();
  for (const b of f?.brands ?? []) {
    byKey.set(b.k, b);
    for (const [id, from, to] of b.branches) {
      const list = atUnit.get(id);
      if (list) list.push({ k: b.k, from, to });
      else atUnit.set(id, [{ k: b.k, from, to }]);
    }
  }
  return { byKey, atUnit };
}
