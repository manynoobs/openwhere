import { getLang, tMaybe } from "./index";

// Names that come from the data rather than from the interface: cuisine groups, price bands,
// districts, MTR stations and exits, place categories and kinds, place sources, licence types.
// English comes from the data (or en.ts); the Chinese names are kept here, keyed by the data's own key,
// and fall back to the English label when a key is new. Cuisine groups and licence types are ordinary
// messages in en.ts / zh.ts ("cuisine.<key>", "licence.<type>").

const zh = () => getLang() === "zh";

/** cuisine group key -> label ("unknown" included) */
export const cuisineLabel = (key: string) => tMaybe(`cuisine.${key || "unknown"}`, key);

/** meta.price_bands[i]: "Under $50" -> "$50 以下" */
const PRICE_ZH = ["$50 以下", "$51–100", "$101–200", "$201–400", "$401–800", "$800 以上"];
export const priceBandLabel = (en: string, i: number) => (zh() ? PRICE_ZH[i] ?? en : en);

/** FEHD district code -> name */
const DISTRICT_ZH: Record<string, string> = {
  "18": "中西區", "12": "灣仔", "11": "東區", "15": "南區", "17": "離島", "61": "油尖", "62": "旺角", "63": "深水埗",
  "52": "九龍城", "53": "黃大仙", "51": "觀塘", "91": "葵青", "92": "荃灣", "93": "屯門", "94": "元朗", "96": "北區",
  "95": "大埔", "97": "沙田", "98": "西貢",
};
export const districtLabel = (code: string, en: string) => (zh() ? DISTRICT_ZH[code] ?? en : en);

/** MTR station, English name -> Chinese (the stations in areas.json, plus the few with no station area) */
const STATION_ZH: Record<string, string> = {
  Admiralty: "金鐘", Airport: "機場", "AsiaWorld-Expo": "博覽館", Austin: "柯士甸", "Causeway Bay": "銅鑼灣", Central: "中環",
  "Chai Wan": "柴灣", "Che Kung Temple": "車公廟", "Cheung Sha Wan": "長沙灣", "Choi Hung": "彩虹", "City One": "第一城",
  "Diamond Hill": "鑽石山", "Disneyland Resort": "迪士尼", "East Tsim Sha Tsui": "尖東", "Exhibition Centre": "會展", Fanling: "粉嶺",
  "Fo Tan": "火炭", "Fortress Hill": "炮台山", HKU: "香港大學", "Hang Hau": "坑口", "Heng Fa Chuen": "杏花邨", "Heng On": "恆安",
  "Hin Keng": "顯徑", "Ho Man Tin": "何文田", "Hong Kong": "香港", "Hung Hom": "紅磡", Jordan: "佐敦", "Kai Tak": "啟德",
  "Kam Sheung Road": "錦上路", "Kennedy Town": "堅尼地城", Kowloon: "九龍", "Kowloon Bay": "九龍灣", "Kowloon Tong": "九龍塘",
  "Kwai Fong": "葵芳", "Kwai Hing": "葵興", "Kwun Tong": "觀塘", "LOHAS Park": "康城", "Lai Chi Kok": "荔枝角", "Lai King": "荔景",
  "Lam Tin": "藍田", "Lei Tung": "利東", "Lo Wu": "羅湖", "Lok Fu": "樂富", "Lok Ma Chau": "落馬洲", "Long Ping": "朗屏",
  "Ma On Shan": "馬鞍山", "Mei Foo": "美孚", "Mong Kok": "旺角", "Mong Kok East": "旺角東", "Nam Cheong": "南昌",
  "Ngau Tau Kok": "牛頭角", "North Point": "北角", "Ocean Park": "海洋公園", Olympic: "奧運", "Po Lam": "寶琳",
  "Prince Edward": "太子", "Quarry Bay": "鰂魚涌", Racecourse: "馬場", "Sai Wan Ho": "西灣河", "Sai Ying Pun": "西營盤",
  "Sha Tin": "沙田", "Sha Tin Wai": "沙田圍", "Sham Shui Po": "深水埗", "Shau Kei Wan": "筲箕灣", "Shek Kip Mei": "石硤尾",
  "Shek Mun": "石門", "Sheung Shui": "上水", "Sheung Wan": "上環", "Siu Hong": "兆康", "South Horizons": "海怡半島",
  "Sunny Bay": "欣澳", "Sung Wong Toi": "宋皇臺", "Tai Koo": "太古", "Tai Po Market": "大埔墟", "Tai Shui Hang": "大水坑",
  "Tai Wai": "大圍", "Tai Wo": "太和", "Tai Wo Hau": "大窩口", "Tin Hau": "天后", "Tin Shui Wai": "天水圍",
  "Tiu Keng Leng": "調景嶺", "To Kwa Wan": "土瓜灣", "Tseung Kwan O": "將軍澳", "Tsim Sha Tsui": "尖沙咀", "Tsing Yi": "青衣",
  "Tsuen Wan": "荃灣", "Tsuen Wan West": "荃灣西", "Tuen Mun": "屯門", "Tung Chung": "東涌", University: "大學", "Wan Chai": "灣仔",
  Whampoa: "黃埔", "Wong Chuk Hang": "黃竹坑", "Wong Tai Sin": "黃大仙", "Wu Kai Sha": "烏溪沙", "Yau Ma Tei": "油麻地",
  "Yau Tong": "油塘", "Yuen Long": "元朗",
};
/** a station's name in the interface language (Chinese from the data when given, else the table) */
export const stationLabel = (en: string, tc?: string | null) => (zh() ? tc || STATION_ZH[en] || en : en);

/** "Yau Ma Tei Exit A1" -> "油麻地站 A1 出口"; "Yau Ma Tei Exit" -> "油麻地站出口" */
export function exitLabel(mtrx: string) {
  if (!zh() || !mtrx) return mtrx;
  const m = /^(.*?) Exit\s*(.*)$/.exec(mtrx);
  if (!m) return STATION_ZH[mtrx] ? `${STATION_ZH[mtrx]}站` : mtrx;
  const st = STATION_ZH[m[1]];
  if (!st) return mtrx;
  return m[2] ? `${st}站 ${m[2]} 出口` : `${st}站出口`;
}

/** place category key -> name (English from places/index.json) */
const CATEGORY_ZH: Record<string, string> = {
  restaurant: "食肆",
  food_shop: "食物店",
  convenience: "便利店",
  supermarket: "超級市場",
  pharmacy: "藥房及個人護理",
  household: "家品及雜貨店",
  beauty: "髮型及美容",
  gym: "健身",
  hotel: "酒店",
  school: "學校",
  mall: "商場",
  market: "街市",
  entertainment: "娛樂",
  transit: "交通",
  // facilities.geojson kinds, used until places/ replaces them
  landmark: "地標",
  hospital: "醫院",
  mtr: "港鐵站",
};
export const categoryLabel = (key: string, en: string) => (zh() ? CATEGORY_ZH[key] ?? en : en);

/** "category.kind" -> name */
const KIND_ZH: Record<string, string> = {
  "food_shop.bakery": "麵包西餅店",
  "food_shop.siu_mei": "燒味及滷味店",
  "food_shop.fresh_provision": "新鮮糧食店",
  "food_shop.frozen_confection": "冰凍甜點",
  "food_shop.food_factory": "食物製造廠（外賣及食品製造）",
  "food_shop.canteen": "工廠食堂",
  "food_shop.herbal_tea": "涼茶舖",
  "food_shop.seafood": "壽司、刺身、生蠔及海產",
  "food_shop.cut_fruit": "切開水果",
  "food_shop.drinks": "飲品及果汁（非樽裝飲品）",
  "food_shop.other": "凍房、奶品及其他食物許可",
  "convenience.convenience": "便利店",
  "supermarket.supermarket": "超級市場",
  "supermarket.snack": "零食及雜貨連鎖店",
  "pharmacy.pharmacy": "藥房",
  "pharmacy.medicine_shop": "藥行",
  "pharmacy.health_beauty": "個人護理用品店",
  "pharmacy.chinese_medicine": "中藥店",
  "household.household": "家品及日用雜貨店",
  "beauty.hair": "髮型屋",
  "beauty.beauty_salon": "美容院",
  "beauty.massage": "按摩",
  "gym.gym": "健身室",
  "gym.public_fitness": "公眾健身室",
  "gym.sports_centre": "體育館",
  "hotel.hotel": "酒店",
  "hotel.guesthouse": "賓館",
  "school.kindergarten": "幼稚園",
  "school.primary": "小學",
  "school.secondary": "中學",
  "school.post_secondary": "專上院校",
  "school.other": "補習及其他私立學校",
  "mall.mall": "商場",
  "mall.department_store": "百貨公司",
  "mall.ha_mall": "房委會商場",
  "market.public_market": "公眾街市",
  "market.cooked_food": "熟食中心",
  "market.other_market": "其他街市",
  "market.wholesale": "批發市場",
  "market.bazaar": "市集",
  "market.hawker": "小販攤位（按街道）",
  "entertainment.cinema": "戲院",
  "entertainment.theatre": "劇院或其他戲院",
  "entertainment.karaoke": "卡拉 OK",
  "entertainment.public_entertainment": "遊樂及娛樂場所",
  "entertainment.club": "持牌會社",
  "entertainment.bathhouse": "浴室",
  "entertainment.performing_arts": "表演場地",
  "transit.station": "鐵路站",
  "transit.exit": "車站出口",
  "transit.light_rail": "輕鐵站",
  "transit.bus": "巴士總站",
  "transit.minibus": "綠色小巴總站",
  "transit.ferry": "渡輪碼頭",
};
/** a kind within a category; facilities.geojson kinds (no category) fall back to the category names */
export const kindLabel = (category: string, kind: string, en: string) =>
  zh() ? KIND_ZH[`${category}.${kind}`] ?? CATEGORY_ZH[kind] ?? en : en;

/** places/index.json source key -> name */
const SOURCE_ZH: Record<string, string> = {
  fehd: "食環署食物牌照及許可證",
  fehd_trade: "食環署商業牌照",
  drugoffice: "衞生署藥物辦公室藥物銷售商名冊",
  igeocom: "地政總署 iGeoCom",
  osm: "OpenStreetMap",
  lcsd_fitness: "康文署健身室",
  lcsd_sports: "康文署體育館",
  csdi_hotels: "民政事務總署持牌酒店及賓館",
  csdi_schools: "教育局註冊學校",
  ha_malls: "房屋委員會商場",
  csdi_hawkers: "食環署小販牌照",
  csdi_markets: "食環署公眾街市",
  csdi_cinemas: "戲院名單（文化體育及旅遊局）",
  csdi_clubs: "民政事務總署持牌會社",
  csdi_karaoke: "民政事務總署卡拉 OK 場所",
  loc_7eleven: "7-Eleven 分店列表（7-eleven.com.hk）",
  loc_circle_k: "OK便利店分店列表（circlek.hk）",
  loc_wellcome: "惠康分店列表（wellcome.com.hk）",
  loc_market_place: "Market Place 分店列表（marketplacehk.com）",
  loc_best_mart: "優品360 分店列表（bestmart360.com）",
  loc_759: "759阿信屋分店列表（759store.com）",
  loc_aeon: "AEON 分店列表（aeonstores.com.hk）",
  loc_yata: "一田分店列表（yata.hk）",
  loc_ds: "大生生活超市分店列表（dsgroceries.com）",
  loc_kai_bo: "佳寶食品超級市場分店列表（kaibo.com.hk）",
};
export const sourceLabel = (key: string, en: string) => (zh() ? SOURCE_ZH[key] ?? en : en);

/** the one sentence for a category known to be incomplete */
const PARTIAL_ZH: Record<string, string> = {
  beauty: "政府沒有髮型屋及美容院名單；這裏只有 OpenStreetMap 上標示的店舖，遠不完整。",
  gym: "政府沒有私人健身室名單；這裏的私人健身室只來自 OpenStreetMap，遠不完整。",
};
export const partialLabel = (key: string, en: string) => (zh() ? PARTIAL_ZH[key] ?? en : en);

/** licence type code (RL, RR, MR) -> name */
export const licenceTypeLabel = (type: string) => tMaybe(`licence.${type}`, type);
