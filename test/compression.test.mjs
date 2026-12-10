import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { compressionReading, toSonarRows, LEVEL_LABELS, TIGHT_DAYS } from "../lib/compression.mjs";

const Sonar = createRequire(import.meta.url)("../sonar-v14.js");
const golden = JSON.parse(readFileSync(new URL("./fixtures/sonar-v14-golden.json", import.meta.url), "utf8"));
const bars = Sonar.calculate(golden.candles);

// Reading at every point of the golden V14 replay, as if that candle were the latest close.
const readings = bars.map((_, i) => compressionReading(bars.slice(0, i + 1), Sonar.trackingPosition));

test("needs at least 15 closed candles", () => {
  assert.equal(compressionReading(bars.slice(0, 14), Sonar.trackingPosition), null);
  assert.equal(compressionReading([], Sonar.trackingPosition), null);
  assert.equal(compressionReading(null, Sonar.trackingPosition), null);
});

test("compressed candles read as Tight or Compressing, by days in a row", () => {
  bars.forEach((bar, i) => {
    const r = readings[i];
    if (!r || !bar.compressed) return;
    assert.equal(r.state, "compression");
    let days = 0;
    for (let j = i; j >= 0 && bars[j].compressed; j--) days++;
    assert.equal(r.compressedDays, days);
    assert.equal(r.level, days >= TIGHT_DAYS ? 0 : 1);
  });
  assert.ok(readings.some((r) => r?.level === 1));
});

test("after a release the level follows V14's tracking position", () => {
  bars.forEach((bar, i) => {
    const r = readings[i];
    if (!r || bar.compressed || !bar.frozen) return;
    assert.equal(r.state, "released");
    const p = Sonar.trackingPosition(bar);
    assert.equal(r.level, p < 1 / 3 ? 2 : p < 2 / 3 ? 3 : 4);
    assert.ok(r.daysSinceRelease >= 1);
  });
  assert.ok(readings.some((r) => r?.state === "released"));
});

test("before any release, an uncompressed token is near its range", () => {
  const i = bars.findIndex((b, k) => k >= 14 && !b.compressed && !b.frozen);
  if (i >= 0) assert.deepEqual(
    { state: readings[i].state, level: readings[i].level },
    { state: "outside", level: 2 },
  );
});

test("every reading has a level from 0 to 4 with its label", () => {
  for (const r of readings.filter(Boolean)) {
    assert.ok(Number.isInteger(r.level) && r.level >= 0 && r.level <= 4);
    assert.equal(r.label, LEVEL_LABELS[r.level]);
  }
});

test("clean daily candles convert to V14 rows", () => {
  assert.deepEqual(toSonarRows([{ day: "2026-12-01", time: 1, open: 2, high: 3, low: 1, close: 2.5 }]), [[1, 2, 3, 1, 2.5]]);
});
