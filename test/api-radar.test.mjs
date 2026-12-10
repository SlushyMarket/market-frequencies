import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const handler = createRequire(import.meta.url)("../api/radar.js");

function call() {
  return new Promise((resolve) => {
    const res = {
      statusCode: 200,
      headers: {},
      setHeader(k, v) { this.headers[k] = v; },
      status(code) { this.statusCode = code; return this; },
      json(body) { resolve({ status: this.statusCode, body, headers: this.headers }); return this; },
      end() { resolve({ status: this.statusCode }); },
    };
    handler({ method: "GET", query: {} }, res);
  });
}

const DAY = 86_400_000;

// A fake CoinGecko: 180 closed daily candles per coin, meta with a Solana mint, and one pool each.
function fakeCoinGecko(urls) {
  const end = Math.floor(Date.now() / DAY) * DAY;
  return async (url) => {
    const u = new URL(String(url));
    urls.push(u.pathname);
    const ohlc = u.pathname.match(/\/coins\/([^/]+)\/ohlc$/);
    if (ohlc) {
      const seed = ohlc[1].length;
      const rows = [];
      for (let i = 179; i >= 0; i--) {
        const close = 10 + seed + Math.sin((i + seed) / 3);
        rows.push([end - i * DAY, close, close * 1.02, close * 0.98, close]);
      }
      return new Response(JSON.stringify(rows), { status: 200 });
    }
    const coin = u.pathname.match(/\/coins\/([^/]+)$/);
    if (coin) {
      return new Response(JSON.stringify({ symbol: coin[1].slice(0, 3), name: coin[1], image: { small: `https://example.com/${coin[1]}.png` }, platforms: { solana: `mint-${coin[1]}` } }), { status: 200 });
    }
    const onchain = u.pathname.match(/\/onchain\/networks\/solana\/tokens\/([^/]+)$/);
    if (onchain) {
      const id = `solana_${onchain[1]}`;
      return new Response(JSON.stringify({
        data: { id, type: "token", attributes: { price_usd: "1", total_reserve_in_usd: "500000", volume_usd: { h24: "250000" } } },
        included: [{
          id: "solana_pool1", type: "pool",
          attributes: { address: "pool1", name: "X / SOL", reserve_in_usd: "400000", volume_usd: { h24: "200000" }, transactions: { h24: { buys: 60, sells: 40, buyers: 30, sellers: 20 } } },
          relationships: { base_token: { data: { id } }, quote_token: { data: { id: "solana_So11111111111111111111111111111111111111112" } }, dex: { data: { id: "raydium" } } },
        }],
      }), { status: 200 });
    }
    return new Response("{}", { status: 404 });
  };
}

test("builds every radar lens on the server and caches the answer", async (t) => {
  handler.reset();
  process.env.COINGECKO_API_KEY = "test-key";
  const urls = [];
  t.mock.method(globalThis, "fetch", fakeCoinGecko(urls));

  const r = await call();
  assert.equal(r.status, 200);
  assert.equal(r.body.source, "CoinGecko");
  assert.equal(r.body.attribution, "Data provided by CoinGecko");
  assert.equal(r.body.baseline.symbol, "SOL");
  assert.equal(r.body.tokens.length, 9);
  const ray = r.body.tokens.find((x) => x.symbol === "RAY");
  assert.equal(ray.candleCount, 180);
  assert.ok(Number.isFinite(ray.unusual.sigma));
  assert.deepEqual(ray.performance.map((p) => p.window), [1, 7, 30, 90]);
  assert.ok(Math.abs(ray.volatility.dayRangePct - 4) < 0.01);
  assert.equal(ray.onchain.buyShare24h, 0.6);
  assert.equal(ray.logo, "https://example.com/raydium.png");
  // SOL keeps 24h volume only: no buy share and no summed liquidity (see api/radar.js).
  assert.equal(r.body.baseline.onchain.buyShare24h, null);
  assert.equal(r.body.baseline.onchain.liquidityUsd, null);
  // Compression reading from the V14 engine on the same daily candles.
  for (const t of [r.body.baseline, ...r.body.tokens]) {
    assert.ok(t.compression, t.symbol + " has a compression reading");
    assert.ok(t.compression.level >= 0 && t.compression.level <= 4);
    assert.equal(t.compression.day, t.lastDay);
  }
  assert.equal(r.body.baseline.onchain.volume24hUsd, 250000);
  assert.equal(ray.onchain.liquidityUsd, 500000);
  assert.ok(!("candles" in ray), "candles stay on the server");
  assert.ok(r.headers["Cache-Control"].includes("s-maxage=900"));
  assert.equal(urls.length, 30);

  const again = await call();
  assert.equal(again.status, 200);
  assert.equal(urls.length, 30, "second call is served from the cache");
});

test("returns 503 without a key and 502 without leaking it when CoinGecko fails", async (t) => {
  handler.reset();
  delete process.env.COINGECKO_API_KEY;
  assert.equal((await call()).status, 503);

  handler.reset();
  process.env.COINGECKO_API_KEY = "test-key";
  t.mock.method(globalThis, "fetch", async () => new Response("{}", { status: 429 }));
  const r = await call();
  assert.equal(r.status, 502);
  assert.ok(!JSON.stringify(r.body).includes("test-key"));
});
