import { test } from "node:test";
import assert from "node:assert/strict";
import { dailyMoves, performanceVsSol, unusualBehavior, volatility, MIN_SAMPLES } from "../lib/radar.mjs";
/** Candles from a list of closes, one per day from 1 Nov 2026; high and low 1% around the close. */
function series(closes, start = "2026-11-01") {
    const t0 = Date.parse(`${start}T00:00:00Z`);
    return closes.map((close, i) => {
        const day = new Date(t0 + i * 86_400_000).toISOString().slice(0, 10);
        return { day, time: t0 + (i + 1) * 86_400_000, open: close, high: close * 1.01, low: close * 0.99, close };
    });
}
test("performance vs SOL is the difference of % changes over the same days", () => {
    const sol = series([100, 101, 102, 103, 104, 105, 106, 110]);
    const tok = series([10, 10, 10, 10, 10, 10, 10, 11.5]);
    const p1 = performanceVsSol(tok, sol, 1);
    assert.equal(p1.fromDay, "2026-11-07");
    assert.ok(Math.abs(p1.tokenChangePct - 15) < 1e-9);
    assert.ok(Math.abs(p1.solChangePct - (110 / 106 - 1) * 100) < 1e-9);
    assert.ok(Math.abs(p1.vsSolPts - (15 - (110 / 106 - 1) * 100)) < 1e-9);
    const p7 = performanceVsSol(tok, sol, 7);
    assert.ok(Math.abs(p7.vsSolPts - (15 - 10)) < 1e-9);
    assert.equal(performanceVsSol(tok, sol, 30), null);
});
test("a gap inside the window makes the comparison unavailable", () => {
    const sol = series([100, 101, 102, 103]);
    const tok = series([10, 11, 12, 13]).filter((c) => c.day !== "2026-11-02");
    assert.equal(performanceVsSol(tok, sol, 1).fromDay, "2026-11-03");
    assert.equal(performanceVsSol(tok.slice(0, 2), sol, 1), null); // 1 to 3 Nov is two days, not one
    assert.equal(dailyMoves(tok, sol).length, 1);
});
test("unusual behavior: sigma of the latest relative move against the previous days", () => {
    // Relative moves alternate +1 and -1 points, then the last day is -5 points.
    const n = 32;
    const sol = series(Array.from({ length: n }, () => 100));
    const closes = [100];
    for (let i = 1; i < n; i++)
        closes.push(closes[i - 1] * (i === n - 1 ? 0.95 : i % 2 ? 1.01 : 0.99));
    const u = unusualBehavior(series(closes), sol);
    assert.equal(u.samples, 30);
    assert.ok(Math.abs(u.latestRelativePts - -5) < 1e-9);
    assert.ok(u.sigma < -4, `sigma ${u.sigma}`);
    assert.equal(u.label, "below usual range");
});
test("not enough history means no reading instead of a made up one", () => {
    const sol = series(Array.from({ length: MIN_SAMPLES }, (_, i) => 100 + i));
    const tok = series(Array.from({ length: MIN_SAMPLES }, (_, i) => 10 + (i % 3)));
    assert.equal(unusualBehavior(tok, sol), null);
    assert.equal(volatility(tok), null);
});
test("volatility: latest day range and spread of daily moves", () => {
    const closes = Array.from({ length: 31 }, (_, i) => 100 * (i % 2 ? 1.02 : 1));
    const v = volatility(series(closes));
    assert.ok(Math.abs(v.dayRangePct - 2) < 1e-9);
    assert.equal(v.samples, 30);
    assert.ok(v.dailyStdevPct > 1.9 && v.dailyStdevPct < 2.1);
    // Every day has the same 2% range, so the latest range is typical and cannot be standardised.
    assert.ok(Math.abs(v.typicalRangePct - 2) < 1e-9);
    assert.equal(v.rangeSigma, null);
});

test("volatility: a wide latest range stands out against the usual range", () => {
    const candles = series(Array.from({ length: 31 }, (_, i) => 100 * (i % 2 ? 1.02 : 1))).map((c, i) => ({ ...c, high: c.close * (1.01 + (i % 3) * 0.002), low: c.close * (0.99 - (i % 3) * 0.002) }));
    const last = candles.at(-1);
    candles[candles.length - 1] = { ...last, high: last.close * 1.06, low: last.close * 0.94 };
    const v = volatility(candles);
    assert.ok(Math.abs(v.dayRangePct - 12) < 1e-9);
    assert.ok(v.rangeSigma > 5, `rangeSigma ${v.rangeSigma}`);
});
