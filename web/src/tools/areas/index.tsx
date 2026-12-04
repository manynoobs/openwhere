import { useEffect, useMemo, useState } from "react";
import { DataNote, Locked, useToolData } from "../common";
import { openTeams, usePlan } from "../../plan";
import type { ToolProps } from "../types";
import { usePrint } from "../usePrint";
import { AreaPage } from "./AreaPage";
import { AreaTable, METRIC_KEYS, type Metric, type Row, type Sort } from "./AreaTable";
import { HowCounted } from "./HowCounted";
import { BusiestStreets } from "./BusiestStreets";
import { AreaLease } from "../../listings/LeaseGroups";
import {
  allAreas,
  brandIndex,
  findArea,
  inArea,
  listedNow,
  pointsOf,
  ringBounds,
  ringOverlay,
  shortMonth,
  useEnter,
  type Area,
  type AreaKind,
  type AreasFile,
  type BrandsFile,
  type FeedFile,
} from "./data";
import { districtLabel, fmt, nameOf, useLang, useT } from "../../i18n";
import "./areas.css";

// Areas: how station areas and districts compare, and how one area has changed.
// Address bar: #tool=areas&view=st|d&area=st:12|d:18&sort=now&dir=desc&cols=now,new12

const DEFAULT_COLS: [Metric, Metric] = ["now", "new12"];

function parseCols(v: string | undefined): [Metric, Metric] {
  const x = (v ?? "").split(",").filter((m): m is Metric => (METRIC_KEYS as string[]).includes(m));
  return x.length === 2 && x[0] !== x[1] ? [x[0], x[1]] : DEFAULT_COLS;
}

function Areas({ ctx }: ToolProps) {
  const t = useT();
  const lang = useLang();
  const state = useToolData<AreasFile>(ctx, "areas.json");
  const feed = useToolData<FeedFile>(ctx, "feed.json");
  const brandsState = useToolData<BrandsFile>(ctx, "brands.json");
  const [query, setQuery] = useState("");
  const [printing, setPrinting] = useState(false);
  const { print, page } = usePrint();

  const p = ctx.params;
  // sorting by a figure and "Compared with Hong Kong" are Teams features in the default plans.json;
  // a link with a figure sort opens the table in alphabetical order, its headers marked Teams
  const { can } = usePlan();
  const canSort = can("areas.sort");
  const data = state.status === "ready" ? state.data : null;
  const areas = useMemo(() => (data ? allAreas(data) : []), [data]);
  const area = findArea(areas, p.area);
  const kind: AreaKind = area?.kind ?? (p.view === "d" ? "d" : "st");
  const sort: Sort = canSort && (METRIC_KEYS as string[]).includes(p.sort ?? "") ? (p.sort as Sort) : "name";
  const desc = sort === "name" ? p.dir === "desc" : p.dir !== "asc";
  const cols = parseCols(p.cols);
  const units = ctx.units;

  const set = (patch: Record<string, string | null>) => {
    const next: Record<string, string> = { ...p };
    for (const [k, v] of Object.entries(patch)) {
      if (v == null || v === "") delete next[k];
      else next[k] = v;
    }
    ctx.setParams(next);
  };

  // first listed in the last 12 months, from the monthly feed, by area
  const new12 = useMemo(() => {
    const c = new Map<string, number>();
    let hk = 0;
    if (feed.status !== "ready" || !units.length) return { c, hk, span: "", range: "" };
    const f = feed.data;
    for (const [m, t, id] of f.events) {
      if (m >= 12 || t !== "n") continue;
      const u = ctx.unitById.get(id);
      if (!u) continue;
      hk += 1;
      if (u.st != null) c.set(`st:${u.st}`, (c.get(`st:${u.st}`) ?? 0) + 1);
      c.set(`d:${u.d}`, (c.get(`d:${u.d}`) ?? 0) + 1);
    }
    const range = f.months.length >= 12 ? t("areas.span", { from: shortMonth(f.months[11]), to: shortMonth(f.months[0]) }) : "";
    const span = range ? t("areas.spanLists", { span: range }) : "";
    return { c, hk, span, range };
  }, [feed, units, ctx.unitById, lang]);

  // &only=st:91,st:5: the table narrowed to the areas asked about (Ask the map writes it); "Show all" clears it
  const only = useMemo(() => {
    const refs = (p.only ?? "").split(",").filter((r) => areas.some((a) => a.ref === r && a.kind === kind));
    return refs.length ? new Set(refs) : null;
  }, [p.only, areas, kind]);
  const rows: Row[] = useMemo(
    () => areas.filter((a) => a.kind === kind && (!only || only.has(a.ref))).map((a) => ({ area: a, en: a.en, tc: a.tc, stats: a.stats, new12: new12.c.get(a.ref) ?? 0 })),
    [areas, kind, new12, only],
  );
  const hkRow: Row | null = data ? { area: null, en: "Hong Kong", tc: "香港", stats: data.hk, new12: new12.hk } : null; // i18n-ok: the reference row's names as recorded

  // the open area's restaurants listed now
  const here = useMemo(() => (area ? units.filter((u) => inArea(u, area)) : []), [area, units]);
  const hereNow = useMemo(() => here.filter(listedNow), [here]);

  const chains = useMemo(() => {
    if (!area || brandsState.status !== "ready") return [];
    const { byKey } = brandIndex(brandsState.data);
    const count = new Map<string, number>();
    for (const u of hereNow) if (u.b) count.set(u.b, (count.get(u.b) ?? 0) + 1);
    return area.stats.top
      .map((k) => ({ brand: byKey.get(k)!, n: count.get(k) ?? 0 }))
      .filter((x) => x.brand && x.n > 0)
      .slice(0, 8);
  }, [area, brandsState, hereNow]);

  // ---- the map ------------------------------------------------------------------------------------
  const frame = (a: Area) => {
    if (a.kind === "st" && a.lon != null) ctx.map.fitBounds(ringBounds(a));
    else ctx.map.fitBounds(pointsOf(hereNow.length ? hereNow : here));
  };

  // an area: its ring (station areas) and its restaurants listed now as pins; the rest dim
  useEffect(() => {
    if (!area) return;
    ctx.map.setOverlay("areas-points", null);
    const ring = ringOverlay(area);
    ctx.map.setOverlay("areas-ring", ring, { fill: { opacity: 0.05 }, line: { width: 1.5, dashed: true, opacity: 0.7 }, circle: { radius: 5 } });
    ctx.map.highlight({ primary: hereNow.map((u) => u.id), context: here.filter((u) => !listedNow(u)).map((u) => u.id) });
    if (units.length) frame(area);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [area?.ref, units.length, ctx.map]);

  // the table: every area shown in it as a quiet labelled point; clicking one opens it
  const visibleRefs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => !q || r.en.toLowerCase().includes(q) || r.tc.includes(query.trim())).map((r) => r.area!.ref);
  }, [rows, query]);
  const centroids = useMemo(() => {
    // districts have no centre in areas.json: the median of their restaurants listed now
    const out = new Map<string, [number, number]>();
    if (!data) return out;
    for (const d of data.districts) {
      const us = units.filter((u) => u.d === d.code && listedNow(u) && u.lon != null);
      if (!us.length) continue;
      const lons = us.map((u) => u.lon!).sort((a, b) => a - b);
      const lats = us.map((u) => u.lat!).sort((a, b) => a - b);
      out.set(`d:${d.code}`, [lons[lons.length >> 1], lats[lats.length >> 1]]);
    }
    for (const s of data.stations) out.set(`st:${s.id}`, [s.lon, s.lat]);
    return out;
  }, [data, units]);

  useEffect(() => {
    if (area || !data) return;
    ctx.map.setOverlay("areas-ring", null);
    ctx.map.highlight(null);
    const show = new Set(visibleRefs);
    const features: GeoJSON.Feature[] = [];
    for (const a of areas) {
      const c = centroids.get(a.ref);
      if (a.kind !== kind || !c || !show.has(a.ref)) continue;
      features.push({ type: "Feature", properties: { ref: a.ref, name: nameOf(a) }, geometry: { type: "Point", coordinates: c } });
    }
    ctx.map.setOverlay(
      "areas-points",
      { type: "FeatureCollection", features },
      {
        circle: { radius: kind === "st" ? 4 : 5, opacity: 0.55 },
        label: { field: "name", size: 11, minzoom: kind === "st" ? 12 : 9.5 },
        onClick: (props) => typeof props.ref === "string" && set({ area: props.ref, view: props.ref.startsWith("d:") ? "d" : "st" }),
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [area, data, kind, visibleRefs, centroids, ctx.map, lang]);

  // the areas asked about, framed together
  useEffect(() => {
    if (area || !only || !centroids.size) return;
    const pts = [...only].map((r) => centroids.get(r)).filter((c): c is [number, number] => !!c);
    if (pts.length) ctx.map.fitBounds(pts, { maxZoom: 15 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [area, only, centroids, ctx.map]);

  useEffect(
    () => () => {
      ctx.map.setOverlay("areas-points", null);
      ctx.map.setOverlay("areas-ring", null);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const onPrint = async () => {
    if (!can("areas.vshk")) return openTeams("areas.vshk");
    if (!area || !data || printing) return;
    setPrinting(true);
    try {
      const [{ captureMap }, { areaPrintDoc }] = await Promise.all([import("../site/print"), import("./print")]);
      const points = area.kind === "st" && area.lon != null && area.lat != null ? ringBounds(area) : pointsOf(hereNow.length ? hereNow : here);
      const image = await captureMap(ctx.map, points, () => ctx.map.highlight({
        primary: hereNow.map((u) => u.id), context: here.filter((u) => !listedNow(u)).map((u) => u.id),
      }), { aspectRatio: 3 });
      print(areaPrintDoc(area, data, ctx.meta, image));
    } finally {
      setPrinting(false);
    }
  };

  const enterRef = useEnter<HTMLDivElement>(area?.ref ?? `table-${kind}`);

  if (state.status !== "ready" || !data || !hkRow) return <DataNote state={state} missing={t("areas.missing")} />;
  const hold = data.hold_months;

  return (
    <div className="aw-tool">
      {area ? (
        <AreaPage
          area={area}
          hk={data.hk}
          districtName={area.d && ctx.meta?.district_names?.[area.d] ? districtLabel(area.d, ctx.meta.district_names[area.d]) : null}
          hold={hold}
          bands={ctx.meta?.price_bands ?? []}
          chains={chains}
          enterRef={enterRef}
          onBack={() => set({ area: null, view: area.kind })}
          onShowMap={() => {
            frame(area);
            ctx.setSheet("peek");
          }}
          onFeed={can("feed.filters") ? () => ctx.openTool("feed", { area: area.ref }) : null}
          onBrand={(k) => ctx.openTool("brands", { brand: k })}
          onPrint={onPrint}
          printing={printing}
          printLocked={!can("areas.vshk")}
          foot={<BusiestStreets ctx={ctx} areaRef={area.ref} />}
          lease={
            <Locked feature="areas.lease">
              <AreaLease kind={area.kind} keyId={area.key} lon={area.lon} lat={area.lat} />
            </Locked>
          }
        />
      ) : (
        <div ref={enterRef}>
          {only && (
            <p className="aw-only tool-note">
              {t("ask.only", { names: fmt.list(rows.map((r) => (r.area ? nameOf(r.area) : r.en))) })}{" "}
              <button type="button" className="linkbtn" onClick={() => set({ only: null })}>
                {t("ask.onlyAll")}
              </button>
            </p>
          )}
          <AreaTable
            kind={kind}
            rows={rows}
            hk={hkRow}
            cols={cols}
            sort={sort}
            desc={desc}
            sortLocked={!canSort}
            query={query}
            monthsSpan={new12.span || t("areas.spanFallback")}
            onKind={(k) => {
              setQuery("");
              set({ view: k, only: null });
            }}
            onCols={(c) => set({ cols: c.join(",") === DEFAULT_COLS.join(",") ? null : c.join(","), ...(sort !== "name" && !c.includes(sort as Metric) ? { sort: null, dir: null } : {}) })}
            onSort={(s) => {
              if (s === sort) set({ dir: desc ? "asc" : "desc" });
              else set({ sort: s === "name" ? null : s, dir: null });
            }}
            onQuery={setQuery}
            onOpen={(a) => {
              set({ area: a.ref, view: a.kind });
              ctx.setSheet("half");
            }}
          />
        </div>
      )}
      {page}
      <HowCounted meta={ctx.meta} hold={hold}>
        <li>{t("areas.howNew", { span: new12.range ? t("areas.howNewSpan", { span: new12.range }) : "" })}</li>
      </HowCounted>
    </div>
  );
}

export default Areas;
