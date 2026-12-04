import { useEffect } from "react";
import { fmt, namePair, t as tNow, tMaybe, useT, type Key } from "../i18n";
import { Icon } from "../components/Icon";
import { Locked } from "../tools/common";
import { SpotFootLine, UnitFootLine, useAsync } from "../tools/footfall";
import { hueOf, loadLeaseAreas, MIN_FOR_MEDIAN, type Listing } from "./data";
import "./listings.css";

// The card for one shop for lease, in the same panel the shopfront card uses. Only what the listing
// records: the asking rent a month and per sq ft, the size, when it was listed, the pavement outside
// (the footfall estimate), a way into the shopfront's sign history when the listing sits on one, and a
// plain link to each source. Teams adds the unit's latest recorded lease and the district's median.

const FLOOR: Record<Listing["floor"], Key> = {
  street: "lease.fl.street",
  upstairs: "lease.fl.upstairs",
  basement: "lease.fl.basement",
  mall: "lease.fl.mall",
  other: "lease.fl.other",
};
/** a source's name in the language in force; a source the catalogue does not know keeps the name its file gives */
export const sourceName = (id: string, name: string) => tMaybe(`lease.src.${id}`, name);

export function sqftText(n: number | null) {
  return n == null ? tNow("common.noData") : tNow("lease.sqft", { n: fmt.num(Math.round(n)) });
}
export const rentText = (n: number | null) => (n == null ? tNow("common.noData") : fmt.money(n));

interface Props {
  listing: Listing;
  /** the district's name in the language in force */
  district: string;
  sources: { id: string; name: string }[];
  /** open the shopfront this listing sits on (null when that shop is not on the map) */
  onOpenShop: (() => void) | null;
  onClose: () => void;
  dark: boolean;
  saved: boolean;
  /** the shortlist is at the plan's limit: Save opens the Teams sheet */
  saveLocked: boolean;
  onSave: () => void;
}

export function ListingCard({ listing: l, district, sources, onOpenShop, onClose, dark, saved, saveLocked, onSave }: Props) {
  const t = useT();
  useEffect(() => {
    // Escape closes the card unless something above it took it first
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const [main, second] = namePair(l.addr);
  const name = (src: string) => {
    const s = sources.find((x) => x.id === src);
    return sourceName(src, s?.name ?? src);
  };

  return (
    <>
      <div className="panel-head lease-head">
        <div className="top">
          <p className="lease-kicker">
            <i className="lease-dot" style={{ background: hueOf(l.floor, dark) }} aria-hidden="true" />
            {t("lease.card")}
          </p>
          <button className="close" aria-label={t("common.close")} onClick={onClose}>
            <Icon name="close" size={16} />
          </button>
        </div>
        <h2>{main || <span className="nodata">{t("common.noData")}</span>}</h2>
        {second && <div className="addr"><span>{second}</span></div>}
      </div>
      <div className="panel-body lease-body">
        <dl className="factrow num">
          <div>
            <dt>{t("lease.askingRent")}</dt>
            <dd className={l.rent == null ? "nodata" : undefined}>{rentText(l.rent)}</dd>
          </div>
          <div>
            <dt>{t("lease.askingPsf")}</dt>
            <dd className={l.psf == null ? "nodata" : undefined}>{fmt.psf(l.psf)}</dd>
          </div>
          <div>
            <dt>{t("lease.sizeLabel")}</dt>
            <dd className={l.sqft == null ? "nodata" : undefined}>
              {sqftText(l.sqft)}
              <small>{t(FLOOR[l.floor])}</small>
            </dd>
          </div>
          <div>
            <dt>{t("lease.since")}</dt>
            <dd>{l.since ? fmt.day(l.since) : <span className="nodata">{t("common.noData")}</span>}</dd>
          </div>
        </dl>
        {l.incl && <p className="lease-note">{t("lease.incl")}</p>}

        {l.unit != null ? <UnitFootLine id={l.unit} /> : <SpotFootLine lon={l.lon} lat={l.lat} />}

        <div className="actions">
          {onOpenShop && (
            <button className="btn primary" onClick={onOpenShop}>
              {t("lease.openShop")}
            </button>
          )}
          {saveLocked ? (
            <button className="btn" onClick={onSave} aria-haspopup="dialog" aria-label={t("lease.saveLockedAria")} title={t("lease.saveLockedTitle")}>
              <Icon name="lock" size={16} />
              {t("lease.save")}
            </button>
          ) : (
            <button className="btn" onClick={onSave} aria-pressed={saved}>
              <Icon name={saved ? "bookmarkFilled" : "bookmark"} size={16} />
              {saved ? t("lease.saved") : t("lease.save")}
            </button>
          )}
        </div>

        <ul className="lease-links">
          {l.links.map((k) => (
            <li key={k.url}>
              <a href={k.url} target="_blank" rel="noopener noreferrer">
                {t("lease.seeOn", { src: name(k.src) })}
                <Icon name="chevron" size={12} />
              </a>
            </li>
          ))}
        </ul>

        <Locked feature="site.lease" title={t("lease.lockedTitle")} says={t("lease.lockedSays")}>
          <TeamsFigures l={l} district={district} />
        </Locked>
      </div>
    </>
  );
}

function TeamsFigures({ l, district }: { l: Listing; district: string }) {
  const t = useT();
  const areas = useAsync(() => loadLeaseAreas(), "areas");
  const a = areas?.[l.d];
  const last = l.last;
  return (
    <section className="lease-teams">
      <h3>{t("lease.lastTitle")}</h3>
      {last ? (
        <p className="num">
          {t("lease.lastLine", {
            rent: rentText(last.rent),
            size: sqftText(last.sqft),
            when: last.let ? (/^\d{4}-\d{2}/.test(last.let) ? fmt.month(last.let) : last.let) : t("common.noData"),
          })}
        </p>
      ) : (
        <p className="nodata">{t("lease.lastNone")}</p>
      )}
      <h3>{t("lease.median", { district })}</h3>
      {areas === undefined ? (
        <p className="nodata">{t("common.loading")}</p>
      ) : a && a.psf != null && a.count >= MIN_FOR_MEDIAN ? (
        <p className="num">
          <b>{fmt.psf(a.psf)}</b>
          <small className="lease-sub">{t("lease.medianSub", { n: fmt.num(a.count) })}</small>
        </p>
      ) : (
        <p className="nodata">{t("lease.medianFew", { district })}</p>
      )}
    </section>
  );
}
