# Data pipeline

The full rebuild order and prerequisites are in [the project README](../README.md#rebuild-the-data). Run `listings.py` after `footfall.py`:

```bash
.venv/bin/python pipeline/listings.py
```

It reads the collected listing CSVs and saved snapshots from `hk-rent-scraper`, matches listings against the published shopfront units, and writes the current listings, district summaries and weekly history to `web/public/data/listings/`. It makes no network requests. The data contract is in [docs/listings-brief.md](../docs/listings-brief.md).
