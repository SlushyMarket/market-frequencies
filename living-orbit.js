/*
 * Living Orbit: the circular view of the Discovery Radar.
 *
 * SOL sits in the centre and every token keeps a fixed, evenly spaced place around it, whatever
 * the market does, so tokens never crowd onto one side. The lens chosen in the radar tabs sets
 * each bubble's value, colour and glow:
 * - Unusual Behavior: sigma from its usual relationship to SOL (cyan above, magenta below).
 * - Performance vs SOL: return difference in percentage points for the chosen window.
 * - Volatility: latest daily range, coloured by its distance from usual.
 * - Onchain Activity: buy share of trades in the token's Solana pools (24h).
 * Glow strength grows with the size of the reading.
 *
 * The breathing of each bubble shows its SOL Compression Sonar V14 state on daily candles
 * (compression in /api/radar): a small, slow breath while compressed, a wider and quicker breath
 * after it expands. Motion stops when the visitor's device asks for reduced motion.
 *
 * Only real readings from /api/radar are shown. Before a scan, or for a token without data, the
 * bubble stays grey with a dash.
 */
(() => {
  'use strict';
  // Fixed places, clockwise from the top.
  const ORDER = ['JUP', 'BONK', 'PYTH', 'HNT', 'PENGU', 'JTO', 'RAY', 'ORCA', 'DRIFT'];
  const CYAN = '#00e5ff', MAGENTA = '#ff36c7', VIOLET = '#9945ff', GREY = '#7d8ba0';
  // Breath per compression level, from Tight (0) to Expanded (4): seconds per breath and scale.
  const BREATH = [[6.4, 1.018], [5.4, 1.03], [4.5, 1.045], [3.7, 1.065], [3, 1.085]];
  const LENS_NAMES = { relative: 'Unusual Behavior', performance: 'Performance vs SOL', volatility: 'Volatility', onchain: 'Onchain Activity' };

  const lens = () => document.querySelector('.categoryTabs button[aria-pressed="true"]')?.dataset.category ?? 'relative';
  const byId = id => radarData ? [radarData.baseline, ...radarData.tokens].find(t => t?.id === id) : null;
  const clamp01 = v => Math.max(0, Math.min(1, v));
  const one = v => (v > 0 ? '+' : '') + v.toFixed(1);
  const levelColor = level => window.SonarV14?.trackingPaletteColor(level / 4) ?? GREY;

  // Value shown in a token bubble for the current lens.
  function reading(t, mode) {
    if (!t) return null;
    if (mode === 'relative') {
      const z = t.unusual?.sigma;
      if (!Number.isFinite(z)) return null;
      return { text: one(z) + 'σ', color: z >= 0 ? CYAN : MAGENTA, glow: clamp01(Math.abs(z) / 3), say: signed(z) + ' standard deviations from its usual pattern against SOL' };
    }
    if (mode === 'performance') {
      const p = t.performance?.find(x => x.window === perfWindow);
      if (!p || !Number.isFinite(p.vsSolPts)) return null;
      return { text: one(p.vsSolPts) + ' pp', color: p.vsSolPts >= 0 ? CYAN : MAGENTA, glow: clamp01(Math.abs(p.vsSolPts) / 15), say: perfWindow + ' day return ' + signed(p.vsSolPts) + ' percentage points against SOL' };
    }
    if (mode === 'volatility') {
      const v = t.volatility;
      if (!v || !Number.isFinite(v.dayRangePct)) return null;
      const z = v.rangeSigma;
      const color = !Number.isFinite(z) ? GREY : z >= 1 ? MAGENTA : z <= -1 ? CYAN : VIOLET;
      return { text: v.dayRangePct.toFixed(1) + '%', color, glow: Number.isFinite(z) ? clamp01(Math.abs(z) / 3) : 0, say: 'daily range ' + v.dayRangePct.toFixed(2) + '%' + (Number.isFinite(z) ? ', ' + signed(z) + ' standard deviations from usual' : '') };
    }
    const o = t.onchain;
    if (!o) return null;
    if (!Number.isFinite(o.buyShare24h)) {
      return Number.isFinite(o.volume24hUsd) ? { text: compact(o.volume24hUsd), color: VIOLET, glow: .25, say: '24 hour Solana DEX volume ' + compact(o.volume24hUsd) } : null;
    }
    const s = o.buyShare24h;
    return { text: Math.round(s * 100) + '% buys', color: s >= .5 ? CYAN : MAGENTA, glow: clamp01(Math.abs(s - .5) / .2), say: Math.round(s * 100) + '% of trades in its Solana pools were buys over 24 hours' };
  }

  // Value shown in the SOL bubble: SOL is the baseline for the relative lenses.
  function solReading(mode) {
    const sol = radarData?.baseline;
    if (!sol) return null;
    if (mode === 'relative') return { text: 'Baseline', color: CYAN, glow: .3, say: 'the baseline every token is compared with' };
    if (mode === 'performance') {
      const p = radarData.tokens.map(t => t.performance?.find(x => x.window === perfWindow)).find(Boolean);
      return { text: '0.0 pp', color: CYAN, glow: .3, say: 'the baseline' + (p ? ', SOL itself returned ' + signed(p.solChangePct) + '% over ' + perfWindow + ' days' : '') };
    }
    return reading(sol, mode);
  }

  const make = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n };

  function logo(a) {
    const url = logoFor(a[1]);
    if (typeof url === 'string' && url.startsWith('https://')) {
      const img = make('img', 'orbitLogo');
      img.src = url; img.alt = ''; img.decoding = 'async';
      img.onerror = () => img.replaceWith(make('span', 'orbitLogo orbitInitial', a[0][0]));
      return img;
    }
    return make('span', 'orbitLogo orbitInitial', a[0][0]);
  }

  function bubble(a, r, compression, index, isSol) {
    const slot = make('div', 'orbitSlot' + (isSol ? ' orbitSun' : ''));
    if (!isSol) {
      const angle = -Math.PI / 2 + index * 2 * Math.PI / ORDER.length;
      slot.style.left = (50 + Math.cos(angle) * 38) + '%';
      slot.style.top = (50 + Math.sin(angle) * 38) + '%';
    }
    const level = compression?.level;
    const [dur, amp] = Number.isInteger(level) ? BREATH[level] : [5, 1.02];
    slot.style.setProperty('--c', r ? r.color : GREY);
    slot.style.setProperty('--g', r ? (.25 + .75 * r.glow).toFixed(3) : '.12');
    slot.style.setProperty('--dur', dur + 's');
    slot.style.setProperty('--amp', amp);
    slot.style.setProperty('--cc', Number.isInteger(level) ? levelColor(level) : GREY);
    // Different phases so the orbit never breathes in lockstep.
    slot.style.setProperty('--delay', (-(index * 0.73) % dur).toFixed(2) + 's');
    slot.style.setProperty('--float', (6 + (index % 3) * 1.3) + 's');

    const b = make('button', 'orbitBubble');
    b.type = 'button';
    b.dataset.asset = a[0];
    b.setAttribute('aria-pressed', String(active === a));
    if (standout === a) slot.classList.add('isStandout');
    const body = make('span', 'orbitBody');
    body.append(logo(a), make('strong', 'orbitSymbol', a[0]), make('span', 'orbitValue', r ? r.text : '—'));
    if (Number.isInteger(level)) body.append(make('i', 'orbitDot'));
    b.append(body);
    const parts = [a[2] + ' (' + a[0] + ')', r ? r.say : 'no reading yet'];
    if (compression) parts.push('Compression Sonar: ' + compression.label.toLowerCase() + (compression.state === 'compression' ? ', ' + compression.compressedDays + ' day' + (compression.compressedDays === 1 ? '' : 's') + ' in a row' : ''));
    if (standout === a) parts.push("today's standout");
    b.setAttribute('aria-label', parts.join('. '));
    b.title = parts.join(' · ');
    b.onclick = () => { selectAsset(a); el('chartSection').scrollIntoView({ behavior: 'smooth' }) };
    slot.append(b);
    return slot;
  }

  function rings() {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('class', 'orbitRings');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML =
      '<defs><radialGradient id="orbitField"><stop offset="0%" stop-color="#1a1f5a" stop-opacity=".55"/><stop offset="60%" stop-color="#0b1233" stop-opacity=".35"/><stop offset="100%" stop-color="#050916" stop-opacity="0"/></radialGradient>' +
      '<linearGradient id="orbitRim" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#00e5ff"/><stop offset="55%" stop-color="#786dff"/><stop offset="100%" stop-color="#ff36c7"/></linearGradient></defs>' +
      '<circle cx="50" cy="50" r="49" fill="url(#orbitField)"/>' +
      '<circle cx="50" cy="50" r="38" fill="none" stroke="url(#orbitRim)" stroke-width=".35" opacity=".7"/>' +
      '<circle cx="50" cy="50" r="46" fill="none" stroke="#3a4f86" stroke-width=".25" opacity=".6"/>' +
      '<circle class="orbitDust orbitDustA" cx="50" cy="50" r="38" fill="none" stroke="#7ff3ff" stroke-width=".7" stroke-linecap="round" stroke-dasharray=".05 5.8"/>' +
      '<circle class="orbitDust orbitDustB" cx="50" cy="50" r="46" fill="none" stroke="#ff8bdc" stroke-width=".55" stroke-linecap="round" stroke-dasharray=".05 9.5"/>' +
      '<circle class="orbitDust orbitDustC" cx="50" cy="50" r="24" fill="none" stroke="#b49bff" stroke-width=".45" stroke-linecap="round" stroke-dasharray=".05 7"/>';
    return svg;
  }

  function caption(mode) {
    const text = {
      relative: 'Cyan above its usual pattern against SOL, magenta below. Brighter glow, bigger move.',
      performance: perfWindow + 'D return against SOL. Cyan ahead of SOL, magenta behind. Brighter glow, bigger gap.',
      volatility: 'Latest daily range. Magenta wider than usual, violet close to usual, cyan calmer than usual.',
      onchain: 'Share of buys in each token\'s Solana pools, 24h. Cyan more buys, magenta more sells. SOL shows volume.',
    }[mode];
    return make('p', 'orbitCaption', text);
  }

  function legend() {
    const box = make('div', 'orbitLegend');
    box.append(make('strong', '', 'Compression'));
    const dots = make('span', 'orbitLegendDots');
    for (let level = 0; level < 5; level++) {
      const dot = make('i');
      dot.style.setProperty('--cc', levelColor(level));
      dots.append(dot);
    }
    const ends = make('span', 'orbitLegendEnds');
    ends.append(make('small', '', 'Tight'), make('small', '', 'Expanded'));
    box.append(dots, ends);
    box.title = 'Breathing shows each token\'s SOL Compression Sonar state on daily candles: small and slow while compressed, wide and quick after expanding.';
    return box;
  }

  drawDiscoveryPlot = function () {
    const host = el('radarPlot');
    host.replaceChildren();
    const mode = lens();
    const sol = assets.find(a => a[0] === 'SOL');
    const wrap = make('div', 'orbitWrap');
    const orbit = make('div', 'orbit' + (radarData ? '' : ' isEmpty'));
    orbit.setAttribute('role', 'group');
    orbit.setAttribute('aria-label', 'Living Orbit: ' + LENS_NAMES[mode] + ' around SOL');
    orbit.append(rings(), bubble(sol, solReading(mode), radarData?.baseline?.compression, 0, true));
    ORDER.forEach((symbol, i) => {
      const a = assets.find(x => x[0] === symbol);
      if (!a) return;
      const t = byId(a[1]);
      orbit.append(bubble(a, reading(t, mode), t?.compression, i, false));
    });
    const foot = make('div', 'orbitFoot');
    const left = make('div', 'orbitFootText');
    left.append(make('strong', 'orbitLens', LENS_NAMES[mode]), radarData ? caption(mode) : make('p', 'orbitCaption', el('scan').disabled ? 'Scanning the Solana ecosystem…' : 'Press Scan to light up the orbit.'));
    foot.append(left, legend());
    wrap.append(orbit, foot);
    host.append(wrap);
  };

  // Redraw when the lens, the performance window, the selected token or today's standout changes.
  for (const b of document.querySelectorAll('.categoryTabs button, .windowPills button')) b.addEventListener('click', () => drawDiscoveryPlot());
  const baseStandout = showStandout;
  showStandout = function (rows) { baseStandout(rows); drawDiscoveryPlot() };
  new MutationObserver(() => {
    for (const b of document.querySelectorAll('#radarPlot .orbitBubble')) b.setAttribute('aria-pressed', String(active[0] === b.dataset.asset));
  }).observe(el('symbol'), { childList: true, characterData: true, subtree: true });
})();
