import { test } from "node:test";
import assert from "node:assert/strict";
import { candleDay, normalizeDailyCandles } from "../lib/candles.mjs";
const D = (day) => Date.parse(`${day}T00:00:00Z`);
const row = (closeDay, o, h, l, c) => [D(closeDay), o, h, l, c];
test("a candle closing at midnight covers the previous UTC day", () => {
    assert.equal(candleDay(D("2026-12-05")), "2026-12-04");
    assert.equal(candleDay(D("2026-12-05") + 3_600_000), "2026-12-05");
});
test("sorts, keeps the latest duplicate, drops bad rows and the day that has not closed", () => {
    const rows = [
        row("2026-12-04", 10, 12, 9, 11),
        row("2026-12-03", 9, 11, 8, 10),
        row("2026-12-04", 10, 12.5, 9, 11.5), // revised copy of 3 Dec wins
        [D("2026-12-02"), 9, 8, 10, 9], // high below low
        ["x", 1, 1, 1, 1],
        [D("2026-12-06") - 3_600_000, 11, 12, 10, 11.2], // 5 Dec, still open at "now"
    ];
    const r = normalizeDailyCandles(rows, D("2026-12-05") + 7_200_000);
    assert.deepEqual(r.candles.map((c) => [c.day, c.close]), [["2026-12-02", 10], ["2026-12-03", 11.5]]);
    assert.equal(r.dropped, 2);
    assert.equal(r.duplicates, 1);
    assert.equal(r.droppedOpenDay, true);
    assert.deepEqual(r.gaps, []);
});
test("keeps the last day once it has closed and reports gaps instead of filling them", () => {
    const rows = [row("2026-12-02", 1, 2, 1, 1.5), row("2026-12-05", 1.5, 2, 1, 1.8)];
    const r = normalizeDailyCandles(rows, D("2026-12-05") + 1);
    assert.deepEqual(r.candles.map((c) => c.day), ["2026-12-01", "2026-12-04"]);
    assert.equal(r.droppedOpenDay, false);
    assert.deepEqual(r.gaps, ["2026-12-02", "2026-12-03"]);
});
test("survives a non-array answer", () => {
    assert.deepEqual(normalizeDailyCandles({ error: "x" }, 0).candles, []);
});
