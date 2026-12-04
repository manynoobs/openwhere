# Portal listings run — 2026-12-04

| Source | Rows | Rows with position | Rows with street number | floor_class counts | Problems |
| --- | ---: | ---: | ---: | --- | --- |
| 28hse | 0 | 0 | 0 | none | The user completed the browser verification and the public shop search showed 604 listings. The site presented a new challenge when the browser profile was relaunched under the rate-limited collector. Stopped; no 28Hse scraper or snapshot was produced. |
| squarefoot | 14 | 0 | 11 | upstairs: 1; empty: 13 | The shop search reported 14 results over two pages, and all 14 IDs were collected. Cards did not provide coordinates. The snapshot retains selected card fields only to exclude agent details and descriptions. |
| spacious | 0 | 0 | 0 | none | Cloudflare blocked robots.txt in ordinary and CloakBrowser sessions. Not retried in this run. |
| oneday | 0 | 0 | 0 | none | Not attempted; other sources were not completed. |

## Follow-up tool attempts

- cloudscraper 3.0.0 from the downloaded repository was installed into the project virtual environment. Its request to 28Hse robots.txt became stuck in repeated 403 session refresh handling and was interrupted; no listing data was obtained.
- FlareSolverr dependencies could not be installed: the local Python 3.9 environment cannot install the pinned selenium 4.51.0. Its source documentation also lists x64 as supported, while this Mac is arm64; Docker, XQuartz/Xvfb and ChromeDriver were not present. It was not run.

## 28Hse Apify run — 2026-12-04

The Apify Actor `fatihtahta/28hse-scraper` run `cq9CRbKpMghOnZBFD` succeeded with 606 records. Actor charge displayed: US$1.515; the run had a US$5 maximum. The records were converted to the shared CSV columns and a filtered snapshot; agent and agency names, descriptions, and photos were discarded. The Actor was not configured by this project, and its request rate was not verified.

- Rows: 606; source positions: 0; street numbers: 0; asking rents: 0.
- floor_class: empty 376, mall 111, upstairs 118, basement 1.
- The source Actor returned no usable numeric asking rents, so the CSV cannot support asking-rent statistics. No independent 28Hse scraper or raw source-response snapshot was produced. The retained snapshot consists of the sanitized converted records.

## 28Hse follow-up — 2026-12-04

Apify Actor `claude_code_reviewer/28hse-scraper-en` listing run `GBSrR0WeIc1yFsORF` returned 500 records, all matched by ID to the 606 existing rows. The actor displayed US$1.005 in charges. It supplied 500 asking rents; 15 estate labels explicitly contained street names and numbers and were retained as addresses. The updated 606-row CSV therefore has 500 rents, 15 street numbers and no positions. The other 106 rents and remaining full addresses are still missing. This Actor's log displayed desired concurrency 5; the one-request-per-second limit was not verified and may have been exceeded. No further Actor runs were made.

Squarefoot's own results page displayed 14 listings across two pages at the time of the run. Its separate 28Hse cross-site recommendations were excluded to avoid attributing those listings to Squarefoot. The two sites' reported totals are not directly comparable.
