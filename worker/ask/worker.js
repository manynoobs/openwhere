// "Ask the map": a Cloudflare Worker that turns a question into one of OpenWhere's own views.
//
// POST /ask {q, lang}  ->  {view, chips, unsupported?, reason?, note?, unmatched?}
//
// DeepSeek reads the question against the view catalogue (catalogue.json, built from the app's data by
// build-catalogue.mjs) and answers with JSON only: which map mode, tool, params, layers and filters.
// Everything it returns is checked against the catalogue here; anything unknown is dropped. The worker
// never answers the question itself: the app opens the view and its own records give the figures.
//
// Env: DEEPSEEK_API_KEY (secret), ALLOWED_ORIGINS (comma list, optional), RATE_LIMITER (optional
// Rate Limiting binding, see wrangler.toml). No dependencies.

import catalogue from "./catalogue.json";

const DEFAULT_ORIGINS = "https://manynoobs.github.io,http://localhost:5183,http://localhost:5173";
const MAX_Q = 200;
const DEEPSEEK_URL = "https://api.deepseek.com/chat/completions";
const MODEL = "deepseek-chat";

// ---- helpers --------------------------------------------------------------------------------------------

const norm = (s) =>
  String(s ?? "")
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[\s,.'’‘"“”()\-/·．&+!！?？:：、，。]+/g, "");

const byCode = new Map(catalogue.districts.map((d) => [d.code, d]));
const byStation = new Map(catalogue.stations.map((s) => [s.id, s]));
const cuisineIds = new Set(catalogue.cuisines.map((c) => c.id));
const placeKeys = new Set(catalogue.places.map((p) => p.key));
const brandById = new Map(catalogue.brands.map((b) => [b.k, b]));
const TOOLS = Object.keys(catalogue.tools);
const RADII = catalogue.tools.site.params.r;
const MINS = catalogue.tools.brands.params.min;

// names -> area refs: districts (with aliases) and station areas
const districtNames = new Map();
const stationNames = new Map();
for (const d of catalogue.districts) for (const n of [d.en, d.zh, d.code, ...d.aliases]) if (!districtNames.has(norm(n))) districtNames.set(norm(n), d.code);
for (const s of catalogue.stations) for (const n of [s.en, s.zh, `${s.zh}站`, `${s.en} station`, ...(s.aliases ?? [])]) stationNames.set(norm(n), s.id);
// a district's own name ("旺角", "Wan Chai") means the district; its aliases only when no station has the name
const districtOwn = new Map();
for (const d of catalogue.districts) for (const n of [d.en, d.zh]) districtOwn.set(norm(n), d.code);

/** "d:62", "st:48", "s:48", "62", or a place name -> {kind:"d", code} | {kind:"st", id} | null */
function parseArea(v, prefer = "auto") {
  if (v == null || v === "") return null;
  const s = String(v).trim();
  let m = /^d:(\d+)$/i.exec(s) || (/^\d{2}$/.test(s) && [s, s]);
  if (m && byCode.has(m[1])) return { kind: "d", code: m[1] };
  m = /^(?:st?|station):(\d+)$/i.exec(s);
  if (m && byStation.has(Number(m[1]))) return { kind: "st", id: Number(m[1]) };
  const n = norm(s.replace(/^(d|st?):/i, ""));
  if (!n) return null;
  const own = districtOwn.get(n);
  const st = stationNames.get(n);
  if (prefer === "st" && st != null) return { kind: "st", id: st };
  if (own) return { kind: "d", code: own };
  if (st != null) return { kind: "st", id: st };
  const alias = districtNames.get(n);
  return alias ? { kind: "d", code: alias } : null;
}
const districtOf = (a) => (!a ? null : a.kind === "d" ? a.code : byStation.get(a.id)?.d ?? null);
const ref = (a) => (a.kind === "d" ? `d:${a.code}` : `st:${a.id}`);

/** a brand id or name -> the brand with the most branches listed now whose name matches */
export function resolveBrand(v) {
  if (v == null || v === "") return null;
  const s = String(v).trim();
  if (brandById.has(s)) return brandById.get(s);
  if (brandById.has(`retail:${s}`)) return brandById.get(`retail:${s}`);
  const n = norm(s.replace(/^retail:/, ""));
  if (n.length < 2) return null;
  let best = null;
  let bestScore = -1;
  for (const b of catalogue.brands) {
    const names = [b.en, b.tc, b.k.replace(/^retail:/, "")].map(norm).filter(Boolean);
    let score = -1;
    if (names.includes(n)) score = 3;
    else if (names.some((x) => x.startsWith(n) || n.startsWith(x) && x.length >= 3)) score = 2;
    else if (names.some((x) => x.includes(n) || (x.length >= 3 && n.includes(x)))) score = 1;
    if (score < 0) continue;
    const s2 = score * 100000 + (b.now ?? 0);
    if (s2 > bestScore) {
      best = b;
      bestScore = s2;
    }
  }
  return best;
}

const pickOne = (v, list) => {
  if (v == null) return undefined;
  const s = String(v).trim().toLowerCase();
  return list.find((x) => String(x).toLowerCase() === s);
};
const truthy = (v) => v === true || v === 1 || v === "1" || v === "true" || v === "yes";
const nearest = (n, list) => list.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a));

// ---- the view: what the model wrote -> a view the app can open -------------------------------------------
//
// The app's form (what /ask returns as `view`):
//   tool?:    "site" | "brands" | "areas" | "feed" | "lease" | "shortlist"
//   params?:  that tool's address-bar params, e.g. {brand: "mcdonalds", area: "d:62"} or {site: "lon,lat,200,cafe"}
//   mode?:    "lifespan" | "footfall"   (absent: the shop map)
//   when?:    "lunch" | "eve" | "weekend" (footfall only)
//   lease?:   {floor?, size?, rent?}    (the For lease layer on; shop map only)
//   filters?: {cuisine?, price?, type?, allFloors?, seat?, prev?, minChanges?}
//   places?:  place layer keys

function toolParams(tool, p, unmatched) {
  const out = {};
  p = p && typeof p === "object" ? p : {};
  if (tool === "site") {
    if (typeof p.site === "string" && /^\d+\.\d+,\d+\.\d+,\d+(,\w+)?$/.test(p.site)) {
      const [lon, lat, r, cu] = p.site.split(",");
      const site = `${Number(lon).toFixed(5)},${Number(lat).toFixed(5)},${nearest(Number(r), RADII)}${cu && cuisineIds.has(cu) ? `,${cu}` : ""}`;
      return { site };
    }
    let a = parseArea(p.at ?? p.area ?? p.station, "st");
    // a district: its station area with the most restaurants
    if (a?.kind === "d") {
      const code = a.code;
      const s = catalogue.stations.filter((x) => x.d === code).sort((x, y) => (y.now ?? 0) - (x.now ?? 0))[0];
      a = s ? { kind: "st", id: s.id } : null;
    }
    if (!a) return out;
    const s = byStation.get(a.id);
    const r = Number.isFinite(Number(p.r ?? p.radius)) ? nearest(Number(p.r ?? p.radius), RADII) : 200;
    const cu = cuisineIds.has(p.cu ?? p.cuisine) ? (p.cu ?? p.cuisine) : "";
    out.site = `${s.lon.toFixed(5)},${s.lat.toFixed(5)},${r}${cu ? `,${cu}` : ""}`;
    return out;
  }
  if (tool === "brands") {
    if (p.brand != null) {
      const b = resolveBrand(p.brand);
      if (b) out.brand = b.k;
      else unmatched.brand = String(p.brand).slice(0, 60);
    }
    const a = parseArea(p.area);
    if (a) out.area = a.kind === "d" ? `d:${a.code}` : `s:${a.id}`;
    if (pickOne(p.seg, ["gone"])) out.seg = "gone";
    const show = pickOne(p.show, ["notin", "compare", "foot"]);
    if (p.vs != null) {
      const b = resolveBrand(p.vs);
      if (b && b.k !== out.brand) out.vs = b.k;
      else if (!b) unmatched.vs = String(p.vs).slice(0, 60);
    }
    if (show === "compare" && !out.vs) {
      /* compare needs a second brand */
    } else if (show) out.show = show;
    if (out.vs) out.show = "compare";
    const min = Number(p.min);
    if (out.show === "notin" && MINS.includes(min) && min !== 100) out.min = String(min);
    if (!out.brand) return {};
    return out;
  }
  if (tool === "areas") {
    let only = (Array.isArray(p.only) ? p.only : String(p.only ?? "").split(/[,，、]/)).map((x) => parseArea(x, "st")).filter(Boolean);
    // the same kind for every area compared: station areas when every place has one
    if (only.some((a) => a.kind !== only[0].kind)) {
      const asSt = (Array.isArray(p.only) ? p.only : String(p.only ?? "").split(/[,，、]/)).map((x) => parseArea(x, "st"));
      only = asSt.every((a) => a?.kind === "st") ? asSt : only.filter((a) => a.kind === "d");
    }
    const refs = [...new Set(only.map(ref))].slice(0, 6);
    if (refs.length >= 2) {
      out.view = refs[0].slice(0, refs[0].indexOf(":"));
      out.only = refs.join(",");
    } else {
      const a = parseArea(p.area) ?? (refs.length === 1 ? parseArea(refs[0]) : null);
      if (a) out.area = ref(a);
      else if (pickOne(p.view, ["st", "d"])) out.view = pickOne(p.view, ["st", "d"]);
    }
    if (!out.area) {
      const sort = pickOne(p.sort, ["now", "new12", "gone3", "psf", "chain"]);
      if (sort) {
        out.sort = sort;
        const dir = pickOne(p.dir, ["asc", "desc"]);
        if (dir === "asc") out.dir = "asc";
      }
    }
    return out;
  }
  if (tool === "feed") {
    const a = parseArea(p.area);
    if (a) out.area = ref(a);
    const cu = p.cu ?? p.cuisine;
    if (cuisineIds.has(cu)) out.cu = cu;
    if (truthy(p.chains)) out.chains = "1";
    const month = String(p.month ?? "");
    if (catalogue.feedMonths.includes(month) && month !== catalogue.feedMonths[0]) out.month = month;
    if (pickOne(p.list, ["g"])) out.list = "g";
    return out;
  }
  if (tool === "lease") {
    const d = districtOf(parseArea(p.d ?? p.district ?? p.area));
    if (d) out.d = d;
    const fl = pickOne(p.fl ?? p.floor, ["street", "upstairs", "basement", "mall"]);
    if (fl) out.fl = fl;
    const sz = pickOne(p.sz ?? p.size, ["s", "m", "l"]);
    if (sz) out.sz = sz;
    const rt = pickOne(p.rt ?? p.rent, ["s", "m", "l"]);
    if (rt) out.rt = rt;
    if (truthy(p.lic)) out.lic = "1";
    if (truthy(p.new)) out.new = "1";
    const sort = pickOne(p.sort, ["rent", "psf", "sqft", "since"]);
    if (sort && sort !== "since") out.sort = sort;
    const dir = pickOne(p.dir, ["asc", "desc"]);
    // the list's own default: First seen newest first, the figures low to high
    if (dir && dir !== ((out.sort ?? "since") === "since" ? "desc" : "asc")) out.dir = dir;
    return out;
  }
  return out;
}

/** a view the model wrote (or the app sent back) -> {view, unmatched}; unknown keys and values are dropped */
export function normalizeView(raw) {
  const view = {};
  const unmatched = {};
  if (!raw || typeof raw !== "object") return { view, unmatched };
  const tool = pickOne(raw.tool, TOOLS);
  if (tool) {
    view.tool = tool;
    const params = toolParams(tool, raw.params, unmatched);
    if (Object.keys(params).length) view.params = params;
  }
  const mode = pickOne(raw.mode, ["lifespan", "footfall"]);
  if (mode) view.mode = mode;
  if (mode === "footfall") {
    const when = pickOne(raw.when, catalogue.when);
    if (when) view.when = when;
  }
  if (!mode && raw.lease != null && raw.lease !== false) {
    const l = typeof raw.lease === "object" ? raw.lease : {};
    const lease = {};
    const floor = pickOne(l.floor, catalogue.lease.floor);
    if (floor) lease.floor = floor;
    const size = pickOne(l.size, catalogue.lease.size);
    if (size) lease.size = size;
    const rent = pickOne(l.rent, catalogue.lease.rent);
    if (rent) lease.rent = rent;
    view.lease = lease;
  }
  if (raw.filters && typeof raw.filters === "object") {
    const f = raw.filters;
    const filters = {};
    if (cuisineIds.has(f.cuisine)) filters.cuisine = f.cuisine;
    const price = Number(f.price);
    if (f.price !== "" && f.price != null && Number.isInteger(price) && price >= 0 && price < catalogue.priceBands.length) filters.price = price;
    const type = pickOne(f.type, ["RL", "RR"]);
    if (type) filters.type = type.toUpperCase();
    if (truthy(f.allFloors)) filters.allFloors = true;
    if (truthy(f.seat)) filters.seat = true;
    if (truthy(f.prev)) filters.prev = true;
    const mc = Number(f.minChanges);
    if (Number.isInteger(mc) && mc >= 1 && mc <= 9) filters.minChanges = mc;
    if (Object.keys(filters).length) view.filters = filters;
  }
  if (Array.isArray(raw.places)) {
    const places = [...new Set(raw.places.map(String).filter((k) => placeKeys.has(k)))];
    if (places.length) view.places = places;
  }
  return { view, unmatched };
}

// ---- chips: one per piece of the view, in the interface language ------------------------------------------

function fill(lang, key, vars = {}) {
  const msg = catalogue.labels[lang]?.[key] ?? catalogue.labels.en[key] ?? key;
  return msg.replace(/\{(\w+)\}/g, (w, k) => (vars[k] != null ? String(vars[k]) : w));
}
const nameIn = (lang, x) => (lang === "zh" ? x.zh || x.tc || x.en : x.en || x.zh || x.tc);
function areaLabel(lang, r) {
  const a = parseArea(r.replace(/^s:/, "st:"));
  if (!a) return r;
  if (a.kind === "d") return nameIn(lang, byCode.get(a.code));
  return fill(lang, "ask.chip.station", { name: nameIn(lang, byStation.get(a.id)) });
}
const brandLabel = (lang, k) => {
  const b = brandById.get(k);
  return b ? (lang === "zh" ? b.tc || b.en : b.en || b.tc) || k : k;
};
const cuisineLabel = (lang, id) => nameIn(lang, catalogue.cuisines.find((c) => c.id === id) ?? { en: id });
const BAND = { s: "S", m: "M", l: "L" };

export function chipsFor(view, lang = "en") {
  const L = (k, v) => fill(lang, k, v);
  const chips = [];
  const p = view.params ?? {};
  if (view.tool) chips.push({ key: "tool", label: L(`tool.${view.tool}`) });
  for (const [k, v] of Object.entries(p)) {
    let label = null;
    if (k === "site") {
      const [lon, lat, r, cu] = v.split(",");
      const s = catalogue.stations.find((x) => Math.abs(x.lon - Number(lon)) < 1e-4 && Math.abs(x.lat - Number(lat)) < 1e-4);
      if (s) chips.push({ key: "p.site", label: L("ask.chip.spot", { name: nameIn(lang, s) }) });
      chips.push({ key: "p.site.r", label: L("ask.chip.radius", { r: L("unit.m", { v: r }) }) });
      if (cu) chips.push({ key: "p.site.cu", label: cuisineLabel(lang, cu) });
      continue;
    }
    if (k === "brand") label = brandLabel(lang, v);
    else if (k === "vs") label = L("ask.chip.vs", { name: brandLabel(lang, v) });
    else if (k === "area") label = areaLabel(lang, v);
    else if (k === "only") label = v.split(",").map((r) => areaLabel(lang, r)).join(lang === "zh" ? "、" : ", ");
    else if (k === "seg") label = L("brands.noLonger");
    else if (k === "show") label = v === "compare" ? null : L(v === "notin" ? "brands.notIn" : "ff.br");
    else if (k === "min") label = L("ask.chip.minRest", { n: v });
    else if (k === "view") label = p.only ? null : L(v === "st" ? "areas.stations" : "areas.districts");
    else if (k === "sort") {
      const what = view.tool === "areas" ? L(`areas.m.${v}`) : L({ rent: "lease.sortRent", psf: "lease.sortPsf", sqft: "lease.sortSize", since: "lease.sortSince" }[v]);
      const asc = view.tool === "areas" ? p.dir === "asc" : p.dir ? p.dir === "asc" : v !== "since";
      label = L(asc ? "ask.chip.sortAsc" : "ask.chip.sortDesc", { what });
    } else if (k === "dir") continue;
    else if (k === "cu") label = cuisineLabel(lang, v);
    else if (k === "chains") label = L("feed.chainsOnly");
    else if (k === "month") label = v;
    else if (k === "list") label = L(v === "g" ? "record.noLongerListed" : "record.firstListed");
    else if (k === "d") label = nameIn(lang, byCode.get(v));
    else if (k === "fl") label = L({ street: "lease.street", upstairs: "lease.upstairs", basement: "lease.fl.basement", mall: "lease.otherFloor" }[v]);
    else if (k === "sz") label = L("ask.chip.size", { band: L(`lease.size${BAND[v]}`) });
    else if (k === "rt") label = L("ask.chip.rent", { band: L(`lease.rent${BAND[v]}`) });
    else if (k === "lic") label = L("lease.wasLicensed");
    else if (k === "new") label = L("lease.newOnly");
    if (label) chips.push({ key: `p.${k}`, label });
  }
  if (view.mode) chips.push({ key: "mode", label: L(view.mode === "footfall" ? "foot.mode" : "controls.lifespan") });
  if (view.when) chips.push({ key: "when", label: L(`foot.period.${view.when}`) });
  if (view.lease) {
    chips.push({ key: "lease", label: L("lease.button") });
    // the layer's filters that repeat the Shops for lease list's own are one chip
    const same = (k, pk) => view.tool === "lease" && p[pk] === view.lease[k];
    if (view.lease.floor && !same("floor", "fl")) chips.push({ key: "lease.floor", label: L(`lease.${view.lease.floor}`) });
    if (view.lease.size && !same("size", "sz")) chips.push({ key: "lease.size", label: L("ask.chip.size", { band: L(`lease.size${BAND[view.lease.size]}`) }) });
    if (view.lease.rent && !same("rent", "rt")) chips.push({ key: "lease.rent", label: L("ask.chip.rent", { band: L(`lease.rent${BAND[view.lease.rent]}`) }) });
  }
  const f = view.filters ?? {};
  if (f.cuisine) chips.push({ key: "f.cuisine", label: cuisineLabel(lang, f.cuisine) });
  if (f.price != null) chips.push({ key: "f.price", label: L("ask.chip.price", { band: nameIn(lang, catalogue.priceBands[f.price]) }) });
  if (f.type) chips.push({ key: "f.type", label: L(f.type === "RL" ? "controls.general" : "controls.lightOnly") });
  if (f.allFloors) chips.push({ key: "f.allFloors", label: L("controls.allFloors") });
  if (f.seat) chips.push({ key: "f.seat", label: L("controls.seat") });
  if (f.prev) chips.push({ key: "f.prev", label: L("controls.prevOnly") });
  if (f.minChanges) chips.push({ key: "f.minChanges", label: L("ask.chip.minChanges", { n: f.minChanges }) });
  for (const k of view.places ?? []) chips.push({ key: `pl.${k}`, label: nameIn(lang, catalogue.places.find((x) => x.key === k)) });
  return chips;
}

// ---- the prompt -------------------------------------------------------------------------------------------

const EXAMPLES = [
  ["銅鑼灣有冇樓上舖租，三萬以下", { tool: "lease", params: { d: "12", fl: "upstairs", rt: "s" }, lease: { floor: "upstairs", rent: "s" } }],
  ["Where are the Starbucks in Wan Chai?", { tool: "brands", params: { brand: "starbuckscoffee", area: "d:12" } }],
  ["大家樂同大快活邊個分店多啲", { tool: "brands", params: { brand: "大家樂", show: "compare", vs: "fairwoodfastfood" } }],
  ["Which station areas had the most new restaurants this year?", { tool: "areas", params: { view: "st", sort: "new12", dir: "desc" } }],
  ["荃灣最近有咩日本餐廳執咗", { tool: "feed", params: { area: "d:92", cu: "japanese", list: "g" } }],
  ["Busy pavements around Jordan at lunchtime", { mode: "footfall", when: "lunch", tool: "areas", params: { area: "st:27" } }],
  ["深水埗邊度啲舖成日轉手", { mode: "lifespan", tool: "areas", params: { area: "d:63" } }],
  ["Show convenience stores and supermarkets on the map", { places: ["convenience", "supermarket"] }],
  ["太子站附近開茶餐廳，周圍有幾多同行", { tool: "site", params: { at: "st:56", r: 200, cu: "cha_chaan_teng" } }],
  ["Japanese restaurants with outside seating, $101-200 a head", { filters: { cuisine: "japanese", seat: true, price: 2 } }],
  ["銅鑼灣嘅泰國菜", { tool: "areas", params: { area: "st:5" }, filters: { cuisine: "se_asian" } }],
  ["Where isn't McDonald's in Kwun Tong?", { tool: "brands", params: { brand: "mcdonalds", area: "d:51", show: "notin" } }],
  ["比較尖沙咀、佐敦同油麻地", { tool: "areas", params: { only: "st:84,st:27,st:96" } }],
  ["觀塘 1000 呎以上地舖，按呎價排", { tool: "lease", params: { d: "51", fl: "street", sz: "l", sort: "psf", dir: "asc" }, lease: { floor: "street", size: "l" } }],
  ["邊區開餐廳最好賺？", { unsupported: true, reason: "地圖不會評分或推薦地點，只顯示紀錄；可按區比較餐廳數字。", tool: "areas", params: { view: "d" } }],
  ["How much will rents in Tsim Sha Tsui go up next year?", { unsupported: true, reason: "The map shows asking rents on record, not forecasts.", tool: "lease", params: { d: "61" }, lease: {} }],
  ["中環地舖每月叫價 5 萬以下，面積要 800 呎", { tool: "lease", params: { d: "18", fl: "street", rt: "m" }, lease: { floor: "street", rent: "m" }, note: "租金分段為三萬以下、三萬至八萬及八萬以上；面積沒有 800 呎的篩選。" }],
];

function promptText() {
  const c = catalogue;
  const lines = [];
  lines.push(
    "You turn a question about Hong Kong shops into one view of the OpenWhere map app. Reply with ONE json object and nothing else.",
    "You never answer the question, never state facts, numbers or opinions: the app opens the view and its own records answer. Questions may be in Cantonese, written Chinese, English or mixed.",
    "",
    "JSON keys (omit any you do not need; use only the ids and values listed):",
    '{"tool": id, "params": {...}, "mode": ..., "when": ..., "lease": {...}, "filters": {...}, "places": [...], "unsupported": false, "reason": "", "note": ""}',
    "",
    "THE MAP (always on screen)",
    '- mode: "lifespan" = the map coloured by how long new shops last (share of new shops no longer listed within three years; turnover, 轉手, 執笠, 捱唔過); "footfall" = pavements coloured by how busy they are, estimated (人流, 人多, busy streets). Omit for the normal restaurant map.',
    '- when (footfall only): "lunch" weekday lunch, "eve" weekday evening, "weekend" weekend afternoon.',
    `- lease: the For lease layer (shops for lease on the map, asking rents). {} for all, or {"floor": "street"|"upstairs", "size": "s" (under ${c.lease.sizeEdges[0]} sq ft)|"m" (${c.lease.sizeEdges[0]}-${c.lease.sizeEdges[1]})|"l" (over ${c.lease.sizeEdges[1]}), "rent": "s" (under HK$${c.lease.rentEdges[0]} a month)|"m" (HK$${c.lease.rentEdges[0]}-${c.lease.rentEdges[1]})|"l" (over HK$${c.lease.rentEdges[1]})}. Not with a mode.`,
    '- filters (the restaurant pins): cuisine (cuisine id), price (price band index, per person), type ("RL" a general restaurant licence was recorded, "RR" only light refreshment licences), allFloors (true: include upstairs; default street level only), seat (true: outside seating recorded), prev (true: previously licensed, none listed now), minChanges (1-9: at least this many store changes since 2016).',
    "- places: place layers to switch on, by key.",
    "",
    "TOOLS (one at a time, in the side panel) and their params",
    '- site "Site check": one spot (an MTR station area) and what is around it: restaurants, same-cuisine shops, chains, places, footfall, shops for lease. params: at ("st:<id>"), r (metres: 50|100|200|300|400|500, default 200), cu (cuisine id to count same-cuisine shops).',
    '- brands "Brands": where one chain is and how its branches changed since 2016. params: brand (brand id), area ("d:<code>"|"st:<id>": only branches there), seg ("gone": branches no longer listed), show ("notin": busy station areas with no branch; "foot": busy streets with no branch nearby; "compare": with vs), vs (a second brand id, compare two chains), min (notin only: restaurants an area needs: 50|100|200|400).',
    '- areas "Areas": station areas or districts side by side in a table, or one area\'s page (restaurants now, first listed and no longer listed, chains, busiest streets, shops for lease). params: area (one ref: that area\'s page), only (2-6 refs of the same kind, comma separated: compare them), view ("st" station areas | "d" districts: the whole table), sort ("now" restaurants listed now, "new12" first listed in the last 12 months, "gone3" no longer listed within three years, "psf" street rent per sq ft, "chain" chain share), dir ("asc"|"desc").',
    '- feed "New and gone": signs first listed or no longer listed, month by month. params: area, cu (cuisine id), chains ("1": chains only), month ("YYYY-MM" from the months list), list ("n" first listed, the default | "g" no longer listed).',
    '- lease "Shops for lease": the list of shops for lease. params: d (district code), fl ("street"|"upstairs"|"basement"|"mall"), sz and rt (bands as in the layer), lic ("1": a licensed restaurant was there before), new ("1": first seen in the last 30 days), sort ("rent"|"psf" rent per sq ft|"sqft"|"since" first seen), dir ("asc"|"desc").',
    '- shortlist "Shortlist": the sites the user saved.',
    "",
    "RULES",
    "1. Pick the one closest view. Shops for lease / to rent (放租, 租舖, 吉舖) -> tool lease with the same floor/size/rent as a lease layer too. A chain's branches, where it is or is not -> brands. New openings or closures over time (新開, 執咗, opened, closed) -> feed. Comparing areas -> areas only. One area overall -> areas area. Busy streets / people -> mode footfall (+ areas area when a place is named). Turnover / how long shops last -> mode lifespan (+ areas area when a place is named). Opening a given cuisine near a station -> site. Filters and places alone never show a place: when the question names a place, also open a tool on it (areas area=..., or site at a station).",
    "2. Places: a name that is a district's own name (e.g. 旺角, 灣仔, 觀塘, 沙田, 荃灣, 深水埗, Wan Chai, Sha Tin) means the district d:<code>, unless the question says station, 站 or MTR. Other neighbourhoods with an MTR station (Central / 中環 = st:6, 銅鑼灣, 尖沙咀, 佐敦, 油麻地, 太子, 上環 ...) mean that station area st:<id>, not the district they are in. lease d takes a district code only: use the district that contains the place. Areas compared are all of one kind: when the names would mix districts and station areas, use station areas if every place has one.",
    "3. A limit between bands: choose the band that holds it. Something the app has no filter for (an exact size, a rent per sq ft limit, opening hours): keep the rest, use the closest sort, and say what was left out in \"note\" (one short line, the question's language).",
    "4. unsupported true when the app cannot show what is asked: forecasts, advice, scores, the best or a recommended place, revenue, profit, sales, landlords, owners, tenants, people's names, places outside Hong Kong, anything not in licence or listing records. \"reason\": one short line in the question's language saying what the map cannot show (never answer it). Still give the closest supported view when there is one.",
    "5. brand / vs: the id from the brand list; for a brand not listed, the brand name as the user wrote it.",
    "6. month: count from today's date; use only a month from the list.",
    "7. Never invent ids, params or values. Add sort or dir only when the question asks for an order (most, highest, cheapest, 最多, 最平, 排).",
    "",
    "CATALOGUE",
    "Districts (code: English / 中文 / also called):",
    ...c.districts.map((d) => `${d.code}: ${d.en} / ${d.zh} / ${d.aliases.join(", ")}`),
    "",
    "Station areas (id: English / 中文 / district code):",
    c.stations.map((s) => `${s.id}: ${s.en} / ${s.zh}${s.aliases ? ` (${s.aliases.join(", ")})` : ""} / ${s.d}`).join("; "),
    "",
    "Cuisine ids: " + c.cuisines.map((x) => `${x.id} (${x.en} / ${x.zh})`).join("; "),
    "Price bands per person: " + c.priceBands.map((p) => `${p.i}: ${p.en}`).join("; "),
    "Place layer keys: " + c.places.map((p) => `${p.key} (${p.en} / ${p.zh})`).join("; "),
    `New and gone months, newest first: ${c.feedMonths.slice(0, 13).join(", ")} (data to ${c.data.feed})`,
    "",
    "Brands (id | English | 中文), restaurant chains by branches, then shop chains (retail:...):",
    c.brands
      .filter((b) => b.kind === "s" || b.now >= c.promptBrandMin)
      .map((b) => `${b.k} | ${b.en} | ${b.tc}`)
      .join("\n"),
    "",
    "EXAMPLES",
    ...EXAMPLES.map(([q, v]) => `Q: ${q}\nA: ${JSON.stringify(v)}`),
  );
  return lines.join("\n");
}
export const SYSTEM_PROMPT = promptText();

// ---- HTTP -------------------------------------------------------------------------------------------------

function corsHeaders(req, env) {
  const allowed = (env.ALLOWED_ORIGINS || DEFAULT_ORIGINS).split(",").map((s) => s.trim()).filter(Boolean);
  const origin = req.headers.get("Origin") || "";
  const h = { "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400", Vary: "Origin" };
  if (allowed.includes(origin)) h["Access-Control-Allow-Origin"] = origin;
  return { h, ok: !origin || allowed.includes(origin) };
}
const json = (body, status, headers) => new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json; charset=utf-8" } });

async function askModel(q, lang, env) {
  const today = new Date().toISOString().slice(0, 10);
  const res = await fetch(DEEPSEEK_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.DEEPSEEK_API_KEY}` },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0,
      max_tokens: 500,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: `Today: ${today}. Interface language: ${lang === "zh" ? "Traditional Chinese" : "English"}.\nQ: ${q}` },
      ],
    }),
  });
  if (!res.ok) throw Object.assign(new Error(`model ${res.status}`), { status: res.status });
  const out = await res.json();
  const text = out?.choices?.[0]?.message?.content ?? "";
  try {
    return JSON.parse(text);
  } catch {
    const m = /\{[\s\S]*\}/.exec(text);
    if (m) return JSON.parse(m[0]);
    throw new Error("model reply was not JSON");
  }
}

/** the model's reply -> what /ask returns */
export function shape(raw, lang) {
  const { view, unmatched } = normalizeView(raw);
  const body = { view, chips: chipsFor(view, lang) };
  const line = (s) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, 160) : "");
  if (raw && truthy(raw.unsupported)) {
    body.unsupported = true;
    body.reason = line(raw.reason);
  }
  const note = line(raw?.note);
  if (note && !body.unsupported) body.note = note;
  if (Object.keys(unmatched).length) body.unmatched = unmatched;
  return body;
}

export default {
  async fetch(req, env = {}) {
    const { h, ok } = corsHeaders(req, env);
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: ok ? 204 : 403, headers: h });
    if (url.pathname !== "/ask") return json({ error: "not_found" }, 404, h);
    if (req.method !== "POST") return json({ error: "method" }, 405, { ...h, Allow: "POST, OPTIONS" });
    if (!ok) return json({ error: "origin" }, 403, h);

    // abuse control: Cloudflare's Rate Limiting binding per visitor IP, when it is bound
    if (env.RATE_LIMITER?.limit) {
      const ip = req.headers.get("CF-Connecting-IP") || "unknown";
      try {
        const { success } = await env.RATE_LIMITER.limit({ key: ip });
        if (!success) return json({ error: "rate_limited" }, 429, { ...h, "Retry-After": "60" });
      } catch {
        /* the limiter failing open is better than the feature failing */
      }
    }

    let body;
    try {
      body = await req.json();
    } catch {
      return json({ error: "bad_json" }, 400, h);
    }
    const q = typeof body?.q === "string" ? body.q.trim() : "";
    const lang = body?.lang === "zh" ? "zh" : "en";
    if (!q) return json({ error: "empty" }, 400, h);
    if ([...q].length > MAX_Q) return json({ error: "too_long", max: MAX_Q }, 400, h);
    if (!env.DEEPSEEK_API_KEY) return json({ error: "unavailable" }, 503, h);

    try {
      const raw = await askModel(q, lang, env);
      return json(shape(raw, lang), 200, { ...h, "Cache-Control": "no-store" });
    } catch (e) {
      return json({ error: e?.status === 429 ? "busy" : "unavailable" }, 502, h);
    }
  },
};
