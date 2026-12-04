import { useMemo } from "react";
import { fmt, namePair, useT, type Key } from "../i18n";
import { Empty, Group, Note } from "../tools/common";
import { useAsync } from "../tools/footfall";
import type { ToolContext } from "../tools/types";
import { RING_M } from "../tools/areas/data";
import { hueOf, loadLeaseAreas, loadListings, median, MIN_FOR_MEDIAN, within, type Floor, type Listing } from "./data";
import { rentText, sqftText } from "./ListingCard";
import "./listings.css";

// The two Teams groups: Site check's "For lease within 300 m" (site.lease) and the Area page's "Shops
// for lease" (areas.lease). Both mount only when the plan includes them (inside <Locked>), so the
// listings are not loaded for anyone else.

const NEAR_M = 300;
const NEAREST = 8;
const FLOOR: Record<Floor, Key> = { street: "lease.fl.street", upstairs: "lease.fl.upstairs", basement: "lease.fl.basement", mall: "lease.fl.mall", other: "lease.fl.other" };

export function SiteLease({ ctx, lon, lat }: { ctx: ToolContext; lon: number; lat: number }) {
  const t = useT();
  const data = useAsync(loadListings, "listings");
  const near = useMemo(() => (data ? within(data.items, lon, lat, NEAR_M) : []), [data, lon, lat]);
  const by = (f: Floor) => near.filter((l) => l.floor === f).length;
  const other = near.length - by("street") - by("upstairs");

  return (
    <Group title={t("lease.siteTitle")}>
      {data === undefined ? (
        <Empty>{t("common.loading")}</Empty>
      ) : data === null ? (
        <Empty>{t("lease.loadError")}</Empty>
      ) : near.length === 0 ? (
        <Empty>{t("lease.siteNone")}</Empty>
      ) : (
        <>
          <dl className="t-facts num lease-by">
            <div>
              <dt>{t("lease.street")}</dt>
              <dd>{fmt.num(by("street"))}</dd>
            </div>
            <div>
              <dt>{t("lease.upstairs")}</dt>
              <dd>{fmt.num(by("upstairs"))}</dd>
            </div>
            <div>
              <dt>{t("lease.other")}</dt>
              <dd>{fmt.num(other)}</dd>
            </div>
          </dl>
          <h4 className="fft-dist">{t("lease.siteNearest", { n: Math.min(NEAREST, near.length) })}</h4>
          <ul className="t-rows">
            {near.slice(0, NEAREST).map((l) => (
              <Row key={l.id} l={l} dist={l.dist} dark={ctx.dark} onOpen={() => ctx.openListing(l.id)} />
            ))}
          </ul>
          <Note>{t("lease.siteNote", { date: fmt.day(data.collected) })}</Note>
        </>
      )}
    </Group>
  );
}

function Row({ l, dist, dark, onOpen }: { l: Listing; dist: number; dark: boolean; onOpen: () => void }) {
  const t = useT();
  const [main] = namePair(l.addr);
  return (
    <li>
      <button type="button" className="t-row" onClick={onOpen}>
        <i className="lease-dot" style={{ background: hueOf(l.floor, dark) }} aria-hidden="true" />
        <span className="t-row-main">
          <b>{main || t("common.noData")}</b>
          <small className="num">
            {t(FLOOR[l.floor])} · {sqftText(l.sqft)}
          </small>
        </span>
        <span className="t-row-end num lease-row-end">
          {rentText(l.rent)}
          <small>{fmt.dist(dist)}</small>
        </span>
      </button>
    </li>
  );
}

/** an Area page's "Shops for lease": a district from areas.json; a station area from the listings within its ring */
export function AreaLease({ kind, keyId, lon, lat }: { kind: "st" | "d"; keyId: string; lon?: number; lat?: number }) {
  const t = useT();
  const id = `${kind}:${keyId}`;
  const res = useAsync(async () => {
    const [file, areas] = await Promise.all([loadListings(), loadLeaseAreas()]);
    if (!file || !areas) return null;
    if (kind === "d") {
      const a = areas[keyId];
      return { collected: file.collected, count: a?.count ?? 0, psf: a && a.count >= MIN_FOR_MEDIAN ? a.psf : null, sqft: a && a.count >= MIN_FOR_MEDIAN ? a.sqft : null };
    }
    const street = within(file.items, lon!, lat!, RING_M).filter((l) => l.floor === "street");
    const enough = street.length >= MIN_FOR_MEDIAN;
    return {
      collected: file.collected,
      count: street.length,
      psf: enough ? median(street.map((l) => l.psf).filter((x): x is number => x != null)) : null,
      sqft: enough ? median(street.map((l) => l.sqft).filter((x): x is number => x != null)) : null,
    };
  }, id);

  return (
    <Group title={t("lease.areaTitle")}>
      {res === undefined ? (
        <Empty>{t("common.loading")}</Empty>
      ) : res === null ? (
        <Empty>{t("lease.loadError")}</Empty>
      ) : (
        <>
          <dl className="t-facts num">
            <div>
              <dt>{t("lease.areaCount")}</dt>
              <dd>{fmt.num(res.count)}</dd>
            </div>
            <div>
              <dt>{t("lease.areaPsf")}</dt>
              <dd>{res.psf != null ? fmt.psf(res.psf) : <span className="nodata">{t("common.noData")}</span>}</dd>
            </div>
            <div>
              <dt>{t("lease.areaSize")}</dt>
              <dd>{res.sqft != null ? sqftText(res.sqft) : <span className="nodata">{t("common.noData")}</span>}</dd>
            </div>
          </dl>
          <Note>
            {kind === "st"
              ? t("lease.areaNoteStation", { r: fmt.metres(RING_M), date: fmt.day(res.collected) })
              : t("lease.areaNote", { date: fmt.day(res.collected) })}
          </Note>
        </>
      )}
    </Group>
  );
}
