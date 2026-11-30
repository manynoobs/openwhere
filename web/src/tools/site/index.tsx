import { useEffect, useMemo, useRef, useState } from "react";
import type { HeatGrid } from "../../data";
import { metres } from "../../map/geo";
import { circlePolygon } from "../../map/geo";
import { shortAddress } from "../../components/Search";
import { spotKey } from "../../shortlist";
import { CUISINE_LABEL, type UnitProps } from "../../types";
import type { ToolDef, ToolProps } from "../types";
import { PLACE_KINDS, SiteCheck, type Place, type PlaceKind, type SiteResult, type SiteState } from "./SiteCheck";

// Site check: what is around a spot. The address bar keeps #site=lon,lat,radius[,cuisine],
// the same form as before the sidebar, so old links still open it.

const listedNow = (u: UnitProps) => u.l[u.l.length - 1] === "1";
const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor((s.length - 1) / 2)];
};

function parse(v: string | undefined): SiteState | null {
  const x = v?.split(",");
  if (!x || x.length < 3 || !x.slice(0, 3).every((n) => n !== "" && Number.isFinite(Number(n)))) return null;
  return {
    lon: Number(x[0]),
    lat: Number(x[1]),
    radius: Math.min(500, Math.max(50, Number(x[2]))),
    cuisine: x[3] && x[3] in CUISINE_LABEL ? x[3] : "",
  };
}
const format = (s: SiteState) =>
  s.lon == null || s.lat == null ? "" : `${s.lon.toFixed(5)},${s.lat.toFixed(5)},${s.radius}${s.cuisine ? `,${s.cuisine}` : ""}`;

function SiteTool({ ctx }: ToolProps) {
  const { units, meta, map } = ctx;
  const [site, setSite] = useState<SiteState>(() => parse(ctx.params.site) ?? { lon: null, lat: null, radius: 200, cuisine: "" });
  const [grid, setGrid] = useState<HeatGrid | null>(null);
  const [places, setPlaces] = useState<Place[]>([]);
  const written = useRef(""); // empty, so a spot in the address bar on arrival is flown to

  useEffect(() => {
    ctx.loadHeatGrid().then(setGrid).catch(() => {});
    ctx
      .loadFacilities()
      .then((fc) =>
        setPlaces(
          fc.features
            .filter((f) => (PLACE_KINDS as readonly string[]).includes(f.properties.k))
            .map((f) => ({ ...f.properties, k: f.properties.k as PlaceKind, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] })),
        ),
      )
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // a spot arriving from outside (a shared link, "Check this spot"): take it and fly there
  useEffect(() => {
    const v = ctx.params.site ?? "";
    if (v === written.current) return;
    const s = parse(v);
    written.current = v;
    if (s) {
      setSite(s);
      map.flyTo(s.lon!, s.lat!);
    }
  }, [ctx.params.site, map]);

  // keep the address bar in step
  useEffect(() => {
    const v = format(site);
    if (v === written.current) return;
    written.current = v;
    ctx.setParams(v ? { site: v } : {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [site]);

  // the map picks spots while the tool is open
  useEffect(() => {
    map.pickPoint((lon, lat, props) => {
      setSite((s) => ({ ...s, lon, lat, cuisine: s.cuisine || (props?.cu && props.cu !== "unknown" ? props.cu : "") }));
      ctx.setSheet("half");
    });
    if (site.lon == null) ctx.setSheet("peek");
    return () => map.pickPoint(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  const cuisineCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const u of units) if (u.cu) c[u.cu] = (c[u.cu] ?? 0) + 1;
    return c;
  }, [units]);

  // the district a site check falls in: that of the nearest shopfront
  const nearest = useMemo(() => {
    if (site.lon == null || site.lat == null || !units.length) return null;
    let best = units[0];
    let bestD = Infinity;
    for (const u of units) {
      const d = metres(site.lon, site.lat, u.lon!, u.lat!);
      if (d < bestD) [best, bestD] = [u, d];
    }
    return best;
  }, [site.lon, site.lat, units]);
  const district = nearest?.d ?? null;

  // the typical spot: around each restaurant listed now in the same district, how many others
  // (of the chosen cuisine) are within the radius
  const typical = useMemo(() => {
    if (district == null) return null;
    const now = units.filter((u) => listedNow(u) && u.d === district);
    const rivals = site.cuisine ? now.filter((u) => u.cu === site.cuisine) : now;
    return median(
      now.map((u) => {
        let n = 0;
        for (const r of rivals) if (r.id !== u.id && metres(u.lon!, u.lat!, r.lon!, r.lat!) <= site.radius) n += 1;
        return n;
      }),
    );
  }, [district, units, site.radius, site.cuisine]);

  const result = useMemo<SiteResult | null>(() => {
    if (site.lon == null || site.lat == null) return null;
    const { lon, lat, radius } = site;
    const near = units
      .map((u) => ({ ...u, dist: metres(lon, lat, u.lon!, u.lat!) }))
      .filter((u) => u.dist <= radius)
      .sort((a, b) => a.dist - b.dist);
    const now = near.filter(listedNow);
    const counts = Object.fromEntries(PLACE_KINDS.map((k) => [k, 0])) as Record<PlaceKind, number>;
    let mtr: SiteResult["mtr"] = null;
    for (const p of places) {
      const d = metres(lon, lat, p.lon, p.lat);
      if (d <= radius) counts[p.k] += 1;
      if (p.k === "mtr" && (!mtr || d < mtr.dist)) mtr = { ...p, dist: d };
    }
    return {
      inside: now,
      comp: site.cuisine ? now.filter((u) => u.cu === site.cuisine) : [],
      prev: near.filter((u) => u.l[u.l.length - 1] === "2").length,
      general: now.filter((u) => u.t === "RL").length,
      light: now.filter((u) => u.t === "RR").length,
      places: counts,
      mtr,
    };
  }, [site, units, places]);

  // on the map: the circle and its centre; competitors as pins on top, other shops inside a little faded
  useEffect(() => {
    if (site.lon == null || site.lat == null || !result) {
      map.setOverlay("site", null);
      map.highlight(null);
      return;
    }
    map.setOverlay(
      "site",
      {
        type: "FeatureCollection",
        features: [
          { type: "Feature", properties: {}, geometry: circlePolygon(site.lon, site.lat, site.radius) },
          { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [site.lon, site.lat] } },
        ],
      },
      { fill: { opacity: 0.06 }, line: { width: 1.5, dashed: true, opacity: 0.7 }, circle: { radius: 7 } },
    );
    map.highlight({ primary: result.comp.map((u) => u.id), context: result.inside.map((u) => u.id) });
  }, [site, result, map]);

  const key = site.lon != null && site.lat != null ? spotKey(site.lon, site.lat) : "";
  return (
    <SiteCheck
      site={site}
      result={result}
      grid={grid}
      typical={typical}
      typicalWhere={district ? meta?.district_names?.[district] ?? null : null}
      district={meta?.heat.district ?? null}
      counts={cuisineCounts}
      priceBands={meta?.price_bands ?? []}
      onChange={setSite}
      onOpen={(u) => ctx.openUnit(u.id)}
      saved={!!key && ctx.shortlist.has(key)}
      onSave={() => {
        if (site.lon == null || site.lat == null) return;
        ctx.shortlist.add({
          key,
          kind: "spot",
          lon: site.lon,
          lat: site.lat,
          label: nearest ? `Near ${shortAddress(nearest.en).replace(/^[^,]*\/F,\s*/i, "")}` : "Spot on the map",
          cuisine: site.cuisine || undefined,
          radius: site.radius,
        });
      }}
    />
  );
}

const tool: ToolDef = {
  id: "site",
  title: "Site check",
  summary: "What is around a spot: competitors, prices, turnover, transport",
  icon: "M10 3.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM10 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM10 1.5v3M10 15.5v3M1.5 10h3M15.5 10h3",
  Component: SiteTool,
};
export default tool;
