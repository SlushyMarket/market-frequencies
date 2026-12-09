import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const handler = createRequire(import.meta.url)("../api/candles.js");

function call(query) {
  return new Promise((resolve) => {
    const res = {
      statusCode: 200,
      headers: {},
      setHeader(k, v) { this.headers[k] = v; },
      status(code) { this.statusCode = code; return this; },
      json(body) { resolve({ status: this.statusCode, body, headers: this.headers }); return this; },
      end() { resolve({ status: this.statusCode }); },
    };
    handler({ method: "GET", query }, res);
  });
}

test("daily candles ask CoinGecko for 180 daily candles and return only closed days", async (t) => {
  process.env.COINGECKO_API_KEY = "test-key";
  const urls = [];
  const day = 86_400_000;
  const end = Math.floor(Date.now() / day) * day; // today 00:00 UTC
  t.mock.method(globalThis, "fetch", async (url, init) => {
    urls.push(String(url));
    assert.equal(new Headers(init.headers).get("x-cg-pro-api-key"), "test-key");
    const rows = [];
    for (let i = 179; i >= 0; i--) rows.push([end - i * day, 1, 1.2, 0.9, 1.1]);
    rows.push([end + 3_600_000, 1.1, 1.2, 1, 1.15]); // today's candle, still open
    return new Response(JSON.stringify(rows), { status: 200 });
  });
  const r = await call({ id: "raydium", tf: "1d" });
  assert.equal(r.status, 200);
  assert.ok(urls[0].includes("/coins/raydium/ohlc?vs_currency=usd&days=180&interval=daily"));
  assert.equal(r.body.candles.length, 180);
  assert.equal(r.body.notes.droppedOpenDay, true);
  assert.deepEqual(r.body.notes.gaps, []);
  assert.equal(r.body.source, "CoinGecko");
});

test("rejects unknown assets and never leaks the key on provider errors", async (t) => {
  process.env.COINGECKO_API_KEY = "test-key";
  assert.equal((await call({ id: "not-a-coin", tf: "1d" })).status, 400);
  t.mock.method(globalThis, "fetch", async () => new Response("{}", { status: 429 }));
  const r = await call({ id: "bonk", tf: "1d" });
  assert.equal(r.status, 502);
  assert.ok(!JSON.stringify(r.body).includes("test-key"));
});
