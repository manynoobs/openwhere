import { fmt, useT } from "../i18n";
import { PinMark } from "./PinMark";
import { YEARS } from "../types";
import { Icon } from "./Icon";

export function Legend({ heat, stops, district, year }: { heat: boolean; stops: [number, string][] | null; district?: number; year: number }) {
  const t = useT();
  if (heat && stops) {
    // the surface holds the share still listed after three years; the legend reads it as turnover,
    // so it runs green (few new shops gone) to red (many gone), the same way as the pins
    const turnover = [...stops].reverse().map(([v, c]) => [1 - v, c] as const);
    const lo = turnover[0][0];
    const hi = turnover[turnover.length - 1][0];
    const grad = `linear-gradient(90deg, ${turnover.map(([v, c]) => `${c} ${((v - lo) / (hi - lo)) * 100}%`).join(", ")})`;
    return (
      <div className="legend glass" aria-live="polite">
        <div className="cap">{t("legend.heatCap")}</div>
        <div className="gradient" style={{ background: grad }} />
        <div className="gticks num">
          <span>{t("legend.low", { p: `${Math.round(lo * 100)}%` })}</span>
          {district != null && <span>{t("legend.average", { p: `${Math.round((1 - district) * 100)}%` })}</span>}
          <span>{t("legend.high", { p: `${Math.round(hi * 100)}%` })}</span>
        </div>
        <div className="key">
          <span>{t("legend.paler")}</span>
        </div>
      </div>
    );
  }
  return (
    <div className="legend glass" aria-live="polite">
      <div className="cap">{year === YEARS[0] ? t("legend.changesIn", { year: String(year) }) : year < YEARS[YEARS.length - 1] ? t("legend.changesTo", { year: String(year) }) : t("legend.changesSince")}</div>
      <div className="row legend-pins">
        {[0, 1, 2, 3, 4].map((n) => (
          <PinMark key={n} n={n} size={22} label={n === 4 ? "4+" : undefined} />
        ))}
      </div>
      <div className="key">
        <span><PinMark n={2} size={15} hollow label="" />{t("legend.white")}</span>
      </div>
    </div>
  );
}

interface YearProps {
  year: number;
  setYear: (y: number) => void;
  playing: boolean;
  setPlaying: (p: boolean) => void;
}

export function YearBar({ year, setYear, playing, setPlaying }: YearProps) {
  const t = useT();
  return (
    <div className="yearbar glass">
      <button className="play" aria-label={playing ? t("bottom.pause") : t("bottom.play")} onClick={() => setPlaying(!playing)}>
        <Icon name={playing ? "pause" : "play"} size={18} />
      </button>
      <div className="yr-label num" aria-live={playing ? "off" : "polite"}>
        {/* while playing, each year rises into place: the label counts with the map */}
        <span key={playing ? year : "still"} className={playing ? "yr-roll" : undefined}>{year}</span>
      </div>
      <div className="slider">
        <input
          type="range"
          min={YEARS[0]}
          max={YEARS[YEARS.length - 1]}
          step={1}
          value={year}
          aria-label={t("bottom.slider")}
          onChange={(e) => {
            setPlaying(false);
            setYear(Number(e.target.value));
          }}
        />
        <div className="ticks num" aria-hidden="true">
          {YEARS.map((y) => (
            <span key={y}>{y % 2 === 0 ? fmt.yearTick(y) : ""}</span>
          ))}
        </div>
      </div>
    </div>
  );
}
