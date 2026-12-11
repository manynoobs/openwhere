import { useEffect, useMemo, useState } from "react";
import { CLASS_KEYS, loadMeta, type FootMeta, type Period } from "../footfall/data";
import type { MapHandle } from "../map/handle";
import { useLang, useT, type Key } from "../i18n";
import { Swatch } from "../map/footfall/Swatch";
import { Icon } from "./Icon";

// The footfall mode's map foot: the legend (six steps of light, with their words and "estimate") and
// the period switch with its play button, standing where the year bar does.

/** the z13 tile a point falls in, as the footfall meta lists its detail tiles ("x_y") */
function tileKey(lon: number, lat: number, z: number) {
  const n = 2 ** z;
  const r = (lat * Math.PI) / 180;
  return `${Math.floor(((lon + 180) / 360) * n)}_${Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n)}`;
}
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null;
};

export function FootLegend({ map }: { map: MapHandle | null }) {
  const t = useT();
  const lang = useLang();
  const [meta, setMeta] = useState<FootMeta | null>(null);
  const [open, setOpen] = useState(false);
  // a close view of a place the estimate does not cover says so, instead of a dark map that looks broken
  const [uncovered, setUncovered] = useState(false);
  useEffect(() => {
    loadMeta().then(setMeta, () => setMeta(null));
  }, []);
  useEffect(() => {
    if (!map || !meta) return;
    const tiles = new Set(meta.detail.tiles);
    const check = (v: { center: [number, number]; zoom: number }) => setUncovered(v.zoom >= 12.5 && !tiles.has(tileKey(v.center[0], v.center[1], meta.detail.z)));
    check(map.getView());
    return map.onViewChange(check);
  }, [map, meta]);
  const rows = useMemo(
    () => (meta?.areas ?? []).filter((a) => a.agree100 != null).sort((a, b) => b.agree100! - a.agree100!),
    [meta],
  );
  const mid = median(rows.map((a) => a.agree100!));
  return (
    <div className="legend glass fflegend" aria-live="polite">
      {open && mid != null && (
        <section className="ffacc glass" aria-label={t("acc.title")}>
          <header>
            <h3>{t("acc.title")}</h3>
            <button type="button" className="ffacc-x" aria-label={t("common.close")} onClick={() => setOpen(false)}>
              <Icon name="x" size={14} />
            </button>
          </header>
          <p className="ffacc-big num">
            {mid.toFixed(2)}
            <small>{t("acc.bigSub", { n: rows.length })}</small>
          </p>
          <p className="ffacc-tx">{t("acc.how")}</p>
          <ol className="ffacc-rows num">
            {rows.map((a) => (
              <li key={a.id} className={a.agree100! < 0.5 ? "low" : ""}>
                <span>{lang === "zh" ? a.tc || a.en : a.en.replace(/ \(.*\)$/, "")}</span>
                <i aria-hidden="true">
                  <b style={{ width: `${a.agree100! * 100}%` }} />
                </i>
                <span>{a.agree100!.toFixed(2)}</span>
              </li>
            ))}
          </ol>
          <p className="ffacc-note">{t("acc.note")}</p>
        </section>
      )}
      {uncovered && <p className="ffnone">{t("acc.uncovered")}</p>}
      <div className="cap">
        {t("foot.legendCap")}
        {mid != null && (
          <button type="button" className="ffacc-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
            {t("acc.button", { v: mid.toFixed(2) })}
          </button>
        )}
      </div>
      <ol className="ffsteps" aria-label={t("foot.legendCap")}>
        {CLASS_KEYS.map((k, c) => (
          <li key={k}>
            <Swatch c={c} wide />
            <span>{t(k)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export const PERIOD_OPTIONS: { p: Period; key: Key; short: Key }[] = [
  { p: "all", key: "foot.period.all", short: "foot.period.allShort" },
  { p: "wd_lunch", key: "foot.period.lunch", short: "foot.period.lunchShort" },
  { p: "wd_eve", key: "foot.period.eve", short: "foot.period.eveShort" },
  { p: "we_pm", key: "foot.period.weekend", short: "foot.period.weekendShort" },
];

interface PeriodProps {
  period: Period;
  setPeriod: (p: Period) => void;
  playing: boolean;
  setPlaying: (on: boolean) => void;
}

export function PeriodBar({ period, setPeriod, playing, setPlaying }: PeriodProps) {
  const t = useT();
  return (
    <div className="periodbar glass">
      <button className="play" aria-label={playing ? t("foot.pauseDay") : t("foot.playDay")} title={playing ? undefined : t("foot.playDay")} onClick={() => setPlaying(!playing)}>
        <Icon name={playing ? "pause" : "play"} size={18} />
      </button>
      <div className="ffseg" role="group" aria-label={t("foot.periodLabel")}>
        {PERIOD_OPTIONS.map(({ p, key, short }) => (
          <button
            key={p}
            aria-pressed={period === p}
            aria-label={t(key)}
            onClick={() => {
              setPlaying(false);
              setPeriod(p);
            }}
          >
            <span className="long">{t(key)}</span>
            <span className="short" aria-hidden="true">{t(short)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
