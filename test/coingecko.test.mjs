import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient, CoinGeckoError } from "../lib/coingecko.mjs";
import { buildSnapshot } from "../lib/snapshot.mjs";
import { BASELINE } from "../lib/tokens.mjs";
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
test("sends the key in a header, retries a 429 and never puts the key in errors", async () => {
    const calls = [];
    const answers = [json({}, 429, { "retry-after": "1" }), json([[Date.parse("2026-12-05T00:00:00Z"), 1, 2, 0.5, 1.5]])];
    const waits = [];
    const client = createClient({
        apiKey: "secret-key",
        fetcher: async (input, init) => {
            calls.push({ url: String(input), key: new Headers(init?.headers).get("x-cg-pro-api-key") });
            return answers.shift();
        },
        sleep: async (ms) => void waits.push(ms),
    });
    const r = await client.dailyCandles("raydium", Date.parse("2026-12-06T00:00:00Z"));
    assert.equal(calls.length, 2);
    assert.equal(waits[0], 1000);
    assert.ok(calls[0].url.includes("/coins/raydium/ohlc?vs_currency=usd&days=180&interval=daily"));
    assert.ok(!calls[0].url.includes("secret-key"));
    assert.equal(calls[0].key, "secret-key");
    assert.deepEqual(r.candles.map((c) => c.day), ["2026-12-04"]);
    const failing = createClient({ apiKey: "secret-key", retries: 0, fetcher: async () => json({ status: { error_code: 401 } }, 401) });
    await assert.rejects(failing.coinMeta(BASELINE), (e) => e instanceof CoinGeckoError && e.status === 401 && !e.message.includes("secret-key"));
});
test("coin meta reads the logo and the Solana mint; SOL uses wrapped SOL", async () => {
    const client = createClient({
        apiKey: "k",
        fetcher: async (input) => String(input).includes("/coins/solana?")
            ? json({ symbol: "sol", name: "Solana", image: { small: "https://img/sol.png" }, platforms: { "": "" } })
            : json({ symbol: "ray", name: "Raydium", image: { small: "https://img/ray.png" }, platforms: { solana: "RAYMINT" } }),
    });
    assert.equal((await client.coinMeta(BASELINE)).solanaMint, "So11111111111111111111111111111111111111112");
    const ray = await client.coinMeta({ id: "raydium", symbol: "RAY", name: "Raydium" });
    assert.deepEqual(ray, { id: "raydium", symbol: "RAY", name: "Raydium", logo: "https://img/ray.png", solanaMint: "RAYMINT" });
});
test("a failing token keeps its error and does not blank the radar", async () => {
    const day0 = Date.parse("2026-10-01T00:00:00Z");
    const ohlc = (drift) => Array.from({ length: 60 }, (_, i) => [day0 + (i + 1) * 86_400_000, 1, 1.1 + drift, 0.9, 1 + (i % 2 ? drift : 0)]);
    const client = createClient({
        apiKey: "k",
        retries: 0,
        fetcher: async (input) => {
            const url = String(input);
            if (url.includes("/coins/bonk"))
                return json({}, 500);
            if (url.includes("/ohlc"))
                return json(ohlc(url.includes("solana") ? 0.01 : 0.03));
            if (url.includes("/onchain/"))
                return json({ data: { type: "token", attributes: { price_usd: "1" } }, included: [] });
            return json({ symbol: "x", name: "X", image: {}, platforms: { solana: "MINT" } });
        },
    });
    const tokens = [{ id: "raydium", symbol: "RAY", name: "Raydium" }, { id: "bonk", symbol: "BONK", name: "Bonk" }];
    const s = await buildSnapshot(client, Date.parse("2026-12-01T00:00:00Z"), { tokens });
    assert.equal(s.attribution, "Data provided by CoinGecko");
    assert.equal(s.tokens.length, 2);
    const [ray, bonk] = s.tokens;
    assert.ok(ray.candles.length > 50);
    assert.equal(ray.performance.length, 3); // 1, 7 and 30 days; 90 needs more history
    assert.ok(ray.unusual !== null);
    assert.equal(ray.onchain?.priceUsd, 1);
    assert.equal(bonk.candles.length, 0);
    assert.ok(bonk.errors.some((e) => e.startsWith("candles: CoinGecko 500")));
});
