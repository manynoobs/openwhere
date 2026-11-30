import { useEffect } from "react";
import { kindLabel, placeHue, type PlaceCategory, type PlaceProps } from "../places";
import { metres } from "../map/geo";
import type { UnitProps } from "../types";
import { Icon } from "./Icon";

// A place from the Explore chips: names in Chinese and English, what kind of place, brand, address,
// and where the record comes from.

interface Props {
  place: PlaceProps;
  at: [number, number];
  category: PlaceCategory | undefined;
  dark: boolean;
  units: UnitProps[];
  /** places of the same brand in this category's file, when the place has a brand */
  sameBrand: number | null;
  /** those places are drawn on the map */
  brandShown: boolean;
  onShowBrand: () => void;
  onClose: () => void;
  onCheck: () => void;
}

const RADIUS = 100;
const NOUN: Record<string, string> = { convenience: "stores", supermarket: "stores", pharmacy: "shops", food_shop: "shops", beauty: "salons", gym: "gyms", hotel: "hotels", mall: "malls" };

export function PlaceCard({ place, at, category, dark, units, sameBrand, brandShown, onShowBrand, onClose, onCheck }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const title = place.tc || place.en || place.b || kindLabel(category, place.k);
  const second = place.tc && place.en && place.en.toLowerCase() !== place.tc.toLowerCase() ? place.en : "";
  const src = category?.sources.find((s) => s.key === place.src) ?? category?.sources[0];
  const near = units.filter((u) => u.l[u.l.length - 1] === "1" && metres(at[0], at[1], u.lon!, u.lat!) <= RADIUS).length;

  return (
    <>
      <div className="panel-head">
        <div className="top">
          <div className="who">
            <p className="place-kind">
              <i style={{ background: placeHue(place.c || place.k, dark) }} aria-hidden="true" />
              {kindLabel(category, place.k)}
              {category && !category.label.toLowerCase().startsWith(kindLabel(category, place.k).toLowerCase()) && <span> · {category.label}</span>}
            </p>
            <h2>{title}</h2>
            {second && <p className="cuisine">{second}</p>}
          </div>
          <button className="close" aria-label="Close" onClick={onClose}>
            <Icon name="close" size={16} />
          </button>
        </div>
        {(place.a || place.st) && (
          <div className="addr">
            {place.st && <span>{place.st} station</span>}
            {place.a && <span>{place.a}</span>}
          </div>
        )}
        <dl className="keyfacts num">
          {place.b && (
            <div>
              <dt>Brand</dt>
              <dd>
                {place.b}
                {sameBrand != null && sameBrand > 1 && (
                  <small>
                    {sameBrand.toLocaleString("en-GB")} {place.b} {NOUN[place.c] ?? "places"} on the map
                  </small>
                )}
              </dd>
            </div>
          )}
          <div>
            <dt>Restaurants listed now within {RADIUS} m</dt>
            <dd>{near}</dd>
          </div>
        </dl>
        <div className="actions">
          <button className="btn primary" onClick={onCheck}>
            <Icon name="target" size={16} />
            Check this spot
          </button>
          {place.b && sameBrand != null && sameBrand > 1 && (
            <button className="btn" onClick={onShowBrand} aria-pressed={brandShown}>
              <Icon name="places" size={16} />
              {brandShown ? `Showing all ${sameBrand.toLocaleString("en-GB")}` : `Show all ${sameBrand.toLocaleString("en-GB")}`}
            </button>
          )}
        </div>
      </div>
      <div className="panel-body">
        {category?.partial && <p className="nodata-line">{category.partial}</p>}
        <p className="fine">
          Source: {src ? src.name : "not recorded"}
          {src?.date ? `, ${src.date}` : ""}. Distances are straight-line.
        </p>
      </div>
    </>
  );
}
