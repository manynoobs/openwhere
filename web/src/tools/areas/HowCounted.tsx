import type { ReactNode } from "react";
import { dayMonthYear, HowCounted as How } from "../common";
import type { Meta } from "../../types";
import { longMonth, word } from "./data";
import { useT } from "../../i18n";

/** "How this is counted" for Areas and New and gone: sources, dates and definitions */
export function HowCounted({ meta, hold, children }: { meta: Meta | null; hold: number; children?: ReactNode }) {
  const t = useT();
  const first = longMonth(meta ? meta.first_file.slice(0, 7) : "2016-01");
  const latest = meta ? longMonth(meta.latest_file.slice(0, 7)) : t("areas.latestFile");
  return (
    <How>
        <li>{t("areas.how1", { first, latest, dated: meta ? t("areas.how1Dated", { day: dayMonthYear(meta.latest_file) }) : "" })}</li>
        <li>{t("areas.how2", { n: word(hold) })}</li>
        <li>{t("areas.how3")}</li>
        <li>{t("areas.how4")}</li>
        <li>{t("areas.how5", { since: meta?.rent ? t("areas.how5Since", { month: longMonth(meta.rent.since.slice(0, 7)) }) : "" })}</li>
        <li>{t("areas.how6")}</li>
        {children}
    </How>
  );
}
