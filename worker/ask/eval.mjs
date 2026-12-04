// Runs eval.json through the worker's own handler against DeepSeek and scores the views.
//
//   node worker/ask/eval.mjs            (needs DEEPSEEK_API_KEY in app-chains/.env.local)
//
// Both the expected view and the reply go through the worker's normalizeView, so they are compared in
// the app's form. Groups scored per question: tool, params, map mode (mode + when), lease layer, filters,
// place layers, and the unsupported flag. A question the app cannot answer is right when it comes back
// unsupported (its closest view is shown for reading, not scored). The "note" is printed, not scored.
// Writes eval-result.json (questions, expected, replies, scores; never the key).

import { readFileSync, writeFileSync } from "node:fs";
import { loadWorker, readKey } from "./load-worker.mjs";

const key = readKey();
if (!key) {
  console.error("No DEEPSEEK_API_KEY in app-chains/.env.local; nothing run.");
  process.exit(1);
}
const w = await loadWorker();
const cases = JSON.parse(readFileSync(new URL("./eval.json", import.meta.url), "utf8"));
const env = { DEEPSEEK_API_KEY: key };
const ORIGIN = "http://localhost:5183";

const GROUPS = ["tool", "params", "mode", "lease", "filters", "places"];
const part = (v, g) => {
  if (g === "tool") return v.tool ?? null;
  if (g === "params") return v.params ? JSON.stringify(Object.fromEntries(Object.entries(v.params).sort())) : null;
  if (g === "mode") return v.mode ? `${v.mode}${v.when ? `/${v.when}` : ""}` : null;
  if (g === "lease") return v.lease ? JSON.stringify(Object.fromEntries(Object.entries(v.lease).sort())) : null;
  if (g === "filters") return v.filters ? JSON.stringify(Object.fromEntries(Object.entries(v.filters).sort())) : null;
  if (g === "places") return v.places ? [...v.places].sort().join(",") : null;
};

async function ask(q, lang) {
  const req = new Request("http://localhost/ask", { method: "POST", headers: { "Content-Type": "application/json", Origin: ORIGIN }, body: JSON.stringify({ q, lang }) });
  const t0 = Date.now();
  const res = await w.default.fetch(req, env);
  return { status: res.status, ms: Date.now() - t0, body: await res.json() };
}

const results = [];
const tally = Object.fromEntries([...GROUPS, "unsupported"].map((g) => [g, { right: 0, of: 0 }]));
let exact = 0;
const queue = cases.map((c, i) => ({ ...c, i }));
// a few at a time: polite to the API, quick enough
async function runner() {
  while (queue.length) {
    const c = queue.shift();
    let r;
    try {
      r = await ask(c.q, c.lang);
    } catch (e) {
      r = { status: 0, ms: 0, body: { error: String(e?.message ?? e) } };
    }
    results[c.i] = { c, r };
  }
}
await Promise.all([runner(), runner(), runner()]);

const rows = [];
for (const { c, r } of results) {
  const wantUns = !!c.expect.unsupported;
  const gotUns = !!r.body.unsupported;
  const want = w.normalizeView(c.expect).view;
  const got = r.body.view ?? {};
  const groups = {};
  tally.unsupported.of += 1;
  groups.unsupported = wantUns === gotUns;
  if (groups.unsupported) tally.unsupported.right += 1;
  if (!wantUns) {
    for (const g of GROUPS) {
      const a = part(want, g);
      const b = part(got, g);
      if (a == null && b == null) continue;
      tally[g].of += 1;
      groups[g] = a === b;
      if (groups[g]) tally[g].right += 1;
    }
  }
  const ok = Object.values(groups).every(Boolean) && r.status === 200;
  if (ok) exact += 1;
  rows.push({ q: c.q, lang: c.lang, status: r.status, ms: r.ms, ok, groups, expected: wantUns ? { unsupported: true } : want, got: r.body });
  const miss = Object.entries(groups).filter(([, v]) => !v).map(([g]) => g);
  console.log(`${ok ? "ok  " : "MISS"} ${String(r.ms).padStart(5)} ms  ${c.q}${miss.length ? `  [${miss.join(", ")}]` : ""}`);
  if (!ok) {
    console.log(`       want ${JSON.stringify(wantUns ? { unsupported: true } : want)}`);
    console.log(`       got  ${JSON.stringify(r.body.view ?? r.body)}${r.body.unsupported ? " unsupported" : ""}`);
  }
  if (r.body.reason) console.log(`       reason: ${r.body.reason}`);
  if (r.body.note) console.log(`       note: ${r.body.note}`);
}

const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : "–");
console.log(`\nExact match: ${exact}/${cases.length} (${pct(exact, cases.length)})`);
for (const [g, { right, of }] of Object.entries(tally)) console.log(`  ${g.padEnd(12)} ${right}/${of} (${pct(right, of)})`);
const ms = rows.map((r) => r.ms).sort((a, b) => a - b);
console.log(`Median latency ${ms[Math.floor(ms.length / 2)]} ms`);

writeFileSync(
  new URL("./eval-result.json", import.meta.url),
  JSON.stringify({ ran: new Date().toISOString(), model: "deepseek-chat", exact, total: cases.length, fields: tally, medianMs: ms[Math.floor(ms.length / 2)], rows }, null, 1) + "\n",
);
