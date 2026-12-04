import { useState } from "react";
import { categoryLabel, fmt, kindLabel as i18nKind, useT, type Key } from "../i18n";
import { placeHue, type PlaceCategory } from "../places";
import type { ToolDef } from "../tools/types";
import type { Meta, UnitProps } from "../types";
import { Icon, PathIcon } from "./Icon";
import { PinMark } from "./PinMark";
import { AskExamples } from "../ask/AskStrip";
import { OPEN_TO_ALL } from "../plan";

// Home: what the map shows, a couple of places to start, the Explore chips and the tools.

interface Props {
  /** Ask the map, when the worker's address is set: three questions to try */
  onAsk?: (q: string) => void;
  meta: Meta | null;
  examples: { label: string; unit: UnitProps }[];
  /** one chain, opened in Brands */
  brandExample: { label: string; open: () => void };
  /** restaurants listed now, for the Restaurants chip */
  restaurantsNow: number;
  onExample: (u: UnitProps) => void;
  categories: PlaceCategory[];
  placesOn: Set<string>;
  loading: Set<string>;
  onPlaces: (key: string) => void;
  restaurants: boolean;
  onRestaurants: () => void;
  dark: boolean;
  tools: ToolDef[];
  onTool: (id: string) => void;
  /** the plan in use on this device */
  plan: "free" | "teams";
  /** footfall is on the map */
  footOn: boolean;
  /** switch the map to Footfall (or back) */
  onFootfall: () => void;
  onTeams: () => void;
  onLock: () => void;
}

const FIRST = 4; // place chips shown before "More": food shops, convenience stores, supermarkets, pharmacies
// shorter chip names where the category's own label is long
const SHORT: Record<string, Key> = { pharmacy: "home.chip.pharmacy", beauty: "home.chip.beauty", entertainment: "home.chip.entertainment", transit: "home.chip.transit" };
const count = (n: number) => fmt.num(n);

export function Home(p: Props) {
  const t = useT();
  const [more, setMore] = useState(false);
  // the first few, plus any switched on further down, so an active layer is never hidden
  const cats = more ? p.categories : p.categories.filter((c, i) => i < FIRST || p.placesOn.has(c.key));
  const hidden = p.categories.length - cats.length;
  return (
    <div className="home">
      {p.onAsk && <AskExamples onAsk={p.onAsk} />}
      <p className="statement">
        {t("home.statement")}
      </p>
      {/* the one thing to try first: the city's pavements lit by how busy they are */}
      <button className="home-foot" aria-pressed={p.footOn} onClick={p.onFootfall}>
        <span className="home-foot-art" aria-hidden="true">
          <i /><i /><i />
        </span>
        <span className="home-foot-tx">{t("foot.home")}</span>
        <Icon name="chevron" size={14} />
      </button>
      {p.examples.length > 0 && (
        <div className="examples" aria-label={t("home.try")}>
          {p.examples.map((e) => (
            <button key={e.label} onClick={() => p.onExample(e.unit)}>
              <PinMark n={e.unit.chg} size={15} />
              {e.label}
            </button>
          ))}
          <button onClick={p.brandExample.open}>{p.brandExample.label}</button>
        </div>
      )}

      <section className="home-group" aria-labelledby="explore-h">
        <h3 id="explore-h">{t("home.explore")}</h3>
        <div className="chips" role="group" aria-label={t("home.layers")}>
          <button className="chip" aria-pressed={p.restaurants} onClick={p.onRestaurants} aria-label={t("home.restaurantsAria", { n: p.restaurantsNow })}>
            <PinMark n={0} size={12} label="" />
            {t("home.restaurants")}
            {p.restaurantsNow > 0 && <span className="chip-n num">{count(p.restaurantsNow)}</span>}
          </button>
          {cats.map((c) => (
            <button
              key={c.key}
              className="chip"
              aria-pressed={p.placesOn.has(c.key)}
              aria-busy={p.loading.has(c.key)}
              onClick={() => p.onPlaces(c.key)}
              aria-label={`${categoryLabel(c.key, c.label)}, ${fmt.num(c.n)}`}
              title={c.kinds.length > 1 ? c.kinds.map((k) => `${i18nKind(c.key, k.key, k.label)} ${fmt.num(k.n)}`).join(" · ") : undefined}
            >
              <i className="chip-dot" style={{ background: placeHue(c.key, p.dark) }} aria-hidden="true" />
              {SHORT[c.key] ? t(SHORT[c.key]) : categoryLabel(c.key, c.label)}
              <span className="chip-n num">{count(c.n)}</span>
            </button>
          ))}
          {(hidden > 0 || more) && (
            <button className="chip more" aria-expanded={more} onClick={() => setMore(!more)}>
              {more ? t("home.fewer") : t("home.more", { n: hidden })}
            </button>
          )}
        </div>
      </section>

      <section className="home-group" aria-labelledby="tools-h">
        <h3 id="tools-h">{t("home.tools")}</h3>
        <ul className="toolrows">
          {p.tools.map((tool) => (
            <li key={tool.id}>
              <button data-tool={tool.id} onClick={() => p.onTool(tool.id)}>
                <span className="tool-ic" aria-hidden="true">
                  <PathIcon d={tool.icon} size={18} />
                </span>
                <span className="tool-tx">
                  <b>{tool.title}</b>
                  <small>{tool.summary}</small>
                </span>
                <Icon name="chevron" size={14} />
              </button>
            </li>
          ))}
        </ul>
      </section>

      {/* one quiet row for the paid plan; nothing else on Home mentions it */}
      {!OPEN_TO_ALL && <div className="home-teams">
        {p.plan === "teams" ? (
          <>
            <button className="home-teams-main" onClick={p.onTeams} aria-haspopup="dialog">
              {t("home.teamsOn")}
            </button>
            <button className="linkbtn" onClick={p.onLock}>
              {t("home.lock")}
            </button>
          </>
        ) : (
          <button className="home-teams-main" onClick={p.onTeams} aria-haspopup="dialog">
            {t("teams.title")}
            <Icon name="chevron" size={14} />
          </button>
        )}
      </div>}
    </div>
  );
}
