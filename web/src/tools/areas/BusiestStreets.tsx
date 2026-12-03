import { useEffect, useState } from "react";
import { classOf, CLASS_KEYS, loadAreas, loadMeta, loadStreets, times } from "../../footfall/data";
import { fmt, namePair, useT } from "../../i18n";
import { usePlan } from "../../plan";
import { Empty, Group, Locked, Note, ShowMore } from "../common";
import { areaName, MARK, RowSwatch, useAsync, withBold } from "../footfall";
import type { ToolContext } from "../types";

// Areas' "Busiest streets": the area's busiest streets by the footfall estimate (data/footfall/areas.json
// `top`, busiest first). Three for everyone, all ten with Teams (areas.footfall). A station area can
// reach into a second district; multiples only compare within one, so the list is then grouped by it.

const FREE_ROWS = 3;

export function BusiestStreets({ ctx, areaRef }: { ctx: ToolContext; areaRef: string }) {
  const t = useT();
  const can = usePlan().can("areas.footfall");
  const [all, setAll] = useState(false);
  const [lit, setLit] = useState<number | null>(null);
  const data = useAsync(async () => {
    const [a, s, m] = await Promise.all([loadAreas(), loadStreets(), loadMeta()]);
    const x = a.areas[areaRef];
    return x ? { area: x, streets: s.streets, meta: m } : null;
  }, areaRef);

  // a street lit for this area goes out when the area changes
  useEffect(() => {
    setLit(null);
    setAll(false);
    return () => ctx.map.footfall.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [areaRef]);

  if (data === undefined)
    return (
      <Group title={t("ff.areaTitle")}>
        <Empty>{t("common.loading")}</Empty>
      </Group>
    );
  if (data === null || !data.area.top.length)
    return (
      <Group title={t("ff.areaTitle")}>
        <Empty>{t("ff.areaNone")}</Empty>
      </Group>
    );

  const top = data.area.top.filter((i) => data.streets[i]);
  const shown = top.slice(0, can && all ? top.length : FREE_ROWS);
  // grouped by district, in the order the districts first appear; busiest first inside each
  const districts = [...new Set(shown.map((i) => data.streets[i].area))];
  const nameOf = (id: string) => areaName(data.meta.areas.find((a) => a.id === id) ?? null);

  const show = (i: number) => {
    setLit(i);
    ctx.map.footfall.enter();
    ctx.map.footfall.showStreet(i);
    if (ctx.narrow) ctx.setSheet("peek");
  };

  return (
    <Group title={t("ff.areaTitle")} className="fft-group">
      <p className="fft-line num">{withBold(t("ff.busyShare", { p: MARK }), fmt.pct(data.area.busyShare))}</p>
      {districts.map((d) => (
        <div key={d}>
          {districts.length > 1 && <h5 className="fft-dist">{nameOf(d)}</h5>}
          <ul className="t-rows">
            {shown
              .filter((i) => data.streets[i].area === d)
              .map((i) => {
                const s = data.streets[i];
                const [name, second] = namePair(s);
                return (
                  <li key={i}>
                    <button type="button" className="t-row" aria-pressed={lit === i} onClick={() => show(i)}>
                      <RowSwatch level={s.level} />
                      <span className="t-row-main">
                        <b>{name}</b>
                        {second && <small>{second}</small>}
                      </span>
                      <span className="t-row-end num">
                        <small>{t(CLASS_KEYS[classOf(s.level)])}</small>
                        {times(s.level)}
                      </span>
                    </button>
                  </li>
                );
              })}
          </ul>
        </div>
      ))}
      {can && <ShowMore total={top.length} shown={FREE_ROWS} all={all} onToggle={() => setAll(!all)} />}
      <Note>{t("ff.areaOrder")}</Note>
      {top.length > FREE_ROWS && <Locked feature="areas.footfall" />}
    </Group>
  );
}
