import { useEffect, useState } from "react";
import { isPlaceholder, loadUnit, monthYear, signNames, TYPE_LABEL, yearOf } from "../data";
import { CUISINE_LABEL, type RentMeta, type SignHistory, type UnitDetail, type UnitProps } from "../types";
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
              <h2>{listedNow ? props.s || "Sign not recorded" : "No restaurant licence now"}</h2>
              {listedNow && <Cuisine u={u} props={props} price={props.pr >= 0 ? priceBands[props.pr] : ""} />}
              {links.brand && (
                <button className="panel-link" onClick={() => onBrand(links.brand!.key)}>
                  {listedNow ? "Part of" : "Last sign was part of"} {links.brand.name} · <span className="num">{links.brand.now.toLocaleString("en-GB")}</span>{" "}
                  {links.brand.now === 1 ? "branch" : "branches"}
                  <Icon name="chevron" size={12} />
                </button>
              )}
            </div>
            <button className="close" aria-label="Close" onClick={onClose}>
              <Icon name="close" size={16} />
            </button>
          </div>
          <div className="addr">
            {shortAddress(props.en)}
            {props.tc && <span>{props.tc}</span>}
          </div>

          <dl className="keyfacts num">
            <div>
              <dt>Store changes since 2016</dt>
              <dd className="with-pin">
                <PinMark n={props.chg} size={16} hollow={!listedNow} />
                {props.chg}
              </dd>
            </div>
            <div>
              <dt>{listedNow ? "This shop here since" : "Last licence listed"}</dt>
              <dd>{u ? (now ? (now.listed_before_2016 ? "before 2016" : monthYear(now.first_seen)) : lastListed(u)) : "…"}</dd>
            </div>
            <div>
              <dt>Nearest MTR exit</dt>
              <dd>
                {props.mtr} m <small>{props.mtrx}</small>
              </dd>
            </div>
            <div>
              <dt>Station area</dt>
              <dd>
                {links.area ? (
                  <button className="linkbtn" onClick={() => onArea(links.area!.ref)}>
                    {links.area.name}
                  </button>
                ) : props.st == null ? (
                  <span className="nodata">None within 800 m</span>
                ) : (
                  "…"
                )}
              </dd>
            </div>
            <div className="wide">
              <dt>Licences on record</dt>
              <dd>
                {kitchen(u, props)}
                {links.liquor && <small>Liquor licence on record, FEHD list of {links.liquor}</small>}
              </dd>
            </div>
          </dl>

          <div className="actions">
            <button className="btn primary" onClick={() => onCheck(props)}>
              <Icon name="target" size={16} />
              Check this spot
            </button>
            {saveLocked ? (
              <button className="btn" onClick={onSave} aria-haspopup="dialog" aria-label="Save: the free shortlist is full, Teams keeps more sites" title="The free shortlist is full. Teams keeps more sites.">
                <Icon name="lock" size={16} />
                Save
              </button>
            ) : (
              <button className="btn" onClick={onSave} aria-pressed={saved}>
                <Icon name={saved ? "bookmarkFilled" : "bookmark"} size={16} />
                {saved ? "Saved" : "Save"}
              </button>
            )}
            <button
              className="btn"
              onClick={onPin}
              disabled={!pinned && !canPin}
              aria-pressed={pinned}
              aria-label={pinned ? "Pinned to compare histories; unpin" : "Pin to compare histories"}
              title="Compare this shopfront’s history with up to two others"
            >
              <Icon name="pin" size={16} />
              {pinned ? "Pinned" : canPin ? "Pin" : "3 pinned"}
            </button>
          </div>
        </div>
      )}
      <div className="panel-body">
        {error && <p className="loading">This shopfront’s history could not be loaded. {error}</p>}
        {!u && !error && open && <p className="loading">Loading history…</p>}
        {u && <Rent u={u} areas={rentMeta} />}
        {u && <History u={u} />}
      </div>
    </>
  );
}

function Cuisine({ u, props, price }: { u: UnitDetail | null; props: UnitProps; price: string }) {
  const or = u?.openrice;
  const per = price ? ` · ${price} a person` : "";
  if (or) return <p className="cuisine num">{or.cuisines.join(" · ")}{per}</p>;
  if (props.cu && props.cu !== "unknown")
    return (
      <p className="cuisine num">
        {CUISINE_LABEL[props.cu]} <small>guessed from the name</small>
        {per}
      </p>
    );
  return price ? <p className="cuisine num">{price} a person</p> : null;
}

const hkd = (n: number) => `$${n.toLocaleString("en-HK")}`;

const AREA_LABEL: Record<string, string> = { "Hong Kong": "Hong Kong Island" };

function Rent({ u, areas }: { u: UnitDetail; areas: RentMeta | null }) {
  const r = u.rent;
  if (!r) return null;
  const area = areas && r.area && areas.area_psf?.[r.area] != null ? areas : null;
  const where = r.level === "street" ? "street-level shops" : "upstairs shops";
  return (
    <section className="rent">
      <h3>Rent nearby</h3>
      {r.leases ? (
        <dl className="keyfacts num">
          <div>
            <dt>Per sq ft a month</dt>
            <dd>
              {hkd(r.leases.psf)}
              <small>
                most {hkd(r.leases.psf_low)}–{hkd(r.leases.psf_high)}
              </small>
            </dd>
          </div>
          <div>
            <dt>Typical lease</dt>
            <dd>
              {hkd(r.leases.rent)}
              <small>a month for {r.leases.area.toLocaleString("en-HK")} sq ft</small>
            </dd>
          </div>
          {r.asking && (
            <div>
              <dt>Asking now</dt>
              <dd>
                {hkd(r.asking.psf)}
                <small>
                  per sq ft, {r.asking.n} {r.asking.n === 1 ? "unit" : "units"} within {r.asking.radius} m
                </small>
              </dd>
            </div>
          )}
          {area && r.area && (
            <div>
              <dt>{AREA_LABEL[r.area] ?? r.area} average</dt>
              <dd>
                {hkd(Math.round(area.area_psf[r.area]))}
                <small>
                  per sq ft, {area.area_period.replace("-", " ")}
                  {area.area_provisional ? ", provisional" : ""}
                </small>
              </dd>
            </div>
          )}
        </dl>
      ) : (
        <p className="nodata-line">Fewer than five recorded leases of {where} within 300 m since {monthYear(r.since)}.</p>
      )}
      {r.leases && (
        <p className="fine">
          Median of {r.leases.n} {where} leased within {r.leases.radius} m since {monthYear(r.since)}, from Centaline Commercial.
          Area average from the Rating and Valuation Department.
        </p>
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
  if (types.includes("RL")) return "Full kitchen on record (general restaurant licence)";
  if (types.includes("RR")) return "Light refreshment only, no general licence on record";
  return TYPE_LABEL[props.t] ?? "–";
}

function nameOf(h: SignHistory) {
  for (const s of [...h.signs].reverse()) {
    const n = signNames(s);
    if (n.length) return n;
  }
  return [];
}

function History({ u }: { u: UnitDetail }) {
  const hs = [...u.sign_histories].reverse(); // newest first
  const gapsByEnd = new Map(u.unlisted_gaps.map((g) => [g.to, g]));
  return (
    <>
      <h3>Shops at this address</h3>
      <ol className="shops">
        {hs.map((h, i) => {
          const names = nameOf(h);
          const ended = !h.listed_in_latest_snapshot;
          const gap = gapsByEnd.get(h.first_seen);
          return (
            <li key={h.first_seen + i} className={ended ? "ended" : "now"}>
              <span className="yrs num">
                {h.listed_before_2016 ? "≤2016" : yearOf(h.first_seen)}–{ended ? yearOf(h.last_seen) : "now"}
              </span>
              <span className="nm">
                {names[0] ?? "Sign not recorded"}
                {names[1] && <small>{names[1]}</small>}
              </span>
              {gap && <span className="gapnote num">after {gap.months} months with no licence</span>}
            </li>
          );
        })}
      </ol>

      <details className="t-disc records">
        <summary>
          <span>Records behind this</span>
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
                <th>Licence no.</th>
                <th>First listed</th>
                <th>Last listed</th>
                <th>Recorded expiry</th>
                <th>Type</th>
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
        <p className="fine">
          Source: FEHD restaurant licence lists (English and Chinese), monthly files {monthYear(u.first_file)} –{" "}
          {monthYear(u.latest_file)}. Price and cuisine from OpenRice where a listing matched this shop. Not a record of ownership,
          tenure or trade.
        </p>
      </details>
    </>
  );
}

const END_LABEL: Record<string, (h: SignHistory) => string> = {
  not_observed_before_recorded_expiry: (h) => `stopped being listed ${h.end?.months_early ?? ""} months before its licence expired`,
  not_observed_after_recorded_expiry: () => "not listed after its licence expired",
};

function RecordNotes({ h }: { h: SignHistory }) {
  const names = h.signs.map(signNames).filter((n) => n.length);
  const notes: string[] = [];
  if (names.length > 1) notes.push(`sign changed under the same licence (${names.map((n) => n[0]).join(" → ")})`);
  if (h.end && END_LABEL[h.end.label]) notes.push(END_LABEL[h.end.label](h));
  if (h.signs.every((s) => isPlaceholder(s.en) && isPlaceholder(s.tc))) notes.push("no sign given in the licence list");
  const types = h.lic_types.map((t) => TYPE_LABEL[t] ?? t).join(", ");
  return (
    <li>
      <b>{names[names.length - 1]?.[0] ?? "Sign not recorded"}</b>: {types}
      {notes.length > 0 && `; ${notes.join("; ")}`}
    </li>
  );
}
