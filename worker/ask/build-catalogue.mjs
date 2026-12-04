// Builds worker/ask/catalogue.json, the list of views the "Ask the map" worker may return, from the
// app's own data and labels: map modes, tools and their params, place layers, districts and station
// areas, cuisines, price bands, the months New and gone covers, and the brands.
//
//   node worker/ask/build-catalogue.mjs
//
// Run it again after a data rebuild (new brands, a new month) and redeploy the worker.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const web = join(here, "..", "..", "web");
const data = (f) => JSON.parse(readFileSync(join(web, "public", "data", f), "utf8"));
const src = (f) => readFileSync(join(web, "src", f), "utf8");

const meta = data("meta.json");
const areas = data("areas.json");
const brands = data("brands.json");
const retail = data("retail_brands.json");
const feed = data("feed.json");
const places = data("places/index.json");

// ---- labels the app shows (en.ts / zh.ts / labels.ts) ----------------------------------------------------
const msg = (file, key) => {
  const m = new RegExp(`"${key.replace(/\./g, "\\.")}":\\s*"([^"]*)"`).exec(src(file));
  return m ? m[1] : null;
};
const labels = src("i18n/labels.ts");
const table = (name) => {
  const m = new RegExp(`const ${name}[^=]*=\\s*([\\[{][\\s\\S]*?[\\]}]);`).exec(labels);
  if (!m) throw new Error(`labels.ts: ${name} not found`);
  // the tables are plain literals: keys quoted or bare, string values
  return Function(`"use strict"; return (${m[1]});`)();
};
const CATEGORY_ZH = table("CATEGORY_ZH");
const PRICE_ZH = table("PRICE_ZH");

const CUISINES = ["cha_chaan_teng", "noodles", "chinese", "japanese", "korean", "se_asian", "south_asian", "western", "fast_food", "cafe", "hotpot_bbq", "bar", "hotel"];

// what people call a district besides its name (Cantonese, English, short forms). FEHD splits Yau Tsim
// Mong into Yau Tsim (61) and Mong Kok (62).
const DISTRICT_ALIASES = {
  "18": ["中西區", "中環", "上環", "西環", "西營盤", "堅尼地城", "半山", "蘭桂坊", "Central", "Sheung Wan", "Sai Wan", "Kennedy Town", "Mid-Levels", "SoHo", "LKF"],
  "12": ["灣仔", "銅鑼灣", "跑馬地", "天后", "Causeway Bay", "CWB", "Happy Valley", "Tin Hau"],
  "11": ["東區", "北角", "鰂魚涌", "太古", "西灣河", "筲箕灣", "柴灣", "North Point", "Quarry Bay", "Taikoo", "Shau Kei Wan", "Chai Wan"],
  "15": ["南區", "香港仔", "鴨脷洲", "黃竹坑", "赤柱", "淺水灣", "Aberdeen", "Ap Lei Chau", "Wong Chuk Hang", "Stanley"],
  "17": ["離島", "東涌", "大嶼山", "長洲", "南丫島", "Tung Chung", "Lantau", "Cheung Chau", "Lamma"],
  "61": ["油尖", "油尖旺", "尖沙咀", "尖沙嘴", "尖東", "佐敦", "油麻地", "Yau Tsim Mong", "Tsim Sha Tsui", "TST", "Jordan", "Yau Ma Tei"],
  "62": ["旺角", "太子", "大角咀", "MK", "Mongkok", "Prince Edward", "Tai Kok Tsui"],
  "63": ["深水埗", "長沙灣", "荔枝角", "石硤尾", "美孚", "SSP", "Cheung Sha Wan", "Lai Chi Kok", "Mei Foo"],
  "52": ["九龍城", "土瓜灣", "紅磡", "黃埔", "何文田", "啟德", "To Kwa Wan", "Hung Hom", "Whampoa", "Ho Man Tin", "Kai Tak"],
  "53": ["黃大仙", "鑽石山", "彩虹", "新蒲崗", "慈雲山", "樂富", "Diamond Hill", "San Po Kong", "Choi Hung"],
  "51": ["觀塘", "九龍灣", "牛頭角", "藍田", "油塘", "Kowloon Bay", "Ngau Tau Kok", "Lam Tin", "Yau Tong"],
  "91": ["葵青", "葵涌", "葵芳", "青衣", "Kwai Chung", "Kwai Fong", "Tsing Yi"],
  "92": ["荃灣", "Tsuen Wan", "TW"],
  "93": ["屯門", "Tuen Mun", "TM"],
  "94": ["元朗", "天水圍", "Yuen Long", "Tin Shui Wai", "TSW"],
  "96": ["北區", "上水", "粉嶺", "Sheung Shui", "Fanling"],
  "95": ["大埔", "Tai Po"],
  "97": ["沙田", "大圍", "馬鞍山", "火炭", "Sha Tin", "Shatin", "Tai Wai", "Ma On Shan", "Fo Tan"],
  "98": ["西貢", "將軍澳", "坑口", "康城", "Sai Kung", "Tseung Kwan O", "TKO", "Hang Hau"],
};
const STATION_ALIASES = {
  "Tsim Sha Tsui": ["TST", "尖沙嘴"],
  "Causeway Bay": ["CWB"],
  "Mong Kok": ["MK"],
  "Tseung Kwan O": ["TKO"],
  "Sham Shui Po": ["SSP"],
  "Tin Shui Wai": ["TSW"],
  "Hong Kong": ["香港站"],
  "Kowloon": ["九龍站"],
};

// ---- the catalogue --------------------------------------------------------------------------------------
const MIN_PROMPT_BRANCHES = 6; // restaurant brands listed in the prompt; every brand is still matched by name

const restaurantBrands = brands.brands.map((b) => ({ k: b.k, en: b.en || "", tc: b.tc || "", now: b.now, kind: "r", cu: b.cu || "" }));
const retailBrands = retail.brands.map((b) => ({ k: b.k, en: b.en || "", tc: b.tc || "", now: b.now, kind: "s" }));

const catalogue = {
  generated: new Date().toISOString().slice(0, 10),
  data: { licences: meta.latest_file, feed: feed.generated },
  modes: ["shops", "lifespan", "footfall"],
  when: ["lunch", "eve", "weekend"],
  tools: {
    site: { params: { at: "station area st:<id>", r: [50, 100, 200, 300, 400, 500], cu: "cuisine id" } },
    brands: { params: { brand: "brand id", area: "d:<code> | st:<id>", seg: ["gone"], show: ["notin", "compare", "foot"], vs: "brand id", min: [50, 100, 200, 400] } },
    areas: { params: { view: ["st", "d"], area: "d:<code> | st:<id>", only: "2 to 6 refs, all st: or all d:", sort: ["now", "new12", "gone3", "psf", "chain"], dir: ["asc", "desc"] } },
    feed: { params: { area: "d:<code> | st:<id>", cu: "cuisine id", chains: ["1"], month: "YYYY-MM", list: ["n", "g"] } },
    lease: { params: { d: "district code", fl: ["street", "upstairs", "basement", "mall"], sz: ["s", "m", "l"], rt: ["s", "m", "l"], lic: ["1"], new: ["1"], sort: ["rent", "psf", "sqft", "since"], dir: ["asc", "desc"] } },
    shortlist: { params: {} },
  },
  lease: { floor: ["street", "upstairs"], size: ["s", "m", "l"], rent: ["s", "m", "l"], sizeEdges: [500, 1500], rentEdges: [30000, 80000] },
  filters: { cuisine: "cuisine id", price: [0, 1, 2, 3, 4, 5], type: ["RL", "RR"], allFloors: [true], seat: [true], prev: [true], minChanges: [1, 2, 3, 4, 5, 6, 7, 8, 9] },
  cuisines: CUISINES.map((id) => ({ id, en: msg("i18n/en.ts", `cuisine.${id}`), zh: msg("i18n/zh.ts", `cuisine.${id}`) })),
  priceBands: meta.price_bands.map((en, i) => ({ i, en, zh: PRICE_ZH[i] ?? en })),
  places: places.categories.map((c) => ({ key: c.key, en: c.label, zh: CATEGORY_ZH[c.key] ?? c.label })),
  districts: areas.districts.map((d) => ({ code: d.code, en: d.en, zh: d.tc, aliases: DISTRICT_ALIASES[d.code] ?? [] })),
  stations: areas.stations.map((s) => ({
    id: s.id,
    en: s.en,
    zh: s.tc,
    d: s.d,
    lon: Math.round(s.lon * 1e5) / 1e5,
    lat: Math.round(s.lat * 1e5) / 1e5,
    now: s.now,
    ...(STATION_ALIASES[s.en] ? { aliases: STATION_ALIASES[s.en] } : {}),
  })),
  feedMonths: feed.months,
  promptBrandMin: MIN_PROMPT_BRANCHES,
  brands: [...restaurantBrands, ...retailBrands],
};

// the app's own words for the chips the worker returns (en.ts / zh.ts)
const LABEL_KEYS = [
  "tool.site", "tool.brands", "tool.areas", "tool.feed", "tool.lease", "tool.shortlist",
  "controls.lifespan", "foot.mode", "foot.period.lunch", "foot.period.eve", "foot.period.weekend",
  "lease.button", "lease.street", "lease.upstairs", "lease.fl.basement", "lease.otherFloor",
  "lease.sizeS", "lease.sizeM", "lease.sizeL", "lease.rentS", "lease.rentM", "lease.rentL",
  "lease.wasLicensed", "lease.newOnly", "lease.sortRent", "lease.sortPsf", "lease.sortSize", "lease.sortSince",
  "controls.allFloors", "controls.seat", "controls.prevOnly", "controls.general", "controls.lightOnly",
  "areas.stations", "areas.districts", "areas.m.now", "areas.m.new12", "areas.m.gone3", "areas.m.psf", "areas.m.chain",
  "feed.chainsOnly", "record.firstListed", "record.noLongerListed", "brands.noLonger", "brands.notIn", "brands.compare", "ff.br",
  "ask.chip.sortAsc", "ask.chip.sortDesc", "ask.chip.radius", "ask.chip.minRest", "ask.chip.vs", "ask.chip.minChanges",
  "ask.chip.price", "ask.chip.size", "ask.chip.rent", "ask.chip.station", "ask.chip.spot", "unit.m",
];
catalogue.labels = { en: {}, zh: {} };
for (const k of LABEL_KEYS) {
  const en = msg("i18n/en.ts", k);
  const zh = msg("i18n/zh.ts", k);
  if (en == null || zh == null) throw new Error(`label missing in en.ts or zh.ts: ${k}`);
  catalogue.labels.en[k] = en;
  catalogue.labels.zh[k] = zh;
}

for (const c of catalogue.cuisines) if (!c.en || !c.zh) throw new Error(`cuisine label missing: ${c.id}`);

const out = join(here, "catalogue.json");
writeFileSync(out, JSON.stringify(catalogue) + "\n");
const inPrompt = catalogue.brands.filter((b) => b.kind === "s" || b.now >= MIN_PROMPT_BRANCHES).length;
console.log(`catalogue.json: ${catalogue.districts.length} districts, ${catalogue.stations.length} stations, ${catalogue.places.length} place layers, ${catalogue.brands.length} brands (${inPrompt} in the prompt), ${(readFileSync(out).length / 1024).toFixed(0)} KB`);
