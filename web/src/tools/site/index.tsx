import { useEffect, useMemo, useRef, useState } from "react";
import { circlePolygon, metres } from "../../map/geo";
import { shortAddress } from "../../components/Search";
import { useMyBrand } from "../../myBrand";
import { placeHue } from "../../places";
import { spotKey } from "../../shortlist";
import { openTeams, usePlan } from "../../plan";
import { Locked } from "../common";
import { CUISINE_LABEL, type UnitProps } from "../../types";
import { cuisineLabel, districtLabel, getLang, t, useLang } from "../../i18n";
import type { Highlight, ToolProps } from "../types";
import { factGroups, factNotes, type FactSite } from "./facts";
import { useBrands, useMyBrands, useFacilities, useGrid, usePlaceIndex, usePlaceSets, useRent } from "./load";
import { brandName, streetPart, listedNow, nearestExit, network, placesWithin, SITE_PLACES, surroundings, turnover } from "./metrics";
import { usePrint } from "../usePrint";
import { Glance } from "./Glance";
import { SiteCheck, type SiteState } from "./SiteCheck";
import { ChainsGroup, MyBrandGroup, PlacesGroup, RentGroup } from "./SiteExtras";
import { FootGroup } from "./FootGroup";
import { SiteLease } from "../../listings/LeaseGroups";
import { SimilarGroup } from "./SimilarGroup";
import { spotFoot, useAsync } from "../footfall";
import "./site.css";

// Site check: what is around a spot. The address bar keeps #site=lon,lat,radius[,cuisine],
// the same form as before the sidebar, so old links still open it; &mine=<brand> shares the brand.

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

const OTHERS = SITE_PLACES.filter((k) => k !== "food_shop");

function SiteTool({ ctx }: ToolProps) {
  const { units, meta, map } = ctx;
  useLang();
  const all = units;
  // My brand, chains, shops and services, rent and Print are Teams features in the default plans.json
  const { can } = usePlan();
  const canMine = can("site.mybrand");
  const canPlaces = can("site.places");
  const canRent = can("site.rent");
  const [site, setSite] = useState<SiteState>(() => parse(ctx.params.site) ?? { lon: null, lat: null, radius: 200, cuisine: "" });
  const [mine, setMine] = useMyBrand();
  const [openPlace, setOpenPlace] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const grid = useGrid(ctx);
  const facilities = useFacilities(ctx);
  const brands = useBrands(ctx);
  const myBrands = useMyBrands(ctx, brands, canMine);
  const placeIndex = usePlaceIndex(ctx);
  const incomingMine = useRef<string | null>(null);
  const written = useRef(""); // empty, so a spot in the address bar on arrival is flown to
  const { print, page } = usePrint();

  // a brand in a shared link becomes this device's brand
  useEffect(() => {
    const m = ctx.params.mine;
    if (m && m !== mine) {
      incomingMine.current = m;
      setMine(m);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx.params.mine]);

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
    if (incomingMine.current && incomingMine.current !== mine) return;
    incomingMine.current = null;
    const v = format(site);
    if (v === written.current && (ctx.params.mine ?? "") === (v ? mine : "")) return;
    written.current = v;
    ctx.setParams(v ? (mine ? { site: v, mine } : { site: v }) : {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [site, mine]);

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

  const has = site.lon != null && site.lat != null;
  const result = useMemo(
    () => (site.lon != null && site.lat != null ? surroundings(all, site.lon, site.lat, site.radius, site.cuisine) : null),
    [site, all],
  );
  const turn = has && grid ? turnover(grid, meta, site.lon!, site.lat!) : null;
  const mtr = has && facilities ? nearestExit(facilities, site.lon!, site.lat!) : null;
  const brand = (canMine && myBrands.brands && mine && myBrands.brands.find((b) => b.k === mine)) || null;
  const net = useMemo(() => (canMine && brand && site.lon != null && site.lat != null ? network(brand, ctx.unitById, site.lon, site.lat) : null), [canMine, brand, site.lon, site.lat, ctx.unitById]);
  const rent = useRent(ctx, canRent ? site.lon : null, canRent ? site.lat : null, site.radius);

  // footfall at the spot: the class word for everyone; the 300 m figures and the other side only with Teams
  const canFoot = can("site.footfall");
  const foot = useAsync(() => spotFoot(site.lon!, site.lat!, canFoot), has ? `${site.lon},${site.lat},${canFoot ? 1 : 0}` : "");

  // places: six small files at once; the large food shop file after them (on a phone only when asked)
  const [foodAsked, setFoodAsked] = useState(false);
  const sets = usePlaceSets(ctx, has && canPlaces ? (foodAsked ? SITE_PLACES : OTHERS) : []);
  const othersIn = OTHERS.every((k) => sets[k] !== undefined);
  useEffect(() => {
    if (has && othersIn && !ctx.narrow) setFoodAsked(true);
  }, [has, othersIn, ctx.narrow]);

  // on the map: the circle and its centre; competitors as pins on top, other shops inside a little
  // faded, my brand's branches within 1 km as rings
  const hl = useMemo<Highlight | null>(
    () =>
      result
        ? {
            primary: result.comp.map((u) => u.id),
            secondary: net ? net.within1k.flatMap((u) => u.kind === "restaurant" ? [u.unitId] : []) : [],
            context: result.inside.map((u) => u.id),
          }
        : null,
    [result, net],
  );
  useEffect(() => {
    if (site.lon == null || site.lat == null || !hl) {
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
    map.highlight(hl);
  }, [site.lon, site.lat, site.radius, hl, map]);

  useEffect(() => {
    const rows = net?.within1k.filter((u) => u.kind === "retail") ?? [];
    map.setOverlay("site-mine", rows.length ? {
      type: "FeatureCollection",
      features: rows.map((u) => ({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [u.lon, u.lat] } })),
    } : null, {
      circle: { radius: 8, opacity: 0, strokeColor: ctx.dark ? "#f2f2f5" : "#1d1d1f", strokeWidth: 2 },
      onClick: (_p, ll) => map.flyTo(ll[0], ll[1], { zoom: 17.5 }),
    });
  }, [net, map, ctx.dark]);

  // an opened place row shows its places on the map, in its category's colour
  const openSet = openPlace ? sets[openPlace] : null;
  useEffect(() => {
    if (!openPlace || !openSet || site.lon == null || site.lat == null) return map.setOverlay("site-places", null);
    const near = placesWithin(openSet, site.lon, site.lat, site.radius);
    map.setOverlay(
      "site-places",
      {
        type: "FeatureCollection",
        features: near.map((p) => ({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [p.lon, p.lat] } })),
      },
      { color: placeHue(openPlace, ctx.dark), circle: { radius: 5, opacity: 0.95 } },
    );
  }, [openPlace, openSet, site.lon, site.lat, site.radius, ctx.dark, map]);

  const key = has ? spotKey(site.lon!, site.lat!) : "";
  // named after the nearest shopfront's street only when it is close enough to mean that street
  const nearM = nearest && site.lon != null && site.lat != null ? metres(site.lon, site.lat, nearest.lon!, nearest.lat!) : Infinity;
  const label =
    nearest && nearM <= 250
      ? t("site.spotNear", { street: (getLang() === "zh" && zhStreet(nearest.tc)) || streetPart(shortAddress(nearest.en)) })
      : has
        ? t("site.spotAt", { lat: site.lat!.toFixed(4), lon: site.lon!.toFixed(4) })
        : t("site.spotNone");

  const factSite = (): FactSite => ({
    label,
    where: `${site.lat!.toFixed(5)}, ${site.lon!.toFixed(5)}`,
    lon: site.lon!,
    lat: site.lat!,
    cuisine: site.cuisine,
  });
  const radii = { restaurants: site.radius, anchors: site.radius, rent: site.radius };
  const deps = {
    units: all,
    unitById: ctx.unitById,
    meta,
    grid,
    facilities,
    places: sets,
    placeIndex,
    brand: canMine && mine && myBrands.brands === undefined ? undefined : brand,
    mine: canMine ? mine : "",
    retail: myBrands.retail,
    rents: [rent],
    // printed only with Teams' Footfall outside
    foot: canFoot ? [foot === undefined ? undefined : foot?.fact ?? null] : undefined,
    footDetail: true,
  };
  const notes = factNotes(deps, radii, false, !brand);

  const onPrint = async () => {
    if (!can("site.print")) return openTeams("site.print");
    if (!has || printing || (canMine && mine && myBrands.brands === undefined) || (canFoot && foot === undefined)) return;
    setPrinting(true);
    try {
      const { captureMap } = await import("./print");
      const r = site.radius * 1.15;
      const dLat = r / 111_000;
      const dLon = r / (111_000 * Math.cos((site.lat! * Math.PI) / 180));
      const image = await captureMap(
        map,
        [
          [site.lon! - dLon, site.lat! - dLat],
          [site.lon! + dLon, site.lat! + dLat],
        ],
        () => hl && map.highlight(hl),
      );
      print({
        title: t("site.printTitle", { label }),
        subtitle: [
          `${site.lat!.toFixed(5)}, ${site.lon!.toFixed(5)}`,
          t("site.within", { r: String(site.radius) }),
          site.cuisine ? cuisineLabel(site.cuisine) : t("site.anyCuisineLower"),
          brand ? t("site.myBrandLower", { name: brandName(brand) }) : "",
        ]
          .filter(Boolean)
          .join(" · "),
        image,
        sites: [factSite()],
        groups: factGroups([factSite()], deps, radii),
        notes,
      });
    } finally {
      setPrinting(false);
    }
  };

  return (
    <>
      <SiteCheck
        site={site}
        result={result}
        turn={turn}
        mtr={mtr}
        typical={typical}
        typicalWhere={district ? districtLabel(district, meta?.district_names?.[district] ?? district) : null}
        counts={cuisineCounts}
        priceBands={meta?.price_bands ?? []}
        onChange={setSite}
        onOpen={(u: UnitProps) => ctx.openUnit(u.id)}
        saved={!!key && ctx.shortlist.has(key)}
        saveLocked={ctx.shortlist.full && !(!!key && ctx.shortlist.has(key))}
        printLocked={!can("site.print")}
        onSave={() => {
          if (!has) return;
          if (ctx.shortlist.has(key)) return ctx.shortlist.remove(key);
          if (ctx.shortlist.full) return openTeams("shortlist.more");
          ctx.shortlist.add({ key, kind: "spot", lon: site.lon!, lat: site.lat!, label, cuisine: site.cuisine || undefined, radius: site.radius });
        }}
        printing={printing}
        onPrint={onPrint}
        notes={notes}
        glance={
          result &&
          has && (
            <Glance
              lon={site.lon!}
              lat={site.lat!}
              foot={foot}
              near={site.cuisine ? result.comp.length : result.inside.length}
              cuisine={site.cuisine ? cuisineLabel(site.cuisine) : ""}
              radius={site.radius}
              typical={typical}
              turn={turn}
              lease={can("site.lease")}
            />
          )
        }
        foot={
          result &&
          has && (
            <FootGroup
              foot={foot}
              full={canFoot}
              footOn={ctx.mode === "footfall"}
              map={map}
              onShow={() => {
                map.footfall.enter();
                if (ctx.narrow) ctx.setSheet("peek");
              }}
            />
          )
        }
        lease={
          result &&
          has && (
            <Locked feature="site.lease">
              <SiteLease ctx={ctx} lon={site.lon!} lat={site.lat!} />
            </Locked>
          )
        }
        similar={
          result &&
          has && (
            <Locked feature="site.similar">
              <SimilarGroup
                ctx={ctx}
                lon={site.lon!}
                lat={site.lat!}
                names={meta?.district_names}
                onCheck={(lon, lat) => {
                  setSite((s) => ({ ...s, lon, lat }));
                  map.flyTo(lon, lat);
                }}
              />
            </Locked>
          )
        }
        mine={
          result &&
          has && (
            <Locked feature="site.mybrand">
              <MyBrandGroup brands={myBrands.brands} brand={brand} mine={mine} latest={meta?.latest_file} net={net} onPick={setMine} onOpen={(b) => b.kind === "restaurant" ? ctx.openUnit(b.unitId) : map.flyTo(b.lon, b.lat, { zoom: 17.5 })} />
            </Locked>
          )
        }
        more={
          result &&
          has && (
            <>
              <Locked feature="site.chains">
                <ChainsGroup sur={result} brands={brands} onBrand={(k) => ctx.openTool("brands", { brand: k })} />
              </Locked>
              <Locked feature="site.places">
              <PlacesGroup
                lon={site.lon!}
                lat={site.lat!}
                radius={site.radius}
                dark={ctx.dark}
                index={placeIndex}
                sets={sets}
                open={openPlace}
                onOpen={(k) => {
                  if (k === "food_shop") setFoodAsked(true);
                  setOpenPlace(k);
                }}
                onFly={(lon, lat) => map.flyTo(lon, lat, { zoom: 17.5 })}
              />
              </Locked>
              <Locked feature="site.rent">
                <RentGroup rent={rent} radius={site.radius} />
              </Locked>
            </>
          )
        }
      />
      {page}
    </>
  );
}

export default SiteTool;

/** "九龍旺角彌敦道655號地下" -> "旺角彌敦道655號": the street and number of a Chinese address, without the region */
function zhStreet(tc: string | undefined) {
  const m = /([\u4e00-\u9fff]+?(?:道|街|路|里|徑|坊|巷|圍|臺|台)(?:\d+[A-Z]?(?:[-至及]\d+[A-Z]?)?號)?)/.exec(tc ?? "");
  return m ? m[1].replace(/^(香港|九龍|新界)/, "") : "";
}
