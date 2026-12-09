/**
 * One radar snapshot: everything the Discovery Radar, the token view and the briefings need, built
 * in one pass and cached by the app (once an hour is plenty: daily candles change once a day and
 * onchain activity is a 24 hour window).
 *
 * Call budget per snapshot: 10 candle calls + 10 meta calls + 10 onchain calls = 30. Meta (name,
 * logo, mint) rarely changes, so the app can cache it for a day and spend about 20 calls per hour.
 *
 * A token that fails is kept with its error instead of failing the whole radar, so one bad answer
 * never blanks the screen.
 */
import { performanceVsSol, unusualBehavior, volatility } from "./radar.mjs";
import { BASELINE, TOKENS } from "./tokens.mjs";
export const WINDOWS = [1, 7, 30, 90];
const message = (error) => (error instanceof Error ? error.message : "unknown error");
async function settle(work, errors, what) {
    try {
        return await work;
    }
    catch (error) {
        errors.push(`${what}: ${message(error)}`);
        return null;
    }
}
async function loadToken(client, token, now, meta) {
    const errors = [];
    const [report, coinMeta] = await Promise.all([
        settle(client.dailyCandles(token.id, now), errors, "candles"),
        meta ? Promise.resolve(meta) : settle(client.coinMeta(token), errors, "meta"),
    ]);
    const onchain = coinMeta?.solanaMint ? await settle(client.onchain(coinMeta.solanaMint), errors, "onchain") : null;
    if (coinMeta && !coinMeta.solanaMint)
        errors.push("onchain: CoinGecko lists no Solana mint for this coin");
    return { token, meta: coinMeta, report, onchain, errors };
}
export async function buildSnapshot(client, now, options = {}) {
    const list = options.tokens ?? TOKENS;
    const loaded = await Promise.all([BASELINE, ...list].map((t) => loadToken(client, t, now, options.cachedMeta?.get(t.id))));
    const [base, ...rest] = loaded;
    const solCandles = base.report?.candles ?? [];
    const toSnapshot = (l, isBaseline) => {
        const candles = l.report?.candles ?? [];
        const { candles: _drop, ...candleNotes } = l.report ?? { candles: [], dropped: 0, duplicates: 0, droppedOpenDay: false, gaps: [] };
        const compare = !isBaseline && solCandles.length > 0;
        return {
            token: l.token,
            meta: l.meta,
            candles,
            candleNotes,
            performance: compare ? WINDOWS.map((w) => performanceVsSol(candles, solCandles, w)).filter((p) => p !== null) : [],
            unusual: compare ? unusualBehavior(candles, solCandles) : null,
            volatility: volatility(candles),
            onchain: l.onchain,
            errors: l.errors,
        };
    };
    return {
        builtAt: new Date(now).toISOString(),
        asOfDay: solCandles.at(-1)?.day ?? null,
        baseline: toSnapshot(base, true),
        tokens: rest.map((l) => toSnapshot(l, false)),
        attribution: "Data provided by CoinGecko",
    };
}
