import { NetTable, PairFigure, ShareBars, SplitBars } from "../charts";
import { Disclosure, Empty, Figure, Group, LockGlyph, Locked, Note, Title } from "../common";
import { cuisineLabel, fmt as f, getLang, namePair, priceBandLabel, useT } from "../../i18n";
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
  onPrint: () => void;
  printing: boolean;
  printLocked: boolean;
  /** Busiest streets, by the footfall estimate */
  foot?: React.ReactNode;
  /** Shops for lease (Teams) */
  lease?: React.ReactNode;
}

const LAST3 = [8, 9, 10]; // 2024, 2025, 2026

export function AreaPage({ area, hk, districtName, hold, bands, chains, enterRef, onBack, onShowMap, onFeed, onBrand, onPrint, printing, printLocked, foot, lease }: Props) {
  const t = useT();
  const s = area.stats;
  const [main, second] = namePair(area);
  const band$ = (i: number) => (i >= 0 && bands[i] ? priceBandLabel(bands[i], i) : t("common.noData"));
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
      ? t("areas.rentFrom", {
          n: s.psf_n,
          pools: s.psf_pools != null ? t("areas.rentPools", { p: s.psf_pools }) : "",
          small: (s.psf_pools ?? s.psf_n) < 10 ? t("areas.smallSample") : "",
        })
      : "";

  return (
    <div className="aw-page" ref={enterRef}>
      <button type="button" className="linkbtn t-up" onClick={onBack}>
        <svg width="12" height="12" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 5.5 7.5 10l4.5 4.5" />
        </svg>
        {area.kind === "st" ? t("areas.allStations") : t("areas.allDistricts")}
      </button>

      <Title
        main={main}
        second={second}
        lines={[area.kind === "st" ? (districtName ? t("areas.stationIn", { district: districtName }) : t("areas.station")) : t("areas.district")]}
      />
      <Figure n={fmt(s.now)} label={t("areas.headline")} sub={t("areas.street", { n: s.street })} />
      {area.kind === "st" && <Note>{t("areas.ringNote", { name: getLang() === "zh" ? area.tc || area.en : area.en, d: f.metres(800) })}</Note>}

      <Group title={t("areas.change")}>
        <SplitBars
          labels={YEAR_LABELS}
          ticks={YEAR_LABELS.map((y) => f.yearTick(y))}
          up={s.opened}
          down={s.gone}
          upLabel={t("brands.firstListed")}
          downLabel={t("brands.noLonger")}
          height={104}
        />
        <NetTable
          caption={t("areas.netCaption")}
          years={LAST3.map((i) => YEAR_LABELS[i])}
          rows={[
            { label: t("areas.netHere"), values: net(s) },
            { label: t("areas.hkRow"), values: net(hk), ref: true },
          ]}
        />
        <Note>
          {t("areas.changeNote", { year: YEAR_LABELS[10], n: word(hold) })}
        </Note>
      </Group>

      <Locked feature="areas.vshk">
      <Group title={t("areas.vsHk")}>
        <PairFigure
          label={t("areas.gone3")}
          value={pct(s.gone3)}
          refLabel={t("areas.acrossHk")}
          refValue={pct(hk.gone3)}
          note={s.gone3 == null ? t("areas.gone3Few") : undefined}
        />
        <PairFigure
          label={t("areas.rent")}
          value={money(s.psf)}
          refLabel={t("areas.acrossHk")}
          refValue={money(hk.psf)}
          note={s.psf == null ? t("areas.rentFew") : rentFrom || undefined}
        />
        <PairFigure
          label={t("areas.chainShare")}
          value={s.now ? pct(s.chain / s.now) : t("common.noData")}
          refLabel={t("areas.acrossHk")}
          refValue={pct(hk.chain / hk.now)}
          note={t("areas.chainNote", { c: s.chain, n: s.now })}
        />
        <PairFigure
          label={t("areas.price")}
          value={band$(band)}
          refLabel={t("areas.acrossHk")}
          refValue={band$(hkBand)}
          note={band >= 0 ? t("areas.priceNote", { p: priced, n: s.now }) : t("areas.priceNone")}
        />
      </Group>
      </Locked>

      <Group title={t("areas.whatIsHere")}>
        {cuisines.length ? (
          <ShareBars rows={cuisines.map(([k, n]) => ({ key: k, label: cuisineLabel(k), value: n }))} limit={6} />
        ) : (
          <Empty>{t("areas.noCuisine")}</Empty>
        )}
        {unclear > 0 && <Note>{t("areas.unclear", { n: unclear })}</Note>}
      </Group>

      {foot}

      {lease}

      <Disclosure title={t("areas.chainsHere")} aside={chains.length ? fmt(chains.length) : undefined}>
        {chains.length ? (
          <ShareBars
            rows={chains.map(({ brand, n }) => ({
              key: brand.k,
              label: namePair(brand)[0],
              sub: namePair(brand)[1] || undefined,
              value: n,
              display: t("areas.branchesN", { n }),
              onClick: () => onBrand(brand.k),
            }))}
          />
        ) : (
          <Empty>{t("areas.noChains")}</Empty>
        )}
      </Disclosure>
      {priced > 0 && (
        <Disclosure title={t("areas.pricePP")}>
          <ShareBars rows={bands.map((b, i) => ({ key: b, label: priceBandLabel(b, i), value: s.pr[i] ?? 0 }))} />
          <Note>{t("areas.priceFrom", { x: s.now - priced, n: s.now })}</Note>
        </Disclosure>
      )}

      <div className="t-actions aw-end">
        <button type="button" className="btn" onClick={onPrint} disabled={printing}
          aria-label={printLocked ? t("areas.printLocked") : undefined} aria-haspopup={printLocked ? "dialog" : undefined}>
          {printLocked && <LockGlyph size={16} />}
          {printing ? t("areas.printing") : t("areas.print")}
        </button>
        <button type="button" className="btn" onClick={onShowMap}>
          {t("areas.showMap")}
        </button>
        {onFeed && (
          <button type="button" className="btn" onClick={onFeed}>
            {t("areas.feedHere")}
          </button>
        )}
      </div>
    </div>
  );
}
