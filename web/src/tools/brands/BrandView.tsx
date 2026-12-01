import { useEffect, useMemo, useRef, useState } from "react";
import { shortAddress } from "../../components/Search";
import { metres } from "../../map/geo";
import { YEARS } from "../../types";
import { cuisineLabel, districtLabel, fmt as f, getLang, namePair, stationLabel, t, useLang, useT } from "../../i18n";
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
  stationSet,
  stayCount,
  tally,
  type AreasFile,
  type Brand,
  type BranchRow,
  type BrandsFile,
  type SearchIndex,
  type Station,
  type Unit,
} from "./model";
import { BrandSearch } from "./Picker";

const NEAR = 200; // metres, for "a branch of the other within"
const MINS = [50, 100, 200, 400];
const ROWS = 12; // list rows before "Show all"

/** the two comparison hues: blue and reddish purple (Okabe–Ito), off the green-to-red change ramp */
const HUES = { light: ["#0072B2", "#CC79A7"], dark: ["#4DA3E0", "#E59BC8"] } as const;

interface Props {
  ctx: ToolContext;
  file: BrandsFile;
  brand: Brand;
  byKey: Map<string, Brand>;
  ix: SearchIndex;
  areas: AreasFile | null;
}

export function BrandView({ ctx, file, brand, byKey, ix, areas }: Props) {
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
  const split = useMemo(() => splitBranches(brand, latest, hold), [brand, latest, hold]);
  const area = parseArea(P.area);
  const seg = P.seg === "gone" ? "gone" : "now";
  const show = P.show === "notin" || P.show === "compare" ? P.show : "";
  const vs = canCompare && P.vs ? byKey.get(P.vs) : undefined;
  const also = canNotIn && P.also ? byKey.get(P.also) : undefined;
  const minRest = MINS.includes(Number(P.min)) ? Number(P.min) : 100;

  const districtName = (code: string) => {
    const en = areas?.districts.find((d) => d.code === code)?.en ?? meta?.district_names?.[code];
    return en ? districtLabel(code, en) : t("brands.district", { code });
  };
  const stationName = (s: Station) => stationLabel(s.en, s.tc);
  const stationById = useMemo(() => new Map((areas?.stations ?? []).map((s) => [s.id, s])), [areas]);
  const areaSt = area?.kind === "s" ? stationById.get(area.id) : undefined;
  const areaLabel = !area ? "" : area.kind === "d" ? districtName(area.code) : areaSt ? stationName(areaSt) : t("brands.stationArea", { id: area.id });

  const nowIds = useMemo(() => split.now.map((r) => r[0]), [split]);
  const nowShown = useMemo(() => split.now.filter((r) => inArea(unitById.get(r[0]), area)), [split, unitById, area]);
  const goneShown = useMemo(() => split.gone.filter((r) => inArea(unitById.get(r[0]), area)), [split, unitById, area]);
  const pendingShown = useMemo(() => split.pending.filter((r) => inArea(unitById.get(r[0]), area)), [split, unitById, area]);

  // ---- compare -------------------------------------------------------------------------------------
  const vsSplit = useMemo(() => (vs ? splitBranches(vs, latest, hold) : null), [vs, latest, hold]);
  const compare = useMemo(() => {
    if (!vs || !vsSplit) return null;
    const a = nowIds.map((id) => unitById.get(id)).filter((u): u is Unit => u?.lon != null);
    const b = vsSplit.now.map((r) => unitById.get(r[0])).filter((u): u is Unit => u?.lon != null);
    let near = 0;
    for (const u of a) if (b.some((v) => metres(u.lon!, u.lat!, v.lon!, v.lat!) <= NEAR)) near += 1;
    const sa = stationSet(a.map((u) => u.id), unitById);
    const sb = stationSet(b.map((u) => u.id), unitById);
    let both = 0;
    for (const s of sa) if (sb.has(s)) both += 1;
    return { a, b, near, both, onlyA: sa.size - both, onlyB: sb.size - both };
  }, [vs, vsSplit, nowIds, unitById]);

  // ---- where it is not --------------------------------------------------------------------------------
  const notIn = useMemo(() => {
    if (!areas || !canNotIn) return null;
    const have = stationSet(nowIds, unitById);
    const alsoHave = also ? stationSet(splitBranches(also, latest, hold).now.map((r) => r[0]), unitById) : new Set<number>();
    const big = areas.stations.filter((s) => s.now >= minRest);
    const rows = big.filter((s) => !have.has(s.id) && !alsoHave.has(s.id)).sort((a, b) => b.now - a.now || a.en.localeCompare(b.en));
    return { rows, big: big.length };
  }, [areas, canNotIn, nowIds, unitById, also, latest, hold, minRest]);

  // ---- the map --------------------------------------------------------------------------------------
  const dark = ctx.dark;
  useEffect(() => {
    if (compare) {
      const [ha, hb] = dark ? HUES.dark : HUES.light;
      ctx.map.highlight({ context: [...compare.a, ...compare.b].map((u) => u.id), dimOthers: true });
      ctx.map.setOverlay(
        "brands-vs",
        {
          type: "FeatureCollection",
          features: [
            ...compare.b.map((u) => pointOf(u, hb)),
            ...compare.a.map((u) => pointOf(u, ha)),
          ],
        },
        { circle: { radius: 5.5 }, onClick: (p) => ctx.openUnit(Number(p.id)) },
      );
    } else {
      ctx.map.setOverlay("brands-vs", null);
      ctx.map.highlight({ primary: nowShown.map((r) => r[0]), secondary: [...goneShown, ...pendingShown].map((r) => r[0]) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compare, nowShown, goneShown, pendingShown, dark]);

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
    const ids = compare
      ? [...compare.a, ...compare.b].map((u) => u.id)
      : nowShown.length
        ? nowShown.map((r) => r[0])
        : [...goneShown, ...pendingShown].map((r) => r[0]);
    const pts = ids.map((id) => unitById.get(id)).filter((u) => u?.lon != null).map((u) => [u!.lon!, u!.lat!] as [number, number]);
    if (!pts.length) return;
    framed.current = key;
    ctx.map.fitBounds(pts, { maxZoom: 16 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brand.k, P.area, vs?.k, unitById.size, compare, nowShown, goneShown, pendingShown]);

  // ---- where it is ------------------------------------------------------------------------------------
  const districts = useMemo(() => tally(nowIds, unitById, (u) => u.d), [nowIds, unitById]);
  const focusDistrict = !area ? null : area.kind === "d" ? area.code : stationById.get(area.id)?.d ?? null;
  const stations = useMemo(
    () => (focusDistrict ? tally(nowIds, unitById, (u) => (u.d === focusDistrict ? String(u.st ?? "") : null)) : []),
    [focusDistrict, nowIds, unitById],
  );

  const year = (y: number) => String(y);
  const net = YEARS.map((_, i) => brand.opened[i] - brand.gone[i]);
  const notCounted = Array.from({ length: hold - 1 }, (_, i) => monthName(addMonths(latest, -hold + 1 + i)));
  const nameA = shortName(brand);
  const nameB = vs ? shortName(vs) : "";
  const [main, second] = namePair(brand);
  const cuLabel = brand.cu ? cuisineLabel(brand.cu) : "";
  // branches the median stay rests on: from the data when it says, else counted here
  const stayN = brand.stay_n ?? stayCount(split.gone, firstMonth);
  const pendingNote = split.pending.length ? t("brands.pendingNote", { n: split.pending.length, day: meta?.latest_file ? dayMonthYear(meta.latest_file) : monthYear(latest) }) : "";

  return (
    <article className="br-view" aria-label={brandName(brand)}>
      {/* 1. name and headline */}
      <Title main={main || brand.k} lines={[second, cuLabel]} />
      <Figure n={fmt(brand.now)} label={t("brands.headline", { n: brand.now })} sub={t("brands.since2016", { n: brand.ever })} />
      {brand.ever < 5 && <Note>{t("brands.smallGroup")}</Note>}

      {/* 2. network by year */}
      <Group title={t("brands.network")}>
        <SplitBars
          labels={YEARS.map(year)}
          ticks={YEARS.map((y) => f.yearTick(y))}
          up={brand.opened}
          down={brand.gone}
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
                  {brand.stay_median_months == null ? <NoData /> : fmtMonths(brand.stay_median_months)}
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
            <BranchList key={`gone${P.area}`} more={brand.next_more} rows={[...goneShown].sort(byToDesc)} ctx={ctx} kind="gone" order={t("brands.recentFirst")} />
          </>
        )}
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
            <NotInTable rows={notIn.rows} cu={brand.cu} cuLabel={cuLabel} hk={areas.hk} ctx={ctx} />
          </>
        )}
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
              <VsFigure hue="a" name={nameA} n={brand.now} />
              <VsFigure hue="b" name={nameB} n={vs.now} />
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
      <HowCounted>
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
      </HowCounted>
    </article>
  );
}

// ---- pieces -------------------------------------------------------------------------------------------

const pointOf = (u: Unit, color: string): GeoJSON.Feature => ({
  type: "Feature",
  properties: { id: u.id, color },
  geometry: { type: "Point", coordinates: [u.lon!, u.lat!] },
});
const byFromDesc = (a: BranchRow, b: BranchRow) => b[1].localeCompare(a[1]) || a[0] - b[0];
const byToDesc = (a: BranchRow, b: BranchRow) => (b[2] ?? "").localeCompare(a[2] ?? "") || a[0] - b[0];
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
/** a brand's name where space is short: the interface language's, else the other */
const shortName = (b: Brand) => namePair(b)[0] || b.k;
function fmtMonths(m: number) {
  const r = Math.round(m);
  if (r < 24) return t("unit.monthsN", { m: r });
  return f.months(r);
}

function PickOther(p: { ix: SearchIndex; exclude: string; label: string; onPick: (b: Brand) => void; autoFocus?: boolean }) {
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

function VsFigure(p: { hue: "a" | "b"; name: string; n: number }) {
  const t = useT();
  return (
    <div className={`br-vs-one ${p.hue}`}>
      <span className="br-vs-name">
        <i aria-hidden="true" />
        {p.name}
      </span>
      <span className="br-vs-n num">{fmt(p.n)}</span>
      <small>{t("brands.vsListedNow")}</small>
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
