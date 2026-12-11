import { useMemo, type ReactNode } from "react";
import { fmt, useT } from "../../i18n";
import { classOf, CLASS_KEYS, times } from "../../footfall/data";
import { Swatch } from "../../map/footfall/Swatch";
import { loadListings, median, MIN_FOR_MEDIAN, within } from "../../listings/data";
import { useAsync, type SpotFoot } from "../footfall";
import { fmtPct, type Turnover } from "./metrics";

// Site check's first answer: four facts side by side, each the headline of a group further down, so
// the spot reads in one glance before any list. Facts only, as the records show them: no score.

const LEASE_M = 300;

interface Props {
  lon: number;
  lat: number;
  /** undefined while loading, null when there is no pavement within 40 m */
  foot: SpotFoot | null | undefined;
  /** restaurants listed now within the radius (of the chosen cuisine, when one is chosen) */
  near: number;
  /** "noodle shops" or "" for any */
  cuisine: string;
  radius: number;
  /** the same count around a typical restaurant in the district */
  typical: number | null;
  turn: Turnover | null;
  /** Shops for lease is part of the plan */
  lease: boolean;
}

export function Glance(p: Props) {
  const t = useT();
  const f = p.foot?.fact;
  const data = useAsync(loadListings, p.lease ? "listings" : "");
  const lease = useMemo(() => (data ? within(data.items, p.lon, p.lat, LEASE_M) : null), [data, p.lon, p.lat]);
  const street = lease?.filter((l) => l.floor === "street") ?? [];
  const psf = median(street.map((l) => l.psf).filter((x): x is number => x != null));
  const psfOk = street.filter((l) => l.psf != null).length >= MIN_FOR_MEDIAN;

  return (
    <dl className="glance" aria-label={t("glance.label")}>
      <Tile label={t("glance.foot")}>
        {p.foot === undefined ? (
          <dd className="g-wait">…</dd>
        ) : f ? (
          <>
            <dd className="g-big g-foot">
              <Swatch c={classOf(f.level)} />
              {t(CLASS_KEYS[classOf(f.level)])}
            </dd>
            <dd className="g-sub num">{t("glance.footSub", { x: times(f.level) })}</dd>
          </>
        ) : (
          <dd className="g-none">{t("glance.footNone")}</dd>
        )}
      </Tile>
      <Tile label={p.cuisine ? t("glance.compCuisine", { cuisine: p.cuisine }) : t("glance.comp")}>
        <dd className="g-big num">{fmt.num(p.near)}</dd>
        <dd className="g-sub num">
          {p.typical != null ? t("glance.compSub", { r: String(p.radius), n: p.typical }) : t("glance.within", { r: String(p.radius) })}
        </dd>
      </Tile>
      <Tile label={t("glance.gone")}>
        {p.turn && p.turn.share != null ? (
          <>
            <dd className="g-big num">{fmtPct(p.turn.share)}</dd>
            {p.turn.hk != null && <dd className="g-sub num">{t("glance.goneSub", { v: fmtPct(p.turn.hk) })}</dd>}
          </>
        ) : (
          <dd className="g-none">{t("common.noData")}</dd>
        )}
      </Tile>
      {p.lease && (
        <Tile label={t("glance.lease")}>
          {lease == null ? (
            <dd className="g-wait">{data === null ? t("common.noData") : "…"}</dd>
          ) : (
            <>
              <dd className="g-big num">{fmt.num(street.length)}</dd>
              <dd className="g-sub num">{psf != null && psfOk ? t("glance.leaseSub", { v: fmt.num(Math.round(psf)) }) : t("glance.leaseAll", { n: lease.length })}</dd>
            </>
          )}
        </Tile>
      )}
    </dl>
  );
}

function Tile({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="g-tile">
      <dt>{label}</dt>
      {children}
    </div>
  );
}
