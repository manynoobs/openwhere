import { useState, type ReactNode } from "react";
import { CUISINES, type UnitProps } from "../../types";
import { cuisineLabel, fmt, priceBandLabel, useT } from "../../i18n";
import { Icon } from "../../components/Icon";
import { PinMark } from "../../components/PinMark";
import { fmtDist, fmtPct, type Exit, type Surroundings, type Turnover } from "./metrics";
import { Disclosure, Empty, Figure, Group, HowCounted, Note, NoData, ShowMore } from "../common";

export interface SiteState {
  lon: number | null;
  lat: number | null;
  radius: number;
  cuisine: string; // "" = any cuisine
}

interface Props {
  site: SiteState;
  result: Surroundings | null;
  turn: Turnover | null;
  mtr: Exit | null;
  /** the same count around a typical restaurant in the district, to read this spot against */
  typical: number | null;
  /** the district the typical restaurant is taken from */
  typicalWhere: string | null;
  counts: Record<string, number>;
  priceBands: string[];
  onChange: (s: SiteState) => void;
  onOpen: (u: UnitProps) => void;
  saved: boolean;
  /** the shortlist is at the plan's limit: Save opens the Teams sheet */
  saveLocked: boolean;
  onSave: () => void;
  /** Print is outside the plan: the button says Teams and opens the Teams sheet */
  printLocked: boolean;
  printing: boolean;
  onPrint: () => void;
  /** Footfall outside, the estimate for the pavement at the spot */
  foot: ReactNode;
  /** Shops for lease within 300 m (Teams) */
  lease: ReactNode;
  /** Streets like this (Teams) */
  similar: ReactNode;
  /** My brand, a group after the spot's own facts */
  mine: ReactNode;
  /** chains, places and rent, as disclosures */
  more: ReactNode;
  /** sources and definitions, in "How this is counted" */
  notes: string[];
}

const SHORT = 4; // rows shown before "Show all"

export function SiteCheck({ site, result, turn, mtr, typical, typicalWhere, counts, priceBands, onChange, onOpen, saved, saveLocked, onSave, printLocked, printing, onPrint, foot, lease, similar, mine, more, notes }: Props) {
  const t = useT();
  const [showAll, setShowAll] = useState(false);
  const list = result ? (site.cuisine ? result.comp : result.inside) : [];
  const label = site.cuisine ? cuisineLabel(site.cuisine) : "";
  const r = String(site.radius);
  return (
    <section className="sitecard" aria-label={t("tool.site")}>
      <div className="site-controls">
        <label className="site-field">
          <span>{t("site.yourCuisine")}</span>
          <select value={site.cuisine} onChange={(e) => onChange({ ...site, cuisine: e.target.value })}>
            <option value="">{t("site.anyCuisine")}</option>
            {CUISINES.map(([k]) => (
              <option key={k} value={k}>
                {cuisineLabel(k)} ({counts[k] ?? 0})
              </option>
            ))}
          </select>
        </label>
        <label className="site-field">
          <span>
            {t("site.radius")} <b className="num">{fmt.metres(site.radius)}</b>
          </span>
          <input
            type="range"
            min={50}
            max={500}
            step={25}
            value={site.radius}
            onChange={(e) => onChange({ ...site, radius: Number(e.target.value) })}
            aria-label={t("site.radiusAria")}
          />
        </label>
      </div>

      {site.lon == null || !result ? (
        <p className="site-hint">
          <Icon name="target" size={18} />
          {t("site.hint")}
        </p>
      ) : (
        <div className="site-body">
          <Figure
            n={site.cuisine ? result.comp.length : result.inside.length}
            label={site.cuisine ? t("site.figCuisine", { cuisine: label, n: result.comp.length }) : t("site.figAll")}
            sub={t("site.within", { r }) + (site.cuisine ? ` · ${t("site.figInAll", { n: result.inside.length })}` : "")}
          />
          {typical != null && (
            <Note>
              {t("site.typical", {
                where: typicalWhere ?? t("site.typicalWhere"),
                n: typical,
                what: label ? t("site.typicalCuisine", { cuisine: label }) : t("site.typicalAll"),
                r,
              })}
            </Note>
          )}

          <div className="t-actions">
            {saveLocked ? (
              <button className="btn" onClick={onSave} aria-haspopup="dialog" title={t("site.saveFull")}>
                <Icon name="lock" size={16} />
                {t("site.save")}
              </button>
            ) : (
              <button className="btn" onClick={onSave} aria-pressed={saved}>
                <Icon name={saved ? "bookmarkFilled" : "bookmark"} size={16} />
                {saved ? t("site.saved") : t("site.save")}
              </button>
            )}
            {printLocked ? (
              <button className="btn" onClick={onPrint} aria-haspopup="dialog" aria-label={t("site.printAria")} title={t("site.printTeams")}>
                <Icon name="lock" size={16} />
                {t("site.print")}
              </button>
            ) : (
              <button className="btn" onClick={onPrint} disabled={printing} aria-busy={printing}>
                {printing ? t("site.preparing") : t("site.print")}
              </button>
            )}
          </div>

          <Group title={label ? t("site.nearestCuisine", { cuisine: label }) : t("site.nearestAll")}>
            {list.length === 0 ? (
              <Empty>{t("site.noneWithin", { r })}</Empty>
            ) : (
              <ul className="t-rows">
                {(showAll ? list : list.slice(0, SHORT)).map((u) => (
                  <li key={u.id}>
                    <button className="t-row" onClick={() => onOpen(u)}>
                      <PinMark n={u.chg} size={18} />
                      <span className="t-row-main">
                        <b>{u.s || t("site.signNotRecorded")}</b>
                        <span className="t-row-meta num">{u.pr >= 0 ? priceBandLabel(priceBands[u.pr], u.pr) : t("site.priceNoData")}</span>
                      </span>
                      <span className="t-row-end num">{fmtDist(u.dist)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <ShowMore total={list.length} shown={SHORT} all={showAll} onToggle={() => setShowAll(!showAll)} />
          </Group>

          <Group title={t("site.around")}>
            <dl className="t-facts num">
              <div>
                <dt>{t("site.gone3")}</dt>
                <dd>
                  {turn && turn.share != null ? fmtPct(turn.share) : <NoData />}
                  {turn && turn.share != null && turn.hk != null && <small>{t("site.hk", { v: fmtPct(turn.hk) })}</small>}
                </dd>
              </div>
              <div>
                <dt>{t("site.prev")}</dt>
                <dd>{result.prev}</dd>
              </div>
              <div>
                <dt>{t("site.licencesNow")}</dt>
                <dd>
                  {t("site.general", { n: result.general })}
                  <small>{t("site.light", { n: result.light })}</small>
                </dd>
              </div>
              <div>
                <dt>{t("site.nearestExit")}</dt>
                <dd>
                  {mtr ? (
                    <>
                      {fmtDist(mtr.dist)} <small>{mtr.name}</small>
                    </>
                  ) : (
                    <NoData />
                  )}
                </dd>
              </div>
            </dl>
          </Group>

          {foot}
          {lease}
          {similar}
          {mine}
          {more}
          <Prices shops={list} bands={priceBands} cuisine={label} />

          <HowCounted>
            {notes.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </HowCounted>
        </div>
      )}
    </section>
  );
}

/** What nearby shops charge per person (OpenRice), as one bar per price band, behind a disclosure. */
function Prices({ shops, bands, cuisine }: { shops: UnitProps[]; bands: string[]; cuisine: string }) {
  const t = useT();
  if (!shops.length || !bands.length) return null;
  const counts = bands.map((_, i) => shops.filter((u) => u.pr === i).length);
  const known = counts.reduce((a, b) => a + b, 0);
  const max = Math.max(1, ...counts);
  return (
    <Disclosure title={cuisine ? t("site.pricesCuisine", { cuisine }) : t("site.pricesAll")} className="site-prices">
      {known === 0 ? (
        <Empty>{t("site.pricesNone")}</Empty>
      ) : (
        <ul>
          {bands.map((b, i) => (
            <li key={b} className={counts[i] ? "" : "zero"}>
              <span className="pl num">{priceBandLabel(b, i)}</span>
              <span className="pb">
                <i style={{ width: `${(counts[i] / max) * 100}%` }} />
              </span>
              <span className="pc num">{counts[i]}</span>
            </li>
          ))}
        </ul>
      )}
      <Note>
        {t("site.pricesNote", { known, total: shops.length, rest: shops.length - known ? t("site.pricesRest", { n: shops.length - known }) : "" })}
      </Note>
    </Disclosure>
  );
}
