/**
 * Compression reading for the Living Orbit on the Discovery Radar.
 *
 * It reads the last closed daily candle of the SOL Compression Sonar V14 indicator
 * (`calculate` in sonar-v14.js, the same engine that plays on the token chart) and turns it into
 * one of five levels, from Tight (0) to Expanded (4):
 *
 * - 0 Tight compression: compressed for 5 or more closed days in a row.
 * - 1 Compressing: compressed for 1 to 4 days.
 * - 2 Near its range: not compressed, and price is still close to the last released range, or
 *   no release has happened inside the candle window yet.
 * - 3 Expanding: released, price moving away from the released range.
 * - 4 Expanded: released, price far from the released range.
 *
 * The distance after a release is V14's own tracking position (0 to 1). The thresholds below are
 * a display choice for the orbit, not part of the V14 indicator.
 */
export const LEVEL_LABELS = ["Tight compression", "Compressing", "Near its range", "Expanding", "Expanded"];
export const TIGHT_DAYS = 5;
const MIN_BARS = 15;

const trailing = (bars, test) => {
    let n = 0;
    for (let i = bars.length - 1; i >= 0 && test(bars[i]); i--)
        n++;
    return n;
};

/**
 * @param bars V14 `calculate` output for a token's clean daily candles, oldest first.
 * @param trackingPosition V14 `trackingPosition(bar)` (0 at the released range, 1 far from it).
 * @param day The UTC day of the last bar (for display).
 */
export function compressionReading(bars, trackingPosition, day = null) {
    if (!Array.isArray(bars) || bars.length < MIN_BARS)
        return null;
    const last = bars[bars.length - 1];
    if (last.compressed) {
        const days = trailing(bars, (b) => b.compressed);
        const level = days >= TIGHT_DAYS ? 0 : 1;
        return { day, state: "compression", level, label: LEVEL_LABELS[level], compressedDays: days };
    }
    const daysOutside = trailing(bars, (b) => !b.compressed);
    if (!last.frozen) {
        return { day, state: "outside", level: 2, label: LEVEL_LABELS[2], daysOutside };
    }
    const position = Math.max(0, Math.min(1, trackingPosition(last)));
    const level = position < 1 / 3 ? 2 : position < 2 / 3 ? 3 : 4;
    return { day, state: "released", level, label: LEVEL_LABELS[level], daysSinceRelease: daysOutside, position: Math.round(position * 1000) / 1000 };
}

/** Clean daily candles ({ day, time, open, high, low, close }) to V14 rows [time, o, h, l, c]. */
export const toSonarRows = (candles) => candles.map((c) => [c.time, c.open, c.high, c.low, c.close]);
