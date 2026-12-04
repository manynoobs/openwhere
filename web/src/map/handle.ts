import type { UnitProps } from "../types";
import type { Period } from "../footfall/data";

// What the map offers to the interface and to tools (through ToolContext.map).

/** space taken by floating panels on each side, in px; fly-to and fit keep their target clear of it */
export interface MapInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/**
 * Units to bring forward, by id. Every set is drawn whatever the filters and the Restaurants chip say,
 * so a tool can show its own selection. Pass null to clear.
 */
export interface Highlight {
  /** full pins at every zoom, above other shops (competitors, a brand's branches listed now) */
  primary?: number[];
  /** an ink ring at every zoom, the second style (a brand's branches no longer listed) */
  secondary?: number[];
  /** kept readable but quieter (other shops inside an area or radius) */
  context?: number[];
  /** fade every shop not in a set above; default true */
  dimOthers?: boolean;
}

/**
 * How an overlay draws. Polygons and lines sit under the shop pins; points and labels above them.
 * Colours are reserved for data: leave `color` out for the theme's ink, or give a feature its own
 * `color` property (a CSS colour) when the colour encodes a value.
 */
export interface OverlayStyle {
  color?: string;
  /** polygons */
  fill?: { opacity?: number };
  /** polygon outlines and lines */
  line?: { width?: number; dashed?: boolean; opacity?: number };
  /** points: radius in px */
  circle?: { radius?: number; opacity?: number; strokeColor?: string; strokeWidth?: number };
  /** a text label from a feature property */
  label?: { field: string; minzoom?: number; size?: number };
  /** clicking a feature of this overlay (shop pins under it still win) */
  onClick?: (properties: Record<string, unknown>, lngLat: [number, number]) => void;
  /** with onClick: this overlay's points are tapped before the shop pins under them (a layer that sits on top of the shops) */
  priority?: boolean;
}

export type PointPick = (lon: number, lat: number, unit?: UnitProps) => void;

export interface MapView {
  center: [number, number];
  zoom: number;
  /** [[west, south], [east, north]] */
  bounds: [[number, number], [number, number]];
}

/** what the map shows: shops, shop lifespan or footfall */
export type MapMode = "shops" | "lifespan" | "footfall";

/** the footfall mode as the map shows it */
export interface FootState {
  on: boolean;
  period: Period;
}

/**
 * Footfall on the map (see docs/footfall-brief.md, "Map handle additions"). The mode and period are
 * the app's state (the mode switch, the period switch and the address bar follow them); these calls
 * ask the app to change them. Lighting is the map's own and is cleared with `clear()`.
 */
export interface FootfallHandle {
  /** switch the map to Footfall (the network ignites from the middle of the view); keeps the period unless one is given */
  enter(period?: Period): void;
  /** back to Shops */
  leave(): void;
  setPeriod(period: Period): void;
  state(): FootState;
  /** called whenever the mode or period changes; returns an unsubscribe function */
  onChange(fn: (s: FootState) => void): () => void;
  /**
   * Frame a street and light it: a streets.json index lights every line of that street (the rest
   * step back); a bbox [w, s, e, n] only frames it. `fly: false` lights without moving the map.
   */
  showStreet(target: number | [number, number, number, number], o?: { fly?: boolean; maxZoom?: number }): void;
  /** light these lines (tile `id`s, as `around()` and `nearest()` return them), the rest stepping back; null clears */
  highlightLines(ids: number[] | null): void;
  /** clear the street and the lines lit by showStreet and highlightLines */
  clear(): void;
}

export interface MapHandle {
  flyTo(lon: number, lat: number, o?: { zoom?: number }): void;
  /** frame a set of points (or a bounding box's two corners) clear of the panels */
  fitBounds(points: [number, number][], o?: { maxZoom?: number }): void;
  highlight(h: Highlight | null): void;
  /** add, replace or (with null) remove an overlay by id */
  setOverlay(id: string, data: GeoJSON.FeatureCollection | null, style?: OverlayStyle): void;
  clearOverlay(id: string): void;
  /** while set, a click on the map picks a point instead of opening a shop (crosshair cursor) */
  pickPoint(onPick: PointPick | null): void;
  getView(): MapView;
  /** called after the map stops moving; returns an unsubscribe function */
  onViewChange(fn: (v: MapView) => void): () => void;
  /** draw the light basemap whatever the appearance (for a printed map picture); false restores it */
  printLight(on: boolean): void;
  footfall: FootfallHandle;
}
