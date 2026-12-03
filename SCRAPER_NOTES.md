# Scraper notes

Status of the Hong Kong data scrapers on the `hk-catering-scraper` branch, as of 24 Nov 2026. The scrapers are standalone and are not wired into the OpenWhere app. Each folder's README has the commands and columns.

## Done

### Restaurants and food licences (`hk-catering-scraper/`)

- `fehd.py`: every food-business licence in force (51,885) and ten years of licence history (194,807 spans since January 2016).
- `fehd.py positions`: the government's own map position for 42,699 of the 42,738 restaurant, food and liquor licences.
- `fehd.py permits`: positions for 8,146 of the 9,167 restricted-food permits, from their written address (1 Dec 2026; a full run from the collectors' files and the lookup cache, reproducible: it no longer reads the published place layers).
- `openrice.py`: every OpenRice listing in Hong Kong (32,947), each marked Restaurant or Beverage shop.
- `match.py`: licences joined to OpenRice listings (25,744 pairs).

### Rent (`hk-rent-scraper/`)

- `centaline.py`: 3,219 shops advertised for lease and 188,941 done leases since 2016 (39,598 retail), 88% with a map position. Each unit is tied to its earlier leases.
- `link.py`: retail leases linked to the food shop that probably took them (8,877 leases), graded strong, fair or weak.
- `rvd.py`, `gpa.py`, `ha.py`: government retail rent statistics since 1989, 79 government tenancy awards and 265 public-estate shop awards.

### Other shops and surroundings (`hk-places-scraper/`)

- `drugoffice.py`: 4,554 pharmacies and medicine shops, which include Mannings, Watsons, Sa Sa, Japan Home Centre, 7-Eleven and Circle K branches.
- `orphf.py`: 816 private hospitals, day procedure centres, clinics and nursing homes.
- `csdi.py`: 17 government lists with positions (hotels, hawkers, markets, cinemas, schools and more).
- `igeocom.py`: 36,776 government points of interest (stations, termini, malls, schools).
- `osm.py`: 8,896 shops and services from OpenStreetMap.
- `locators.py` (30 Nov 2026): the chains' own store lists, which decide those chains' branches on the map. 7-Eleven 1,092 (www.7-eleven.com.hk `api/store`, JSON with positions), Circle K 389 (www.circlek.hk store page, list with positions), Wellcome 283 (www.wellcome.com.hk store locator page data, positions), Market Place 42, 3hreeSixty 2 and Oliver's 1 (www.marketplacehk.com, same shop platform), Best Mart 360 181 (www.bestmart360.com store-network JSON, positions), 759 Store 165 (www.759store.com/shop.php, no positions), AEON 12, DAISO Japan 26, Living PLAZA 23, AEON Mono Mono 16 (www.aeonstores.com.hk/shop_info/map, positions), YATA 19 (one page a store on www.yata.hk, map position on 4), DS Groceries 82 (www.dsgroceries.com/location, positions), Kai Bo 107 (www.kaibo.com.hk/address.php, no positions); Macau stores left out. Lists without positions are placed the way `fehd.py permits` places permits (address match, then the Address Lookup Service with the same acceptance rule, sharing its cache): 759 Store 151 of 165 placed (14 not), Kai Bo 105 of 107, YATA 15 of 15, Wellcome 7 of 7. For these lists only, a building or estate name alone counts from a score of 60 (not 70) when the point is in the branch's district and within 300 m of a mapped feature carrying that name (`als_name`, 21 759 Store branches and the 759 Bakery, 1 Dec 2026); FEHD permits keep the 70.

### Storage and sharing

- `hk-data-sync/sync.py`: pushes and pulls the collected data to a private storage bucket, apart from GitHub.
- The collected data (about 3.7 GB) is kept off GitHub. A local share folder holds four workbooks and three CSVs for the team.

## Not done

### Data

- Rent paid by a named restaurant: no source publishes it. The government's per-shop rateable values are free to search only from mid-March to the end of May; test that search when it next opens.
- Beauty salons, hair and nail salons, gyms and massage: no government list exists. The chains' own store locators are the remaining route.
- Chinese herbal medicine retailers (about 4,879): listed behind a disclaimer that has to be accepted by hand.
- Store lists not collected: PARKnSHOP (with Fusion, Taste, International), Watsons and Mannings answer every scripted request with "Access Denied" (Akamai and Fastly bot walls); Japan Home Centre, Okashi Land, U Select, Sasa, Bonjour, Colourmix and HKTVmall shops have no reachable store list (no site, a parked domain, or no list page found). These chains still come from the government registers.
- 14 of 165 759 Store branches and 2 of 107 Kai Bo branches have no position: the Address Lookup Service's answer names another building or street, scores under 60, or agrees on nothing written (Hong Kong Station, Ching Long, Ping Shek car park, Lido Avenue, Park Island pier, Shan King, Long Ping, Tin Shui, YOHO MIX, Tsui Lam Square, The Anderson, Lek Yuen Plaza, Shek Lei phase 2, Kwai Hing; Kai Bo Tsui Wan Estate and 1 Berwick Street).
- OpenRice restaurant pages (seats, price range, facilities): 18 collected; the site's security check stops a fast pull.
- Positions for 1,021 of 9,167 permits (1 Dec 2026; `fehd.py permits` places 8,146 from the written address, 35 of them by a named shopping centre or market; 45 have addresses not yet put to the Address Lookup Service, 63 lookups): most are in MTR stations, bus termini, campuses, racecourses, theme parks, the airport, on boats or at lot and village addresses, where the Address Lookup Service returns another place. Also no positions for clinics and for 83,317 past licence spans.
- Sing Tao property news, the one source naming tenants with rents (perhaps 100 to 300 restaurant leases): no scraper yet.

### Setup

- The storage bucket is not created; `sync.py` has not run against a real one.
- Centaline answers only from some countries. A refresh needs a Hong Kong connection.

### OpenWhere features

- Wiring any of this data into the app.
- People-flow model.
- Lines showing distance and estimated travel time.
- Adjustable budget calculator.
