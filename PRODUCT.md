# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Vite + React + TypeScript + MapLibre GL JS, built as a static site that runs fully offline (local PMTiles basemap, precomputed data files). Python pipeline (DuckDB) produces the data. Confirmed by the user.

## Users

**The buyer: restaurant chains' site-selection and expansion teams.** They decide again and again where to open, what to pay and where competitors are moving, and they need evidence they can put in an internal approval paper: figures with a source, a date and a sample size, a table they can print or export, a link a colleague can open.

**The funnel: the curious public.** Anyone should be able to open the map without instructions and enjoy a street: what was here before, what is around, how it has changed. Most buyers first meet the product this way.

Also served: a single shop owner looking for one site, who uses the same map and Site check.

## Product Purpose

OpenWhere (formerly Shopfront Past Lives, 鋪位前世) puts ten years of Hong Kong's public shop licence records on one map. Every shopfront that has held a restaurant licence since 2016 shows how many times its sign changed; the food shops, stores and services around them are one tap away as layers; and five tools turn the records into site-selection evidence:

- **Site check**: what is around a spot: same-cuisine shops, the district's typical count, turnover, chains, my own branches, shops and services, rent medians.
- **Brands**: where a chain is listed, how its network moved since 2016, what is listed where it is no longer listed, and station areas it is not in.
- **Areas**: station areas and districts side by side, and how one area has changed, against Hong Kong.
- **New and gone**: signs first listed and no longer listed, month by month, where the team cares.
- **Shortlist**: candidate sites side by side, printed or exported.

Success: in the first seconds a stranger can read a street; within a minute a site-selection analyst can check a spot, look up a competitor's network and save the site; within five they can hand a director a printed comparison whose every number names its source.

## Positioning

The counts are rebuilt from the FEHD licence lists themselves: provisional and full licences under the same sign are linked into one sign history by named rules, so a unit is not counted as changing hands every time a licence number changes. Every number can be traced to the dated records behind it.

## Operating Context

Used on a laptop at a desk while scanning districts and preparing approval papers, on a phone while standing on the street, and projected in a meeting. Runs as a static site with no network requests beyond its own files, so it also works offline.

## Capabilities and Constraints

- Shows only what the records show. A sign is "listed", "first listed" or "no longer listed". Never says closed, failed, left, vacant, operator or tenant; who runs a shop is unknown.
- No scores, grades, rankings, predictions or advice. Tools screen and compare on stated facts ("station areas with 100+ restaurants and no branch of this brand"), the user chooses any sort order, and no row or column is marked better or worse.
- Every figure names its source and date; small samples say so ("from 7 leases"); unknown is "No data", never zero.
- Rent **is** shown, as medians of recorded leases nearby on the same level with their sample size and the area average beside them; never a single lease, and never as the rent of the unit itself.
- Places layers (food shops, convenience stores, supermarkets, pharmacies and more) come from government registers and OpenStreetMap; categories known to be incomplete say so.
- Cuisine is from OpenRice where matched, otherwise guessed from the shop's name and labelled as such. OpenRice and Centaline terms restrict copying, so raw scraped data is never committed; only matched labels and medians reach the app.
- The shop lifespan layer and the places layers are off by default.
- Interface language: Traditional Chinese (Hong Kong) or English, Chinese when the browser asks for any Chinese, switched with "中 | EN" beside Appearance and kept in the browser; links stay language-neutral. The Chinese follows the glossary in DESIGN.md and keeps the record-only wording (在列, 首次列出, 不再列出). Shop signs and addresses are records, shown in Chinese and English side by side, the interface language first.

## Evidence on Hand

- FEHD restaurant licence lists (EN and TC), monthly files from Jan 2016 to Nov 2026 via DATA.GOV.HK.
- FEHD food, trade and hawker licences; Drug Office register; Home Affairs, Education Bureau, LCSD, Culture, Sports and Tourism Bureau and Housing Authority lists via the CSDI portal; Lands Department iGeoCom; OpenStreetMap.
- Centaline Commercial lease records and listings (as medians); Rating and Valuation Department area rents; OpenRice price bands and cuisines (matched shops only).
- Address Lookup Service building coordinates.
- No user testimonials, press quotes or business-outcome data exist; none may be invented.

## Plans

Two plans. **Free** is the funnel: the whole map and every Explore layer, search, the shop card with its full history and rent nearby, Shop lifespan, filters and the year bar, and each tool's headline and core lists (Site check's competitors, prices and surroundings; a brand's network by year, where it is and its branches; the Areas table and area pages; New and gone's chart and month lists; a shortlist of three sites). **Teams** adds what a site-selection team needs for an approval paper: own-network and chain context, shops and services and rent in Site check, white space and brand comparison, sorting areas and comparing them with Hong Kong, filtered and exported change lists, a longer shortlist and the printable Compare sheet. The split lives in `web/public/plans.json`.

A locked feature keeps its heading and says in one sentence what it answers, with a quiet "Teams" label; there are no teaser figures, banners, pop-ups or countdowns, and no prices (pricing is not decided). Access is by a code checked in the browser, which is a courtesy gate for demos and pilots, not protection: real protection needs a server that withholds the Teams data.

## Product Principles

1. Say only what the records show; unknown is a real state, shown as such.
2. One number a person can read at a glance, with the evidence one click away.
3. The map is the product: scanning comes first, detail and tools open beside it without losing the map.
4. Calm by default; colour is reserved for data (change frequency, place categories, a compared brand).
5. A tool opens with its answer, not with controls; secondary detail waits behind a disclosure.

## Accessibility & Inclusion

Change counts are always available as digits, not colour alone. Colour ramps must stay distinguishable for common colour-vision deficiencies.

## Brand Commitments

- Name: OpenWhere. Logo: a map pin whose head holds a shop awning (docs/brand), ink with a green awning.
- Visual direction: the category standard for map apps, played straight. Craft bar: Apple Maps (soft light basemap, translucent floating panels, system type, very smooth transitions). Chosen by the user over rolled directions on 14 Nov 2026.
