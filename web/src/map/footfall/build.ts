import type { FootTile } from "../../footfall/data";

// the same as in footfall/data.ts; repeated here so the mesh worker needs nothing from the interface
const EXTENT = 16384;
const NO_STREET = 0xffffffff;

// One tile's lines as vertex arrays, built once when the tile arrives (no per-frame work), and a small
// grid over its segments for hit-testing under the pointer.

/** floats per vertex: pos.xy, miter normal.xy, dist (m), id, street */
export const FLOATS = 7;

export interface TileMesh {
  floats: Float32Array; // FLOATS per vertex
  levels: Uint16Array; // 4 per vertex: all, lunch, eve, weekend (x100)
  bits: Uint8Array; // 4 per vertex: conf, flags, side, 0
  hl: Uint8Array; // 1 per vertex: lit by a tool
  index: Uint32Array;
  /** first vertex of each line (it has 2 n of them), to relight a line's vertices */
  vfirst: Uint32Array;
  vertices: number;
  /**
   * The tile cut into CHUNKS x CHUNKS squares by each line's first point, each with its run of the
   * index and the box its points cover (tile units), so a street view draws only what is near it.
   */
  chunks: { start: number; count: number; box: [number, number, number, number] }[];
}

export const CHUNKS = 8;

const WORLD = 40075016.686; // metres round the equator

/** metres per tile unit at a tile's middle */
export function metresPerUnit(t: FootTile) {
  const n = Math.PI - (2 * Math.PI * (t.y + 0.5)) / 2 ** t.z;
  const lat = Math.atan(Math.sinh(n));
  return (WORLD * Math.cos(lat)) / 2 ** t.z / EXTENT;
}

export function buildMesh(t: FootTile): TileMesh {
  let nv = 0;
  let ni = 0;
  for (let l = 0; l < t.nLines; l++) {
    nv += t.n[l] * 2;
    ni += (t.n[l] - 1) * 6;
  }
  const floats = new Float32Array(nv * FLOATS);
  const levels = new Uint16Array(nv * 4);
  const bits = new Uint8Array(nv * 4);
  const hl = new Uint8Array(nv);
  const index = new Uint32Array(ni);
  const vfirst = new Uint32Array(t.nLines);
  const mpu = metresPerUnit(t);
  const xy = t.xy;
  // lines in chunk order (a counting sort on the chunk of the first point)
  const chunkOf = new Uint16Array(t.nLines);
  const counts = new Uint32Array(CHUNKS * CHUNKS + 1);
  const cell = (v: number) => Math.max(0, Math.min(CHUNKS - 1, Math.floor((v / EXTENT) * CHUNKS)));
  for (let l = 0; l < t.nLines; l++) {
    const p = t.first[l];
    chunkOf[l] = cell(xy[p * 2 + 1]) * CHUNKS + cell(xy[p * 2]);
    counts[chunkOf[l] + 1]++;
  }
  for (let c = 1; c <= CHUNKS * CHUNKS; c++) counts[c] += counts[c - 1];
  const order = new Uint32Array(t.nLines);
  const fill = counts.slice(0, CHUNKS * CHUNKS);
  for (let l = 0; l < t.nLines; l++) order[fill[chunkOf[l]]++] = l;
  const chunks: TileMesh["chunks"] = [];
  let chunk = -1;
  let v = 0;
  let ix = 0;
  for (let k = 0; k < t.nLines; k++) {
    const l = order[k];
    if (chunkOf[l] !== chunk) {
      chunk = chunkOf[l];
      chunks.push({ start: ix, count: 0, box: [Infinity, Infinity, -Infinity, -Infinity] });
    }
    const box = chunks[chunks.length - 1].box;
    vfirst[l] = v;
    const f = t.first[l];
    const n = t.n[l];
    const id = t.id[l];
    const street = t.street[l] === NO_STREET ? -1 : t.street[l];
    let dist = 0;
    for (let i = 0; i < n; i++) {
      const p = f + i;
      const x = xy[p * 2];
      const y = xy[p * 2 + 1];
      if (x < box[0]) box[0] = x;
      if (y < box[1]) box[1] = y;
      if (x > box[2]) box[2] = x;
      if (y > box[3]) box[3] = y;
      // unit directions of the segment in and the segment out
      let ix0 = 0, iy0 = 0, ox = 0, oy = 0;
      if (i > 0) {
        const dx = x - xy[(p - 1) * 2], dy = y - xy[(p - 1) * 2 + 1];
        const len = Math.hypot(dx, dy);
        if (len > 0) { ix0 = dx / len; iy0 = dy / len; }
        dist += len * mpu;
      }
      if (i < n - 1) {
        const dx = xy[(p + 1) * 2] - x, dy = xy[(p + 1) * 2 + 1] - y;
        const len = Math.hypot(dx, dy);
        if (len > 0) { ox = dx / len; oy = dy / len; }
      }
      if (!ix0 && !iy0) { ix0 = ox; iy0 = oy; }
      if (!ox && !oy) { ox = ix0; oy = iy0; }
      // the miter: the normal of the mean direction, lengthened so the strip keeps its width; a
      // very sharp turn keeps the incoming normal instead of a spike
      let nx = -(iy0 + oy), ny = ix0 + ox;
      const nl = Math.hypot(nx, ny);
      const cos = ix0 * ox + iy0 * oy;
      if (nl < 1e-6 || cos < -0.6) { nx = -iy0; ny = ix0; }
      else {
        nx /= nl; ny /= nl;
        const k = Math.min(2.5, 1 / Math.max(0.4, nx * -iy0 + ny * ix0));
        nx *= k; ny *= k;
      }
      for (let s = 0; s < 2; s++) {
        const o = v * FLOATS;
        floats[o] = x;
        floats[o + 1] = y;
        floats[o + 2] = nx;
        floats[o + 3] = ny;
        floats[o + 4] = dist;
        floats[o + 5] = id;
        floats[o + 6] = street;
        levels[v * 4] = t.level[l];
        levels[v * 4 + 1] = t.lunch[l];
        levels[v * 4 + 2] = t.eve[l];
        levels[v * 4 + 3] = t.weekend[l];
        bits[v * 4] = t.conf[l];
        bits[v * 4 + 1] = t.flags[l];
        bits[v * 4 + 2] = s;
        v++;
      }
      if (i < n - 1) {
        const a = v - 2;
        index[ix++] = a;
        index[ix++] = a + 1;
        index[ix++] = a + 2;
        index[ix++] = a + 1;
        index[ix++] = a + 3;
        index[ix++] = a + 2;
      }
    }
  }
  for (let c = 0; c < chunks.length; c++) chunks[c].count = (c + 1 < chunks.length ? chunks[c + 1].start : ix) - chunks[c].start;
  return { floats, levels, bits, hl, index, vfirst, vertices: v, chunks };
}

// ---- hit grid ----------------------------------------------------------------------------------------

const CELLS = 32;
const CELL = EXTENT / CELLS;

export interface HitGrid {
  /** per cell, the segments (as point indexes of their first point) that cross it */
  cells: Uint32Array[];
  /** point index -> line */
  lineOf: Uint32Array;
}

const cellOf = (v: number) => Math.max(0, Math.min(CELLS - 1, Math.floor(v / CELL)));

export function buildGrid(t: FootTile): HitGrid {
  const lists: number[][] = Array.from({ length: CELLS * CELLS }, () => []);
  const lineOf = new Uint32Array(t.nPoints);
  for (let l = 0; l < t.nLines; l++) {
    const f = t.first[l];
    for (let p = f; p < f + t.n[l]; p++) lineOf[p] = l;
    for (let p = f; p < f + t.n[l] - 1; p++) {
      const x0 = t.xy[p * 2], y0 = t.xy[p * 2 + 1], x1 = t.xy[p * 2 + 2], y1 = t.xy[p * 2 + 3];
      const cx0 = cellOf(Math.min(x0, x1)), cx1 = cellOf(Math.max(x0, x1));
      const cy0 = cellOf(Math.min(y0, y1)), cy1 = cellOf(Math.max(y0, y1));
      for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) lists[cy * CELLS + cx].push(p);
    }
  }
  return { cells: lists.map((a) => Uint32Array.from(a)), lineOf };
}

export interface GridHit {
  line: number;
  /** squared distance in tile units */
  d2: number;
  /** nearest point on the line, tile units */
  x: number;
  y: number;
  /** the segment's direction, unit vector */
  dx: number;
  dy: number;
}

/** the nearest segment to (x, y) within r tile units, or null */
export function queryGrid(t: FootTile, g: HitGrid, x: number, y: number, r: number, accept?: (line: number) => boolean): GridHit | null {
  // a line may reach past its tile: points outside fall to the edge cells, which hold them
  if (x < -EXTENT || y < -EXTENT || x > EXTENT * 2 || y > EXTENT * 2) return null;
  const cx0 = cellOf(x - r), cx1 = cellOf(x + r), cy0 = cellOf(y - r), cy1 = cellOf(y + r);
  let best: GridHit | null = null;
  const r2 = r * r;
  for (let cy = cy0; cy <= cy1; cy++)
    for (let cx = cx0; cx <= cx1; cx++) {
      const list = g.cells[cy * CELLS + cx];
      for (let k = 0; k < list.length; k++) {
        const p = list[k];
        const line = g.lineOf[p];
        if (accept && !accept(line)) continue;
        const ax = t.xy[p * 2], ay = t.xy[p * 2 + 1];
        const dx = t.xy[p * 2 + 2] - ax, dy = t.xy[p * 2 + 3] - ay;
        const len = dx * dx + dy * dy;
        const u = len ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len)) : 0;
        const px = ax + u * dx, py = ay + u * dy;
        const d2 = (px - x) * (px - x) + (py - y) * (py - y);
        if (d2 <= r2 && (!best || d2 < best.d2)) {
          const l = Math.sqrt(len) || 1;
          best = { line, d2, x: px, y: py, dx: dx / l, dy: dy / l };
        }
      }
    }
  return best;
}
