import { useState } from "react";
import { Icon } from "../../components/Icon";
import { placeHue, placePath, kindLabel as placeKindLabel, type PlaceCategory, type PlaceCollection, type PlaceIndex } from "../../places";
import { categoryLabel, fmt, kindLabel, namePair, partialLabel, t, useT } from "../../i18n";
import { PairFigure, ShareBars } from "../charts";
import { Disclosure, Empty, Group, Note, ShowMore } from "../common";
import { BrandPicker } from "./BrandPicker";
import { isRetailBrand, type CurrentBrand, type CurrentBranch } from "../files";
import type { Loaded } from "./load";
import {
  placeLabel,
  SITE_PLACES,
  areaLabel,
  brandName,
  fmtDist,
  hkd,
  placesWithin,
  type BrandsFile,
  type Network,
  type NearPlace,
  type RentNear,
  type Surroundings,
} from "./metrics";

// The chain groups under Site check's headline: my brand, chains nearby, shops and services, rent.

const n = (x: number) => fmt.num(x);
const kindName = (cat: PlaceCategory | undefined, key: string, k: string) => kindLabel(key, k, placeKindLabel(cat, k));

// ---- My brand ------------------------------------------------------------------------------------------

export function MyBrandGroup(p: {
  brands: Loaded<CurrentBrand[]>;
  brand: CurrentBrand | null;
  mine: string;
  latest?: string;
  net: Network | null;
  onPick: (key: string) => void;
  onOpen: (branch: CurrentBranch) => void;
}) {
  const t = useT();
  const [changing, setChanging] = useState(false);
  const { brand, net } = p;
  return (
    <Group title={t("site.mine")}>
      {p.brands === undefined ? (
        <Empty>{t("site.mineLoading")}</Empty>
      ) : p.brands === null ? (
        <Empty>{t("site.mineMissing")}</Empty>
      ) : !brand || changing ? (
        <>
          <BrandPicker
            brands={p.brands}
            autoFocus={changing}
            onPick={(k) => {
              p.onPick(k);
              setChanging(false);
            }}
          />
          {!brand && <Note>{t(p.mine ? "common.noData" : "site.mineSet")}</Note>}
          {changing && (
            <button className="linkbtn t-more" onClick={() => setChanging(false)}>
              {t("site.cancel")}
            </button>
          )}
        </>
      ) : (
        <>
          <div className="sx-brand">
            <span className="sx-ring" aria-hidden="true" />
            <span className="sx-bname">
              {brandName(brand)}
              {namePair(brand)[1] && <small>{namePair(brand)[1]}</small>}
            </span>
            <button className="linkbtn" onClick={() => setChanging(true)}>
              {t("site.change")}
            </button>
          </div>
          {net && (
            <dl className="t-facts num">
              <div>
                <dt>{t("site.nearestBranch")}</dt>
                <dd>
                  {net.nearest ? (
                    <button className="linkbtn" onClick={() => p.onOpen(net.nearest!)}>
                      {fmtDist(net.nearest.dist)}
                    </button>
                  ) : (
                    t("common.noData")
                  )}
                </dd>
              </div>
              <div>
                <dt>{t("site.withinCap", { d: fmt.metres(500) })}</dt>
                <dd>{brand.now > 0 && !net.nearest ? t("common.noData") : n(net.within500.length)}</dd>
              </div>
              <div>
                <dt>{t("site.withinCap", { d: t("unit.km", { v: "1" }) })}</dt>
                <dd>{brand.now > 0 && !net.nearest ? t("common.noData") : n(net.within1k.length)}</dd>
              </div>
            </dl>
          )}
          <Note>{isRetailBrand(brand) ? t("site.mineRetailNote", { n: brand.now }) : t("site.mineLicenceNote", { n: brand.now, month: p.latest ? fmt.month(p.latest) : t("common.noData") })}</Note>
        </>
      )}
    </Group>
  );
}

// ---- Chains nearby -------------------------------------------------------------------------------------

export function ChainsGroup({ sur, brands, onBrand }: { sur: Surroundings; brands: Loaded<BrandsFile>; onBrand: (key: string) => void }) {
  const t = useT();
  const byKey = new Map((brands ?? null)?.brands.map((b) => [b.k, b]) ?? []);
  return (
    <Disclosure title={t("site.chains")} aside={sur.chains.length ? t("site.ofN", { a: sur.chain, b: sur.inside.length }) : t("site.none")}>
      {sur.chains.length === 0 ? (
        <Empty>{t("site.chainsNone", { r: String(sur.radius) })}</Empty>
      ) : (
        <>
          <Note className="lead">{t("site.chainsLead", { a: sur.chain, b: sur.inside.length, c: sur.chains.length })}</Note>
          <ShareBars
            limit={5}
            rows={sur.chains.map((c) => {
              const b = byKey.get(c.key);
              return {
                key: c.key,
                label: b ? brandName(b) : c.key,
                sub: b ? namePair(b)[1] || undefined : undefined,
                value: c.n,
                onClick: () => onBrand(c.key),
              };
            })}
          />
        </>
      )}
    </Disclosure>
  );
}

// ---- Shops and services nearby ---------------------------------------------------------------------

const SHORT_NAMES = 8;

function placeName(p: NearPlace, key: string, cat: PlaceCategory | undefined) {
  const names = namePair(p).filter(Boolean);
  if (names.length) return { main: names[0], sub: [names[1], p.b && !names.some((x) => x.includes(p.b!)) ? p.b : ""].filter(Boolean).join(" · ") };
  if (p.b) return { main: p.b, sub: kindName(cat, key, p.k) };
  return { main: kindName(cat, key, p.k), sub: t("site.nameNotOnRecord") };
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
  const t = useT();
  const [all, setAll] = useState(false);
  const partial = SITE_PLACES.map((k) => p.index?.categories.find((c) => c.key === k)).filter((c) => c?.partial);
  return (
    <Disclosure title={t("site.places", { r: String(p.radius) })}>
      <ul className="t-rows sx-places">
        {SITE_PLACES.map((k) => {
          const cat = p.index?.categories.find((c) => c.key === k);
          const fc = p.sets[k];
          const near = fc ? placesWithin(fc, p.lon, p.lat, p.radius) : null;
          const isOpen = p.open === k;
          const shown = near ? (all ? near : near.slice(0, SHORT_NAMES)) : [];
          return (
            <li key={k} className={isOpen ? "open" : ""}>
              <button
                className="t-row sx-prow"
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
                <span className="t-row-main">{categoryLabel(k, cat?.label ?? placeLabel(k))}</span>
                <span className="t-row-end num">
                  {fc === undefined ? (k === "food_shop" && !isOpen ? t("site.show") : "…") : fc === null ? t("common.noData") : n(near!.length)}
                </span>
                <span className="sx-chev" aria-hidden="true">
                  <Icon name="chevron" size={14} />
                </span>
              </button>
              {isOpen && near && near.length > 0 && (
                <>
                  <ul className="t-rows sx-names">
                    {shown.map((x, i) => {
                      const nm = placeName(x, k, cat);
                      return (
                        <li key={i}>
                          <button className="t-row" onClick={() => p.onFly(x.lon, x.lat)}>
                            <span className="t-row-main">
                              <b>{nm.main}</b>
                              {nm.sub && <small>{nm.sub}</small>}
                            </span>
                            <span className="t-row-end num">{fmtDist(x.dist)}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  <span className="sx-more">
                    <ShowMore total={near.length} shown={SHORT_NAMES} all={all} onToggle={() => setAll(!all)} />
                  </span>
                </>
              )}
              {isOpen && fc === undefined && <p className="t-note sx-in">{t("common.loading")}</p>}
            </li>
          );
        })}
      </ul>
      {partial.map((c) => (
        <Note key={c!.key}>{partialLabel(c!.key, c!.partial!)}</Note>
      ))}
    </Disclosure>
  );
}

// ---- Rent nearby ---------------------------------------------------------------------------------------

export function RentGroup({ rent, radius }: { rent: Loaded<RentNear>; radius: number }) {
  const t = useT();
  const r = String(radius);
  return (
    <Disclosure title={t("site.rent")} aside={rent === undefined ? "…" : rent?.leases ? fmt.psf(rent.leases.psf) : t("common.noData")}>
      {rent === undefined ? (
        <Empty>{t("site.rentReading")}</Empty>
      ) : !rent || !rent.leases ? (
        <Empty>
          {rent && rent.checked === 0 ? t("site.rentNoStreet", { r }) : t("site.rentNoLeases", { r })}
          {rent?.area && rent.areaPsf != null && ` ${t("site.rentAreaAvg", { area: areaLabel(rent.area), psf: fmt.psf(rent.areaPsf) })}`}
        </Empty>
      ) : (
        <>
          <PairFigure
            label={t("site.rentLabel")}
            value={hkd(rent.leases.psf)}
            refLabel={rent.area && rent.areaPsf != null ? t("site.rentRef", { area: areaLabel(rent.area) }) : ""}
            refValue={rent.area && rent.areaPsf != null ? hkd(rent.areaPsf) : ""}
            note={t("site.rentNote", {
              n: rent.leases.n,
              r: String(rent.leases.radius),
              where: rent.leases.dist < 5 ? t("site.rentHere") : t("site.rentNearest", { d: fmtDist(rent.leases.dist) }),
              since: rent.since ? t("site.rentSince", { month: fmt.month(rent.since) }) : "",
              lo: hkd(rent.leases.psf_low),
              hi: hkd(rent.leases.psf_high),
            })}
          />
          {rent.spread && rent.spread.high > rent.spread.low && (
            <Note>{t("site.rentSpread", { n: rent.spread.n, lo: hkd(rent.spread.low), hi: hkd(rent.spread.high) })}</Note>
          )}
          {rent.asking && (
            <Note>{t("site.asking", { psf: fmt.psf(rent.asking.psf), n: rent.asking.n, r: String(rent.asking.radius) })}</Note>
          )}
        </>
      )}
    </Disclosure>
  );
}
