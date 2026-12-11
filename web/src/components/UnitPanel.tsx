import { useEffect, useState } from "react";
import { isPlaceholder, loadUnit, monthYear, signNames, yearOf } from "../data";
import type { RentMeta, SignHistory, UnitDetail, UnitProps } from "../types";
import { cuisineLabel, exitLabel, fmt, getLang, licenceTypeLabel, t, tMaybe, useT } from "../i18n";
import { Icon } from "./Icon";
import { PinMark } from "./PinMark";
import { shortAddress } from "./Search";
import { UnitFootLine } from "../tools/footfall";

/** what ties a shopfront to the tools: its brand, its station area, a liquor licence on record */
export interface UnitLinks {
  brand?: { key: string; name: string; now: number };
  area?: { ref: string; name: string };
  /** date of the liquor licence list the unit appears in */
  liquor?: string;
}

interface Props {
  id: number | null;
  links: UnitLinks;
  onBrand: (key: string) => void;
  onArea: (ref: string) => void;
  props: UnitProps | null;
  pinned: boolean;
  canPin: boolean;
  priceBands: string[];
  rentMeta: RentMeta | null;
  onPin: () => void;
  onClose: () => void;
  onCheck: (u: UnitProps) => void;
  saved: boolean;
  /** the shortlist is at the plan's limit: Save opens the Teams sheet */
  saveLocked?: boolean;
  onSave: () => void;
  /** enter Footfall on the map at this shopfront */
  onFootfall?: (u: UnitProps) => void;
}

/** a shopfront's card; DetailShell provides the sliding panel around it.
 *  The signs at the address lead, newest first; then the few facts a visitor asks first, the actions,
 *  and everything else behind two disclosures. */
export function UnitPanel({ id, links, onBrand, onArea, props, pinned, canPin, priceBands, rentMeta, onPin, onClose, onCheck, saved, saveLocked, onSave, onFootfall }: Props) {
  const t = useT();
  const lang = getLang();
  const [unit, setUnit] = useState<UnitDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (id == null) return;
    let live = true;
    setError(null);
    loadUnit(id)
      .then((u) => live && setUnit(u))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [id]);

  useEffect(() => {
    // Escape closes the card unless something above it (a popover, a sheet, a field) took it first
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && id != null && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [id, onClose]);

  const open = id != null;
  const u = unit && unit.id === id ? unit : null;
  const listedNow = props ? props.l[props.l.length - 1] === "1" : false;
  const price = props && props.pr >= 0 ? priceBands[props.pr] : "";

  return (
    <>
      {props && (
        <div className="panel-head unit-head">
          <div className="top">
            <p className="sign-count num">
              <PinMark n={props.chg} size={18} hollow={!listedNow} label={String(props.chg)} />
              {t("panel.changesLine", { n: props.chg })}
            </p>
            <button className="close" aria-label={t("common.close")} onClick={onClose}>
              <Icon name="close" size={16} />
            </button>
          </div>
          <LeadSign u={u} props={props} listedNow={listedNow} />
        </div>
      )}
      <div className="panel-body unit-body">
        {props && (
          <>
            {u && <EarlierSigns u={u} />}
            {links.brand && (
              <button className="panel-link" onClick={() => onBrand(links.brand!.key)}>
                <span className="num">{t(listedNow ? "panel.partOf" : "panel.lastPartOf", { brand: links.brand.name, n: links.brand.now })}</span>
                <Icon name="chevron" size={12} />
              </button>
            )}
            <div className="addr">
              {lang === "zh" && props.tc ? (
                <>
                  {props.tc}
                  <span>{shortAddress(props.en)}</span>
                </>
              ) : (
                <>
                  {shortAddress(props.en)}
                  {props.tc && <span>{props.tc}</span>}
                </>
              )}
            </div>

            <dl className="factrow num">
              {listedNow ? (
                <>
                  <div>
                    <dt>{t("panel.cuisine")}</dt>
                    <dd>
                      <CuisineValue u={u} props={props} />
                    </dd>
                  </div>
                  <div>
                    <dt>{t("panel.spend")}</dt>
                    <dd>{price ? price : <span className="nodata">{t("common.noData")}</span>}</dd>
                  </div>
                </>
              ) : (
                <div>
                  <dt>{t("panel.lastLicence")}</dt>
                  <dd>{u ? lastListed(u) : "…"}</dd>
                </div>
              )}
              {props.seat === 1 && (
                <div>
                  <dt>{t("panel.seating")}</dt>
                  <dd>{t("panel.onRecord")}</dd>
                </div>
              )}
              <div>
                <dt>{t("panel.nearestExit")}</dt>
                <dd>
                  {fmt.metres(props.mtr)}
                  <small>{exitLabel(props.mtrx)}</small>
                </dd>
              </div>
            </dl>
            <UnitFootLine id={props.id} onShow={onFootfall ? () => onFootfall(props) : undefined} />

            <div className="actions">
              <button className="btn primary" onClick={() => onCheck(props)}>
                <Icon name="target" size={16} />
                {t("panel.check")}
              </button>
              {saveLocked ? (
                <button className="btn" onClick={onSave} aria-haspopup="dialog" aria-label={t("panel.saveLockedAria")} title={t("panel.saveLockedTitle")}>
                  <Icon name="lock" size={16} />
                  {t("panel.save")}
                </button>
              ) : (
                <button className="btn" onClick={onSave} aria-pressed={saved}>
                  <Icon name={saved ? "bookmarkFilled" : "bookmark"} size={16} />
                  {saved ? t("panel.saved") : t("panel.save")}
                </button>
              )}
              <button
                className="btn"
                onClick={onPin}
                disabled={!pinned && !canPin}
                aria-pressed={pinned}
                aria-label={pinned ? t("panel.unpinAria") : t("panel.pinAria")}
                title={t("panel.pinTitle")}
              >
                <Icon name="pin" size={16} />
                {pinned ? t("panel.pinned") : canPin ? t("panel.pin") : t("panel.pinFull", { n: 3 })}
              </button>
            </div>

            <details className="t-disc unit-more">
              <summary>
                <span>{t("panel.more")}</span>
                <Icon name="chevron" size={14} />
              </summary>
              <div className="t-disc-body">
                <dl className="keyfacts num">
                  {listedNow && (
                    <div>
                      <dt>{t("panel.hereSince")}</dt>
                      <dd>{u ? hereSince(u) : "…"}</dd>
                    </div>
                  )}
                  <div>
                    <dt>{t("panel.stationArea")}</dt>
                    <dd>
                      {links.area ? (
                        <button className="linkbtn" onClick={() => onArea(links.area!.ref)}>
                          {links.area.name}
                        </button>
                      ) : props.st == null ? (
                        <span className="nodata">{t("panel.noStation")}</span>
                      ) : (
                        "…"
                      )}
                    </dd>
                  </div>
                  <div className="wide">
                    <dt>{t("panel.licences")}</dt>
                    <dd>
                      {kitchen(u, props)}
                      {links.liquor && <small>{t("panel.liquor", { date: links.liquor })}</small>}
                    </dd>
                  </div>
                </dl>
                {u && <Rent u={u} areas={rentMeta} />}
              </div>
            </details>
          </>
        )}
        {error && <p className="loading">{t("panel.loadError", { error })}</p>}
        {!u && !error && open && <p className="loading">{t("panel.loading")}</p>}
        {u && <Records u={u} />}
      </div>
    </>
  );
}

/** the hero: the signs at the address as a stack of name tiles, newest first. The sign listed now leads,
 *  large, in the card's head; earlier signs follow smaller, each with its years. */
// earlier tiles shown before "Show all": fewer on a phone, where the sheet is short
const earlierShown = () => (typeof window !== "undefined" && window.matchMedia("(max-width: 720px)").matches ? 2 : 4);
const gapMap = (u: UnitDetail | null) => new Map((u?.unlisted_gaps ?? []).map((g) => [g.to, g]));
const order = (u: UnitDetail) => {
  const hs = [...u.sign_histories].reverse();
  return [...hs.filter((h) => h.listed_in_latest_snapshot), ...hs.filter((h) => !h.listed_in_latest_snapshot)];
};

function LeadSign({ u, props, listedNow }: { u: UnitDetail | null; props: UnitProps; listedNow: boolean }) {
  const t = useT();
  if (!listedNow)
    return (
      <div className="sign lead empty">
        <h2>{t("panel.noRestaurantNow")}</h2>
      </div>
    );
  const lead = u?.sign_histories.length ? order(u)[0] : null;
  // until the history loads, the sign on the map stands in
  const names = lead ? nameOf(lead) : props.s ? props.s.split(" · ") : [];
  const gap = lead ? gapMap(u).get(lead.first_seen) : undefined;
  return (
    <div className="sign lead">
      <h2>{names[0] ?? t("record.signNotRecorded")}</h2>
      {names[1] && <p className="sign-alt">{names[1]}</p>}
      <p className="sign-yrs num">
        {lead && u ? (
          <>
            {t("record.openSince", { from: lead.listed_before_2016 ? t("record.before2016") : monthYear(lead.first_seen) })}
            {" · "}
            <b>{t("record.survivedSoFar", { d: survival(lead, u) })}</b>
          </>
        ) : (
          "\u00a0"
        )}
        {gap && <small className="gapnote">{t("panel.gapBefore", { n: gap.months })}</small>}
      </p>
    </div>
  );
}

/** months between two "YYYY-MM-DD" dates, at least 1 */
const monthsBetween = (a: string, b: string) => Math.max(1, (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7)));
/** how long a shop lasted at this address: to its last list, or to the latest list while it is still open */
function survival(h: SignHistory, u: UnitDetail) {
  const open = h.listed_in_latest_snapshot;
  const m = monthsBetween(h.first_seen, open ? u.latest_file : h.last_seen) + (open ? 0 : 1);
  const y = Math.floor(m / 12);
  const r = m % 12;
  const d = y === 0 ? t("record.dM", { m: r }) : r === 0 ? t("record.dY", { y }) : t("record.dYM", { y, m: r });
  // listed before the records start: it has lasted at least this long
  return h.listed_before_2016 ? t("record.atLeast", { d }) : d;
}

/** Below the lead: other shops open at this address now (a mall or a building with one pin), then the
 *  shops that closed here, each with how long it survived. */
function EarlierSigns({ u }: { u: UnitDetail }) {
  const t = useT();
  const listedNow = u.sign_histories.some((h) => h.listed_in_latest_snapshot);
  const rest = listedNow ? order(u).slice(1) : order(u);
  if (!rest.length) return null;
  const open = rest.filter((h) => h.listed_in_latest_snapshot);
  const closed = rest.filter((h) => !h.listed_in_latest_snapshot);
  return (
    <div className="signs">
      {open.length > 0 && <SignGroup u={u} title={t("panel.alsoOpen", { n: open.length })} list={open} />}
      {closed.length > 0 && <SignGroup u={u} title={t("panel.closedHere", { n: closed.length })} list={closed} />}
    </div>
  );
}

function SignGroup({ u, title, list }: { u: UnitDetail; title: string; list: SignHistory[] }) {
  const t = useT();
  const [all, setAll] = useState(false);
  const gaps = gapMap(u);
  const EARLIER = earlierShown();
  const shown = all ? list : list.slice(0, EARLIER);
  return (
    <>
      <h3 className="sign-group">{title}</h3>
      <ol className="sign-stack" aria-label={title}>
        {shown.map((h, i) => {
          const names = nameOf(h);
          const gap = gaps.get(h.first_seen);
          const from = h.listed_before_2016 ? "≤2016" : yearOf(h.first_seen);
          const open = h.listed_in_latest_snapshot;
          return (
            <li key={h.first_seen + i} className={open ? "sign now" : "sign"}>
              <span className="nm">
                {names[0] ?? t("record.signNotRecorded")}
                {names[1] && <small>{names[1]}</small>}
                {gap && <small className="gapnote num">{t("panel.gapBefore", { n: gap.months })}</small>}
              </span>
              <span className="yrs num">
                <b>{open ? t("record.survivedSoFar", { d: survival(h, u) }) : t("record.survived", { d: survival(h, u) })}</b>
                <small>{open ? t("record.since", { from }) : t("record.span", { from, to: yearOf(h.last_seen) })}</small>
              </span>
            </li>
          );
        })}
      </ol>
      {list.length > EARLIER && (
        <button className="linkbtn sign-more num" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? t("common.showFewer") : t("common.showAll", { n: list.length })}
        </button>
      )}
    </>
  );
}

function CuisineValue({ u, props }: { u: UnitDetail | null; props: UnitProps }) {
  const t = useT();
  const or = u?.openrice;
  // OpenRice's own cuisine names are English; in Chinese the cuisine group (worked out from them) stands in
  if (or && getLang() === "zh" && props.cu && props.cu !== "unknown") return <>{cuisineLabel(props.cu)}</>;
  if (or && or.cuisines.length) return <>{or.cuisines.slice(0, 2).join(", ")}</>;
  if (props.cu && props.cu !== "unknown")
    return (
      <>
        {cuisineLabel(props.cu)}
        <small>{t("panel.guessed")}</small>
      </>
    );
  return <span className="nodata">{t("common.noData")}</span>;
}

function hereSince(u: UnitDetail) {
  const now = [...u.sign_histories].reverse().find((h) => h.listed_in_latest_snapshot);
  if (!now) return lastListed(u);
  return now.listed_before_2016 ? t("record.before2016") : monthYear(now.first_seen);
}

const hkd = (n: number) => `$${fmt.num(n)}`;

/** Rating and Valuation Department area: "Hong Kong" is the island */
const areaName = (a: string) => tMaybe(`panel.area.${a}`, a);
/** "2026-Q3" -> "2026 Q3" / "2026年第3季" */
const period = (p: string) => {
  const m = /^(\d{4})-Q(\d)$/.exec(p);
  return m ? t("panel.quarter", { y: m[1], q: m[2] }) : p.replace("-", " ");
};

function Rent({ u, areas }: { u: UnitDetail; areas: RentMeta | null }) {
  const t = useT();
  const r = u.rent;
  if (!r) return null;
  const area = areas && r.area && areas.area_psf?.[r.area] != null ? areas : null;
  const where = r.level === "street" ? t("panel.streetShops") : t("panel.upstairsShops");
  return (
    <section className="rent">
      <h3>{t("panel.rent")}</h3>
      {r.leases ? (
        <dl className="keyfacts num">
          <div>
            <dt>{t("panel.psfMonth")}</dt>
            <dd>
              {hkd(r.leases.psf)}
              <small>{t("panel.psfRange", { low: hkd(r.leases.psf_low), high: hkd(r.leases.psf_high) })}</small>
            </dd>
          </div>
          <div>
            <dt>{t("panel.typicalLease")}</dt>
            <dd>
              {hkd(r.leases.rent)}
              <small>{t("panel.leaseArea", { area: r.leases.area })}</small>
            </dd>
          </div>
          {r.asking && (
            <div>
              <dt>{t("panel.askingNow")}</dt>
              <dd>
                {hkd(r.asking.psf)}
                <small>{t("panel.askingSub", { n: r.asking.n, r: r.asking.radius })}</small>
              </dd>
            </div>
          )}
          {area && r.area && (
            <div>
              <dt>{t("panel.areaAverage", { area: areaName(r.area) })}</dt>
              <dd>
                {hkd(Math.round(area.area_psf[r.area]))}
                <small>{t(area.area_provisional ? "panel.areaSubProvisional" : "panel.areaSub", { period: period(area.area_period) })}</small>
              </dd>
            </div>
          )}
        </dl>
      ) : (
        <p className="nodata-line">{t("panel.fewLeases", { where, month: monthYear(r.since) })}</p>
      )}
      {r.leases && (
        <p className="fine">{t("panel.rentSource", { n: r.leases.n, where, r: r.leases.radius, month: monthYear(r.since) })}</p>
      )}
    </section>
  );
}

function lastListed(u: UnitDetail) {
  const last = u.sign_histories[u.sign_histories.length - 1];
  return monthYear(last.last_seen);
}

/** what a would-be tenant needs from the licence type: can they run a full kitchen here */
function kitchen(u: UnitDetail | null, props: UnitProps) {
  const types = u?.lic_types_ever ?? [props.t];
  if (types.includes("RL")) return t("panel.fullKitchen");
  if (types.includes("RR")) return t("panel.lightOnly");
  return props.t ? licenceTypeLabel(props.t) : "–";
}

function nameOf(h: SignHistory) {
  for (const s of [...h.signs].reverse()) {
    const n = signNames(s);
    if (n.length) return n;
  }
  return [];
}

function Records({ u }: { u: UnitDetail }) {
  const t = useT();
  const hs = [...u.sign_histories].reverse(); // newest first
  return (
    <details className="t-disc records">
      <summary>
        <span>{t("panel.records")}</span>
        <Icon name="chevron" size={14} />
      </summary>
      <div className="t-disc-body">
        <ul className="record-notes">
          {hs.map((h, i) => (
            <RecordNotes key={i} h={h} />
          ))}
        </ul>
        <div className="rtable-wrap">
          <table className="rtable num">
            <thead>
              <tr>
                <th>{t("panel.colLicence")}</th>
                <th>{t("record.firstListed")}</th>
                <th>{t("record.lastListed")}</th>
                <th>{t("panel.colExpiry")}</th>
                <th>{t("panel.colType")}</th>
              </tr>
            </thead>
            <tbody>
              {u.sign_histories.flatMap((h) =>
                h.licences.map((l) => (
                  <tr key={l.licno}>
                    <td>{l.licno}</td>
                    <td>{monthYear(l.first_seen)}</td>
                    <td>{monthYear(l.last_seen)}</td>
                    <td>{l.expdate_last ? monthYear(l.expdate_last) : "–"}</td>
                    <td>{l.lic_types.join(", ")}</td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </div>
        <p className="fine">{t("panel.recordSource", { from: monthYear(u.first_file), to: monthYear(u.latest_file) })}</p>
      </div>
    </details>
  );
}

const END_LABEL: Record<string, (h: SignHistory) => string> = {
  not_observed_before_recorded_expiry: (h) => t("panel.endEarly", { n: h.end?.months_early ?? "" }),
  not_observed_after_recorded_expiry: () => t("panel.endAfter"),
};

function RecordNotes({ h }: { h: SignHistory }) {
  const t = useT();
  const names = h.signs.map(signNames).filter((n) => n.length);
  const notes: string[] = [];
  if (names.length > 1) notes.push(t("panel.renamed", { names: names.map((n) => n[0]).join(" → ") }));
  if (h.end && END_LABEL[h.end.label]) notes.push(END_LABEL[h.end.label](h));
  if (h.signs.every((s) => isPlaceholder(s.en) && isPlaceholder(s.tc))) notes.push(t("panel.noSignGiven"));
  const types = h.lic_types.map((x) => licenceTypeLabel(x)).join(getLang() === "zh" ? "、" : ", ");
  return (
    <li>
      <b>{names[names.length - 1]?.[0] ?? t("record.signNotRecorded")}</b>
      {t("record.sep")}
      {types}
      {notes.length > 0 && `${t("record.listSep")}${notes.join(t("record.listSep"))}`}
    </li>
  );
}
