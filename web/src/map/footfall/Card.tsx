import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Map as MLMap } from "maplibre-gl";
import { CLASS_KEYS, classOf, FLAG_CHECKED, FLAG_PARK, FLAG_RAISED, levelOf, NO_STREET, times, type FootStreets, type Period } from "../../footfall/data";
import { namePair, useT, type Key } from "../../i18n";
import { Icon } from "../../components/Icon";
import type { MapInsets } from "../handle";
import type { FootPick } from "./layer";
import { Swatch } from "./Swatch";

// The street card: a small card anchored to the pavement that was tapped, saying what the estimate is
// for it, for the three periods, across the street (when both sides are fairly sure) and how it was
// reached. It grows out of the point it belongs to and shrinks back into it.

export const PERIODS: { p: Exclude<Period, "all">; key: Key; short: Key }[] = [
  { p: "wd_lunch", key: "foot.period.lunch", short: "foot.period.lunchShort" },
  { p: "wd_eve", key: "foot.period.eve", short: "foot.period.eveShort" },
  { p: "we_pm", key: "foot.period.weekend", short: "foot.period.weekendShort" },
];
const CONF: Key[] = ["foot.conf.0", "foot.conf.1", "foot.conf.2"];
/** a bar's length for a level: log scale, a typical pavement at a third, 8x at full */
const barOf = (level: number) => Math.max(0.04, Math.min(1, Math.log2(1 + level) / Math.log2(9)));

interface Props {
  map: MLMap;
  pick: FootPick;
  opp: FootPick | null;
  period: Period;
  streets: FootStreets | null;
  insets: () => MapInsets;
  leaving: boolean;
  onClose: () => void;
}

export function StreetCard({ map, pick, opp, period, streets, insets, leaving, onClose }: Props) {
  const t = useT();
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [below, setBelow] = useState(false);
  const { tile, line } = pick;
  const s = tile.street[line] !== NO_STREET ? streets?.streets[tile.street[line]] : undefined;
  const [name, second] = s ? namePair(s) : [t("foot.unnamed"), ""];
  const level = levelOf(tile, line, period);
  const cls = classOf(level);
  const flags = tile.flags[line];
  const conf = tile.conf[line];
  // the other side only when both estimates are medium or high confidence
  const other = opp && conf >= 1 && opp.tile.conf[opp.line] >= 1 ? levelOf(opp.tile, opp.line, period) : null;

  // keep the card on its point as the map moves: above it, or below when there is no room above
  useLayoutEffect(() => {
    const place = () => {
      const el = outer.current;
      if (!el) return;
      const pt = map.project(pick.at);
      const W = map.getContainer().clientWidth;
      const H = map.getContainer().clientHeight;
      const ins = insets();
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      // clear of the controls and, on a phone, the legend under them
      const key = document.querySelector(".narrow .fflegend")?.getBoundingClientRect();
      const top = Math.max(ins.top, key ? key.bottom - map.getContainer().getBoundingClientRect().top : 0) + 8;
      const under = pt.y - h - 16 < top && pt.y + h + 16 < H - ins.bottom;
      const yy = under ? pt.y + 16 : pt.y - h - 16;
      const x = Math.max(ins.left + 8, Math.min(W - ins.right - 8 - w, pt.x - w / 2));
      // never under the controls or the sheet, even when the point is near them
      const y = Math.max(top, Math.min(H - ins.bottom - h - 8, yy));
      el.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
      // the tail and the grow/shrink origin sit on the point
      const ax = Math.max(18, Math.min(w - 18, pt.x - x));
      el.style.setProperty("--ax", `${ax}px`);
      el.style.visibility = pt.x < -40 || pt.x > W + 40 || pt.y < -40 || pt.y > H + 40 ? "hidden" : "visible";
      if (under !== below) setBelow(under);
    };
    place();
    map.on("move", place);
    map.on("resize", place);
    return () => {
      map.off("move", place);
      map.off("resize", place);
    };
  });

  // Escape and a press anywhere outside the card and the map close it (the map's own clicks decide there)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) {
        e.preventDefault();
        onClose();
      }
    };
    const onDown = (e: PointerEvent) => {
      const target = e.target as Element;
      // the period switch and the legend belong with it: the card stays to show the new period
      if (outer.current?.contains(target) || map.getCanvas().contains(target) || target.closest?.(".periodbar, .fflegend")) return;
      onClose();
    };
    document.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [map, onClose]);

  const how = flags & FLAG_CHECKED ? t("foot.how.checked") : t("foot.how.model");
  const where = flags & FLAG_RAISED ? t("foot.raised") : flags & FLAG_PARK ? t("foot.park") : "";
  const periodName = PERIODS.find((x) => x.p === period);

  return (
    <div ref={outer} className={`ffcard${below ? " below" : ""}${leaving ? " leaving" : ""}`} {...(leaving ? { inert: "", "aria-hidden": true } : {})}>
      <div ref={inner} className="ffcard-in glass" role="dialog" aria-label={name}>
        <div className="ffc-head">
          <div className="ffc-names">
            <h2>{name}</h2>
            {(second || where) && <p>{[second, where].filter(Boolean).join(" · ")}</p>}
          </div>
          <button className="close" aria-label={t("common.close")} onClick={onClose}>
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="ffc-fig">
          <Swatch c={cls} />
          <div>
            {periodName && <small className="ffc-when">{t(periodName.key)}</small>}
            <b>{t(CLASS_KEYS[cls])}</b>
            <small className="num">{t("foot.estimateTimes", { x: times(level) })}</small>
          </div>
        </div>
        <ul className="ffc-bars num" aria-label={t("foot.byPeriod")}>
          {PERIODS.map(({ p, key }) => {
            const v = levelOf(tile, line, p);
            return (
              <li key={p} className={period === p ? "on" : undefined}>
                <span className="ffc-bl">{t(key)}</span>
                <span className="ffc-bar" aria-hidden="true"><i style={{ width: `${barOf(v) * 100}%` }} /></span>
                <span className="ffc-bv">{times(v)}</span>
              </li>
            );
          })}
        </ul>
        {other != null && (
          <dl className="ffc-sides num">
            <dt>{t("foot.thisSide")}</dt>
            <dd>{t("foot.classTimes", { c: t(CLASS_KEYS[cls]), x: times(level) })}</dd>
            <dt>{t("foot.otherSide")}</dt>
            <dd>{t("foot.classTimes", { c: t(CLASS_KEYS[classOf(other)]), x: times(other) })}</dd>
          </dl>
        )}
        <p className="ffc-how">{t("foot.howLine", { how, conf: t(CONF[Math.min(2, conf)]) })}</p>
      </div>
    </div>
  );
}
