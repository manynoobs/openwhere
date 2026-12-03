import { useEffect, useMemo, useRef, useState } from "react";
import { shortAddress } from "../../components/Search";
import { metres } from "../../map/geo";
import { YEARS } from "../../types";
import { cuisineLabel, districtLabel, fmt as f, getLang, namePair, stationLabel, sourceLabel, t, useLang, useT } from "../../i18n";
import { ShareBars, SplitBars } from "../charts";
import { dayMonthYear, Disclosure, Empty, Figure, Group, HowCounted, Locked, Note, NoData, ShowMore, Title } from "../common";
import { usePlan } from "../../plan";
import type { ToolContext } from "../types";
import {
  addMonths,
  brandName,
  fmt,
  countWord,
  inArea,
  monthName,
  monthYear,
  nextSign,
  parseArea,
  pct,
  splitBranches,
  stayCount,
  type AreasFile,
  type BranchRow,
  type BrandsFile,
  type SearchIndex,
  type Station,
  type Unit,
} from "./model";
import { currentBranches, isRetailBrand, type CurrentBrand, type CurrentBranch, type RetailBrandsFile, type RetailBranch, type RetailBrand } from "../files";
import { BrandSearch } from "./Picker";
import { BusyWithout } from "./BusyWithout";

const NEAR = 200; // metres, for "a branch of the other within"
const MINS = [50, 100, 200, 400];
const ROWS = 12; // list rows before "Show all"

/** Slate and warm grey identify the two networks without using the change ramp. */
const HUES = { light: ["#465969", "#9C8170"], dark: ["#A7B8C5", "#C9AD98"] } as const;

interface Props {
  ctx: ToolContext;
  file: BrandsFile;
  brand: CurrentBrand;
  byKey: Map<string, CurrentBrand>;
  ix: SearchIndex<CurrentBrand>;
  retail: RetailBrandsFile | null;
  areas: AreasFile | null;
}

export function BrandView({ ctx, file, brand, byKey, ix, areas, retail }: Props) {
  const t = useT();
  const lang = useLang();
  const P = ctx.params;
  // "Where it is not" and "Compare with another brand" are Teams features in the default plans.json;
  // while locked, a link asking for them opens the brand with the locked row in view
  const { can } = usePlan();
  const canNotIn = can("brands.notin");
  const canCompare = can("brands.compare");
  const set = (patch: Record<string, string | null>) => {
    const next: Record<string, string> = { ...ctx.params };
    for (const [k, v] of Object.entries(patch)) {
      if (v) next[k] = v;
      else delete next[k];
    }
    ctx.setParams(next);
  };

  const unitById = ctx.unitById;
  const meta = ctx.meta;
  const latest = (meta?.latest_file ?? file.generated).slice(0, 7);
  const firstMonth = (meta?.first_file ?? "2016-01").slice(0, 7);
  const hold = file.hold_months;
  const history = isRetailBrand(brand) ? null : brand;
  const split = useMemo(() => history ? splitBranches(history, latest, hold) : { now: [], gone: [], pending: [] }, [history, latest, hold]);
  const area = parseArea(P.area);
  const seg = P.seg === "gone" ? "gone" : "now";
  const show = P.show === "notin" || P.show === "compare" || P.show === "foot" ? P.show : "";
  const vs = canCompare && P.vs ? byKey.get(P.vs) : undefined;
  const also = canNotIn && P.also ? byKey.get(P.also) : undefined;
  const minRest = MINS.includes(Number(P.min)) ? Number(P.min) : 100;

  const districtName = (code: string) => {
    if (code === "unknown") return t("common.noData");
    const en = areas?.districts.find((d) => d.code === code)?.en ?? meta?.district_names?.[code];
    return en ? districtLabel(code, en) : t("brands.district", { code });
  };
  const stationName = (s: Station) => stationLabel(s.en, s.tc);
  const stationById = useMemo(() => new Map((areas?.stations ?? []).map((s) => [s.id, s])), [areas]);
  const areaSt = area?.kind === "s" ? stationById.get(area.id) : undefined;
  const areaLabel = !area ? "" : area.kind === "d" ? districtName(area.code) : areaSt ? stationName(areaSt) : t("brands.stationArea", { id: area.id });

  const nowShown = useMemo(() => split.now.filter((r) => inArea(unitById.get(r[0]), area)), [split, unitById, area]);
  const goneShown = useMemo(() => split.gone.filter((r) => inArea(unitById.get(r[0]), area)), [split, unitById, area]);
  const pendingShown = useMemo(() => split.pending.filter((r) => inArea(unitById.get(r[0]), area)), [split, unitById, area]);

  const current = useMemo(() => currentBranches(brand, unitById), [brand, unitById]);
  const currentShown = useMemo(() => current.filter((r) => !area || (area.kind === "d" ? (r.d ?? "unknown") === area.code : r.st === area.id)), [current, area]);
  // Only derive the second network when the comparison is entitled.
  const compare = useMemo(() => {
    if (!vs) return null;
    const a = current;
    const b = currentBranches(vs, unitById);
    const sa = new Set(a.flatMap((r) => r.st == null ? [] : [r.st]));
    const sb = new Set(b.flatMap((r) => r.st == null ? [] : [r.st]));
    const both = [...sa].filter((id) => sb.has(id)).length;
    const near = a.filter((u) => b.some((v) => metres(u.lon, u.lat, v.lon, v.lat) <= NEAR)).length;
    return { a, b, near, both, onlyA: sa.size - both, onlyB: sb.size - both };
  }, [vs, current, unitById]);

  // ---- where it is not --------------------------------------------------------------------------------
  const notIn = useMemo(() => {
    if (!areas || !canNotIn) return null;
    const have = new Set(current.map((r) => r.st));
    const alsoHave = new Set(also ? currentBranches(also, unitById).map((r) => r.st) : []);
    const big = areas.stations.filter((s) => s.now >= minRest);
    const rows = big.filter((s) => !have.has(s.id) && !alsoHave.has(s.id)).sort((a, b) => b.now - a.now || a.en.localeCompare(b.en));
    return { rows, big: big.length };
  }, [areas, canNotIn, current, unitById, also, minRest]);

  // ---- the map --------------------------------------------------------------------------------------
  const dark = ctx.dark;
  useEffect(() => {
    if (compare) {
      const [ha, hb] = dark ? HUES.dark : HUES.light;
      ctx.map.highlight({ context: [], dimOthers: true });
      ctx.map.setOverlay(
        "brands-vs",
        {
          type: "FeatureCollection",
          features: [
            ...compare.b.map((u) => pointOf(u, hb)),
            ...compare.a.map((u) => pointOf(u, ha)),
          ],
        },
        { circle: { radius: 5.5 }, onClick: (p, ll) => p.kind === "restaurant" ? ctx.openUnit(Number(p.id)) : ctx.map.flyTo(ll[0], ll[1], { zoom: 17 }) },
      );
    } else {
      ctx.map.setOverlay("brands-vs", history ? null : {
        type: "FeatureCollection", features: currentShown.map((r) => pointOf(r, dark ? "#D6D4D0" : "#515354")),
      }, { circle: { radius: 5.5 }, onClick: (_p, ll) => ctx.map.flyTo(ll[0], ll[1], { zoom: 17 }) });
      ctx.map.highlight({ primary: nowShown.map((r) => r[0]), secondary: [...goneShown, ...pendingShown].map((r) => r[0]) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compare, nowShown, goneShown, pendingShown, currentShown, history, dark]);

  useEffect(() => {
    if (show !== "notin" || !notIn) return ctx.map.setOverlay("brands-notin", null);
    ctx.map.setOverlay(
      "brands-notin",
      {
        type: "FeatureCollection",
        features: notIn.rows.map((s) => ({
          type: "Feature",
          properties: { id: s.id, en: stationName(s) },
          geometry: { type: "Point", coordinates: [s.lon, s.lat] },
        })),
      },
      { circle: { radius: 4.5, opacity: 0.9 }, label: { field: "en", minzoom: 12, size: 11.5 }, onClick: (_p, ll) => ctx.map.flyTo(ll[0], ll[1], { zoom: 15 }) },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, notIn, dark, lang]);

  useEffect(
    () => () => {
      ctx.map.setOverlay("brands-vs", null);
      ctx.map.setOverlay("brands-notin", null);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // frame the network when the brand, the area or the comparison changes (once the units are in)
  const framed = useRef("");
  useEffect(() => {
    const key = `${brand.k}|${P.area ?? ""}|${vs?.k ?? ""}`;
    if (framed.current === key) return;
    const pts: [number, number][] = compare
      ? [...compare.a, ...compare.b].map((r) => [r.lon, r.lat])
      : history ? (nowShown.length ? nowShown : [...goneShown, ...pendingShown]).flatMap((r) => {
        const u = unitById.get(r[0]);
        return u?.lon != null && u.lat != null ? [[u.lon, u.lat] as [number, number]] : [];
      }) : currentShown.map((r) => [r.lon, r.lat]);
    if (!pts.length) return;
    framed.current = key;
    ctx.map.fitBounds(pts, { maxZoom: 16 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brand.k, P.area, vs?.k, unitById.size, compare, nowShown, goneShown, pendingShown, currentShown, history]);

  // ---- where it is ------------------------------------------------------------------------------------
  const districts = useMemo(() => tallyCurrent(current, (u) => u.d ?? "unknown"), [current]);
  const focusDistrict = !area ? null : area.kind === "d" ? area.code : stationById.get(area.id)?.d ?? null;
  const stations = useMemo(
    () => (focusDistrict ? tallyCurrent(current, (u) => ((u.d ?? "unknown") === focusDistrict ? String(u.st ?? "") : null)) : []),
    [focusDistrict, current],
  );

  const year = (y: number) => String(y);
  const net = YEARS.map((_, i) => (history?.opened[i] ?? 0) - (history?.gone[i] ?? 0));
  const notCounted = Array.from({ length: hold - 1 }, (_, i) => monthName(addMonths(latest, -hold + 1 + i)));
  const nameA = shortName(brand);
  const nameB = vs ? shortName(vs) : "";
  const [main, second] = namePair(brand);
  const cu = history?.cu ?? "";
  const cuLabel = cu ? cuisineLabel(cu) : "";
  // branches the median stay rests on: from the data when it says, else counted here
  const stayN = history?.stay_n ?? stayCount(split.gone, firstMonth);
  const pendingNote = split.pending.length ? t("brands.pendingNote", { n: split.pending.length, day: meta?.latest_file ? dayMonthYear(meta.latest_file) : monthYear(latest) }) : "";

  return (
    <article className="br-view" aria-label={brandName(brand)}>
      {/* 1. name and headline */}
      <Title main={main || brand.k} lines={[second, cuLabel]} />
      <Figure n={fmt(brand.now)} label={history ? t("brands.headline", { n: brand.now }) : t("brands.mappedBranches")} sub={history ? t("brands.since2016", { n: history.ever }) : undefined} />
      {history ? history.ever < 5 && <Note>{t("brands.smallGroup")}</Note> : <><RetailSources brand={brand as RetailBrand} file={retail} /><Note>{t("brands.noRetailHistory")}</Note></>}

      {/* 2. network by year */}
      {history && <Group title={t("brands.network")}>
        <SplitBars
          labels={YEARS.map(year)}
          ticks={YEARS.map((y) => f.yearTick(y))}
          up={history.opened}
          down={history.gone}
          upLabel={t("brands.firstListed")}
          downLabel={t("brands.noLonger")}
          height={120}
        />
        <div className="br-net" aria-label={t("brands.netAria", { list: YEARS.slice(-3).map((y, i) => `${y} ${signed(net[8 + i])}`).join(getLang() === "zh" ? "，" : ", ") })}>
          <span className="br-net-l">{t("brands.netChange")}</span>
          {net.slice(-3).map((n, i) => (
            <span key={i} className="num">
              {signed(n)}
            </span>
          ))}
        </div>
        <Note>
          {t("brands.networkNote", { year: String(YEARS[YEARS.length - 1]), month: monthName(latest), n: countWord(hold) })}
        </Note>
      </Group>

      }
      {/* 3. where it is */}
      <Group title={t("brands.whereItIs")}>
        {area ? (
          <p className="br-filter">
            <span>
              {t("brands.showing")} <b>{areaLabel}</b>
            </span>
            <button type="button" className="linkbtn" onClick={() => set({ area: null })}>
              {t("brands.showAllAreas")}
            </button>
          </p>
        ) : (
          <Note className="above">{t("brands.byDistrict")}</Note>
        )}
        {!districts.length ? (
          <Empty>{unitById.size ? t("brands.noneNow") : t("brands.loadingBranches")}</Empty>
        ) : (
          <ShareBars
            limit={focusDistrict ? 3 : 6}
            max={districts[0]?.n}
            rows={(focusDistrict ? districts.filter((d) => d.key === focusDistrict) : districts).map((d) => ({
              key: d.key,
              label: districtName(d.key),
              value: d.n,
              onClick: () => set({ area: area?.kind === "d" && area.code === d.key ? null : `d:${d.key}` }),
            }))}
          />
        )}
        {focusDistrict && stations.length > 0 && (
          <div className="br-sub">
            <ShareBars
              limit={8}
              rows={stations.map((s) => {
                const st = s.key ? stationById.get(Number(s.key)) : undefined;
                const id = Number(s.key);
                const on = area?.kind === "s" && area.id === id;
                return {
                  key: s.key || "none",
                  label: s.key ? (st ? (on ? t("brands.stationShowing", { name: stationName(st) }) : stationName(st)) : t("brands.stationArea", { id: s.key })) : t("brands.noStation"),
                  sub: st ? (getLang() === "zh" ? st.en : st.tc) : undefined,
                  value: s.n,
                  onClick: s.key ? () => set({ area: on ? `d:${focusDistrict}` : `s:${id}` }) : undefined,
                };
              })}
            />
          </div>
        )}
      </Group>

      {/* 4. branches */}
      <Group title={area ? t("brands.branchesIn", { area: areaLabel }) : t("brands.branches")}>
        {history ? <>
        <div className="fseg t-seg" role="group" aria-label={t("brands.whichBranches")}>
          <button type="button" aria-pressed={seg === "now"} onClick={() => set({ seg: null })}>
            {t("brands.listedNow")}<span className="num">{fmt(nowShown.length)}</span>
          </button>
          <button type="button" aria-pressed={seg === "gone"} onClick={() => set({ seg: "gone" })}>
            {t("brands.noLonger")}<span className="num">{fmt(goneShown.length)}</span>
          </button>
        </div>
        {seg === "now" ? (
          <BranchList key={`now${P.area}`} rows={[...nowShown].sort(byFromDesc)} ctx={ctx} kind="now" order={t("brands.newestFirst")} />
        ) : (
          <>
            <dl className="t-facts br-stay">
              <div>
                <dt>{t("brands.medianStay")}</dt>
                <dd className="num">
                  {history?.stay_median_months == null ? <NoData /> : fmtMonths(history?.stay_median_months)}
                  <small>
                    {stayN === 0
                      ? t("brands.stayNone", { month: monthYear(firstMonth) })
                      : t("brands.stayFrom", { n: stayN }) + (stayN < 5 ? t("brands.smallSample") : "") + (area ? t("brands.allAreas") : "")}
                  </small>
                </dd>
              </div>
            </dl>
            {pendingShown.length > 0 && (
              <>
                <h5 className="t-sub">{t("brands.pendingHead", { n: pendingShown.length })}</h5>
                <BranchList key={`p${P.area}`} rows={[...pendingShown].sort(byToDesc)} ctx={ctx} kind="pending" />
              </>
            )}
            {pendingShown.length > 0 && goneShown.length > 0 && <h5 className="t-sub">{t("brands.goneHead", { n: goneShown.length })}</h5>}
            <BranchList key={`gone${P.area}`} more={history?.next_more} rows={[...goneShown].sort(byToDesc)} ctx={ctx} kind="gone" order={t("brands.recentFirst")} />
          </>
        )}
        </> : <RetailBranchList key={P.area} rows={currentShown} ctx={ctx} />}
      </Group>

      {/* 5. where it is not */}
      <Locked feature="brands.notin" reveal={show === "notin"} says={t("brands.notInSays", { name: nameA })}>
      <Disclosure
        title={t("brands.notIn")}
        open={show === "notin"}
        onToggle={(o) => set({ show: o ? "notin" : show === "notin" ? null : show })}
      >
        {!areas || !notIn ? (
          <Empty>{t("brands.noAreaFigures")}</Empty>
        ) : (
          <>
            <h5 className="t-sub first">{t("brands.notInHead", { name: nameA })}</h5>
            <div className="t-ctl">
              <span id="br-min">{t("brands.minRestaurants")}</span>
              <div className="fseg" role="group" aria-labelledby="br-min">
                {MINS.map((m) => (
                  <button key={m} type="button" aria-pressed={m === minRest} onClick={() => set({ min: m === 100 ? null : String(m) })}>
                    {m}
                  </button>
                ))}
              </div>
            </div>
            <div className="t-ctl">
              <span>{t("brands.alsoWithout")}</span>
              {also ? (
                <span className="br-chosen">
                  <b>{brandName(also)}</b>
                  <button type="button" className="linkbtn" onClick={() => set({ also: null })}>
                    {t("brands.remove")}
                  </button>
                </span>
              ) : (
                <PickOther ix={ix} exclude={brand.k} label={t("brands.alsoWithoutLabel")} onPick={(b) => set({ also: b.k })} />
              )}
            </div>
            <Note>
              {t("brands.notInNote", {
                n: notIn.rows.length,
                big: notIn.big,
                min: minRest,
                name: nameA,
                also: also ? t("brands.notInAlso", { name: shortName(also) }) : "",
              })}
            </Note>
            <NotInTable rows={notIn.rows} cu={cu} cuLabel={cuLabel} hk={areas.hk} ctx={ctx} />
          </>
        )}
      </Disclosure>

      </Locked>

      {/* 5b. busy streets without it, by the footfall estimate */}
      <Locked feature="brands.footfall" reveal={show === "foot"}>
      <Disclosure
        className="br-foot"
        title={t("ff.br")}
        open={show === "foot"}
        onToggle={(o) => set({ show: o ? "foot" : show === "foot" ? null : show })}
      >
        {show === "foot" && <BusyWithout ctx={ctx} name={nameA} branches={current} area={P.farea} onArea={(id) => set({ farea: id })} />}
      </Disclosure>
      </Locked>

      {/* 6. compare */}
      <Locked feature="brands.compare" reveal={show === "compare" || !!P.vs}>
      <Disclosure
        title={t("brands.compare")}
        open={show === "compare" || !!vs}
        onToggle={(o) => set(o ? { show: "compare" } : { show: show === "compare" ? null : show, vs: null })}
      >
        {!vs || !compare ? (
          <PickOther ix={ix} exclude={brand.k} label={t("brands.compare")} onPick={(b) => set({ vs: b.k, show: "compare" })} autoFocus={!ctx.narrow} />
        ) : (
          <>
            <div className="br-vs">
              <VsFigure hue="a" name={nameA} n={brand.now} mapped={isRetailBrand(brand)} />
              <VsFigure hue="b" name={nameB} n={vs.now} mapped={isRetailBrand(vs)} />
            </div>
            <dl className="t-facts br-facts">
              <div>
                <dt>{t("brands.bothAreas")}</dt>
                <dd className="num">{fmt(compare.both)}</dd>
              </div>
              <div>
                <dt>{t("brands.onlyOne", { name: nameA })}</dt>
                <dd className="num">{fmt(compare.onlyA)}</dd>
              </div>
              <div>
                <dt>{t("brands.onlyOne", { name: nameB })}</dt>
                <dd className="num">{fmt(compare.onlyB)}</dd>
              </div>
              <div>
                <dt>{t("brands.nearBoth", { a: nameA, b: nameB, d: f.metres(NEAR) })}</dt>
                <dd className="num">
                  {t("brands.ofN", { a: compare.near, n: compare.a.length })}
                </dd>
              </div>
            </dl>
            <Note>{t("brands.compareNote")}</Note>
            <p className="br-vs-actions">
              <button type="button" className="linkbtn" onClick={() => set({ vs: null })}>
                {t("brands.changeBrand")}
              </button>
              <button type="button" className="linkbtn" onClick={() => set({ brand: vs.k, vs: brand.k, area: null, seg: null })}>
                {t("brands.openBrand", { name: nameB })}
              </button>
            </p>
          </>
        )}
      </Disclosure>
      </Locked>

      {/* how this is counted */}
      {history ? <HowCounted>
          <li>
            {t("brands.how1", {
              first: monthYear(firstMonth),
              latest: monthYear(latest),
              file: meta?.latest_file ? t("brands.how1File", { day: dayMonthYear(meta.latest_file) }) : "",
              generated: dayMonthYear(file.generated),
            })}
          </li>
          <li>{t("brands.how2", { min: file.min_branches })}</li>
          <li>{t("brands.how3", { n: countWord(hold), pending: pendingNote })}</li>
          <li>{t("brands.how4")}</li>
          <li>{t("brands.how5")}</li>
          <li>{t("brands.how6", { year: String(YEARS[0]), month: monthYear(firstMonth) })}</li>
          {notCounted.length > 0 && <li>{t("brands.how7", { months: notCounted.join(t("brands.or")) })}</li>}
          <li>{t("brands.how8")}</li>
      </HowCounted> : <HowCounted><li>{t("brands.retailHow")}</li></HowCounted>}
    </article>
  );
}

// ---- pieces -------------------------------------------------------------------------------------------

const pointOf = (u: CurrentBranch, color: string): GeoJSON.Feature => ({
  type: "Feature",
  properties: { id: u.kind === "restaurant" ? u.unitId : null, kind: u.kind, color },
  geometry: { type: "Point", coordinates: [u.lon!, u.lat!] },
});
const byFromDesc = (a: BranchRow, b: BranchRow) => b[1].localeCompare(a[1]) || a[0] - b[0];
const byToDesc = (a: BranchRow, b: BranchRow) => (b[2] ?? "").localeCompare(a[2] ?? "") || a[0] - b[0];
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
/** a brand's name where space is short: the interface language's, else the other */
const shortName = (b: CurrentBrand) => namePair(b)[0] || b.k;
function fmtMonths(m: number) {
  const r = Math.round(m);
  if (r < 24) return t("unit.monthsN", { m: r });
  return f.months(r);
}

function PickOther(p: { ix: SearchIndex<CurrentBrand>; exclude: string; label: string; onPick: (b: CurrentBrand) => void; autoFocus?: boolean }) {
  const [q, setQ] = useState("");
  return (
    <BrandSearch
      ix={p.ix}
      query={q}
      onQuery={setQ}
      onPick={(b) => {
        setQ("");
        p.onPick(b);
      }}
      exclude={p.exclude}
      placeholder={t("brands.another")}
      label={p.label}
      limit={6}
      compact
      autoFocus={p.autoFocus}
    />
  );
}

function VsFigure(p: { hue: "a" | "b"; name: string; n: number; mapped?: boolean }) {
  const t = useT();
  return (
    <div className={`br-vs-one ${p.hue}`}>
      <span className="br-vs-name">
        <i aria-hidden="true" />
        {p.name}
      </span>
      <span className="br-vs-n num">{fmt(p.n)}</span>
      <small>{t(p.mapped ? "brands.mappedBranches" : "brands.vsListedNow")}</small>
    </div>
  );
}

/** a branch's address, the interface language's first (English is shortened, as in search) */
function addressLines(u: Unit | undefined, id: number) {
  if (!u) return <b>{t("brands.shop", { id })}</b>;
  const en = shortAddress(u.en);
  const tc = u.tc && /[\u3400-\u9fff]/.test(u.tc) ? u.tc : "";
  const [a, b] = getLang() === "zh" && tc ? [tc, en] : [en, tc];
  return (
    <>
      <b>{a}</b>
      {b && <small>{b}</small>}
    </>
  );
}

function BranchList(p: { rows: BranchRow[]; ctx: ToolContext; kind: "now" | "gone" | "pending"; order?: string; more?: Record<string, number> }) {
  const t = useT();
  const [n, setN] = useState(ROWS);
  const unitById = p.ctx.unitById;
  if (!p.rows.length)
    return p.kind === "pending" ? null : <Empty>{p.kind === "now" ? t("brands.noneHere") : t("brands.noneGoneHere")}</Empty>;
  return (
    <>
      {p.order && p.rows.length > 1 && <p className="t-order">{p.order}</p>}
      <ul className="t-rows">
        {p.rows.slice(0, n).map((r) => {
          const u = unitById.get(r[0]);
          const after = nextSign(r[3], p.more?.[String(r[0])] ?? 0);
          return (
            <li key={r[0]}>
              <button type="button" className="t-row" aria-current={p.ctx.selectedUnitId === r[0] ? "true" : undefined} onClick={() => p.ctx.openUnit(r[0])}>
                <span className="t-row-main">
                {addressLines(u, r[0])}
                <span className="t-row-meta num">
                  {p.kind === "now" ? t("brands.rowFirst", { month: monthYear(r[1]) }) : t("brands.rowSpan", { from: monthYear(r[1]), to: monthYear(r[2]!) })}
                </span>
                {p.kind === "gone" && (
                  <small>
                    {after ? (
                      <>
                        {t("brands.rowNow", { sign: after.first })}
                        {after.more > 0 && t("brands.rowMore", { n: after.more })}
                      </>
                    ) : (
                      t("brands.noLicenceNow")
                    )}
                  </small>
                )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <ShowMore total={p.rows.length} shown={ROWS} all={n > ROWS} onToggle={() => setN(n > ROWS ? ROWS : p.rows.length)} />
    </>
  );
}

function NotInTable(p: { rows: Station[]; cu: string; cuLabel: string; hk: AreasFile["hk"]; ctx: ToolContext }) {
  const t = useT();
  const [all, setAll] = useState(false);
  const shown = all ? p.rows : p.rows.slice(0, ROWS);
  if (!p.rows.length) return <Empty>{t("brands.allHaveBranch")}</Empty>;
  return (
    <>
      <div className="br-table-wrap">
        <table className="br-table">
          <thead>
            <tr>
              <th scope="col">{t("brands.thArea")}</th>
              <th scope="col" className="n">
                {t("brands.thRestaurants")}
              </th>
              {p.cu && (
                <th scope="col" className="n" title={p.cuLabel}>
                  {t("brands.thSame")}
                </th>
              )}
              <th scope="col" className="n wide">
                {t("brands.thGone")}
              </th>
              <th scope="col" className="n">
                {t("brands.thRent")}
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((s) => (
              <tr key={s.id}>
                <th scope="row">
                  <button type="button" onClick={() => p.ctx.map.flyTo(s.lon, s.lat, { zoom: 15.2 })}>
                    {namePair(s)[0]}
                    <small>{namePair(s)[1]}</small>
                  </button>
                </th>
                <td className="n num">{fmt(s.now)}</td>
                {p.cu && <td className="n num">{fmt(s.cu[p.cu] ?? 0)}</td>}
                <td className="n num">{s.gone3 == null ? <NoData /> : pct(s.gone3)}</td>
                <td className="n num">{s.psf == null ? <NoData /> : `$${fmt(s.psf)}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ShowMore total={p.rows.length} shown={ROWS} all={all} onToggle={() => setAll(!all)} />
      <Note>
        {p.cu ? t("brands.tableSame", { cu: p.cuLabel }) : ""}
        {t("brands.tableGone", { p: pct(p.hk.gone3) })}
        {t("brands.tableRent", { hk: p.hk.psf != null ? t("brands.tableRentHk", { v: `$${fmt(p.hk.psf)}` }) : "" })}
      </Note>
    </>
  );
}

function tallyCurrent(rows: CurrentBranch[], keyOf: (r: CurrentBranch) => string | null) {
  const counts = new Map<string, number>();
  rows.forEach((r) => { const key = keyOf(r); if (key != null) counts.set(key, (counts.get(key) ?? 0) + 1); });
  // Rows with no district or station come last, whatever their count.
  const unknown = (key: string) => (key === "unknown" || key === "" ? 1 : 0);
  return [...counts].map(([key, n]) => ({ key, n })).sort((a, b) => unknown(a.key) - unknown(b.key) || b.n - a.n || a.key.localeCompare(b.key));
}
function RetailBranchList({ rows, ctx }: { rows: RetailBranch[]; ctx: ToolContext }) {
  const [all, setAll] = useState(false);
  const t = useT();
  if (!rows.length) return <Empty>{t("brands.noneHere")}</Empty>;
  return (
    <>
      <ul className="t-rows">
        {(all ? rows : rows.slice(0, ROWS)).map((row, i) => {
          const [main, second] = namePair(row);
          return (
            <li key={i}>
              <button type="button" className="t-row" onClick={() => ctx.map.flyTo(row.lon, row.lat, { zoom: 17 })}>
                <span className="t-row-main">
                  <b>{row.a || main || t("common.noData")}</b>
                  {main && row.a && <small>{main}</small>}
                  {second && <small>{second}</small>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <ShowMore total={rows.length} shown={ROWS} all={all} onToggle={() => setAll(!all)} />
    </>
  );
}

function RetailSources({ brand, file }: { brand: RetailBrand; file: RetailBrandsFile | null }) {
  const t = useT();
  const own = brand.sources.some((key) => key.startsWith("loc_"));
  const registerOnly = brand.sources.every((key) => ["igeocom", "drugoffice", "fehd", "fehd_trade"].includes(key));
  return (
    <>
      {!own && <Note>{t(registerOnly ? "brands.sourceRegister" : "brands.sourceMapped")}</Note>}
      {brand.sources.map((key) => {
        const source = file?.sources.find((s) => s.key === key);
        return <Note key={key}>{source ? t("brands.sourceDate", {
          source: sourceLabel(key, source.name),
          date: source.date ? dayMonthYear(source.date) : t("common.noData"),
        }) : t("common.noData")}</Note>;
      })}
    </>
  );
}
