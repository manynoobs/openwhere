import { useMemo, useState } from "react";
import { classOf, CLASS_KEYS, loadMeta, loadStreets, loadUnits, THRESHOLDS, times, type FootStreet } from "../../footfall/data";
import { namePair, useT } from "../../i18n";
import { Empty, Note, Pick, ShowMore } from "../common";
import { areaName, listedNow, RowSwatch, useAsync } from "../footfall";
import type { CurrentBranch } from "../files";
import type { ToolContext } from "../types";

// Brands' "Busy streets without this brand" (Teams, brands.footfall): a screen on stated facts, not
// advice. Streets whose footfall estimate is Busy or above, with no branch of the brand listed now
// within 300 m, one district at a time (a multiple compares a street only with pavement in its own
// district), sorted by the estimate, with the restaurants listed on or beside each.

const BUSY = THRESHOLDS[2]; // 1.25: class 3, "Busy", and above
const WITHIN = 300; // metres
const ROWS = 10;
const R = 6378137;

/**
 * The distance test, stated plainly: metres from a branch to the street's bounding box (0 when the
 * branch is inside it). A street "has a branch within 300 m" when any branch listed now is within
 * 300 m of that box. The box is never smaller than the street, so this errs towards leaving a street
 * out rather than listing one that has a branch beside it.
 */
function metresToBox(lon: number, lat: number, [w, s, e, n]: FootStreet["b"]) {
  const k = Math.cos((lat * Math.PI) / 180);
  const dx = Math.max(w - lon, 0, lon - e) * (Math.PI / 180) * k * R;
  const dy = Math.max(s - lat, 0, lat - n) * (Math.PI / 180) * R;
  return Math.hypot(dx, dy);
}

export function BusyWithout(p: {
  ctx: ToolContext;
  /** the brand's name where space is short */
  name: string;
  branches: CurrentBranch[];
  /** the district chosen in the address bar (footfall area id), or undefined for the default */
  area: string | undefined;
  onArea: (id: string | null) => void;
}) {
  const t = useT();
  const { ctx, branches } = p;
  const [all, setAll] = useState(false);
  const data = useAsync(async () => {
    const [streets, units, meta] = await Promise.all([loadStreets(), loadUnits(), loadMeta()]);
    return { streets: streets.streets, units: units.units, meta };
  }, "footfall");

  const screen = useMemo(() => {
    if (!data || !ctx.units.length) return null;
    // restaurants listed now, counted on the street their shopfront was matched to (units.json)
    const listed = new Map<number, number>();
    for (const u of ctx.units) {
      if (!listedNow(u)) continue;
      const r = data.units[String(u.id)];
      if (r && r[8] >= 0) listed.set(r[8], (listed.get(r[8]) ?? 0) + 1);
    }
    const byArea = new Map<string, { i: number; s: FootStreet; n: number }[]>();
    data.streets.forEach((s, i) => {
      if (s.level < BUSY) return;
      if (branches.some((b) => b.lon != null && b.lat != null && metresToBox(b.lon, b.lat, s.b) <= WITHIN)) return;
      const list = byArea.get(s.area) ?? [];
      list.push({ i, s, n: listed.get(i) ?? 0 });
      byArea.set(s.area, list);
    });
    for (const list of byArea.values()) list.sort((a, b) => b.s.level - a.s.level || a.s.en.localeCompare(b.s.en));
    // districts with the most such streets first; the default is the first
    const areas = data.meta.areas.filter((a) => byArea.has(a.id)).sort((a, b) => byArea.get(b.id)!.length - byArea.get(a.id)!.length || a.en.localeCompare(b.en));
    return { byArea, areas };
  }, [data, ctx.units, branches]);

  if (data === undefined || (data && !screen)) return <Empty>{t("common.loading")}</Empty>;
  if (!data || !screen) return <Empty>{t("ff.brNoData")}</Empty>;
  const chosen = screen.areas.find((a) => a.id === p.area) ?? screen.areas[0];
  const rows = chosen ? screen.byArea.get(chosen.id)! : [];
  const shown = all ? rows : rows.slice(0, ROWS);

  const show = (i: number) => {
    ctx.map.footfall.enter();
    ctx.map.footfall.showStreet(i);
    if (ctx.narrow) ctx.setSheet("peek");
  };

  return (
    <>
      <h5 className="t-sub first">{t("ff.brHead", { name: p.name })}</h5>
      {!chosen ? (
        <Empty>{t("ff.brNone")}</Empty>
      ) : (
        <>
          <div className="t-ctl">
            <span>{t("ff.brIn")}</span>
            <Pick
              look="chip"
              value={chosen.id}
              label={areaName(chosen)}
              aria={t("ff.brIn")}
              onChange={(v) => {
                setAll(false);
                p.onArea(v === screen.areas[0].id ? null : v);
              }}
            >
              {screen.areas.map((a) => (
                <option key={a.id} value={a.id}>
                  {t("ff.brOption", { area: areaName(a), n: screen.byArea.get(a.id)!.length })}
                </option>
              ))}
            </Pick>
          </div>
          <p className="t-order">{t("ff.brShown", { n: rows.length })}</p>
          <ul className="t-rows">
            {shown.map(({ i, s, n }) => {
              const [name, second] = namePair(s);
              return (
                <li key={i}>
                  <button type="button" className="t-row" onClick={() => show(i)}>
                    <RowSwatch level={s.level} />
                    <span className="t-row-main">
                      <b>
                        {name}
                        {second && <small className="fft-second">{second}</small>}
                      </b>
                      <span className="t-row-meta num">{t("ff.brRowMeta", { c: t(CLASS_KEYS[classOf(s.level)]), n })}</span>
                    </span>
                    <span className="t-row-end num">{times(s.level)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <ShowMore total={rows.length} shown={ROWS} all={all} onToggle={() => setAll(!all)} />
        </>
      )}
      <Note>{t("ff.brNote", { name: p.name })}</Note>
    </>
  );
}
