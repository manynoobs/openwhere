import { useMemo } from "react";
import { fmt, money, pct, type Area, type AreaKind, type AreaStats } from "./data";
import { LockGlyph, Note, Pick, SearchField } from "../common";
import { openTeams } from "../../plan";
import { getLang, namePair, t, useLang, useT } from "../../i18n";

// The start state: station areas or districts as a table of name and two figures the user picks.
// The default order is alphabetical; any other order is the user's own choice. Hong Kong is pinned
// above the rows as the reference.

export type Metric = "now" | "new12" | "gone3" | "psf" | "chain";
export const METRIC_KEYS: Metric[] = ["now", "new12", "gone3", "psf", "chain"];
export type Sort = "name" | Metric;

export interface Row {
  area: Area | null; // null = Hong Kong
  en: string;
  tc: string;
  stats: AreaStats;
  new12: number;
}

interface MetricDef {
  /** the full name, in the language in force */
  readonly label: string;
  /** the name inside "Showing … and …" */
  readonly short: string;
  /** the column header, on two lines */
  readonly head: [string, string];
  value: (r: Row) => number | null;
  show: (v: number | null) => string;
}
const metric = (k: Metric, value: MetricDef["value"], show: MetricDef["show"]): MetricDef => ({
  get label() {
    return t(`areas.m.${k}` as const);
  },
  get short() {
    return t(`areas.s.${k}` as const);
  },
  get head(): [string, string] {
    return [t(`areas.h1.${k}` as const), t(`areas.h2.${k}` as const)];
  },
  value,
  show,
});
export const METRICS: Record<Metric, MetricDef> = {
  now: metric("now", (r) => r.stats.now, (v) => fmt(v ?? 0)),
  new12: metric("new12", (r) => r.new12, (v) => fmt(v ?? 0)),
  gone3: metric("gone3", (r) => r.stats.gone3, pct),
  psf: metric("psf", (r) => r.stats.psf, money),
  chain: metric("chain", (r) => (r.stats.now ? r.stats.chain / r.stats.now : null), pct),
};

interface Props {
  kind: AreaKind;
  rows: Row[];
  hk: Row;
  cols: [Metric, Metric];
  sort: Sort;
  desc: boolean;
  /** sorting by a figure is outside the plan: its headers open the Teams sheet */
  sortLocked: boolean;
  query: string;
  monthsSpan: string; // "Dec 2025 to Nov 2026", for the 12-month column's note
  onKind: (k: AreaKind) => void;
  onCols: (c: [Metric, Metric]) => void;
  onSort: (s: Sort) => void;
  onQuery: (q: string) => void;
  onOpen: (a: Area) => void;
}

const Arrow = ({ desc }: { desc: boolean }) => (
  <svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true" className="aw-arrow">
    <path d={desc ? "M2 3.5 5 6.5 8 3.5" : "M2 6.5 5 3.5 8 6.5"} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export function sortRows(rows: Row[], sort: Sort, desc: boolean) {
  // alphabetical in English; in Chinese by the stroke order the platform's zh-HK collation gives
  const zh = getLang() === "zh";
  const byName = zh ? (a: Row, b: Row) => (a.tc || a.en).localeCompare(b.tc || b.en, "zh-HK") : (a: Row, b: Row) => a.en.localeCompare(b.en, "en");
  if (sort === "name") return [...rows].sort((a, b) => (desc ? -byName(a, b) : byName(a, b)));
  const v = METRICS[sort].value;
  return [...rows].sort((a, b) => {
    const x = v(a);
    const y = v(b);
    if (x == null && y == null) return byName(a, b);
    if (x == null) return 1; // no data always last
    if (y == null) return -1;
    return (desc ? y - x : x - y) || byName(a, b);
  });
}

export function AreaTable({ kind, rows, hk, cols, sort, desc, sortLocked, query, monthsSpan, onKind, onCols, onSort, onQuery, onOpen }: Props) {
  const t = useT();
  const lang = useLang();
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q ? rows.filter((r) => r.en.toLowerCase().includes(q) || r.tc.includes(query.trim())) : rows;
    return sortRows(list, sort, desc);
  }, [rows, query, sort, desc, lang]);

  const head = (s: Sort, label: [string, string] | string, cls: string) => {
    const locked = sortLocked && s !== "name";
    const spoken = s === "name" ? (typeof label === "string" ? label : label.join("")) : METRICS[s].label;
    return (
    <button
      key={s}
      type="button"
      className={`aw-h ${cls}${locked ? " locked" : ""}`}
      aria-sort={sort === s ? (desc ? "descending" : "ascending") : undefined}
      aria-haspopup={locked ? "dialog" : undefined}
      aria-label={
        locked
          ? t("areas.sortLocked", { label: spoken })
          : t("areas.sortBy", { label: spoken }) + (sort === s ? (desc ? t("areas.highFirst") : t("areas.lowFirst")) : "")
      }
      title={locked ? t("areas.sortTeams") : undefined}
      onClick={() => (locked ? openTeams("areas.sort") : onSort(s))}
    >
      <span>
        {typeof label === "string" ? label : (
          <>
            {label[0]}
            <br />
            {label[1]}
          </>
        )}
      </span>
      {sort === s && <Arrow desc={desc} />}
      {locked && <LockGlyph size={10} />}
    </button>
    );
  };

  const pick = (i: 0 | 1) => (
    <Pick
      look="inline"
      value={cols[i]}
      label={METRICS[cols[i]].short}
      aria={i === 0 ? t("areas.firstFigure") : t("areas.secondFigure")}
      onChange={(v) => {
        const m = v as Metric;
        const next: [Metric, Metric] = i === 0 ? [m, cols[1] === m ? cols[0] : cols[1]] : [cols[0] === m ? cols[1] : cols[0], m];
        onCols(next);
      }}
    >
      {METRIC_KEYS.map((m) => (
        <option key={m} value={m}>
          {METRICS[m].label}
        </option>
      ))}
    </Pick>
  );

  const said = (r: Row) => cols.map((m) => t("areas.said", { label: METRICS[m].label, value: METRICS[m].show(METRICS[m].value(r)) })).join(t("areas.saidJoin"));
  const cells = (r: Row) =>
    cols.map((m) => {
      const v = METRICS[m].value(r);
      return (
        <span key={m} className={`aw-c num${v == null ? " nodata" : ""}`}>
          {METRICS[m].show(v)}
        </span>
      );
    });

  return (
    <div className="aw">
      <div className="fseg t-seg" role="group" aria-label={t("areas.compare")}>
        <button type="button" aria-pressed={kind === "st"} onClick={() => onKind("st")}>
          {t("areas.stations")}
        </button>
        <button type="button" aria-pressed={kind === "d"} onClick={() => onKind("d")}>
          {t("areas.districts")}
        </button>
      </div>

      <div className="aw-tools">
        <SearchField compact value={query} onChange={onQuery} placeholder={kind === "st" ? t("areas.filterStations") : t("areas.filterDistricts")} label={t("areas.filterLabel")} />
        <p className="aw-showing">
          {t("areas.showing")} {pick(0)} {t("areas.and")} {pick(1)}
        </p>
      </div>

      <div className="aw-table">
        <div className="aw-row aw-head" role="group" aria-label={t("areas.sort")}>
          {head("name", kind === "st" ? t("areas.station") : t("areas.district"), "aw-n")}
          {cols.map((m) => head(m, METRICS[m].head, "aw-c"))}
        </div>
        <div className="aw-row aw-hk" aria-label={t("areas.hkAria", { said: said(hk) })}>
          <span className="aw-n">
            {t("areas.hkRow")} {lang === "en" && <small>{hk.tc}</small>}
          </span>
          {cells(hk)}
        </div>
        <ul className="aw-rows">
          {shown.map((r) => (
            <li key={r.area!.ref}>
              <button type="button" className="aw-row" onClick={() => onOpen(r.area!)} aria-label={t("areas.rowAria", { name: namePair(r)[0], said: said(r) })}>
                <span className="aw-n">
                  {namePair(r)[0]} <small>{namePair(r)[1]}</small>
                </span>
                {cells(r)}
              </button>
            </li>
          ))}
        </ul>
        {!shown.length && <p className="t-empty aw-none">{t(kind === "st" ? "areas.noStation" : "areas.noDistrict", { q: query.trim() })}</p>}
      </div>
      {(cols.includes("new12") || cols.includes("gone3") || cols.includes("psf")) && (
        <Note>
          {cols.includes("new12") && t("areas.noteNew", { span: monthsSpan })}
          {cols.includes("gone3") && t("areas.noteGone")}
          {cols.includes("psf") && t("areas.noteRent")}
        </Note>
      )}
    </div>
  );
}
