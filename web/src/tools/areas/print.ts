import type { Meta } from "../../types";
import { fmt as f, namePair, priceBandLabel, t } from "../../i18n";
import type { PrintDoc } from "../site/print";
import type { Cell, FactGroup } from "../site/facts";
import { busiestBand, fmt, longMonth, money, pct, signed, word, type Area, type AreasFile, type AreaStats } from "./data";

/** Loaded only for Print; figures come from the opened area's AreasFile. */
export function areaPrintDoc(area: Area, data: AreasFile, meta: Meta | null, image: string | null): PrintDoc {
  const stats = [area.stats, data.hk];
  const none = (): Cell => ({ v: t("common.noData"), none: true });
  const row = (label: string, value: (s: AreaStats) => Cell) => ({ label, cells: stats.map(value) });
  const groups: FactGroup[] = [{
    title: t("areas.vsHk"),
    rows: [
      row(t("areas.m.now"), (s) => ({ v: fmt(s.now) })),
      row(t("areas.printStreet"), (s) => ({ v: fmt(s.street) })),
      row(t("areas.gone3"), (s) => s.gone3 == null ? none() : { v: pct(s.gone3) }),
      row(t("areas.rent"), (s) => s.psf == null ? none() : {
        v: money(s.psf), sub: s.psf_n != null ? t("areas.printRentSample", { n: fmt(s.psf_n) }) : undefined,
      }),
      row(t("areas.chainShare"), (s) => s.now ? { v: pct(s.chain / s.now), sub: t("areas.chainNote", { c: fmt(s.chain), n: fmt(s.now) }) } : none()),
      row(t("areas.price"), (s) => {
        const b = busiestBand(s.pr);
        return b >= 0 && meta?.price_bands[b] ? {
          v: priceBandLabel(meta.price_bands[b], b),
          sub: t("areas.printPriceSample", { p: fmt(s.pr.reduce((a, b) => a + b, 0)), n: fmt(s.now) }),
        } : none();
      }),
    ],
  }, {
    title: t("areas.netCaption"),
    rows: [8, 9, 10].map((i) => row(t("areas.printNet", { year: String(2016 + i) }), (s) =>
      s.opened[i] == null || s.gone[i] == null ? none() : { v: signed(s.opened[i] - s.gone[i]) })),
  }];
  const [main, second] = namePair(area);
  return {
    area: true,
    title: t("areas.printTitle", { name: main }),
    subtitle: [second, t(area.kind === "st" ? "areas.station" : "areas.district")].filter(Boolean).join(" · "),
    image,
    sites: [{ label: main, where: second }, { label: t("areas.hkRow"), where: "" }],
    groups,
    notes: [
      t("areas.how1", {
        first: meta ? longMonth(meta.first_file.slice(0, 7)) : t("common.noData"),
        latest: meta ? longMonth(meta.latest_file.slice(0, 7)) : t("common.noData"),
        dated: meta ? t("areas.how1Dated", { day: f.day(meta.latest_file) }) : "",
      }),
      t("areas.how3"),
      t("areas.how4"),
      t("areas.how5", { since: meta?.rent ? t("areas.how5Since", { month: longMonth(meta.rent.since.slice(0, 7)) }) : "" }),
      t("areas.how6"),
      t("areas.changeNote", { year: "2026", n: word(data.hold_months) }),
      t("areas.printGenerated", { date: f.day(data.generated.slice(0, 10)) }),
      t("areas.printMap"),
    ],
  };
}
