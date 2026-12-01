import { useEffect, useRef } from "react";
import maplibregl, { type Map as MLMap, type MapGeoJSONFeature } from "maplibre-gl";
import { Protocol } from "pmtiles";
import "maplibre-gl/dist/maplibre-gl.css";
import { applyBasemap, basemapStyle } from "./basemap";
import { registerBadges } from "./badges";
import {
  addUnitLayers, changedInFilter, setDarkTheme, setHeatMode, showUnitLayers, SRC, themeUnitLayers, updateUnitLayers,
} from "./layers";
import { heatUrl, unitsUrl } from "../data";
import { placeLayerIds, setPlaceCategory, themePlaces } from "./places";
import type { Highlight, MapHandle, MapInsets, MapView as View, OverlayStyle, PointPick } from "./handle";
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
  pulse: number; // increments when the year bar steps, to replay the change pulse
  dark: boolean;
  /** the Restaurants chip */
  showUnits: boolean;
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

  // create the map once
  useEffect(() => {
    const dark = latest.current.dark;
    const map = new maplibregl.Map({
      container: el.current!,
      style: basemapStyle(dark),
      center: HOME,
      zoom: 16.1,
      minZoom: 11,
      maxZoom: 18.5,
      maxBounds: [
        [113.7, 22.1],
        [114.5, 22.6],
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
    if (import.meta.env.DEV) (window as unknown as { __map: MLMap }).__map = map;

    let hovered: number | null = null;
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
    };

    map.on("load", async () => {
      setDarkTheme(dark);
      registerBadges(map, dark);
      const data = await fetch(unitsUrl).then((r) => r.json());
      map.addSource(SRC, { type: "geojson", data, promoteId: "id" });
      allIds = data.features.map((f: { properties: { id: number } }) => f.properties.id);
      const hm = latest.current.heatMeta;
      if (hm) addHeat(map, hm);
      addUnitLayers(map, latest.current.year, latest.current.filters);
      // the compact credits control opens itself on load; start it closed
      map.getContainer().querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
      ready.current = true;
      latest.current.onReady(
        data.features.map((f: { properties: UnitProps; geometry: { coordinates: [number, number] } }) => ({
          ...f.properties,
          lon: f.geometry.coordinates[0],
          lat: f.geometry.coordinates[1],
        })),
        handle,
      );
      sync();
    });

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
    const pickOverlay = (pt: maplibregl.Point) => {
      const ls = [...overlays].filter(([, s]) => s.onClick).flatMap(([id]) => ovLayers(id)).filter((l) => map.getLayer(l));
      if (!ls.length) return undefined;
      const f = map.queryRenderedFeatures(box(pt, 4), { layers: ls })[0];
      if (!f) return undefined;
      const id = f.layer.id.replace(/^ov-/, "").replace(/-(fill|line|circle|label)$/, "");
      return { f, style: overlays.get(id)! };
    };

    map.on("mousemove", (e) => {
      if (!ready.current) return;
      const f = pick(e.point);
      const pl = f ? undefined : pickPlace(e.point);
      latest.current.onPlaceHover(pl ? { x: e.point.x, y: e.point.y, place: pl.properties as PlaceProps } : null);
      const id = (f?.id as number | undefined) ?? null;
      if (id !== hovered) {
        setState(hovered, "hover", false);
        setState(id, "hover", true);
        hovered = id;
        syncFocus();
      }
      map.getCanvas().style.cursor = pickFn ? "crosshair" : id != null || pl || (!f && pickOverlay(e.point)) ? "pointer" : "";
      latest.current.onHover({ x: e.point.x, y: e.point.y, props: f?.properties as UnitProps | undefined, lngLat: [e.lngLat.lng, e.lngLat.lat] });
    });
    map.on("mouseout", () => {
      setState(hovered, "hover", false);
      hovered = null;
      syncFocus();
      latest.current.onHover(null);
      latest.current.onPlaceHover(null);
    });
    map.on("click", (e) => {
      if (!ready.current) return;
      const f = pick(e.point);
      if (pickFn) {
        pickFn(e.lngLat.lng, e.lngLat.lat, f?.properties as UnitProps | undefined);
        return;
      }
      if (f) {
        const coords = (f.geometry as GeoJSON.Point).coordinates as [number, number];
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
      const s = latest.current;
      const dark = s.dark && !forceLight.current;
      if (themed.current !== dark) {
        themed.current = dark;
        applyBasemap(map, dark);
        setDarkTheme(dark);
        registerBadges(map, dark);
        themeUnitLayers(map, s.year, s.filters);
        themePlaces(map, dark);
        themeOverlays(dark);
      }
      updateUnitLayers(map, s.year, s.filters);
      setHeatMode(map, s.heat, s.year);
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
    }
    (map as unknown as { _sync: () => void })._sync = sync;

    return () => {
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
  }, [p.year, p.heat, p.filters, p.selectedId, p.focusIds, p.places, p.showUnits, p.dark, lang]);

  // one ring pulse on units whose count rose in the year just shown
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready.current || p.pulse === 0) return;
    map.setFilter("unit-pulse", changedInFilter(p.year, p.filters));
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 1100);
      const ease = 1 - Math.pow(1 - k, 3);
      map.setPaintProperty("unit-pulse", "circle-radius", 7 + ease * 16);
      map.setPaintProperty("unit-pulse", "circle-stroke-opacity", 0.9 * (1 - k));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [p.pulse]);

  return <div id="map" ref={el} role="application" aria-label={t("map.label")} />;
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
