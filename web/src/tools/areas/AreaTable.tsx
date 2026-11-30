import { useMemo } from "react";
import { fmt, money, pct, type Area, type AreaKind, type AreaStats } from "./data";
import { LockGlyph, Note, Pick, SearchField } from "../common";
import { openTeams } from "../../plan";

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

export const METRICS: Record<Metric, { label: string; head: [string, string]; value: (r: Row) => number | null; show: (v: number | null) => string }> = {
  now: { label: "Restaurants listed now", head: ["Restaurants", "listed now"], value: (r) => r.stats.now, show: (v) => fmt(v ?? 0) },
  new12: { label: "First listed in the last 12 months", head: ["First listed,", "12 months"], value: (r) => r.new12, show: (v) => fmt(v ?? 0) },
  gone3: { label: "No longer listed within three years", head: ["No longer", "listed, 3 yrs"], value: (r) => r.stats.gone3, show: pct },
  psf: { label: "Street rent per sq ft a month", head: ["Street rent", "per sq ft"], value: (r) => r.stats.psf, show: money },
  chain: { label: "Chain share of restaurants", head: ["Chain", "share"], value: (r) => (r.stats.now ? r.stats.chain / r.stats.now : null), show: pct },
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
  const byName = (a: Row, b: Row) => a.en.localeCompare(b.en, "en");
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
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q ? rows.filter((r) => r.en.toLowerCase().includes(q) || r.tc.includes(query.trim())) : rows;
    return sortRows(list, sort, desc);
  }, [rows, query, sort, desc]);

  const head = (s: Sort, label: [string, string] | string, cls: string) => {
    const locked = sortLocked && s !== "name";
    return (
    <button
      key={s}
      type="button"
      className={`aw-h ${cls}${locked ? " locked" : ""}`}
      aria-sort={sort === s ? (desc ? "descending" : "ascending") : undefined}
      aria-haspopup={locked ? "dialog" : undefined}
      aria-label={
        locked
          ? `Sort by ${typeof label === "string" ? label : label.join(" ")}: Teams`
          : `Sort by ${typeof label === "string" ? label : label.join(" ")}${sort === s ? (desc ? ", highest first" : ", lowest first") : ""}`
      }
      title={locked ? "Sorting by a figure is part of Teams" : undefined}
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
      label={METRICS[cols[i]].label.replace(/ a month$| of restaurants$/, "").toLowerCase().replace(/^./, (c) => (i === 0 ? c.toUpperCase() : c))}
      aria={i === 0 ? "First figure shown" : "Second figure shown"}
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

  const said = (r: Row) => cols.map((m) => `${METRICS[m].label} ${METRICS[m].show(METRICS[m].value(r))}`).join(", ");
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
      <div className="fseg t-seg" role="group" aria-label="Compare">
        <button type="button" aria-pressed={kind === "st"} onClick={() => onKind("st")}>
          Station areas
        </button>
        <button type="button" aria-pressed={kind === "d"} onClick={() => onKind("d")}>
          Districts
        </button>
      </div>

      <div className="aw-tools">
        <SearchField compact value={query} onChange={onQuery} placeholder={kind === "st" ? "Filter station areas" : "Filter districts"} label="Filter by name" />
        <p className="aw-showing">
          Showing {pick(0)} and {pick(1)}
        </p>
      </div>

      <div className="aw-table">
        <div className="aw-row aw-head" role="group" aria-label="Sort">
          {head("name", kind === "st" ? "Station area" : "District", "aw-n")}
          {cols.map((m) => head(m, METRICS[m].head, "aw-c"))}
        </div>
        <div className="aw-row aw-hk" aria-label={`Hong Kong, for reference: ${said(hk)}`}>
          <span className="aw-n">
            Hong Kong <small>香港</small>
          </span>
          {cells(hk)}
        </div>
        <ul className="aw-rows">
          {shown.map((r) => (
            <li key={r.area!.ref}>
              <button type="button" className="aw-row" onClick={() => onOpen(r.area!)} aria-label={`${r.en}: ${said(r)}`}>
                <span className="aw-n">
                  {r.en} <small>{r.tc}</small>
                </span>
                {cells(r)}
              </button>
            </li>
          ))}
        </ul>
        {!shown.length && <p className="t-empty aw-none">No {kind === "st" ? "station area" : "district"} matches “{query.trim()}”.</p>}
      </div>
      {(cols.includes("new12") || cols.includes("gone3") || cols.includes("psf")) && (
        <Note>
          {cols.includes("new12") && `First listed in the last 12 months: ${monthsSpan}. `}
          {cols.includes("gone3") && "No data under 20 street-level signs to count. "}
          {cols.includes("psf") && "Rent shows from 5 units with lease records."}
        </Note>
      )}
    </div>
  );
}
