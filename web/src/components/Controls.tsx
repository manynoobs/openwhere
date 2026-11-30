import { useEffect, useRef, useState } from "react";
import { activeFilters, CUISINES, DEFAULT_FILTERS, type Filters, type Meta } from "../types";
import { monthYear } from "../data";
import { Icon, type IconName } from "./Icon";
import type { Appearance } from "../theme";

interface Props {
  heat: boolean;
  setHeat: (on: boolean) => void;
  filters: Filters;
  setFilters: (f: Filters) => void;
  shown: number;
  meta: Meta | null;
  appearance: Appearance;
  setAppearance: (a: Appearance) => void;
  /** the open tool's title while it draws its own set of shops on the map */
  toolNote: string | null;
  /** the plan in use on this device, for About */
  plan: "free" | "teams";
}

const LOOKS: [Appearance, string, IconName][] = [
  ["light", "Light", "sun"],
  ["dark", "Dark", "moon"],
  ["auto", "Match system", "auto"],
];

// Map controls, top right: what the map shows (Shops or Shop lifespan), Filters, appearance, About.
export function Controls({ heat, setHeat, filters, setFilters, shown, meta, appearance, setAppearance, toolNote, plan }: Props) {
  const [open, setOpen] = useState<"filters" | "about" | "look" | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const active = activeFilters(filters);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(null);
    };
    // the open popover takes Escape before the cards and sheets underneath it
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setOpen(null);
    };
    window.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const set = (patch: Partial<Filters>) => setFilters({ ...filters, ...patch });

  return (
    <div className="topright" ref={box}>
      <div className="segmented glass" role="group" aria-label="Map mode">
        <button aria-pressed={!heat} onClick={() => setHeat(false)}>Shops</button>
        <button aria-pressed={heat} onClick={() => setHeat(true)} title="Share of new shops no longer listed within three years">Shop lifespan</button>
      </div>
      <div style={{ position: "relative" }}>
        <button className="iconbtn glass" aria-expanded={open === "filters"} onClick={() => setOpen(open === "filters" ? null : "filters")}>
          <Icon name="filter" />
          Filters
          {active > 0 && <span className="count num">{active}</span>}
        </button>
        {open === "filters" && (
          <div className="popover glass" role="dialog" aria-label="Filters">
            {toolNote && (
              <p className="ftool">
                {toolNote} shows its own shops whatever these filters say. They apply to the other shops on the map.
              </p>
            )}
            <div className="fgroup">
              <label className="site-field">
                <span>Brand or shop name</span>
                <input
                  type="search"
                  className="ftext"
                  value={filters.brand}
                  placeholder="McDonald’s, 譚仔, Starbucks"
                  onChange={(e) => set({ brand: e.target.value })}
                />
              </label>
            </div>
            <div className="fgroup frow">
              <label className="site-field">
                <span>Cuisine now</span>
                <select value={filters.cuisine} onChange={(e) => set({ cuisine: e.target.value })}>
                  <option value="">Any</option>
                  {CUISINES.map(([k, l]) => (
                    <option key={k} value={k}>{l}</option>
                  ))}
                </select>
              </label>
              <label className="site-field">
                <span>Price per person</span>
                <select value={filters.price} onChange={(e) => set({ price: Number(e.target.value) })}>
                  <option value={-1}>Any</option>
                  {(meta?.price_bands ?? []).map((b, i) => (
                    <option key={b} value={i}>{b}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="fgroup">
              <h2>Floors</h2>
              <div className="fseg">
                <button aria-pressed={filters.streetOnly} onClick={() => set({ streetOnly: true })}>Street level</button>
                <button aria-pressed={!filters.streetOnly} onClick={() => set({ streetOnly: false })}>All floors</button>
              </div>
            </div>
            <div className="fgroup">
              <h2>Licence types recorded</h2>
              <div className="fseg">
                <button aria-pressed={filters.type === "all"} onClick={() => set({ type: "all" })}>Any</button>
                <button aria-pressed={filters.type === "RL"} onClick={() => set({ type: "RL" })} title="A general restaurant licence was recorded at some point">
                  General
                </button>
                <button aria-pressed={filters.type === "RR"} onClick={() => set({ type: "RR" })} title="Only light refreshment licences were ever recorded">
                  Light only
                </button>
              </div>
            </div>
            <div className="fgroup">
              <h2>Store changes since 2016</h2>
              <div className="fseg">
                {[0, 1, 2, 3, 4].map((n) => (
                  <button key={n} aria-pressed={filters.minChanges === n} onClick={() => set({ minChanges: n })}>
                    {n === 0 ? "Any" : `${n}+`}
                  </button>
                ))}
              </div>
            </div>
            <div className="fgroup">
              <label className="toggle">
                Previously licensed, none listed now
                <span className="switch">
                  <input type="checkbox" checked={filters.prevOnly} onChange={(e) => set({ prevOnly: e.target.checked })} />
                  <span />
                </span>
              </label>
              <label className="toggle">
                Outside seating ever recorded
                <span className="switch">
                  <input type="checkbox" checked={filters.seat} onChange={(e) => set({ seat: e.target.checked })} />
                  <span />
                </span>
              </label>
            </div>
            <div className="pfoot">
              <span className="num">{shown.toLocaleString()} shopfronts shown</span>
              <button className="linkbtn" disabled={active === 0} onClick={() => setFilters(DEFAULT_FILTERS)}>
                Reset
              </button>
            </div>
          </div>
        )}
      </div>
      <div style={{ position: "relative" }}>
        <button
          className="iconbtn glass square"
          aria-label={`Appearance: ${LOOKS.find((l) => l[0] === appearance)![1]}`}
          aria-expanded={open === "look"}
          onClick={() => setOpen(open === "look" ? null : "look")}
        >
          <Icon name={LOOKS.find((l) => l[0] === appearance)![2]} />
        </button>
        {open === "look" && (
          <div className="popover glass menu" role="menu" aria-label="Appearance">
            {LOOKS.map(([key, label, icon]) => (
              <button
                key={key}
                role="menuitemradio"
                aria-checked={appearance === key}
                onClick={() => {
                  setAppearance(key);
                  setOpen(null);
                }}
              >
                <Icon name={icon} size={17} />
                {label}
                {appearance === key && <span className="check"><Icon name="check" size={16} /></span>}
              </button>
            ))}
          </div>
        )}
      </div>
      <div style={{ position: "relative" }}>
        <button className="iconbtn glass square" aria-label="About the data" aria-expanded={open === "about"} onClick={() => setOpen(open === "about" ? null : "about")}>
          <Icon name="info" />
        </button>
        {open === "about" && meta && <About meta={meta} plan={plan} />}
      </div>
    </div>
  );
}

function About({ meta, plan }: { plan: "free" | "teams"; meta: Meta & { district?: string; district_detail?: string; street_units_total?: number; street_units_mapped?: number; gap_threshold_months?: number } }) {
  const coverage = meta.street_units_total ? Math.round((100 * (meta.street_units_mapped ?? 0)) / meta.street_units_total) : null;
  return (
    <div className="about glass" role="dialog" aria-label="About OpenWhere">
      <h2>About OpenWhere</h2>

      <section>
        <h3>What this is</h3>
        <p>
          Every shopfront that has held a restaurant licence in {meta.district_detail ?? "Hong Kong"}, one archived licence list a month from{" "}
          {monthYear(meta.first_file)} to {monthYear(meta.latest_file)}, with the food shops, stores and services around them. It shows
          what the public records say; it is not a record of ownership, tenure or trade, and it gives no advice.
        </p>
      </section>

      <section>
        <h3>How to read it</h3>
        <p>
          The number on a pin is its <b>store changes</b>: how often a shop with a different sign was listed at the address after the previous
          one stopped being listed. A white pin has no licence listed now.
        </p>
        <p>
          <b>Shop lifespan</b> shades the streets by the share of shops first listed since 2016 that were no longer listed three years later.
          The colour fades where it rests on few shops.
        </p>
        <p>
          <b>Rent</b> is the median of shop leases recorded nearby on the same level, with the number of leases it rests on. Cuisine is from
          OpenRice where a listing matched, otherwise guessed from the shop’s name and marked as such. Distances are straight-line.
        </p>
        <dl className="num">
          <dt>Monthly files read (English and Chinese)</dt>
          <dd>{meta.files_good}</dd>
          <dt>Shopfronts on the map</dt>
          <dd>{meta.units.toLocaleString()}</dd>
          <dt>Street-level shopfronts placed</dt>
          <dd>{coverage != null ? `${meta.street_units_mapped?.toLocaleString()} of ${meta.street_units_total?.toLocaleString()} (${coverage}%)` : <span className="nodata">No data</span>}</dd>
        </dl>
      </section>

      <p className="about-plan">
        {plan === "teams" ? "Plan in use: Teams, unlocked on this device with an access code." : "Plan in use: Free."}
      </p>

      <section className="about-sources">
        <h3>Sources</h3>
        <p>
          Contains data from the Government of the Hong Kong SAR: Food and Environmental Hygiene Department (food, trade and hawker
          licences, public markets); Lands Department (iGeoCom); Department of Health Drug Office (register of medicine sellers); Home
          Affairs Department (hotels and guesthouses, clubs, karaoke); Education Bureau (schools); Leisure and Cultural Services
          Department (fitness rooms, sports centres); Culture, Sports and Tourism Bureau (cinemas); Housing Authority (shopping
          centres); via DATA.GOV.HK and the Common Spatial Data Infrastructure portal.
        </p>
        <p>
          Restaurant licence lists {monthYear(meta.first_file)} to {monthYear(meta.latest_file)}
          {meta.rent ? `; shop leases since ${monthYear(meta.rent.since)} and asking rents collected ${monthYear(meta.rent.listings_collected)} from Centaline Commercial; area rents (${meta.rent.area_period.replace("-", " ")}) from the Rating and Valuation Department` : ""}
          ; price per person and cuisine from OpenRice.
        </p>
        <p>© OpenStreetMap contributors, available under the Open Database Licence. Basemap by Protomaps.</p>
      </section>
    </div>
  );
}
