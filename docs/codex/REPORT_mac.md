# Listings: Mac run

Run on 3 December 2026 in New York (4 December in Hong Kong). The pipeline uses the source collection dates.

## Sources

- Centaline: 3,180 saved listings from 3 December; 3,179 placed (99.97%), including 2,977 by source coordinates, 136 by address, 10 by building and 56 by street. One was unplaced. Detail URLs use the observed zone/district/name slug pattern; individual URLs were not checked. The existing scraper README says Centaline's terms restrict copying and republishing its content.
- Housing Authority: 26 current shop/stall tender listings; 19 placed by building (73.1%) and seven unplaced. Its trade-specific reference rents are not asking rents and were left blank.
- Government Property Agency: one current shop tender, placed by building (100%). Rent is decided by tender and is blank.
- Link REIT: no individual available-shop list identified. Its public leasing page offers an enquiry form; no listing rows were produced.
- Other agencies and portals were assigned to the other machines; their CSVs were not present for this run.

## Merge

3,207 input rows; 3,199 placed (99.75%), 946 snapped to a shopfront, 443 merged as duplicates, and eight dropped. The published output contains 2,756 items and totals 1,411,281 bytes. Placement methods: source 2,977; address 136; building 30; street 56. Building and street matches are less precise than source coordinates or exact street-number matches.

The available snapshots are a single Centaline run and the first HA and GPA runs; consequently there is no observed disappearance yet, and earlier listing dates cannot be inferred. Counts and history will develop as more snapshots arrive. HA and GPA currently provide no coordinates and the GPA match is to a building name.

## Verification

`.venv/bin/python -m pytest pipeline/tests -q`: 210 passed. The real offline build completed and generated all three data files. The existing virtual environment lacked pytest, so it was installed there.
