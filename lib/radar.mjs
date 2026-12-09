/**
 * Discovery Radar math. Pure functions on cleaned daily candles; no network, no clock.
 *
 * Every lens compares a token with SOL on the same UTC days. Definitions (provisional until Slushy
 * approves them, and written so a beginner can follow the briefing):
 *
 * - Performance vs SOL: the token's % change over a window minus SOL's % change over the same
 *   window, in percentage points. "+3.0" means the token gained 3 points more than SOL.
 * - Unusual Behavior: how far the latest day's move relative to SOL sits from the token's usual
 *   relative moves, in standard deviations (sigma) of the previous `lookback` days.
 * - Volatility: the latest day's high to low range as % of its close, how that compares with the
 *   ranges of the previous `lookback` days (sigma), and the standard deviation of daily % moves.
 *
 * Nothing here is a signal or a recommendation: the radar describes what already happened.
 */
import { closesByDay } from "./candles.mjs";
/** |sigma| at or above this is described as outside the usual range. Provisional. */
export const UNUSUAL_SIGMA = 1.5;
export const DEFAULT_LOOKBACK = 30;
/** Fewer prior days than this and the radar says it does not have enough history. */
export const MIN_SAMPLES = 20;
const pct = (from, to) => (to / from - 1) * 100;
function mean(values) {
    return values.reduce((s, v) => s + v, 0) / values.length;
}
/** Sample standard deviation (n minus 1). */
function stdev(values) {
    if (values.length < 2)
        return 0;
    const m = mean(values);
    return Math.sqrt(values.reduce((s, v) => s + (v - m) ** 2, 0) / (values.length - 1));
}
/** Days both coins have, oldest first. */
export function sharedDays(token, sol) {
    const solDays = new Set(sol.map((c) => c.day));
    return token.map((c) => c.day).filter((d) => solDays.has(d));
}
/** Daily % moves of token and SOL on consecutive shared days (a gap breaks the pair). */
export function dailyMoves(token, sol) {
    const t = closesByDay(token);
    const s = closesByDay(sol);
    const days = sharedDays(token, sol);
    const out = [];
    for (let i = 1; i < days.length; i++) {
        const prev = days[i - 1];
        const day = days[i];
        if (Date.parse(`${day}T00:00:00Z`) - Date.parse(`${prev}T00:00:00Z`) !== 86_400_000)
            continue;
        out.push({ day, tokenPct: pct(t.get(prev), t.get(day)), solPct: pct(s.get(prev), s.get(day)) });
    }
    return out;
}
export function performanceVsSol(token, sol, window) {
    const days = sharedDays(token, sol);
    if (days.length <= window)
        return null;
    const toDay = days.at(-1);
    const fromDay = days[days.length - 1 - window];
    // The window must be calendar days; with a gap inside it the comparison is not like for like.
    if ((Date.parse(`${toDay}T00:00:00Z`) - Date.parse(`${fromDay}T00:00:00Z`)) / 86_400_000 !== window)
        return null;
    const t = closesByDay(token);
    const s = closesByDay(sol);
    const tokenChangePct = pct(t.get(fromDay), t.get(toDay));
    const solChangePct = pct(s.get(fromDay), s.get(toDay));
    return { window, tokenChangePct, solChangePct, vsSolPts: tokenChangePct - solChangePct, fromDay, toDay };
}
export function unusualBehavior(token, sol, lookback = DEFAULT_LOOKBACK) {
    const moves = dailyMoves(token, sol).map((m) => ({ day: m.day, rel: m.tokenPct - m.solPct }));
    if (moves.length < MIN_SAMPLES + 1)
        return null;
    const latest = moves.at(-1);
    const prior = moves.slice(-1 - lookback, -1).map((m) => m.rel);
    if (prior.length < MIN_SAMPLES)
        return null;
    const meanPts = mean(prior);
    const stdevPts = stdev(prior);
    if (stdevPts === 0)
        return null;
    const sigma = (latest.rel - meanPts) / stdevPts;
    const label = sigma >= UNUSUAL_SIGMA ? "above usual range" : sigma <= -UNUSUAL_SIGMA ? "below usual range" : "within usual range";
    return { latestRelativePts: latest.rel, meanPts, stdevPts, sigma, label, day: latest.day, samples: prior.length };
}
export function volatility(token, lookback = DEFAULT_LOOKBACK) {
    const last = token.at(-1);
    if (!last)
        return null;
    const moves = [];
    for (let i = Math.max(1, token.length - lookback); i < token.length; i++) {
        const gap = Date.parse(`${token[i].day}T00:00:00Z`) - Date.parse(`${token[i - 1].day}T00:00:00Z`);
        if (gap === 86_400_000)
            moves.push(pct(token[i - 1].close, token[i].close));
    }
    if (moves.length < MIN_SAMPLES)
        return null;
    // The latest day's high to low range against the ranges of the previous `lookback` days.
    const range = (c) => ((c.high - c.low) / c.close) * 100;
    const priorRanges = token.slice(-1 - lookback, -1).map(range);
    const typicalRangePct = mean(priorRanges);
    const rangeStdev = stdev(priorRanges);
    const dayRangePct = range(last);
    return {
        day: last.day,
        dayRangePct,
        high: last.high,
        low: last.low,
        dailyStdevPct: stdev(moves),
        typicalRangePct,
        /** How unusual the latest range is, in standard deviations of the previous ranges; null if they barely vary. */
        rangeSigma: rangeStdev > 1e-9 ? (dayRangePct - typicalRangePct) / rangeStdev : null,
        samples: moves.length,
    };
}
