// Checks public/plans.json before a build: its shape, and that it and the code agree on the features.
//   - every feature key the code uses (FEATURES in src/plan.ts, can("…"), feature="…", openTeams("…"))
//     is listed in plans.json `features`, as "free" or "teams";
//   - plans.json lists no feature the code does not know;
//   - `codes` holds SHA-256 hashes only (64 hex characters), never a plain code.
// No dependencies; run with node.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const web = new URL("..", import.meta.url).pathname;
const fail = [];

let cfg;
try {
  cfg = JSON.parse(readFileSync(join(web, "public/plans.json"), "utf8"));
} catch (e) {
  console.error(`plans.json: cannot be read as JSON (${e.message})`);
  process.exit(1);
}

// ---- shape ----------------------------------------------------------------------------------------------
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
if (!isObj(cfg)) fail.push("the file must hold one object");
else {
  if (cfg.version !== 1) fail.push("`version` must be 1");
  if (typeof cfg.contact !== "string" || !cfg.contact.trim()) fail.push("`contact` must be a non-empty string (the placeholder is fine)");
  if (!Array.isArray(cfg.codes)) fail.push("`codes` must be an array");
  else
    cfg.codes.forEach((h, i) => {
      if (typeof h !== "string" || !/^[0-9a-f]{64}$/.test(h)) fail.push(`codes[${i}] is not a SHA-256 hex hash (64 lower-case hex characters); never put a plain code here`);
    });
  if (!Number.isInteger(cfg.free_shortlist_sites) || cfg.free_shortlist_sites < 1) fail.push("`free_shortlist_sites` must be a whole number, 1 or more");
  if (!isObj(cfg.features)) fail.push("`features` must be an object of feature key -> \"free\" | \"teams\"");
  else
    for (const [k, v] of Object.entries(cfg.features)) if (v !== "free" && v !== "teams") fail.push(`features["${k}"] must be "free" or "teams", not ${JSON.stringify(v)}`);
  const known = new Set(["version", "contact", "codes", "free_shortlist_sites", "features"]);
  for (const k of Object.keys(cfg)) if (!known.has(k)) fail.push(`unknown top-level field \`${k}\``);
}

// ---- feature keys in the code ---------------------------------------------------------------------------
const files = [];
(function walk(dir) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(n)) files.push(p);
  }
})(join(web, "src"));

const used = new Map(); // key -> first file using it
const add = (k, f) => used.has(k) || used.set(k, f.slice(web.length));
for (const f of files) {
  const s = readFileSync(f, "utf8");
  for (const m of s.matchAll(/\bcan\(\s*"([^"]+)"\s*\)/g)) add(m[1], f);
  for (const m of s.matchAll(/\bfeature="([^"]+)"/g)) add(m[1], f);
  for (const m of s.matchAll(/\bopenTeams\(\s*"([^"]+)"\s*\)/g)) add(m[1], f);
}
// the list in plan.ts: lines like   "site.mybrand": feature("site.mybrand", "site"),   (or an object literal)
const planSrc = readFileSync(join(web, "src/plan.ts"), "utf8");
const block = planSrc.slice(planSrc.indexOf("export const FEATURES = {"), planSrc.indexOf("} as const;"));
const declared = [...block.matchAll(/^ {2}"([a-z]+\.[a-z0-9]+)": (?:\{|feature\()/gm)].map((m) => m[1]);
if (!declared.length) fail.push("could not read FEATURES from src/plan.ts");
for (const k of declared) add(k, join(web, "src/plan.ts"));

if (isObj(cfg?.features)) {
  for (const [k, where] of used) {
    if (!declared.includes(k)) fail.push(`"${k}" is used in ${where} but not declared in FEATURES in src/plan.ts`);
    if (!(k in cfg.features)) fail.push(`"${k}" (used in ${where}) is missing from plans.json features`);
  }
  for (const k of Object.keys(cfg.features)) if (!declared.includes(k)) fail.push(`plans.json lists "${k}", which src/plan.ts does not know`);
}

if (fail.length) {
  console.error("plans.json check failed:\n" + fail.map((x) => `  - ${x}`).join("\n"));
  process.exit(1);
}
const teams = Object.entries(cfg.features).filter(([, v]) => v === "teams").map(([k]) => k);
console.log(`plans.json ok: ${declared.length} features (${teams.length} Teams), ${cfg.codes.length} access code hash${cfg.codes.length === 1 ? "" : "es"}, free shortlist ${cfg.free_shortlist_sites}.`);

// interface text belongs in the message catalogues (src/i18n); run here so `npm run build` covers it
await import("./check-i18n.mjs");
