import type { ReactNode } from "react";
import { dayMonthYear } from "../common";
import type { Meta } from "../../types";
import { longMonth, word } from "./data";

/** the disclosure that closes Areas and New and gone: sources, dates and definitions */
export function HowCounted({ meta, hold, children }: { meta: Meta | null; hold: number; children?: ReactNode }) {
  const first = meta ? longMonth(meta.first_file.slice(0, 7)) : "January 2016";
  const latest = meta ? longMonth(meta.latest_file.slice(0, 7)) : "the latest file";
  return (
    <details className="aw-how">
      <summary>
        <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M8 5.5 12.5 10 8 14.5" />
        </svg>
        How this is counted
      </summary>
      <ul>
        <li>
          Source: the Food and Environmental Hygiene Department’s monthly lists of licensed restaurants, {first} to {latest}
          {meta ? ` (latest file dated ${dayMonthYear(meta.latest_file)})` : ""}. A “sign” is one shop name at one shopfront.
        </li>
        <li>
          A sign counts as no longer listed after {word(hold)} months off the list, because licences often drop off for a month or
          two at renewal. The month given is the first file without it.
        </li>
        <li>
          A station area is the restaurants whose nearest MTR exit belongs to that station, within 800 m. Restaurants farther than
          800 m from every exit belong to no station area. Districts are the department’s own.
        </li>
        <li>
          “No longer listed within three years” counts street-level signs only: of those first listed since 2016 and at least three
          years before the latest file, the share not listed three years later. Shown from 20 signs.
        </li>
        <li>
          Street rent: the median of Centaline lease records at street level{meta?.rent ? ` since ${longMonth(meta.rent.since.slice(0, 7))}` : ""}, per
          square foot a month, across units with a record. Shown only when at least 5 units have one; small samples are not shown.
        </li>
        <li>
          A chain is a brand with 3 or more branches at 3 or more places since 2016. Cuisine and price per person come from OpenRice
          where a listing matched; otherwise cuisine is guessed from the sign.
        </li>
        {children}
      </ul>
    </details>
  );
}
