# hk-places-scraper

Collects shops, services and their surroundings in Hong Kong from OpenStreetMap and government sources, one script per source.

## osm.py: OpenStreetMap

One request to the Overpass API returns every mapped place of the kinds below. It needs Python 3.9 or newer and nothing else.

```bash
python3 osm.py
```

The result is `out/osm_places.csv`, one row per place. On 23 Nov 2026:

| Category | OpenStreetMap tags | Places |
| --- | --- | --- |
| Restaurant | restaurant, fast food, food court | 4,910 |
| Lifestyle, snack and convenience | convenience, variety store, confectionery, gift, houseware | 1,333 |
| Beverage shop | cafe; coffee, tea, bubble tea and drinks shops | 769 |
| Pharmacy and health/beauty retail | pharmacy, chemist, cosmetics, perfumery, herbalist, supplements, health food, medical supply | 629 |
| Supermarket | supermarket | 508 |
| Beauty and personal care | beauty salon, hairdresser, massage, spa | 425 |
| Bar | bar, pub | 265 |
| Gym | fitness centre | 57 |

### Columns

`osm_id`, `category`, `kind`, `name`, `name_en`, `name_zh`, `brand`, `branches`, `house_number`, `street`, `building`, `unit`, `level`, `lat`, `lon`, `phone`, `website`, `opening_hours`, `cuisine`, `openrice_id`, `edited`, `collected`.

- `kind` is the OpenStreetMap tag that put the place in its category, such as `shop=chemist`.
- `branches` counts the places in the file sharing a brand, or a name where no brand is tagged. A chain is a brand with several branches.
- `openrice_id` is the OpenRice listing id where a mapper recorded one; it equals `poi_id` in hk-catering-scraper's OpenRice file.
- `edited` is the date the place was last changed on OpenStreetMap.

The data is © OpenStreetMap contributors under the Open Database Licence. It may be kept and republished with that credit.

## igeocom.py: Lands Department iGeoCom

One download returns the Lands Department's GeoCommunity Database (iGeoCom), every point of interest the government maps. It needs Python 3.9 or newer, built with OpenSSL 1.1.1 or newer, and nothing else.

```bash
python3 igeocom.py
```

The result is `out/igeocom_places.csv`, one row per place: 36,776 places in 18 classes and 142 types in the file of 19 Nov 2026. Every place is kept. `category` is filled where an iGeoCom type matches one of the project's categories:

| Category | iGeoCom types | Places |
| --- | --- | --- |
| Lifestyle, snack and convenience | CVS convenience store | 1,482 |
| Supermarket | SMK supermarket | 604 |
| Restaurant | CFS cooked food stall or centre, FLR floating restaurant | 94 |

The other 34,596 places describe the surroundings:

| Kind | iGeoCom types | Places |
| --- | --- | --- |
| Railway stations and entrances | RSN, MTA, LRA, HSN, HSA | 792 |
| Bus and green minibus termini | BUS, MIN | 1,400 |
| Ferry piers and terminals | FER, FET | 516 |
| Malls and department stores | MAL, ROI | 849 |
| Markets and municipal complexes | MKT, CSC | 276 |
| Schools, kindergarten to post-secondary | class SCH | 3,761 |
| Hospitals and clinics | HOS, CLI | 356 |
| Hotels and guest houses | HTL, GHS | 1,756 |
| Cinemas | TNC | 54 |
| Sports and leisure venues | class RSF | 7,964 |

### Columns

`igeocom_id`, `category`, `class`, `class_name`, `type`, `type_name`, `subcat`, `subcat_name`, `name_en`, `name_zh`, `floor_en`, `floor_zh`, `site_en`, `site_zh`, `area_en`, `area_zh`, `district_en`, `district_zh`, `region_en`, `region_zh`, `address_en`, `address_zh`, `lat`, `lon`, `easting`, `northing`, `phone`, `website`, `source`, `revised`, `data_date`, `collected`.

- `class`, `type` and `subcat` are iGeoCom's own codes; the names beside them come from its data dictionary, version 5.0.
- `lat` and `lon` are WGS84. `easting` and `northing` are the Hong Kong 1980 Grid coordinates the file gives.
- `source` says where the Lands Department took the place from, such as its topographic map or the private sector.
- `revised` is the date the Lands Department last changed the place. `data_date` is the date it wrote the file.

The download host serves its certificate without the intermediate that signed it, so the script fetches that intermediate from the address the certificate names before downloading.

The data is © the Government of the Hong Kong SAR, released on DATA.GOV.HK. It may be kept and republished, commercially or not, with the source acknowledged.

## csdi.py: government lists with positions

Departments publish their lists of licensed and public premises as point data on the Common Spatial Data Infrastructure portal (portal.csdi.gov.hk). Each list is one request and carries the position of every premises.

```bash
python3 csdi.py
```

```bash
python3 csdi.py pharmacies medicine_sellers
```

```bash
python3 csdi.py --list
```

A full run is 17 requests and takes about two minutes. Each list is written to `out/csdi_<name>.csv`. On 24 Nov 2026:

| Name | List | Department | Rows |
| --- | --- | --- | --- |
| `restaurant_licences` | Restaurant licences | FEHD | 17,240 |
| `food_licences` | Food licences other than restaurants | FEHD | 16,525 |
| `liquor_licences` | Licensed liquor premises | Liquor Licensing Board | 9,907 |
| `trade_licences` | Places of entertainment, bathhouses, swimming pools and others | FEHD | 2,031 |
| `hawker_licences` | Hawker licences | FEHD | 4,625 |
| `public_markets` | Public markets | FEHD | 102 |
| `pharmacies` | Authorized sellers of poisons (pharmacies) | Department of Health | 641 |
| `medicine_sellers` | Listed sellers of poisons (medicine shops) | Department of Health | 3,921 |
| `fitness_rooms` | Public fitness rooms | LCSD | 80 |
| `sports_centres` | Sports centres | LCSD | 106 |
| `hotels_guesthouses` | Licensed hotels and guesthouses | Home Affairs Department | 1,803 |
| `clubs` | Clubs with a certificate of compliance | Home Affairs Department | 506 |
| `karaoke` | Karaoke establishments | Home Affairs Department | 14 |
| `cinemas` | Cinemas | Culture, Sports and Tourism Bureau | 54 |
| `ha_shopping_centres` | Housing Authority shopping centres | Housing Authority | 56 |
| `schools` | Registered schools | Education Bureau | 12,118 |
| `hospitals` | Public hospitals | Hospital Authority | 44 |

- Each CSV keeps the department's own columns as given, which differ from list to list, and adds `lat`, `lon` (WGS84) and `collected`.
- In the three licence lists `SEARCH02_EN` is the licence number. `hk-catering-scraper/fehd.py positions` uses it to give the licence files their positions.
- Every row of every list has a position inside Hong Kong.

The data is © the Government of the Hong Kong SAR and may be kept and republished, commercially or not, with the source acknowledged.

## drugoffice.py: shops licensed to sell medicines

Reads the two retail registers the Drug Office of the Department of Health keeps for the Pharmacy and Poisons Board, and gives each shop its position. Five requests; it needs Python 3.9 or newer and nothing else.

```bash
python3 drugoffice.py
```

The result is `out/drugoffice.csv`, one row per licensed shop. On 24 Nov 2026:

| Licence | What it covers | Shops |
| --- | --- | --- |
| Authorized Seller of Poisons | Registered pharmacies and dispensaries, which have a pharmacist | 642 |
| Listed Seller of Poisons | Medicine shops and other retailers of over-the-counter medicines: drugstore and cosmetics chains, supermarkets, convenience stores | 3,912 |

### Columns

`licence_no`, `licence_type`, `name_en`, `name_tc`, `operator`, `address_en`, `district`, `phone`, `lat`, `lon`, `list_date`, `collected`.

- The register writes a name as "SHOP O/B COMPANY"; `name_en` is the shop and `operator` the company running it.
- `name_tc`, `district` and `phone` come from the Drug Office's open-data file of licensed drug dealers, joined on the address. About half the shops have no Chinese name registered.
- `lat` and `lon` (WGS84) come from the Department of Health's point data on portal.csdi.gov.hk, joined on the address: 4,534 of the 4,554 shops have a position.
- `district` is the Drug Office's own area name, such as MONG KOK or SHATIN.
- `list_date` is the date the register says it was last updated.

Large chains hold many of the licences: 7-Eleven (1,091), Circle K (386), Mannings (314), Japan Home Centre (296), Watsons (166), Sa Sa (78). The list therefore covers pharmacy and cosmetics retail and much of the convenience and variety trade.

The open-data files may be reused with the source acknowledged. The register pages that give the licence numbers are marked all rights reserved.

## orphf.py: private clinics and day procedure centres

Walks the Department of Health's Private Healthcare Facilities Register, which lists the premises licensed or exempted under the Private Healthcare Facilities Ordinance. It needs nothing beyond Python.

```bash
python3 orphf.py
```

```bash
python3 orphf.py --type DPC C
```

| `--type` | Kind | On the register, 24 Nov 2026 |
| --- | --- | --- |
| `PH` | Private Hospital | 14 |
| `DPC` | Day Procedure Centre | 271 |
| `C` | Clinic | 523 |
| `NH` | Scheduled Nursing Home | 9 |
| `SPC` | Small Practice Clinic | 3,072 |

- The register answers 15 facilities a request. A run of the first four kinds is about 115 requests and takes around five minutes.
- Small practice clinics are registered under the name of the doctor or dentist who runs them, so they are collected only when asked for with `--type SPC`: another 410 requests and 20 minutes.
- Every answer is saved under `data/orphf/<date>/`, so a stopped run resumes when started again on the same day. The CSV is built from every answer saved that day.
- The result is `out/orphf.csv`, one row per facility. The closing lines show how many of each kind were collected against the register's own count.
- The register fails on any 15 that include a record it cannot show. The script steps around such a record, which then counts as missing: one day procedure centre on 24 Nov 2026.

### Columns

`phf_no`, `type`, `name_en`, `name_tc`, `address_en`, `address_tc`, `district`, `phone`, `collected`.

- `district` is the part of the address before the region: one of the 18 districts on some rows, a neighbourhood such as Tsim Sha Tsui on others.
- The register does not say which premises do medical beauty; they can be picked out by name (skin, laser, aesthetic, plastic).
- E-mail addresses on the register are not kept.

The register may be reproduced for non-commercial use with the Department of Health acknowledged; commercial use needs its written permission.

## locators.py: the chains' own store lists

Reads each retail chain's store locator (the page or the JSON behind it) and writes `out/locator_<chain>.csv`, one row per Hong Kong branch. One request at a time, 1.5 seconds apart, with a plain `hk-places-scraper` User-Agent; every answer is kept in `data/locators/<date>/`, so a stopped run resumes the same day without asking again. Nothing logs in or gets past a bot wall: a chain whose site refuses the request is reported and skipped.

```bash
python3 locators.py                  # every chain
python3 locators.py wellcome yata    # some
python3 locators.py --list
python3 locators.py --no-lookup      # place addresses from cached lookups only
```

| Chain key | Branches on 30 Nov 2026 | Source | Positions |
| --- | --- | --- | --- |
| `seven_eleven` | 7-Eleven 1,092 | www.7-eleven.com.hk/{en,zh}/api/store | given |
| `circle_k` | Circle K 389 | www.circlek.hk/{en,hk}/store | given |
| `wellcome` | Wellcome 283 | www.wellcome.com.hk store locator | given for 276 |
| `market_place` | Market Place 42, 3hreeSixty 2, Oliver's 1 | www.marketplacehk.com store locator | given |
| `best_mart_360` | Best Mart 360 181 | www.bestmart360.com store network | given |
| `store_759` | 759 Store 165, 759 Bakery 1 | www.759store.com/shop.php | none |
| `aeon` | AEON 12, DAISO Japan 26, Living PLAZA 23, Mono Mono 16, KOMEDA's 6 | www.aeonstores.com.hk/shop_info/map | given |
| `yata` | YATA 19 | www.yata.hk/{tch,eng}/store/ | map on 4 pages |
| `ds_groceries` | DS Groceries 82 | www.dsgroceries.com/location/ | given |
| `kai_bo` | Kai Bo 107 | www.kaibo.com.hk/address.php | none |

Macau and mainland stores are left out. A branch without a position is placed the way `hk-catering-scraper/fehd.py permits` places permits, with that script's code and lookup cache: by its written address matched to a licence or a mapped shop already placed (`address_match`, `building_match`), else by the government Address Lookup Service (`als`) when the returned street and number, village or building agrees, the score is 60 or more (70 for a building name alone) and the point is in the branch's district. For store lists only (FEHD permits keep the 70), a building or estate name alone is also kept from a score of 60 (`als_name`), because the chain's own list already puts the shop in that named centre: the point must be in the branch's district and, where iGeoCom, the Housing Authority's shopping centre list or OpenStreetMap (read from `out/`) has a feature carrying the agreed name, within 300 m of one. A store list's own places on the map are not used as references, so a branch is never placed by its own earlier position. `placed_by` says which; `locator` means the chain's own position. `python locators.py --replace` places the unplaced rows of the lists already in `out/` again from cached lookups, with no requests. On 30 Nov 2026 759 Store has 14 branches (and 759 Bakery none) and Kai Bo 2 left without a position. Placing needs `hk-catering-scraper/out/fehd_latest.csv`.

Columns: `chain`, `store_id`, `banner`, `name_en`, `name_tc`, `address_en`, `address_tc`, `district`, `phone`, `lat`, `lon`, `placed_by`, `source_url`, `collected`.

Not collected: PARKnSHOP (and Fusion, Taste, International), Watsons and Mannings refuse scripted requests (Akamai and Fastly "Access Denied"); Japan Home Centre, Okashi Land, U Select, Sasa, Bonjour, Colourmix and HKTVmall shops had no reachable store list.

The lists are the chains' public pages; the project owner has accepted the terms-of-use risk of keeping them.

## Limits

- OpenStreetMap is mapped by volunteers and is far from complete in Hong Kong. It holds 4,910 restaurants where the government licenses over 17,000, and 57 gyms.
- Large chains are mapped best: 7-Eleven (581), Circle K (188), Mannings (102), Starbucks (76), Watsons (57). Independent shops, beauty salons and gyms are mapped least.
- A place missing here may simply be unmapped, so the file shows where a kind of shop is known to be, not where it is absent.
- iGeoCom has no type for single restaurants, cafes, bars, gyms, pharmacies or beauty salons. Its Restaurant rows are 93 cooked food centres and stalls and one floating restaurant.
- Its convenience stores are 7-Eleven (1,094) and Circle K (388) only, and its supermarkets the large chains: Wellcome (283), PARKnSHOP (142), Fusion (61), Market Place (42). Other brands are absent.
- iGeoCom's bus places are termini, not every stop.
- iGeoCom places are revised one at a time: 6,638 were last revised in January 2020, so a shop listed may have closed.
- The portal's fitness rooms are the public ones run by the LCSD.
- Beauty salons, hair and nail salons and gyms need no licence of their own in Hong Kong, so no government list of them exists. Massage establishments are licensed by the Police, who publish no list.
- Retailers of Chinese herbal medicines (4,879 at September 2026) are listed by the Chinese Medicine Council behind a disclaimer that must be accepted first; they are not collected.
- `orphf.csv` has no positions.
