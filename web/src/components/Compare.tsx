import { useEffect, useState } from "react";
import { loadUnit, monthYear, signNames } from "../data";
import { STEPS, stepOf } from "../ramp";
import { YEARS, type SignHistory, type UnitDetail } from "../types";
import { Icon } from "./Icon";
import { fmt, getLang, t, useT } from "../i18n";
import type { ReactNode } from "react";
import { PinMark } from "./PinMark";
import { shortAddress } from "./Search";

const T0 = Date.UTC(2016, 0, 1);
const T1 = Date.UTC(2027, 0, 1);
const MONTH = 1 / 132; // one month as a share of the 2016-2026 axis
const pos = (iso: string) => Math.min(1, Math.max(0, (Date.parse(iso) - T0) / (T1 - T0)));

function usePinned(ids: number[]) {
  const [units, setUnits] = useState<UnitDetail[]>([]);
  useEffect(() => {
    let live = true;
    Promise.all(ids.map(loadUnit)).then((u) => live && setUnits(u));
    return () => {
      live = false;
    };
  }, [ids]);
  return units;
}

const nameOf = (h: SignHistory) => {
  for (const x of [...h.signs].reverse()) {
    const n = signNames(x);
    if (n.length) return n[0];
  }
  return t("record.signNotRecorded");
};

/** a message with its figure in bold: the first place the formatted number appears */
function bold(text: string, n: number): ReactNode {
  const s = fmt.num(n);
  // the figure on its own, not the "2" inside "200 m"
  const m = new RegExp(`(^|[^\\d,.])${s.replace(/[,.]/g, "\\$&")}(?![\\d,.])`).exec(text);
  if (!m) return text;
  const i = m.index + m[1].length;
  return (
    <>
      {text.slice(0, i)}
      <b>{s}</b>
      {text.slice(i + s.length)}
    </>
  );
}

const years = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / (365.25 * 864e5);

/** "G/F, 100 Portland Street, Yau Ma Tei" -> ["100 Portland Street", "G/F · Yau Ma Tei"] */
function addressLines(en: string) {
  const parts = shortAddress(en).split(/,\s*/);
  const street = parts.findIndex((p) => /^\d/.test(p) || /street|road|avenue|lane|terrace/i.test(p));
  if (street < 0) return [parts[0], parts.slice(1).join(" · ")];
  return [parts[street], [...parts.slice(0, street), ...parts.slice(street + 1)].join(" · ")];
}

/** what the map knows about a pinned shopfront's surroundings, worked out in App */
export interface CompareFacts {
  price: string | null;
  listed: boolean;
  mtr: number;
  mtrx: string;
  life: number | null; // share of new shops nearby still listed after three years
  cuisine: string; // label, "" when unknown
  rivals: number; // shops listed now within 200 m, of the same cuisine where known
}

interface Props {
  ids: number[];
  facts: Record<number, CompareFacts>;
  onClose: () => void;
  onUnpin: (id: number) => void;
  onOpen: (u: UnitDetail) => void;
}

export function CompareSheet({ ids, facts, onClose, onUnpin, onOpen }: Props) {
  const t = useT();
  const units = usePinned(ids);
  const empty = Math.max(0, 3 - ids.length);
  return (
    <section className="sheet glass" aria-label={t("compare.aria")}>
      <header className="sheet-head">
        <h2>{t("compare.title")}</h2>
        <span className="sheet-count num">{t("compare.count", { n: ids.length })}</span>
        <span className="sheet-spacer" />
        <button className="close" aria-label={t("compare.close")} onClick={onClose}>
          <Icon name="close" size={16} />
        </button>
      </header>
      <div className="sheet-body">
        <div className="cmp-axis num" aria-hidden="true">
          <span />
          <div className="cmp-years">
            {YEARS.map((y) => (
              <span key={y}>{y === 2016 || y === 2026 || y % 2 === 0 ? fmt.yearTick(y) : ""}</span>
            ))}
          </div>
        </div>
        {units.map((u) => (
          <Lane key={u.id} u={u} f={facts[u.id]} onOpen={() => onOpen(u)} onUnpin={() => onUnpin(u.id)} />
        ))}
        {Array.from({ length: empty }, (_, i) => (
          <div className="cmp-lane cmp-empty" key={`e${i}`}>
            <span className="cmp-empty-pin" />
            <span>{t("compare.empty")}</span>
          </div>
        ))}
      </div>
    </section>
  );
}


function Lane({ u, f, onOpen, onUnpin }: { u: UnitDetail; f?: CompareFacts; onOpen: () => void; onUnpin: () => void }) {
  const t = useT();
  const hs = u.sign_histories;
  const now = hs.find((h) => h.listed_in_latest_snapshot);
  const [line1, line2] = getLang() === "zh" && u.address_tc ? [u.address_tc, addressLines(u.address_en)[0]] : addressLines(u.address_en);
  const longest = Math.max(...hs.map((h) => years(h.first_seen, h.last_seen)));
  const gapMonths = u.unlisted_gaps.reduce((a, g) => a + g.months, 0);
  const changeAt = new Map(u.changes.map((c, i) => [c.first_seen, i + 1]));

  // sign labels sit under the bands on two staggered lines, each as wide as the room to the next
  const starts = hs.map((h) => pos(h.listed_before_2016 ? "2016-01-01" : h.first_seen));
  const labels = hs.map((h, i) => {
    const row = i % 2;
    const next = starts.findIndex((_, j) => j > i && j % 2 === row);
    const room = (next >= 0 ? starts[next] : 1) - starts[i];
    return { row, left: starts[i], room, name: nameOf(h) };
  });

  return (
    <div className="cmp-lane">
      <div className="cmp-who">
        <PinMark n={u.store_changes} size={26} />
        <button className="cmp-addr" onClick={onOpen} title={t("compare.open")}>
          <b>{line1}</b>
          <small>{line2}</small>
        </button>
        <button className="unpin" aria-label={t("compare.unpin")} onClick={onUnpin}>
          <Icon name="x" size={14} />
        </button>
      </div>
      <div className="cmp-time">
        <div className="cmp-track">
          {u.unlisted_gaps.map((g) => (
            <span key={g.from} className="cmp-gap" style={{ left: `${pos(g.from) * 100}%`, width: `${(pos(g.to) - pos(g.from)) * 100}%` }} />
          ))}
          {hs.map((h, i) => {
            const a = starts[i];
            const b = Math.max(pos(h.last_seen) + MONTH, a + MONTH);
            return (
              <span
                key={i}
                className={`cmp-band ${h.listed_in_latest_snapshot ? "now" : ""}`}
                style={{ left: `calc(${a * 100}% + 1.5px)`, width: `calc(${(b - a) * 100}% - 3px)` }}
                title={`${nameOf(h)} · ${h.listed_before_2016 ? t("record.before2016") : monthYear(h.first_seen)} – ${
                  h.listed_in_latest_snapshot ? t("record.now") : monthYear(h.last_seen)
                }`}
              />
            );
          })}
          {hs.map((h, i) => {
            const k = changeAt.get(h.first_seen);
            if (!k) return null;
            return (
              <span
                key={`c${i}`}
                className="cmp-change"
                style={{ left: `${starts[i] * 100}%`, background: STEPS[stepOf(k)].fill }}
                title={t("compare.changeAt", { k, month: monthYear(h.first_seen) })}
              />
            );
          })}
        </div>
        <div className="cmp-labels">
          {labels.map((l, i) => (
            <span
              key={i}
              className={`cmp-label row${l.row} ${hs[i].listed_in_latest_snapshot ? "now" : ""} ${l.left > 0.78 ? "end" : ""}`}
              // labels near the right edge hang from the end of the axis so they are not cut off
              style={
                l.left > 0.78
                  ? { right: 0, maxWidth: `calc(${(1 - (labels[i - 2]?.left ?? 0)) * 100}% - 6px)` }
                  : { left: `${l.left * 100}%`, maxWidth: `calc(${l.room * 100}% - 6px)` }
              }
              title={l.name}
            >
              {l.name}
            </span>
          ))}
        </div>
        <div className="cmp-facts num">
          <span>{bold(t("compare.changes", { n: u.store_changes }), u.store_changes)}</span>
          <span>{bold(t("compare.signs", { n: hs.length }), hs.length)}</span>
          <span>
            {t("compare.longest")} <b>{longest >= 1 ? t("compare.yrs", { v: longest.toFixed(1) }) : t("compare.mo", { v: String(Math.round(longest * 12)) })}</b>
          </span>
          {gapMonths > 0 && (
            <span>
              {t("compare.noLicence")} <b>{t("compare.mo", { v: String(gapMonths) })}</b>
            </span>
          )}
          <span className="cmp-now">{now ? t("compare.nowSign", { name: nameOf(now) }) : t("record.noLicenceNow")}</span>
        </div>
        {f && (
          <div className="cmp-facts cmp-site num">
            {f.listed && (
              <span>
                {t("compare.price")} <b>{f.price ?? t("common.noData")}</b>
              </span>
            )}
            <span>
              {t("compare.mtr")} <b>{fmt.metres(f.mtr)}</b>
            </span>
            {f.life != null && (
              <span>
                {t("compare.lasting")} <b>{fmt.pct(f.life)}</b>
              </span>
            )}
            <span>{bold(f.cuisine ? t("compare.rivalsCuisine", { n: f.rivals, cuisine: f.cuisine }) : t("compare.rivals", { n: f.rivals }), f.rivals)}</span>
          </div>
        )}
      </div>
    </div>
  );
}
