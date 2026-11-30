import { useState, type ReactNode } from "react";
import { CUISINES, CUISINE_LABEL, type UnitProps } from "../../types";
import { Icon } from "../../components/Icon";
import { PinMark } from "../../components/PinMark";
import { fmtDist, fmtPct, type Exit, type Surroundings, type Turnover } from "./metrics";
import { Disclosure, Empty, Figure, Group, HowCounted, Note, NoData, ShowMore } from "../common";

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
  /** the shortlist is at the plan's limit: Save opens the Teams sheet */
  saveLocked: boolean;
  onSave: () => void;
  /** Print is outside the plan: the button says Teams and opens the Teams sheet */
  printLocked: boolean;
  printing: boolean;
  onPrint: () => void;
  /** My brand, a group after the spot's own facts */
  mine: ReactNode;
  /** chains, places and rent, as disclosures */
  more: ReactNode;
  /** sources and definitions, in "How this is counted" */
  notes: string[];
}

const SHORT = 4; // rows shown before "Show all"

export function SiteCheck({ site, result, turn, mtr, typical, typicalWhere, counts, priceBands, onChange, onOpen, saved, saveLocked, onSave, printLocked, printing, onPrint, mine, more, notes }: Props) {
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
          <Figure
            n={site.cuisine ? result.comp.length : result.inside.length}
            label={site.cuisine ? `${label} ${result.comp.length === 1 ? "shop" : "shops"} listed now` : "restaurants listed now"}
            sub={`within ${site.radius} m${site.cuisine ? ` · ${result.inside.length} restaurants in all` : ""}`}
          />
          {typical != null && (
            <Note>
              Around a typical restaurant in {typicalWhere ?? "this district"}: {typical} other {label ? `${label} shops` : "restaurants"} within {site.radius} m.
            </Note>
          )}

          <div className="t-actions">
            {saveLocked ? (
              <button className="btn" onClick={onSave} aria-haspopup="dialog" title="The free shortlist is full. Teams keeps more sites.">
                <Icon name="lock" size={16} />
                Save to shortlist
              </button>
            ) : (
              <button className="btn" onClick={onSave} aria-pressed={saved}>
                <Icon name={saved ? "bookmarkFilled" : "bookmark"} size={16} />
                {saved ? "Saved to shortlist" : "Save to shortlist"}
              </button>
            )}
            {printLocked ? (
              <button className="btn" onClick={onPrint} aria-haspopup="dialog" aria-label="Print this check: Teams" title="Printing is part of Teams">
                <Icon name="lock" size={16} />
                Print this check
              </button>
            ) : (
              <button className="btn" onClick={onPrint} disabled={printing} aria-busy={printing}>
                {printing ? "Preparing…" : "Print this check"}
              </button>
            )}
          </div>

          <Group title={label ? `Nearest ${label} shops` : "Nearest restaurants"}>
            {list.length === 0 ? (
              <Empty>None listed now within {site.radius} m.</Empty>
            ) : (
              <ul className="t-rows">
                {(showAll ? list : list.slice(0, SHORT)).map((u) => (
                  <li key={u.id}>
                    <button className="t-row" onClick={() => onOpen(u)}>
                      <PinMark n={u.chg} size={18} />
                      <span className="t-row-main">
                        <b>{u.s || "Sign not recorded"}</b>
                        <span className="t-row-meta num">{u.pr >= 0 ? priceBands[u.pr] : "Price: no data"}</span>
                      </span>
                      <span className="t-row-end num">{fmtDist(u.dist)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <ShowMore total={list.length} shown={SHORT} all={showAll} onToggle={() => setShowAll(!showAll)} />
          </Group>

          <Group title="Around this spot">
            <dl className="t-facts num">
              <div>
                <dt>No longer listed within three years</dt>
                <dd>
                  {turn && turn.share != null ? fmtPct(turn.share) : <NoData />}
                  {turn && turn.share != null && turn.hk != null && <small>Hong Kong {fmtPct(turn.hk)}</small>}
                </dd>
              </div>
              <div>
                <dt>Licensed before, none listed now</dt>
                <dd>{result.prev}</dd>
              </div>
              <div>
                <dt>Licences listed now</dt>
                <dd>
                  {result.general} general
                  <small>{result.light} light refreshment</small>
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
                    <NoData />
                  )}
                </dd>
              </div>
            </dl>
          </Group>

          {mine}
          {more}
          <Prices shops={list} bands={priceBands} cuisine={label} />

          <HowCounted>
            {notes.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </HowCounted>
        </div>
      )}
    </section>
  );
}

/** What nearby shops charge per person (OpenRice), as one bar per price band, behind a disclosure. */
function Prices({ shops, bands, cuisine }: { shops: UnitProps[]; bands: string[]; cuisine: string }) {
  if (!shops.length || !bands.length) return null;
  const counts = bands.map((_, i) => shops.filter((u) => u.pr === i).length);
  const known = counts.reduce((a, b) => a + b, 0);
  const max = Math.max(1, ...counts);
  return (
    <Disclosure title={`What ${cuisine ? `${cuisine} shops` : "they"} charge per person`} className="site-prices">
      {known === 0 ? (
        <Empty>No price data for these shops.</Empty>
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
      <Note>
        {known} of {shops.length} have a price on OpenRice{shops.length - known ? `; ${shops.length - known} no data` : ""}.
      </Note>
    </Disclosure>
  );
}
