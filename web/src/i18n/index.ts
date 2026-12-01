import { useSyncExternalStore } from "react";
import { en, type Key } from "./en";
import { zh } from "./zh";

// The interface language: Traditional Chinese (Hong Kong) or English. No dependency.
//
// Messages live in en.ts and zh.ts, one flat object each with the same keys: en.ts defines the keys,
// zh.ts is typed `Record<Key, string>`, so a key missing from either file (or a stray one in zh.ts)
// fails the build. The glossary every Chinese string follows is in DESIGN.md ("Interface language").
//
// Writing a message
// - `{name}` is replaced by vars.name. A number is formatted with grouping ("1,234"), so pass years and
//   anything else that must stay bare as a string: t("x", { year: String(y) }).
// - `{n|branch|branches}` picks the first word when vars.n is 1, else the second (English plurals).
//   Chinese needs none: write "{n} 間分店".
// - Chinese style: a space between Chinese and Latin letters or figures ("105 間分店", "120 米",
//   "2016 年至今"), none inside a date ("2026年11月").
//
// Using it
// - In a component, `const t = useT()` re-renders the component when the language changes. A memo
//   that builds strings must list `lang` (from useLang()) in its dependencies.
// - Outside React (CSV, print pages, map tooltips), `t()` and `fmt` read the language in force.
// - Shop names and addresses are records, never translated: show Chinese first when lang is "zh".

export type Lang = "en" | "zh";
export type { Key };
export type Vars = Record<string, string | number | null | undefined>;

const KEY = "openwhere.lang";
const CATALOGUES: Record<Lang, Record<Key, string>> = { en, zh };

function initial(): Lang {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "en" || v === "zh") return v;
  } catch {
    /* storage blocked */
  }
  const langs = typeof navigator !== "undefined" ? (navigator.languages?.length ? navigator.languages : [navigator.language]) : [];
  return langs.some((l) => /^zh\b/i.test(l ?? "")) ? "zh" : "en";
}

let lang: Lang = initial();
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

/** <html lang>, the page title and the meta description follow the language */
function stampDocument() {
  if (typeof document === "undefined") return;
  document.documentElement.lang = lang === "zh" ? "zh-Hant-HK" : "en";
  document.title = t("doc.title");
  document.querySelector('meta[name="description"]')?.setAttribute("content", t("doc.description"));
}

export function getLang(): Lang {
  return lang;
}

export function setLang(next: Lang) {
  if (next === lang) return;
  lang = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* storage blocked: the choice lasts this visit */
  }
  stampDocument();
  for (const fn of listeners) fn();
}

stampDocument();

/** the language in force, re-rendering on change */
export function useLang(): Lang {
  return useSyncExternalStore(subscribe, () => lang, () => lang);
}

/** `t` for a component: re-renders it when the language changes */
export function useT() {
  useLang();
  return t;
}

const PLACE = /\{(\w+)(?:\|([^|}]*)\|([^}]*))?\}/g;

/** a message in the language in force, with {vars} filled in */
export function t(key: Key, vars?: Vars): string {
  const msg = CATALOGUES[lang][key] ?? en[key] ?? key;
  if (!vars) return msg;
  return msg.replace(PLACE, (whole, name: string, one?: string, other?: string) => {
    const v = vars[name];
    if (one != null) {
      const n = typeof v === "number" ? v : Number(String(v ?? "").replace(/,/g, ""));
      return n === 1 ? one : other ?? "";
    }
    if (v == null) return whole;
    return typeof v === "number" ? fmt.num(v) : v;
  });
}

/** a message whose key is built at run time (a cuisine, a feature); falls back to `fallback` when absent */
export function tMaybe(key: string, fallback: string, vars?: Vars): string {
  return key in en ? t(key as Key, vars) : fallback;
}

// ---- formatters ------------------------------------------------------------------------------------------

const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ym = (iso: string) => [Number(iso.slice(0, 4)), Number(iso.slice(5, 7))] as const;

export const fmt = {
  /** 1234 -> "1,234" (both languages group in thousands) */
  num: (n: number) => n.toLocaleString("en-GB"),
  /** 0.243 -> "24%"; null -> "No data" */
  pct: (x: number | null | undefined) => (x == null ? t("common.noData") : `${Math.round(x * 100)}%`),
  /** "HK$92"; null -> "No data" */
  money: (x: number | null | undefined) => (x == null ? t("common.noData") : `HK$${fmt.num(Math.round(x))}`),
  /** rent per square foot a month: "HK$92 per sq ft" / "每呎 HK$92" */
  psf: (x: number | null | undefined) => (x == null ? t("common.noData") : t("unit.psf", { v: `HK$${fmt.num(Math.round(x))}` })),
  /** "2026-11" or "2026-11-01" -> "Nov 2026" / "2026年11月" */
  month: (iso: string) => {
    const [y, m] = ym(iso);
    return lang === "zh" ? `${y}年${m}月` : `${MONTHS_EN[m - 1]} ${y}`;
  },
  /** "2026-11" -> "Nov" / "11月" (a chart tick) */
  monthShort: (iso: string) => {
    const m = Number(iso.slice(5, 7));
    return lang === "zh" ? `${m}月` : MONTHS_EN[m - 1];
  },
  /** "2026-11-24" -> "24 Nov 2026" / "2026年11月24日" */
  day: (iso: string) => {
    const [y, m] = ym(iso);
    const d = Number(iso.slice(8, 10));
    return lang === "zh" ? `${y}年${m}月${d}日` : `${d} ${MONTHS_EN[m - 1]} ${y}`;
  },
  /** 2016 -> "’16" (a chart tick; the same in both languages) */
  yearTick: (y: number | string) => `’${String(y).slice(2)}`,
  /** metres: "120 m" / "120 米", from 1 km "1.2 km" / "1.2 公里"; rounded to 5 m */
  dist: (m: number) =>
    m < 1000 ? t("unit.m", { v: String(Math.round(m / 5) * 5) }) : t("unit.km", { v: (m / 1000).toFixed(1) }),
  /** exact metres, unrounded: "50 m" / "50 米" (a radius, a threshold) */
  metres: (m: number) => t("unit.m", { v: fmt.num(m) }),
  /** a number of months as years and months: "3 years 2 months" / "3 年 2 個月" */
  months: (n: number) => {
    const y = Math.floor(n / 12);
    const m = Math.round(n - y * 12);
    if (y && m) return t("unit.yearsMonths", { y, m });
    if (y) return t("unit.years", { y });
    return t("unit.monthsN", { m });
  },
  /** a list: "a, b and c" / "a、b及c" */
  list: (items: string[]) => {
    if (items.length < 2) return items[0] ?? "";
    const head = items.slice(0, -1).join(lang === "zh" ? "、" : ", ");
    return lang === "zh" ? `${head}及${items[items.length - 1]}` : `${head} and ${items[items.length - 1]}`;
  },
};

/** two names of a record (shop, place, area): the interface language's first, without repeats or blanks */
export function namePair(n: { en?: string | null; tc?: string | null }): [string, string] {
  const a = (lang === "zh" ? n.tc : n.en)?.trim() ?? "";
  const b = (lang === "zh" ? n.en : n.tc)?.trim() ?? "";
  if (!a) return [b, ""];
  if (!b || a.toLowerCase() === b.toLowerCase()) return [a, ""];
  return [a, b];
}

/** one name of a record in the interface language, falling back to the other */
export const nameOf = (n: { en?: string | null; tc?: string | null }) => namePair(n)[0];

export { cuisineLabel, priceBandLabel, districtLabel, stationLabel, exitLabel, categoryLabel, kindLabel, sourceLabel, partialLabel, licenceTypeLabel } from "./labels";
