import { useEffect } from "react";
import { categoryName, kindLabel, partialText, placeHue, sourceName, type PlaceCategory, type PlaceProps } from "../places";
import { fmt, namePair, stationLabel, t, tMaybe, useT } from "../i18n";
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
const NOUN: Record<string, "stores" | "shops" | "salons" | "gyms" | "hotels" | "malls"> = { convenience: "stores", supermarket: "stores", pharmacy: "shops", household: "stores", food_shop: "shops", beauty: "salons", gym: "gyms", hotel: "hotels", mall: "malls" };

export function PlaceCard({ place, at, category, dark, units, sameBrand, brandShown, onShowBrand, onClose, onCheck }: Props) {
  useT();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const [first, second] = namePair(place);
  const title = first || place.b || kindLabel(category, place.k);
  const src = category?.sources.find((s) => s.key === place.src) ?? category?.sources[0];
  const near = units.filter((u) => u.l[u.l.length - 1] === "1" && metres(at[0], at[1], u.lon!, u.lat!) <= RADIUS).length;

  const kind = kindLabel(category, place.k);
  const cat = category ? categoryName(category) : "";
  const showCat = cat && !cat.toLowerCase().startsWith(kind.toLowerCase());
  return (
    <>
      <div className="panel-head unit-head">
        <div className="top">
          <p className="place-kind">
            <i style={{ background: placeHue(place.c || place.k, dark) }} aria-hidden="true" />
            <span>
              {kind}
              {showCat && <em>{cat}</em>}
            </span>
          </p>
          <button className="close" aria-label={t("common.close")} onClick={onClose}>
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="sign lead">
          <h2>{title}</h2>
          {second && <p className="sign-alt">{second}</p>}
        </div>
      </div>
      <div className="panel-body unit-body">
        {(place.a || place.st) && (
          <div className="addr">
            {place.a && <span>{place.a}</span>}
            {place.st && <span>{t("place.station", { name: stationLabel(place.st) })}</span>}
          </div>
        )}
        <dl className="factrow num">
          {place.b && (
            <div>
              <dt>{t("place.brand")}</dt>
              <dd>
                {place.b}
                {sameBrand != null && sameBrand > 1 && (
                  <small>{t("place.sameBrand", { n: sameBrand, brand: place.b, noun: tMaybe(`place.noun.${NOUN[place.c] ?? "places"}`, "places") })}</small>
                )}
              </dd>
            </div>
          )}
          <div>
            <dt>{t("place.restaurantsNear", { r: RADIUS })}</dt>
            <dd>{near}</dd>
          </div>
        </dl>
        <div className="actions">
          <button className="btn primary" onClick={onCheck}>
            <Icon name="target" size={16} />
            {t("panel.check")}
          </button>
          {place.b && sameBrand != null && sameBrand > 1 && (
            <button className="btn" onClick={onShowBrand} aria-pressed={brandShown}>
              <Icon name="places" size={16} />
              {t(brandShown ? "place.showingAll" : "place.showAll", { n: sameBrand })}
            </button>
          )}
        </div>
        {category?.partial && <p className="nodata-line">{partialText(category)}</p>}
        <p className="fine place-source">
          {src?.date
            ? t("place.sourceDated", { name: sourceName(src), date: fmt.day(src.date) })
            : t("place.source", { name: src ? sourceName(src) : t("place.sourceNone") })}{" "}
          {t("place.straight")}
        </p>
      </div>
    </>
  );
}
