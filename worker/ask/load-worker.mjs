// Loads worker.js in Node (dev.mjs, eval.mjs). Wrangler bundles `import x from "./catalogue.json"`;
// Node needs an import attribute for JSON, so a load hook serves .json files as plain modules.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as nodeModule from "node:module";

const asModule = (url) => ({ format: "module", source: `export default ${readFileSync(fileURLToPath(url), "utf8")};`, shortCircuit: true });

if (nodeModule.registerHooks) {
  nodeModule.registerHooks({
    load(url, context, nextLoad) {
      return url.startsWith("file:") && url.endsWith(".json") ? asModule(url) : nextLoad(url, context);
    },
  });
} else {
  const hook = `import { readFileSync } from "node:fs"; import { fileURLToPath } from "node:url";
export async function load(url, context, nextLoad) {
  if (url.startsWith("file:") && url.endsWith(".json")) return { format: "module", source: "export default " + readFileSync(fileURLToPath(url), "utf8") + ";", shortCircuit: true };
  return nextLoad(url, context);
}`;
  nodeModule.register(`data:text/javascript,${encodeURIComponent(hook)}`, import.meta.url);
}

/** the worker module: {default: {fetch}, normalizeView, shape, chipsFor, SYSTEM_PROMPT, ...} */
export const loadWorker = () => import("./worker.js");

/** DEEPSEEK_API_KEY from app-chains/.env.local, or null. The value is never printed. */
export function readKey() {
  try {
    const text = readFileSync(new URL("../../.env.local", import.meta.url), "utf8");
    const m = /^\s*DEEPSEEK_API_KEY\s*=\s*["']?([^"'\s#]+)/m.exec(text);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}
