// The footfall light: one warm ramp, from a dim sodium ember on the quietest pavements to a near-white
// on the busiest, the way a city's streets read from the air at night. The shader and the interface
// (legend, street card) take their colours from here, so a step looks the same wherever it appears.

/** a level (1.0 = a typical pavement) at the middle of each class, for the six steps */
export const CLASS_LEVEL = [0.32, 0.64, 1.0, 1.58, 2.45, 4.2] as const;

/** the light of each class: [r, g, b] 0..1, as it is added to the night ground */
export const LIGHT: readonly (readonly [number, number, number])[] = [
  [0.5, 0.2, 0.07], // very quiet: an ember
  [0.72, 0.3, 0.08], // quiet
  [0.9, 0.44, 0.12], // typical: sodium amber
  [1.0, 0.6, 0.22], // busy
  [1.0, 0.76, 0.42], // very busy: gold
  [1.0, 0.93, 0.8], // among the busiest: near white, still warm
];

/** how strongly each class shines (core brightness), 0..1 */
export const SHINE = [0.3, 0.42, 0.56, 0.68, 0.8, 0.9] as const;
/** core width in CSS px at zoom 15, before the zoom scale */
export const CORE = [0.7, 0.9, 1.2, 1.6, 2.1, 2.7] as const;
/** glow radius in CSS px at zoom 15 */
export const GLOW = [0.0, 0.6, 1.1, 1.8, 2.6, 3.6] as const;

/** the night ground the light sits on (the basemap's night flavour and the legend's strip) */
export const NIGHT_GROUND = "#0E1116";

const hex2 = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, "0");
/** a class's light as a CSS colour */
export const lightCss = (c: number) => {
  const [r, g, b] = LIGHT[Math.max(0, Math.min(5, c))];
  return `#${hex2(r)}${hex2(g)}${hex2(b)}`;
};
