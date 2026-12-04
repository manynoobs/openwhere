import { useEffect, useRef, useState } from "react";
import maplibregl, { type Map as MLMap, type MapGeoJSONFeature } from "maplibre-gl";
import { Protocol } from "pmtiles";
import "maplibre-gl/dist/maplibre-gl.css";
import "./map.css";
import "./footfall/footfall.css";
import { applyBasemap, basemapStyle } from "./basemap";
import { registerBadges } from "./badges";
import {
  addUnitLayers, bloomFilter, setDarkTheme, setUnitLook, showUnitLayers, SRC, themeUnitLayers, updateUnitLayers, type UnitLook,
} from "./layers";
import { bloom, gone, hideForWave, reducedMotion, runWave, showAll, slow, type WaveItem } from "./motion";
import { createLift, type Lift } from "./lift";
import { LogoMark } from "../components/Logo";
import { heatUrl, unitsUrl } from "../data";
import { placeLayerIds, setPlaceCategory, themePlaces } from "./places";
import type { FootState, Highlight, MapHandle, MapInsets, MapView as View, OverlayStyle, PointPick } from "./handle";
import { FootfallLayer, type FootPick } from "./footfall/layer";
import { StreetCard } from "./footfall/Card";
import { loadStreets, type FootStreets } from "../footfall/data";
import type { PlaceCollection, PlaceProps } from "../places";
import { YEARS, type Filters, type HeatTile, type UnitProps } from "../types";
import { useLang, useT } from "../i18n";

maplibregl.addProtocol("pmtiles", new Protocol().tile);

export interface PlaceLayerState {
  key: string;
  on: boolean;
  data: PlaceCollection | null;
}

interface Props {
  year: number;
  heat: boolean;
  filters: Filters;
  heatMeta: { tiles: HeatTile[] } | null;
  selectedId: number | null;
  focusIds: number[];
  pulse: number; // increments when the year bar steps, to replay the bloom
  /** the year bar is playing */
  playing?: boolean;
  dark: boolean;
  /** the Restaurants chip */
  showUnits: boolean;
  /** the footfall mode and its period */
  foot: FootState;
  /** a tool asked the map for another footfall mode or period (the app owns that state) */
  onFoot: (s: FootState) => void;
  places: PlaceLayerState[];
  /** panels over the map, so fly-to and fit keep their target in the open part */
  insets: () => MapInsets;
  onSelect: (id: number | null, props?: UnitProps, at?: [number, number]) => void;
  onHover: (h: { x: number; y: number; props?: UnitProps; lngLat: [number, number] } | null) => void;
  onReady: (features: UnitProps[], handle: MapHandle) => void;
  onPlaceHover: (h: { x: number; y: number; place: PlaceProps } | null) => void;
  onPlaceClick: (place: PlaceProps, at: [number, number]) => void;
}

const HOME: [number, number] = [114.1735, 22.2988]; // Tsim Sha Tsui east of Nathan Road, the densest streets
// the whole city: Tuen Mun to Tseung Kwan O, Aberdeen to Sheung Shui (99% of the shopfronts)
const CITY: [[number, number], [number, number]] = [
  [113.935, 22.205],
  [114.272, 22.505],
];
/** the address names a shop or a tool, which brings its own view; otherwise open on the whole city */
const hashHasView = () => {
  const q = new URLSearchParams(window.location.hash.slice(1));
  q.delete("mode");
  return [...q.keys()].length > 0;
};

/**
 * The quiet placeholder while the map loads: the basemap's own ground with the mark, so there is
 * never an empty rectangle. It lifts as the map materialises underneath.
 */
export function MapVeil({ lifting = false }: { lifting?: boolean }) {
  const t = useT();
  return (
    <div className={`ow-veil${lifting ? " lifting" : ""}`} role="status" aria-label={t("app.loadingMap")} aria-busy={!lifting}>
      <span className="ow-veil-mark">
        <LogoMark size={40} />
      </span>
    </div>
  );
}
const INK = (dark: boolean) => (dark ? "#f2f2f5" : "#1d1d1f");

export function MapView(p: Props) {
  const t = useT();
  const lang = useLang();
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const ready = useRef(false);
  const latest = useRef(p);
  latest.current = p;
  const latestLang = useRef(lang);
  latestLang.current = lang;
  const themed = useRef(p.dark);
  // the attribution's licence line follows the interface language
  useEffect(() => {
    document.querySelectorAll(".ow-attr-lic").forEach((n) => (n.textContent = t("map.attrLicence")));
  });
  const forceLight = useRef(false);
  // veil: shown until the basemap first draws, lifting while the map settles, then gone
  const [veil, setVeil] = useState<"on" | "lifting" | "off">("on");
  // the street card: the pavement it is about, the one across the street, and whether it is leaving
  const [card, setCard] = useState<{ pick: FootPick; opp: FootPick | null; leaving: boolean } | null>(null);
  const [streets, setStreets] = useState<FootStreets | null>(null);
  const footRef = useRef<FootfallLayer | null>(null);
  const closeCard = useRef<() => void>(() => {});

  // create the map once
  useEffect(() => {
    const dark = latest.current.dark;
    // start the shops' download with the map, not after the style loads
    const unitsData: Promise<GeoJSON.FeatureCollection<GeoJSON.Point, UnitProps>> = fetch(unitsUrl).then((r) => r.json());
    const ins = latest.current.insets();
    const camera = hashHasView()
      ? { center: HOME, zoom: 16.1 }
      : { bounds: CITY, fitBoundsOptions: { padding: { top: ins.top + 24, right: ins.right + 24, bottom: ins.bottom + 24, left: ins.left + 24 } } };
    const map = new maplibregl.Map({
      container: el.current!,
      style: basemapStyle(dark),
      ...camera,
      minZoom: 9.5,
      maxZoom: 18.5,
      // roomy enough north and south that a tall phone, with its sheet up, can still frame the whole city
      maxBounds: [
        [113.6, 21.85],
        [114.6, 22.8],
      ],
      attributionControl: { compact: window.innerWidth < 720 },
      dragRotate: false,
      pitchWithRotate: false,
      fadeDuration: 150,
    });
    map.touchZoomRotate.disableRotation();
    mapRef.current = map;
    // the canvas follows its container, not only the window (a phone's toolbar, a split view)
    const ro = new ResizeObserver(() => map.resize());
    ro.observe(el.current!);
    // the map foot and the compare sheet stand on the credit line, however many lines it takes
    // (it wraps when a shop card narrows the open map): its height is --credit-h
    const credit = map.getContainer().querySelector<HTMLElement>(".maplibregl-ctrl-attrib");
    const creditRo = new ResizeObserver(() => {
      if (credit) document.documentElement.style.setProperty("--credit-h", `${credit.offsetHeight}px`);
    });
    if (credit) creditRo.observe(credit);
    // dev, or a recording session opened with ?demo: the map instance on window.__map, so a script can
    // move the camera exactly (flyTo/easeTo) and find a place's screen position (map.project)
    if (import.meta.env.DEV || new URLSearchParams(window.location.search).has("demo")) (window as unknown as { __map: MLMap }).__map = map;

    let hovered: number | null = null;
    let baseLook = dark ? "dark" : "light";
    let selected: number | null = null;
    let allIds: number[] = [];
    let hlIds: number[] = [];
    let highlight: Highlight | null = null;
    let pickFn: PointPick | null = null;
    const overlays = new Map<string, OverlayStyle>();
    const viewFns = new Set<(v: View) => void>();

    const padding = () => {
      const i = latest.current.insets();
      return { top: i.top + 16, right: i.right + 16, bottom: i.bottom + 16, left: i.left + 16 };
    };
    const view = (): View => {
      const b = map.getBounds();
      return { center: [map.getCenter().lng, map.getCenter().lat], zoom: map.getZoom(), bounds: [[b.getWest(), b.getSouth()], [b.getEast(), b.getNorth()]] };
    };
    map.on("moveend", () => {
      const v = view();
      for (const fn of viewFns) fn(v);
    });

    // ---- tool highlight --------------------------------------------------------------------------
    function applyHighlight(states = true) {
      if (!map.getLayer("unit-badge-comp")) return;
      const h = highlight;
      const year = latest.current.year;
      const yearOk: maplibregl.ExpressionSpecification = ["!=", ["slice", ["get", "l"], year - YEARS[0], year - YEARS[0] + 1], "0"];
      const primary = h?.primary ?? latest.current.filters.brandIds ?? [];
      map.setFilter("unit-badge-comp", ["all", yearOk, ["in", ["get", "id"], ["literal", primary]]] as maplibregl.FilterSpecification);
      map.setFilter("unit-hl-ring", ["in", ["get", "id"], ["literal", h?.secondary ?? []]]);
      if (!states) return;
      for (const id of hlIds) map.removeFeatureState({ source: SRC, id }, "hl");
      hlIds = [];
      if (!h) return;
      const p = new Set(h.primary ?? []);
      const s = new Set(h.secondary ?? []);
      const c = new Set(h.context ?? []);
      const dim = h.dimOthers ?? true;
      const ids = dim ? allIds : [...p, ...s, ...c];
      for (const id of ids) {
        map.setFeatureState({ source: SRC, id }, { hl: p.has(id) ? "p" : s.has(id) ? "s" : c.has(id) ? "c" : "o" });
      }
      hlIds = ids;
    }

    // ---- overlays ----------------------------------------------------------------------------------
    const ovLayers = (id: string) => [`ov-${id}-fill`, `ov-${id}-line`, `ov-${id}-circle`, `ov-${id}-label`];
    function colorOf(style: OverlayStyle) {
      const base = !style.color || style.color === "ink" ? INK(themed.current) : style.color;
      return ["coalesce", ["get", "color"], base] as maplibregl.ExpressionSpecification;
    }
    function setOverlay(id: string, data: GeoJSON.FeatureCollection | null, style: OverlayStyle = {}) {
      const src = `ov-${id}`;
      if (!data) {
        for (const l of ovLayers(id)) if (map.getLayer(l)) map.removeLayer(l);
        if (map.getSource(src)) map.removeSource(src);
        overlays.delete(id);
        return;
      }
      const existing = map.getSource(src) as maplibregl.GeoJSONSource | undefined;
      const same = existing && JSON.stringify(overlays.get(id) ?? {}) === JSON.stringify(style);
      overlays.set(id, style);
      if (existing && same) {
        existing.setData(data);
        return;
      }
      setOverlay(id, null);
      overlays.set(id, style);
      map.addSource(src, { type: "geojson", data });
      const color = colorOf(style);
      const poly: maplibregl.FilterSpecification = ["==", ["geometry-type"], "Polygon"];
      const lines: maplibregl.FilterSpecification = ["any", ["==", ["geometry-type"], "Polygon"], ["==", ["geometry-type"], "LineString"]];
      const pts: maplibregl.FilterSpecification = ["==", ["geometry-type"], "Point"];
      // areas and lines under the pins, points and labels over them
      const under = map.getLayer("unit-dot") ? "unit-dot" : undefined;
      const [fill, line, circle, label] = ovLayers(id);
      const showFill = style.fill ?? (!style.line && !style.circle ? {} : undefined);
      if (showFill) map.addLayer({ id: fill, type: "fill", source: src, filter: poly, paint: { "fill-color": color, "fill-opacity": showFill.opacity ?? 0.08 } }, under);
      const showLine = style.line ?? (!style.fill && !style.circle ? {} : undefined);
      if (showLine)
        map.addLayer(
          {
            id: line,
            type: "line",
            source: src,
            filter: lines,
            paint: {
              "line-color": color,
              "line-width": showLine.width ?? 1.5,
              "line-opacity": showLine.opacity ?? 0.7,
              ...(showLine.dashed ? { "line-dasharray": [2, 2] } : {}),
            },
          },
          under,
        );
      map.addLayer({
        id: circle,
        type: "circle",
        source: src,
        filter: pts,
        paint: {
          "circle-radius": style.circle?.radius ?? 6,
          "circle-color": color,
          "circle-opacity": style.circle?.opacity ?? 1,
          "circle-stroke-color": style.circle?.strokeColor ?? (themed.current ? "#1E1F22" : "#ffffff"),
          "circle-stroke-width": style.circle?.strokeWidth ?? 2.5,
        },
      });
      if (style.label)
        map.addLayer({
          id: label,
          type: "symbol",
          source: src,
          minzoom: style.label.minzoom ?? 0,
          layout: {
            "text-field": ["coalesce", ["to-string", ["get", style.label.field]], ""],
            "text-font": ["Noto Sans Medium"], // i18n-ok glyph set name
            "text-size": style.label.size ?? 12,
            "text-offset": [0, 1],
            "text-anchor": "top",
            "text-max-width": 10,
          },
          paint: {
            "text-color": INK(themed.current),
            "text-halo-color": themed.current ? "#1E1F22" : "#ffffff",
            "text-halo-width": 1.4,
          },
        });
    }
    function themeOverlays(dark: boolean) {
      for (const [id, style] of overlays) {
        const [fill, line, circle, label] = ovLayers(id);
        const color = colorOf(style);
        if (map.getLayer(fill)) map.setPaintProperty(fill, "fill-color", color);
        if (map.getLayer(line)) map.setPaintProperty(line, "line-color", color);
        if (map.getLayer(circle)) {
          map.setPaintProperty(circle, "circle-color", color);
          map.setPaintProperty(circle, "circle-stroke-color", style.circle?.strokeColor ?? (dark ? "#1E1F22" : "#ffffff"));
        }
        if (map.getLayer(label)) {
          map.setPaintProperty(label, "text-color", INK(dark));
          map.setPaintProperty(label, "text-halo-color", dark ? "#1E1F22" : "#ffffff");
        }
      }
    }

    const handle: MapHandle = {
      flyTo(lon, lat, o = {}) {
        map.flyTo({
          center: [lon, lat],
          zoom: o.zoom ?? Math.max(map.getZoom(), 16.6),
          padding: padding(),
          duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 900,
          essential: true,
        });
      },
      fitBounds(points, o = {}) {
        if (!points.length) return;
        const b = new maplibregl.LngLatBounds();
        for (const pt of points) b.extend(pt);
        map.fitBounds(b, {
          padding: padding(),
          maxZoom: o.maxZoom ?? 16.6,
          duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 900,
        });
      },
      highlight(h) {
        highlight = h && (h.primary?.length || h.secondary?.length || h.context?.length) ? h : null;
        applyHighlight();
      },
      setOverlay,
      clearOverlay: (id) => setOverlay(id, null),
      pickPoint(fn) {
        pickFn = fn;
        map.getCanvas().style.cursor = fn ? "crosshair" : "";
      },
      getView: view,
      onViewChange(fn) {
        viewFns.add(fn);
        return () => void viewFns.delete(fn);
      },
      printLight(on) {
        forceLight.current = on;
        if (ready.current) sync();
      },
      footfall: {
        enter: (period) => latest.current.onFoot({ on: true, period: period ?? latest.current.foot.period }),
        leave: () => latest.current.onFoot({ on: false, period: latest.current.foot.period }),
        setPeriod: (period) => latest.current.onFoot({ on: latest.current.foot.on, period }),
        state: () => ({ ...latest.current.foot }),
        onChange(fn) {
          footFns.add(fn);
          return () => void footFns.delete(fn);
        },
        showStreet(target, o = {}) {
          const layer = ensureFoot();
          if (typeof target === "number") {
            layer.setStreet(target);
            loadStreets()
              .then((st) => {
                const s = st.streets[target];
                if (!s || gone(map) || o.fly === false) return;
                handle.fitBounds([[s.b[0], s.b[1]], [s.b[2], s.b[3]]], { maxZoom: o.maxZoom ?? 17 });
              })
              .catch(() => {});
          } else if (o.fly !== false) handle.fitBounds([[target[0], target[1]], [target[2], target[3]]], { maxZoom: o.maxZoom ?? 17 });
        },
        highlightLines: (ids) => ensureFoot().setLit(ids && ids.length ? ids : null),
        clear() {
          footRef.current?.setStreet(-1);
          footRef.current?.setLit(null);
        },
      },
    };
    const footFns = new Set<(s: FootState) => void>();
    let footWas: FootState = { ...latest.current.foot };
    /** the footfall layer, added under the basemap's labels the first time it is needed */
    function ensureFoot(): FootfallLayer {
      if (footRef.current) return footRef.current;
      const layer = new FootfallLayer(() => {
        const c = map.getCanvas();
        const i = latest.current.insets();
        return [i.left + (c.clientWidth - i.left - i.right) / 2, i.top + (c.clientHeight - i.top - i.bottom) / 2];
      });
      footRef.current = layer;
      if (import.meta.env.DEV) (window as unknown as { __foot: FootfallLayer }).__foot = layer;
      const firstLabel = map.getStyle().layers.find((l) => l.type === "symbol")?.id;
      map.addLayer(layer, firstLabel);
      return layer;
    }
    function syncFoot() {
      const f = latest.current.foot;
      if (f.on || footRef.current) {
        const layer = ensureFoot();
        layer.setPeriod(f.period);
        layer.setOn(f.on);
      }
      if (!f.on && cardOpen) closeCard.current();
      if (f.on !== footWas.on || f.period !== footWas.period) {
        footWas = { ...f };
        for (const fn of footFns) fn({ ...f });
      }
    }
    let cardOpen = false;
    const footOn = () => latest.current.foot.on && !!footRef.current;
    /** the pavement under a point: a little more room for a finger */
    const footPick = (pt: maplibregl.Point, touch = false) => (footOn() ? footRef.current!.pick(pt.x, pt.y, touch ? 16 : 9) : null);

    // ---- first load: the veil lifts once the basemap has drawn, then the shops arrive in one wave
    const still = reducedMotion();
    let liftedAt = 0;
    const lift = () => {
      if (liftedAt) return;
      liftedAt = performance.now();
      el.current?.classList.add("ow-settle");
      setVeil("lifting");
      window.setTimeout(() => setVeil("off"), (still ? 260 : 480) * slow());
    };
    map.once("idle", lift);
    // never hold the veil long on a slow tile: the ground colour is the same either way
    const veilCap = window.setTimeout(lift, 4000);
    /** the shops on screen, with their distance from the centre of the open part of the map (0..1) */
    const onScreen = (features: GeoJSON.Feature[]): WaveItem[] => {
      const c = map.getCanvas();
      const W = c.clientWidth, H = c.clientHeight;
      const i = latest.current.insets();
      const cx = i.left + (W - i.left - i.right) / 2;
      const cy = i.top + (H - i.top - i.bottom) / 2;
      const far = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy));
      const out: WaveItem[] = [];
      for (const f of features) {
        const [lon, lat] = (f.geometry as GeoJSON.Point).coordinates;
        const pt = map.project([lon, lat]);
        if (pt.x < -20 || pt.y < -40 || pt.x > W + 20 || pt.y > H + 20) continue;
        out.push({ id: (f.properties as { id: number }).id, d: Math.min(1, Math.hypot(pt.x - cx, pt.y - cy) / far) });
      }
      return out;
    };

    map.on("load", async () => {
      setDarkTheme(dark);
      registerBadges(map, dark);
      const data = await unitsData;
      if (gone(map)) return; // the map went away while the shops downloaded
      const waving = still ? [] : onScreen(data.features);
      map.addSource(SRC, { type: "geojson", data, promoteId: "id" });
      // hidden before their tiles are first drawn; the wave brings them in
      hideForWave(map, SRC, waving.map((w) => w.id));
      allIds = data.features.map((f) => f.properties.id);
      const hm = latest.current.heatMeta;
      if (hm) addHeat(map, hm);
      addUnitLayers(map, latest.current.year, latest.current.filters, look());
      if (waving.length) {
        map.once("idle", () => {
          // after the veil has started to lift, so the map arrives first and the shops on it
          const wait = Math.max(0, (liftedAt || performance.now()) + 260 * slow() - performance.now());
          window.setTimeout(() => {
            if (gone(map)) return;
            // the view may have moved while the shops loaded: anything now off screen shows at once
            const now = new Map(onScreen(data.features).map((w) => [w.id, w.d]));
            showAll(map, SRC, waving.filter((w) => !now.has(w.id)).map((w) => w.id));
            const items = waving.filter((w) => now.has(w.id)).map((w) => ({ id: w.id, d: now.get(w.id)! }));
            el.current?.setAttribute("data-wave", "running");
            runWave(map, SRC, items).then(() => el.current?.setAttribute("data-wave", "done"));
          }, wait);
        });
      }
      // the compact credits control opens itself on load; start it closed
      map.getContainer().querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
      ready.current = true;
      latest.current.onReady(
        data.features.map((f) => ({
          ...f.properties,
          lon: f.geometry.coordinates[0],
          lat: f.geometry.coordinates[1],
        })),
        handle,
      );
      sync();
    });

    const look = (): UnitLook => {
      const s = latest.current;
      return { heat: s.heat, playing: !!s.playing && !s.heat, sparse: !!s.filters.brandIds, foot: s.foot.on };
    };
    const pinLift: Lift = createLift(map, () => themed.current);

    const setState = (id: number | null, key: "hover" | "selected", on: boolean) => {
      if (id != null) map.setFeatureState({ source: SRC, id }, { [key]: on });
    };
    const box = (pt: maplibregl.Point, r: number): [maplibregl.PointLike, maplibregl.PointLike] => [
      [pt.x - r, pt.y - r],
      [pt.x + r, pt.y + r],
    ];
    const pick = (pt: maplibregl.Point): MapGeoJSONFeature | undefined => {
      const s = latest.current;
      const layers = s.heat ? ["unit-badge-comp", "unit-dot", "unit-badge-focus"] : ["unit-badge-comp", "unit-badge", "unit-dot"];
      if (!s.showUnits) layers.splice(1);
      return map.queryRenderedFeatures(box(pt, 8), { layers: layers.filter((l) => map.getLayer(l)) })[0];
    };
    const placeLayers = () =>
      latest.current.places.filter((c) => c.on).flatMap((c) => placeLayerIds(c.key)).filter((l) => map.getLayer(l));
    const pickPlace = (pt: maplibregl.Point) => {
      const ls = placeLayers();
      return ls.length ? map.queryRenderedFeatures(box(pt, 6), { layers: ls })[0] : undefined;
    };
    const pickOverlay = (pt: maplibregl.Point, top = false) => {
      const ls = [...overlays].filter(([, s]) => s.onClick && (!top || s.priority)).flatMap(([id]) => ovLayers(id)).filter((l) => map.getLayer(l));
      if (!ls.length) return undefined;
      const f = map.queryRenderedFeatures(box(pt, 4), { layers: ls })[0];
      if (!f) return undefined;
      const id = f.layer.id.replace(/^ov-/, "").replace(/-(fill|line|circle|label)$/, "");
      return { f, style: overlays.get(id)! };
    };

    const pickFoot = (pt: maplibregl.Point, touch = false) => footPick(pt, touch);
    function openCard(fp: FootPick) {
      const layer = footRef.current!;
      layer.setSelected(fp);
      if (!streets) loadStreets().then((st) => !gone(map) && setStreets(st)).catch(() => {});
      cardOpen = true;
      setCard({ pick: fp, opp: layer.opposite(fp), leaving: false });
    }
    let cardTimer = 0;
    closeCard.current = () => {
      cardOpen = false;
      footRef.current?.setSelected(null);
      setCard((c) => (c && !c.leaving ? { ...c, leaving: true } : c));
      window.clearTimeout(cardTimer);
      cardTimer = window.setTimeout(() => setCard((c) => (c?.leaving ? null : c)), reducedMotion() ? 130 : 170);
    };
    map.on("mousemove", (e) => {
      if (!ready.current) return;
      if (footOn()) {
        // footfall: the pavement under the pointer brightens; the shops are quiet dots and keep still
        const fp = pickFoot(e.point);
        footRef.current!.setHover(fp);
        map.getCanvas().style.cursor = pickFn ? "crosshair" : fp ? "pointer" : "";
        if (hovered != null) {
          setState(hovered, "hover", false);
          hovered = null;
        }
        pinLift.hide();
        latest.current.onHover(null);
        latest.current.onPlaceHover(null);
        return;
      }
      const over = pickOverlay(e.point, true);
      const f = over ? undefined : pick(e.point);
      const pl = f || over ? undefined : pickPlace(e.point);
      latest.current.onPlaceHover(pl ? { x: e.point.x, y: e.point.y, place: pl.properties as PlaceProps } : null);
      const id = (f?.id as number | undefined) ?? null;
      if (id !== hovered) {
        setState(hovered, "hover", false);
        setState(id, "hover", true);
        hovered = id;
        syncFocus();
        // a pin under the pointer lifts a little (not the selected one: it is already lifted)
        const pinLayer = f && (f.layer.id === "unit-badge" || f.layer.id === "unit-badge-comp") && !latest.current.heat;
        if (f && pinLayer && id !== selected) {
          const coords = (f.geometry as GeoJSON.Point).coordinates as [number, number];
          pinLift.show(id!, coords, f.properties as UnitProps, latest.current.year, f.layer.id === "unit-badge-comp" ? "comp" : "base");
        } else pinLift.hide();
      }
      map.getCanvas().style.cursor = pickFn ? "crosshair" : id != null || pl || over || (!f && pickOverlay(e.point)) ? "pointer" : "";
      latest.current.onHover({ x: e.point.x, y: e.point.y, props: f?.properties as UnitProps | undefined, lngLat: [e.lngLat.lng, e.lngLat.lat] });
    });
    // feedback on press, before the click lands
    map.on("mousedown", () => pinLift.press(true));
    map.on("mouseup", () => pinLift.press(false));
    map.on("movestart", (e) => {
      if ((e as { originalEvent?: Event }).originalEvent) pinLift.hide();
    });
    map.on("mouseout", () => {
      footRef.current?.setHover(null);
      pinLift.hide();
      setState(hovered, "hover", false);
      hovered = null;
      syncFocus();
      latest.current.onHover(null);
      latest.current.onPlaceHover(null);
    });
    map.on("click", (e) => {
      if (!ready.current) return;
      const f = pick(e.point);
      if (!pickFn) {
        // an overlay that sits on top of the shops (shops for lease) takes the tap first
        const over = pickOverlay(e.point, true);
        if (over) {
          over.style.onClick!(over.f.properties, [e.lngLat.lng, e.lngLat.lat]);
          return;
        }
      }
      if (pickFn) {
        pickFn(e.lngLat.lng, e.lngLat.lat, f?.properties as UnitProps | undefined);
        return;
      }
      if (footOn()) {
        const fp = pickFoot(e.point, matchMedia("(pointer: coarse)").matches);
        if (fp) {
          openCard(fp);
          return;
        }
        closeCard.current();
      }
      if (f) {
        const coords = (f.geometry as GeoJSON.Point).coordinates as [number, number];
        // the lifted pin rises on to the selection size, then hands over to the map's own pin
        pinLift.select(f.id as number);
        latest.current.onSelect(f.id as number, f.properties as UnitProps, coords);
        return;
      }
      const pl = pickPlace(e.point);
      if (pl) {
        latest.current.onPlaceClick(pl.properties as PlaceProps, (pl.geometry as GeoJSON.Point).coordinates as [number, number]);
        return;
      }
      const ov = pickOverlay(e.point);
      if (ov) {
        ov.style.onClick!(ov.f.properties, [e.lngLat.lng, e.lngLat.lat]);
        return;
      }
      latest.current.onSelect(null);
    });

    function syncFocus() {
      if (!map.getLayer("unit-badge-focus")) return;
      const ids: number[] = [];
      if (latest.current.heat && hovered != null) ids.push(hovered);
      if (selected != null) ids.push(selected);
      map.setFilter("unit-badge-focus", ["in", ["get", "id"], ["literal", ids]]);
    }

    function sync() {
      // the lifted copy shows the pin as it was drawn; a new year, mode or theme redraws the pins
      pinLift.hide();
      const s = latest.current;
      // footfall dims the map to night whatever the appearance; the shop and place layers take the
      // dark look with it so they sit quietly on the night ground
      const night = s.foot.on && !forceLight.current;
      const dark = (s.dark || night) && !forceLight.current;
      const base = forceLight.current ? "light" : night ? "night" : dark ? "dark" : "light";
      if (baseLook !== base) {
        baseLook = base;
        applyBasemap(map, base);
      }
      if (themed.current !== dark) {
        themed.current = dark;
        setDarkTheme(dark);
        registerBadges(map, dark);
        themeUnitLayers(map, s.year, s.filters);
        themePlaces(map, dark);
        themeOverlays(dark);
      }
      updateUnitLayers(map, s.year, s.filters);
      setUnitLook(map, s.year, look());
      showUnitLayers(map, s.showUnits);
      const before = map.getLayer("unit-dot") ? "unit-dot" : undefined;
      for (const c of s.places) setPlaceCategory(map, c.key, c.data, c.on, dark, before, latestLang.current);
      showHeat(map, s.heat);
      if (selected !== s.selectedId) {
        setState(selected, "selected", false);
        setState(s.selectedId, "selected", true);
        selected = s.selectedId;
      }
      syncFocus();
      applyHighlight(false);
      syncFoot();
    }
    (map as unknown as { _sync: () => void })._sync = sync;

    return () => {
      window.clearTimeout(veilCap);
      pinLift.hide();
      ro.disconnect();
      creditRo.disconnect();
      map.remove();
    };
  }, []);

  // keep layers in step with props
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready.current) return;
    let timer = 0;
    const run = () => {
      try {
        (map as unknown as { _sync: () => void })._sync();
      } catch {
        // the style itself is still loading: try again on the next tick
        timer = window.setTimeout(run, 60);
      }
    };
    run();
    return () => window.clearTimeout(timer);
  }, [p.year, p.heat, p.filters, p.selectedId, p.focusIds, p.places, p.showUnits, p.dark, p.playing, p.foot.on, p.foot.period, lang]);

  // while the year bar plays: one ring blooms from each sign first listed in the year just shown
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready.current || p.pulse === 0 || reducedMotion()) return;
    map.setFilter("unit-pulse", bloomFilter(p.year, p.filters));
    return bloom(map, "unit-pulse");
  }, [p.pulse]);

  return (
    <>
      <div id="map" ref={el} role="application" aria-label={t("map.label")} />
      {veil !== "off" && <MapVeil lifting={veil === "lifting"} />}
      {card && mapRef.current && (
        <StreetCard
          map={mapRef.current}
          pick={card.pick}
          opp={card.opp}
          period={p.foot.period}
          streets={streets}
          insets={p.insets}
          leaving={card.leaving}
          onClose={() => closeCard.current()}
        />
      )}
    </>
  );
}
let heatLayers: string[] = [];

function addHeat(map: MLMap, hm: { tiles: HeatTile[] }) {
  // the wash sits under the basemap's labels so street names stay readable
  const firstLabel = map.getStyle().layers.find((l) => l.type === "symbol")?.id;
  heatLayers = hm.tiles.map((t, i) => {
    const id = `heat-${i}`;
    map.addSource(id, { type: "image", url: heatUrl(t.image), coordinates: t.bounds });
    map.addLayer(
      {
        id,
        type: "raster",
        source: id,
        paint: { "raster-opacity": 0, "raster-fade-duration": 0, "raster-resampling": "linear" },
        layout: { visibility: "none" },
      },
      firstLabel,
    );
    return id;
  });
}

function showHeat(map: MLMap, on: boolean) {
  for (const id of heatLayers) {
    if (!map.getLayer(id)) continue;
    if (on) map.setLayoutProperty(id, "visibility", "visible");
    map.setPaintProperty(id, "raster-opacity", on ? 1 : 0);
  }
  if (!on) {
    // hide after the fade so the hidden layers cost nothing
    window.setTimeout(() => {
      for (const id of heatLayers)
        if (map.getLayer(id) && map.getPaintProperty(id, "raster-opacity") === 0) map.setLayoutProperty(id, "visibility", "none");
    }, 500);
  }
}
