import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../../components/Icon";
import { districtLabel, fmt, namePair, useT, type Key } from "../../i18n";
import { hueOf, loadListings, type Floor, type Listing } from "../../listings/data";
import { rentText, sqftText } from "../../listings/ListingCard";
import { times } from "../../footfall/data";
import { Empty, Group, Note, ShowMore } from "../common";
import { useAsync } from "../footfall";
import type { ToolContext } from "../types";
import { isCount, leaseOn, loadSimilar, midPoint, stretchAt, SPOT_M, LEASE_M, type SimKey, type Stretch } from "./similar";
import "../../listings/listings.css";
import "./similar.css";

// Site check's "Streets like this" (Teams, site.similar): the stretch of street at the spot, then the
// stretches elsewhere whose records look most alike (pipeline/similar.py), each with what is alike and
// what differs, both values on opening, and the shops for lease on it now. No score, no ranking words:
// the order is the file's (nearest records first) and the note says how alike is judged.

const SHOWN = 8;
const slug = (k: SimKey) => k.replace(":", "_");
const FOOT: SimKey[] = ["fl", "fe", "fw"];
const LEASE_ROWS = 5;
/** a stretch is at most about 300 m: this shows it whole beside the sidebar or above the sheet */
const ZOOM = 16.5;
const FLOOR: Record<Floor, Key> = { street: "lease.fl.street", upstairs: "lease.fl.upstairs", basement: "lease.fl.basement", mall: "lease.fl.mall", other: "lease.fl.other" };
const FLOOR_ORDER: Floor[] = ["street", "upstairs", "basement", "mall", "other"];

export function SimilarGroup({ ctx, lon, lat, names, onCheck }: {
  ctx: ToolContext;
  lon: number;
  lat: number;
  /** FEHD district code -> English name (meta.district_names) */
  names: Record<string, string> | undefined;
  /** re-run Site check at a point */
  onCheck: (lon: number, lat: number) => void;
}) {
  const t = useT();
  const sim = useAsync(loadSimilar, "similar");
  const listings = useAsync(loadListings, "listings");
  const asked = useRef<number | null>(null); // the stretch "Check this street" went to
  const here = useMemo(() => (sim ? stretchAt(sim, lon, lat, asked.current) : null), [sim, lon, lat]);
  const matches = useMemo(() => (sim && here ? sim.near[here.id].slice(0, SHOWN) : []), [sim, here]);
  const [open, setOpen] = useState<number | null>(null);
  const [leaseShown, setLeaseShown] = useState(false);
  const [allLease, setAllLease] = useState(false);
  const { map } = ctx;

  // a new spot starts closed
  useEffect(() => {
    setOpen(null);
    setLeaseShown(false);
  }, [here]);

  const lease = useMemo(() => {
    const m = new Map<number, Listing[]>();
    if (!listings) return m;
    for (const s of [here, ...matches.map((x) => x.to)]) if (s) m.set(s.id, leaseOn(listings.items, s));
    return m;
  }, [listings, here, matches]);

  // the opened street on the map: its line, and its shops for lease when asked
  const opened = open != null ? matches.find((x) => x.to.id === open)?.to ?? null : null;
  useEffect(() => {
    if (!opened) return map.setOverlay("site-similar", null);
    const items = leaseShown ? lease.get(opened.id) ?? [] : [];
    map.setOverlay(
      "site-similar",
      {
        type: "FeatureCollection",
        features: [
          { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: opened.line } },
          ...items.map((l) => ({
            type: "Feature" as const,
            properties: { id: l.id, color: hueOf(l.floor, ctx.dark) },
            geometry: { type: "Point" as const, coordinates: [l.lon, l.lat] },
          })),
        ],
      },
      {
        line: { width: 5, opacity: 0.55 },
        circle: { radius: 6, opacity: 1, strokeColor: ctx.dark ? "#1c1c1e" : "#ffffff", strokeWidth: 1.5 },
      },
    );
  }, [opened, leaseShown, lease, map, ctx.dark]);
  useEffect(() => () => map.setOverlay("site-similar", null), [map]);

  const district = (d: string) => (d ? districtLabel(d, names?.[d] ?? d) : "");
  const leaseText = (s: Stretch) => {
    const ls = lease.get(s.id);
    if (!listings || !ls) return listings === null ? "" : "…";
    if (!ls.length) return t("sim.leaseNone");
    const street = ls.filter((l) => l.floor === "street").length;
    return t("sim.lease", { n: ls.length, s: street });
  };

  return (
    <Group title={t("sim.title")} className="sim-group">
      {sim === undefined ? (
        <Empty>{t("common.loading")}</Empty>
      ) : sim === null ? (
        <Empty>{t("sim.loadError")}</Empty>
      ) : !here ? (
        <Empty>{t("sim.none", { m: SPOT_M })}</Empty>
      ) : (
        <>
          <p className="sim-here">
            <span className="sim-here-k">{t("sim.here")}</span>
            <b>{namePair(here)[0]}</b>
            <small className="num">
              {[district(here.d), t("sim.shops", { n: here.n }), leaseText(here)].filter(Boolean).join(" · ")}
            </small>
          </p>
          {matches.length === 0 ? (
            <Empty>{t("sim.noMatches")}</Empty>
          ) : (
            <ul className="t-rows sim-rows">
              {matches.map(({ to, alike, differ }) => {
                const isOpen = open === to.id;
                const [name] = namePair(to);
                const ls = lease.get(to.id) ?? [];
                const keys = [...alike, ...differ];
                return (
                  <li key={to.id} className={isOpen ? "open" : ""}>
                    <button
                      type="button"
                      className="t-row sim-row"
                      aria-expanded={isOpen}
                      onClick={() => {
                        setLeaseShown(false);
                        setOpen(isOpen ? null : to.id);
                        if (!isOpen) map.flyTo(...midPoint(to.line), { zoom: ZOOM });
                      }}
                    >
                      <span className="t-row-main sim-main">
                        <b>{name}</b>
                        <small className="num">{[district(to.d), leaseText(to)].filter(Boolean).join(" · ")}</small>
                        {alike.length > 0 && (
                          <span className="sim-chips">
                            {alike.map((k) => (
                              <span key={k} className="sim-chip">
                                {t(`sim.a.${slug(k)}` as Key)}
                              </span>
                            ))}
                          </span>
                        )}
                        {differ.length > 0 && (
                          <span className="sim-differ">{t("sim.differs", { list: fmt.list(differ.map((k) => t(`sim.d.${slug(k)}` as Key))) })}</span>
                        )}
                      </span>
                      <span className="sx-chev" aria-hidden="true">
                        <Icon name="chevron" size={14} />
                      </span>
                    </button>
                    {isOpen && (
                      <div className="sim-detail">
                        <table className="sim-table num">
                          <thead>
                            <tr>
                              <th scope="col">
                                <span className="sr">{t("sim.record")}</span>
                              </th>
                              <th scope="col">{t("sim.colHere")}</th>
                              <th scope="col">{t("sim.colThere")}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {keys.map((k) => (
                              <tr key={k} className={differ.includes(k) ? "differs" : ""}>
                                <th scope="row">{t(`sim.f.${slug(k)}` as Key)}</th>
                                <td>{valueText(t, k, here, here.values[k])}</td>
                                <td>{valueText(t, k, to, to.values[k])}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        {keys.some((k) => FOOT.includes(k)) && <Note>{t("sim.footNote")}</Note>}
                        <div className="sim-actions">
                          <button type="button" className="btn" onClick={() => {
                              asked.current = to.id;
                              onCheck(...midPoint(to.line));
                            }}>
                            {t("sim.check")}
                          </button>
                          {ls.length > 0 && (
                            <button
                              type="button"
                              className="linkbtn"
                              aria-pressed={leaseShown}
                              onClick={() => {
                                const next = !leaseShown;
                                setLeaseShown(next);
                                setAllLease(false);
                                if (next) map.flyTo(...midPoint(to.line), { zoom: ZOOM });
                              }}
                            >
                              {leaseShown ? t("sim.leaseHide") : t("sim.leaseShow", { n: ls.length })}
                            </button>
                          )}
                        </div>
                        {leaseShown && ls.length > 0 && (
                          <>
                            <ul className="t-rows sim-lease">
                              {byFloor(ls)
                                .slice(0, allLease ? undefined : LEASE_ROWS)
                                .map((l) => (
                                  <li key={l.id}>
                                    <button type="button" className="t-row" onClick={() => ctx.openListing(l.id)}>
                                      <i className="lease-dot" style={{ background: hueOf(l.floor, ctx.dark) }} aria-hidden="true" />
                                      <span className="t-row-main">
                                        <b>{namePair(l.addr)[0] || t("common.noData")}</b>
                                        <small className="num">
                                          {t(FLOOR[l.floor])} · {sqftText(l.sqft)}
                                        </small>
                                      </span>
                                      <span className="t-row-end num">{rentText(l.rent)}</span>
                                    </button>
                                  </li>
                                ))}
                            </ul>
                            <ShowMore total={ls.length} shown={LEASE_ROWS} all={allLease} onToggle={() => setAllLease((a) => !a)} />
                          </>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <Note>{t("sim.note", { m: LEASE_M })}</Note>
        </>
      )}
    </Group>
  );
}

/** street level first, then upstairs and the rest; within a floor, the file's order */
const byFloor = (ls: Listing[]) => FLOOR_ORDER.flatMap((f) => ls.filter((l) => l.floor === f));

function valueText(t: ReturnType<typeof useT>, k: SimKey, s: Stretch, v: number | null | undefined): string {
  if (v == null) return t("common.noData");
  if (k === "fl" || k === "fe" || k === "fw") return times(v / 100);
  if (k === "dens") return t("sim.v.dens", { n: v.toFixed(1) });
  if (isCount(k)) return t("sim.v.count", { n: v, total: s.n });
  if (k === "life") return `${v}%`;
  if (k === "rent") return fmt.psf(v);
  if (k === "mtr") return fmt.dist(v);
  return String(v);
}
