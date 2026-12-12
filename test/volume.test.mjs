import { test } from "node:test";
import assert from "node:assert/strict";
import { alignVolumes, marketChartQuery, volumeKind, DAY_MS } from "../lib/volume.mjs";

const H = 3_600_000;
const day = (n) => Date.UTC(2026, 11, n);

test("daily candles take the 00:00 UTC point at their close time", () => {
  // Candles closing at 00:00 UTC on the 5th, 6th and 7th cover the 4th, 5th and 6th.
  const candles = [[day(5), 1, 1, 1, 1], [day(6), 1, 1, 1, 1], [day(7), 1, 1, 1, 1]];
  const totalVolumes = [[day(4), 90], [day(5), 100], [day(6), 200], [day(7), 300], [day(7) + 5 * H, 999]];
  assert.deepEqual(alignVolumes(candles, totalVolumes, "1d"), [100, 200, 300]);
});

test("a daily candle without its midnight point gets null, never a neighbour's value", () => {
  const candles = [[day(5), 1, 1, 1, 1], [day(6), 1, 1, 1, 1]];
  assert.deepEqual(alignVolumes(candles, [[day(5), 100], [day(6) + 60_000, 200]], "1d"), [100, null]);
});

test("intraday candles take the nearest hourly point within 30 minutes", () => {
  const t0 = day(10);
  const candles = [[t0, 1, 1, 1, 1], [t0 + 4 * H, 1, 1, 1, 1], [t0 + 8 * H, 1, 1, 1, 1]];
  const totalVolumes = [[t0 - 2 * 60_000, 10], [t0 + 4 * H + 25 * 60_000, 20], [t0 + 8 * H + 45 * 60_000, 30]];
  assert.deepEqual(alignVolumes(candles, totalVolumes, "4h"), [10, 20, null]);
});

test("bad points are ignored and order does not matter", () => {
  const candles = [[day(5), 1, 1, 1, 1]];
  assert.deepEqual(alignVolumes(candles, [[day(5), -1], ["x", 5], null, [day(5), NaN]], "1d"), [null]);
  assert.deepEqual(alignVolumes(candles, [[day(6), 7], [day(5), 3]], "1d"), [3]);
  assert.deepEqual(alignVolumes(candles, undefined, "1d"), [null]);
  assert.deepEqual(alignVolumes(null, [], "1d"), []);
});

test("query and kind per timeframe", () => {
  assert.deepEqual(marketChartQuery("1d"), { days: "181", interval: "daily" });
  assert.deepEqual(marketChartQuery("4h"), { days: "30" });
  assert.deepEqual(marketChartQuery("1h"), { days: "7" });
  assert.equal(volumeKind("1d"), "daily");
  assert.equal(volumeKind("4h"), "rolling24h");
  assert.equal(DAY_MS, 86_400_000);
});
