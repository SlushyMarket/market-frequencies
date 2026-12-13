/*
 * Volume Aftershock (Neon Plasma Towers), designed by Slushy for Chart Labs.
 * Daily volume only. Works in the browser (window.VolumeAftershock) and in Node for tests.
 *
 * Tower height (raw), over all loaded daily candles, oldest first:
 *   baseline[t] = mean(V[t-30] ... V[t-1])
 *   excess[t]   = max(0, V[t] / baseline[t] - 1)
 *   raw[t]      = sum(0.8^k * excess[t-k]) for k = 0 ... min(12, t-30)
 * The first 30 candles are blank. Volumes must be finite and nonnegative and the baseline positive;
 * any invalid excess inside the sum makes that tower unavailable (null).
 *
 * Intensity curve: x = clamp((raw - 0.05) / 1.95, 0, 1), EMA with alpha = 2 / (smoothing + 1)
 * starting at 0; a missing raw value breaks the curve and resets the EMA to 0.
 * Level = 1 + round(14 * ema), out of 15. Smoothing never changes the towers.
 */
(function (root) {
  'use strict';
  const WINDOW = 30, DECAY = 0.8, TERMS = 13, THRESHOLD = 0.5;
  const valid = v => typeof v === 'number' && Number.isFinite(v) && v >= 0;

  function excessSeries(volumes) {
    return volumes.map((v, t) => {
      if (t < WINDOW || !valid(v)) return null;
      let sum = 0;
      for (let i = t - WINDOW; i < t; i++) {
        if (!valid(volumes[i])) return null;
        sum += volumes[i];
      }
      const baseline = sum / WINDOW;
      return baseline > 0 ? Math.max(0, v / baseline - 1) : null;
    });
  }

  function rawSeries(volumes) {
    const excess = excessSeries(volumes);
    return excess.map((_, t) => {
      if (t < WINDOW) return null;
      let raw = 0;
      for (let k = 0; k <= Math.min(TERMS - 1, t - WINDOW); k++) {
        const e = excess[t - k];
        if (e === null) return null;
        raw += Math.pow(DECAY, k) * e;
      }
      return raw;
    });
  }

  function smoothSeries(raw, smoothing) {
    const n = Math.max(1, Math.min(40, Math.round(Number(smoothing)) || 10));
    const alpha = 2 / (n + 1);
    let ema = 0;
    return raw.map(v => {
      if (!valid(v)) { ema = 0; return null; }
      const x = Math.max(0, Math.min(1, (v - 0.05) / 1.95));
      ema += alpha * (x - ema);
      return ema;
    });
  }

  const level = ema => (valid(ema) ? 1 + Math.round(14 * ema) : null);

  function calculate(volumes, smoothing = 10) {
    const list = Array.isArray(volumes) ? volumes : [];
    const raw = rawSeries(list);
    const smooth = smoothSeries(raw, smoothing);
    return { raw, smooth, level: smooth.map(level) };
  }

  const VolumeAftershock = { WINDOW, DECAY, TERMS, THRESHOLD, calculate, rawSeries, smoothSeries, level };
  root.VolumeAftershock = VolumeAftershock;
  if (typeof module === 'object' && module.exports) module.exports = VolumeAftershock;
})(typeof window !== 'undefined' ? window : globalThis);
