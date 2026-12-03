// Footfall data: the estimate of how busy each pavement is, written by pipeline/footfall.py into
// public/data/footfall/ (contract: docs/footfall-brief.md). The map and the tools import only from here.
//
// Levels are relative within an area (district): 1.0 is the median observed pavement of the same
// area. Areas are not on one scale, so never compare them with each other. Tiles carry levels ×100.

import { t, type Key } from "../i18n";

// ---- files ----------------------------------------------------------------------------------------

export type Period = "all" | "wd_lunch" | "wd_eve" | "we_pm";
export type FootSet = "detail" | "overview";

export interface FootMeta {
  generated: string; // ISO date
  thresholds: number[]; // [0.5, 0.8, 1.25, 2, 3]
  periods: ["wd_lunch", "wd_eve", "we_pm"];
  detail: { z: number; tiles: string[] }; // "x_y" keys that exist under z<z>/
  overview: { z: number; tiles: string[] };
  lines: number;
  km: number;
  areas: {
    id: string;
    en: string;
    tc: string;
    lines: number;
    km: number;
    checked: number; // share of length whose source includes street photos, 0..1
    agree100: number | null; // rank agreement on 100 m stretches from the model's validation
    scale: number; // the area's levels were divided by this (median of its observed pavements)
  }[];
}

export interface FootStreet {
  en: string;
  tc: string;
  area: string; // area id from meta.areas
  km: number;
  level: number; // length-weighted median over its lines
  lunch: number;
  eve: number;
  weekend: number;
  conf: 0 | 1 | 2;
  c: [number, number]; // lng, lat of the middle of the street
  b: [number, number, number, number]; // bbox w, s, e, n
}
export interface FootStreets {
  streets: FootStreet[];
}

/** unit id -> [level, lunch, eve, weekend, conf, checked 0|1, within300 (0..100), oppLevel | null, street | -1, snap metres] */
export type FootUnitRow = [number, number, number, number, number, number, number, number | null, number, number];
export interface FootUnits {
  units: Record<string, FootUnitRow>;
}

export interface FootArea {
  km: number;
  median: number;
  busyShare: number; // share of pavement length with class >= 3
  top: number[]; // up to 10 street indexes, busiest first
}
export interface FootAreas {
  areas: Record<string, FootArea>; // keys match data/areas.json ids
}

export interface FootTile {
  z: number;
  x: number;
  y: number;
  nLines: number;
  nPoints: number;
  first: Uint32Array;
  n: Uint16Array;
  conf: Uint8Array; // 0 low, 1 medium, 2 high
  flags: Uint8Array; // FLAG_CHECKED | FLAG_RAISED | FLAG_PARK
  level: Uint16Array; // ×100
  lunch: Uint16Array;
  eve: Uint16Array;
  weekend: Uint16Array;
  street: Uint32Array; // index into streets.json, NO_STREET if unnamed
  id: Uint32Array;
  opp: Uint32Array; // line id of the pavement across the same street, NO_LINE if none
  xy: Int16Array; // x, y pairs; 0..EXTENT across the tile, x east, y south
}

export const EXTENT = 16384;
export const NO_STREET = 0xffffffff;
export const NO_LINE = 0xffffffff;
export const FLAG_CHECKED = 1; // checked against street photos
export const FLAG_RAISED = 2; // off the ground: footbridge, subway, escalator, stairs, ramp
export const FLAG_PARK = 4; // park path

// ---- words ----------------------------------------------------------------------------------------

export const CLASS_KEYS: readonly Key[] = [
  "foot.class.0",
  "foot.class.1",
  "foot.class.2",
  "foot.class.3",
  "foot.class.4",
  "foot.class.5",
];
export const THRESHOLDS: readonly number[] = [0.5, 0.8, 1.25, 2, 3];

/** the class 0..5 of a level (1.0 = a typical pavement) */
export function classOf(level: number): 0 | 1 | 2 | 3 | 4 | 5 {
  let c = 0;
  while (c < THRESHOLDS.length && level >= THRESHOLDS[c]) c++;
  return c as 0 | 1 | 2 | 3 | 4 | 5;
}

/** "2.4×" / "2.4 倍", one decimal; "over 8×" / "8 倍以上" above 8 */
export function times(level: number): string {
  if (level > 8) return t("foot.timesOver", { x: "8" });
  return t("foot.times", { x: level.toFixed(1) });
}

/** a line's level (not ×100) for a period */
export function levelOf(tile: FootTile, line: number, period: Period = "all"): number {
  const a =
    period === "wd_lunch" ? tile.lunch : period === "wd_eve" ? tile.eve : period === "we_pm" ? tile.weekend : tile.level;
  return a[line] / 100;
}

// ---- loading --------------------------------------------------------------------------------------

const url = (p: string) => new URL(`data/footfall/${p}`, document.baseURI).href;

/** a cached request; a failure is dropped from the cache so it can be retried */
function cached<T>(cache: Map<string, Promise<T>>, key: string, make: () => Promise<T>): Promise<T> {
  let p = cache.get(key);
  if (!p) {
    p = make();
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}

const jsons = new Map<string, Promise<unknown>>();
function json<T>(p: string): Promise<T> {
  return cached(jsons, p, async () => {
    const r = await fetch(url(p));
    if (!r.ok) throw new Error(`Could not load footfall/${p} (${r.status})`); // i18n-ok: developer detail
    return r.json();
  }) as Promise<T>;
}

let meta: FootMeta | null = null;
let detailKeys: Set<string> | null = null;
let overviewKeys: Set<string> | null = null;
export function loadMeta(): Promise<FootMeta> {
  return json<FootMeta>("meta.json").then((m) => {
    if (meta !== m) {
      meta = m;
      detailKeys = new Set(m.detail.tiles);
      overviewKeys = new Set(m.overview.tiles);
    }
    return m;
  });
}
export const loadStreets = () => json<FootStreets>("streets.json");
export const loadUnits = () => json<FootUnits>("units.json");
export const loadAreas = () => json<FootAreas>("areas.json");

const MAGIC = 0x4646574f; // "OWFF"

/** decode one tile file (little-endian; layout in docs/footfall-brief.md) */
export function decodeTile(buf: ArrayBuffer): FootTile {
  const v = new DataView(buf);
  if (buf.byteLength < 24 || v.getUint32(0, true) !== MAGIC) throw new Error("Not a footfall tile"); // i18n-ok: developer detail
  const version = v.getUint16(4, true);
  if (version !== 1 && version !== 2) throw new Error(`Footfall tile version ${version} not supported`); // i18n-ok: developer detail
  const z = v.getUint16(6, true);
  const x = v.getUint32(8, true);
  const y = v.getUint32(12, true);
  const nLines = v.getUint32(16, true);
  const nPoints = v.getUint32(20, true);
  const tile: FootTile = {
    z, x, y, nLines, nPoints,
    first: new Uint32Array(nLines),
    n: new Uint16Array(nLines),
    conf: new Uint8Array(nLines),
    flags: new Uint8Array(nLines),
    level: new Uint16Array(nLines),
    lunch: new Uint16Array(nLines),
    eve: new Uint16Array(nLines),
    weekend: new Uint16Array(nLines),
    street: new Uint32Array(nLines),
    id: new Uint32Array(nLines),
    opp: new Uint32Array(nLines).fill(NO_LINE),
    xy: new Int16Array(nPoints * 2),
  };
  const rec = version === 1 ? 24 : 28; // version 2 adds opp
  let o = 24;
  for (let i = 0; i < nLines; i++, o += rec) {
    tile.first[i] = v.getUint32(o, true);
    tile.n[i] = v.getUint16(o + 4, true);
    tile.conf[i] = v.getUint8(o + 6);
    tile.flags[i] = v.getUint8(o + 7);
    tile.level[i] = v.getUint16(o + 8, true);
    tile.lunch[i] = v.getUint16(o + 10, true);
    tile.eve[i] = v.getUint16(o + 12, true);
    tile.weekend[i] = v.getUint16(o + 14, true);
    tile.street[i] = v.getUint32(o + 16, true);
    tile.id[i] = v.getUint32(o + 20, true);
    if (rec === 28) tile.opp[i] = v.getUint32(o + 24, true);
  }
  for (let i = 0; i < nPoints * 2; i++, o += 2) tile.xy[i] = v.getInt16(o, true);
  return tile;
}

function emptyTile(z: number, x: number, y: number): FootTile {
  return decodeTile(header(z, x, y));
}
function header(z: number, x: number, y: number): ArrayBuffer {
  const b = new ArrayBuffer(24);
  const v = new DataView(b);
  v.setUint32(0, MAGIC, true);
  v.setUint16(4, 2, true);
  v.setUint16(6, z, true);
  v.setUint32(8, x, true);
  v.setUint32(12, y, true);
  return b;
}

const tiles = new Map<string, Promise<FootTile>>();
/** one tile of a set ("x_y" key); a key with no file resolves to an empty tile. Cached. */
export function loadTile(set: FootSet, key: string): Promise<FootTile> {
  return cached(tiles, `${set}/${key}`, async () => {
    const m = await loadMeta();
    const z = m[set].z;
    const [x, y] = key.split("_").map(Number);
    if (!(set === "detail" ? detailKeys : overviewKeys)!.has(key)) return emptyTile(z, x, y);
    const r = await fetch(url(`z${z}/${key}.bin`));
    if (!r.ok) throw new Error(`Could not load footfall tile ${set} ${key} (${r.status})`); // i18n-ok: developer detail
    return decodeTile(await r.arrayBuffer());
  });
}

// ---- geometry -------------------------------------------------------------------------------------

const R = 6378137;
const worldX = (lng: number) => (lng + 180) / 360;
const worldY = (lat: number) => {
  const s = Math.sin((Math.max(-85.05, Math.min(85.05, lat)) * Math.PI) / 180);
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
};

/**
 * keys of the tiles of a set that exist and may hold lines drawn inside bounds [w, s, e, n].
 * A line lives in the tile of its first point and is not clipped, so the ring of neighbouring tiles
 * is included. Needs loadMeta() to have resolved; returns [] before that.
 */
export function tileKeysFor(set: FootSet, bounds: [number, number, number, number]): string[] {
  if (!meta) return [];
  const have = set === "detail" ? detailKeys! : overviewKeys!;
  const z = meta[set].z;
  const s = 2 ** z;
  const [w, south, e, north] = bounds;
  const x0 = Math.floor(worldX(w) * s) - 1;
  const x1 = Math.floor(worldX(e) * s) + 1;
  const y0 = Math.floor(worldY(north) * s) - 1;
  const y1 = Math.floor(worldY(south) * s) + 1;
  const out: string[] = [];
  for (let y = Math.max(0, y0); y <= Math.min(s - 1, y1); y++)
    for (let x = Math.max(0, x0); x <= Math.min(s - 1, x1); x++) {
      const k = `${x}_${y}`;
      if (have.has(k)) out.push(k);
    }
  return out;
}

/** lng, lat of a point of a tile */
export function lngLatOf(tile: FootTile, pointIndex: number): [number, number] {
  const s = 2 ** tile.z;
  const wx = (tile.x + tile.xy[pointIndex * 2] / EXTENT) / s;
  const wy = (tile.y + tile.xy[pointIndex * 2 + 1] / EXTENT) / s;
  const lng = wx * 360 - 180;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * wy))) * 180) / Math.PI;
  return [lng, lat];
}

export interface FootHit {
  tile: FootTile;
  line: number;
  metres: number;
  at: [number, number]; // the nearest point on the line, lng, lat
}

/** detail tiles around a point within `radius` metres */
async function tilesAround(lng: number, lat: number, radius: number): Promise<FootTile[]> {
  await loadMeta();
  const dLat = radius / 111_320;
  const dLng = radius / (111_320 * Math.cos((lat * Math.PI) / 180));
  const keys = tileKeysFor("detail", [lng - dLng, lat - dLat, lng + dLng, lat + dLat]);
  return Promise.all(keys.map((k) => loadTile("detail", k)));
}

/** visit each segment of each line in the tiles, measured in metres from (lng, lat) */
function eachSegment(
  tiles: FootTile[],
  lng: number,
  lat: number,
  visit: (tile: FootTile, line: number, metres: number, gx: number, gy: number) => void,
) {
  if (!tiles.length) return;
  const z = tiles[0].z;
  const units = EXTENT * 2 ** z; // tile units across the world
  const perUnit = (2 * Math.PI * R * Math.cos((lat * Math.PI) / 180)) / units; // metres per unit here
  const qx = worldX(lng) * units;
  const qy = worldY(lat) * units;
  for (const tile of tiles) {
    const ox = tile.x * EXTENT - qx;
    const oy = tile.y * EXTENT - qy;
    for (let l = 0; l < tile.nLines; l++) {
      const f = tile.first[l];
      let best = Infinity;
      let bx = 0;
      let by = 0;
      let ax = ox + tile.xy[f * 2];
      let ay = oy + tile.xy[f * 2 + 1];
      for (let p = f + 1; p < f + tile.n[l]; p++) {
        const cx = ox + tile.xy[p * 2];
        const cy = oy + tile.xy[p * 2 + 1];
        const dx = cx - ax;
        const dy = cy - ay;
        const len = dx * dx + dy * dy;
        const u = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
        const px = ax + u * dx;
        const py = ay + u * dy;
        const d = px * px + py * py;
        if (d < best) {
          best = d;
          bx = px;
          by = py;
        }
        ax = cx;
        ay = cy;
      }
      visit(tile, l, Math.sqrt(best) * perUnit, (bx + qx) / units, (by + qy) / units);
    }
  }
}

const fromWorld = (wx: number, wy: number): [number, number] => [
  wx * 360 - 180,
  (Math.atan(Math.sinh(Math.PI * (1 - 2 * wy))) * 180) / Math.PI,
];

/** nearest drawn pavement to a point, loading the detail tiles it needs; null beyond `within` metres */
export async function nearest(lng: number, lat: number, within = 40): Promise<FootHit | null> {
  const ts = await tilesAround(lng, lat, within);
  let hit: FootHit | null = null;
  let gx = 0;
  let gy = 0;
  eachSegment(ts, lng, lat, (tile, line, metres, x, y) => {
    if (metres <= within && (!hit || metres < hit.metres || (metres === hit.metres && tile.id[line] < hit.tile.id[hit.line]))) {
      hit = { tile, line, metres, at: [0, 0] };
      gx = x;
      gy = y;
    }
  });
  if (hit) (hit as FootHit).at = fromWorld(gx, gy);
  return hit;
}

/** every line with any part within `radius` metres: for "within 300 m" lists and highlights */
export async function around(lng: number, lat: number, radius: number): Promise<{ tile: FootTile; line: number }[]> {
  const ts = await tilesAround(lng, lat, radius);
  const out: { tile: FootTile; line: number }[] = [];
  eachSegment(ts, lng, lat, (tile, line, metres) => {
    if (metres <= radius) out.push({ tile, line });
  });
  return out;
}
