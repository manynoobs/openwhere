# Data pipeline

The full rebuild order and prerequisites are in [the project README](../README.md#rebuild-the-data). Run `listings.py` after `footfall.py`:

```bash
.venv/bin/python pipeline/listings.py
```

It reads the collected listing CSVs and saved snapshots from `hk-rent-scraper`, matches listings against the published shopfront units, and writes the current listings, district summaries and weekly history to `web/public/data/listings/`. It makes no network requests. The data contract is in [docs/listings-brief.md](../docs/listings-brief.md).

Run `similar.py` after `footfall.py`, `heat.py`, `rents.py` and `retail_brands.py`:

```bash
.venv/bin/python pipeline/similar.py --check
```

It cuts the footfall model's named streets into stretches of about 150 to 300 m, profiles each stretch with five or more shopfronts from the published records (footfall, shopfront density and mix, how long new shops stay listed, recorded rents, MTR distance, chain branches), and writes, for each, the 12 stretches elsewhere whose records look most alike to `web/public/data/similar/streets.json` (Site check's "Streets like this", Teams). `--check` prints the held-out validation described in the module docstring.
