/**
 * Daily candles from CoinGecko's /coins/{id}/ohlc?interval=daily, cleaned so the chart never shows
 * a broken or half-finished day.
 *
 * CoinGecko facts this relies on (docs, December 2026):
 * - Each row is [timestamp, open, high, low, close]; the timestamp is the candle's CLOSE time in ms.
 * - The last completed UTC day is available after 00:35 UTC the next day, and values may be
 *   revised for up to 2 days.
 *
 * So the rules are: sort, drop duplicates (keep the last copy, the most revised), drop rows with
 * impossible prices, drop the day that has not closed yet, and report gaps instead of inventing
 * candles for them.
 */
const DAY_MS = 86_400_000;
const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);
/**
 * The UTC day a daily candle covers. A candle closing at 00:00 UTC on the 5th covers the 4th; a
 * close time inside a day (CoinGecko sometimes stamps the latest candle with "now") covers that day.
 */
export function candleDay(closeTime) {
    const midnight = closeTime % DAY_MS === 0;
    return utcDay(midnight ? closeTime - DAY_MS : closeTime);
}
function validRow(row) {
    if (!Array.isArray(row) || row.length < 5)
        return false;
    const [t, o, h, l, c] = row;
    if (![t, o, h, l, c].every((v) => typeof v === "number" && Number.isFinite(v)))
        return false;
    if (o <= 0 || h <= 0 || l <= 0 || c <= 0)
        return false;
    return h >= Math.max(o, c, l) && l <= Math.min(o, c, h);
}
/**
 * Cleans raw OHLC rows. `now` is the current time in ms; a candle is complete when its day has
 * ended (its close time is at or before the next UTC midnight and that midnight has passed).
 */
export function normalizeDailyCandles(rows, now) {
    const list = Array.isArray(rows) ? rows : [];
    let dropped = 0;
    const byDay = new Map();
    let duplicates = 0;
    for (const row of list) {
        if (!validRow(row)) {
            dropped += 1;
            continue;
        }
        const [time, open, high, low, close] = row;
        const day = candleDay(time);
        if (byDay.has(day))
            duplicates += 1;
        byDay.set(day, { day, time, open, high, low, close });
    }
    const candles = [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day));
    let droppedOpenDay = false;
    const last = candles.at(-1);
    if (last) {
        const dayEnd = Date.parse(`${last.day}T00:00:00Z`) + DAY_MS;
        if (now < dayEnd) {
            candles.pop();
            droppedOpenDay = true;
        }
    }
    const gaps = [];
    for (let i = 1; i < candles.length; i++) {
        let t = Date.parse(`${candles[i - 1].day}T00:00:00Z`) + DAY_MS;
        const end = Date.parse(`${candles[i].day}T00:00:00Z`);
        while (t < end) {
            gaps.push(utcDay(t));
            t += DAY_MS;
        }
    }
    return { candles, dropped, duplicates, droppedOpenDay, gaps };
}
/** Closes keyed by day, for lining two coins up on the same days. */
export function closesByDay(candles) {
    return new Map(candles.map((c) => [c.day, c.close]));
}
