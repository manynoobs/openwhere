// A local server for "Ask the map": serves worker.js's fetch handler on http://localhost:8787 (Node 18+).
//
//   node worker/ask/dev.mjs
//
// The DeepSeek key comes from app-chains/.env.local (a line DEEPSEEK_API_KEY=...); it is never printed.
// Without a key the server runs in mock mode: DeepSeek's reply is a canned one (the expected view of a
// question in eval.json, else "unsupported"), so the app can be tried end to end. ASK_MOCK=1 forces it.

import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { loadWorker, readKey } from "./load-worker.mjs";

const PORT = Number(process.env.PORT) || 8787;
const key = process.env.ASK_MOCK ? null : readKey();
const mock = !key;

if (mock) {
  const evalSet = JSON.parse(readFileSync(new URL("./eval.json", import.meta.url), "utf8"));
  const canned = new Map(evalSet.map((e) => [e.q.trim(), e.expect]));
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input.url;
    if (!url.startsWith("https://api.deepseek.com/")) return realFetch(input, init);
    const body = JSON.parse(init.body);
    const q = body.messages.at(-1).content.split("\nQ: ").pop().trim();
    const zh = /[㐀-鿿]/.test(q);
    const reply = canned.get(q) ?? { unsupported: true, reason: zh ? "（模擬模式）未有 DeepSeek 金鑰，只認得 eval.json 內的問題。" : "(mock mode) No DeepSeek key yet; only the questions in eval.json are known." };
    await new Promise((r) => setTimeout(r, 350));
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(reply) } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
}

// a stand-in for Cloudflare's Rate Limiting binding: 15 requests a minute per IP
const hits = new Map();
const RATE_LIMITER = {
  async limit({ key: k }) {
    const now = Date.now();
    const list = (hits.get(k) ?? []).filter((t) => now - t < 60_000);
    list.push(now);
    hits.set(k, list);
    return { success: list.length <= 15 };
  },
};

const worker = (await loadWorker()).default;
const env = { DEEPSEEK_API_KEY: key ?? "mock", RATE_LIMITER, ...(process.env.ALLOWED_ORIGINS ? { ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS } : {}) };

createServer(async (req, res) => {
  try {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
    headers.set("CF-Connecting-IP", req.socket.remoteAddress ?? "local");
    const request = new Request(`http://localhost:${PORT}${req.url}`, {
      method: req.method,
      headers,
      body: req.method === "GET" || req.method === "HEAD" || !chunks.length ? undefined : Buffer.concat(chunks),
    });
    const t0 = Date.now();
    const out = await worker.fetch(request, env);
    res.writeHead(out.status, Object.fromEntries(out.headers));
    res.end(Buffer.from(await out.arrayBuffer()));
    if (req.method === "POST") console.log(`${req.method} ${req.url} ${out.status} ${Date.now() - t0} ms`);
  } catch (e) {
    console.error("dev server error:", e?.message ?? e);
    res.writeHead(500, { "Content-Type": "application/json" });
    res.end('{"error":"dev"}');
  }
}).listen(PORT, () => console.log(`Ask the map worker on http://localhost:${PORT}/ask (${mock ? "mock mode: no DEEPSEEK_API_KEY in .env.local" : "DeepSeek key loaded"})`));
