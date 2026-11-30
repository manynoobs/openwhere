import { useId, useState } from "react";
import "./charts.css";

// Small charts any tool may use. Plain HTML, ink only, themed through the stylesheet's variables,
// tabular figures. Every chart carries a text alternative and its values are reachable as text.
// Keep this API stable: additive changes only.

const fmt = (n: number) => n.toLocaleString("en-GB");

/** paired bars: `up` above a baseline, `down` below it; one column per label */
export function SplitBars(p: {
  labels: string[];
  up: number[];
  down: (number | null)[]; // null = not counted yet, drawn as nothing
  upLabel: string;
  downLabel: string;
  selected?: number;
  onSelect?: (i: number) => void;
  height?: number;
  note?: string;
  /** shorter text under each column (e.g. "’16"); `labels` stays the accessible name */
  ticks?: string[];
}) {
  const height = p.height ?? 112;
  const dense = p.labels.length > 12;
  const LBL = 15; // room for a value label above and below the bars
  const maxUp = Math.max(1, ...p.up);
  const maxDown = Math.max(0, ...p.down.map((d) => d ?? 0));
  // one scale for both halves, so a bar above and a bar below of the same height mean the same count
  const downRoom = Math.max(maxDown, maxUp * 0.25);
  const scale = (height - 2 * LBL) / (maxUp + downRoom);
  const upH = Math.round(maxUp * scale) + LBL;
  const downH = height - upH;
  // label every column when few, else every third and the ends
  const showTick = (i: number) => !dense || i === 0 || i === p.labels.length - 1 || i % 3 === 0;
  const summary =
    `${p.upLabel} above, ${p.downLabel.toLowerCase()} below. ` +
    p.labels.map((l, i) => `${l}: ${fmt(p.up[i] ?? 0)} ${p.upLabel.toLowerCase()}, ${p.down[i] == null ? "not counted yet" : `${fmt(p.down[i]!)} ${p.downLabel.toLowerCase()}`}`).join("; ");

  return (
    <figure className="ch-split" aria-label={summary} role="group">
      <div className="ch-key" aria-hidden="true">
        <span><i className="ch-sw up" />{p.upLabel}</span>
        <span><i className="ch-sw down" />{p.downLabel}</span>
      </div>
      <div className={`ch-cols${dense ? " dense" : ""}`} style={{ ["--up" as string]: `${upH}px`, ["--down" as string]: `${downH}px` }}>
        {p.labels.map((label, i) => {
          const u = p.up[i] ?? 0;
          const d = p.down[i];
          const sel = p.selected === i;
          const showVal = !dense || sel;
          const body = (
            <>
              <span className="ch-up">
                {showVal && <span className="ch-val num">{u ? fmt(u) : ""}</span>}
                <span className="ch-bar up" style={{ height: u ? Math.max(2, u * scale) : 0 }} />
              </span>
              <span className="ch-down">
                {d != null && <span className="ch-bar down" style={{ height: d ? Math.max(2, d * scale) : 0 }} />}
                {showVal && d != null && <span className="ch-val num">{d ? fmt(d) : ""}</span>}
              </span>
              <span className="ch-tick num">{showTick(i) || sel ? p.ticks?.[i] ?? label : ""}</span>
            </>
          );
          const aria = `${label}: ${fmt(u)} ${p.upLabel.toLowerCase()}, ${d == null ? "no longer listed not counted yet" : `${fmt(d)} ${p.downLabel.toLowerCase()}`}`;
          return p.onSelect ? (
            <button key={label + i} type="button" className="ch-col" aria-pressed={sel} aria-label={aria} onClick={() => p.onSelect!(i)}>
              {body}
            </button>
          ) : (
            <div key={label + i} className={`ch-col${sel ? " sel" : ""}`} aria-label={aria} role="img">
              {body}
            </div>
          );
        })}
      </div>
      {p.note && <figcaption className="ch-note">{p.note}</figcaption>}
    </figure>
  );
}

/** horizontal proportional bars with a label and a figure per row */
export function ShareBars(p: {
  rows: { key: string; label: string; sub?: string; value: number; display?: string; onClick?: () => void }[];
  max?: number;
  limit?: number; // rows shown before "Show all"
}) {
  const [all, setAll] = useState(false);
  const id = useId();
  const max = p.max ?? Math.max(1, ...p.rows.map((r) => r.value));
  const limit = p.limit ?? p.rows.length;
  const shown = all ? p.rows : p.rows.slice(0, limit);
  return (
    <div className="ch-share">
      <ul id={id}>
        {shown.map((r) => {
          const inner = (
            <>
              <span className="ch-sl">
                <span className="ch-sname">{r.label}</span>
                {r.sub && <small>{r.sub}</small>}
              </span>
              <span className="ch-sv num">{r.display ?? fmt(r.value)}</span>
              <span className="ch-strack" aria-hidden="true">
                <span style={{ width: `${Math.max(0, Math.min(1, r.value / max)) * 100}%` }} />
              </span>
            </>
          );
          return (
            <li key={r.key}>
              {r.onClick ? (
                <button type="button" className="ch-srow" onClick={r.onClick}>
                  {inner}
                </button>
              ) : (
                <div className="ch-srow">{inner}</div>
              )}
            </li>
          );
        })}
      </ul>
      {p.rows.length > limit && (
        <button type="button" className="linkbtn ch-more" aria-expanded={all} aria-controls={id} onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${fmt(p.rows.length)}`}
        </button>
      )}
    </div>
  );
}

/** two figures side by side: this thing and the reference it is compared with */
export function PairFigure(p: { label: string; value: string; refLabel: string; refValue: string; note?: string }) {
  return (
    <div className="ch-pair">
      <div className="ch-pl">{p.label}</div>
      <div className="ch-pv">
        <span className="ch-pthis num">{p.value}</span>
        <span className="ch-pref">
          <span className="num">{p.refValue}</span> {p.refLabel}
        </span>
      </div>
      {p.note && <div className="ch-note">{p.note}</div>}
    </div>
  );
}
