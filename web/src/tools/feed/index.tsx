import { useEffect, useMemo, useState } from "react";
import { shortAddress } from "../../components/Search";
import { CUISINES, CUISINE_LABEL } from "../../types";
import { cuisineLabel, districtLabel, fmt as f9, getLang, t, useT, type Key } from "../../i18n";
import { SplitBars } from "../charts";
import { DataNote, Empty, Figure, Group, Locked, Pick, ShowMore, useToolData } from "../common";
import { usePlan } from "../../plan";
import type { ToolProps } from "../types";
import { HowCounted } from "../areas/HowCounted";
import {
  allAreas,
  brandIndex,
  brandName,
  findArea,
  fmt,
  inArea,
  listedNow,
  longMonth,
  pointsOf,
  prevMonth,
  ringBounds,
  ringOverlay,
  shortMonth,
  signParts,
  tickMonth,
  useEnter,
  word,
  type AreasFile,
  type Brand,
  type BrandsFile,
  type FeedFile,
  type Unit,
} from "../areas/data";
import { downloadCsv } from "./csv";
import { nearestBranch, type NearBranch } from "./mine";
import { MineBar } from "./MineBar";
import { useMyBrand } from "../../myBrand";
import { useMyBrands } from "../site/load";
import { brandShort, currentBranches, isRetailBrand } from "../files";
import "./feed.css";

// New and gone: which signs were first listed and which stopped being listed, month by month,
// where the user cares. Address bar: #tool=feed&area=st:12|d:18&cu=japanese&chains=1&mine=1&month=2026-11&list=n|g
// (mine=1: only signs within 500 m of a branch of "my brand", the brand Site check keeps)

interface Ev {
  m: number;
  t: "n" | "g";
  id: number;
  sign: string;
  u: Unit;
  brand: Brand | null;
  /** cuisine group of this sign: from the feed when it says, else that of the shop listed there now */
  cu: string;
  /** near my branches: the nearest one within 500 m (only while that filter is on) */
  near?: NearBranch;
}

const SHORT = 12; // rows shown before "Show all"

// month and number words in the interface language (the areas helpers write English)
const zh = () => getLang() === "zh";
const lm = (ym: string) => (zh() ? f9.month(ym) : longMonth(ym));
const sm = (ym: string) => (zh() ? f9.month(ym) : shortMonth(ym));
const tick = (ym: string) => (zh() ? f9.monthShort(ym) : tickMonth(ym));
const w = (n: number) => (zh() ? String(n) : word(n));
/** an area's name: a district, or "旺角站一帶" for a station area in Chinese */
const areaLabel = (a: { kind: string; en: string; tc?: string; code?: string }) =>
  zh() ? (a.kind === "st" ? t("feed.stationArea", { name: a.tc || a.en }) : a.code ? districtLabel(a.code, a.tc || a.en) : a.tc || a.en) : a.en;

/** a branch of my brand as an address: the shopfront's for a restaurant, the record's for a shop */
const branchAddress = (n: NearBranch) =>
  n.b.kind === "restaurant" ? (zh() && n.b.tc ? n.b.tc : shortAddress(n.b.en)) : shortAddress(n.b.a || (zh() ? n.b.tc || n.b.en : n.b.en || n.b.tc));
/** "120 m from 〈address〉", or "At your branch, 〈address〉" when it is the same spot */
const nearLine = (n: NearBranch) =>
  n.dist < 5 ? t("feed.mineAt", { address: branchAddress(n) }) : t("feed.mineNear", { d: f9.dist(n.dist), address: branchAddress(n) });

function Feed({ ctx }: ToolProps) {
  const t = useT();
  const feed = useToolData<FeedFile>(ctx, "feed.json");
  const areasState = useToolData<AreasFile>(ctx, "areas.json");
  const brandsState = useToolData<BrandsFile>(ctx, "brands.json");
  const [all, setAll] = useState(false);

  const p = ctx.params;
  // the area and chains filters and the CSV are Teams features in the default plans.json; while
  // locked, a link with an area opens all Hong Kong with the locked filters in view
  const { can } = usePlan();
  const canFilter = can("feed.filters");
  const f = feed.status === "ready" ? feed.data : null;
  const areas = useMemo(() => (areasState.status === "ready" ? allAreas(areasState.data) : []), [areasState]);
  const area = canFilter ? findArea(areas, p.area) : undefined;
  const cu = p.cu && p.cu in CUISINE_LABEL ? p.cu : "";
  const chainsOnly = canFilter && p.chains === "1";
  // near my branches: Teams; while locked nothing below loads or runs (retail_brands.json included)
  const canMine = can("feed.mine");
  const mineOn = canMine && p.mine === "1";
  const [mine, setMine] = useMyBrand();
  const myBrands = useMyBrands(ctx, brandsState.status === "ready" ? brandsState.data : brandsState.status === "loading" ? undefined : null, mineOn);
  const myBrand = mineOn && mine && myBrands.brands ? myBrands.brands.find((b) => b.k === mine) ?? null : null;
  const myBranches = useMemo(() => (myBrand ? currentBranches(myBrand, ctx.unitById) : []), [myBrand, ctx.unitById]);
  /** the filter is on and has branches to measure from */
  const mineActive = mineOn && myBranches.length > 0;
  const mIdx = f ? Math.max(0, f.months.indexOf(p.month ?? "")) : 0;
  const month = f?.months[mIdx] ?? "";
  const list: "n" | "g" = p.list === "g" ? "g" : "n";
  const hold = f?.hold_months ?? 3;
  /** months (newest first) not yet counted for "no longer listed" */
  const pending = hold - 1;

  const set = (patch: Record<string, string | null>) => {
    const next: Record<string, string> = { ...p };
    for (const [k, v] of Object.entries(patch)) {
      if (v == null || v === "") delete next[k];
      else next[k] = v;
    }
    ctx.setParams(next);
  };
  useEffect(() => setAll(false), [p.area, p.cu, p.chains, p.mine, p.month, p.list, mine]);

  // every event, with its unit and the brand of the sign the event is about
  const events = useMemo<Ev[]>(() => {
    if (!f || !ctx.units.length) return [];
    const { byKey, atUnit } = brandIndex(brandsState.status === "ready" ? brandsState.data : null);
    const out: Ev[] = [];
    for (const [m, t, id, sign, evCu, evBrand] of f.events) {
      const u = ctx.unitById.get(id);
      if (!u) continue;
      let brand: Brand | null = null;
      if (evBrand !== undefined) {
        // newer feed files name the sign's brand and cuisine themselves
        brand = evBrand ? byKey.get(evBrand) ?? null : null;
      } else {
        // older files: the branch whose span starts (first listed) or ends (no longer listed) at this event
        const ym = f.months[m];
        const spans = atUnit.get(id) ?? [];
        const hit = t === "n" ? spans.find((s) => s.from === ym) : spans.find((s) => s.to === prevMonth(ym)) ?? spans.find((s) => s.to != null && s.to < ym && s.to >= prevMonth(ym, 3));
        brand = hit ? byKey.get(hit.k) ?? null : null;
      }
      out.push({ m, t, id, sign, u, brand, cu: evCu !== undefined ? evCu : u.cu });
    }
    return out;
  }, [f, ctx.units, ctx.unitById, brandsState]);

  const scoped = useMemo(() => {
    const out = events.filter((e) => (!area || inArea(e.u, area)) && (!cu || e.cu === cu) && (!chainsOnly || e.brand));
    if (!mineOn) return out;
    // with the filter on but no brand (or no branch with a position) chosen yet, nothing is near
    if (!mineActive) return [];
    const near: Ev[] = [];
    for (const e of out) {
      if (e.u.lon == null || e.u.lat == null) continue;
      const nb = nearestBranch(myBranches, e.u.lon, e.u.lat, undefined, e.brand && e.brand.k === mine ? e.id : undefined);
      if (nb) near.push({ ...e, near: nb });
    }
    return near;
  }, [events, area, cu, chainsOnly, mineOn, mineActive, myBranches, mine]);

  const series = useMemo(() => {
    const n = new Array(f?.months.length ?? 0).fill(0);
    const g = new Array(f?.months.length ?? 0).fill(0);
    for (const e of scoped) (e.t === "n" ? n : g)[e.m] += 1;
    return { n, g };
  }, [scoped, f]);

  const monthN = useMemo(() => scoped.filter((e) => e.m === mIdx && e.t === "n"), [scoped, mIdx]);
  const monthG = useMemo(() => scoped.filter((e) => e.m === mIdx && e.t === "g"), [scoped, mIdx]);
  const gCounted = mIdx >= pending;
  const rows = list === "n" ? monthN : monthG;

  // ---- the map: the month's first-listed signs as pins, no-longer-listed ones as rings -----------
  useEffect(() => {
    if (!f) return;
    ctx.map.highlight({ primary: monthN.map((e) => e.id), secondary: monthG.map((e) => e.id) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthN, monthG, f, ctx.map]);

  const areaUnits = useMemo(() => (area ? ctx.units.filter((u) => inArea(u, area)) : []), [area, ctx.units]);
  useEffect(() => {
    if (!area) {
      ctx.map.setOverlay("feed-ring", null);
      return;
    }
    ctx.map.setOverlay("feed-ring", ringOverlay(area), { fill: { opacity: 0.04 }, line: { width: 1.5, dashed: true, opacity: 0.6 }, circle: { radius: 4 } });
    if (area.kind === "st" && area.lon != null) ctx.map.fitBounds(ringBounds(area));
    else if (areaUnits.length) ctx.map.fitBounds(pointsOf(areaUnits.filter(listedNow)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [area?.ref, areaUnits.length, ctx.map]);
  useEffect(() => () => ctx.map.setOverlay("feed-ring", null), [ctx.map]);

  const enterRef = useEnter<HTMLDivElement>(`${month}-${list}`);

  if (feed.status !== "ready" || !f) return <DataNote state={feed} missing={t("feed.missing")} />;

  const order = f.months.map((_, i) => f.months.length - 1 - i); // chart runs oldest to newest

  const exportCsv = () => {
    const name = (e: Ev) => {
      const [tc, en] = signParts(e.sign);
      return tc || en ? [tc, en].filter(Boolean).join(" ") : t("record.nameNotOnRecord");
    };
    // the CSV in the interface language: Chinese address first when the interface is Chinese
    const out: (string | number)[][] = [
      ([
        "feed.csvSign", "feed.csvAddress", "feed.csvAddressOther", "feed.csvBrand", "feed.csvCuisine", "feed.csvDistrict", "feed.csvMonth", "feed.csvEvent",
        ...(mineActive ? ["feed.csvNearest", "feed.csvNearestDist"] : []),
      ] as Key[]).map((k) => t(k)),
      ...[...monthN, ...monthG].map((e) => [
        name(e),
        zh() ? e.u.tc : e.u.en,
        zh() ? e.u.en : e.u.tc,
        e.brand ? brandName(e.brand) : "",
        e.cu ? cuisineLabel(e.cu) : "",
        districtLabel(e.u.d, ctx.meta?.district_names?.[e.u.d] ?? e.u.d),
        month,
        e.t === "n" ? t("record.firstListed") : t("record.noLongerListed"),
        ...(mineActive && e.near ? [branchAddress(e.near), Math.round(e.near.dist)] : []),
      ]),
    ];
    const where = (area ? `-${area.en.toLowerCase().replace(/[^a-z0-9]+/g, "-")}` : "") + (mineActive ? "-near-my-branches" : "");
    downloadCsv(`openwhere-new-and-gone-${month}${where}.csv`, out); // i18n-ok: file name, kept language-neutral
  };

  return (
    <div className="fd">
      <div className="fd-filters" role="group" aria-label={t("feed.whereWhat")}>
        {canFilter && (
        <Pick look="chip" on={!!area} value={area?.ref ?? ""} label={area ? areaLabel(area) : t("feed.allHk")} aria={t("feed.area")} onChange={(v) => set({ area: v || null })}>
          <option value="">{t("feed.allHk")}</option>
          <optgroup label={t("feed.districts")}>
            {areas
              .filter((a) => a.kind === "d")
              .sort((a, b) => a.en.localeCompare(b.en))
              .map((a) => (
                <option key={a.ref} value={a.ref}>
                  {areaLabel(a)}
                </option>
              ))}
          </optgroup>
          <optgroup label={t("feed.stationAreas")}>
            {areas
              .filter((a) => a.kind === "st")
              .sort((a, b) => a.en.localeCompare(b.en))
              .map((a) => (
                <option key={a.ref} value={a.ref}>
                  {areaLabel(a)}
                </option>
              ))}
          </optgroup>
        </Pick>
        )}
        <Pick look="chip" on={!!cu} value={cu} label={cu ? cuisineLabel(cu) : t("feed.anyCuisine")} aria={t("feed.cuisine")} onChange={(v) => set({ cu: v || null })}>
          <option value="">{t("feed.anyCuisine")}</option>
          {CUISINES.map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </Pick>
        {canFilter && (
          <label className="fd-toggle">
            <span>{t("feed.chainsOnly")}</span>
            <span className="switch">
              <input type="checkbox" checked={chainsOnly} onChange={(e) => set({ chains: e.target.checked ? "1" : null })} />
              <span />
            </span>
          </label>
        )}
        {canMine && (
          <label className="fd-toggle">
            <span>{t("feed.mineToggle")}</span>
            <span className="switch">
              <input type="checkbox" checked={mineOn} onChange={(e) => set({ mine: e.target.checked ? "1" : null })} />
              <span />
            </span>
          </label>
        )}
      </div>
      <Locked feature="feed.filters" reveal={!!(p.area || p.chains)} />
      <Locked feature="feed.mine" reveal={p.mine === "1"} />
      {mineOn && (
        <MineBar
          brands={myBrands.brands}
          brand={myBrand}
          mine={mine}
          note={
            myBrand
              ? myBranches.length
                ? t(isRetailBrand(myBrand) ? "feed.mineNoteRetail" : "feed.mineNote", { brand: brandShort(myBrand), n: myBranches.length })
                : t("feed.mineNone", { brand: brandShort(myBrand) })
              : null
          }
          onPick={setMine}
        />
      )}

      {!(mineOn && !mineActive) && (
      <>
      <Figure
        n={fmt(monthN.length)}
        label={
          mineOn
            ? t("feed.figureMine", { n: monthN.length, month: lm(month) })
            : area
              ? t("feed.figureArea", { n: monthN.length, area: areaLabel(area), month: lm(month) })
              : t("feed.figure", { n: monthN.length, month: lm(month) })
        }
        sub={gCounted ? t("feed.subGone", { n: monthG.length }) : t("feed.subPending")}
      />

      <Group title={t("feed.byMonth")}>
        <SplitBars
          labels={order.map((i) => lm(f.months[i]))}
          ticks={order.map((i) => tick(f.months[i]))}
          up={order.map((i) => series.n[i])}
          down={order.map((i) => (i < pending ? null : series.g[i]))}
          upLabel={t("record.firstListed")}
          downLabel={t("record.noLongerListed")}
          selected={f.months.length - 1 - mIdx}
          onSelect={(j) => set({ month: order[j] === 0 ? null : f.months[order[j]] })}
          height={96}
          note={t("feed.note", { from: sm(f.months[f.months.length - 1]), to: sm(f.months[0]), hold: w(hold), pending: w(pending) })}
        />
      </Group>

      <Group title={t("feed.signsIn", { month: lm(month) })}>
        <div className="fseg t-seg" role="group" aria-label={t("feed.signsIn", { month: lm(month) })}>
          <button type="button" aria-pressed={list === "n"} onClick={() => set({ list: null })}>
            {t("record.firstListed")}
            <span className="num">{fmt(monthN.length)}</span>
          </button>
          <button type="button" aria-pressed={list === "g"} onClick={() => set({ list: "g" })}>
            {t("record.noLongerListed")}
            <span className="num">{gCounted ? fmt(monthG.length) : "–"}</span>
          </button>
        </div>
        <div ref={enterRef}>
          {list === "g" && !gCounted ? (
            <Empty>{t("feed.pending", { month: lm(month), from: lm(f.months[pending] ?? month) })}</Empty>
          ) : !rows.length ? (
            <Empty>
              {t(
                area || cu || chainsOnly || mineOn
                  ? list === "n" ? "feed.noneNFiltered" : "feed.noneGFiltered"
                  : list === "n" ? "feed.noneN" : "feed.noneG",
                { month: lm(month) },
              )}
            </Empty>
          ) : (
            <ul className="t-rows fd-list">
              {(all ? rows : rows.slice(0, SHORT)).map((e) => {
                const [tc, en] = signParts(e.sign);
                return (
                  <li key={`${e.t}-${e.id}`}>
                    <button type="button" className="t-row" onClick={() => ctx.openUnit(e.id)} aria-current={ctx.selectedUnitId === e.id ? "true" : undefined}>
                      <i className={`fd-mark ${e.t}`} aria-hidden="true" />
                      <span className="t-row-main">
                        {tc || en ? <b>{tc || en}</b> : <b className="none">{t("record.nameNotOnRecord")}</b>}
                        {tc && en && <small>{en}</small>}
                        <span className="t-row-meta">
                          {zh() && e.u.tc ? e.u.tc : shortAddress(e.u.en)}
                        </span>
                        {e.brand && <small>{t("feed.partOf", { brand: brandName(e.brand) })}</small>}
                        {e.near && <small className="fd-near num">{nearLine(e.near)}</small>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {(list === "n" || gCounted) && <ShowMore total={rows.length} shown={SHORT} all={all} onToggle={() => setAll(!all)} />}
        </div>
        <Locked feature="feed.csv">
        <div className="t-actions fd-export">
          <button type="button" className="btn" onClick={exportCsv} disabled={!monthN.length && !monthG.length}>
            {t("feed.export", { month: sm(month) })}
          </button>
          <span className="t-note num">{t(area || cu || chainsOnly || mineOn ? "feed.rowsFiltered" : "feed.rows", { n: monthN.length + monthG.length })}</span>
        </div>
        </Locked>
      </Group>
      </>
      )}

      <HowCounted meta={ctx.meta} hold={hold}>
        <li>
          {t("feed.howArea")} {f.events[0]?.[4] !== undefined ? t("feed.howCuSign") : t("feed.howCuNow")} {t("feed.howChains")}
        </li>
        {canMine && <li>{t("feed.howMine")}</li>}
        <li>{t("feed.howPlaceholder")}</li>
      </HowCounted>
    </div>
  );
}

export default Feed;
