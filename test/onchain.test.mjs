import { test } from "node:test";
import assert from "node:assert/strict";
import { parseOnchainToken } from "../lib/onchain.mjs";
const pool = (addr, buys, sells, reserve, base = "solana_MINT", quote = "solana_So11111111111111111111111111111111111111112") => ({
    id: `solana_${addr}`,
    type: "pool",
    attributes: { address: addr, name: "TOKEN / SOL", reserve_in_usd: reserve, volume_usd: { h24: "1000.5" }, transactions: { h24: { buys, sells, buyers: 3, sellers: 2 } } },
    relationships: {
        dex: { data: { id: "raydium", type: "dex" } },
        base_token: { data: { id: base, type: "token" } },
        quote_token: { data: { id: quote, type: "token" } },
    },
});
test("reads price, liquidity and volume, and sums buys and sells over the top pools", () => {
    const body = {
        data: { id: "solana_MINT", type: "token", attributes: { price_usd: "1.29", total_reserve_in_usd: "5000000.25", volume_usd: { h24: "37000000" }, market_cap_usd: null } },
        included: [pool("A", 60, 40, "3000000"), pool("B", "15", "35", "2000000"), { type: "dex", id: "raydium" }],
    };
    const a = parseOnchainToken(body, "MINT");
    assert.equal(a.priceUsd, 1.29);
    assert.equal(a.liquidityUsd, 5000000.25);
    assert.equal(a.volume24hUsd, 37000000);
    assert.equal(a.buys24h, 75);
    assert.equal(a.sells24h, 75);
    assert.equal(a.buyShare24h, 0.5);
    assert.equal(a.topPools.length, 2);
    assert.equal(a.topPools[0].dex, "raydium");
    assert.equal(a.topPools[0].side, "base");
});
test("turns buys and sells around where the token is the quote side, and skips pools it is not in", () => {
    const SOL = "solana_So11111111111111111111111111111111111111112";
    const body = {
        data: { id: SOL, type: "token", attributes: { price_usd: "140" } },
        included: [
            pool("RAYSOL", 70, 30, "1000", "solana_RAY", SOL), // 70 RAY buys = 70 SOL sells
            pool("SOLUSDC", 40, 60, "2000", SOL, "solana_USDC"), // SOL is base here
            pool("OTHER", 5, 5, "10", "solana_A", "solana_B"),
        ],
    };
    const a = parseOnchainToken(body, "So11111111111111111111111111111111111111112");
    assert.deepEqual(a.topPools.map((p) => p.side), ["quote", "base", null]);
    assert.equal(a.buys24h, 30 + 40);
    assert.equal(a.sells24h, 70 + 60);
    assert.equal(a.buyShare24h, 70 / 200);
});
test("SOL keeps liquidity and volume but no buy share", () => {
    const SOL = "So11111111111111111111111111111111111111112";
    const body = {
        data: { id: `solana_${SOL}`, type: "token", attributes: { total_reserve_in_usd: "16000000000", volume_usd: { h24: "2240000000" } } },
        included: [pool("MONEROSOL", 1516, 130, "500000", "solana_MONERO", `solana_${SOL}`)],
    };
    const a = parseOnchainToken(body, SOL, { countTrades: false });
    assert.equal(a.liquidityUsd, 16000000000);
    assert.equal(a.volume24hUsd, 2240000000);
    assert.equal(a.buys24h, null);
    assert.equal(a.buyShare24h, null);
    assert.equal(a.topPools.length, 1);
});
test("missing values stay null, never zero", () => {
    const a = parseOnchainToken({ data: { type: "token", attributes: { price_usd: "", volume_usd: {} } }, included: [pool("X", 1, 1, "1", "solana_?", "solana_??")] }, "M");
    assert.equal(a.priceUsd, null);
    assert.equal(a.volume24hUsd, null);
    assert.equal(a.buys24h, null);
    assert.equal(a.buyShare24h, null);
    assert.equal(parseOnchainToken({ errors: [{ status: "404" }] }, "M"), null);
});
