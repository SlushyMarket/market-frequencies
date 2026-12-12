/*
 * Chart Labs volume pane: trading volume under the price chart, for the same candles and the same
 * x positions, so it follows pan, zoom, joystick and timeframe changes.
 *
 * Data: /api/candles `volumes` (CoinGecko market_chart total_volumes, USD, see lib/volume.mjs).
 * - 1D: volume of each UTC day, drawn as bars (cyan up day, magenta down day).
 * - 4H and 1H: CoinGecko has no volume per candle, so the pane shows the rolling 24 hour volume at
 *   each candle close as a line, and its label says so.
 * Missing values stay empty. The pane is on by default and can be turned off under Indicators.
 */
(() => {
  'use strict';
  const PREF = 'hackathonVolumeV1';
  const root = el('chartVolume');
  const toggle = el('toggleVolume');
  const NS = 'http://www.w3.org/2000/svg';
  let shown = readChartPref(PREF, 'true') === 'true';
  toggle.checked = shown;
  toggle.onchange = () => {
    shown = toggle.checked;
    saveChartPref(PREF, String(shown));
    window.dispatchEvent(new Event('chartvolumetoggle'));
  };

  const add = (tag, attrs, text) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (text !== undefined) n.textContent = text;
    root.append(n);
    return n;
  };

  function draw() {
    root.replaceChildren();
    if (!shown || root.hasAttribute('hidden')) return;
    const d = current, g = chartGeometry;
    const W = root.clientWidth, H = root.clientHeight;
    if (!d || !g || W <= 0 || H <= 0) return;
    root.setAttribute('viewBox', `0 0 ${W} ${H}`);
    // The pane has the chart's width, so the chart's own x positions are reused after scaling.
    const sx = W / g.W, right = g.right * sx, step = g.step * sx;
    const daily = d.volumeKind === 'daily';
    const label = daily ? 'Volume · daily · CoinGecko' : 'Volume · rolling 24h · CoinGecko';
    const list = Array.isArray(d.volumes) && d.volumes.length === d.candles.length ? d.volumes : null;
    add('line', { x1: 8 * sx, x2: right, y1: H - 0.5, y2: H - 0.5, stroke: '#344252' });
    if (!list) {
      add('text', { x: 8 * sx, y: 12, fill: '#7d8ba0', 'font-size': 10 }, 'Volume unavailable for this chart');
      root.setAttribute('aria-label', 'Trading volume unavailable');
      return;
    }
    const seen = list.slice(g.start, g.end);
    const max = Math.max(0, ...seen.filter(Number.isFinite));
    const top = 14, base = H - 1, h = Math.max(1, base - top);
    if (max > 0) {
      if (daily) {
        seen.forEach((v, i) => {
          if (!Number.isFinite(v)) return;
          const c = d.candles[g.start + i];
          const up = c[4] >= c[1];
          const bar = Math.max(1, h * v / max);
          add('rect', { x: 8 * sx + step * (i + 0.18), y: base - bar, width: Math.max(0.6, step * 0.64), height: bar, fill: up ? '#00e5ff' : '#ff36c7', 'fill-opacity': 0.55 });
        });
      } else {
        let path = '', area = '', prev = false, first = null, last = null;
        seen.forEach((v, i) => {
          if (!Number.isFinite(v)) { prev = false; return; }
          const x = 8 * sx + step * (i + 0.5), y = base - h * v / max;
          path += (prev ? ' L' : ' M') + x + ' ' + y;
          area += (area ? ' L' : 'M') + x + ' ' + y;
          if (first === null) first = x;
          last = x;
          prev = true;
        });
        if (area) add('path', { d: area + ` L${last} ${base} L${first} ${base} Z`, fill: '#9945ff', 'fill-opacity': 0.18 });
        add('path', { d: path.trim(), fill: 'none', stroke: '#b49bff', 'stroke-width': 1.4 });
      }
      add('text', { x: right + 5, y: top + 4, fill: '#a0afbf', 'font-size': 10 }, compact(max));
    }
    add('text', { x: 8 * sx, y: 10, fill: '#7d8ba0', 'font-size': 10 }, label);
    const latest = [...seen].reverse().find(Number.isFinite);
    root.setAttribute('aria-label', label + (Number.isFinite(latest) ? ', latest ' + compact(latest) : ''));
  }

  window.chartVolume = { shown: () => shown, draw };
})();
