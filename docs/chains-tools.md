# Tool designs

Companion to `chains-spec.md`. One section per tool: the question it answers for a chain's site-selection team, what the sidebar shows (top to bottom), what the map shows, and the exact wording rules. Each tool is one folder in `web/src/tools/`.

Shared rules for every tool

- A tool opens with its answer, not with controls: the first screenful is a headline figure and one sentence, then at most three groups. Everything else sits behind a disclosure.
- Figures are tabular numerals. Small bar charts are plain SVG, ink-coloured, one series per chart (two at most: "first listed" above the axis, "no longer listed" below it). No chart library, no gradients, no legends that need reading: label the bars directly.
- Wording: "listed", "first listed", "no longer listed", "sign", "branch". Never closed, failed, vacant, left, operator, tenant. Never a score, rank badge, recommendation or forecast. Comparisons are stated as facts with the comparison named: "24% across Hong Kong".
- Each figure that could be misread carries a one-line note of what it counts, and the tool ends with a "How this is counted" disclosure naming sources and dates (latest licence file, `hold_months`, rent source).
- Unknown shows as "No data". A small sample is said plainly: "from 7 leases".
- Every list row is a button that flies the map there; the map's highlighted set always matches what the list shows.
- Tool state lives in the URL hash so a view can be sent to a colleague.
- Print: tools that say so have a print stylesheet that produces a clean A4 page (title, date, source line, the figures, a static map image from the live map canvas). No dark background in print.

## Brands (`brands/`)

**Question:** where is this chain, how has its network moved since 2016, what took its place where it is no longer listed, and which busy food areas it is absent from.

**Start state:** a search field ("Brand name, English or Chinese") and, beneath it, the 12 brands with most branches now as plain rows (name in Chinese and English, branches now). Typing filters all brands; brands with fewer than 5 branches show the note "Small groups can be unrelated shops sharing a name."

**A brand, top to bottom**

1. Name (Chinese, English), cuisine group. Headline: "105 branches listed now", then "128 since 2016".
2. *Network by year*: bars 2016–2026, first listed above the axis, no longer listed below, net change as a figure under each of the last three years. Note: "2026 is to November. A branch counts as no longer listed after three months off the list."
3. *Where it is*: districts as rows with a count and a thin proportional bar; expands to station areas. Tapping a row filters map and list to that area.
4. *Branches*: two segments, "Listed now (105)" and "No longer listed (23)". Rows: address, first listed month; for the second segment also last listed month and "Now: 〈sign listed there now〉" or "No licence listed now". The median stay of branches no longer listed is one line above the second list, with its count.
5. *Where it is not* (disclosure, the white-space screen): station areas where the brand has no branch listed now, ordered by restaurants listed now. Each row: area, restaurants now, how many are the brand's own cuisine group, share no longer listed within three years, median street rent per sq ft where known. Two plain controls: minimum restaurants (default 100) and "also without" (pick a second brand, to find areas neither is in). Heading: "Station areas without a 〈brand〉 branch". This is a screen of facts: no ordering by attractiveness, no wording that suggests one.
6. *Compare with another brand* (disclosure): pick a second brand; the map shows both in two neutral hues that are not on the change ramp; the panel gives branches now for each, areas where both are, areas where only one is, and how many of the first brand's branches have a branch of the second within 200 m.

**Map:** the brand's branches listed now as solid markers, no-longer-listed ones as hollow markers; other restaurant pins dim. Fit to the network when a brand opens.

## Areas (`areas/`)

**Question:** how do station areas and districts compare, and how has one area changed.

**Start state:** a segmented control Station areas / Districts and a table: area, restaurants now, first listed in the last 12 months, no longer listed within three years (%), street rent per sq ft, chain share (%). Tap a header to sort; the sort is the user's choice and the default is alphabetical so the tool does not imply a ranking. A filter field narrows by name. Hong Kong's own figures sit in a pinned first row for reference.

**An area, top to bottom**

1. Name (Chinese, English), district. Headline: "412 restaurants listed now", then "230 at street level".
2. *Change by year*: the same above/below bar chart as Brands, with Hong Kong's net change as a thin line of text beneath for the same years.
3. *Compared with Hong Kong*: four paired figures, area beside Hong Kong: no longer listed within three years, median street rent, chain share, typical price per person (the busiest price band).
4. *What is here*: cuisine groups as proportional bars (top six, rest behind "Show all"); price bands as bars.
5. *Chains here*: up to eight brands with their branch counts here; each opens the Brands tool on that brand.
6. Actions: "Show its restaurants on the map", "New and gone here" (opens the feed tool filtered to the area).

**Map:** a ring at 800 m around the station (a station area is the units nearest that station within 800 m, and the panel says so) or the district's units highlighted; other pins dim.

## New and gone (`feed/`)

**Question:** which signs appeared and which stopped being listed, lately, where I care.

**Top to bottom**

1. Scope line: "All Hong Kong" or the chosen area or cuisine, with two quiet filters (area, cuisine) and a toggle "Chains only".
2. *By month*: 24 small paired bars (first listed above, no longer listed below). The two newest months show first-listed only, with the note "A sign counts as no longer listed after three months off the list, so the last two months show new signs only."
3. The chosen month (newest by default): two lists, "First listed (n)" and "No longer listed (n)". Rows: sign in Chinese and English, address, brand where it belongs to one. A row with an empty sign shows "Name not on record".
4. "Export this month as CSV" (sign, address, brand, cuisine, district, month, first listed or no longer listed).
5. *Near my branches* (Teams, `feed.mine`; ADDED 2026-12-03): a toggle beside "Chains only" (`mine=1` in the hash). It uses the same "my brand" as Site check and Shortlist (`myBrand.ts`, restaurant or retail), with the same picker when none is stored. With a brand, the months, the chart, both lists and the CSV keep only signs whose shopfront is within 500 m (straight-line) of one of the brand's branches listed now (retail: mapped now). Each row adds "120 m from 〈branch address〉" for the nearest one; the CSV adds that branch and the metres. A sign of my own brand is measured to my other branches. Note under the brand: "… Straight-line distance." Locked, nothing loads (retail_brands.json included) and the locked row shows instead of the toggle.

**Map:** the month's events as two marker styles, same solid/hollow convention as Brands.

## Shortlist (`shortlist/`)

**Question:** which of my candidate sites is which, side by side, in a form I can hand to my director.

- Sites are saved from Site check ("Save to shortlist") or from a shop's panel; each has an editable name and a note. Stored in the browser; the tool says so: "Saved on this device."
- Empty state: one sentence and a button that starts a Site check.
- With sites: a list (name, address or coordinates, saved date, remove). Selecting two to five opens **Compare**, a full-width sheet over the map with one column per site and rows grouped as: Surroundings (restaurants within 200 m, same-cuisine within 200 m, chain share), Stability (no longer listed within three years nearby vs Hong Kong, store changes at this shopfront where the site is a shop), Cost (median street rent per sq ft within 150 m and its sample size, asking rent nearby), Access (nearest MTR exit and metres), Own network (nearest branch of "my brand" and how many within 500 m and 1 km, when a brand is set), Anchors (convenience stores, supermarkets, pharmacies, schools, hotels, malls within 300 m).
- No row is coloured as better or worse and no column is marked as best. A blank cell says "No data".
- "Print" produces the A4 page; "Export CSV" gives the same table.

## Site check additions (`site/`)

Keep what exists. Add, each as its own group and in this order after the existing headline:

1. **My brand** (optional field, remembered across the session and shared with Shortlist): nearest branch listed now and its distance, branches within 500 m and within 1 km, and those branches as their own marker style on the map. One note: "Straight-line distance."
2. **Chains nearby**: brands with a branch in the radius, with counts, each linking to Brands.
3. **Shops and services nearby**: counts by place category inside the radius from the `places/` files (convenience, supermarkets, pharmacies, food shops, schools, hotels, malls), each expandable to names; categories marked partial say so.
4. **Rent nearby**: median street-level lease per sq ft within the radius and the number of leases, with the area average beside it, when rent data exists for nearby units.
5. Actions: "Save to shortlist", "Print this check" (A4 page with the map ring).
