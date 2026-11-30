import { useState } from "react";
import { Icon } from "../../components/Icon";
import { monthYear } from "../../data";
import { placeHue, placePath, kindLabel, type PlaceCategory, type PlaceCollection, type PlaceIndex } from "../../places";
import { PairFigure, ShareBars } from "../charts";
import { BrandPicker } from "./BrandPicker";
import type { Loaded } from "./load";
import {
  PLACE_LABEL,
  SITE_PLACES,
  areaLabel,
  brandName,
  fmtDist,
  hkd,
  placesWithin,
  type Brand,
  type BrandsFile,
  type Network,
  type NearPlace,
  type RentNear,
  type Surroundings,
} from "./metrics";

// The chain groups under Site check's headline: my brand, chains nearby, shops and services, rent.

const n = (x: number) => x.toLocaleString("en-GB");

// ---- My brand ------------------------------------------------------------------------------------------

export function MyBrandGroup(p: {
  brands: Loaded<BrandsFile>;
  brand: Brand | null;
  net: Network | null;
  onPick: (key: string) => void;
  onOpen: (id: number) => void;
}) {
  const [changing, setChanging] = useState(false);
  const { brand, net } = p;
  return (
    <section className="sx-group" aria-labelledby="sx-mine">
      <h3 id="sx-mine">My brand</h3>
      {p.brands === undefined ? (
        <p className="sx-quiet">Loading brands…</p>
      ) : p.brands === null ? (
        <p className="sx-quiet">Brand data has not been built yet.</p>
      ) : !brand || changing ? (
        <>
          <BrandPicker
            brands={p.brands.brands}
            autoFocus={changing}
            onPick={(k) => {
              p.onPick(k);
              setChanging(false);
            }}
          />
          {!brand && <p className="sx-quiet">Set your brand to see how near your own branches are. Kept on this device.</p>}
          {changing && (
            <button className="linkbtn sx-link" onClick={() => setChanging(false)}>
              Cancel
            </button>
          )}
        </>
      ) : (
        <>
          <div className="sx-brand">
            <span className="sx-ring" aria-hidden="true" />
            <span className="sx-bname">
              {brandName(brand)}
              {brand.tc && brand.en && <small>{brand.en}</small>}
            </span>
            <button className="linkbtn sx-link" onClick={() => setChanging(true)}>
              Change
            </button>
          </div>
          {net && (
            <dl className="sx-facts num">
              <div>
                <dt>Nearest branch</dt>
                <dd>
                  {net.nearest ? (
                    <button className="sx-to" onClick={() => p.onOpen(net.nearest!.id)}>
                      {fmtDist(net.nearest.dist)}
                    </button>
                  ) : (
                    "None listed"
                  )}
                </dd>
              </div>
              <div>
                <dt>Within 500 m</dt>
                <dd>{n(net.within500.length)}</dd>
              </div>
              <div>
                <dt>Within 1 km</dt>
                <dd>{n(net.within1k.length)}</dd>
              </div>
            </dl>
          )}
          <p className="sx-note">
            Branches listed now. Straight-line distances; those within 1 km are ringed on the map. {n(brand.now)} across Hong Kong.
          </p>
        </>
      )}
    </section>
  );
}

// ---- Chains nearby -------------------------------------------------------------------------------------

export function ChainsGroup({ sur, brands, onBrand }: { sur: Surroundings; brands: Loaded<BrandsFile>; onBrand: (key: string) => void }) {
  const byKey = new Map((brands ?? null)?.brands.map((b) => [b.k, b]) ?? []);
  return (
    <section className="sx-group" aria-labelledby="sx-chains">
      <h3 id="sx-chains">Chains nearby</h3>
      {sur.chains.length === 0 ? (
        <p className="sx-quiet">No branch of a chain is listed within {sur.radius} m.</p>
      ) : (
        <>
          <p className="sx-lead num">
            {n(sur.chain)} of {n(sur.inside.length)} restaurants here are branches of {n(sur.chains.length)}{" "}
            {sur.chains.length === 1 ? "chain" : "chains"}
          </p>
          <ShareBars
            limit={5}
            rows={sur.chains.map((c) => {
              const b = byKey.get(c.key);
              return {
                key: c.key,
                label: b ? brandName(b) : c.key,
                sub: b?.tc && b.en ? b.en : undefined,
                value: c.n,
                onClick: () => onBrand(c.key),
              };
            })}
          />
        </>
      )}
    </section>
  );
}

// ---- Shops and services nearby ---------------------------------------------------------------------

const SHORT_NAMES = 8;

function placeName(p: NearPlace, cat: PlaceCategory | undefined) {
  const names = [p.tc, p.en].filter(Boolean);
  if (names.length) return { main: names[0], sub: [names[1], p.b && !names.some((x) => x.includes(p.b!)) ? p.b : ""].filter(Boolean).join(" · ") };
  if (p.b) return { main: p.b, sub: kindLabel(cat, p.k) };
  return { main: kindLabel(cat, p.k), sub: "Name not on record" };
}

export function PlacesGroup(p: {
  lon: number;
  lat: number;
  radius: number;
  dark: boolean;
  index: Loaded<PlaceIndex>;
  sets: Record<string, Loaded<PlaceCollection>>;
  open: string | null;
  onOpen: (k: string | null) => void;
  onFly: (lon: number, lat: number) => void;
}) {
  const [all, setAll] = useState(false);
  const partial = SITE_PLACES.map((k) => p.index?.categories.find((c) => c.key === k)).filter((c) => c?.partial);
  return (
    <section className="sx-group" aria-labelledby="sx-places">
      <h3 id="sx-places">Shops and services within {p.radius} m</h3>
      <ul className="sx-places">
        {SITE_PLACES.map((k) => {
          const cat = p.index?.categories.find((c) => c.key === k);
          const fc = p.sets[k];
          const near = fc ? placesWithin(fc, p.lon, p.lat, p.radius) : null;
          const isOpen = p.open === k;
          const shown = near ? (all ? near : near.slice(0, SHORT_NAMES)) : [];
          return (
            <li key={k} className={isOpen ? "open" : ""}>
              <button
                className="sx-prow"
                aria-expanded={isOpen}
                disabled={fc === null || (near != null && near.length === 0)}
                onClick={() => {
                  setAll(false);
                  p.onOpen(isOpen ? null : k);
                }}
              >
                <span className="sx-pic" style={{ color: placeHue(k, p.dark) }} aria-hidden="true">
                  <svg width={16} height={16} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                    <path d={placePath(k)} />
                  </svg>
                </span>
                <span className="sx-plabel">{cat?.label ?? PLACE_LABEL[k]}</span>
                <span className="sx-pcount num">
                  {fc === undefined ? (k === "food_shop" && !isOpen ? "Show" : "…") : fc === null ? "No data" : n(near!.length)}
                </span>
                <span className="sx-chev" aria-hidden="true">
                  <Icon name="chevron" size={14} />
                </span>
              </button>
              {isOpen && near && near.length > 0 && (
                <>
                  <ul className="sx-names">
                    {shown.map((x, i) => {
                      const nm = placeName(x, cat);
                      return (
                        <li key={i}>
                          <button onClick={() => p.onFly(x.lon, x.lat)}>
                            <span className="sx-nm">
                              {nm.main}
                              {nm.sub && <small>{nm.sub}</small>}
                            </span>
                            <span className="num">{fmtDist(x.dist)}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  {near.length > SHORT_NAMES && (
                    <button className="linkbtn sx-more num" onClick={() => setAll(!all)}>
                      {all ? "Show nearest 8" : `Show all ${n(near.length)}`}
                    </button>
                  )}
                </>
              )}
              {isOpen && fc === undefined && <p className="sx-quiet sx-in">Loading…</p>}
            </li>
          );
        })}
      </ul>
      {partial.map((c) => (
        <p key={c!.key} className="sx-note">
          {c!.partial}
        </p>
      ))}
    </section>
  );
}

// ---- Rent nearby ---------------------------------------------------------------------------------------

export function RentGroup({ rent, radius }: { rent: Loaded<RentNear>; radius: number }) {
  return (
    <section className="sx-group" aria-labelledby="sx-rent">
      <h3 id="sx-rent">Rent nearby</h3>
      {rent === undefined ? (
        <p className="sx-quiet">Reading lease records…</p>
      ) : !rent || !rent.leases ? (
        <p className="sx-quiet">
          No data. {rent && rent.checked === 0 ? `No street-level shopfront within ${radius} m.` : `None of the nearest street-level shopfronts within ${radius} m has five or more recorded leases around it.`}
          {rent?.area && rent.areaPsf != null && ` ${areaLabel(rent.area)} average ${hkd(rent.areaPsf)} per sq ft.`}
        </p>
      ) : (
        <>
          <PairFigure
            label="Street-level lease, per sq ft a month"
            value={hkd(rent.leases.psf)}
            refLabel={rent.area && rent.areaPsf != null ? `${areaLabel(rent.area)} average` : ""}
            refValue={rent.area && rent.areaPsf != null ? hkd(rent.areaPsf) : ""}
            note={`Median of ${n(rent.leases.n)} leases within ${rent.leases.radius} m of ${rent.leases.dist < 5 ? "this street-level shopfront" : `the nearest street-level shopfront with lease records, ${fmtDist(rent.leases.dist)} from this spot`}${rent.since ? `, since ${monthYear(rent.since)}` : ""}. Most between ${hkd(rent.leases.psf_low)} and ${hkd(rent.leases.psf_high)}.`}
          />
          {rent.spread && rent.spread.high > rent.spread.low && (
            <p className="sx-note num">
              Figures at the {rent.spread.n} nearest street-level shopfronts with lease records run from {hkd(rent.spread.low)} to {hkd(rent.spread.high)}.
            </p>
          )}
          {rent.asking && (
            <p className="sx-note num">
              Asking now {hkd(rent.asking.psf)} per sq ft, {n(rent.asking.n)} {rent.asking.n === 1 ? "unit" : "units"} within {rent.asking.radius} m.
            </p>
          )}
        </>
      )}
    </section>
  );
}
