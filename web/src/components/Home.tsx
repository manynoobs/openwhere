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
  brandExample: { label: string; on: boolean; toggle: () => void };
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
}

const FIRST = 5; // place chips shown before "More"

export function Home(p: Props) {
  const [more, setMore] = useState(false);
  // the first few, plus any switched on further down, so an active layer is never hidden
  const cats = more ? p.categories : p.categories.filter((c, i) => i < FIRST || p.placesOn.has(c.key));
  const hidden = p.categories.length - cats.length;
  return (
    <div className="home">
      <p className="statement">
        Every licensed restaurant in Hong Kong since 2016. The number on each pin counts how often the shop’s sign changed.
      </p>
      {p.examples.length > 0 && (
        <div className="examples" aria-label="Try">
          {p.examples.map((e) => (
            <button key={e.label} onClick={() => p.onExample(e.unit)}>
              <PinMark n={e.unit.chg} size={15} />
              {e.label}
            </button>
          ))}
          <button aria-pressed={p.brandExample.on} onClick={p.brandExample.toggle}>
            {p.brandExample.label}
          </button>
        </div>
      )}

      <section className="home-group" aria-labelledby="explore-h">
        <h3 id="explore-h">Explore</h3>
        <div className="chips" role="group" aria-label="Map layers">
          <button className="chip" aria-pressed={p.restaurants} onClick={p.onRestaurants}>
            <PinMark n={0} size={12} label="" />
            Restaurants
          </button>
          {cats.map((c) => (
            <button
              key={c.key}
              className="chip"
              aria-pressed={p.placesOn.has(c.key)}
              aria-busy={p.loading.has(c.key)}
              onClick={() => p.onPlaces(c.key)}
              title={`${c.n.toLocaleString()} ${c.label.toLowerCase()}`}
            >
              <i className="chip-dot" style={{ background: placeHue(c.key, p.dark) }} aria-hidden="true" />
              {c.label}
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
    </div>
  );
}
