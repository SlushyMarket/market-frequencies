/**
 * Small CoinGecko Pro API client for Market Frequencies. Server side only: the API key must never
 * reach the browser (and must never be committed; see .env.example).
 *
 * Endpoints (CoinGecko docs, December 2026):
 * - GET /coins/{id}/ohlc?vs_currency=usd&days=180&interval=daily   daily candles (paid plans)
 * - GET /coins/{id}?localization=false&tickers=false&market_data=false&community_data=false
 *       &developer_data=false&sparkline=false                       name, logo, Solana mint
 * - GET /onchain/networks/solana/tokens/{mint}?include=top_pools     Solana pool activity
 * Auth header: x-cg-pro-api-key. Base: https://pro-api.coingecko.com/api/v3
 */
import { normalizeDailyCandles } from "./candles.mjs";
import { parseOnchainToken } from "./onchain.mjs";
import { WRAPPED_SOL_MINT } from "./tokens.mjs";
export const PRO_BASE = "https://pro-api.coingecko.com/api/v3";
export class CoinGeckoError extends Error {
    status;
    constructor(message, status) {
        super(message);
        this.name = "CoinGeckoError";
        this.status = status;
    }
}
export function createClient(options) {
    const base = (options.base ?? PRO_BASE).replace(/\/+$/, "");
    const fetcher = options.fetcher ?? fetch;
    const retries = options.retries ?? 2;
    const timeoutMs = options.timeoutMs ?? 15_000;
    const sleep = options.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    if (!options.apiKey)
        throw new Error("COINGECKO_API_KEY is missing.");
    async function get(path, params) {
        const url = new URL(base + path);
        for (const [k, v] of Object.entries(params))
            url.searchParams.set(k, v);
        for (let attempt = 0;; attempt++) {
            const response = await fetcher(url, {
                headers: { accept: "application/json", "x-cg-pro-api-key": options.apiKey },
                signal: AbortSignal.timeout(timeoutMs),
            });
            if (response.ok)
                return response.json();
            const retryable = response.status === 429 || response.status >= 500;
            if (!retryable || attempt >= retries) {
                // The path is safe to show; the key is in a header and never in the message.
                throw new CoinGeckoError(`CoinGecko ${response.status} for ${path}`, response.status);
            }
            const after = Number(response.headers.get("retry-after"));
            await sleep(Number.isFinite(after) && after > 0 ? Math.min(after, 30) * 1000 : 1000 * 2 ** attempt);
        }
    }
    return {
        /** Daily candles, cleaned (see candles.ts). `days` must be one CoinGecko allows for daily. */
        async dailyCandles(id, now, days = 180) {
            const rows = await get(`/coins/${encodeURIComponent(id)}/ohlc`, { vs_currency: "usd", days: String(days), interval: "daily" });
            return normalizeDailyCandles(rows, now);
        },
        /** Name, logo and Solana mint. SOL itself has no SPL mint, so wrapped SOL is used. */
        async coinMeta(token) {
            const body = (await get(`/coins/${encodeURIComponent(token.id)}`, {
                localization: "false",
                tickers: "false",
                market_data: "false",
                community_data: "false",
                developer_data: "false",
                sparkline: "false",
            }));
            const platforms = (body.platforms ?? {});
            const image = (body.image ?? {});
            const mint = typeof platforms.solana === "string" && platforms.solana ? platforms.solana : null;
            return {
                id: token.id,
                symbol: typeof body.symbol === "string" ? body.symbol.toUpperCase() : token.symbol,
                name: typeof body.name === "string" ? body.name : token.name,
                logo: typeof image.small === "string" ? image.small : null,
                solanaMint: token.id === "solana" ? WRAPPED_SOL_MINT : mint,
            };
        },
        /** Solana DEX activity for a mint (liquidity, volume, buys and sells over the top pools). */
        async onchain(mint) {
            const body = await get(`/onchain/networks/solana/tokens/${encodeURIComponent(mint)}`, { include: "top_pools" });
            // SOL is the quote side of most pools: its top pools say nothing about SOL (see onchain.ts).
            return parseOnchainToken(body, mint, { countTrades: mint !== WRAPPED_SOL_MINT });
        },
    };
}
