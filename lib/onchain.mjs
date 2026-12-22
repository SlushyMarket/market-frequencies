/**
 * Solana onchain activity for one token, from CoinGecko's onchain endpoint
 * /onchain/networks/solana/tokens/{mint}?include=top_pools.
 *
 * CoinGecko facts this relies on (docs):
 * - data.attributes: price_usd, total_reserve_in_usd (liquidity across all the token's pools),
 *   volume_usd.h24, market_cap_usd (null for unverified tokens).
 * - Buy and sell counts are not on the token: they sit on each top pool in `included`, under
 *   attributes.transactions.{m5,m15,m30,h1,h6,h24}.{buys,sells,buyers,sellers}.
 *
 * - A pool's buys and sells count trades of its BASE token. When the token we follow is the
 *   pool's QUOTE token (SOL in almost every pool, or a token paired as quote), a "buy" in that pool
 *   is a sale of our token, so the counts are swapped for that pool. A pool where the token is on
 *   neither side, or the side is unknown, is left out of the buy and sell totals.
 *
 * Values arrive as strings; anything missing or non-numeric becomes null instead of 0, so the UI
 * and the briefings never present a guess as a number.
 */
const num = (value) => {
    if (typeof value === "number")
        return Number.isFinite(value) ? value : null;
    if (typeof value === "string" && value.trim() !== "") {
        const n = Number(value);
        return Number.isFinite(n) ? n : null;
    }
    return null;
};
const obj = (value) => value && typeof value === "object" && !Array.isArray(value) ? value : {};
function poolFrom(item, tokenId) {
    const p = obj(item);
    if (p.type !== "pool")
        return null;
    const a = obj(p.attributes);
    const h24 = obj(obj(a.transactions).h24);
    const rel = obj(p.relationships);
    const dex = obj(obj(rel.dex).data);
    const baseId = obj(obj(rel.base_token).data).id;
    const quoteId = obj(obj(rel.quote_token).data).id;
    const side = baseId === tokenId ? "base" : quoteId === tokenId ? "quote" : null;
    const buys = num(h24.buys);
    const sells = num(h24.sells);
    const buyers = num(h24.buyers);
    const sellers = num(h24.sellers);
    const flip = side === "quote";
    const buyRaw = num(obj(a.buy_volume_usd).h24);
    const sellRaw = num(obj(a.sell_volume_usd).h24);
    const buyUsd = buyRaw !== null && buyRaw >= 0 ? buyRaw : null;
    const sellUsd = sellRaw !== null && sellRaw >= 0 ? sellRaw : null;
    return {
        address: typeof a.address === "string" ? a.address : String(p.id ?? ""),
        name: typeof a.name === "string" ? a.name : "",
        dex: typeof dex.id === "string" ? dex.id : null,
        liquidityUsd: num(a.reserve_in_usd),
        volume24hUsd: num(obj(a.volume_usd).h24),
        buys24h: flip ? sells : buys,
        sells24h: flip ? buys : sells,
        buyers24h: flip ? sellers : buyers,
        sellers24h: flip ? buyers : sellers,
        buyVolume24hUsd: side === null ? null : flip ? sellUsd : buyUsd,
        sellVolume24hUsd: side === null ? null : flip ? buyUsd : sellUsd,
        side,
    };
}
/**
 * Parses the onchain token response. Returns null when the response is not a token.
 *
 * `countTrades: false` leaves buys, sells and buy share empty. Used for SOL: it is the quote side of
 * thousands of pools, and CoinGecko's top three can be small memecoin pools (on 8 December 2026
 * they were three MONERO / SOL pools), which say nothing about SOL itself. Liquidity and volume
 * cover all pools and are kept.
 */
export function parseOnchainToken(body, mint, options = {}) {
    const root = obj(body);
    const data = obj(root.data);
    if (data.type !== "token")
        return null;
    const a = obj(data.attributes);
    const tokenId = typeof data.id === "string" ? data.id : `solana_${mint}`;
    const topPools = (Array.isArray(root.included) ? root.included : [])
        .map((item) => poolFrom(item, tokenId))
        .filter((p) => p !== null);
    const countTrades = options.countTrades ?? true;
    const counted = countTrades ? topPools.filter((p) => p.side !== null && p.buys24h !== null && p.sells24h !== null) : [];
    const buys = counted.length ? counted.reduce((s, p) => s + p.buys24h, 0) : null;
    const sells = counted.length ? counted.reduce((s, p) => s + p.sells24h, 0) : null;
    const total = buys !== null && sells !== null ? buys + sells : 0;
    // Strict pair coverage; no trade-count substitution, no partial sum passed off as full coverage.
    const eligible = countTrades ? [...new Map(topPools.filter(p => p.side !== null && p.address).map(p => [p.address,p])).values()] : [];
    const observed = eligible.filter(p => p.buyVolume24hUsd !== null && p.sellVolume24hUsd !== null);
    const complete = eligible.length > 0 && observed.length === eligible.length;
    const buyVolume24hUsd = complete ? observed.reduce((s,p)=>s+p.buyVolume24hUsd,0) : null;
    const sellVolume24hUsd = complete ? observed.reduce((s,p)=>s+p.sellVolume24hUsd,0) : null;
    return {
        mint,
        priceUsd: num(a.price_usd),
        liquidityUsd: num(a.total_reserve_in_usd),
        volume24hUsd: num(obj(a.volume_usd).h24),
        buys24h: buys,
        sells24h: sells,
        buyShare24h: total > 0 ? buys / total : null,
        buyVolume24hUsd,
        sellVolume24hUsd,
        flowPools: observed.length,
        flowEligiblePools: eligible.length,
        topPools,
    };
}
