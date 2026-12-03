import { useEffect, useState } from "react";
import { namePair, useT } from "../../i18n";
import type { MapHandle } from "../types";
import { Disclosure, Empty, Group, Locked, Note } from "../common";
import { FootBars, FootFigure, FootSides, howLine, MARK, RowSwatch, withBold, type SpotFoot } from "../footfall";
import { classOf, CLASS_KEYS, times } from "../../footfall/data";

// Site check's "Footfall outside": the estimate for the pavement at the spot. Free shows the class word;
// Teams (site.footfall) adds the multiple, the three times of week, where it stands within 300 m, the
// other side when both sides are fairly sure, how it was estimated, and the busiest named streets
// within 300 m, which light on the map while their list is open and the map shows Footfall.

export function FootGroup(p: {
  /** undefined while loading, null when there is no pavement within 40 m */
  foot: SpotFoot | null | undefined;
  /** Teams: the full group (the parent loads the 300 m figures only then) */
  full: boolean;
  /** the map shows Footfall */
  footOn: boolean;
  map: MapHandle;
  /** enter Footfall (and, on a phone, lower the sheet) */
  onShow: () => void;
}) {
  const t = useT();
  const { foot, full, footOn, map } = p;
  const [open, setOpen] = useState(false);
  const [focus, setFocus] = useState<number | null>(null);
  const f = foot?.fact;

  // a new spot starts with nothing singled out
  useEffect(() => setFocus(null), [foot]);

  // light the spot's own pavement, and the busiest streets while their list is open (one street when
  // a row is chosen); only while the map shows Footfall, and never while locked
  useEffect(() => {
    if (!full || !footOn || !foot) return;
    const streets = foot.busiest.filter((b) => focus == null || b.street === focus);
    map.footfall.highlightLines([foot.id, ...(open ? streets.flatMap((b) => b.ids) : [])]);
    return () => map.footfall.highlightLines(null);
  }, [full, footOn, foot, open, focus, map]);

  return (
    <Group title={t("ff.site")} className="fft-group">
      {foot === undefined ? (
        <Empty>{t("common.loading")}</Empty>
      ) : !f ? (
        <Empty>{t("ff.siteNone")}</Empty>
      ) : (
        <>
          <FootFigure level={f.level} sub={full ? t("ff.siteTimes", { x: times(f.level) }) : undefined} />
          <Locked feature="site.footfall" title={t("ff.lockedTitle")} says={t("ff.lockedSays")}>
            <FootBars f={f} />
            {f.within300 != null && <p className="fft-line num">{withBold(t("ff.rank", { p: MARK }), `${f.within300}%`)}</p>}
            <FootSides f={f} />
            <Note>{howLine(f)}</Note>
            {!footOn && (
              <button type="button" className="linkbtn t-more" onClick={p.onShow}>
                {t("ff.showOnMap")}
              </button>
            )}
            <Disclosure title={t("ff.busiest")} aside={foot.busiest.length || undefined} open={open} onToggle={setOpen}>
              {foot.busiest.length === 0 ? (
                <Empty>{t("ff.busiestNone")}</Empty>
              ) : (
                <>
                  <ul className="t-rows">
                    {foot.busiest.map((b) => {
                      const [name, second] = namePair(b);
                      const on = focus === b.street;
                      return (
                        <li key={b.street}>
                          <button
                            type="button"
                            className="t-row"
                            aria-pressed={on}
                            onClick={() => {
                              setFocus(on ? null : b.street);
                              if (!on && b.pts.length) map.fitBounds(b.pts, { maxZoom: 18 });
                            }}
                          >
                            <RowSwatch level={b.level} />
                            <span className="t-row-main">
                              <b>{name}</b>
                              {second && <small>{second}</small>}
                            </span>
                            <span className="t-row-end num">
                              <small>{t(CLASS_KEYS[classOf(b.level)])}</small>
                              {times(b.level)}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  <Note>
                    {t("ff.busiestNote")} {footOn && t("ff.busiestLit")}
                  </Note>
                </>
              )}
            </Disclosure>
          </Locked>
        </>
      )}
    </Group>
  );
}
