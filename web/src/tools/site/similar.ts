import { loadOptional } from "../../data";
import type { Listing } from "../../listings/data";

// "Streets like this" (site.similar): the stretches pipeline/similar.py writes to similar/streets.json,
// the lookup from a spot to its stretch, and the shops for lease along a stretch. Similar means the
// records look alike; the file holds no score, and nothing here makes one.

/** the compared records, in the file's order (pipeline/similar.py KEYS) */
export type SimKey =
  | "fl" | "fe" | "fw" | "dens" | "r" | "cu:cct" | "cu:chi" | "cu:wes" | "cu:jpk" | "cu:noo" | "cu:ff" | "cu:caf"
  | "cu:asi" | "cu:bar" | "fs" | "cv" | "sm" | "ph" | "be" | "hh" | "life" | "rent" | "mtr" | "chain";

/** [name index, district code, lon, lat, length m, shopfronts, line offsets (x, y metres), values] */
type Row = [number, string, number, number, number, number, number[], (number | null)[]];
interface SimilarFile {
  generated: string;
  keys: SimKey[];
  names: [string, string][];
  s: Row[];
  /** per stretch: [stretch, alike key indices, differ key indices], nearest first */
  near: [number, number[], number[]][][];
}

export interface Stretch {
  id: number;
  en: string;
  tc: string;
  /** FEHD district code */
  d: string;
  lon: number;
  lat: number;
  m: number;
  /** shopfronts on it */
  n: number;
  /** its centre line, lon/lat */
  line: [number, number][];
  values: Partial<Record<SimKey, number | null>>;
}
export interface Match {
  to: Stretch;
  alike: SimKey[];
  differ: SimKey[];
}
export interface Similar {
  stretches: Stretch[];
  near: Match[][];
}

// the pipeline's local metres (footfall.py local())
const LAT0 = 22.35;
const MX = 111320 * Math.cos((LAT0 * Math.PI) / 180);
const MY = 110574;

let file: Promise<Similar | null> | null = null;
export function loadSimilar(): Promise<Similar | null> {
  return (file ??= loadOptional<SimilarFile>("similar/streets.json").then((f) => {
    if (!f) return null;
    const stretches = f.s.map(([ni, d, lon, lat, m, n, off, vals], id): Stretch => {
      const line: [number, number][] = [];
      for (let i = 0; i + 1 < off.length; i += 2) line.push([lon + off[i] / MX, lat + off[i + 1] / MY]);
      const values: Stretch["values"] = {};
      f.keys.forEach((k, j) => (values[k] = vals[j]));
      return { id, en: f.names[ni][0], tc: f.names[ni][1], d, lon, lat, m, n, line: line.length ? line : [[lon, lat]], values };
    });
    const near = f.near.map((row) =>
      row.map(([j, a, dd]) => ({ to: stretches[j], alike: a.map((k) => f.keys[k]), differ: dd.map((k) => f.keys[k]) })),
    );
    return { stretches, near };
  }));
}

/** metres from a point to a stretch's line (local flat metres; plenty for a few hundred metres) */
export function distToLine(line: [number, number][], lon: number, lat: number): number {
  const px = lon * MX;
  const py = lat * MY;
  if (line.length === 1) return Math.hypot(line[0][0] * MX - px, line[0][1] * MY - py);
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const ax = line[i - 1][0] * MX;
    const ay = line[i - 1][1] * MY;
    const bx = line[i][0] * MX;
    const by = line[i][1] * MY;
    const dx = bx - ax;
    const dy = by - ay;
    const L = dx * dx + dy * dy;
    const f = L > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)) : 0;
    best = Math.min(best, Math.hypot(ax + f * dx - px, ay + f * dy - py));
  }
  return best;
}

/** a spot belongs to the stretch whose line is nearest, within this many metres */
export const SPOT_M = 80;
/** `prefer`: a stretch just asked for ("Check this street"), kept when the spot is on it */
export function stretchAt(sim: Similar, lon: number, lat: number, prefer: number | null = null): Stretch | null {
  if (prefer != null) {
    const p = sim.stretches[prefer];
    if (p && distToLine(p.line, lon, lat) <= SPOT_M) return p;
  }
  let best: Stretch | null = null;
  let bestD = SPOT_M;
  for (const s of sim.stretches) {
    if (Math.abs(s.lat - lat) > 0.004 || Math.abs(s.lon - lon) > 0.004) continue; // about 400 m
    const d = distToLine(s.line, lon, lat);
    if (d <= bestD) [best, bestD] = [s, d];
  }
  return best;
}

/** listings within this many metres of a stretch's centre line: the pavement is about 10 m off it */
export const LEASE_M = 40;
export function leaseOn(items: Listing[], s: Stretch): Listing[] {
  const pad = 0.0006;
  const lons = s.line.map((p) => p[0]);
  const lats = s.line.map((p) => p[1]);
  const [w, e, so, n] = [Math.min(...lons) - pad, Math.max(...lons) + pad, Math.min(...lats) - pad, Math.max(...lats) + pad];
  return items.filter((l) => l.lon >= w && l.lon <= e && l.lat >= so && l.lat <= n && distToLine(s.line, l.lon, l.lat) <= LEASE_M);
}

export const MIX_KEYS: SimKey[] = ["r", "cu:cct", "cu:chi", "cu:wes", "cu:jpk", "cu:noo", "cu:ff", "cu:caf", "cu:asi", "cu:bar", "fs", "cv", "sm", "ph", "be", "hh"];
export const isCount = (k: SimKey) => k === "chain" || MIX_KEYS.includes(k);

/** the point halfway along a stretch's line: where "Check this street" puts the spot */
export function midPoint(line: [number, number][]): [number, number] {
  if (line.length === 1) return line[0];
  const seg = line.slice(1).map((p, i) => Math.hypot((p[0] - line[i][0]) * MX, (p[1] - line[i][1]) * MY));
  let half = seg.reduce((a, b) => a + b, 0) / 2;
  for (let i = 0; i < seg.length; i++) {
    if (half <= seg[i] && seg[i] > 0) {
      const f = half / seg[i];
      return [line[i][0] + (line[i + 1][0] - line[i][0]) * f, line[i][1] + (line[i + 1][1] - line[i][1]) * f];
    }
    half -= seg[i];
  }
  return line[line.length - 1];
}
