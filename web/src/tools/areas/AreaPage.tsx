import { PairFigure, ShareBars, SplitBars } from "../charts";
import { CUISINE_LABEL } from "../../types";
import { busiestBand, fmt, money, pct, signed, word, YEAR_LABELS, type Area, type AreaStats, type Brand } from "./data";

// One station area or district, top to bottom: name and headline, change by year, compared with
// Hong Kong, what is here, chains here, actions.

interface Props {
  area: Area;
  hk: AreaStats;
  districtName: string | null;
  hold: number;
  bands: string[];
  /** chains here: brand and its branches listed now in this area */
  chains: { brand: Brand; n: number }[];
  enterRef: React.RefObject<HTMLDivElement>;
  onBack: () => void;
  onShowMap: () => void;
  onFeed: () => void;
  onBrand: (k: string) => void;
}

const LAST3 = [8, 9, 10]; // 2024, 2025, 2026

export function AreaPage({ area, hk, districtName, hold, bands, chains, enterRef, onBack, onShowMap, onFeed, onBrand }: Props) {
  const s = area.stats;
  const net = (x: AreaStats, i: number) => x.opened[i] - x.gone[i];
  const band = busiestBand(s.pr);
  const hkBand = busiestBand(hk.pr);
  const priced = s.pr.reduce((a, b) => a + b, 0);
  const cuisines = Object.entries(s.cu)
    .filter(([k, n]) => n > 0 && k !== "unknown")
    .sort((a, b) => b[1] - a[1]);
  const unclear = s.cu.unknown ?? 0;

  return (
    <div className="aw-page" ref={enterRef}>
      <button type="button" className="linkbtn aw-back" onClick={onBack}>
        <svg width="12" height="12" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 5.5 7.5 10l4.5 4.5" />
        </svg>
        All {area.kind === "st" ? "station areas" : "districts"}
      </button>

      <header className="aw-title">
        <h3>
          {area.tc} <span>{area.en}</span>
        </h3>
        <p>{area.kind === "st" ? `Station area${districtName ? ` · ${districtName}` : ""}` : "District"}</p>
      </header>

      <div className="aw-lead">
        <span className="aw-big num">{fmt(s.now)}</span>
        <span>
          restaurants listed now
          <small className="num">{fmt(s.street)} at street level</small>
        </span>
      </div>
      {area.kind === "st" && (
        <p className="aw-def">Restaurants whose nearest MTR exit is one of {area.en}’s, within {fmt(800)} m.</p>
      )}


      <section className="aw-group">
        <h4>Change by year</h4>
        <SplitBars
          labels={YEAR_LABELS.map((y) => `’${y.slice(2)}`)}
          up={s.opened}
          down={s.gone}
          upLabel="First listed"
          downLabel="No longer listed"
          height={104}
        />
        <div className="aw-net num" role="table" aria-label="Net change, first listed less no longer listed">
          <span />
          {LAST3.map((i) => (
            <span key={i} className="yr">
              {YEAR_LABELS[i]}
            </span>
          ))}
          <span>Net change here</span>
          {LAST3.map((i) => (
            <span key={i}>{signed(net(s, i))}</span>
          ))}
          <span className="ref">Hong Kong</span>
          {LAST3.map((i) => (
            <span key={i} className="ref">
              {signed(net(hk, i))}
            </span>
          ))}
        </div>
        <p className="ch-note">
          Counted on signs. 2026 is to November. A sign counts as no longer listed after {word(hold)} months off the list, so recent
          months are not in the 2026 figure below the line yet.
        </p>
      </section>

      <section className="aw-group">
        <h4>Compared with Hong Kong</h4>
        <PairFigure
          label="No longer listed within three years"
          value={pct(s.gone3)}
          refLabel="across Hong Kong"
          refValue={pct(hk.gone3)}
          note={s.gone3 == null ? "Fewer than 20 street-level signs here to count." : "Street-level signs first listed since 2016, not listed three years later."}
        />
        <PairFigure
          label="Median street rent per sq ft a month"
          value={money(s.psf)}
          refLabel="across Hong Kong"
          refValue={money(hk.psf)}
          note={s.psf == null ? "Fewer than 5 street-level units here with lease records." : "Centaline leases at street level."}
        />
        <PairFigure
          label="Chain share"
          value={s.now ? pct(s.chain / s.now) : "No data"}
          refLabel="across Hong Kong"
          refValue={pct(hk.chain / hk.now)}
          note={`${fmt(s.chain)} of ${fmt(s.now)} belong to a brand with 3 or more branches.`}
        />
        <PairFigure
          label="Typical price per person"
          value={band >= 0 ? bands[band] ?? "No data" : "No data"}
          refLabel="across Hong Kong"
          refValue={hkBand >= 0 ? bands[hkBand] ?? "No data" : "No data"}
          note={band >= 0 ? `The busiest OpenRice price band; ${fmt(priced)} of ${fmt(s.now)} have a price.` : "No restaurant here has an OpenRice price."}
        />
      </section>

      <section className="aw-group">
        <h4>What is here</h4>
        {cuisines.length ? (
          <ShareBars
            rows={cuisines.map(([k, n]) => ({ key: k, label: CUISINE_LABEL[k] ?? k, value: n }))}
            limit={6}
          />
        ) : (
          <p className="nodata-line">No cuisine on record.</p>
        )}
        {unclear > 0 && <p className="ch-note num">{fmt(unclear)} more with a cuisine that is unclear from the name.</p>}
        {priced > 0 && (
          <>
            <h5>Price per person</h5>
            <ShareBars rows={bands.map((b, i) => ({ key: b, label: b, value: s.pr[i] ?? 0 }))} />
            <p className="ch-note num">
              From OpenRice; {fmt(s.now - priced)} of {fmt(s.now)} have no price there.
            </p>
          </>
        )}
      </section>

      <section className="aw-group">
        <h4>Chains here</h4>
        {chains.length ? (
          <ShareBars
            rows={chains.map(({ brand, n }) => ({
              key: brand.k,
              label: brand.tc || brand.en,
              sub: brand.tc ? brand.en : undefined,
              value: n,
              display: `${n} ${n === 1 ? "branch" : "branches"}`,
              onClick: () => onBrand(brand.k),
            }))}
          />
        ) : (
          <p className="nodata-line">No restaurant here belongs to a brand with 3 or more branches.</p>
        )}
      </section>

      <div className="aw-actions aw-end">
        <button type="button" className="btn" onClick={onShowMap}>
          Show its restaurants on the map
        </button>
        <button type="button" className="btn" onClick={onFeed}>
          New and gone here
        </button>
      </div>
    </div>
  );
}
