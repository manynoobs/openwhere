import type { ComponentType } from "react";
import type { HeatGrid } from "../data";
import type { MapHandle } from "../map/handle";
import type { PlaceCollection, PlaceIndex } from "../places";
import type { Filters, Meta, UnitProps } from "../types";

export type { Highlight, MapHandle, MapInsets, MapView, OverlayStyle, PointPick } from "../map/handle";

/** a saved candidate site, kept in this browser (localStorage) */
export interface ShortlistItem {
  /** "unit:<id>" for a shopfront, "spot:<lon>,<lat>" for a point on the map */
  key: string;
  kind: "unit" | "spot";
  unitId?: number;
  lon: number;
  lat: number;
  /** what the list shows: the sign and street, or the spot's nearest street */
  label: string;
  /** Site check settings when saved from there */
  cuisine?: string;
  radius?: number;
  note?: string;
  /** ISO date-time */
  added: string;
}

export interface ShortlistApi {
  items: ShortlistItem[];
  has(key: string): boolean;
  /** how many sites the visitor's plan keeps, or null for any number (plan.ts) */
  limit: number | null;
  /** at the plan's limit: add() does nothing, and Save offers Teams instead */
  full: boolean;
  add(item: Omit<ShortlistItem, "added">): void;
  remove(key: string): void;
  update(key: string, patch: Partial<Pick<ShortlistItem, "label" | "note" | "cuisine" | "radius">>): void;
  clear(): void;
}

export type SheetDetent = "peek" | "half" | "full";

/** Everything a tool may use. A tool never imports App or MapView. */
export interface ToolContext {
  /** every shopfront, loaded once (units.geojson properties plus lon/lat) */
  units: UnitProps[];
  unitById: Map<number, UnitProps>;
  meta: Meta | null;
  /**
   * The map, scoped to this tool: its highlight, overlays and point picking are cleared when the tool
   * closes, and calls after that do nothing.
   */
  map: MapHandle;
  /** the Filters popover's current values (brandIds resolved when a brand is typed) */
  filters: Filters;
  /** the year bar's year */
  year: number;
  mode: "shops" | "lifespan" | "footfall";
  dark: boolean;
  /** phone layout: the sidebar is a bottom sheet */
  narrow: boolean;

  /** this tool's part of the address bar, e.g. {brand: "mcdonalds"} for #tool=brands&brand=mcdonalds */
  params: Record<string, string>;
  /** replace this tool's params; the address bar updates so the view can be shared */
  setParams(next: Record<string, string>): void;

  /** open a shopfront's card on the right, flying to it */
  openUnit(id: number): void;
  /** open a shop for lease's card, flying to it and turning the For lease layer on */
  openListing(id: string): void;
  selectedUnitId: number | null;
  openTool(id: string, params?: Record<string, string>): void;
  /** back to Home */
  goHome(): void;
  /** phone: move the sheet (e.g. to "peek" while the user picks a point) */
  setSheet(d: SheetDetent): void;

  /** a file under data/ that may not exist yet: null on 404, throws on other errors; cached */
  loadData<T>(file: string): Promise<T | null>;
  /** the shop lifespan readout grid (see data.ts heatAt) */
  loadHeatGrid(): Promise<HeatGrid>;
  /** places by category (places/<key>.geojson, or facilities.geojson until those exist) */
  placeIndex(): Promise<PlaceIndex>;
  loadPlaces(category: string): Promise<PlaceCollection>;
  /** the older combined places file Site check counts from (kinds: mtr, transit, hotel, school, ...) */
  loadFacilities(): Promise<PlaceCollection>;

  shortlist: ShortlistApi;
}

export interface ToolProps {
  ctx: ToolContext;
}

/** One tool in the sidebar. Register it in tools/index.ts. */
export interface ToolDef {
  /** also the folder name and the address-bar key: #tool=<id> */
  id: string;
  title: string;
  /** one line: the question it answers */
  summary: string;
  /** a 20 x 20 SVG path, drawn with 1.6 px round strokes like the interface icons */
  icon: string;
  Component: ComponentType<ToolProps>;
}
