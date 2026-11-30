import { useEffect, useMemo, useRef, useState } from "react";
import { shortAddress } from "../../components/Search";
import { metres } from "../../map/geo";
import { CUISINE_LABEL, YEARS } from "../../types";
import { ShareBars, SplitBars } from "../charts";
import { dayMonthYear } from "../common";
import type { ToolContext } from "../types";
import {
  addMonths,
  brandName,
  fmt,
  inArea,
  monthName,
  monthYear,
  nextSign,
  parseArea,
  pct,
  plural,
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
  const P = ctx.params;
  const set = (patch: Record<string, string | null>) => {
    const next: Record<string, string> = { ...ctx.params };
    for (const [k, v] of Object.entries(patch)) {
      if (v) next[k] = v;
      else delete next[k];
    }
    ctx.setParams(next);
  };

  const unitById = ctx.unitById as Map<number, Unit>;
  const meta = ctx.meta;
  const latest = (meta?.latest_file ?? file.generated).slice(0, 7);
  const firstMonth = (meta?.first_file ?? "2016-01").slice(0, 7);
  const hold = file.hold_months;
  const split = useMemo(() => splitBranches(brand, latest, hold), [brand, latest, hold]);
  const area = parseArea(P.area);
  const seg = P.seg === "gone" ? "gone" : "now";
  const show = P.show === "notin" || P.show === "compare" ? P.show : "";
  const vs = P.vs ? byKey.get(P.vs) : undefined;
  const also = P.also ? byKey.get(P.also) : undefined;
  const minRest = MINS.includes(Number(P.min)) ? Number(P.min) : 100;

  const districtName = (code: string) =>
    areas?.districts.find((d) => d.code === code)?.en ?? meta?.district_names?.[code] ?? `District ${code}`;
  const stationById = useMemo(() => new Map((areas?.stations ?? []).map((s) => [s.id, s])), [areas]);
  const areaLabel = !area ? "" : area.kind === "d" ? districtName(area.code) : stationById.get(area.id)?.en ?? `Station area ${area.id}`;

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
    if (!areas) return null;
    const have = stationSet(nowIds, unitById);
    const alsoHave = also ? stationSet(splitBranches(also, latest, hold).now.map((r) => r[0]), unitById) : new Set<number>();
    const big = areas.stations.filter((s) => s.now >= minRest);
    const rows = big.filter((s) => !have.has(s.id) && !alsoHave.has(s.id)).sort((a, b) => b.now - a.now || a.en.localeCompare(b.en));
    return { rows, big: big.length };
  }, [areas, nowIds, unitById, also, latest, hold, minRest]);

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
          properties: { id: s.id, en: s.en },
          geometry: { type: "Point", coordinates: [s.lon, s.lat] },
        })),
      },
      { circle: { radius: 4.5, opacity: 0.9 }, label: { field: "en", minzoom: 12, size: 11.5 }, onClick: (_p, ll) => ctx.map.flyTo(ll[0], ll[1], { zoom: 15 }) },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, notIn, dark]);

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
  const nameA = brand.tc || brand.en || brand.k;
  const nameB = vs ? vs.tc || vs.en || vs.k : "";
  const cuLabel = brand.cu ? CUISINE_LABEL[brand.cu] ?? brand.cu : "";
  const pendingNote = split.pending.length
    ? `${plural(split.pending.length, "branch", "branches")} missing from the ${monthYear(latest)} file ${split.pending.length === 1 ? "is" : "are"} not counted either way yet.`
    : "";

  return (
    <article className="br-view" aria-label={brandName(brand)}>
      {/* 1. name and headline */}
      <header className="br-head">
        <h3 className="br-name">{brand.tc || brand.en || brand.k}</h3>
        {brand.tc && brand.en && <p className="br-en">{brand.en}</p>}
        {cuLabel && <p className="br-cu">{cuLabel}</p>}
        <p className="br-figure">
          <span className="br-big num">{fmt(brand.now)}</span>
          <span className="br-fig-tx">
            {brand.now === 1 ? "branch" : "branches"} listed now
            <small className="num">{fmt(brand.ever)} since 2016</small>
          </span>
        </p>
        {brand.ever < 5 && <p className="br-caveat">Small groups can be unrelated shops sharing a name.</p>}
      </header>

      {/* 2. network by year */}
      <section className="br-group" aria-labelledby="br-h-years">
        <h4 className="br-h" id="br-h-years">Network by year</h4>
        <SplitBars
          labels={YEARS.map(year)}
          ticks={YEARS.map((y) => `’${String(y).slice(2)}`)}
          up={brand.opened}
          down={brand.gone}
          upLabel="First listed"
          downLabel="No longer listed"
          height={120}
        />
        <div className="br-net" aria-label={`Net change: ${YEARS.slice(-3).map((y, i) => `${y} ${signed(net[8 + i])}`).join(", ")}`}>
          <span className="br-net-l">Net change</span>
          {net.slice(-3).map((n, i) => (
            <span key={i} className="num">
              {signed(n)}
            </span>
          ))}
        </div>
        <p className="br-note">
          {YEARS[YEARS.length - 1]} runs to {monthName(latest)}. A branch counts as no longer listed after {words(hold)} months off the list, so
          branches last listed in {notCounted.join(" or ")} are not counted yet. Branches in the first file, {monthYear(firstMonth)}, are not
          counted as first listed.
        </p>
      </section>

      {/* 3. where it is */}
      <section className="br-group" aria-labelledby="br-h-where">
        <h4 className="br-h" id="br-h-where">Where it is</h4>
        {area ? (
          <p className="br-filter">
            <span>
              Showing <b>{areaLabel}</b>
            </span>
            <button type="button" className="linkbtn" onClick={() => set({ area: null })}>
              Show all areas
            </button>
          </p>
        ) : (
          <p className="br-note top">Branches listed now, by district. Choose one to see its station areas.</p>
        )}
        {!districts.length ? (
          <p className="br-note">{unitById.size ? "No branch listed now." : "Loading branches…"}</p>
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
                  label: s.key ? (st ? `${st.en}${on ? " (showing)" : ""}` : `Station area ${s.key}`) : "Not near a station",
                  sub: st?.tc,
                  value: s.n,
                  onClick: s.key ? () => set({ area: on ? `d:${focusDistrict}` : `s:${id}` }) : undefined,
                };
              })}
            />
            <p className="br-note">A station area is the shops within 800 m whose nearest exit belongs to that station.</p>
          </div>
        )}
      </section>

      {/* 4. branches */}
      <section className="br-group" aria-labelledby="br-h-branches">
        <h4 className="br-h" id="br-h-branches">
          Branches{area ? ` in ${areaLabel}` : ""}
        </h4>
        <div className="fseg br-seg" role="group" aria-label="Which branches">
          <button type="button" aria-pressed={seg === "now"} onClick={() => set({ seg: null })}>
            Listed now <span className="num">({fmt(nowShown.length)})</span>
          </button>
          <button type="button" aria-pressed={seg === "gone"} onClick={() => set({ seg: "gone" })}>
            No longer listed <span className="num">({fmt(goneShown.length)})</span>
          </button>
        </div>
        {seg === "now" ? (
          <BranchList key={`now${P.area}`} rows={[...nowShown].sort(byFromDesc)} ctx={ctx} kind="now" order="Newest first" />
        ) : (
          <>
            <p className="br-stay">
              {brand.stay_median_months == null ? (
                <>Median stay: No data. No branch first listed after {monthYear(firstMonth)} is no longer listed.</>
              ) : (
                <>
                  Median stay of branches no longer listed: <b className="num">{fmtMonths(brand.stay_median_months)}</b>
                  <small>
                    from {plural(stayCount(split.gone, firstMonth), "branch", "branches")} first listed after {monthYear(firstMonth)}
                    {area ? ", all areas" : ""}
                  </small>
                </>
              )}
            </p>
            {pendingShown.length > 0 && (
              <>
                <h5 className="br-h5">Missing from the latest file, not counted yet ({fmt(pendingShown.length)})</h5>
                <BranchList key={`p${P.area}`} rows={[...pendingShown].sort(byToDesc)} ctx={ctx} kind="pending" />
              </>
            )}
            {pendingShown.length > 0 && goneShown.length > 0 && <h5 className="br-h5">No longer listed ({fmt(goneShown.length)})</h5>}
            <BranchList key={`gone${P.area}`} rows={[...goneShown].sort(byToDesc)} ctx={ctx} kind="gone" order="Most recent first" />
          </>
        )}
      </section>

      {/* 5. where it is not */}
      <Disclosure
        title="Where it is not"
        open={show === "notin"}
        onToggle={(o) => set({ show: o ? "notin" : show === "notin" ? null : show })}
      >
        {!areas || !notIn ? (
          <p className="br-note">Station area figures are not available.</p>
        ) : (
          <>
            <h5 className="br-h5 lead">Station areas without a {nameA} branch</h5>
            <div className="br-ctl">
              <span id="br-min">Restaurants listed now, at least</span>
              <div className="fseg" role="group" aria-labelledby="br-min">
                {MINS.map((m) => (
                  <button key={m} type="button" aria-pressed={m === minRest} onClick={() => set({ min: m === 100 ? null : String(m) })}>
                    {m}
                  </button>
                ))}
              </div>
            </div>
            <div className="br-ctl">
              <span>Also without</span>
              {also ? (
                <span className="br-chosen">
                  <b>{brandName(also)}</b>
                  <button type="button" className="linkbtn" onClick={() => set({ also: null })}>
                    Remove
                  </button>
                </span>
              ) : (
                <PickOther ix={ix} exclude={brand.k} label="Also without another brand" onPick={(b) => set({ also: b.k })} />
              )}
            </div>
            <p className="br-note">
              {fmt(notIn.rows.length)} of {fmt(notIn.big)} station areas with {minRest} or more restaurants listed now have no {nameA}
              {also ? ` and no ${also.tc || also.en}` : ""} branch listed now. Ordered by restaurants listed now, most first.
            </p>
            <NotInTable rows={notIn.rows} cu={brand.cu} cuLabel={cuLabel} hk={areas.hk} ctx={ctx} />
          </>
        )}
      </Disclosure>

      {/* 6. compare */}
      <Disclosure
        title="Compare with another brand"
        open={show === "compare" || !!vs}
        onToggle={(o) => set(o ? { show: "compare" } : { show: show === "compare" ? null : show, vs: null })}
      >
        {!vs || !compare ? (
          <PickOther ix={ix} exclude={brand.k} label="Compare with another brand" onPick={(b) => set({ vs: b.k, show: "compare" })} autoFocus={!ctx.narrow} />
        ) : (
          <>
            <div className="br-vs">
              <VsFigure hue="a" name={nameA} n={brand.now} />
              <VsFigure hue="b" name={nameB} n={vs.now} />
            </div>
            <dl className="br-facts">
              <div>
                <dt>Station areas with both</dt>
                <dd className="num">{fmt(compare.both)}</dd>
              </div>
              <div>
                <dt>Only {nameA}</dt>
                <dd className="num">{fmt(compare.onlyA)}</dd>
              </div>
              <div>
                <dt>Only {nameB}</dt>
                <dd className="num">{fmt(compare.onlyB)}</dd>
              </div>
              <div>
                <dt>
                  {nameA} branches with a {nameB} branch within {NEAR} m
                </dt>
                <dd className="num">
                  {fmt(compare.near)} <small>of {fmt(compare.a.length)}</small>
                </dd>
              </div>
            </dl>
            <p className="br-note">Branches listed now. Straight-line distance. Station areas count shops within 800 m of a station.</p>
            <p className="br-vs-actions">
              <button type="button" className="linkbtn" onClick={() => set({ vs: null })}>
                Change brand
              </button>
              <button type="button" className="linkbtn" onClick={() => set({ brand: vs.k, vs: brand.k, area: null, seg: null })}>
                Open {nameB}
              </button>
            </p>
          </>
        )}
      </Disclosure>

      {/* how this is counted */}
      <Disclosure title="How this is counted" open={undefined}>
        <ul className="br-how">
          <li>
            From the FEHD licensed restaurant lists, one file a month from {monthYear(firstMonth)} to {monthYear(latest)}
            {meta?.latest_file ? ` (latest file ${dayMonthYear(meta.latest_file)})` : ""}. Brands are grouped by the name on the licence; figures
            are as of {dayMonthYear(file.generated)}.
          </li>
          <li>
            A branch is a shopfront whose sign carries the brand’s name. A brand needs {file.min_branches} or more branches since 2016 at different
            addresses; a hotel or mall block counts once.
          </li>
          <li>
            Licences often drop off the list for a month or two at renewal, so a branch counts as no longer listed only after {words(hold)} months
            off the list. {pendingNote}
          </li>
          <li>A sign that names two brands is counted under the first.</li>
          <li>
            Brands whose shops do not hold restaurant licences, such as many coffee kiosks and takeaway counters, are under-counted or missing.
          </li>
          <li>Station areas, restaurants listed now, the three-year share and street rents come from the Areas figures built from the same files.</li>
        </ul>
      </Disclosure>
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
const words = (n: number) => ["zero", "one", "two", "three", "four", "five", "six"][n] ?? String(n);
function fmtMonths(m: number) {
  const r = Math.round(m);
  if (r < 24) return plural(r, "month");
  const y = Math.floor(r / 12);
  const mo = r % 12;
  return `${y} years${mo ? ` ${mo} month${mo === 1 ? "" : "s"}` : ""}`;
}

function Disclosure(p: { title: string; open: boolean | undefined; onToggle?: (open: boolean) => void; children: React.ReactNode }) {
  return (
    <details
      className="br-disc"
      open={p.open}
      onToggle={(e) => {
        const o = (e.currentTarget as HTMLDetailsElement).open;
        if (p.onToggle && o !== p.open) p.onToggle(o);
      }}
    >
      <summary>
        <span>{p.title}</span>
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m4.5 2.5 3.5 3.5-3.5 3.5" />
        </svg>
      </summary>
      <div className="br-disc-body">{p.children}</div>
    </details>
  );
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
      placeholder="Another brand"
      label={p.label}
      limit={6}
      compact
      autoFocus={p.autoFocus}
    />
  );
}

function VsFigure(p: { hue: "a" | "b"; name: string; n: number }) {
  return (
    <div className={`br-vs-one ${p.hue}`}>
      <span className="br-vs-name">
        <i aria-hidden="true" />
        {p.name}
      </span>
      <span className="br-vs-n num">{fmt(p.n)}</span>
      <small>listed now</small>
    </div>
  );
}

function BranchList(p: { rows: BranchRow[]; ctx: ToolContext; kind: "now" | "gone" | "pending"; order?: string }) {
  const [n, setN] = useState(ROWS);
  const unitById = p.ctx.unitById as Map<number, Unit>;
  if (!p.rows.length)
    return <p className="br-note">{p.kind === "now" ? "No branch listed now here." : p.kind === "gone" ? "None here." : ""}</p>;
  return (
    <>
      {p.order && p.rows.length > 1 && <p className="br-order">{p.order}</p>}
      <ul className="br-branches">
        {p.rows.slice(0, n).map((r) => {
          const u = unitById.get(r[0]);
          const after = nextSign(r[3]);
          return (
            <li key={r[0]}>
              <button type="button" className="br-branch" aria-current={p.ctx.selectedUnitId === r[0] ? "true" : undefined} onClick={() => p.ctx.openUnit(r[0])}>
                <span className="br-addr">{u ? shortAddress(u.en) : `Shop ${r[0]}`}</span>
                {u?.tc && /[\u3400-\u9fff]/.test(u.tc) && <span className="br-addr-tc">{u.tc}</span>}
                <span className="br-when num">
                  {p.kind === "now" ? `First listed ${monthYear(r[1])}` : `Listed ${monthYear(r[1])} – ${monthYear(r[2]!)}`}
                </span>
                {p.kind === "gone" && (
                  <span className="br-next">
                    {after ? (
                      <>
                        Now: {after.first}
                        {after.more > 0 && <small> and {plural(after.more, "other sign")} at this address</small>}
                      </>
                    ) : (
                      "No licence listed now"
                    )}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {p.rows.length > n && (
        <button type="button" className="linkbtn br-more" onClick={() => setN(n + 100 >= p.rows.length ? p.rows.length : n + 100)}>
          {p.rows.length - n > 100 ? `Show 100 more of ${fmt(p.rows.length - n)}` : `Show all ${fmt(p.rows.length)}`}
        </button>
      )}
    </>
  );
}

function NotInTable(p: { rows: Station[]; cu: string; cuLabel: string; hk: AreasFile["hk"]; ctx: ToolContext }) {
  const [all, setAll] = useState(false);
  const shown = all ? p.rows : p.rows.slice(0, ROWS);
  if (!p.rows.length) return <p className="br-note">None at this size.</p>;
  return (
    <>
      <div className="br-table-wrap">
        <table className="br-table">
          <thead>
            <tr>
              <th scope="col">Station area</th>
              <th scope="col" className="n">
                Restau&shy;rants
              </th>
              {p.cu && (
                <th scope="col" className="n" title={p.cuLabel}>
                  Same group
                </th>
              )}
              <th scope="col" className="n wide">
                No longer listed in 3&nbsp;yrs
              </th>
              <th scope="col" className="n">
                Rent /ft²
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((s) => (
              <tr key={s.id}>
                <th scope="row">
                  <button type="button" onClick={() => p.ctx.map.flyTo(s.lon, s.lat, { zoom: 15.2 })}>
                    {s.en}
                    <small>{s.tc}</small>
                  </button>
                </th>
                <td className="n num">{fmt(s.now)}</td>
                {p.cu && <td className="n num">{fmt(s.cu[p.cu] ?? 0)}</td>}
                <td className="n num">{s.gone3 == null ? <span className="nd">No data</span> : pct(s.gone3)}</td>
                <td className="n num">{s.psf == null ? <span className="nd">No data</span> : `$${fmt(s.psf)}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {p.rows.length > ROWS && (
        <button type="button" className="linkbtn br-more" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${fmt(p.rows.length)}`}
        </button>
      )}
      <p className="br-note">
        {p.cu ? `Same group: restaurants listed now in ${p.cuLabel}, this brand’s cuisine group. ` : ""}
        No longer listed in 3 yrs: share of street-level signs first listed that were no longer listed three years later ({pct(p.hk.gone3)} across Hong Kong). Rent: median
        street-level lease, HK$ per sq ft a month{p.hk.psf != null ? ` ($${fmt(p.hk.psf)} across Hong Kong)` : ""}.
      </p>
    </>
  );
}
