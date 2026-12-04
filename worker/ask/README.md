# Ask the map (問地圖) worker

A Cloudflare Worker that turns a question ("旺角有冇地舖放租，以前做過餐廳", "where is Tamjai Samgor and
where isn't it in Sha Tin", "比較灣仔同銅鑼灣") into one of OpenWhere's own views. DeepSeek reads the
question against a catalogue of what the app can show and returns JSON only; the worker checks it
against the catalogue and returns:

```json
{
  "view": {
    "tool": "lease",
    "params": { "d": "62", "fl": "street", "lic": "1", "sort": "psf" },
    "lease": { "floor": "street" }
  },
  "chips": [{ "key": "tool", "label": "Shops for lease" }, { "key": "p.d", "label": "Mong Kok" }],
  "note": "No filter for a rent per sq ft limit; sorted by it, low to high."
}
```

`view` (all keys optional):

| key | values |
| --- | --- |
| `tool` | `site`, `brands`, `areas`, `feed`, `lease`, `shortlist` |
| `params` | the tool's address-bar params, e.g. `{brand, area: "d:97"\|"s:61", show: "notin"}`, `{only: "st:91,st:5"}`, `{site: "lon,lat,r,cu"}` |
| `mode` | `lifespan`, `footfall` (absent: the restaurant map) |
| `when` | `lunch`, `eve`, `weekend` (footfall only) |
| `lease` | the For lease layer on: `{floor?: street\|upstairs, size?: s\|m\|l, rent?: s\|m\|l}` |
| `filters` | `{cuisine?, price?: 0-5, type?: RL\|RR, allFloors?, seat?, prev?, minChanges?: 1-9}` |
| `places` | place layer keys (`convenience`, `pharmacy`, ...) |

Also `unsupported: true` with a one-line `reason` (in the question's language) when the app cannot show
what was asked (forecasts, advice, revenue, landlords, outside Hong Kong); `view` is then the closest
view, if any. `unmatched: {brand}` when a brand is not in the records. The app checks the view again
before opening it.

Files:

- `worker.js` – the worker (ES module, no dependencies). Imports `catalogue.json`.
- `catalogue.json` – modes, tools and params, districts and station areas with Chinese and English names and
  aliases, cuisines, price bands, place layers, New and gone months, 1,840 brands, and the app's own chip
  labels. Built from the app's data: `node worker/ask/build-catalogue.mjs`. Rebuild and redeploy after a
  data rebuild (new brands, a new month).
- `dev.mjs` – a local server on http://localhost:8787 (Node 18+), reading `DEEPSEEK_API_KEY` from
  `app-chains/.env.local`. Without a key it runs in mock mode (canned answers for the questions in `eval.json`).
- `eval.json`, `eval.mjs` – 30 questions with the expected view; `node worker/ask/eval.mjs` scores them
  against DeepSeek and writes `eval-result.json`.

## Deploy (you do this; about five minutes)

You need a free Cloudflare account and a DeepSeek API key (https://platform.deepseek.com).

### Option A: the Cloudflare dashboard

1. Cloudflare dashboard > Workers & Pages > Create > Create Worker. Name it `openwhere-ask`, Deploy.
2. Edit code. Replace the file with `worker.js`. Add a file named `catalogue.json` (the editor's "New file")
   and paste the contents of `catalogue.json`. Deploy.
3. Settings > Variables and Secrets:
   - Add a **Secret** `DEEPSEEK_API_KEY` = your DeepSeek key.
   - Add a variable `ALLOWED_ORIGINS` = `https://manynoobs.github.io` (add `,http://localhost:5183` to try it
     from a local dev server).
4. Optional but recommended, the free rate limit: Settings > Bindings > Add > Rate limiting, name
   `RATE_LIMITER`, limit 15, period 60 seconds. Without it the worker still runs, just unlimited.
5. Note the address, e.g. `https://openwhere-ask.<your-subdomain>.workers.dev`. The endpoint is that plus
   `/ask`.

### Option B: wrangler (from this folder)

```sh
cd worker/ask
npx wrangler login                    # once, opens the browser
npx wrangler deploy                   # uses wrangler.toml: ALLOWED_ORIGINS and the RATE_LIMITER binding
npx wrangler secret put DEEPSEEK_API_KEY
```

`wrangler.toml` declares the rate limit with `[[ratelimits]]` (wrangler 4). With an older wrangler that
rejects it, delete that block, or use the older form:

```toml
[[unsafe.bindings]]
name = "RATE_LIMITER"
type = "ratelimit"
namespace_id = "1501"
simple = { limit = 15, period = 60 }
```

### Turn it on in the app

The app shows "Ask the map" only when it is built with `VITE_ASK_URL`. The GitHub Pages workflow passes the
repository variable `ASK_URL`: GitHub repo > Settings > Secrets and variables > Actions > Variables > New
repository variable `ASK_URL` = `https://openwhere-ask.<your-subdomain>.workers.dev/ask`, then re-run the
deploy. Locally, `web/.env.development` already points at `http://localhost:8787/ask` (run `node worker/ask/dev.mjs`).

## Costs and abuse

- Cloudflare Workers free plan: 100,000 requests a day; Rate Limiting binding: free.
- DeepSeek `deepseek-chat`: the prompt is about 9k tokens (DeepSeek caches the repeated prefix, so most of
  it is billed at the cache-hit price) and the reply under 200 tokens: well under a cent a question.
- Per IP: 15 questions a minute (`RATE_LIMITER`). Questions over 200 characters are refused. Only the
  origins in `ALLOWED_ORIGINS` get CORS headers, and other origins get 403 (a script can still call the
  worker directly; the rate limit and a DeepSeek spending limit are the real caps). Set a monthly budget
  in the DeepSeek console.
- The key lives only in the worker's secret; the browser never sees it.
