import type { Map as MLMap } from "maplibre-gl";

// Map motion: the first-load wave and the year bloom. Everything here changes either feature state
// (no worker relayout) or constant paint values (no relayout), never a source's data.

export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// for frame-by-frame review in development only: window.__owSlow = 8 plays map motion 8x slower
export const slow = () => (import.meta.env.DEV ? (window as unknown as { __owSlow?: number }).__owSlow ?? 1 : 1);

/** the feature-state key the wave writes; layers multiply their opacity by it (missing = 1) */
export const WAVE_KEY = "in";

// one wave from the centre of the open map outward: a shop starts SPREAD * its distance (0 at the
// centre, 1 at the farthest corner) after the wave begins and fades in over FADE, in LEVELS steps
const SPREAD = 360;
const FADE = 180;
const LEVELS = [0.35, 0.7, 1];

export interface WaveItem {
  id: number;
  /** distance from the centre of the open map, 0..1 */
  d: number;
}

/** MapLibre marks a removed map; after that its style is gone and any call on it throws */
export const gone = (map: MLMap) => (map as unknown as { _removed?: boolean })._removed === true;

/** hide these shops (feature state) before they are first drawn, so the wave can bring them in */
export function hideForWave(map: MLMap, source: string, ids: Iterable<number>) {
  for (const id of ids) map.setFeatureState({ source, id }, { [WAVE_KEY]: 0 });
}

/** bring hidden shops in, nearest the centre first; resolves when every shop is fully shown */
export function runWave(map: MLMap, source: string, items: WaveItem[]): Promise<void> {
  items.sort((a, b) => a.d - b.d);
  const n = items.length;
  const level = new Uint8Array(n); // 0 hidden, k = LEVELS[k - 1] shown
  let tail = 0; // first item not yet at full
  const t0 = performance.now();
  const k0 = slow();
  return new Promise((resolve) => {
    const frame = (now: number) => {
      if (gone(map)) return resolve();
      const t = (now - t0) / k0;
      for (let i = tail; i < n; i++) {
        const start = items[i].d * SPREAD;
        if (start > t) break;
        const k = Math.min(LEVELS.length, 1 + Math.floor(((t - start) / FADE) * LEVELS.length));
        if (k !== level[i]) {
          level[i] = k;
          map.setFeatureState({ source, id: items[i].id }, { [WAVE_KEY]: LEVELS[k - 1] });
        }
        if (k === LEVELS.length && i === tail) tail++;
      }
      if (tail < n) requestAnimationFrame(frame);
      else resolve();
    };
    requestAnimationFrame(frame);
  });
}

/** show every hidden shop at once (reduced motion, or the wave was cut short) */
export function showAll(map: MLMap, source: string, ids: Iterable<number>) {
  for (const id of ids) map.setFeatureState({ source, id }, { [WAVE_KEY]: 1 });
}

/**
 * One ring per newly listed sign: it expands from the shopfront and fades, about half a second.
 * The ring's filter was just changed, so the shops' tiles are being re-laid out in the worker; the
 * ring waits (invisible) until they are back, so it never blooms the previous year's shops.
 */
export function bloom(map: MLMap, layer: string, onFrame?: () => void): () => void {
  const DURATION = 520 * slow();
  let raf = 0;
  let t0 = 0;
  let waited = 0;
  const startAt = performance.now();
  const set = (k: number) => {
    const e = 1 - Math.pow(1 - k, 3); // ease-out cubic
    // radius and width follow zoom so the city view gets small ripples and the street view wider ones
    const r = (z: number) => z * (0.35 + e * 0.65);
    map.setPaintProperty(layer, "circle-radius", ["interpolate", ["linear"], ["zoom"], 11, r(7), 14, r(14), 17, r(24)]);
    map.setPaintProperty(layer, "circle-stroke-width", 2.2 - e * 1.4);
    // quieter at city zoom, where thousands bloom at once; fuller on the street
    const o = k === 0 ? 0 : 1 - k;
    map.setPaintProperty(layer, "circle-stroke-opacity", ["interpolate", ["linear"], ["zoom"], 11, 0.5 * o, 14, 0.85 * o]);
    onFrame?.();
  };
  set(0);
  const tick = (now: number) => {
    if (gone(map)) return;
    if (!t0) {
      waited++;
      // a frame for the filter to reach the worker, then until the tiles are back (at most 450 ms)
      if (waited < 3 || (!map.isSourceLoaded(map.getLayer(layer)!.source) && now - startAt < 450)) {
        raf = requestAnimationFrame(tick);
        return;
      }
      t0 = now;
    }
    const k = Math.min(1, (now - t0) / DURATION);
    set(k === 0 ? 0.001 : k);
    if (k < 1) raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return () => {
    cancelAnimationFrame(raf);
    if (!gone(map) && map.getLayer(layer)) map.setPaintProperty(layer, "circle-stroke-opacity", 0);
  };
}
