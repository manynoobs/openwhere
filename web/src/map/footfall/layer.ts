import maplibregl, { type CustomLayerInterface, type CustomRenderMethodInput, type Map as MLMap } from "maplibre-gl";
import { EXTENT, NO_LINE, loadMeta, loadTile, tileKeysFor, type FootMeta, type FootSet, type FootTile, type Period } from "../../footfall/data";
import { gone, reducedMotion, slow } from "../motion";
import { buildGrid, buildMesh, FLOATS, metresPerUnit, queryGrid, type HitGrid, type TileMesh } from "./build";
import { CLASS_LEVEL, CORE, GLOW, LIGHT, SHINE } from "./ramp";
import { FRAG, VERT } from "./shaders";

// The footfall layer: every pavement lit by its estimate, with beads of light moving along it.
//
// A MapLibre custom layer drawing straight into the map's WebGL2 context. Tiles of the overview set
// (busy lines across the whole city) draw at city zoom; the detail set fades in from about zoom 13.5.
// Tiles load for the view, are kept in a small cache, and become vertex buffers once. Every frame sets
// a handful of uniforms per tile and draws: the motion (beads, ignition, period cross-fade) is all in
// the shaders. Frames are requested only while the mode is on, the tab is visible and something moves.

export const FOOT_LAYER = "footfall";

const DETAIL_FROM = 12.9; // start loading the detail set
const DETAIL_IN: [number, number] = [13.1, 13.9]; // detail fades in over these zooms
const OVERVIEW_OUT: [number, number] = [13.4, 14.2];
const CACHE = 24; // detail tiles kept (buffers and all); a z13 tile is a few km across
const IGNITE_MS = 900;
const FADE_MS = 380;
const PERIOD_MS = 400;
const TILE_IN_MS = 320;

const SEL: Record<Period, [number, number, number, number]> = {
  all: [1, 0, 0, 0],
  wd_lunch: [0, 1, 0, 0],
  wd_eve: [0, 0, 1, 0],
  we_pm: [0, 0, 0, 1],
};

const easeOut = (k: number) => 1 - Math.pow(1 - k, 3);
const easeInOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const smooth = (a: number, b: number, x: number) => {
  const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

interface Gpu {
  vao: WebGLVertexArrayObject;
  bufs: WebGLBuffer[];
  hlBuf: WebGLBuffer;
  count: number;
  gen: number;
}
interface Entry {
  set: FootSet;
  key: string;
  tile: FootTile;
  /** built the first time the tile is drawn */
  mesh: TileMesh | null;
  /** the box its points cover, tile units */
  box: [number, number, number, number];
  grid: HitGrid | null;
  gpu: Gpu | null;
  /** when the tile was first drawn, for its fade-in */
  born: number;
  used: number;
  /** its highlight buffer needs writing */
  hlDirty: boolean;
}

/** a pavement found under the pointer */
export interface FootPick {
  set: FootSet;
  key: string;
  tile: FootTile;
  line: number;
  /** the nearest point on the line */
  at: [number, number];
  /** the segment's direction there, in tile units (x east, y south) */
  dir: [number, number];
}

type Uniforms = Record<string, WebGLUniformLocation | null>;

export class FootfallLayer implements CustomLayerInterface {
  id = FOOT_LAYER;
  type = "custom" as const;
  renderingMode = "2d" as const;

  private map: MLMap | null = null;
  private prog: WebGLProgram | null = null;
  private u: Uniforms = {};
  /** bumps on context loss, so every buffer made before is rebuilt */
  private gen = 0;
  private entries = new Map<string, Entry>();
  private meta: FootMeta | null = null;
  private wanted = new Set<string>(); // detail keys for the view
  private loading = new Set<string>();
  private t0 = performance.now();
  private mat = new Float32Array(16);

  // mode
  private on = false;
  private fadeFrom = 0;
  private fadeTo = 0;
  private fadeAt = 0;
  private fadeMs = FADE_MS;
  private igniteAt = -1;
  /** when the ignition was asked for: it holds (for a moment at most) until there is light to show */
  private igniteAsked = 0;
  private igniteC: [number, number] = [0, 0];
  // period
  private selA = SEL.all;
  private selB = SEL.all;
  private mixAt = -1;
  // focus
  private hover: { key: string; id: number } | null = null;
  private sel: { key: string; id: number } | null = null;
  private street = -1;
  private lit: Set<number> | null = null;
  private visible = !document.hidden;
  /** something is easing until then (reduced motion still needs frames for its cross-fades) */
  private busyUntil = 0;
  private onVis = () => {
    this.visible = !document.hidden;
    if (this.visible) this.kick();
  };
  private onLost = () => {
    // the context is gone with everything in it: forget it all, rebuild when it is back
    this.gen++;
    this.prog = null;
    for (const e of this.entries.values()) e.gpu = null;
  };
  private onRestored = () => this.kick();
  private onMove = () => this.refresh();
  private refreshTimer = 0;

  /** a centre for the ignition (CSS px), from the open part of the map */
  constructor(private centre: () => [number, number]) {}

  onAdd(map: MLMap) {
    this.map = map;
    document.addEventListener("visibilitychange", this.onVis);
    map.on("webglcontextlost", this.onLost);
    map.on("webglcontextrestored", this.onRestored);
    map.on("move", this.onMove);
    map.on("moveend", this.onMove);
    loadMeta()
      .then((m) => {
        if (!this.map || gone(map)) return;
        this.meta = m;
        // the overview is small (the whole city in well under a megabyte): load all of it
        for (const k of m.overview.tiles) this.load("overview", k);
        this.refresh();
      })
      .catch(() => {});
  }

  onRemove(map: MLMap, gl: WebGLRenderingContext | WebGL2RenderingContext) {
    document.removeEventListener("visibilitychange", this.onVis);
    map.off("webglcontextlost", this.onLost);
    map.off("webglcontextrestored", this.onRestored);
    map.off("move", this.onMove);
    map.off("moveend", this.onMove);
    window.clearTimeout(this.refreshTimer);
    const g = gl as WebGL2RenderingContext;
    if (!g.isContextLost()) {
      for (const e of this.entries.values()) this.free(g, e);
      if (this.prog) g.deleteProgram(this.prog);
    }
    this.prog = null;
    this.map = null;
    this.worker?.terminate();
    this.worker = undefined;
  }

  // ---- state from the interface ---------------------------------------------------------------------

  isOn() {
    return this.on;
  }

  /** turn the light on (igniting from the middle of the view) or off (fading) */
  setOn(on: boolean) {
    if (on === this.on) return;
    const now = performance.now();
    const cur = this.opacity(now);
    this.on = on;
    this.fadeFrom = cur;
    this.fadeTo = on ? 1 : 0;
    this.fadeAt = now;
    const still = reducedMotion();
    if (on) {
      if (!still && cur < 0.05) {
        // the network lights up outward from the middle of the open map; the fade is the ignition
        this.igniteAt = now;
        this.igniteAsked = now;
        this.igniteC = this.centre();
        this.fadeFrom = 1;
        this.fadeMs = 1;
      } else {
        this.igniteAt = -1;
        this.fadeMs = still ? 260 : FADE_MS;
      }
      this.refresh();
    } else {
      this.fadeMs = still ? 220 : FADE_MS;
      this.hover = null;
      this.sel = null;
    }
    this.busy(IGNITE_MS + FADE_MS);
  }

  /** the period on the map; cross-fades from whatever is showing, even mid-fade */
  setPeriod(p: Period) {
    const now = performance.now();
    const m = this.mixNow(now);
    const target = SEL[p];
    if (m >= 1 && sameSel(this.selB, target)) return;
    this.selA = this.selA.map((a, i) => a + (this.selB[i] - a) * m) as typeof this.selA;
    this.selB = target;
    this.mixAt = now;
    if (!this.on) this.mixAt = now - PERIOD_MS * slow(); // nothing to see: jump
    this.busy(PERIOD_MS);
  }

  setHover(p: FootPick | null) {
    const next = p ? { key: `${p.set}/${p.key}`, id: p.tile.id[p.line] } : null;
    if (next?.key === this.hover?.key && next?.id === this.hover?.id) return;
    this.hover = next;
    this.kick();
  }

  setSelected(p: FootPick | null) {
    this.sel = p ? { key: `${p.set}/${p.key}`, id: p.tile.id[p.line] } : null;
    this.kick();
  }

  /** light one street (streets.json index); -1 clears */
  setStreet(i: number) {
    this.street = i;
    this.kick();
  }

  /** light a set of lines by id, the rest stepping back; null clears */
  setLit(ids: Iterable<number> | null) {
    this.lit = ids ? new Set(ids) : null;
    for (const e of this.entries.values()) e.hlDirty = true;
    this.kick();
  }

  // ---- hit-testing --------------------------------------------------------------------------------

  /** the pavement nearest a screen point (CSS px) within `px` pixels, from the set on show */
  pick(x: number, y: number, px: number): FootPick | null {
    const map = this.map;
    if (!map || !this.on) return null;
    const zoom = map.getZoom();
    const set: FootSet = zoom >= (DETAIL_IN[0] + DETAIL_IN[1]) / 2 && this.detailReady() > 0.5 ? "detail" : "overview";
    const ll = map.unproject([x, y]);
    const mc = maplibregl.MercatorCoordinate.fromLngLat(ll);
    let best: { e: Entry; h: NonNullable<ReturnType<typeof queryGrid>> } | null = null;
    for (const e of this.entries.values()) {
      if (e.set !== set || (set === "detail" && !this.wanted.has(e.key)) || !e.tile.nLines) continue;
      const s = 2 ** e.tile.z;
      const tx = (mc.x * s - e.tile.x) * EXTENT;
      const ty = (mc.y * s - e.tile.y) * EXTENT;
      const r = px * this.upp(e.tile.z, zoom);
      if (tx < -r - EXTENT || ty < -r - EXTENT || tx > EXTENT * 2 + r || ty > EXTENT * 2 + r) continue;
      e.grid ??= buildGrid(e.tile);
      const h = queryGrid(e.tile, e.grid, tx, ty, r);
      // compare across tiles of one set (one zoom): squared tile units are comparable
      if (h && (!best || h.d2 < best.h.d2)) best = { e, h };
    }
    if (!best) return null;
    const { e, h } = best;
    return { set: e.set, key: e.key, tile: e.tile, line: h.line, at: this.lngLat(e.tile, h.x, h.y), dir: [h.dx, h.dy] };
  }

  /**
   * The pavement across the street from a picked one: the line the tile names as its other side
   * (`opp`, from the model's opposite segments), at its point nearest the pick. Null when there is
   * none or its tile is not loaded.
   */
  opposite(p: FootPick): FootPick | null {
    const id = p.tile.opp[p.line];
    if (id === NO_LINE) return null;
    const mc = maplibregl.MercatorCoordinate.fromLngLat(p.at);
    for (const o of this.entries.values()) {
      if (o.set !== p.set || !o.tile.nLines) continue;
      const line = o.tile.id.indexOf(id);
      if (line < 0) continue;
      const s = 2 ** o.tile.z;
      const tx = (mc.x * s - o.tile.x) * EXTENT;
      const ty = (mc.y * s - o.tile.y) * EXTENT;
      o.grid ??= buildGrid(o.tile);
      const h = queryGrid(o.tile, o.grid, tx, ty, 300 / metresPerUnit(o.tile), (l) => l === line);
      if (h) return { set: o.set, key: o.key, tile: o.tile, line, at: this.lngLat(o.tile, h.x, h.y), dir: [h.dx, h.dy] };
      const f = o.tile.first[line];
      const [x0, y0, x1, y1] = [o.tile.xy[f * 2], o.tile.xy[f * 2 + 1], o.tile.xy[f * 2 + 2], o.tile.xy[f * 2 + 3]];
      const len = Math.hypot(x1 - x0, y1 - y0) || 1;
      return { set: o.set, key: o.key, tile: o.tile, line, at: this.lngLat(o.tile, x0, y0), dir: [(x1 - x0) / len, (y1 - y0) / len] };
    }
    return null;
  }

  // ---- loading ------------------------------------------------------------------------------------

  /** work out the detail tiles for the view (throttled while the map moves) */
  refresh() {
    if (this.refreshTimer) return;
    this.refreshTimer = window.setTimeout(() => {
      this.refreshTimer = 0;
      const map = this.map;
      if (!map || gone(map) || !this.meta || !this.on) return;
      const zoom = map.getZoom();
      this.wanted.clear();
      if (zoom < DETAIL_FROM) return;
      const b = map.getBounds();
      for (const k of tileKeysFor("detail", [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()])) {
        this.wanted.add(k);
        const e = this.entries.get(`detail/${k}`);
        if (e) e.used = performance.now();
        else this.load("detail", k);
      }
      this.evict();
      this.kick();
    }, 120);
  }

  private load(set: FootSet, key: string) {
    const id = `${set}/${key}`;
    if (this.loading.has(id) || this.entries.has(id)) return;
    this.loading.add(id);
    loadTile(set, key)
      .then((tile) => {
        this.loading.delete(id);
        const map = this.map;
        if (!map || gone(map)) return;
        if (set === "detail" && !this.wanted.has(key)) return; // the view moved on
        this.entries.set(id, { set, key, tile, mesh: null, box: boxOf(tile), grid: null, gpu: null, born: 0, used: performance.now(), hlDirty: !!this.lit });
        this.requestMesh(id, tile);
        this.kick();
      })
      .catch(() => this.loading.delete(id));
  }

  /** vertex arrays are built in a worker; without one (or if it fails) they are built when first drawn */
  private worker: Worker | null | undefined;
  private requestMesh(id: string, tile: FootTile) {
    if (this.worker === undefined) {
      try {
        this.worker = new Worker(new URL("./mesh.worker.ts", import.meta.url), { type: "module" });
        this.worker.onmessage = (ev: MessageEvent<{ id: string; mesh: TileMesh }>) => {
          const e = this.entries.get(ev.data.id);
          if (!e || e.mesh) return;
          e.mesh = ev.data.mesh;
          e.hlDirty = !!this.lit;
          this.kick();
        };
        this.worker.onerror = () => {
          this.worker?.terminate();
          this.worker = null;
        };
      } catch {
        this.worker = null;
      }
    }
    this.worker?.postMessage({ id, tile });
  }

  private evict() {
    const detail = [...this.entries.values()].filter((e) => e.set === "detail" && !this.wanted.has(e.key));
    const extra = detail.length + this.wanted.size - CACHE;
    if (extra <= 0) return;
    detail.sort((a, b) => a.used - b.used);
    const gl = this.glOf();
    for (const e of detail.slice(0, extra)) {
      if (gl) this.free(gl, e);
      this.entries.delete(`${e.set}/${e.key}`);
    }
  }

  private glOf(): WebGL2RenderingContext | null {
    const m = this.map as unknown as { painter?: { context?: { gl?: WebGL2RenderingContext } } } | null;
    const gl = m?.painter?.context?.gl ?? null;
    return gl && !gl.isContextLost() ? gl : null;
  }

  private free(gl: WebGL2RenderingContext, e: Entry) {
    if (!e.gpu || e.gpu.gen !== this.gen) return void (e.gpu = null);
    gl.deleteVertexArray(e.gpu.vao);
    for (const b of e.gpu.bufs) gl.deleteBuffer(b);
    e.gpu = null;
  }

  // ---- drawing ------------------------------------------------------------------------------------

  private kick() {
    const map = this.map;
    if (map && !gone(map)) map.triggerRepaint();
  }

  private busy(ms: number) {
    this.busyUntil = Math.max(this.busyUntil, performance.now() + ms * slow() + 50);
    this.kick();
  }

  private opacity(now: number) {
    const k = Math.min(1, (now - this.fadeAt) / (this.fadeMs * slow()));
    return this.fadeFrom + (this.fadeTo - this.fadeFrom) * easeInOut(Math.max(0, k));
  }

  private mixNow(now: number) {
    if (this.mixAt < 0) return 1;
    return easeInOut(Math.min(1, (now - this.mixAt) / (PERIOD_MS * slow())));
  }

  private upp(tz: number, zoom: number) {
    return (EXTENT * 2 ** tz) / (512 * 2 ** zoom);
  }

  private lngLat(t: FootTile, x: number, y: number): [number, number] {
    const s = 2 ** t.z;
    const ll = new maplibregl.MercatorCoordinate((t.x + x / EXTENT) / s, (t.y + y / EXTENT) / s).toLngLat();
    return [ll.lng, ll.lat];
  }

  /** share of the view's detail tiles that are ready to draw */
  private detailReady() {
    const map = this.map;
    if (!map || !this.wanted.size) return 0;
    const b = map.getBounds();
    const nw = maplibregl.MercatorCoordinate.fromLngLat([b.getWest(), b.getNorth()]);
    const se = maplibregl.MercatorCoordinate.fromLngLat([b.getEast(), b.getSouth()]);
    let need = 0;
    let n = 0;
    for (const k of this.wanted) {
      const e = this.entries.get(`detail/${k}`);
      if (!e) {
        need++; // still loading: it may be in view
        continue;
      }
      const s = 2 ** e.tile.z;
      const [x0, y0, x1, y1] = e.box;
      const inView = e.tile.nLines > 0 && x0 <= (se.x * s - e.tile.x) * EXTENT && x1 >= (nw.x * s - e.tile.x) * EXTENT && y0 <= (se.y * s - e.tile.y) * EXTENT && y1 >= (nw.y * s - e.tile.y) * EXTENT;
      if (!inView) continue;
      need++;
      if (e.gpu && e.gpu.gen === this.gen) n++;
    }
    return need ? n / need : 1;
  }


  private init(gl: WebGL2RenderingContext): boolean {
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        if (import.meta.env.DEV) console.error(gl.getShaderInfoLog(s));
        return null;
      }
      return s;
    };
    const vs = sh(gl.VERTEX_SHADER, VERT);
    const fs = sh(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return false;
    const p = gl.createProgram()!;
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      if (import.meta.env.DEV) console.error(gl.getProgramInfoLog(p));
      return false;
    }
    this.prog = p;
    const names = [
      "u_matrix", "u_upp", "u_zoom", "u_selA", "u_selB", "u_mix", "u_stops", "u_light", "u_shine", "u_core", "u_glow",
      "u_hover", "u_sel", "u_street", "u_hlOn", "u_time", "u_mppA", "u_frac", "u_beads", "u_opacity", "u_dpr",
      "u_igC", "u_igR", "u_igBand", "u_igFlash",
    ];
    this.u = Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(p, n)]));
    // the ramp never changes: set once
    gl.useProgram(p);
    gl.uniform1fv(this.u.u_stops, CLASS_LEVEL.map((l) => Math.log2(l)));
    gl.uniform3fv(this.u.u_light, LIGHT.flat());
    gl.uniform1fv(this.u.u_shine, [...SHINE]);
    gl.uniform1fv(this.u.u_core, [...CORE]);
    gl.uniform1fv(this.u.u_glow, [...GLOW]);
    return true;
  }

  private upload(gl: WebGL2RenderingContext, e: Entry) {
    const m = (e.mesh ??= buildMesh(e.tile));
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const fb = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, fb);
    gl.bufferData(gl.ARRAY_BUFFER, m.floats, gl.STATIC_DRAW);
    const stride = FLOATS * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 8);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 16);
    const lb = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, lb);
    gl.bufferData(gl.ARRAY_BUFFER, m.levels, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.UNSIGNED_SHORT, false, 8, 0);
    const bb = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, bb);
    gl.bufferData(gl.ARRAY_BUFFER, m.bits, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 4, gl.UNSIGNED_BYTE, false, 4, 0);
    const hb = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, hb);
    this.fillLit(e);
    gl.bufferData(gl.ARRAY_BUFFER, m.hl, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(5);
    gl.vertexAttribPointer(5, 1, gl.UNSIGNED_BYTE, true, 1, 0);
    const ib = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.index, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    e.gpu = { vao, bufs: [fb, lb, bb, hb, ib], hlBuf: hb, count: m.index.length, gen: this.gen };
    e.hlDirty = false;
    if (!e.born) e.born = performance.now();
  }

  private fillLit(e: Entry) {
    if (!e.mesh) return;
    const { hl, vfirst } = e.mesh;
    hl.fill(0);
    if (!this.lit) return;
    for (let l = 0; l < e.tile.nLines; l++) if (this.lit.has(e.tile.id[l])) hl.fill(255, vfirst[l], vfirst[l] + 2 * e.tile.n[l]);
  }

  render(glIn: WebGLRenderingContext | WebGL2RenderingContext, o: CustomRenderMethodInput) {
    const map = this.map;
    if (!map || gone(map)) return;
    const gl = glIn as WebGL2RenderingContext;
    if (gl.isContextLost() || typeof gl.bindVertexArray !== "function") return;
    const now = performance.now();
    const opacity = this.opacity(now);
    if (opacity <= 0.001 && !this.on) return;
    if (!this.prog && !this.init(gl)) return;
    const prog = this.prog!;
    const u = this.u;
    const zoom = map.getZoom();
    const still = reducedMotion();

    gl.useProgram(prog);
    gl.enable(gl.BLEND);
    // premultiplied light over the ground: the core covers a little, the glow only adds
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.CULL_FACE);

    const dpr = map.getPixelRatio();
    const canvas = map.getCanvas();
    const W = canvas.width, H = canvas.height;
    const lat = map.getCenter().lat;
    const mppA = (40075016.686 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** Math.floor(zoom));
    gl.uniform1f(u.u_zoom, zoom);
    gl.uniform4fv(u.u_selA, this.selA);
    gl.uniform4fv(u.u_selB, this.selB);
    gl.uniform1f(u.u_mix, this.mixNow(now));
    gl.uniform1f(u.u_street, this.street);
    gl.uniform1f(u.u_hlOn, this.lit || this.street >= 0 ? 1 : 0);
    gl.uniform1f(u.u_time, (((now - this.t0) / 1000) % 3600) / slow());
    gl.uniform1f(u.u_mppA, mppA);
    gl.uniform1f(u.u_frac, zoom - Math.floor(zoom));
    gl.uniform1f(u.u_beads, still ? 0 : 1);
    gl.uniform1f(u.u_dpr, dpr);

    // ignition: a front sweeping out from the middle of the open map, with a brief brighter edge
    let igniting = false;
    if (this.igniteAt >= 0 && this.on) {
      const k = (now - this.igniteAt) / (IGNITE_MS * slow());
      if (k >= 1) this.igniteAt = -1;
      else {
        igniting = true;
        const [cx, cy] = this.igniteC;
        const band = 160 * dpr;
        const far = Math.hypot(Math.max(cx * dpr, W - cx * dpr), Math.max(cy * dpr, H - cy * dpr));
        gl.uniform2f(u.u_igC, cx * dpr, H - cy * dpr);
        gl.uniform1f(u.u_igR, easeOut(k) * (far + band));
        gl.uniform1f(u.u_igBand, band);
        gl.uniform1f(u.u_igFlash, 0.6 * (1 - k));
      }
    }
    if (!igniting) {
      gl.uniform2f(u.u_igC, 0, 0);
      gl.uniform1f(u.u_igR, 1e7);
      gl.uniform1f(u.u_igBand, 1);
      gl.uniform1f(u.u_igFlash, 0);
    }

    const main = o.defaultProjectionData.mainMatrix as unknown as ArrayLike<number>;
    // the view in mercator units, for culling tiles and chunks (the map never rotates or tilts)
    const b = map.getBounds();
    const nw = maplibregl.MercatorCoordinate.fromLngLat([b.getWest(), b.getNorth()]);
    const se = maplibregl.MercatorCoordinate.fromLngLat([b.getEast(), b.getSouth()]);
    const ready = zoom >= DETAIL_IN[0] ? this.detailReady() : 0;
    const detailA = smooth(DETAIL_IN[0], DETAIL_IN[1], zoom);
    // the overview stays until the detail under it is ready, so nothing pops or goes dark
    const overviewA = Math.max(1 - smooth(OVERVIEW_OUT[0], OVERVIEW_OUT[1], zoom), detailA > 0 ? 1 - ready : 0);
    let uploads = 0;
    let drawn = 0;
    let fading = false;
    const draw = (e: Entry, a: number) => {
      if (a <= 0.003 || !e.tile.nLines) return;
      const t = e.tile;
      const s = 2 ** t.z;
      // the view in this tile's units, widened by the widest light a line can carry
      const pad = 40 * this.upp(t.z, zoom);
      const v0 = (nw.x * s - t.x) * EXTENT - pad, v1 = (nw.y * s - t.y) * EXTENT - pad;
      const v2 = (se.x * s - t.x) * EXTENT + pad, v3 = (se.y * s - t.y) * EXTENT + pad;
      const meets = (bx: readonly number[]) => bx[0] <= v2 && bx[2] >= v0 && bx[1] <= v3 && bx[3] >= v1;
      if (!meets(e.box)) return;
      e.used = now;
      if (!e.gpu || e.gpu.gen !== this.gen) {
        // waiting for the worker's arrays (built here only when there is no worker)
        if (!e.mesh && this.worker) return void (fading = true);
        if (uploads >= (e.mesh ? 2 : 1)) return void (fading = true);
        uploads++;
        e.gpu = null;
        this.upload(gl, e);
      } else if (e.hlDirty) {
        this.fillLit(e);
        gl.bindBuffer(gl.ARRAY_BUFFER, e.gpu.hlBuf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, e.mesh!.hl);
        e.hlDirty = false;
      }
      const born = Math.min(1, (now - e.born) / (TILE_IN_MS * slow()));
      if (born < 1) fading = true;
      const k = 1 / (s * EXTENT);
      const ox = t.x / s, oy = t.y / s;
      const m = this.mat;
      for (let r = 0; r < 4; r++) {
        m[r] = main[r] * k;
        m[4 + r] = main[4 + r] * k;
        m[8 + r] = main[8 + r];
        m[12 + r] = main[r] * ox + main[4 + r] * oy + main[12 + r];
      }
      const id = `${e.set}/${e.key}`;
      gl.uniformMatrix4fv(u.u_matrix, false, m);
      gl.uniform1f(u.u_upp, this.upp(t.z, zoom));
      gl.uniform1f(u.u_hover, this.hover?.key === id ? this.hover.id : -1);
      gl.uniform1f(u.u_sel, this.sel?.key === id ? this.sel.id : -1);
      gl.uniform1f(u.u_opacity, opacity * a * easeOut(born));
      gl.bindVertexArray(e.gpu!.vao);
      // the chunks in view, runs of neighbours drawn as one call
      let from = -1;
      let to = -1;
      for (const c of e.mesh!.chunks) {
        if (!meets(c.box)) continue;
        if (c.start === to) to += c.count;
        else {
          if (to > from) gl.drawElements(gl.TRIANGLES, to - from, gl.UNSIGNED_INT, from * 4);
          from = c.start;
          to = c.start + c.count;
        }
      }
      if (to > from) gl.drawElements(gl.TRIANGLES, to - from, gl.UNSIGNED_INT, from * 4);
      drawn++;
    };
    for (const e of this.entries.values()) if (e.set === "overview") draw(e, overviewA);
    if (detailA > 0) for (const k of this.wanted) {
      const e = this.entries.get(`detail/${k}`);
      if (e) draw(e, detailA);
    }
    gl.bindVertexArray(null);
    // nothing loaded yet: hold the ignition at the centre (up to a second) so it lights real streets
    const waiting = !drawn || (zoom >= DETAIL_IN[0] && ready < 0.99);
    if (igniting && waiting && now - this.igniteAsked < 1000 * slow()) this.igniteAt = now;

    const moving = this.on && !still && this.visible;
    if (moving || fading || igniting || now < this.busyUntil || this.loading.size) map.triggerRepaint();
  }
}

function sameSel(a: readonly number[], b: readonly number[]) {
  return a.every((v, i) => Math.abs(v - b[i]) < 1e-6);
}

/** the box a tile's points cover, in its own units */
function boxOf(t: FootTile): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const xy = t.xy;
  for (let i = 0; i < xy.length; i += 2) {
    const x = xy[i], y = xy[i + 1];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
}
