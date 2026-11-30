import { useEffect, useMemo, useState } from "react";
import { shortAddress } from "../../components/Search";
import { CUISINES, CUISINE_LABEL } from "../../types";
import { SplitBars } from "../charts";
import { DataNote, useToolData } from "../common";
import type { ToolDef, ToolProps } from "../types";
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
import { Pick } from "../areas/Pick";
import { downloadCsv } from "./csv";
import "../areas/areas.css";
import "./feed.css";

// New and gone: which signs were first listed and which stopped being listed, month by month,
// where the user cares. Address bar: #tool=feed&area=st:12|d:18&cu=japanese&chains=1&month=2026-11&list=n|g

interface Ev {
  m: number;
  t: "n" | "g";
  id: number;
  sign: string;
  u: Unit;
  brand: Brand | null;
}

const SHORT = 12; // rows shown before "Show all"

function Feed({ ctx }: ToolProps) {
  const feed = useToolData<FeedFile>(ctx, "feed.json");
  const areasState = useToolData<AreasFile>(ctx, "areas.json");
  const brandsState = useToolData<BrandsFile>(ctx, "brands.json");
  const [all, setAll] = useState(false);

  const p = ctx.params;
  const f = feed.status === "ready" ? feed.data : null;
  const areas = useMemo(() => (areasState.status === "ready" ? allAreas(areasState.data) : []), [areasState]);
  const area = findArea(areas, p.area);
  const cu = p.cu && p.cu in CUISINE_LABEL ? p.cu : "";
  const chainsOnly = p.chains === "1";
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
  useEffect(() => setAll(false), [p.area, p.cu, p.chains, p.month, p.list]);

  // every event, with its unit and the brand of the sign the event is about
  const events = useMemo<Ev[]>(() => {
    if (!f || !ctx.units.length) return [];
    const { byKey, atUnit } = brandIndex(brandsState.status === "ready" ? brandsState.data : null);
    const out: Ev[] = [];
    for (const [m, t, id, sign] of f.events) {
      const u = ctx.unitById.get(id) as Unit | undefined;
      if (!u) continue;
      // the branch whose span starts (first listed) or ends (no longer listed) at this event
      const ym = f.months[m];
      const spans = atUnit.get(id) ?? [];
      const hit = t === "n" ? spans.find((s) => s.from === ym) : spans.find((s) => s.to === prevMonth(ym)) ?? spans.find((s) => s.to != null && s.to < ym && s.to >= prevMonth(ym, 3));
      out.push({ m, t, id, sign, u, brand: hit ? byKey.get(hit.k) ?? null : null });
    }
    return out;
  }, [f, ctx.units, ctx.unitById, brandsState]);

  const scoped = useMemo(
    () => events.filter((e) => (!area || inArea(e.u, area)) && (!cu || e.u.cu === cu) && (!chainsOnly || e.brand)),
    [events, area, cu, chainsOnly],
  );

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

  const areaUnits = useMemo(() => (area ? (ctx.units as Unit[]).filter((u) => inArea(u, area)) : []), [area, ctx.units]);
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

  if (feed.status !== "ready" || !f) return <DataNote state={feed} missing="The monthly list has not been built yet." />;

  const order = f.months.map((_, i) => f.months.length - 1 - i); // chart runs oldest to newest

  const exportCsv = () => {
    const name = (e: Ev) => {
      const [tc, en] = signParts(e.sign);
      return tc || en ? [tc, en].filter(Boolean).join(" ") : "Name not on record";
    };
    const out: (string | number)[][] = [
      ["Sign", "Address", "Address (Chinese)", "Brand", "Cuisine (shop listed now)", "District", "Month", "Event"],
      ...[...monthN, ...monthG].map((e) => [
        name(e),
        e.u.en,
        e.u.tc,
        e.brand ? brandName(e.brand) : "",
        e.u.cu ? CUISINE_LABEL[e.u.cu] ?? e.u.cu : "",
        ctx.meta?.district_names?.[e.u.d] ?? e.u.d,
        month,
        e.t === "n" ? "First listed" : "No longer listed",
      ]),
    ];
    const where = area ? `-${area.en.toLowerCase().replace(/[^a-z0-9]+/g, "-")}` : "";
    downloadCsv(`openwhere-new-and-gone-${month}${where}.csv`, out);
  };

  return (
    <div className="aw-tool fd">
      <div className="fd-filters" role="group" aria-label="Where and what">
        <Pick className="fd-pick" value={area?.ref ?? ""} label={area ? area.en : "All Hong Kong"} aria="Area" onChange={(v) => set({ area: v || null })}>
          <option value="">All Hong Kong</option>
          <optgroup label="Districts">
            {areas
              .filter((a) => a.kind === "d")
              .sort((a, b) => a.en.localeCompare(b.en))
              .map((a) => (
                <option key={a.ref} value={a.ref}>
                  {a.en}
                </option>
              ))}
          </optgroup>
          <optgroup label="Station areas">
            {areas
              .filter((a) => a.kind === "st")
              .sort((a, b) => a.en.localeCompare(b.en))
              .map((a) => (
                <option key={a.ref} value={a.ref}>
                  {a.en}
                </option>
              ))}
          </optgroup>
        </Pick>
        <Pick className="fd-pick" value={cu} label={cu ? CUISINE_LABEL[cu] : "Any cuisine"} aria="Cuisine" onChange={(v) => set({ cu: v || null })}>
          <option value="">Any cuisine</option>
          {CUISINES.map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </Pick>
        <label className="fd-toggle">
          <span>Chains only</span>
          <span className="switch">
            <input type="checkbox" checked={chainsOnly} onChange={(e) => set({ chains: e.target.checked ? "1" : null })} />
            <span />
          </span>
        </label>
      </div>

      <div className="aw-lead fd-lead">
        <span className="aw-big num">{fmt(monthN.length)}</span>
        <span>
          {monthN.length === 1 ? "sign" : "signs"} first listed {area ? `in ${area.en} ` : ""}in {longMonth(month)}
          <small className="num">{gCounted ? `${fmt(monthG.length)} no longer listed` : "No longer listed: not counted yet"}</small>
        </span>
      </div>

      <section className="aw-group fd-chart">
        <h4>By month</h4>
        <SplitBars
          labels={order.map((i) => tickMonth(f.months[i]))}
          up={order.map((i) => series.n[i])}
          down={order.map((i) => (i < pending ? null : series.g[i]))}
          upLabel="First listed"
          downLabel="No longer listed"
          selected={f.months.length - 1 - mIdx}
          onSelect={(j) => set({ month: order[j] === 0 ? null : f.months[order[j]] })}
          height={96}
          note={`${longMonth(f.months[f.months.length - 1])} to ${longMonth(f.months[0])}; tap a month to list it. A sign counts as no longer listed after ${word(hold)} months off the list, so the last ${word(pending)} months show new signs only.`}
        />
      </section>

      <section className="aw-group fd-month">
        <div className="fseg fd-seg" role="group" aria-label={`Signs in ${longMonth(month)}`}>
          <button type="button" aria-pressed={list === "n"} onClick={() => set({ list: null })}>
            First listed <span className="num">{fmt(monthN.length)}</span>
          </button>
          <button type="button" aria-pressed={list === "g"} onClick={() => set({ list: "g" })}>
            No longer listed <span className="num">{gCounted ? fmt(monthG.length) : "–"}</span>
          </button>
        </div>
        <div ref={enterRef}>
          {list === "g" && !gCounted ? (
            <p className="tool-note">
              Not counted yet for {longMonth(month)}: a sign missing from this list may still come back after renewal. Signs no longer
              listed are counted from {longMonth(f.months[pending] ?? month)} back.
            </p>
          ) : !rows.length ? (
            <p className="tool-note">
              No sign {list === "n" ? "first listed" : "no longer listed"} in {longMonth(month)} {area || cu || chainsOnly ? "with these filters" : ""}.
            </p>
          ) : (
            <ul className="fd-list">
              {(all ? rows : rows.slice(0, SHORT)).map((e) => {
                const [tc, en] = signParts(e.sign);
                return (
                  <li key={`${e.t}-${e.id}`}>
                    <button type="button" onClick={() => ctx.openUnit(e.id)} aria-pressed={ctx.selectedUnitId === e.id}>
                      <i className={`fd-mark ${e.t}`} aria-hidden="true" />
                      <span className="fd-row">
                        <span className={`fd-sign${tc || en ? "" : " none"}`}>
                          {tc || en ? (
                            <>
                              {tc || en}
                              {tc && en && <small>{en}</small>}
                            </>
                          ) : (
                            "Name not on record"
                          )}
                        </span>
                        <span className="fd-addr">{shortAddress(e.u.en)}</span>
                        {e.brand && <span className="fd-brand">Brand: {brandName(e.brand)}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {rows.length > SHORT && (list === "n" || gCounted) && (
            <button type="button" className="linkbtn fd-more num" onClick={() => setAll(!all)}>
              {all ? "Show first 12" : `Show all ${fmt(rows.length)}`}
            </button>
          )}
        </div>
        <div className="fd-export">
          <button type="button" className="btn" onClick={exportCsv} disabled={!monthN.length && !monthG.length}>
            Export {shortMonth(month)} as CSV
          </button>
          <span className="fine num">
            {fmt(monthN.length + monthG.length)} rows, both lists{area || cu || chainsOnly ? ", with these filters" : ""}
          </span>
        </div>
      </section>

      <HowCounted meta={ctx.meta} hold={hold}>
        <li>
          Area, cuisine and chain filters use the shopfront: its district and station area, and the cuisine of the shop listed there now
          (so a sign no longer listed has a cuisine only when another shop is listed there now). “Chains only” keeps signs that belong to
          a brand with 3 or more branches.
        </li>
        <li>
          A sign whose records hold only a placeholder shows as “Name not on record”. The CSV holds the chosen month’s two lists with the
          filters applied.
        </li>
      </HowCounted>
    </div>
  );
}

const tool: ToolDef = {
  id: "feed",
  title: "New and gone",
  summary: "Which signs were first listed and which stopped, month by month",
  icon: "M6.5 15.5v-11M3.5 7.5l3-3 3 3M13.5 4.5v11M10.5 12.5l3 3 3-3",
  Component: Feed,
};
export default tool;
