import { useEffect, useState } from "react";
import {
  around,
  classOf,
  CLASS_KEYS,
  FLAG_CHECKED,
  lngLatOf,
  loadMeta,
  loadStreets,
  loadUnits,
  nearest,
  NO_LINE,
  NO_STREET,
  times,
  type FootMeta,
  type FootStreets,
  type FootTile,
  type FootUnitRow,
  type Period,
} from "../footfall/data";
import { Swatch } from "../map/footfall/Swatch";
import { metres } from "../map/geo";
import { namePair, t, useT, type Key } from "../i18n";
import type { UnitProps } from "../types";
import "./footfall.css";

// The footfall estimate inside the tools (docs/footfall-brief.md, "Tools"). One shape, FootFact, for
// a shopfront (from units.json) or any spot (from the nearest drawn pavement), and the small pieces
// that show it the way the map's street card does: the class swatch, the class word and the multiple,
// and three bars for the times of week.
//
// A multiple compares a pavement with a typical pavement IN THE SAME DISTRICT (footfall area). Lists
// here never mix districts: they are filtered to one district or grouped by it.

export interface FootFact {
  level: number;
  lunch: number;
  eve: number;
  weekend: number;
  conf: number; // 0 low, 1 medium, 2 high
  checked: boolean; // checked against street photos
  /** share (0..100) of pavement length within 300 m with a lower level; null when not worked out */
  within300: number | null;
  /** the other side of the street, only when both sides are medium or high confidence */
  opp: number | null;
  /** streets.json index, -1 when unnamed */
  street: number;
  /** footfall area (district) the multiple is measured in, when known */
  area: { id: string; en: string; tc: string } | null;
}

export const PERIODS: { p: Exclude<Period, "all">; key: Key; of: (f: FootFact) => number }[] = [
  { p: "wd_lunch", key: "foot.period.lunch", of: (f) => f.lunch },
  { p: "wd_eve", key: "foot.period.eve", of: (f) => f.eve },
  { p: "we_pm", key: "foot.period.weekend", of: (f) => f.weekend },
];
const CONF: Key[] = ["foot.conf.0", "foot.conf.1", "foot.conf.2"];
/** as the street card draws it: log scale, a typical pavement at a third, 8x at full */
const barOf = (level: number) => Math.max(0.04, Math.min(1, Math.log2(1 + level) / Math.log2(9)));

/** "Busy, 2.1×" */
export const classTimes = (level: number) => t("foot.classTimes", { c: t(CLASS_KEYS[classOf(level)]), x: times(level) });
/** "Model, checked against street photos. Confidence: medium." */
export const howLine = (f: Pick<FootFact, "checked" | "conf">) =>
  t("foot.howLine", { how: t(f.checked ? "foot.how.checked" : "foot.how.model"), conf: t(CONF[Math.min(2, Math.max(0, f.conf))]) });
/** a district's name in the language in force */
export const areaName = (a: { en: string; tc: string } | null) => (a ? namePair(a)[0] : "");
export const listedNow = (u: UnitProps) => u.l[u.l.length - 1] === "1";

function areaOf(meta: FootMeta | null, streets: FootStreets | null, street: number) {
  const id = street >= 0 ? streets?.streets[street]?.area : undefined;
  const a = id ? meta?.areas.find((x) => x.id === id) : undefined;
  return a ? { id: a.id, en: a.en, tc: a.tc } : null;
}

/** a shopfront's estimate from units.json; null when it has no entry (shown as "No data") */
export async function unitFact(id: number): Promise<FootFact | null> {
  const [units, streets, meta] = await Promise.all([loadUnits(), loadStreets(), loadMeta()]);
  const r: FootUnitRow | undefined = units.units[String(id)];
  if (!r) return null;
  return {
    level: r[0],
    lunch: r[1],
    eve: r[2],
    weekend: r[3],
    conf: r[4],
    checked: r[5] === 1,
    within300: r[6],
    opp: r[7],
    street: r[8],
    area: areaOf(meta, streets, r[8]),
  };
}

// ---- a spot ----------------------------------------------------------------------------------------

/** metres of one line's pavement within `r` of a point: each piece between two points counts when its middle is within r */
function lengthWithin(tile: FootTile, line: number, lng: number, lat: number, r: number) {
  let sum = 0;
  const f = tile.first[line];
  let a = lngLatOf(tile, f);
  for (let p = f + 1; p < f + tile.n[line]; p++) {
    const b = lngLatOf(tile, p);
    if (metres(lng, lat, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2) <= r) sum += metres(a[0], a[1], b[0], b[1]);
    a = b;
  }
  return sum;
}

export interface NearStreet {
  street: number;
  en: string;
  tc: string;
  /** length-weighted level of its pavement within 300 m */
  level: number;
  /** metres of it within 300 m */
  m: number;
  /** tile line ids, for highlightLines */
  ids: number[];
  /** its pavement's points within 300 m, to frame it */
  pts: [number, number][];
}

export interface SpotFoot {
  fact: FootFact;
  /** the line at the spot, for highlightLines */
  id: number;
  /** busiest named streets within 300 m in the same district, busiest first (up to 5); [] when not asked */
  busiest: NearStreet[];
}

export const NEAR = 300;
const MIN_STREET_M = 40; // a street needs this much pavement within 300 m to be listed

/**
 * The estimate at a spot: the nearest drawn pavement within 40 m. With `full`, also where it stands
 * among pavement within 300 m (by length, same district only) and the busiest named streets there.
 */
export async function spotFoot(lng: number, lat: number, full: boolean): Promise<SpotFoot | null> {
  const [hit, streets, meta] = await Promise.all([nearest(lng, lat, 40), loadStreets(), loadMeta()]);
  if (!hit) return null;
  const { tile, line } = hit;
  const sIx = tile.street[line] === NO_STREET ? -1 : tile.street[line];
  const level = tile.level[line] / 100;
  const fact: FootFact = {
    level,
    lunch: tile.lunch[line] / 100,
    eve: tile.eve[line] / 100,
    weekend: tile.weekend[line] / 100,
    conf: tile.conf[line],
    checked: (tile.flags[line] & FLAG_CHECKED) !== 0,
    within300: null,
    opp: null,
    street: sIx,
    area: areaOf(meta, streets, sIx),
  };
  const out: SpotFoot = { fact, id: tile.id[line], busiest: [] };
  if (!full) return out;

  const lines = await around(lng, lat, NEAR);
  // the other side: the line the tile names across the same street, when both sides are medium or high confidence
  const oppId = tile.opp?.[line] ?? NO_LINE;
  if (oppId !== NO_LINE && tile.conf[line] >= 1) {
    const o = lines.find((x) => x.tile.id[x.line] === oppId);
    if (o && o.tile.conf[o.line] >= 1) fact.opp = o.tile.level[o.line] / 100;
  }
  const streetOf = (tl: FootTile, l: number) => (tl.street[l] === NO_STREET ? -1 : tl.street[l]);
  const pieces = lines
    .map(({ tile: tl, line: l }) => ({ tl, l, s: streetOf(tl, l), m: lengthWithin(tl, l, lng, lat, NEAR) }))
    .filter((x) => x.m > 0);
  // the district: the spot's own street's, else the one holding most named pavement here
  let area = fact.area?.id ?? null;
  if (!area) {
    const by = new Map<string, number>();
    for (const x of pieces) if (x.s >= 0) by.set(streets.streets[x.s].area, (by.get(streets.streets[x.s].area) ?? 0) + x.m);
    area = [...by].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    fact.area = area ? areaOf(meta, streets, pieces.find((x) => x.s >= 0 && streets.streets[x.s].area === area)!.s) : null;
  }
  // pavement of another district is left out; unnamed pavement has no district and is kept
  const same = pieces.filter((x) => x.s < 0 || !area || streets.streets[x.s].area === area);
  const total = same.reduce((a, x) => a + x.m, 0);
  const lower = same.reduce((a, x) => a + (x.tl.level[x.l] / 100 < level ? x.m : 0), 0);
  fact.within300 = total > 0 ? Math.round((lower / total) * 100) : null;

  const byStreet = new Map<number, NearStreet & { sum: number }>();
  for (const x of same) {
    if (x.s < 0) continue;
    const st = streets.streets[x.s];
    let e = byStreet.get(x.s);
    if (!e) byStreet.set(x.s, (e = { street: x.s, en: st.en, tc: st.tc, level: 0, m: 0, sum: 0, ids: [], pts: [] }));
    e.m += x.m;
    e.sum += x.m * (x.tl.level[x.l] / 100);
    e.ids.push(x.tl.id[x.l]);
    const f = x.tl.first[x.l];
    for (let p = f; p < f + x.tl.n[x.l]; p++) {
      const ll = lngLatOf(x.tl, p);
      if (metres(lng, lat, ll[0], ll[1]) <= NEAR) e.pts.push(ll);
    }
  }
  out.busiest = [...byStreet.values()]
    .filter((e) => e.m >= MIN_STREET_M)
    .map(({ sum, ...e }) => ({ ...e, level: sum / e.m }))
    .sort((a, b) => b.level - a.level || a.en.localeCompare(b.en))
    .slice(0, 5);
  return out;
}

// ---- hooks --------------------------------------------------------------------------------------------

/** undefined while loading, null when there is no estimate */
export function useAsync<T>(make: () => Promise<T | null>, key: string): T | null | undefined {
  const [v, setV] = useState<{ key: string; v: T | null } | null>(null);
  useEffect(() => {
    if (!key) return;
    let live = true;
    make()
      .then((x) => live && setV({ key, v: x }))
      .catch(() => live && setV({ key, v: null }));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return v && v.key === key ? v.v : undefined;
}

/** one estimate per site, for the Shortlist compare and its CSV: a shopfront's from units.json, a spot's from the nearest pavement */
export function useFootFacts(sites: { lon: number; lat: number; unitId?: number }[]): (FootFact | null | undefined)[] {
  const key = sites.map((s) => (s.unitId != null ? `u${s.unitId}` : `${s.lon},${s.lat}`)).join(";");
  const [v, setV] = useState<{ key: string; r: (FootFact | null)[] } | null>(null);
  useEffect(() => {
    let live = true;
    Promise.all(
      sites.map((s) => (s.unitId != null ? unitFact(s.unitId) : spotFoot(s.lon, s.lat, false).then((x) => x?.fact ?? null)).catch(() => null)),
    ).then((r) => live && setV({ key, r }));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return v && v.key === key ? v.r : sites.map(() => undefined);
}

// ---- pieces ---------------------------------------------------------------------------------------------

/** the swatch, the class word and what it is: the street card's figure */
export function FootFigure({ level, sub }: { level: number; sub?: string }) {
  const t = useT();
  const c = classOf(level);
  return (
    <div className="ffc-fig fft-fig">
      <Swatch c={c} />
      <div>
        <b>{t(CLASS_KEYS[c])}</b>
        {sub && <small className="num">{sub}</small>}
      </div>
    </div>
  );
}

/** the three times of week as the street card's bars */
export function FootBars({ f }: { f: FootFact }) {
  const t = useT();
  return (
    <ul className="ffc-bars fft-bars num" aria-label={t("foot.byPeriod")}>
      {PERIODS.map(({ p, key, of }) => (
        <li key={p}>
          <span className="ffc-bl">{t(key)}</span>
          <span className="ffc-bar" aria-hidden="true">
            <i style={{ width: `${barOf(of(f)) * 100}%` }} />
          </span>
          <span className="ffc-bv">{times(of(f))}</span>
        </li>
      ))}
    </ul>
  );
}

/** this side and the other, as two estimates side by side (never a verdict) */
export function FootSides({ f }: { f: FootFact }) {
  const t = useT();
  if (f.opp == null) return null;
  return (
    <dl className="ffc-sides fft-sides num">
      <dt>{t("foot.thisSide")}</dt>
      <dd>{classTimes(f.level)}</dd>
      <dt>{t("foot.otherSide")}</dt>
      <dd>{classTimes(f.opp)}</dd>
    </dl>
  );
}

/** a small swatch for a list row */
export const RowSwatch = ({ level }: { level: number }) => (
  <span className="fft-rowsw">
    <Swatch c={classOf(level)} />
  </span>
);

/** a message with one value set in bold: t(key, { v: MARK }) split around the mark */
export const MARK = "\u0001";
export function withBold(msg: string, value: string) {
  const [a, b = ""] = msg.split(MARK);
  return (
    <>
      {a}
      <b>{value}</b>
      {b}
    </>
  );
}

/**
 * The shop card's one line: "Pavement outside: Busy, 2.1× typical (estimate)" and "Show on map".
 * A shopfront with no entry in units.json says "No data".
 */
export function UnitFootLine({ id, onShow }: { id: number; onShow?: () => void }) {
  const f = useAsync(() => unitFact(id), String(id));
  return <FootLine f={f} onShow={onShow} />;
}

/** the same line for any spot (a listing with no shopfront): the nearest pavement within 40 m */
export function SpotFootLine({ lon, lat, onShow }: { lon: number; lat: number; onShow?: () => void }) {
  const s = useAsync(() => spotFoot(lon, lat, false), `${lon},${lat}`);
  return <FootLine f={s === undefined ? undefined : s?.fact ?? null} onShow={onShow} />;
}

/** undefined while loading, null when there is no estimate */
function FootLine({ f, onShow }: { f: FootFact | null | undefined; onShow?: () => void }) {
  const t = useT();
  if (f === undefined) return <p className="unit-foot none" aria-busy="true">{t("ff.outsideLabel")}…</p>;
  if (f === null)
    return (
      <p className="unit-foot none">
        <span className="unit-foot-tx">
          {t("ff.outsideLabel")}
          {t("common.noData")}
        </span>
      </p>
    );
  const c = classOf(f.level);
  return (
    <p className="unit-foot" title={f.area ? t("ff.outsideTitle", { area: areaName(f.area) }) : undefined}>
      <Swatch c={c} />
      <span className="unit-foot-tx num">
        {t("ff.outsideLabel")}
        <b className="nw">{t(CLASS_KEYS[c])}</b>
        {t("ff.outsideTimes", { x: times(f.level) })}
      </span>
      {onShow && (
        <button type="button" className="linkbtn" onClick={onShow}>
          {t("ff.showOnMap")}
        </button>
      )}
    </p>
  );
}
