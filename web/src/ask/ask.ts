// Ask the map: a question in any language becomes one of the app's own views (worker/ask). The worker
// returns a view; this file checks it again against what the app supports, names its parts as chips,
// and takes one part away when a chip is removed. Every figure then comes from the app's own records.

import { toolById } from "../tools";
import { CUISINE_LABEL } from "../types";
import SAVED from "./saved.json";
import { categoryLabel, cuisineLabel, districtLabel, fmt, priceBandLabel, stationLabel, t, type Key, type Lang } from "../i18n";

/** the worker's address, set at build time; unset hides the feature */
export const ASK_URL: string = (import.meta.env.VITE_ASK_URL as string | undefined)?.trim() ?? "";
export const MAX_Q = 200;

type Band = "s" | "m" | "l";
export interface AskView {
  tool?: string;
  /** the tool's address-bar params */
  params?: Record<string, string>;
  mode?: "lifespan" | "footfall";
  when?: "lunch" | "eve" | "weekend";
  /** the For lease layer on, with its filters */
  lease?: { floor?: "street" | "upstairs"; size?: Band; rent?: Band };
  filters?: { cuisine?: string; price?: number; type?: "RL" | "RR"; allFloors?: true; seat?: true; prev?: true; minChanges?: number };
  places?: string[];
}
export interface AskReply {
  view: AskView;
  unsupported?: boolean;
  reason?: string;
  note?: string;
  unmatched?: { brand?: string; vs?: string };
}
export type AskError = "rate" | "offline" | "unavailable" | "long";
export interface Chip {
  key: string;
  label: string;
}

/** what the app has, to check a view against */
export interface Known {
  districts: Record<string, string>;
  stations: Map<number, { en: string; tc: string; d: string; lon: number; lat: number }>;
  brands: Map<string, { en: string; tc: string }>;
  /** place category key -> English label */
  places: Map<string, string>;
  priceBands: string[];
}

// ---- reads like a question --------------------------------------------------------------------------------

const ZH_ASK = /[?？]|嗎|嘛|冇|有無|有沒有|邊度|邊個|邊間|邊區|邊條|哪|點樣|幾多|多少|比較|咩|什麼|甚麼|放租|租金|附近|最多|最少|新開|執咗|人流|人多|分店|連鎖|以下|以上/;
const EN_ASK = /\?|^(where|what|which|how|show|compare|find|list|are|is|do|does|who|why|when|any|new|busy)\b|\b(for lease|for rent|near|compare|versus|vs\.?|branches|opened|closed|busiest|under \$|per sq)\b/i;
export function looksLikeQuestion(q: string) {
  const s = q.trim();
  if (s.length < 4) return false;
  if (ZH_ASK.test(s) || EN_ASK.test(s)) return true;
  const cjk = (s.match(/[㐀-鿿]/g) ?? []).length;
  return cjk >= 10 || (cjk === 0 && s.split(/\s+/).length >= 5);
}

// ---- the request -------------------------------------------------------------------------------------------

// Answers kept on the device, so a question asked before (and the demo's own questions, saved with
// scripts/save-ask.mjs) answer at once, even with no network.
const norm = (q: string) => q.trim().replace(/\s+/g, " ").replace(/[?？。.!！\s]+$/u, "").toLowerCase();
const SAVED_BY_Q = new Map<string, AskReply>();
for (const [k, v] of Object.entries(SAVED as Record<string, AskReply>)) {
  const [lang, ...rest] = k.split("|");
  SAVED_BY_Q.set(`${lang}|${norm(rest.join("|"))}`, v);
}
const KEPT = "ow.ask.kept";
function kept(): Record<string, AskReply> {
  try {
    return JSON.parse(localStorage.getItem(KEPT) ?? "{}") ?? {};
  } catch {
    return {};
  }
}
function keep(key: string, reply: AskReply) {
  try {
    const all = kept();
    delete all[key];
    all[key] = reply;
    const keys = Object.keys(all);
    for (const k of keys.slice(0, Math.max(0, keys.length - 50))) delete all[k];
    localStorage.setItem(KEPT, JSON.stringify(all));
  } catch {
    /* storage full or blocked: the question is simply asked again next time */
  }
}

export async function askMap(q: string, lang: Lang, signal?: AbortSignal): Promise<AskReply> {
  if ([...q].length > MAX_Q) throw "long" satisfies AskError;
  const key = `${lang}|${norm(q)}`;
  const saved = SAVED_BY_Q.get(key);
  if (saved) return structuredClone(saved);
  try {
    const reply = await askWorker(q, lang, signal);
    keep(key, reply);
    return reply;
  } catch (e) {
    const before = kept()[key];
    if (before && !signal?.aborted) return before;
    throw e;
  }
}

async function askWorker(q: string, lang: Lang, signal?: AbortSignal): Promise<AskReply> {
  const timeout = new AbortController();
  const timer = window.setTimeout(() => timeout.abort(), 20000);
  signal?.addEventListener("abort", () => timeout.abort());
  let res: Response;
  try {
    res = await fetch(ASK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ q, lang }),
      signal: timeout.signal,
    });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw (navigator.onLine === false ? "offline" : "unavailable") satisfies AskError;
  } finally {
    window.clearTimeout(timer);
  }
  if (res.status === 429) throw "rate" satisfies AskError;
  const body = await res.json().catch(() => null);
  if (res.status === 400 && body?.error === "too_long") throw "long" satisfies AskError;
  if (!res.ok || !body || typeof body.view !== "object") throw "unavailable" satisfies AskError;
  return body as AskReply;
}

// ---- checking a view against the app ------------------------------------------------------------------------

const one = <T extends string>(v: unknown, list: readonly T[]) => (list as readonly unknown[]).includes(v) ? (v as T) : undefined;
const AREA_METRICS = ["now", "new12", "gone3", "psf", "chain"] as const;
const isCuisine = (c: unknown): c is string => typeof c === "string" && c !== "unknown" && c in CUISINE_LABEL;

function areaOk(ref: string | undefined, k: Known, stationPrefix: "st" | "s" = "st") {
  if (!ref) return false;
  const [kind, id] = ref.split(":");
  if (kind === "d") return id in k.districts;
  return kind === stationPrefix && k.stations.has(Number(id));
}

function cleanParams(tool: string, p: Record<string, string>, k: Known): Record<string, string> {
  const out: Record<string, string> = {};
  const keep = (key: string, ok: boolean) => ok && (out[key] = p[key]);
  if (tool === "site") {
    const m = /^(\d+\.\d+),(\d+\.\d+),(\d+)(?:,(\w+))?$/.exec(p.site ?? "");
    if (m && +m[1] > 113.8 && +m[1] < 114.5 && +m[2] > 22.1 && +m[2] < 22.6 && +m[3] >= 50 && +m[3] <= 500 && (!m[4] || isCuisine(m[4]))) out.site = p.site;
  } else if (tool === "brands") {
    if (!k.brands.has(p.brand)) return {};
    out.brand = p.brand;
    keep("area", areaOk(p.area, k, "s"));
    keep("seg", p.seg === "gone");
    keep("vs", k.brands.has(p.vs) && p.vs !== p.brand);
    keep("show", !!one(p.show, ["notin", "foot"] as const) || (p.show === "compare" && !!out.vs));
    keep("min", ["50", "200", "400"].includes(p.min));
  } else if (tool === "areas") {
    const only = (p.only ?? "").split(",").filter((r) => areaOk(r, k));
    if (only.length >= 2 && only.every((r) => r.split(":")[0] === only[0].split(":")[0])) out.only = only.join(",");
    keep("view", !!one(p.view, ["st", "d"] as const));
    keep("area", areaOk(p.area, k));
    keep("sort", !!one(p.sort, AREA_METRICS));
    keep("dir", !!out.sort && !!one(p.dir, ["asc", "desc"] as const));
  } else if (tool === "feed") {
    keep("area", areaOk(p.area, k));
    keep("cu", isCuisine(p.cu));
    keep("chains", p.chains === "1");
    keep("month", /^\d{4}-\d{2}$/.test(p.month ?? ""));
    keep("list", p.list === "g");
  } else if (tool === "lease") {
    keep("d", !!p.d && p.d in k.districts);
    keep("fl", !!one(p.fl, ["street", "upstairs", "basement", "mall"] as const));
    keep("sz", !!one(p.sz, ["s", "m", "l"] as const));
    keep("rt", !!one(p.rt, ["s", "m", "l"] as const));
    keep("lic", p.lic === "1");
    keep("new", p.new === "1");
    keep("sort", !!one(p.sort, ["rent", "psf", "sqft", "since"] as const));
    keep("dir", !!one(p.dir, ["asc", "desc"] as const));
  }
  return out;
}

/** the view with everything the app does not support taken out */
export function cleanView(v: AskView | null | undefined, k: Known): AskView {
  const out: AskView = {};
  if (!v || typeof v !== "object") return out;
  if (typeof v.tool === "string" && toolById(v.tool)) {
    out.tool = v.tool;
    const params = cleanParams(v.tool, v.params && typeof v.params === "object" ? v.params : {}, k);
    if (Object.keys(params).length) out.params = params;
  }
  const mode = one(v.mode, ["lifespan", "footfall"] as const);
  if (mode) out.mode = mode;
  const when = mode === "footfall" ? one(v.when, ["lunch", "eve", "weekend"] as const) : undefined;
  if (when) out.when = when;
  if (!mode && v.lease && typeof v.lease === "object") {
    const l: NonNullable<AskView["lease"]> = {};
    const floor = one(v.lease.floor, ["street", "upstairs"] as const);
    const size = one(v.lease.size, ["s", "m", "l"] as const);
    const rent = one(v.lease.rent, ["s", "m", "l"] as const);
    if (floor) l.floor = floor;
    if (size) l.size = size;
    if (rent) l.rent = rent;
    out.lease = l;
  }
  const f = v.filters;
  if (f && typeof f === "object") {
    const g: NonNullable<AskView["filters"]> = {};
    if (isCuisine(f.cuisine)) g.cuisine = f.cuisine;
    if (Number.isInteger(f.price) && f.price! >= 0 && f.price! < k.priceBands.length) g.price = f.price;
    const type = one(f.type, ["RL", "RR"] as const);
    if (type) g.type = type;
    if (f.allFloors === true) g.allFloors = true;
    if (f.seat === true) g.seat = true;
    if (f.prev === true) g.prev = true;
    if (Number.isInteger(f.minChanges) && f.minChanges! >= 1 && f.minChanges! <= 9) g.minChanges = f.minChanges;
    if (Object.keys(g).length) out.filters = g;
  }
  if (Array.isArray(v.places)) {
    const places = [...new Set(v.places.filter((p) => typeof p === "string" && k.places.has(p)))];
    if (places.length) out.places = places;
  }
  return out;
}

export const isEmptyView = (v: AskView) => Object.keys(v).length === 0;

// ---- chips ---------------------------------------------------------------------------------------------------

const BAND: Record<Band, "S" | "M" | "L"> = { s: "S", m: "M", l: "L" };
const LEASE_SORT: Record<string, Key> = { rent: "lease.sortRent", psf: "lease.sortPsf", sqft: "lease.sortSize", since: "lease.sortSince" };
const LEASE_FLOOR: Record<string, Key> = { street: "lease.street", upstairs: "lease.upstairs", basement: "lease.fl.basement", mall: "lease.otherFloor" };

function areaName(ref: string, k: Known) {
  const [kind, id] = ref.split(":");
  if (kind === "d") return districtLabel(id, k.districts[id] ?? id);
  const s = k.stations.get(Number(id));
  return s ? t("ask.chip.station", { name: stationLabel(s.en, s.tc) }) : ref;
}
function brandName(key: string, k: Known, lang: Lang) {
  const b = k.brands.get(key);
  return b ? (lang === "zh" ? b.tc || b.en : b.en || b.tc) || key : key;
}

/** the For lease layer's filter that the Shops for lease list repeats */
const LIST_KEY = { floor: "fl", size: "sz", rent: "rt" } as const;
const same = (v: AskView, k: keyof typeof LIST_KEY) => v.tool === "lease" && !!v.lease?.[k] && v.params?.[LIST_KEY[k]] === v.lease[k];

/** one chip per part of the view, in the interface language */
export function chipsOf(v: AskView, k: Known, lang: Lang): Chip[] {
  const chips: Chip[] = [];
  const add = (key: string, label: string) => chips.push({ key, label });
  const p = v.params ?? {};
  if (v.tool) add("tool", t(`tool.${v.tool}` as Key));
  for (const [key, val] of Object.entries(p)) {
    switch (key) {
      case "site": {
        const [lon, lat, r, cu] = val.split(",");
        const st = [...k.stations.values()].find((s) => Math.abs(s.lon - +lon) < 2e-4 && Math.abs(s.lat - +lat) < 2e-4);
        if (st) add("p.site", t("ask.chip.spot", { name: stationLabel(st.en, st.tc) }));
        add("p.site.r", t("ask.chip.radius", { r: fmt.metres(+r) }));
        if (cu) add("p.site.cu", cuisineLabel(cu));
        break;
      }
      case "brand":
        add("p.brand", brandName(val, k, lang));
        break;
      case "vs":
        add("p.vs", t("ask.chip.vs", { name: brandName(val, k, lang) }));
        break;
      case "area":
        add("p.area", areaName(val.replace(/^s:/, "st:"), k));
        break;
      case "only":
        add("p.only", fmt.list(val.split(",").map((r) => areaName(r, k))));
        break;
      case "seg":
        add("p.seg", t("brands.noLonger"));
        break;
      case "show":
        if (val !== "compare") add("p.show", t(val === "notin" ? "brands.notIn" : "ff.br"));
        break;
      case "min":
        add("p.min", t("ask.chip.minRest", { n: +val }));
        break;
      case "view":
        if (!p.only) add("p.view", t(val === "st" ? "areas.stations" : "areas.districts"));
        break;
      case "sort": {
        const what = v.tool === "areas" ? t(`areas.m.${val}` as Key) : t(LEASE_SORT[val]);
        const asc = v.tool === "areas" ? p.dir === "asc" : p.dir ? p.dir === "asc" : val !== "since";
        add("p.sort", t(asc ? "ask.chip.sortAsc" : "ask.chip.sortDesc", { what }));
        break;
      }
      case "cu":
        add("p.cu", cuisineLabel(val));
        break;
      case "chains":
        add("p.chains", t("feed.chainsOnly"));
        break;
      case "month":
        add("p.month", fmt.month(val));
        break;
      case "list":
        add("p.list", t(val === "g" ? "record.noLongerListed" : "record.firstListed"));
        break;
      case "d":
        add("p.d", districtLabel(val, k.districts[val] ?? val));
        break;
      case "fl":
        add("p.fl", t(LEASE_FLOOR[val]));
        break;
      case "sz":
        add("p.sz", t("ask.chip.size", { band: t(`lease.size${BAND[val as Band]}`) }));
        break;
      case "rt":
        add("p.rt", t("ask.chip.rent", { band: t(`lease.rent${BAND[val as Band]}`) }));
        break;
      case "lic":
        add("p.lic", t("lease.wasLicensed"));
        break;
      case "new":
        add("p.new", t("lease.newOnly"));
        break;
    }
  }
  if (v.mode) add("mode", t(v.mode === "footfall" ? "foot.mode" : "controls.lifespan"));
  if (v.when) add("when", t(`foot.period.${v.when}`));
  if (v.lease) {
    add("lease", t("lease.button"));
    // the layer's filters that repeat the Shops for lease list's own are one chip (taken away together)
    if (v.lease.floor && !same(v, "floor")) add("lease.floor", t(LEASE_FLOOR[v.lease.floor]));
    if (v.lease.size && !same(v, "size")) add("lease.size", t("ask.chip.size", { band: t(`lease.size${BAND[v.lease.size]}`) }));
    if (v.lease.rent && !same(v, "rent")) add("lease.rent", t("ask.chip.rent", { band: t(`lease.rent${BAND[v.lease.rent]}`) }));
  }
  const f = v.filters ?? {};
  if (f.cuisine) add("f.cuisine", cuisineLabel(f.cuisine));
  if (f.price != null) add("f.price", t("ask.chip.price", { band: priceBandLabel(k.priceBands[f.price] ?? "", f.price) }));
  if (f.type) add("f.type", t(f.type === "RL" ? "controls.general" : "controls.lightOnly"));
  if (f.allFloors) add("f.allFloors", t("controls.allFloors"));
  if (f.seat) add("f.seat", t("controls.seat"));
  if (f.prev) add("f.prev", t("controls.prevOnly"));
  if (f.minChanges) add("f.minChanges", t("ask.chip.minChanges", { n: f.minChanges }));
  for (const key of v.places ?? []) add(`pl.${key}`, categoryLabel(key, k.places.get(key) ?? key));
  return chips;
}

/** the view without the part a chip names */
export function withoutChip(v: AskView, key: string): AskView {
  const out: AskView = JSON.parse(JSON.stringify(v));
  const p = out.params ?? {};
  if (key === "tool") {
    delete out.tool;
    delete out.params;
  } else if (key === "p.site") delete p.site;
  else if (key === "p.site.r" || key === "p.site.cu") {
    const [lon, lat, r, cu] = (p.site ?? "").split(",");
    p.site = key === "p.site.r" ? `${lon},${lat},200${cu ? `,${cu}` : ""}` : `${lon},${lat},${r}`;
  } else if (key === "p.vs") {
    delete p.vs;
    if (p.show === "compare") delete p.show;
  } else if (key === "p.sort") {
    delete p.sort;
    delete p.dir;
  } else if (key === "p.only") {
    delete p.only;
  } else if (key.startsWith("p.")) {
    const k = key.slice(2);
    const layer = (Object.keys(LIST_KEY) as (keyof typeof LIST_KEY)[]).find((x) => LIST_KEY[x] === k);
    if (layer && same(v, layer)) delete out.lease![layer];
    delete p[k];
  }
  else if (key === "mode") {
    delete out.mode;
    delete out.when;
  } else if (key === "when") delete out.when;
  else if (key === "lease") delete out.lease;
  else if (key.startsWith("lease.") && out.lease) delete out.lease[key.slice(6) as "floor" | "size" | "rent"];
  else if (key.startsWith("f.") && out.filters) delete out.filters[key.slice(2) as keyof NonNullable<AskView["filters"]>];
  else if (key.startsWith("pl.")) out.places = (out.places ?? []).filter((x) => x !== key.slice(3));
  if (out.params && !Object.keys(out.params).length) delete out.params;
  if (out.filters && !Object.keys(out.filters).length) delete out.filters;
  if (out.places && !out.places.length) delete out.places;
  return out;
}
