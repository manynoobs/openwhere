// Saves the worker's replies to the questions a demo uses, so they answer at once and with no network.
// usage: node scripts/save-ask.mjs [workerUrl]   (default: the local dev worker, worker/ask/dev.mjs)
import fs from "fs";
const URL_ = process.argv[2] || "http://localhost:8787/ask";
const en = fs.readFileSync(new URL("../src/i18n/en.ts", import.meta.url), "utf8");
const zh = fs.readFileSync(new URL("../src/i18n/zh.ts", import.meta.url), "utf8");
const ex = (src, key) => new RegExp(`"${key.replace(".", "\\.")}": "([^"]+)"`).exec(src)[1];
const Q = [];
for (const k of ["ask.ex.lease", "ask.ex.brand", "ask.ex.area"]) Q.push(["en", ex(en, k)], ["zh", ex(zh, k)]);
// the questions typed in the demo
Q.push(
  ["en", "Street shops for lease in North Point and Quarry Bay that used to be restaurants"],
  ["zh", "北角同鰂魚涌有冇以前做過餐廳嘅地舖放租？"],
  ["en", "Where are the busiest streets in Causeway Bay?"],
  ["zh", "銅鑼灣邊條街人流最多？"],
);
const out = {};
for (const [lang, q] of Q) {
  const res = await fetch(URL_, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ q, lang }) });
  const body = await res.json();
  if (!res.ok || typeof body.view !== "object") throw new Error(`${q}: ${res.status} ${JSON.stringify(body)}`);
  out[`${lang}|${q}`] = body;
  console.log(lang, q, "->", JSON.stringify(body.view));
}
fs.writeFileSync(new URL("../src/ask/saved.json", import.meta.url), JSON.stringify(out, null, 1) + "\n");
console.log("wrote src/ask/saved.json,", Object.keys(out).length, "answers");
