/**
 * Trading volume for the Chart Labs volume pane, from CoinGecko /coins/{id}/market_chart
 * (`total_volumes`, USD, all exchanges CoinGecko tracks).
 *
 * CoinGecko facts this relies on (docs, December 2026):
 * - Every `total_volumes` point is the 24 hour trading volume up to that timestamp.
 * - With interval=daily the points sit at 00:00 UTC, so the point at 00:00 UTC on the 5th is the
 *   volume of the 4th. Our daily candles are stamped with their close time, also 00:00 UTC of the
 *   next day, so the two timestamps match exactly. The last point is "now" and is ignored.
 * - From 2 to 90 days the points are hourly. There is no volume per 4 hour or 1 hour candle, so
 *   intraday charts show the rolling 24 hour volume at each candle's close instead, and say so.
 *
 * Nothing is filled in: a candle without a matching point gets null.
 */
export const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

/** Volume kind shown for each timeframe. */
export const volumeKind = (tf) => (tf === "1d" ? "daily" : "rolling24h");

function validPoints(totalVolumes) {
  if (!Array.isArray(totalVolumes)) return [];
  return totalVolumes
    .filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) && p[1] >= 0)
    .sort((a, b) => a[0] - b[0]);
}

/**
 * @param candles rows [closeTime, open, high, low, close], oldest first.
 * @param totalVolumes CoinGecko `total_volumes` rows [time, usd].
 * @param tf "1d", "4h" or "1h".
 * @returns USD volume per candle (null when no matching point).
 */
export function alignVolumes(candles, totalVolumes, tf) {
  const points = validPoints(totalVolumes);
  if (!Array.isArray(candles)) return [];
  if (tf === "1d") {
    const byMidnight = new Map(points.filter((p) => p[0] % DAY_MS === 0).map((p) => [p[0], p[1]]));
    return candles.map((c) => (byMidnight.has(c[0]) ? byMidnight.get(c[0]) : null));
  }
  // Intraday: the hourly point nearest to the candle close, within 30 minutes.
  const times = points.map((p) => p[0]);
  return candles.map((c) => {
    const t = c[0];
    let lo = 0, hi = times.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (times[mid] < t) lo = mid + 1;
      else hi = mid;
    }
    let best = null, bestGap = Infinity;
    for (const i of [lo - 1, lo]) {
      if (i < 0 || i >= points.length) continue;
      const gap = Math.abs(points[i][0] - t);
      if (gap < bestGap) { bestGap = gap; best = points[i][1]; }
    }
    return bestGap <= HOUR_MS / 2 ? best : null;
  });
}

/** market_chart query for the candles of each timeframe. */
export function marketChartQuery(tf) {
  if (tf === "1d") return { days: "181", interval: "daily" };
  return { days: tf === "1h" ? "7" : "30" };
}
