// Licence-record addresses, made readable. The records are free text: shop lists with commas and
// ampersands ("SHOP 1,2 & 3"), "SHOP NO. 1A", floors in several spellings, building and estate names,
// and street numbers that may come before or after them. Nothing here translates or invents: every
// line shown is a piece of the record, reordered so the street comes first.
//
// No imports, so `node scripts/check-address.mjs` can load this file directly (Node strips the types).

/** "G/F, 100 PORTLAND STREET, YAU MA TEI" -> "G/F, 100 Portland Street, Yau Ma Tei" */
export function titleCase(s: string) {
  return s
    .toLowerCase()
    .replace(/(^|[\s,(])([a-z])/g, (_, p, c) => p + c.toUpperCase())
    .replace(/\b(\d+|G|Lg|Ug|M|B)\/f\b/gi, (m) => m.toUpperCase())
    .replace(/\bNo\.\s?/g, "No. ")
    .replace(/\b(\d+[a-z](\d+[a-z]?)?)\b/g, (m) => m.toUpperCase());
}

/** Address without the region: "G/F, 100 Portland Street, Yau Ma Tei" */
export function shortAddress(s: string) {
  return titleCase(s)
    .replace(/^ground floor\b/i, "G/F")
    .replace(/,\s*(kowloon|hong kong|new territories)\.?\s*$/i, "");
}

// a number or a run of them: "1", "1A", "G21", "18-20", "2 & 3", "7-11, 15-25"
const NUM = String.raw`[a-z]?\d+[a-z]?`;
const NUM_LIST = String.raw`${NUM}(?:\s*(?:-|–|&|\+|,|and|to|及)\s*${NUM})*`;
/** a part that is only numbers, the tail of a list the record broke with commas: "2 & 3" */
const PURE_LIST = new RegExp(String.raw`^(?:nos?\.?\s*)?${NUM_LIST}$`, "i");
/** a part that opens a list: "Shop 1", "Nos. 2", "Shops 3", "Unit G1" */
const LIST_HEAD = new RegExp(String.raw`^(?:(?:shops?|units?|stalls?|flats?|rooms?|kiosks?)(?:\s+nos?\.?)?\s*|nos?\.?\s*)?${NUM_LIST}$`, "i");
/** a street number list in front of a name: "Nos. 18-20 Tat Tung Road" */
const NUMBERED = new RegExp(String.raw`^(?:nos?\.?\s*)?${NUM_LIST}\s+[a-z]`, "i");
const STREET = /\b(street|road|avenue|lane|terrace|path|drive|square|circuit|crescent|praya|rise|boulevard|highway|bazaar|way|st|rd)\.?\b/i;
/** the unit, the floor, a lot: never the title */
const UNITISH =
  /^(shop\w*|units?|stalls?|kiosks?|flats?|rooms?|suites?|(l|lg|ug|g|b)-?\d+\w*|[a-z]-\d+\w*|levels?\s?\d+\w*|(nos?\.?\s*)?\d+[a-z]+\d+\w*$|.{1,2}$|(minor |major |front |rear )?portions?|part|whole|basement|cockloft|level|zone|block|tower|phase|stage|wing|lot|dd\b|area \d|podium|car ?park|restaurant at)\b|\b(\w+\/f\.?|floor|level \w+)$|^(g|lg|ug|m|b|\d+)\/f\b|\bfloor\b/i;

/** split on commas, putting back together the lists and street numbers the commas broke */
function parts(en: string) {
  const out: string[] = [];
  for (const raw of en.split(/\s*,\s*/)) {
    const p = raw.trim();
    if (!p) continue;
    const prev = out[out.length - 1];
    // "Shop 1" + "2 & 3"; "Nos. 2" + "4" + "6 & 8 Wo Ping Path"
    if (prev && LIST_HEAD.test(prev) && (PURE_LIST.test(p) || (/^nos?\b/i.test(prev) && NUMBERED.test(p)))) {
      out[out.length - 1] = `${prev}, ${p}`;
      continue;
    }
    // "1" + "Cheong Hong Road": a number left on its own in front of a street name
    if (prev && /^\d+[a-z]?$/i.test(prev) && STREET.test(p) && !/^\d/.test(p)) {
      out[out.length - 1] = `${prev} ${p}`;
      continue;
    }
    out.push(p);
  }
  return out;
}

const dropNo = (s: string) => s.replace(/^nos?\.?\s*/i, "");
/** a numbered street inside a longer part: "Shop 1 On The Ground Floor Of No. 148 Electric Road" */
const INNER_STREET = new RegExp(String.raw`(?:nos?\.?\s*)?\d+[a-z]?(?:\s*(?:-|–|&|and|to)\s*\d+[a-z]?)*\s+[a-z][a-z'. ]*?\b(?:street|road|avenue|lane|terrace|path|drive|square|circuit|crescent|praya|rise|boulevard|highway|bazaar|way)\b(?:\s+(?:central|east|west|south|north))?`, "i");
/** a building name that says nothing on its own: it takes the estate or building after it */
const GENERIC = /^(shopping|commercial) (centre|complex|arcade)( \w+)?$|^(market|podium|car ?park)$/i;

/**
 * An English record address as two lines: the street (with its number) as the title, and everything
 * else in the record's order under it.
 *   "SHOP 1,2 & 3, G/F, AREA 16, OCEANIA HEIGHTS SHOPPING MALL, 2 HOI CHU ROAD, TUEN MUN, NEW TERRITORIES"
 *   -> ["2 Hoi Chu Road", "Shop 1, 2 & 3 · G/F · Area 16 · Oceania Heights Shopping Mall · Tuen Mun"]
 */
export function addressTitle(en: string): [string, string] {
  const ps = parts(shortAddress(en.trim()));
  if (!ps.length) return ["", ""];
  const free = (i: number) => !UNITISH.test(ps[i]);
  const idx = ps.map((_, i) => i);
  const pick =
    // a numbered street: "100 Portland Street", "Nos. 18-20 Tat Tung Road"
    idx.find((i) => free(i) && NUMBERED.test(ps[i]) && STREET.test(ps[i])) ??
    // a numbered place without a street word: "26 Tong Fuk Village", "2 Ma Wan Chung"
    idx.find((i) => free(i) && NUMBERED.test(ps[i]));
  if (pick != null) return [dropNo(ps[pick]), ps.filter((_, i) => i !== pick).join(" · ")];
  // a numbered street written into a longer part
  for (const p of ps) {
    const m = INNER_STREET.exec(p);
    if (m) return [dropNo(m[0].trim()), ps.join(" · ")];
  }
  const name =
    // a street without a number
    idx.find((i) => free(i) && STREET.test(ps[i])) ??
    // a building or place name
    idx.find((i) => free(i) && !PURE_LIST.test(ps[i])) ??
    0;
  // "Shopping Centre" alone says nothing: keep the estate or building that follows with it
  const take = GENERIC.test(ps[name]) && ps[name + 1] && free(name + 1) ? 2 : 1;
  const title = ps.slice(name, name + take).join(", ");
  return [dropNo(title), ps.filter((_, i) => i < name || i >= name + take).join(" · ")];
}

const ZH_REGION = /^(中國)?(香港|九龍|新界)/;
// a street with its number: "彌敦道100號", "達東路18-20號", "皇后大道西77-91號", "仁政街7-11, 15-25號"
const ZH_STREET = /[㐀-鿿]+?(?:道|街|路|里|徑|坊|巷|圍|臺|台|圃)(?:中|東|西|南|北)?\s*\d+[A-Z]?(?:\s*[-–至及,，、]\s*\d+[A-Z]?)*\s*號/i;

/**
 * A Chinese record address as two lines: the street and number (with the district in front, as Chinese
 * addresses are read) as the title, and what follows it in the record under it. Null when the record
 * has no Chinese.
 *   "新界屯門第16區海珠路2號海典軒商場 地下1,2及3號舖" -> ["海珠路2號", "海典軒商場 地下1,2及3號舖"]
 */
export function addressTitleZh(tc: string | null | undefined): [string, string] | null {
  const s = (tc ?? "").trim();
  if (!/[㐀-鿿]/.test(s)) return null;
  const body = s.replace(ZH_REGION, "").trim();
  const m = ZH_STREET.exec(body);
  if (!m) return [body, ""];
  // what came before the street, cut back to the street itself where it ends in an area or estate
  // ("第16區", "美孚新邨"), leaving a district name in front ("葵涌大隴街110號")
  const title = m[0].replace(/^.*(區|邨|村|苑|城|商場|中心|大廈|廣場)(?=[㐀-鿿]{2,}?(?:道|街|路|里|徑|坊|巷|圍|臺|台|圃))/, "").trim();
  const before = body.slice(0, m.index).trim();
  const after = body.slice(m.index + m[0].length).replace(/^[\s,，、]+/, "").trim();
  const lead = m[0].slice(0, m[0].length - title.length).trim();
  const rest = [after, [before, lead].filter(Boolean).join("")].filter(Boolean).join(" · ");
  return [title, rest];
}
