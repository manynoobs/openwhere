import { CLASS_KEYS, type Period } from "../footfall/data";
import { useT, type Key } from "../i18n";
import { Swatch } from "../map/footfall/Swatch";
import { Icon } from "./Icon";

// The footfall mode's map foot: the legend (six steps of light, with their words and "estimate") and
// the period switch with its play button, standing where the year bar does.

export function FootLegend() {
  const t = useT();
  return (
    <div className="legend glass fflegend" aria-live="polite">
      <div className="cap">{t("foot.legendCap")}</div>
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
