import { useEffect, useState } from "react";
import { isPlaceholder, loadUnit, monthYear, signNames, yearOf } from "../data";
import type { RentMeta, SignHistory, UnitDetail, UnitProps } from "../types";
import { cuisineLabel, exitLabel, fmt, getLang, licenceTypeLabel, t, tMaybe, useT } from "../i18n";
import { Icon } from "./Icon";
import { PinMark } from "./PinMark";
import { shortAddress } from "./Search";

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
}

/** a shopfront's card; DetailShell provides the sliding panel around it */
export function UnitPanel({ id, links, onBrand, onArea, props, pinned, canPin, priceBands, rentMeta, onPin, onClose, onCheck, saved, saveLocked, onSave }: Props) {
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
  const now = u ? [...u.sign_histories].reverse().find((h) => h.listed_in_latest_snapshot) ?? null : null;
  const listedNow = props ? props.l[props.l.length - 1] === "1" : false;

  return (
    <>
      {props && (
        <div className="panel-head">
          <div className="top">
            <div className="who">
              <h2>{listedNow ? props.s || t("record.signNotRecorded") : t("panel.noRestaurantNow")}</h2>
              {listedNow && <Cuisine u={u} props={props} price={props.pr >= 0 ? priceBands[props.pr] : ""} />}
              {links.brand && (
                <button className="panel-link" onClick={() => onBrand(links.brand!.key)}>
                  <span className="num">{t(listedNow ? "panel.partOf" : "panel.lastPartOf", { brand: links.brand.name, n: links.brand.now })}</span>
                  <Icon name="chevron" size={12} />
                </button>
              )}
            </div>
            <button className="close" aria-label={t("common.close")} onClick={onClose}>
              <Icon name="close" size={16} />
            </button>
          </div>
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

          <dl className="keyfacts num">
            <div>
              <dt>{t("panel.storeChanges")}</dt>
              <dd className="with-pin">
                <PinMark n={props.chg} size={16} hollow={!listedNow} />
                {props.chg}
              </dd>
            </div>
            <div>
              <dt>{listedNow ? t("panel.hereSince") : t("panel.lastLicence")}</dt>
              <dd>{u ? (now ? (now.listed_before_2016 ? t("record.before2016") : monthYear(now.first_seen)) : lastListed(u)) : "…"}</dd>
            </div>
            <div>
              <dt>{t("panel.nearestExit")}</dt>
              <dd>
                {fmt.metres(props.mtr)} <small>{exitLabel(props.mtrx)}</small>
              </dd>
            </div>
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
        </div>
      )}
      <div className="panel-body">
        {error && <p className="loading">{t("panel.loadError", { error })}</p>}
        {!u && !error && open && <p className="loading">{t("panel.loading")}</p>}
        {u && <Rent u={u} areas={rentMeta} />}
        {u && <History u={u} />}
      </div>
    </>
  );
}

function Cuisine({ u, props, price }: { u: UnitDetail | null; props: UnitProps; price: string }) {
  const t = useT();
  const or = u?.openrice;
  const per = price ? ` · ${t("panel.perPerson", { price })}` : "";
  // OpenRice's own cuisine names are English; in Chinese the cuisine group (worked out from them) stands in
  if (or && getLang() === "zh" && props.cu && props.cu !== "unknown") return <p className="cuisine num">{cuisineLabel(props.cu)}{per}</p>;
  if (or) return <p className="cuisine num">{or.cuisines.join(" · ")}{per}</p>;
  if (props.cu && props.cu !== "unknown")
    return (
      <p className="cuisine num">
        {cuisineLabel(props.cu)} <small>{t("panel.guessed")}</small>
        {per}
      </p>
    );
  return price ? <p className="cuisine num">{t("panel.perPerson", { price })}</p> : null;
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

function History({ u }: { u: UnitDetail }) {
  const t = useT();
  const hs = [...u.sign_histories].reverse(); // newest first
  const gapsByEnd = new Map(u.unlisted_gaps.map((g) => [g.to, g]));
  return (
    <>
      <h3>{t("panel.shopsHere")}</h3>
      <ol className="shops">
        {hs.map((h, i) => {
          const names = nameOf(h);
          const ended = !h.listed_in_latest_snapshot;
          const gap = gapsByEnd.get(h.first_seen);
          return (
            <li key={h.first_seen + i} className={ended ? "ended" : "now"}>
              <span className="yrs num">
                {ended
                  ? t("record.span", { from: h.listed_before_2016 ? "≤2016" : yearOf(h.first_seen), to: yearOf(h.last_seen) })
                  : t("record.spanNow", { from: h.listed_before_2016 ? "≤2016" : yearOf(h.first_seen) })}
              </span>
              <span className="nm">
                {names[0] ?? t("record.signNotRecorded")}
                {names[1] && <small>{names[1]}</small>}
              </span>
              {gap && <span className="gapnote num">{t("panel.gapBefore", { n: gap.months })}</span>}
            </li>
          );
        })}
      </ol>

      <details className="t-disc records">
        <summary>
          <span>{t("panel.records")}</span>
          <Icon name="chevron" size={14} />
        </summary>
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
      </details>
    </>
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
