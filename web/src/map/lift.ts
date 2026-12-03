import maplibregl, { type Map as MLMap } from "maplibre-gl";
import { BADGE_LABELS, drawPin, PIN_H, PIN_W } from "./badges";
import { BADGE_FROM } from "./layers";
import { STEPS, stepOf, zeroFill } from "../ramp";
import { YEARS, type UnitProps } from "../types";

// The pin under the pointer lifts a little. The map draws its pins on the GPU, where one pin can't
// move on its own without re-laying out every tile, so the lifted pin is the same image drawn into a
// small DOM marker over it, moved by transform only. On click it rises on to the selection size and
// hands over to the map's own lifted pin.

export interface Lift {
  show(id: number, at: [number, number], props: UnitProps, year: number, kind: "base" | "comp"): void;
  hide(): void;
  /** pointer down / up on the map */
  press(on: boolean): void;
  /** the lifted pin was clicked */
  select(id: number): void;
}

const lerp = (z: number, stops: [number, number][]) => {
  if (z <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    const [z1, v1] = stops[i];
    const [z0, v0] = stops[i - 1];
    if (z <= z1) return v0 + ((z - z0) / (z1 - z0)) * (v1 - v0);
  }
  return stops[stops.length - 1][1];
};
/** the icon-size the map draws this pin at (layers.ts badgeSize and the comp layer) */
const sizeAt = (z: number, zero: boolean, kind: "base" | "comp") =>
  kind === "comp"
    ? lerp(z, [[14, 0.8], [17, 1]])
    : lerp(z, [[BADGE_FROM, zero ? 0.6 : 0.78], [17, zero ? 0.8 : 1], [18.5, zero ? 0.9 : 1.12]]);
const SELECTED_SIZE = 1.3;

export function createLift(map: MLMap, isDark: () => boolean): Lift {
  const pr = Math.max(2, Math.ceil(window.devicePixelRatio || 1));
  let cur: { id: number; marker: maplibregl.Marker; el: HTMLElement; size: number } | null = null;

  const drop = (c: NonNullable<typeof cur>, ms: number) => {
    c.el.classList.remove("up", "down");
    window.setTimeout(() => c.marker.remove(), ms);
  };

  return {
    show(id, at, props, year, kind) {
      if (cur?.id === id) return;
      if (cur) drop(cur, 200);
      const i = year - YEARS[0];
      const n = Number(props.c[i]);
      const label = BADGE_LABELS[Math.min(n, BADGE_LABELS.length - 1)];
      const hollow = props.l[i] === "2";
      const base = STEPS[stepOf(n)];
      const step = n === 0 ? { ...base, fill: zeroFill(isDark()) } : base;
      const size = sizeAt(map.getZoom(), n === 0, kind);

      const el = document.createElement("div");
      el.className = "ow-lift";
      el.style.setProperty("--pin-w", `${PIN_W * size}px`);
      el.style.setProperty("--pin-h", `${PIN_H * size}px`);
      const shadow = document.createElement("span");
      shadow.className = "ow-lift-shadow";
      const cv = document.createElement("canvas");
      cv.className = "ow-lift-pin";
      cv.width = PIN_W * pr;
      cv.height = PIN_H * pr;
      cv.getContext("2d")!.putImageData(drawPin(label, hollow ? "h" : "f", step, pr), 0, 0);
      el.append(shadow, cv);
      const marker = new maplibregl.Marker({ element: el, anchor: "bottom" }).setLngLat(at).addTo(map);
      // start exactly where the map's pin is, then lift on the next frame
      requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add("up")));
      cur = { id, marker, el, size };
    },
    hide() {
      if (!cur) return;
      drop(cur, 200);
      cur = null;
    },
    press(on) {
      cur?.el.classList.toggle("down", on);
    },
    select(id) {
      if (!cur || cur.id !== id) return;
      const c = cur;
      cur = null;
      c.el.style.setProperty("--sel", String(SELECTED_SIZE / c.size));
      c.el.classList.remove("down");
      c.el.classList.add("sel");
      // the map's own selected pin is drawn by then; fade the copy away over it
      window.setTimeout(() => c.el.classList.add("gone"), 360);
      window.setTimeout(() => c.marker.remove(), 520);
    },
  };
}
