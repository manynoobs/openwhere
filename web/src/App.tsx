import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MapView, MapVeil, type PlaceLayerState } from "./map/MapView";
import type { FootState, MapHandle, MapInsets, MapMode } from "./map/handle";
import type { Period } from "./footfall/data";
import { FootLegend, PeriodBar } from "./components/Footfall";
import { Search } from "./components/Search";
import { Controls } from "./components/Controls";
import { LeaseLegend } from "./listings/Legend";
import { ListingCard } from "./listings/ListingCard";
import { LEASE_OFF, loadListings, passes as leasePasses, toCollection, type Band, type LeaseState, type Listing, type ListingsFile } from "./listings/data";
import { Legend, YearBar } from "./components/Bottom";
import { UnitPanel, type UnitLinks } from "./components/UnitPanel";
import { CompareSheet } from "./components/Compare";
import { Icon } from "./components/Icon";
import { PinMark } from "./components/PinMark";
import { LogoMark } from "./components/Logo";
import { Sidebar } from "./components/Sidebar";
import { Home } from "./components/Home";
import { DetailShell } from "./components/DetailShell";
import { PlaceCard } from "./components/PlaceCard";
import { heatAt, loadHeatGrid, loadMeta, loadOptional, type HeatGrid } from "./data";
import { metres } from "./map/geo";
import { kindLabel, placeHue, loadFacilities, loadPlaceCategory, loadPlaceIndex, type PlaceCategory, type PlaceCollection, type PlaceProps } from "./places";
import { TOOLS, toolById } from "./tools";
import type { SheetDetent, ToolContext } from "./tools/types";
import { brandName, type AreasFile, type BrandsFile, type RetailBrandsFile } from "./tools/files";
import { ASK_URL, askMap, chipsOf, cleanView, isEmptyView, withoutChip, type AskError, type AskView, type Known } from "./ask/ask";
import { AskStrip, type AskState } from "./ask/AskStrip";
import { spotKey, unitKey, useShortlist } from "./shortlist";
import { openTeams, usePlan, useTeamsSheet } from "./plan";
import { useAppearance } from "./theme";
import { cuisineLabel, districtLabel, fmt, getLang, namePair, priceBandLabel, stationLabel, t, useLang, useT } from "./i18n";
import { DEFAULT_FILTERS, normName, YEARS, type Filters, type Meta, type UnitProps } from "./types";

const TeamsSheet = lazy(() => import("./components/TeamsSheet").then((m) => ({ default: m.TeamsSheet })));

type FullMeta = Meta & { district?: string };
type Hover = { x: number; y: number; props?: UnitProps; lngLat: [number, number] } | null;

const LAST = YEARS[YEARS.length - 1];
const listedNow = (u: UnitProps) => u.l[u.l.length - 1] === "1";
const COMPARE_RADIUS = 200; // metres, for the same-cuisine count in Compare
const NARROW = "(max-width: 720px)";

// one-click examples on Home; shops are found by address so a data rebuild can't break them
const EXAMPLE_SHOPS = [
  { label: "home.example.waterloo", start: "G/F, NO.3B WATERLOO ROAD" }, // i18n-ok address prefix in the data
  { label: "home.example.haufook", start: "GROUND FLOOR, 11A HAU FOOK STREET" }, // i18n-ok address prefix in the data
] as const;
const EXAMPLE_BRAND = { label: "home.example.brand", key: "mcdonalds" } as const;

/** does the unit pass the filters in the year at index i (the same rules as the map's filter) */
function passes(u: UnitProps, i: number, f: Filters, brandIds: Set<number> | null) {
  const l = u.l[i];
  if (l === "0") return false;
  if (brandIds) {
    if (!brandIds.has(u.id)) return false;
  } else if (f.streetOnly && !u.sl) return false;
  if (f.cuisine && u.cu !== f.cuisine) return false;
  if (f.price >= 0 && u.pr !== f.price) return false;
  if (f.type === "RR" && !u.rr) return false;
  if (f.type === "RL" && u.rr) return false;
  if (f.seat && !u.seat) return false;
  if (f.prevOnly && l !== "2") return false;
  if (f.minChanges && Number(u.c[i]) < f.minChanges) return false;
  return true;
}

// ---- the address bar ---------------------------------------------------------------------------------
// #shop=399 opens a shopfront; &mode=lifespan or &mode=footfall (with &when=lunch|eve|weekend); a tool
// is #tool=<id>&<its params>, written without "tool=" when one of its params is named after it, so Site
// check keeps its old form #site=lon,lat,r,cu.
const RESERVED = new Set(["shop", "mode", "tool", "when", "lease", "lf", "ls", "lr"]);
const WHEN: Record<string, Period> = { lunch: "wd_lunch", eve: "wd_eve", weekend: "we_pm" };
const WHEN_OF: Record<Period, string> = { all: "", wd_lunch: "lunch", wd_eve: "eve", we_pm: "weekend" };
const modeOf = (q: URLSearchParams): MapMode => (q.get("mode") === "lifespan" ? "lifespan" : q.get("mode") === "footfall" ? "footfall" : "shops");
/** &lease=1 turns "For lease" on (Shops mode), with &lf=street|upstairs and &ls=s|m|l, &lr=s|m|l when filters are set */
const BANDS: Band[] = ["s", "m", "l"];
function leaseOf(q: URLSearchParams): LeaseState {
  const f = q.get("lf");
  const sz = q.get("ls") as Band;
  const rt = q.get("lr") as Band;
  return {
    on: q.get("lease") === "1" && modeOf(q) === "shops",
    floor: f === "street" || f === "upstairs" ? f : "all",
    size: BANDS.includes(sz) ? sz : "any",
    rent: BANDS.includes(rt) ? rt : "any",
  };
}
function readHash() {
  const q = new URLSearchParams(window.location.hash.slice(1));
  const params: Record<string, string> = {};
  for (const [k, v] of q) if (!RESERVED.has(k)) params[k] = v;
  const named = q.get("tool");
  const tool = toolById(named)?.id ?? TOOLS.find((t) => t.id in params)?.id ?? null;
  return {
    shop: q.has("shop") ? Number(q.get("shop")) : null,
    mode: modeOf(q),
    period: WHEN[q.get("when") ?? ""] ?? ("all" as Period),
    lease: leaseOf(q),
    tool,
    params: tool ? params : {},
  };
}
function writeHash(shop: number | null, tool: string | null, params: Record<string, string>, mode: MapMode, period: Period, lease: LeaseState) {
  const q = new URLSearchParams();
  if (shop != null) q.set("shop", String(shop));
  if (tool && !(tool in params)) q.set("tool", tool);
  if (tool) for (const [k, v] of Object.entries(params)) q.set(k, v);
  if (mode !== "shops") q.set("mode", mode);
  if (mode === "footfall" && WHEN_OF[period]) q.set("when", WHEN_OF[period]);
  if (lease.on && mode === "shops") {
    q.set("lease", "1");
    if (lease.floor !== "all") q.set("lf", lease.floor);
    if (lease.size !== "any") q.set("ls", lease.size);
    if (lease.rent !== "any") q.set("lr", lease.rent);
  }
  // commas stay readable in shared links
  const s = q.toString().replace(/%2C/g, ",");
  return s ? `#${s}` : "";
}

/** a tool's view of the map: what it draws is cleared when it closes, and it can't draw after */
function scopeMap(h: MapHandle, tool: string, onLit: (on: boolean) => void) {
  let live = true;
  let lit = false;
  let picking = false;
  const overlays = new Set<string>();
  const ns = (id: string) => `${tool}-${id}`;
  const map: MapHandle = {
    flyTo: (...a) => live && h.flyTo(...a),
    fitBounds: (...a) => live && h.fitBounds(...a),
    highlight: (x) => {
      if (!live) return;
      lit = !!(x && (x.primary?.length || x.secondary?.length || x.context?.length));
      onLit(lit);
      h.highlight(x);
    },
    setOverlay: (id, data, style) => {
      if (!live) return;
      if (data) overlays.add(id);
      else overlays.delete(id);
      h.setOverlay(ns(id), data, style);
    },
    clearOverlay: (id) => map.setOverlay(id, null),
    pickPoint: (fn) => {
      if (!live) return;
      picking = !!fn;
      h.pickPoint(fn);
    },
    getView: () => h.getView(),
    printLight: (on) => live && h.printLight(on),
    onViewChange: (fn) => h.onViewChange((v) => live && fn(v)),
    footfall: {
      enter: (p) => live && h.footfall.enter(p),
      leave: () => live && h.footfall.leave(),
      setPeriod: (p) => live && h.footfall.setPeriod(p),
      state: () => h.footfall.state(),
      onChange: (fn) => h.footfall.onChange((st) => live && fn(st)),
      showStreet: (target, o) => {
        if (!live) return;
        footLit = true;
        h.footfall.showStreet(target, o);
      },
      highlightLines: (ids) => {
        if (!live) return;
        footLit = !!ids?.length;
        h.footfall.highlightLines(ids);
      },
      clear: () => {
        if (!live) return;
        footLit = false;
        h.footfall.clear();
      },
    },
  };
  let footLit = false;
  const dispose = () => {
    if (!live) return;
    if (footLit) h.footfall.clear();
    for (const id of overlays) h.setOverlay(ns(id), null);
    if (lit) h.highlight(null);
    if (picking) h.pickPoint(null);
    onLit(false);
    live = false;
  };
  return { map, dispose };
}

function useMedia(q: string) {
  const [on, setOn] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const f = () => setOn(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, [q]);
  return on;
}

export default function App() {
  // the whole shell re-renders when the interface language changes
  const lang = useLang();
  const [meta, setMeta] = useState<FullMeta | null>(null);
  const [all, setAll] = useState<UnitProps[]>([]);
  const [handle, setHandle] = useState<MapHandle | null>(null);
  const [year, setYear] = useState<number>(LAST);
  const [playing, setPlaying] = useState(false);
  const [pulse, setPulse] = useState(0);
  const [heat, setHeatOn] = useState(false);
  // footfall: the third map mode, with its period and the "play the week" stepping
  const [foot, setFoot] = useState<FootState>({ on: false, period: "all" });
  const [footPlaying, setFootPlaying] = useState(false);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [selected, setSelected] = useState<UnitProps | null>(null);
  // shops for lease: the layer's switch and filters, the listings file (undefined until asked for, null if it failed) and the open listing
  const [lease, setLease] = useState<LeaseState>(LEASE_OFF);
  const [listings, setListings] = useState<ListingsFile | null | undefined>(undefined);
  const [listing, setListing] = useState<Listing | null>(null);
  const [place, setPlace] = useState<{ props: PlaceProps; at: [number, number] } | null>(null);
  const [pinned, setPinned] = useState<number[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [hover, setHover] = useState<Hover>(null);
  const [placeHover, setPlaceHover] = useState<{ x: number; y: number; place: PlaceProps } | null>(null);
  const [grid, setGrid] = useState<HeatGrid | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const { appearance, setAppearance, dark } = useAppearance();
  const narrow = useMedia(NARROW);
  const detentRef = useRef<SheetDetent>("half");
  const [detent, setDetentState] = useState<SheetDetent>("half");
  // the ref changes at once, so a fit asked for in the same moment pads for the coming detent
  const setDetent = useCallback((d: SheetDetent | ((d: SheetDetent) => SheetDetent)) => {
    const next = typeof d === "function" ? d(detentRef.current) : d;
    detentRef.current = next;
    setDetentState(next);
  }, []);
  const [searching, setSearching] = useState(false);
  // Filters or About open from the control row. On a phone the sheets step down to their lowest rest
  // while it is open, so the popover can take the screen down to them; they come back when it closes.
  const [topPanel, setTopPanel] = useState(false);
  const yielded = useRef<SheetDetent | null>(null);
  const onTopPanel = useCallback(
    (on: boolean, restore: boolean) => {
      setTopPanel(on);
      if (!narrowRef.current) return;
      if (on) {
        if (yielded.current == null) yielded.current = detentRef.current;
        setDetent("peek");
      } else {
        const back = yielded.current;
        yielded.current = null;
        if (restore && back && detentRef.current === "peek") setDetent(back);
      }
    },
    [setDetent],
  );
  const [toolId, setToolId] = useState<string | null>(null);
  const [toolParams, setToolParams] = useState<Record<string, string>>({});
  const [restaurants, setRestaurants] = useState(true);
  const [categories, setCategories] = useState<PlaceCategory[]>([]);
  const [placesOn, setPlacesOn] = useState<Set<string>>(new Set());
  const [placeData, setPlaceData] = useState<Record<string, PlaceCollection>>({});
  const [loadingPlaces, setLoadingPlaces] = useState<Set<string>>(new Set());
  const plan = usePlan();
  const shortlist = useShortlist(plan.shortlistLimit);

  // live layout numbers the map reads when it flies (refs: they change every frame while sheets move)
  const narrowRef = useRef(narrow);
  narrowRef.current = narrow;
  const detailOpen = useRef(false);
  const sheetVisible = useRef(0);
  const insets = useCallback((): MapInsets => {
    if (narrowRef.current) {
      const H = window.innerHeight;
      // a tool usually asks for a detent and fits the map in the same moment, so pad for where the
      // sheet is going as well as where it is; keep at least 40% of the screen for the map
      const going = detentRef.current === "full" ? H - 56 : detentRef.current === "half" ? Math.round(H * 0.5) : 0;
      const sheet = detailOpen.current ? Math.round(H * 0.62) : Math.max(sheetVisible.current, going);
      return { top: 64, left: 0, right: 0, bottom: Math.min(sheet, Math.round(H * 0.6)) };
    }
    return { top: 56, left: 372, right: detailOpen.current ? 412 : 0, bottom: 84 };
  }, []);

  useEffect(() => {
    loadMeta().then(setMeta).catch((e: Error) => setFailed(e.message));
    loadPlaceIndex().then((ix) => setCategories(ix.categories)).catch(() => {});
  }, []);
  useEffect(() => {
    if ((heat || pinned.length > 0) && !grid) loadHeatGrid().then(setGrid);
  }, [heat, pinned, grid]);

  // shop lifespan covers the whole ten years, so the year bar steps aside and the pins show today
  const setHeat = useCallback((on: boolean) => {
    setHeatOn(on);
    if (on) {
      setPlaying(false);
      setYear(LAST);
    }
  }, []);
  const mode: MapMode = foot.on ? "footfall" : heat ? "lifespan" : "shops";
  const setMode = useCallback(
    (m: MapMode, period?: Period) => {
      setHeat(m === "lifespan");
      setFoot((f) => ({ on: m === "footfall", period: period ?? f.period }));
      // For lease belongs to Shops: Lifespan and Footfall turn it off
      if (m !== "shops") setLease((l) => (l.on ? { ...l, on: false } : l));
      if (m === "footfall") setPlaying(false);
      else setFootPlaying(false);
    },
    [setHeat],
  );
  const setPeriod = useCallback((period: Period) => setFoot((f) => (f.period === period ? f : { ...f, period })), []);
  // play the week: weekday lunch, weekday evening, weekend afternoon, once, then stay on the last
  useEffect(() => {
    if (!footPlaying) return;
    const steps: Period[] = ["wd_lunch", "wd_eve", "we_pm"];
    let i = 0;
    setPeriod(steps[0]);
    const id = window.setInterval(() => {
      i++;
      if (i >= steps.length) {
        setFootPlaying(false);
        return;
      }
      setPeriod(steps[i]);
    }, 1800);
    return () => window.clearInterval(id);
  }, [footPlaying, setPeriod]);

  // a brand typed into Filters: every unit whose current or last sign contains it
  const brandIds = useMemo(() => {
    const q = normName(filters.brand);
    if (q.length < 2) return null;
    return all.filter((u) => normName(u.s ?? "").includes(q)).map((u) => u.id);
  }, [all, filters.brand]);
  const mapFilters = useMemo<Filters>(() => ({ ...filters, brandIds }), [filters, brandIds]);
  // once typing pauses, frame every branch
  useEffect(() => {
    if (!brandIds?.length || !handle) return;
    const t = window.setTimeout(() => {
      const ids = new Set(brandIds);
      handle.fitBounds(all.filter((u) => ids.has(u.id)).map((u) => [u.lon!, u.lat!] as [number, number]));
    }, 450);
    return () => window.clearTimeout(t);
  }, [brandIds, all, handle]);

  // play: step a year at a time from 2016, pulse each step, stop at the latest year
  const timer = useRef<number>();
  useEffect(() => {
    if (!playing) return;
    let y = year >= LAST ? YEARS[0] : year;
    setYear(y);
    setPulse((p) => p + 1);
    timer.current = window.setInterval(() => {
      y += 1;
      if (y > LAST) {
        setPlaying(false);
        return;
      }
      setYear(y);
      setPulse((p) => p + 1);
    }, 1100);
    return () => window.clearInterval(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  const shown = useMemo(() => {
    const ids = brandIds ? new Set(brandIds) : null;
    return all.filter((u) => passes(u, year - YEARS[0], filters, ids)).length;
  }, [all, year, filters, brandIds]);

  const byId = useMemo(() => new Map(all.map((u) => [u.id, u])), [all]);
  const restaurantsNow = useMemo(() => all.filter(listedNow).length, [all]);

  /** open a shopfront's card and fly to it */
  const open = useCallback(
    (u: UnitProps, fly = true) => {
      detailOpen.current = true;
      setPlace(null);
      setListing(null);
      // the open shop is always drawn (lifted above the rest), so Filters stay as the user set them
      setSelected(u);
      if (fly && u.lon != null && u.lat != null) handle?.flyTo(u.lon, u.lat);
    },
    [handle],
  );
  const toolOpenRef = useRef(false);
  const closeDetail = useCallback(() => {
    // on a phone, Home comes back up to where it was before the card lowered it
    if (detailOpen.current && narrowRef.current && !toolOpenRef.current && detentRef.current === "peek") setDetent("half");
    detailOpen.current = false;
    setSelected(null);
    setPlace(null);
    setListing(null);
  }, [setDetent]);
  const select = useCallback(
    (id: number | null, props?: UnitProps) => {
      if (id == null || !props) return closeDetail();
      open(byId.get(id) ?? props);
    },
    [byId, open, closeDetail],
  );

  // what ties the open shopfront to the tools: its brand, station area and a liquor licence on record.
  // The files load the first time a shop opens (and are shared with the tools through loadOptional).
  const [linkFiles, setLinkFiles] = useState<{ brands?: BrandsFile | null; areas?: AreasFile | null; liquor?: { generated: string; ids: Set<number> } | null }>({});
  useEffect(() => {
    if (!selected) return;
    if (selected.b && linkFiles.brands === undefined)
      loadOptional<BrandsFile>("brands.json").then((b) => setLinkFiles((f) => ({ ...f, brands: b })), () => setLinkFiles((f) => ({ ...f, brands: null })));
    if (selected.st != null && linkFiles.areas === undefined)
      loadOptional<AreasFile>("areas.json").then((a) => setLinkFiles((f) => ({ ...f, areas: a })), () => setLinkFiles((f) => ({ ...f, areas: null })));
    if (linkFiles.liquor === undefined)
      loadOptional<{ generated: string; ids: number[] }>("places/liquor_ids.json").then(
        (l) => setLinkFiles((f) => ({ ...f, liquor: l ? { generated: l.generated, ids: new Set(l.ids) } : null })),
        () => setLinkFiles((f) => ({ ...f, liquor: null })),
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);
  const brandByKey = useMemo(() => new Map((linkFiles.brands?.brands ?? []).map((b) => [b.k, b])), [linkFiles.brands]);
  const links = useMemo<UnitLinks>(() => {
    if (!selected) return {};
    const b = selected.b ? brandByKey.get(selected.b) : undefined;
    const st = selected.st != null ? linkFiles.areas?.stations.find((s) => s.id === selected.st) : undefined;
    const lq = linkFiles.liquor;
    return {
      brand: b ? { key: b.k, name: brandName(b), now: b.now } : undefined,
      area: st ? { ref: `st:${st.id}`, name: lang === "zh" ? stationLabel(st.en, st.tc) : st.en } : undefined,
      liquor: lq && lq.ids.has(selected.id) ? fmt.day(lq.generated) : undefined,
    };
  }, [selected, brandByKey, linkFiles, lang]);

  // a chain store's card can draw every place of its brand in the same category file
  const [brandShown, setBrandShown] = useState<string | null>(null);
  const sameBrand = useMemo(() => {
    const b = place?.props.b;
    const fc = place ? placeData[place.props.c] : undefined;
    return b && fc ? fc.features.filter((f) => f.properties.b === b) : [];
  }, [place, placeData]);
  useEffect(() => {
    if (!place || place.props.b !== brandShown) setBrandShown(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place]);
  useEffect(() => {
    if (!handle) return;
    if (!brandShown || !sameBrand.length || !place) return handle.setOverlay("app-place-brand", null);
    handle.setOverlay(
      "app-place-brand",
      { type: "FeatureCollection", features: sameBrand },
      { color: placeHue(place.props.c, dark), circle: { radius: 5 } },
    );
    handle.fitBounds(sameBrand.map((f) => f.geometry.coordinates as [number, number]), { maxZoom: 15 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brandShown, handle]);
  useEffect(() => {
    if (handle && brandShown && place) handle.setOverlay("app-place-brand", { type: "FeatureCollection", features: sameBrand }, { color: placeHue(place.props.c, dark), circle: { radius: 5 } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dark]);

  const panelOpen = selected != null || place != null || listing != null;
  const togglePin = () => {
    if (!selected) return;
    setPinned((p) => (p.includes(selected.id) ? p.filter((x) => x !== selected.id) : p.length >= 3 ? p : [...p, selected.id]));
  };

  // ---- tools ------------------------------------------------------------------------------------------
  const openTool = useCallback((id: string, params: Record<string, string> = {}) => {
    if (!toolById(id)) return;
    setToolId(id);
    setToolParams(params);
    setSearching(false);
    setDetent((d) => (d === "peek" ? "half" : d));
  }, []);
  const goHome = useCallback(() => {
    setToolId(null);
    setToolParams({});
  }, []);
  // while a tool draws its own set of shops, Filters says so (its set ignores them; the rest follow them)
  const [toolLit, setToolLit] = useState(false);
  const scoped = useMemo(() => (handle && toolId ? scopeMap(handle, toolId, setToolLit) : null), [handle, toolId]);
  useEffect(() => () => scoped?.dispose(), [scoped]);

  // ---- shops for lease ---------------------------------------------------------------------------------
  // the file loads the first time the layer is on; the layer is one overlay above the shop pins (which step back)
  useEffect(() => {
    if (!lease.on || listings !== undefined) return;
    loadListings().then(setListings, () => setListings(null));
  }, [lease.on, listings]);
  const leaseShown = useMemo(() => (listings ? listings.items.filter((l) => leasePasses(l, lease)) : []), [listings, lease]);
  const leaseShownRef = useRef(leaseShown);
  leaseShownRef.current = leaseShown;
  const openListing = useCallback(
    (l: Listing) => {
      detailOpen.current = true;
      setPlace(null);
      setSelected(null);
      setListing(l);
      handle?.flyTo(l.lon, l.lat, { zoom: 17.5 });
    },
    [handle],
  );
  const openListingRef = useRef(openListing);
  openListingRef.current = openListing;
  const openListingById = useCallback(
    (id: string) => {
      loadListings().then(
        (f) => {
          const l = f?.items.find((x) => x.id === id);
          if (!l) return;
          setListings(f);
          // from a tool: the layer comes on (in Shops) so the pin the card is about is on the map
          setMode("shops");
          setLease((s) => ({ ...s, on: true }));
          openListingRef.current(l);
        },
        () => {},
      );
    },
    [setMode],
  );
  const leaseLayer = lease.on && !!listings;
  useEffect(() => {
    if (!handle) return;
    if (!leaseLayer) return handle.setOverlay("lease", null);
    handle.setOverlay("lease", toCollection(leaseShown, dark), {
      circle: { radius: 6, strokeWidth: 2 },
      priority: true,
      onClick: (p) => {
        const l = leaseShownRef.current.find((x) => x.id === p.id);
        if (l) openListingRef.current(l);
      },
    });
  }, [handle, leaseLayer, leaseShown, dark]);
  // a ring around the open listing, even when the filters would hide its pin
  useEffect(() => {
    if (!handle) return;
    if (!listing || !lease.on) return handle.setOverlay("lease-open", null);
    handle.setOverlay(
      "lease-open",
      { type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "Point", coordinates: [listing.lon, listing.lat] }, properties: {} }] },
      { circle: { radius: 11, opacity: 0, strokeColor: dark ? "#f2f2f5" : "#1d1d1f", strokeWidth: 2 } },
    );
  }, [handle, listing, lease.on, dark]);
  // the shop pins step back while the layer is on (a tool that lights its own set takes the map's highlight first)
  const leaseDim = useRef(false);
  useEffect(() => {
    if (!handle || toolLit) return;
    if (leaseLayer) {
      handle.highlight({ context: [-1] });
      leaseDim.current = true;
    } else if (leaseDim.current) {
      handle.highlight(null);
      leaseDim.current = false;
    }
  }, [handle, leaseLayer, toolLit]);
  // the card closes when the layer goes off
  useEffect(() => {
    if (!lease.on && listing) closeDetail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lease.on]);

  const checkSpot = useCallback(
    (lon: number, lat: number, cuisine: string) => {
      const radius = toolId === "site" ? Number(toolParams.site?.split(",")[2]) || 200 : 200;
      closeDetail();
      openTool("site", { site: `${lon.toFixed(5)},${lat.toFixed(5)},${radius}${cuisine ? `,${cuisine}` : ""}` });
    },
    [toolId, toolParams, closeDetail, openTool],
  );

  const ctx = useMemo<ToolContext | null>(() => {
    if (!scoped || !toolId) return null;
    return {
      units: all,
      unitById: byId,
      meta,
      map: scoped.map,
      filters: mapFilters,
      year,
      mode,
      dark,
      narrow,
      params: toolParams,
      setParams: (next) => setToolParams(next),
      openUnit: (id) => {
        const u = byId.get(id);
        if (u) open(u);
      },
      openListing: openListingById,
      selectedUnitId: selected?.id ?? null,
      openTool,
      goHome,
      setSheet: (d) => narrowRef.current && setDetent(d),
      loadData: loadOptional,
      loadHeatGrid,
      placeIndex: loadPlaceIndex,
      loadPlaces: loadPlaceCategory,
      loadFacilities,
      shortlist,
    };
  }, [scoped, toolId, all, byId, meta, mapFilters, year, mode, dark, narrow, toolParams, open, selected, openTool, goHome, shortlist, openListingById]);

  const activeTool = toolById(toolId);
  toolOpenRef.current = !!toolId;
  const toolView = activeTool
    ? {
        id: activeTool.id,
        title: activeTool.title,
        node: <Suspense fallback={<p className="tool-placeholder tool-note" role="status" aria-busy="true">{t("common.loading")}</p>}>
          {ctx ? <activeTool.Component ctx={ctx} /> : <p className="tool-note">{t("app.loadingMap")}</p>}
        </Suspense>,
      }
    : null;

  // ---- Explore: restaurants and place categories ----------------------------------------------------
  const togglePlaces = useCallback(
    (key: string) => {
      setPlacesOn((s) => {
        const n = new Set(s);
        if (n.has(key)) n.delete(key);
        else n.add(key);
        return n;
      });
      if (placeData[key] || loadingPlaces.has(key)) return;
      setLoadingPlaces((s) => new Set(s).add(key));
      loadPlaceCategory(key)
        .then((fc) => setPlaceData((d) => ({ ...d, [key]: fc })))
        .catch(() => setPlacesOn((s) => (s.delete(key), new Set(s))))
        .finally(() => setLoadingPlaces((s) => (s.delete(key), new Set(s))));
    },
    [placeData, loadingPlaces],
  );
  const placeLayers = useMemo<PlaceLayerState[]>(
    () => categories.map((c) => ({ key: c.key, on: placesOn.has(c.key) && !!placeData[c.key], data: placeData[c.key] ?? null })),
    [categories, placesOn, placeData],
  );
  const categoryOf = useCallback(
    (p: PlaceProps) => categories.find((c) => c.key === p.c) ?? categories.find((c) => c.kinds.some((k) => k.key === p.k)),
    [categories],
  );

  // ---- Ask the map: a question becomes one of the app's own views ---------------------------------------
  // The worker (worker/ask) reads the question and returns a view; it is checked again here against what
  // the app has, opened like any other view (mode, For lease, Filters, place layers, a tool and its params),
  // and shown as chips. Taking a chip away opens the view without that part.
  const [ask, setAsk] = useState<AskState | null>(null);
  const askSeq = useRef(0);
  const knownRef = useRef<Known | null>(null);
  const loadKnown = useCallback(async (): Promise<Known> => {
    const quiet = <T,>(p: Promise<T | null>) => p.catch(() => null);
    const [areasF, brandsF, retailF] = await Promise.all([
      quiet(loadOptional<AreasFile>("areas.json")),
      quiet(loadOptional<BrandsFile>("brands.json")),
      quiet(loadOptional<RetailBrandsFile>("retail_brands.json")),
    ]);
    return {
      districts: meta?.district_names ?? {},
      stations: new Map((areasF?.stations ?? []).map((s) => [s.id, { en: s.en, tc: s.tc, d: s.d, lon: s.lon, lat: s.lat }])),
      brands: new Map([...(brandsF?.brands ?? []), ...(retailF?.brands ?? [])].map((b) => [b.k, { en: b.en, tc: b.tc }])),
      places: new Map(categories.map((c) => [c.key, c.label])),
      priceBands: meta?.price_bands ?? [],
    };
  }, [meta, categories]);
  /** exactly these place layers on, loading any not loaded yet */
  const showPlaces = useCallback(
    (want: string[]) => {
      setPlacesOn(new Set(want));
      for (const key of want) {
        if (placeData[key] || loadingPlaces.has(key)) continue;
        setLoadingPlaces((s) => new Set(s).add(key));
        loadPlaceCategory(key)
          .then((fc) => setPlaceData((d) => ({ ...d, [key]: fc })))
          .catch(() => setPlacesOn((s) => (s.delete(key), new Set(s))))
          .finally(() => setLoadingPlaces((s) => (s.delete(key), new Set(s))));
      }
    },
    [placeData, loadingPlaces],
  );
  const applyView = useCallback(
    (v: AskView) => {
      closeDetail();
      const m: MapMode = v.mode ?? "shops";
      setMode(m, m === "footfall" ? WHEN[v.when ?? ""] ?? "all" : undefined);
      setLease(v.lease && m === "shops" ? { on: true, floor: v.lease.floor ?? "all", size: v.lease.size ?? "any", rent: v.lease.rent ?? "any" } : LEASE_OFF);
      const f = v.filters ?? {};
      setFilters({ ...DEFAULT_FILTERS, cuisine: f.cuisine ?? "", price: f.price ?? -1, type: f.type ?? "all", streetOnly: !f.allFloors, seat: !!f.seat, prevOnly: !!f.prev, minChanges: f.minChanges ?? 0 });
      showPlaces(v.places ?? []);
      if (v.tool) openTool(v.tool, v.params ?? {});
      else {
        goHome();
        if (narrowRef.current) setDetent("peek");
      }
    },
    [closeDetail, setMode, showPlaces, openTool, goHome, setDetent],
  );
  const runAsk = useCallback(
    async (q: string) => {
      const seq = ++askSeq.current;
      setAsk({ q, status: "loading" });
      if (narrowRef.current) setDetent("half");
      try {
        const [reply, known] = await Promise.all([askMap(q, getLang()), loadKnown()]);
        if (seq !== askSeq.current) return;
        knownRef.current = known;
        const view = cleanView(reply.view, known);
        const notes = [
          reply.note,
          reply.unmatched?.brand ? t("ask.noBrand", { name: reply.unmatched.brand }) : "",
          reply.unmatched?.vs ? t("ask.noBrand", { name: reply.unmatched.vs }) : "",
        ].filter((x): x is string => !!x);
        const apply = !reply.unsupported && !isEmptyView(view);
        if (apply) applyView(view);
        setAsk({ q, status: "done", view, applied: apply, unsupported: !!reply.unsupported, reason: reply.reason, notes });
      } catch (e) {
        if (seq !== askSeq.current) return;
        setAsk({ q, status: "error", error: typeof e === "string" ? (e as AskError) : "unavailable" });
      }
    },
    [loadKnown, applyView, setDetent],
  );
  const askChips = useMemo(
    () => (ask?.status === "done" && knownRef.current ? chipsOf(ask.view, knownRef.current, lang) : []),
    [ask, lang],
  );
  const onAsk = ASK_URL ? runAsk : undefined;

  const examples = useMemo(
    () => EXAMPLE_SHOPS.map((e) => ({ label: t(e.label), unit: all.find((u) => u.en.startsWith(e.start))! })).filter((e) => e.unit),
    [all, lang],
  );

  // what Compare adds for each pinned shopfront: price, MTR, how long shops last nearby, same-cuisine shops around it
  const compareFacts = useMemo(() => {
    const now = all.filter(listedNow);
    return Object.fromEntries(
      pinned.flatMap((id) => {
        const u = byId.get(id);
        if (!u) return [];
        const on = listedNow(u);
        const cu = on && u.cu && u.cu !== "unknown" ? u.cu : "";
        const life = grid ? heatAt(grid, u.lon!, u.lat!) : null;
        return [[id, {
          price: on && u.pr >= 0 && meta?.price_bands[u.pr] ? priceBandLabel(meta.price_bands[u.pr], u.pr) : null,
          listed: on,
          mtr: u.mtr,
          mtrx: u.mtrx,
          life: life?.v ?? null,
          cuisine: cu ? cuisineLabel(cu) : "",
          rivals: now.filter((r) => r.id !== id && (!cu || r.cu === cu) && metres(u.lon!, u.lat!, r.lon!, r.lat!) <= COMPARE_RADIUS).length,
        }]];
      }),
    );
  }, [pinned, byId, all, grid, meta, lang]);

  // shareable view: read the address once the shops are loaded, then keep it in step
  const hashRead = useRef(false);
  useEffect(() => {
    if (!all.length || !handle) return;
    const apply = () => {
      const h = readHash();
      // the address names the map mode (back and forward step through mode changes)
      setMode(h.mode, h.mode === "footfall" ? h.period : undefined);
      setLease(h.lease);
      const u = h.shop != null ? byId.get(h.shop) : undefined;
      if (h.tool) {
        setToolId(h.tool);
        setToolParams(h.params);
      }
      if (u) open(u);
      else if (hashRead.current) closeDetail();
      if (!h.tool && hashRead.current) goHome();
      hashRead.current = true;
    };
    apply();
    window.addEventListener("hashchange", apply);
    return () => window.removeEventListener("hashchange", apply);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, byId, handle]);
  useEffect(() => {
    if (!hashRead.current) return;
    const hash = writeHash(selected?.id ?? null, toolId, toolParams, mode, foot.period, lease);
    if (hash === window.location.hash) return;
    // a new map mode or period is a step back can return to; everything else replaces the entry
    const was = new URLSearchParams(window.location.hash.slice(1));
    const now = new URLSearchParams(hash.slice(1));
    const step = (was.get("mode") ?? "") !== (now.get("mode") ?? "") || (was.get("when") ?? "") !== (now.get("when") ?? "");
    const url = hash || window.location.pathname + window.location.search;
    if (step && !footPlaying) history.pushState(null, "", url);
    else history.replaceState(null, "", url);
  }, [selected, toolId, toolParams, mode, foot.period, footPlaying, lease]);

  if (failed) {
    return (
      <div className="sidebar glass" style={{ padding: 16, bottom: "auto" }}>
        {t("app.loadFailed", { failed })}
      </div>
    );
  }

  const head = (
    <>
      <div className="brand">
        <h1>
          <LogoMark size={20} />
          <span>
            <b>Open</b>Where
          </span>
        </h1>
        <span className="where num">{t("app.where")}</span>
      </div>
      <Search
        district={!meta?.district || meta.district === "Hong Kong" ? t("common.hongKong") : meta.district}
        onActive={setSearching}
        onFocusField={() => narrowRef.current && setDetent("full")}
        onPick={(r) => {
          const props = byId.get(r[0]);
          if (props) open(props);
          if (narrowRef.current) setDetent("peek");
        }}
        onAsk={onAsk}
      />
      {ask && (
        <AskStrip
          state={ask}
          chips={askChips}
          onRemove={(key) => {
            if (ask.status !== "done") return;
            const view = withoutChip(ask.view, key);
            if (ask.applied) applyView(view);
            setAsk({ ...ask, view });
          }}
          onOpen={() => {
            if (ask.status !== "done") return;
            applyView(ask.view);
            setAsk({ ...ask, applied: true });
          }}
          onRetry={() => runAsk(ask.q)}
          onClose={() => {
            askSeq.current++;
            setAsk(null);
          }}
        />
      )}
    </>
  );

  const home = (
    <Home
      onAsk={onAsk}
      meta={meta}
      examples={examples}
      brandExample={{ label: t(EXAMPLE_BRAND.label), open: () => openTool("brands", { brand: EXAMPLE_BRAND.key }) }}
      restaurantsNow={restaurantsNow}
      onExample={(u) => {
        open(u);
        if (narrowRef.current) setDetent("peek");
      }}
      categories={categories}
      placesOn={placesOn}
      loading={loadingPlaces}
      onPlaces={togglePlaces}
      restaurants={restaurants}
      onRestaurants={() => setRestaurants((r) => !r)}
      dark={dark}
      tools={TOOLS}
      onTool={(id) => openTool(id)}
      footOn={foot.on}
      onFootfall={() => {
        setMode(foot.on ? "shops" : "footfall");
        if (narrowRef.current && !foot.on) setDetent("peek");
      }}
      plan={plan.plan}
      onTeams={() => openTeams()}
      onLock={plan.lock}
    />
  );

  const cls = [
    panelOpen ? "panel-open" : "",
    compareOpen && pinned.length ? "compare-open" : "",
    toolId ? "tool-open" : "",
    narrow ? "narrow" : "wide",
    topPanel ? "top-open" : "",
  ].join(" ");

  return (
    <div className={cls} style={{ height: "100%" }}>
      {!meta && <MapVeil />}
      {meta && (
        <MapView
          year={year}
          heat={heat}
          filters={mapFilters}
          heatMeta={meta.heat}
          selectedId={selected?.id ?? null}
          focusIds={pinned}
          pulse={pulse}
          playing={playing}
          dark={dark}
          showUnits={restaurants}
          foot={foot}
          onFoot={(f) => {
            setMode(f.on ? "footfall" : heat ? "lifespan" : "shops", f.period);
            setFootPlaying(false);
          }}
          places={placeLayers}
          insets={insets}
          onSelect={select}
          onHover={setHover}
          onReady={(units, h) => {
            setAll(units);
            setHandle(h);
          }}
          onPlaceHover={setPlaceHover}
          onPlaceClick={(props, at) => {
            detailOpen.current = true;
            setSelected(null);
            setListing(null);
            setPlace({ props, at });
          }}
        />
      )}

      <Sidebar
        narrow={narrow}
        head={head}
        home={home}
        tool={toolView}
        onBack={goHome}
        searching={searching}
        detent={detent}
        onDetent={setDetent}
        onVisible={(px) => (sheetVisible.current = px)}
      />

      <Controls
        mode={mode}
        setMode={setMode}
        filters={filters}
        setFilters={setFilters}
        shown={shown}
        meta={meta}
        appearance={appearance}
        setAppearance={setAppearance}
        plan={plan.plan}
        toolNote={toolLit && activeTool ? activeTool.title : null}
        lease={{ on: lease.on, shown: listings ? leaseShown.length : null, toggle: () => setLease((l) => ({ ...l, on: !l.on })) }}
        onPanel={onTopPanel}
      />

      <div className="mapfoot">
        {foot.on ? (
          <>
            <FootLegend />
            <PeriodBar period={foot.period} setPeriod={setPeriod} playing={footPlaying} setPlaying={setFootPlaying} />
          </>
        ) : (
          <>
            {lease.on ? (
              <LeaseLegend state={lease} set={setLease} data={listings} shown={leaseShown.length} dark={dark} narrow={narrow} />
            ) : (
              <Legend heat={heat} stops={meta?.heat.stops ?? null} district={meta?.heat.district} year={year} />
            )}
            {!heat && <YearBar year={year} setYear={setYear} playing={playing} setPlaying={setPlaying} />}
          </>
        )}
        {pinned.length > 0 && !compareOpen && (
          <button className="iconbtn glass comparebtn" onClick={() => setCompareOpen(true)}>
            <Icon name="compare" />
            <span className="lbl">{t("app.compare")}</span> <span className="count num">{pinned.length}</span>
          </button>
        )}
      </div>
      {compareOpen && pinned.length > 0 && (
        <CompareSheet
          ids={pinned}
          facts={compareFacts}
          onClose={() => setCompareOpen(false)}
          onUnpin={(id) => setPinned((p) => p.filter((x) => x !== id))}
          onOpen={(u) => {
            const props = byId.get(u.id);
            if (props) {
              setCompareOpen(false);
              open(props);
            }
          }}
        />
      )}

      <DetailShell open={panelOpen} tucked={topPanel} narrow={narrow} label={place ? t("app.place") : listing ? t("lease.card") : t("app.shopfront")} onClose={closeDetail}>
        {place ? (
          <PlaceCard
            place={place.props}
            at={place.at}
            category={categoryOf(place.props)}
            dark={dark}
            units={all}
            sameBrand={sameBrand.length || null}
            brandShown={brandShown === place.props.b}
            onShowBrand={() => setBrandShown((b) => (b === place.props.b ? null : place.props.b ?? null))}
            onClose={closeDetail}
            onCheck={() => checkSpot(place.at[0], place.at[1], "")}
          />
        ) : listing ? (
          <ListingCard
            listing={listing}
            district={districtLabel(listing.d, meta?.district_names?.[listing.d] ?? listing.d)}
            sources={listings?.sources ?? []}
            dark={dark}
            onOpenShop={listing.unit != null && byId.has(listing.unit) ? () => open(byId.get(listing.unit!)!) : null}
            onClose={closeDetail}
            saved={shortlist.has(spotKey(listing.lon, listing.lat))}
            saveLocked={shortlist.full && !shortlist.has(spotKey(listing.lon, listing.lat))}
            onSave={() => {
              const key = spotKey(listing.lon, listing.lat);
              if (shortlist.has(key)) shortlist.remove(key);
              else if (shortlist.full) openTeams("shortlist.more");
              else {
                const [main] = namePair(listing.addr);
                shortlist.add({
                  key,
                  kind: "spot",
                  lon: listing.lon,
                  lat: listing.lat,
                  label: `${main || t("lease.card")} · ${listing.rent != null ? t("lease.askingRentShort", { rent: fmt.money(listing.rent) }) : t("lease.askingRentShort", { rent: t("common.noData") })}`,
                });
              }
            }}
          />
        ) : (
          <UnitPanel
            id={selected?.id ?? null}
            links={links}
            onBrand={(k) => {
              if (narrowRef.current) closeDetail();
              openTool("brands", { brand: k });
            }}
            onArea={(ref) => {
              if (narrowRef.current) closeDetail();
              openTool("areas", { area: ref });
            }}
            props={selected}
            pinned={selected ? pinned.includes(selected.id) : false}
            canPin={pinned.length < 3}
            priceBands={meta?.price_bands ?? []}
            rentMeta={meta?.rent ?? null}
            onPin={togglePin}
            onClose={closeDetail}
            onCheck={(u) => checkSpot(u.lon!, u.lat!, u.cu && u.cu !== "unknown" ? u.cu : "")}
            onFootfall={(u) => {
              // Footfall at this shopfront: the pavement outside, close enough to tap for its card
              if (narrowRef.current) closeDetail();
              handle?.flyTo(u.lon!, u.lat!, { zoom: 17.5 });
              handle?.footfall.enter();
            }}
            saved={selected ? shortlist.has(unitKey(selected.id)) : false}
            saveLocked={!!selected && shortlist.full && !shortlist.has(unitKey(selected.id))}
            onSave={() => {
              if (!selected) return;
              const key = unitKey(selected.id);
              if (shortlist.has(key)) shortlist.remove(key);
              else if (shortlist.full) openTeams("shortlist.more");
              else
                shortlist.add({
                  key,
                  kind: "unit",
                  unitId: selected.id,
                  lon: selected.lon!,
                  lat: selected.lat!,
                  label: listedNow(selected) && selected.s ? selected.s : selected.en,
                });
            }}
          />
        )}
      </DetailShell>

      <LazyTeamsSheet narrow={narrow} />

      {hover && !placeHover && !narrow && !foot.on && <Tooltip hover={hover} heat={heat} grid={grid} year={year} priceBands={meta?.price_bands ?? []} />}
      {placeHover && !narrow && (
        <div className="tooltip glass" style={{ left: placeHover.x, top: placeHover.y }}>
          <div>
            <b>{namePair(placeHover.place)[0] || placeHover.place.b || kindLabel(categoryOf(placeHover.place), placeHover.place.k)}</b>
            <div className="muted">
              {namePair(placeHover.place)[1] && (placeHover.place.tc || placeHover.place.en) ? `${namePair(placeHover.place)[1]} · ` : ""}
              {kindLabel(categoryOf(placeHover.place), placeHover.place.k)}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


function Tooltip({
  hover,
  heat,
  grid,
  year,
  priceBands,
}: {
  hover: NonNullable<Hover>;
  heat: boolean;
  grid: HeatGrid | null;
  year: number;
  priceBands: string[];
}) {
  const t = useT();
  const p = hover.props;
  if (p) {
    const n = Number(p.c[year - YEARS[0]]);
    return (
      <div className="tooltip glass" style={{ left: hover.x, top: hover.y }}>
        <PinMark n={n} size={22} hollow={p.l[year - YEARS[0]] === "2"} />
        <div>
          <b>{p.s || t("app.signNotRecorded")}</b>
          <div className="muted num">
            {year < LAST ? t("app.changesByYear", { n, year: String(year) }) : t("app.changesSince", { n })}
            {p.l[p.l.length - 1] === "1" && priceBands[p.pr] ? ` · ${priceBandLabel(priceBands[p.pr], p.pr)}` : ""}
          </div>
        </div>
      </div>
    );
  }
  if (heat && grid) {
    const h = heatAt(grid, hover.lngLat[0], hover.lngLat[1]);
    if (!h || h.v == null) return null;
    return (
      <div className="tooltip glass num" style={{ left: hover.x, top: hover.y }}>
        <div>
          <b>{t("app.heatShare", { p: `${Math.round((1 - h.v) * 100)}%` })}</b>
          <div className="muted">
            {h.median != null ? t("app.heatHalf", { y: h.median.toFixed(1) }) : t("app.heatHalfStill")} · {t("app.heatBasis", { n: h.n })}
          </div>
        </div>
      </div>
    );
  }
  return null;
}

// Keep the loaded sheet mounted so it owns its exit spring and later reopens.
function LazyTeamsSheet({ narrow }: { narrow: boolean }) {
  const { open } = useTeamsSheet();
  const [opened, setOpened] = useState(false);
  useEffect(() => { if (open) setOpened(true); }, [open]);
  return open || opened ? <Suspense fallback={null}><TeamsSheet narrow={narrow} /></Suspense> : null;
}
