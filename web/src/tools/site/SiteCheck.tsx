import { useState, type ReactNode } from "react";
import { CUISINES, CUISINE_LABEL, type UnitProps } from "../../types";
import { Icon } from "../../components/Icon";
import { PinMark } from "../../components/PinMark";
import { fmtDist, fmtPct, type Exit, type Surroundings, type Turnover } from "./metrics";

export interface SiteState {
  lon: number | null;
  lat: number | null;
  radius: number;
  cuisine: string; // "" = any cuisine
}

interface Props {
  site: SiteState;
  result: Surroundings | null;
  turn: Turnover | null;
  mtr: Exit | null;
  /** the same count around a typical restaurant in the district, to read this spot against */
  typical: number | null;
  /** the district the typical restaurant is taken from */
  typicalWhere: string | null;
  counts: Record<string, number>;
  priceBands: string[];
  onChange: (s: SiteState) => void;
  onOpen: (u: UnitProps) => void;
  saved: boolean;
  onSave: () => void;
  printing: boolean;
  onPrint: () => void;
  /** the chain groups, after the headline */
  extra: ReactNode;
  /** sources and definitions, in "How this is counted" */
  notes: string[];
}

const SHORT = 4; // rows shown before "Show all"

export function SiteCheck({ site, result, turn, mtr, typical, typicalWhere, counts, priceBands, onChange, onOpen, saved, onSave, printing, onPrint, extra, notes }: Props) {
  const [showAll, setShowAll] = useState(false);
  const list = result ? (site.cuisine ? result.comp : result.inside) : [];
  const label = site.cuisine ? CUISINE_LABEL[site.cuisine] : "";
  return (
    <section className="sitecard" aria-label="Site check">
      <div className="site-controls">
        <label className="site-field">
          <span>Your cuisine</span>
          <select value={site.cuisine} onChange={(e) => onChange({ ...site, cuisine: e.target.value })}>
            <option value="">Any cuisine</option>
            {CUISINES.map(([k, l]) => (
              <option key={k} value={k}>
                {l} ({counts[k] ?? 0})
              </option>
            ))}
          </select>
        </label>
        <label className="site-field">
          <span>
            Radius <b className="num">{site.radius} m</b>
          </span>
          <input
            type="range"
            min={50}
            max={500}
            step={25}
            value={site.radius}
            onChange={(e) => onChange({ ...site, radius: Number(e.target.value) })}
            aria-label="Radius in metres"
          />
        </label>
      </div>

      {site.lon == null || !result ? (
        <p className="site-hint">
          <Icon name="target" size={18} />
          Click or tap a spot on the map to check it
        </p>
      ) : (
        <div className="site-body">
          <div className="site-lead">
            <span className="site-big num">{site.cuisine ? result.comp.length : result.inside.length}</span>
            <span>
              {site.cuisine ? (
                <>
                  <b>{label}</b> {result.comp.length === 1 ? "shop" : "shops"} listed now within {site.radius} m
                </>
              ) : (
                <>restaurants listed now within {site.radius} m</>
              )}
            </span>
          </div>

          {typical != null && <Benchmark n={list.length} typical={typical} where={typicalWhere ?? "this district"} radius={site.radius} what={label ? `${label} shops` : "restaurants"} />}

          <div className="actions sx-actions">
            <button className="btn" onClick={onSave} disabled={saved} aria-pressed={saved}>
              <Icon name="bookmark" size={16} />
              {saved ? "Saved to shortlist" : "Save to shortlist"}
            </button>
            <button className="btn" onClick={onPrint} disabled={printing} aria-busy={printing}>
              {printing ? "Preparing…" : "Print this check"}
            </button>
          </div>

          {list.length > 0 && (
            <ul className="site-list">
              {(showAll ? list : list.slice(0, SHORT)).map((u) => (
                <li key={u.id}>
                  <button onClick={() => onOpen(u)}>
                    <PinMark n={u.chg} size={18} />
                    <span className="site-name">
                      {u.s || "Sign not recorded"}
                      <small>{u.pr >= 0 ? priceBands[u.pr] : "No price data"}</small>
                    </span>
                    <span className="site-dist num">{fmtDist(u.dist)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {list.length > SHORT && (
            <button className="linkbtn site-more num" onClick={() => setShowAll(!showAll)}>
              {showAll ? "Show nearest 4" : `Show all ${list.length}`}
            </button>
          )}

          <dl className="site-stats num">
            {site.cuisine && (
              <div>
                <dt>All restaurants listed now</dt>
                <dd>{result.inside.length}</dd>
              </div>
            )}
            <div>
              <dt>No longer listed within three years</dt>
              <dd>
                {turn && turn.share != null ? fmtPct(turn.share) : "No data"}
                {turn && turn.share != null && turn.hk != null && <small> · Hong Kong {fmtPct(turn.hk)}</small>}
              </dd>
            </div>
            <div>
              <dt>Licensed before, none listed now</dt>
              <dd>{result.prev}</dd>
            </div>
            <div>
              <dt>Licences listed now</dt>
              <dd>
                {result.general} general · {result.light} light refreshment
              </dd>
            </div>
            <div>
              <dt>Nearest MTR exit</dt>
              <dd>
                {mtr ? (
                  <>
                    {fmtDist(mtr.dist)} <small>{mtr.name}</small>
                  </>
                ) : (
                  "No data"
                )}
              </dd>
            </div>
          </dl>

          <Prices shops={list} bands={priceBands} cuisine={label} />

          {extra}

          <details className="sx-how">
            <summary>
              <Icon name="chevron" size={14} />
              How this is counted
            </summary>
            {notes.map((t) => (
              <p key={t}>{t}</p>
            ))}
          </details>
        </div>
      )}
    </section>
  );
}

/** This spot's count read against the typical restaurant's surroundings in the district. */
function Benchmark({ n, typical, where, radius, what }: { n: number; typical: number; where: string; radius: number; what: string }) {
  const verdict = n >= typical * 1.5 && n - typical >= 2 ? "More than usual" : n <= typical / 1.5 && typical - n >= 2 ? "Fewer than usual" : "About usual";
  return (
    <p className="site-bench num">
      <b>{verdict}.</b> A typical restaurant in {where} has {typical} other {what} within {radius} m
    </p>
  );
}

/** What nearby shops charge per person (OpenRice), as one bar per price band, behind a disclosure. */
function Prices({ shops, bands, cuisine }: { shops: UnitProps[]; bands: string[]; cuisine: string }) {
  if (!shops.length || !bands.length) return null;
  const counts = bands.map((_, i) => shops.filter((u) => u.pr === i).length);
  const known = counts.reduce((a, b) => a + b, 0);
  const max = Math.max(1, ...counts);
  return (
    <details className="site-prices sx-disclose">
      <summary>
        <Icon name="chevron" size={14} />
        What {cuisine ? `${cuisine} shops` : "they"} charge per person
      </summary>
      {known === 0 ? (
        <p className="fine">No price data for these shops.</p>
      ) : (
        <ul>
          {bands.map((b, i) => (
            <li key={b} className={counts[i] ? "" : "zero"}>
              <span className="pl num">{b}</span>
              <span className="pb">
                <i style={{ width: `${(counts[i] / max) * 100}%` }} />
              </span>
              <span className="pc num">{counts[i]}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="fine num">
        {known} of {shops.length} have a price on OpenRice{shops.length - known ? `; ${shops.length - known} no data` : ""}.
      </p>
    </details>
  );
}
