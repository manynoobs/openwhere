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
}

const LOOKS: [Appearance, string, IconName][] = [
  ["light", "Light", "sun"],
  ["dark", "Dark", "moon"],
  ["auto", "Match system", "auto"],
];

// Map controls, top right: what the map shows (Shops or Shop lifespan), Filters, appearance, About.
export function Controls({ heat, setHeat, filters, setFilters, shown, meta, appearance, setAppearance }: Props) {
  const [open, setOpen] = useState<"filters" | "about" | "look" | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const active = activeFilters(filters);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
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
        {open === "about" && meta && <About meta={meta} />}
      </div>
    </div>
  );
}

function About({ meta }: { meta: Meta & { district?: string; district_detail?: string; street_units_total?: number; street_units_mapped?: number; gap_threshold_months?: number } }) {
  const coverage = meta.street_units_total ? Math.round((100 * (meta.street_units_mapped ?? 0)) / meta.street_units_total) : null;
  return (
    <div className="about glass" role="dialog" aria-label="About the data">
      <h2>About the data</h2>
      <p>
        Every point is a shopfront that has held a restaurant licence in {meta.district_detail}. The counts come from the
        Food and Environmental Hygiene Department’s licence lists, one archived file per month from{" "}
        {monthYear(meta.first_file)} to {monthYear(meta.latest_file)}.
      </p>
      <p>
        A <b>store change</b> is a shop with a different sign listed at an address after the previous one stopped being listed.
      </p>
      <p>
        <b>Shop lifespan</b> shows the share of shops that opened here since 2016 and were no longer listed three years later,
        counting shops that are still open as lasting at least that long. Red means high turnover; green means low. The
        colour fades where it rests on few shops.
      </p>
      <p>
        <b>Price per person and cuisine</b> come from OpenRice where a listing matched the shop. Otherwise cuisine is guessed
        from the shop’s name, and left as unclear when the name doesn’t say. <b>Places</b>{" "}
        in Explore and MTR exits come from the Lands Department’s iGeoCom, and pharmacies from the Drug Office register; distances are
        straight-line.
      </p>
      <p>
        <b>Rent nearby</b> is the median of shop leases Centaline Commercial recorded within 150 m (300 m where fewer than five)
        over the last three years, on the same level as the shop: street level or upstairs.
      </p>
      <dl className="num">
        <dt>Monthly files read (English and Chinese)</dt>
        <dd>{meta.files_good}</dd>
        <dt>Files set aside as damaged</dt>
        <dd>{meta.files_quarantined}</dd>
        <dt>Shopfronts on the map</dt>
        <dd>{meta.units.toLocaleString()}</dd>
        <dt>Street-level shopfronts placed</dt>
        <dd>{coverage != null ? `${meta.street_units_mapped?.toLocaleString()} of ${meta.street_units_total?.toLocaleString()} (${coverage}%)` : "–"}</dd>
      </dl>
      <p className="fine">
        From FEHD licence lists. Not a record of ownership, tenancy or business performance.
      </p>
    </div>
  );
}
