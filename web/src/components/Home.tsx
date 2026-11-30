import { useState } from "react";
import { monthYear } from "../data";
import { placeHue, type PlaceCategory } from "../places";
import type { ToolDef } from "../tools/types";
import type { Meta, UnitProps } from "../types";
import { Icon, PathIcon } from "./Icon";
import { PinMark } from "./PinMark";

// Home: what the map shows, a couple of places to start, the Explore chips and the tools.

interface Props {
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
  onTeams: () => void;
  onLock: () => void;
}

const FIRST = 4; // place chips shown before "More": food shops, convenience stores, supermarkets, pharmacies
// shorter chip names where the category's own label is long
const SHORT: Record<string, string> = { pharmacy: "Pharmacies", beauty: "Hair and beauty", entertainment: "Entertainment", transit: "Transport" };
const count = (n: number) => n.toLocaleString("en-GB");

export function Home(p: Props) {
  const [more, setMore] = useState(false);
  // the first few, plus any switched on further down, so an active layer is never hidden
  const cats = more ? p.categories : p.categories.filter((c, i) => i < FIRST || p.placesOn.has(c.key));
  const hidden = p.categories.length - cats.length;
  return (
    <div className="home">
      <p className="statement">
        Every licensed restaurant in Hong Kong since 2016, and the food shops, stores and services around them. The number on a pin
        counts how often that shop’s sign changed.
      </p>
      {p.examples.length > 0 && (
        <div className="examples" aria-label="Try">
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
        <h3 id="explore-h">Explore</h3>
        <div className="chips" role="group" aria-label="Map layers">
          <button className="chip" aria-pressed={p.restaurants} onClick={p.onRestaurants} aria-label={`Restaurants, ${p.restaurantsNow.toLocaleString("en-GB")} listed now`}>
            <PinMark n={0} size={12} label="" />
            Restaurants
            {p.restaurantsNow > 0 && <span className="chip-n num">{count(p.restaurantsNow)}</span>}
          </button>
          {cats.map((c) => (
            <button
              key={c.key}
              className="chip"
              aria-pressed={p.placesOn.has(c.key)}
              aria-busy={p.loading.has(c.key)}
              onClick={() => p.onPlaces(c.key)}
              aria-label={`${c.label}, ${c.n.toLocaleString("en-GB")}`}
              title={c.kinds.length > 1 ? c.kinds.map((k) => `${k.label} ${k.n.toLocaleString("en-GB")}`).join(" · ") : undefined}
            >
              <i className="chip-dot" style={{ background: placeHue(c.key, p.dark) }} aria-hidden="true" />
              {SHORT[c.key] ?? c.label}
              <span className="chip-n num">{count(c.n)}</span>
            </button>
          ))}
          {(hidden > 0 || more) && (
            <button className="chip more" aria-expanded={more} onClick={() => setMore(!more)}>
              {more ? "Fewer" : `${hidden} more`}
            </button>
          )}
        </div>
      </section>

      <section className="home-group" aria-labelledby="tools-h">
        <h3 id="tools-h">Tools</h3>
        <ul className="toolrows">
          {p.tools.map((t) => (
            <li key={t.id}>
              <button data-tool={t.id} onClick={() => p.onTool(t.id)}>
                <span className="tool-ic">
                  <PathIcon d={t.icon} size={18} />
                </span>
                <span className="tool-tx">
                  <b>{t.title}</b>
                  <small>{t.summary}</small>
                </span>
                <Icon name="chevron" size={16} />
              </button>
            </li>
          ))}
        </ul>
      </section>

      {p.meta && (
        <p className="fine home-foot num">
          FEHD licence lists, {monthYear(p.meta.first_file)} to {monthYear(p.meta.latest_file)}, via DATA.GOV.HK.
        </p>
      )}

      {/* one quiet row for the paid plan; nothing else on Home mentions it */}
      <div className="home-teams">
        {p.plan === "teams" ? (
          <>
            <button className="home-teams-main" onClick={p.onTeams} aria-haspopup="dialog">
              Teams · unlocked on this device
            </button>
            <button className="linkbtn" onClick={p.onLock}>
              Lock
            </button>
          </>
        ) : (
          <button className="home-teams-main" onClick={p.onTeams} aria-haspopup="dialog">
            OpenWhere for teams
            <Icon name="chevron" size={14} />
          </button>
        )}
      </div>
    </div>
  );
}
