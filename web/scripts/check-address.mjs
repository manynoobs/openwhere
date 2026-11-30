// Checks the address titles (src/address.ts) on record addresses that have tripped them before: shop
// lists with commas and ampersands, "Shop No. 1A", street numbers split by commas, buildings without a
// street, and Chinese addresses. Run with node (it strips the types from the .ts file); no dependencies.
//   node scripts/check-address.mjs
import { addressTitle, addressTitleZh } from "../src/address.ts";

const EN = [
  // [record, title, second line]
  [
    "SHOP 1,2 & 3, G/F, AREA 16, OCEANIA HEIGHTS SHOPPING MALL, 2 HOI CHU ROAD, TUEN MUN, NEW TERRITORIES",
    "2 Hoi Chu Road",
    "Shop 1, 2 & 3 · G/F · Area 16 · Oceania Heights Shopping Mall · Tuen Mun",
  ],
  ["G/F, 100 PORTLAND STREET, YAU MA TEI, KOWLOON", "100 Portland Street", "G/F · Yau Ma Tei"],
  ["GROUND FLOOR, 11A HAU FOOK STREET, TSIM SHA TSUI, KOWLOON", "11A Hau Fook Street", "G/F · Tsim Sha Tsui"],
  ["SHOP NO. 1A, G/F, 3 WATERLOO ROAD, KOWLOON", "3 Waterloo Road", "Shop No. 1A · G/F"],
  ["SHOP NO. 260, 2/F., CITYGATE, NO. 18-20 TAT TUNG ROAD, TUNG CHUNG, LANTAU, HONG KONG", "18-20 Tat Tung Road", "Shop No. 260 · 2/F. · Citygate · Tung Chung · Lantau"],
  ["SHOP 326B, 3RD FLOOR, CITYGATE, 18-20 TAT TUNG ROAD, TUNG CHUNG, LANTAU, HONG KONG", "18-20 Tat Tung Road", "Shop 326B · 3rd Floor · Citygate · Tung Chung · Lantau"],
  [
    "SHOP 11 ON G/F OF TUEN MUN CENTRE, NOS. 2, 4, 6 & 8 WO PING PATH, NOS. 7-11, 15-25, 29, 33-35 YAN CHING STREET, TUEN MUN, NEW TERRITORIES",
    "2, 4, 6 & 8 Wo Ping Path",
    "Shop 11 On G/F Of Tuen Mun Centre · Nos. 7-11, 15-25, 29, 33-35 Yan Ching Street · Tuen Mun",
  ],
  ["G/F., 26 TONG FUK VILLAGE, LANTAU ISLAND, NEW TERRITORIES", "26 Tong Fuk Village", "G/F. · Lantau Island"],
  ["UNIT 7E142, LEVEL 7, PASSENGER TERMINAL BUILDING, 1, CHEONG HONG ROAD, HONG KONG INTERNATIONAL AIRPORT, LANTAU, HONG KONG", "1 Cheong Hong Road", "Unit 7E142 · Level 7 · Passenger Terminal Building · Hong Kong International Airport · Lantau"],
  ["SHOP NO. 9, G/F., YAT TUNG SHOPPING CENTRE, YAT TUNG ESTATE, TUNG CHUNG, NEW TERRITORIES", "Yat Tung Shopping Centre", "Shop No. 9 · G/F. · Yat Tung Estate · Tung Chung"],
  ["PORTION OF 1/F., TAI O HERITAGE HOTEL (OLD TAI O POLICE STATION), SHEK TSAI PO STREET, TAI O, LANTAU ISLAND, NEW TERRITORIES", "Shek Tsai Po Street", "Portion Of 1/F. · Tai O Heritage Hotel (Old Tai O Police Station) · Tai O · Lantau Island"],
  ["SHOPS G & H ON G/F AND M/F OF HOLLYWOOD CENTRE, NOS. 77-91 QUEEN'S ROAD WEST, HONG KONG", "77-91 Queen's Road West", "Shops G & H On G/F And M/F Of Hollywood Centre"],
  ["LANTAU TEA GARDEN, NGONG PING, LANTAU ISLAND, NEW TERRITORIES", "Lantau Tea Garden", "Ngong Ping · Lantau Island"],
];

const ZH = [
  ["新界屯門第16區海珠路2號海典軒商場 地下1,2及3號舖", "海珠路2號", "海典軒商場 地下1,2及3號舖 · 屯門第16區"],
  ["九龍油麻地彌敦道100號地下", "油麻地彌敦道100號", "地下"],
  ["香港上環皇后大道西77-91號荷李活中心閣樓及地下G及H舖", "上環皇后大道西77-91號", "荷李活中心閣樓及地下G及H舖"],
  ["新界葵涌大隴街110號石籬邨石籬商埸2期 2樓B232A號鋪", "葵涌大隴街110號", "石籬邨石籬商埸2期 2樓B232A號鋪"],
  ["新界東涌逸東邨逸東商塲地下9號鋪", "東涌逸東邨逸東商塲地下9號鋪", ""],
];

const fail = [];
for (const [rec, title, rest] of EN) {
  const [a, b] = addressTitle(rec);
  if (a !== title || b !== rest) fail.push(`${rec}\n    got      ${JSON.stringify([a, b])}\n    expected ${JSON.stringify([title, rest])}`);
}
for (const [rec, title, rest] of ZH) {
  const [a, b] = addressTitleZh(rec) ?? ["", ""];
  if (a !== title || b !== rest) fail.push(`${rec}\n    got      ${JSON.stringify([a, b])}\n    expected ${JSON.stringify([title, rest])}`);
}
if (addressTitleZh("") !== null || addressTitleZh("G/F, 1 ABC ROAD") !== null) fail.push("addressTitleZh should be null without Chinese");
// no title is ever only numbers or a list fragment
const bare = /^[\d\s,&\-–A-Z]{1,8}$/;
for (const [rec] of EN) if (bare.test(addressTitle(rec)[0])) fail.push(`bare fragment as title: ${rec}`);

if (fail.length) {
  console.error(`check-address: ${fail.length} failed\n  ${fail.join("\n  ")}`);
  process.exit(1);
}
console.log(`check-address: ${EN.length + ZH.length} addresses read as expected`);
