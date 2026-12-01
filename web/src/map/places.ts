import type maplibregl from "maplibre-gl";
import type { Map as MLMap } from "maplibre-gl";
import type { Lang } from "../i18n";
import { kindPath, kindsWithGlyphs, placeHue, placePath, type PlaceCollection } from "../places";

// Places from the Explore chips: one source per category. Small quiet dots in the category's hue
// at district zoom, a round tile with the category glyph from street zoom, names from zoom 16.6.
// They sit under the shop pins so the change ramp stays on top.

export const PLACE_PREFIX = "pl-";
const ICON_FROM = 15.6;
export const placeLayerIds = (key: string) => [`${PLACE_PREFIX}${key}-dot`, `${PLACE_PREFIX}${key}-icon`];
export const isPlaceLayer = (id: string) => id.startsWith(PLACE_PREFIX);

function drawTile(key: string, pr: number, dark: boolean, path = placePath(key)) {
  const s = 18;
  const pad = 3;
  const c = document.createElement("canvas");
  c.width = (s + pad * 2) * pr;
  c.height = (s + pad * 2) * pr;
  const g = c.getContext("2d")!;
  g.scale(pr, pr);
  g.save();
  g.shadowColor = "rgba(16, 20, 30, 0.25)";
  g.shadowBlur = 3;
  g.shadowOffsetY = 1;
  g.beginPath();
  g.arc(pad + s / 2, pad + s / 2, s / 2, 0, Math.PI * 2);
  g.fillStyle = dark ? "#1E1F22" : "#FFFFFF";
  g.fill();
  g.restore();
  g.beginPath();
  g.arc(pad + s / 2, pad + s / 2, s / 2 - 1.5, 0, Math.PI * 2);
  g.fillStyle = placeHue(key, dark);
  g.fill();
  // the 20px glyph scaled into the disc
  g.translate(pad + 3, pad + 3);
  g.scale(12 / 20, 12 / 20);
  g.lineWidth = 2.1;
  g.lineCap = "round";
  g.lineJoin = "round";
  g.strokeStyle = "#FFFFFF";
  g.stroke(new Path2D(path));
  return g.getImageData(0, 0, c.width, c.height);
}

const imageName = (key: string) => `plc-${key}`;

const nonempty = (key: string, fallback: maplibregl.ExpressionSpecification | string): maplibregl.ExpressionSpecification => [
  "case",
  ["all", ["has", key], ["!=", ["get", key], ""]],
  ["get", key],
  fallback,
];

function placeName(lang: Lang): maplibregl.ExpressionSpecification {
  const fields = lang === "zh" ? ["tc", "en", "b"] : ["b", "en"];
  return fields.slice().reverse().reduce<maplibregl.ExpressionSpecification | string>(
    (fallback, field) => nonempty(field, fallback),
    "",
  ) as maplibregl.ExpressionSpecification;
}

const placeText = (lang: Lang): maplibregl.ExpressionSpecification => [
  "step", ["zoom"], "", 16.6, placeName(lang),
];

function registerImage(map: MLMap, key: string, dark: boolean) {
  const pr = Math.max(2, Math.ceil(window.devicePixelRatio || 1));
  const put = (name: string, img: ImageData) => {
    if (map.hasImage(name)) map.updateImage(name, img);
    else map.addImage(name, img, { pixelRatio: pr });
  };
  put(imageName(key), drawTile(key, pr, dark));
  // kinds with their own glyph, in the category's hue
  for (const k of kindsWithGlyphs(key)) put(`${imageName(key)}-${k}`, drawTile(key, pr, dark, kindPath(key, k)!));
}
/** the kind's own tile where it has one, else the category's */
const iconFor = (key: string): maplibregl.ExpressionSpecification | string =>
  kindsWithGlyphs(key).length
    ? ["coalesce", ["image", ["concat", `${imageName(key)}-`, ["get", "k"]]], ["image", imageName(key)]]
    : imageName(key);

/** add (once) or show/hide one category's layers; `beforeId` keeps them under the shop pins */
export function setPlaceCategory(map: MLMap, key: string, data: PlaceCollection | null, on: boolean, dark: boolean, beforeId: string | undefined, lang: Lang) {
  const src = `${PLACE_PREFIX}${key}`;
  const [dot, icon] = placeLayerIds(key);
  if (!map.getSource(src)) {
    if (!on || !data) return;
    registerImage(map, key, dark);
    map.addSource(src, { type: "geojson", data });
    const hue = placeHue(key, dark);
    // MTR exits only from street zoom, where a single exit is useful
    const minzoom = key === "mtr" ? 15 : 11;
    map.addLayer(
      {
        id: dot,
        type: "circle",
        source: src,
        minzoom,
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 1.8, 14, 3, ICON_FROM, 3.6],
          "circle-color": hue,
          "circle-stroke-color": dark ? "#1E1F22" : "#FFFFFF",
          "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 11, 0.5, 14, 1.2],
          "circle-opacity": ["interpolate", ["linear"], ["zoom"], ICON_FROM, 0.9, ICON_FROM + 0.4, 0],
          "circle-stroke-opacity": ["interpolate", ["linear"], ["zoom"], ICON_FROM, 1, ICON_FROM + 0.4, 0],
        },
      },
      beforeId,
    );
    map.addLayer(
      {
        id: icon,
        type: "symbol",
        source: src,
        minzoom: ICON_FROM,
        layout: {
          "icon-image": iconFor(key),
          "icon-size": ["interpolate", ["linear"], ["zoom"], ICON_FROM, 0.8, 18, 1],
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
          "text-field": placeText(lang),
          "text-font": ["Noto Sans Medium"], // i18n-ok glyph set name
          "text-size": 10.5,
          "text-offset": [0, 1.1],
          "text-anchor": "top",
          "text-optional": true,
          "text-max-width": 9,
          "text-padding": 2,
        },
        paint: {
          "icon-opacity": ["interpolate", ["linear"], ["zoom"], ICON_FROM, 0, ICON_FROM + 0.4, 1],
          "text-color": dark ? "#C9C9D0" : "#55565C",
          "text-halo-color": dark ? "#1E1F22" : "#FFFFFF",
          "text-halo-width": 1.2,
        },
      },
      beforeId,
    );
  }
  if (map.getLayer(icon)) map.setLayoutProperty(icon, "text-field", placeText(lang));
  for (const id of [dot, icon]) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
}

/** recolour every added category for a theme */
export function themePlaces(map: MLMap, dark: boolean) {
  for (const l of map.getStyle().layers) {
    if (!isPlaceLayer(l.id)) continue;
    const key = l.id.slice(PLACE_PREFIX.length).replace(/-(dot|icon)$/, "");
    if (l.id.endsWith("-dot")) {
      map.setPaintProperty(l.id, "circle-color", placeHue(key, dark));
      map.setPaintProperty(l.id, "circle-stroke-color", dark ? "#1E1F22" : "#FFFFFF");
    } else {
      registerImage(map, key, dark);
      map.setPaintProperty(l.id, "text-color", dark ? "#C9C9D0" : "#55565C");
      map.setPaintProperty(l.id, "text-halo-color", dark ? "#1E1F22" : "#FFFFFF");
    }
  }
}
