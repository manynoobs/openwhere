import { NetTable, PairFigure, ShareBars, SplitBars } from "../charts";
import { Disclosure, Empty, Figure, Group, Locked, Note, Title } from "../common";
import { CUISINE_LABEL } from "../../types";
import { busiestBand, fmt, money, pct, word, YEAR_LABELS, type Area, type AreaStats, type Brand } from "./data";

// One station area or district, top to bottom: name and headline, then three groups (change by year,
// compared with Hong Kong, what is here), then chains here and price behind disclosures, and actions.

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
  /** null when New and gone cannot filter to an area on this plan */
  onFeed: (() => void) | null;
  onBrand: (k: string) => void;
}

const LAST3 = [8, 9, 10]; // 2024, 2025, 2026

export function AreaPage({ area, hk, districtName, hold, bands, chains, enterRef, onBack, onShowMap, onFeed, onBrand }: Props) {
  const s = area.stats;
  const net = (x: AreaStats) => LAST3.map((i) => x.opened[i] - x.gone[i]);
  const band = busiestBand(s.pr);
  const hkBand = busiestBand(hk.pr);
  const priced = s.pr.reduce((a, b) => a + b, 0);
  const cuisines = Object.entries(s.cu)
    .filter(([k, n]) => n > 0 && k !== "unknown")
    .sort((a, b) => b[1] - a[1]);
  const unclear = s.cu.unknown ?? 0;
  const rentFrom =
    s.psf != null && s.psf_n != null
      ? `From ${fmt(s.psf_n)} street-level units with lease records${s.psf_pools != null ? `, ${fmt(s.psf_pools)} distinct sets of nearby leases` : ""}${(s.psf_pools ?? s.psf_n) < 10 ? ", a small sample" : ""}.`
      : "";

  return (
    <div className="aw-page" ref={enterRef}>
      <button type="button" className="linkbtn t-up" onClick={onBack}>
        <svg width="12" height="12" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 5.5 7.5 10l4.5 4.5" />
        </svg>
        All {area.kind === "st" ? "station areas" : "districts"}
      </button>

      <Title main={area.tc} second={area.en} lines={[area.kind === "st" ? `Station area${districtName ? ` · ${districtName}` : ""}` : "District"]} />
      <Figure n={fmt(s.now)} label="restaurants listed now" sub={`${fmt(s.street)} at street level`} />
      {area.kind === "st" && <Note>Restaurants whose nearest MTR exit is one of {area.en}’s, within {fmt(800)} m.</Note>}

      <Group title="Change by year">
        <SplitBars
          labels={YEAR_LABELS}
          ticks={YEAR_LABELS.map((y) => `’${y.slice(2)}`)}
          up={s.opened}
          down={s.gone}
          upLabel="First listed"
          downLabel="No longer listed"
          height={104}
        />
        <NetTable
          caption="Net change, first listed less no longer listed"
          years={LAST3.map((i) => YEAR_LABELS[i])}
          rows={[
            { label: "Net change here", values: net(s) },
            { label: "Hong Kong", values: net(hk), ref: true },
          ]}
        />
        <Note>
          Counted on signs. {YEAR_LABELS[10]} is to November. A sign counts as no longer listed after {word(hold)} months off the list.
        </Note>
      </Group>

      <Locked feature="areas.vshk">
      <Group title="Compared with Hong Kong">
        <PairFigure
          label="No longer listed within three years"
          value={pct(s.gone3)}
          refLabel="across Hong Kong"
          refValue={pct(hk.gone3)}
          note={s.gone3 == null ? "Fewer than 20 street-level signs here to count." : undefined}
        />
        <PairFigure
          label="Median street rent per sq ft a month"
          value={money(s.psf)}
          refLabel="across Hong Kong"
          refValue={money(hk.psf)}
          note={s.psf == null ? "Fewer than 5 street-level units here with lease records." : rentFrom || undefined}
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
          note={band >= 0 ? `The most common OpenRice price band; ${fmt(priced)} of ${fmt(s.now)} have a price.` : "No restaurant here has an OpenRice price."}
        />
      </Group>
      </Locked>

      <Group title="What is here">
        {cuisines.length ? (
          <ShareBars rows={cuisines.map(([k, n]) => ({ key: k, label: CUISINE_LABEL[k] ?? k, value: n }))} limit={6} />
        ) : (
          <Empty>No cuisine on record.</Empty>
        )}
        {unclear > 0 && <Note>{fmt(unclear)} more with a cuisine that is unclear from the name.</Note>}
      </Group>

      <Disclosure title="Chains here" aside={chains.length ? fmt(chains.length) : undefined}>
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
          <Empty>No restaurant here belongs to a brand with 3 or more branches.</Empty>
        )}
      </Disclosure>
      {priced > 0 && (
        <Disclosure title="Price per person">
          <ShareBars rows={bands.map((b, i) => ({ key: b, label: b, value: s.pr[i] ?? 0 }))} />
          <Note>
            From OpenRice; {fmt(s.now - priced)} of {fmt(s.now)} have no price there.
          </Note>
        </Disclosure>
      )}

      <div className="t-actions aw-end">
        <button type="button" className="btn" onClick={onShowMap}>
          Show its restaurants on the map
        </button>
        {onFeed && (
          <button type="button" className="btn" onClick={onFeed}>
            New and gone here
          </button>
        )}
      </div>
    </div>
  );
}
