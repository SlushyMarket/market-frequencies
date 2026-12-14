import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const A = require('../volume-aftershock.js');
const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-12, `${msg}: ${a} vs ${b}`);

// Slushy's "Quick check" from the Volume Aftershock handoff (13 Dec 2026).
test('spike to 200 after 30 days at 100 decays by 0.8 per day', () => {
  const v = [...Array(30).fill(100), 200, ...Array(20).fill(100)];
  const { raw } = A.calculate(v);
  assert.deepEqual(raw.slice(0, 30), Array(30).fill(null), 'first 30 towers are blank');
  // The spike also lifts the baseline of the next 30 days, so later excesses are 0, not negative.
  [1, 0.8, 0.64, 0.512, 0.4096].forEach((x, k) => close(raw[30 + k], x, 'tower ' + k));
  assert.ok(raw[34] <= A.THRESHOLD, 'fifth tower is quiet');
  close(raw[30 + 12], Math.pow(0.8, 12), 'still in the sum at lag 12');
  assert.equal(raw[30 + 13], 0, 'spike drops out at lag 13');
});

test('single spike to 150 is exactly 0.5 and stays quiet', () => {
  const v = [...Array(30).fill(100), 150, 100];
  const { raw } = A.calculate(v);
  assert.equal(raw[30], 0.5);
  assert.ok(!(raw[30] > A.THRESHOLD));
});

test('invalid values leave gaps and reset the curve', () => {
  const v = Array.from({ length: 80 }, (_, i) => 100 + (i % 7) * 20);
  v[50] = NaN;
  const { raw, smooth, level } = A.calculate(v, 5);
  // Day 50 itself, and every tower whose 13-term sum includes it.
  for (let t = 50; t <= 62; t++) assert.equal(raw[t], null, 'tower ' + t);
  // Days 51 to 80 also have day 50 inside their 30-day baseline, so their excess is invalid.
  assert.equal(raw[79], null);
  assert.equal(smooth[50], null);
  assert.equal(level[50], null);
  const w = Array.from({ length: 60 }, () => 100);
  w[40] = -1;
  assert.equal(A.calculate(w).raw[40], null, 'negative volume is invalid');
  const z = [...Array(30).fill(0), 100];
  assert.equal(A.calculate(z).raw[30], null, 'zero baseline is invalid');
});

test('EMA starts at zero, smoothing changes only the curve', () => {
  const v = [...Array(30).fill(100), 300, ...Array(10).fill(100)];
  const a = A.calculate(v, 1), b = A.calculate(v, 34);
  assert.deepEqual(a.raw, b.raw, 'towers do not depend on smoothing');
  // raw 2 gives x = clamp((2 - 0.05) / 1.95) = 1. With smoothing 1, alpha = 1.
  close(a.smooth[30], 1, 'alpha 1');
  assert.equal(a.level[30], 15);
  close(b.smooth[30], 2 / 35, 'alpha 2/35 from 0');
  assert.equal(b.level[30], 1 + Math.round(14 * 2 / 35));
});

// Slushy's preview implementation (chart-volume-styles-v1, commit 69c693e), kept as the reference.
function reference(list, smoothing) {
  const valid = v => Number.isFinite(v) && v >= 0;
  const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
  const rel = list.map((v, i) => { const a = list.slice(Math.max(0, i - 30), i); return i >= 30 && valid(v) && a.length === 30 && a.every(valid) && mean(a) > 0 ? v / mean(a) : null; });
  const raw = rel.map((v, i) => { const a = rel.slice(Math.max(30, i - 12), i + 1); return i >= 30 && a.length && a.every(valid) ? a.reduce((s, x, k) => s + Math.max(0, x - 1) * Math.pow(0.8, a.length - 1 - k), 0) : null; });
  let state = 0; const alpha = 2 / (smoothing + 1);
  const smooth = raw.map(v => { if (!valid(v)) { state = 0; return null; } state += alpha * (Math.max(0, Math.min(1, (v - 0.05) / 1.95)) - state); return state; });
  return { raw, smooth };
}

test('matches the approved preview on long random histories', () => {
  let seed = 42;
  const r = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  for (let run = 0; run < 20; run++) {
    const v = Array.from({ length: 180 }, () => (r() < 0.03 ? NaN : 1e9 * (0.5 + r() * (r() < 0.1 ? 6 : 1.2))));
    const smoothing = 1 + Math.floor(r() * 40);
    const ours = A.calculate(v, smoothing), ref = reference(v, smoothing);
    ours.raw.forEach((x, i) => (x === null ? assert.equal(ref.raw[i], null) : close(x, ref.raw[i], 'raw ' + i)));
    ours.smooth.forEach((x, i) => (x === null ? assert.equal(ref.smooth[i], null) : close(x, ref.smooth[i], 'ema ' + i)));
  }
});
