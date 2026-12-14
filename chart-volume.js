/*
 * Chart Labs volume pane: trading volume under the price chart, for the same candles and the same
 * x positions, so it follows pan, zoom, joystick and timeframe changes.
 *
 * Data: /api/candles `volumes` (CoinGecko market_chart total_volumes, USD, see lib/volume.mjs).
 * - 1D: volume of each UTC day, drawn as bars (cyan up day, magenta down day), or, if chosen under
 *   Indicators, as Slushy's Volume Aftershock (Neon Plasma Towers, see volume-aftershock.js).
 * - 4H and 1H: CoinGecko has no volume per candle, so the pane shows the rolling 24 hour volume at
 *   each candle close as a line, and its label says so. Volume Aftershock is daily only.
 * Missing values stay empty. The pane is on by default and can be turned off under Indicators.
 */
(() => {
  'use strict';
  const PREF = 'hackathonVolumeV1';
  const STYLE_PREF = 'chartVolumeStyleV3';
  const SMOOTH_PREF = 'chartAftershockSmoothV1';
  const root = el('chartVolume');
  const toggle = el('toggleVolume');
  const NS = 'http://www.w3.org/2000/svg';
  const A = window.VolumeAftershock;
  let shown = readChartPref(PREF, 'true') === 'true';
  let style = readChartPref(STYLE_PREF, 'bars') === 'aftershock' && A ? 'aftershock' : 'bars';
  let smoothing = Math.max(1, Math.min(40, Math.round(Number(readChartPref(SMOOTH_PREF, '10'))) || 10));
  toggle.checked = shown;

  // Indicators: Volume style (daily only) and the Aftershock smoothing slider.
  const styleChoice = document.createElement('label');
  styleChoice.className = 'indicatorChoice volumeStyleChoice';
  const select = document.createElement('select');
  select.id = 'volumeStyle';
  for (const [value, name] of [['bars', 'Volume'], ['aftershock', 'Volume Aftershock']]) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = name;
    select.append(option);
  }
  select.value = style;
  styleChoice.append(document.createTextNode('Volume style'), select);
  const smoothChoice = document.createElement('label');
  smoothChoice.className = 'indicatorChoice volumeStyleChoice';
  const smoothText = document.createElement('span');
  const smoothInput = document.createElement('input');
  Object.assign(smoothInput, { type: 'range', min: '1', max: '40', step: '1', id: 'aftershockSmoothing', value: String(smoothing) });
  smoothChoice.append(smoothText, smoothInput);
  toggle.closest('label').after(styleChoice, smoothChoice);

  let daily = true;
  function syncControls() {
    styleChoice.hidden = !shown;
    select.disabled = !daily || !A;
    select.value = daily && A ? style : 'bars';
    select.title = daily ? 'Choose how daily volume is shown' : 'Volume Aftershock uses daily candles. Switch to 1D to choose it.';
    smoothChoice.hidden = !shown || !daily || style !== 'aftershock';
    smoothText.textContent = 'Aftershock smoothing · ' + smoothing + ' candles';
  }
  toggle.onchange = () => {
    shown = toggle.checked;
    saveChartPref(PREF, String(shown));
    syncControls();
    window.dispatchEvent(new Event('chartvolumetoggle'));
  };
  select.onchange = () => {
    style = select.value === 'aftershock' ? 'aftershock' : 'bars';
    saveChartPref(STYLE_PREF, style);
    syncControls();
    draw();
  };
  smoothInput.oninput = () => {
    smoothing = Math.max(1, Math.min(40, Number(smoothInput.value) || 10));
    saveChartPref(SMOOTH_PREF, String(smoothing));
    syncControls();
    draw();
  };
  syncControls();

  const add = (tag, attrs, text, parent = root) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (text !== undefined) n.textContent = text;
    if(parent===root&&(tag==='rect'||tag==='ellipse'||tag==='path'))n.setAttribute('clip-path','url(#fluidVolumeClip)');
    parent.append(n);
    return n;
  };

  // Aftershock results depend on the candles and the smoothing only, so pan and zoom reuse them.
  let cache = { volumes: null, smoothing: 0, result: null };
  function aftershockFor(volumes) {
    if (cache.volumes !== volumes || cache.smoothing !== smoothing) {
      cache = { volumes, smoothing, result: A.calculate(volumes, smoothing) };
    }
    return cache.result;
  }

  function gradient(defs, id, colors) {
    const grad = add('linearGradient', { id, x1: '0%', x2: '0%', y1: '100%', y2: '0%' }, undefined, defs);
    colors.forEach(([offset, color]) => add('stop', { offset, 'stop-color': color }, undefined, grad));
  }

  // Neon Plasma Towers: raw towers on their own scale, a dashed guide at 0.5, bright green above it
  // and muted green at or below it, and the pale green intensity curve on a separate 0 to 1 scale.
  function drawAftershock(list, g, W, H, sx, right, step) {
    const { raw, smooth, level } = aftershockFor(list);
    const towers = raw.slice(g.start, g.end), curve = smooth.slice(g.start, g.end), levels = level.slice(g.start, g.end);
    const compactPane = W < 520;
    const top = 17, base = H - 3, h = Math.max(1, base - top);
    const max = Math.max(A.THRESHOLD, ...towers.filter(v => v !== null));
    const x = i => (g.left??8) * sx + step * (i + 0.5);
    const y = (v, scale) => base - h * Math.min(1, v / scale);
    const defs = add('defs', {});
    gradient(defs, 'plasmaActive', [['0%', '#073710'], ['65%', '#58d900'], ['100%', '#b4ff55']]);
    gradient(defs, 'plasmaQuiet', [['0%', '#061509'], ['65%', '#174b20'], ['100%', '#439e32']]);
    add('line', { x1: 8 * sx, x2: right, y1: y(A.THRESHOLD, max), y2: y(A.THRESHOLD, max), stroke: '#536474', 'stroke-dasharray': '3 3' });
    towers.forEach((v, i) => {
      if (v === null) return;
      const yy = y(v, max), hh = Math.max(0, base - yy), w = Math.max(0.5, step * 0.52), cx = x(i), active = v > A.THRESHOLD;
      if (active && hh > 0) add('rect', { x: cx - w * 0.8, y: yy, width: w * 1.6, height: hh, rx: Math.min(3, w * 0.8), fill: '#80ff00', opacity: 0.16 });
      add('rect', { x: cx - w / 2, y: yy, width: w, height: hh, rx: Math.min(3, w / 2, hh / 2), fill: active ? 'url(#plasmaActive)' : 'url(#plasmaQuiet)', 'data-aftershock-raw': v.toFixed(6) });
      if (hh > 1) add('ellipse', { cx, cy: yy + Math.min(1, hh / 2), rx: w / 2, ry: Math.min(1.6, hh / 2), fill: active ? '#d8ffae' : '#439e32', opacity: active ? 1 : 0.65 });
    });
    let path = '', prev = false;
    curve.forEach((v, i) => {
      if (v === null) { prev = false; return; }
      path += (prev ? ' L' : ' M') + x(i) + ' ' + y(v, 1);
      prev = true;
    });
    if (path) add('path', { d: path.trim(), fill: 'none', stroke: '#d8ffae', 'stroke-width': 1.5 });
    if (!compactPane) add('text', { x: right + 4, y: top + 2, fill: '#b7df98', 'font-size': 10 }, max.toFixed(1));
    const label = 'Volume Aftershock · daily · CoinGecko';
    const heading = add('text', { x: 8 * sx, y: 12, fill: '#b7df98', 'font-size': 11 }, compactPane ? 'Volume Aftershock' : label);
    const last = towers.length ? towers[towers.length - 1] : null, lastLevel = levels.length ? levels[levels.length - 1] : null;
    let reading = 'Warming up or unavailable';
    if (last !== null) {
      reading = last.toFixed(2) + ' · ' + (last > A.THRESHOLD ? 'Active' : 'Quiet') + ' · intensity ' + lastLevel + '/15';
      const edge = compactPane ? W - 4 : right;
      const value = add('text', { x: edge, y: 12, fill: '#d8ffae', 'font-size': 11, 'text-anchor': 'end' }, last.toFixed(2) + ' · ' + lastLevel + '/15');
      if (compactPane && heading.getComputedTextLength() + value.getComputedTextLength() + 20 > W) {
        heading.textContent = 'Aftershock';
        if (heading.getComputedTextLength() + value.getComputedTextLength() + 20 > W) value.textContent = lastLevel + '/15';
      }
    }
    if (compactPane && W < 120) heading.textContent = 'VA';
    add('title', {}, 'Volume Aftershock: each tower is how far daily volume rose above its 30 day average, fading over the next 12 days. Bright green towers are above the dashed 0.5 line. The pale green line is the smoothed intensity, from 1 to 15. Data by CoinGecko.');
    root.setAttribute('aria-label', label + ', latest ' + reading);
  }

  function draw() {
    root.replaceChildren();
    const d = current, g = chartGeometry;
    daily = chartTf === '1d';
    syncControls();
    if (!shown || root.hasAttribute('hidden')) return;
    const W = root.clientWidth, H = root.clientHeight;
    if (!d || !g || W <= 0 || H <= 0) return;
    root.setAttribute('viewBox', `0 0 ${W} ${H}`);
    // The pane has the chart's width, so the chart's own x positions are reused after scaling.
    const sx = W / g.W, right = g.right * sx, step = g.step * sx;
    const clipDefs=add('defs',{}),clip=add('clipPath',{id:'fluidVolumeClip'},undefined,clipDefs);add('rect',{x:8*sx,y:0,width:right-8*sx,height:H},undefined,clip);
    const label = d.volumeKind === 'daily' ? 'Volume · daily · CoinGecko' : 'Volume · rolling 24h · CoinGecko';
    const list = Array.isArray(d.volumes) && d.volumes.length === d.candles.length ? d.volumes : null;
    add('line', { x1: 8 * sx, x2: right, y1: H - 0.5, y2: H - 0.5, stroke: '#344252' });
    if (!list) {
      add('text', { x: 8 * sx, y: 12, fill: '#b7df98', 'font-size': 10 }, 'Volume unavailable for this chart');
      root.setAttribute('aria-label', 'Trading volume unavailable');
      return;
    }
    if (daily && style === 'aftershock' && A) return drawAftershock(list, g, W, H, sx, right, step);
    const seen = list.slice(g.start, g.end);
    const max = Math.max(0, ...seen.filter(Number.isFinite));
    const top = 14, base = H - 1, h = Math.max(1, base - top);
    if (max > 0) {
      if (daily) {
        const defs=add('defs',{});
        for(const [id,colors] of [['liquidUp',['#082709','#80ff00']],['liquidDown',['#041405','#327d20']]]){
          const grad=document.createElementNS(NS,'linearGradient');grad.id=id;grad.setAttribute('x1','0%');grad.setAttribute('x2','0%');grad.setAttribute('y1','100%');grad.setAttribute('y2','0%');
          colors.forEach((c,i)=>{const stop=document.createElementNS(NS,'stop');stop.setAttribute('offset',i?'100%':'0%');stop.setAttribute('stop-color',c);grad.append(stop)});defs.append(grad);
        }
        seen.forEach((v, i) => {
          if (!Number.isFinite(v)) return;
          const c = d.candles[g.start + i];
          const up = c[4] >= c[1];
          const bar = Math.max(1, h * v / max);
          const x=(g.left??8)*sx+step*(i+.18),w=Math.max(.6,step*.64),y=base-bar;
          add('rect',{x,y,width:w,height:bar,rx:Math.min(3,w/2,bar/2),fill:up?'url(#liquidUp)':'url(#liquidDown)','data-liquid-volume':v,'data-direction':up?'up':'down'});
          if(bar>1)add('ellipse',{cx:x+w/2,cy:y+Math.min(1,bar/2),rx:w*.45,ry:Math.min(1.7,bar/2),fill:up?'#b4ff55':'#438b32'});
        });
      } else {
        let path = '', area = '', prev = false, first = null, last = null;
        seen.forEach((v, i) => {
          if (!Number.isFinite(v)) { prev = false; return; }
          const x = (g.left??8) * sx + step * (i + 0.5), y = base - h * v / max;
          path += (prev ? ' L' : ' M') + x + ' ' + y;
          area += (area ? ' L' : 'M') + x + ' ' + y;
          if (first === null) first = x;
          last = x;
          prev = true;
        });
        if (area) add('path', { d: area + ` L${last} ${base} L${first} ${base} Z`, fill: '#80ff00', 'fill-opacity': 0.12 });
        add('path', { d: path.trim(), fill: 'none', stroke: '#80ff00', 'stroke-width': 1.4 });
      }
      add('text', { x: W - 3, 'text-anchor': 'end', y: top + 9, fill: '#b7df98', 'font-size': 10 }, compact(max));
    }
    add('text', { x: 8 * sx, y: 10, fill: '#b7df98', 'font-size': 10 }, W < 210 ? (daily ? 'Volume · daily' : 'Volume · rolling 24h') : label);
    const latest = [...seen].reverse().find(Number.isFinite);
    root.setAttribute('aria-label', label + (Number.isFinite(latest) ? ', latest ' + compact(latest) : ''));
  }

  window.chartVolume = { shown: () => shown, draw };
})();
