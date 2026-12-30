/*
 * Panoramic Orbit of the Discovery Radar: elements, artwork, interaction and one animation clock.
 *
 * qa89-radar-core.js decides what is shown (readings, labels, color rules) and calls render().
 * radar-orbit-engine.js decides where the tokens are. This file only draws that.
 * Without this file the core falls back to its earlier circular Orbit.
 *
 * Cost: positions come from the engine, the page is measured only when its size changes, and every
 * frame only writes transforms. The clock stops while nothing can be seen or motion is paused.
 */
(() => {
  'use strict';
  const engine = window.mfOrbitEngine;
  if (!engine) return;
  const root = document.documentElement, SVG = 'http://www.w3.org/2000/svg', TAU = Math.PI * 2;
  root.classList.add('panorama');

  let scene = null, back = null, tracks = null, orbit = null, sun = null;
  let width = 0, height = 0, onSelect = () => {}, paused = false, selected = '';
  let frame = 0, last = 0, clock = 0, slow = 0, frames = 0;
  const views = new Map(), sparks = [], holds = { hover: '', press: '', focus: '' };
  const stats = { frames: 0, layouts: 0, lite: 0 };

  const make = (tag, name, parent) => {
    const el = document.createElement(tag);
    if (name) el.className = name;
    if (parent) parent.append(el);
    return el;
  };
  // A moving point with still artwork inside.
  const moving = (name, parent) => { const el = make('i', name, parent); make('i', '', el); return el; };
  const px = (v) => v.toFixed(2) + 'px';

  /* ---------- Elements ---------- */
  function build(stage) {
    scene = make('div', 'panoramaScene', stage);
    const sky = make('div', 'orbitSky', scene);
    sky.setAttribute('aria-hidden', 'true');
    tracks = document.createElementNS(SVG, 'svg');
    tracks.setAttribute('class', 'orbitTracks');
    tracks.setAttribute('aria-hidden', 'true');
    tracks.setAttribute('focusable', 'false');
    scene.append(tracks);
    back = make('div', 'orbitBack', scene);
    back.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 2; i++) sparks.push({ el: moving('orbitSpark', back), lane: i, angle: i * 2.1 + .6, speed: [.105, -.12][i] });

    // Hold a token while it is pointed at, pressed or focused, so it never leaves the pointer.
    const nameOf = (e) => e.target.closest?.('.token')?.dataset.asset || '';
    const hold = (kind, name) => {
      if (holds[kind] === name) return;
      holds[kind] = name;
      for (const symbol of views.keys()) orbit?.hold(symbol, Object.values(holds).includes(symbol));
    };
    // Only a mouse that really moves holds a token. A token that drifts under a resting mouse goes on.
    let mouse = '';
    scene.addEventListener('pointermove', (e) => {
      const at = e.clientX + ',' + e.clientY;
      if (e.pointerType !== 'mouse' || at === mouse) return;
      mouse = at;
      hold('hover', nameOf(e));
    });
    scene.addEventListener('pointerleave', () => { hold('hover', ''); hold('press', ''); });
    scene.addEventListener('pointerdown', (e) => hold('press', nameOf(e)));
    for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, () => hold('press', ''));
    window.addEventListener('blur', () => { hold('hover', ''); hold('press', ''); });
    scene.addEventListener('focusin', (e) => hold('focus', e.target.matches(':focus-visible') ? nameOf(e) : ''));
    scene.addEventListener('focusout', () => hold('focus', ''));
    scene.addEventListener('click', (e) => {
      const name = nameOf(e);
      if (!name) return;
      onSelect(name);
      select(name);
      if (canMove()) flash(views.get(name).button);
    });
    new ResizeObserver((entries) => {
      const box = entries[entries.length - 1].contentRect;
      resize(box.width, box.height);
    }).observe(scene);
  }

  function token(symbol) {
    const button = make('button', symbol === 'SOL' ? 'token sun' : 'token');
    button.type = 'button';
    button.dataset.asset = symbol;
    const body = make('span', 'tokenBody', button);
    for (const name of ['tokenDisc', 'tokenRing']) make('i', name, body).setAttribute('aria-hidden', 'true');
    const text = make('span', 'tokenText', body);
    const logo = make('img', 'tokenLogo', text);
    logo.alt = ''; logo.hidden = true; logo.draggable = false; logo.decoding = 'async';
    logo.onerror = () => { logo.hidden = true; };
    logo.onload = () => { logo.hidden = false; };
    make('b', '', text).textContent = symbol;
    const reading = make('span', 'tokenReading', text);
    const view = { symbol, button, logo, reading, aura: moving('tokenAura' + (symbol === 'SOL' ? ' sunAura' : '')), trail: null, energy: null, breath: null, level: 0, faded: -1 };
    if (symbol === 'SOL') view.energy = moving('sunEnergy', back);
    else view.trail = moving('tokenTrail', back);
    back.append(view.aura);
    return view;
  }

  function flash(button) {
    button.querySelector('.tokenBurst')?.remove();
    const burst = make('i', 'tokenBurst', button);
    burst.setAttribute('aria-hidden', 'true');
    burst.onanimationend = () => burst.remove();
  }

  const setAttr = (el, name, value) => { if (el.getAttribute(name) !== value) el.setAttribute(name, value); };
  const setText = (el, value) => { if (el.textContent !== value) el.textContent = value; };

  /** Draws the readings. Existing tokens keep their element, focus and place in the orbit. */
  function render(stage, readings, options) {
    onSelect = options.select;
    if (!scene) build(stage);
    else if (scene.parentNode !== stage) stage.append(scene);
    const symbols = readings.map((r) => r.symbol);
    for (const [symbol, view] of views) if (!symbols.includes(symbol)) {
      for (const el of [view.button, view.aura, view.trail, view.energy]) el?.remove();
      views.delete(symbol);
    }
    for (const r of readings) {
      let view = views.get(r.symbol);
      if (!view) { view = token(r.symbol); views.set(r.symbol, view); scene.append(view.button); }
      if ((view.logo.getAttribute('src') || '') !== r.logo) {
        if (r.logo) view.logo.src = r.logo; else { view.logo.removeAttribute('src'); view.logo.hidden = true; }
      }
      setText(view.reading, r.reading);
      view.button.style.setProperty('--fit', Math.min(1, 6.3 / Math.max(1, r.reading.length)).toFixed(3));
      setAttr(view.button, 'aria-label', r.label);
      if (view.button.title !== r.label) view.button.title = r.label;
      for (const el of [view.button, view.aura, view.trail]) if (el) {
        setAttr(el, 'data-tone', r.tone);
        el.style.setProperty('--level', r.level.toFixed(3));
      }
      setAttr(view.button, 'data-trend', r.trend || '');
      setAttr(view.button, 'data-compression', r.breath ? String(r.breath.level) : 'unknown');
      view.breath = r.breath; view.level = r.level;
      if (r.selected) selected = r.symbol;
    }
    sun = views.get('SOL') || null;
    const names = symbols.filter((s) => s !== 'SOL');
    if (orbit) { if (orbit.setNames(names)) arrange(); }
    else if (width && height) start();
    select(selected);
    paused = options.paused;
    paint(); wake();
  }

  function select(symbol) {
    selected = symbol;
    for (const view of views.values()) {
      const on = view.symbol === symbol;
      view.button.classList.toggle('selected', on);
      setAttr(view.button, 'aria-pressed', String(on));
    }
  }

  /* ---------- Layout: only when the size or the token list changes ---------- */
  function start() {
    orbit = engine.create({ names: [...views.keys()].filter((s) => s !== 'SOL'), width, height, start: 11 });
    arrange();
  }
  function resize(w, h) {
    if (w < 40 || h < 40 || (Math.abs(w - width) < .5 && Math.abs(h - height) < .5)) return;
    width = w; height = h;
    if (!views.size) return;
    if (orbit) { orbit.resize(w, h); arrange(); } else start();
    paint(); wake();
  }
  function arrange() {
    const { bubble, sun: core, kind } = orbit.layout;
    stats.layouts++;
    scene.dataset.orbit = kind;
    scene.style.setProperty('--d', px(bubble));
    scene.style.setProperty('--sun', px(core));
    drawTracks();
    if (sun) {
      sun.button.style.transform = `translate(${px(width / 2 - core / 2)},${px(height / 2 - core / 2)})`;
    }
  }

  function drawTracks() {
    const { lanes, sun: core, bubble } = orbit.layout, cx = width / 2, cy = height / 2;
    tracks.setAttribute('viewBox', `0 0 ${width.toFixed(1)} ${height.toFixed(1)}`);
    const ellipse = (rx, ry, tilt, cls) => `<ellipse class="${cls}" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" transform="rotate(${(tilt * 360 / TAU).toFixed(2)} ${cx.toFixed(1)} ${cy.toFixed(1)})"/>`;
    const outer = lanes[0];
    // One lane still gets a second thin line, so the orbit keeps its depth on a phone.
    const shown = lanes.length > 1 ? lanes : [outer, { ...outer, rx: outer.rx * .93, ry: outer.ry * .93, tilt: 0, slots: 0 }];
    let art = '<defs><linearGradient id="orbitLine"><stop offset="0" stop-color="#18edff"/><stop offset=".3" stop-color="#7565ff"/><stop offset=".54" stop-color="#f3a0ff"/><stop offset=".78" stop-color="#5a7cff"/><stop offset="1" stop-color="#18edff"/></linearGradient></defs>';
    const from = core * .66, steps = 7;
    for (let i = 0; i < steps; i++) {
      const t = i / (steps - 1);
      art += ellipse(from * 1.25 + (outer.rx * 1.02 - from * 1.25) * t, from + (outer.ry * 1.04 - from) * t, outer.tilt * .3, 'groove');
    }
    for (const lane of shown) for (const cls of ['orbitGlow wide', 'orbitGlow', 'orbitLine']) art += ellipse(lane.rx, lane.ry, lane.tilt, cls);
    // Frequency marks: a fixed ornament along the lines. They never change with the market.
    const arcs = [[0, .515, .60, 'warm'], [0, .60, .735, 'cool'], [0, .77, .87, 'warm'], [0, .03, .13, 'cool'], [0, .15, .27, 'warm'], [0, .31, .45, 'cool'],
      [1, .56, .70, 'cool'], [1, .79, .93, 'warm'], [1, .07, .19, 'cool'], [1, .30, .44, 'warm']];
    for (const [index, a, b, tone] of arcs) {
      const lane = shown[index], cos = Math.cos(lane.tilt), sin = Math.sin(lane.tilt);
      const length = Math.PI * (lane.rx + lane.ry) * (b - a), count = Math.round(length / 8);
      let d = '';
      for (let i = 0; i <= count; i++) {
        const t = i / count, angle = TAU * (a + (b - a) * t);
        const wave = Math.sin(Math.PI * t) * Math.max(0, Math.sin(i * 2.4 + a * 40) * .55 + Math.sin(i * .9 + b * 30) * .5) ** 1.3;
        const x = lane.rx * Math.cos(angle), y = lane.ry * Math.sin(angle);
        let nx = Math.cos(angle) / lane.rx, ny = Math.sin(angle) / lane.ry;
        const n = Math.hypot(nx, ny), foot = 5, tall = foot + 1 + bubble * .2 * wave;
        nx /= n; ny /= n;
        const at = (r) => { const u = x + nx * r, v = y + ny * r; return `${(cx + u * cos - v * sin).toFixed(1)} ${(cy + u * sin + v * cos).toFixed(1)}`; };
        d += `M${at(foot)}L${at(tall)}`;
      }
      art += `<path class="orbitTicks ${tone}" d="${d}"/>`;
    }
    tracks.innerHTML = art;
  }

  /* ---------- One clock ---------- */
  const visible = () => !!scene && !document.hidden && !root.classList.contains('mf-inactive') && scene.parentNode?.getAttribute('aria-hidden') !== 'true';
  const canMove = () => !paused && !!orbit && visible();
  function wake() {
    if (canMove()) { if (!frame) { last = 0; frame = requestAnimationFrame(tick); } }
    else if (frame) { cancelAnimationFrame(frame); frame = 0; last = 0; }
  }
  function tick(now) {
    frame = 0;
    if (!canMove()) return;
    // The first frame after a stop has no length, so nothing jumps after a pause or a hidden tab.
    const dt = last ? Math.min((now - last) / 1000, .1) : 0;
    last = now;
    clock += dt; stats.frames++;
    orbit.step(dt);
    for (const s of sparks) s.angle += s.speed * dt * orbit.pace;
    paint();
    pace(dt);
    frame = requestAnimationFrame(tick);
  }
  // Fewer ornaments on a device that cannot keep up. Readings and motion stay.
  function pace(dt) {
    if (!dt || stats.lite > 1) return;
    slow += dt > .030 ? 1 : 0;
    if (++frames < 150) return;
    if (slow > 100) { stats.lite++; scene.dataset.lite = String(stats.lite); }
    slow = frames = 0;
  }

  const spot = { x: 0, y: 0 };
  function paint() {
    if (!orbit) return;
    const { bubble: d, sun: core, lanes } = orbit.layout;
    for (const t of orbit.tokens) {
      const view = views.get(t.name);
      if (!view) continue;
      const b = view.breath;
      // Compression sets how far and how fast the light around the glass breathes.
      const breath = b ? b.lo + (b.hi - b.lo) * (.5 - .5 * Math.cos(TAU * clock / b.seconds + t.breathPhase)) : 1;
      const at = `translate3d(${px(t.x)},${px(t.y)},0)`;
      view.button.style.transform = `translate3d(${px(t.x - d / 2)},${px(t.y - d / 2)},0) scale(${(1 + (breath - 1) * .1).toFixed(4)})`;
      view.aura.style.transform = `${at} scale(${(breath * (.98 + .2 * view.level)).toFixed(4)})`;
      // The trail points at the place on the line where the token was, so it follows the curve.
      const lane = lanes[t.lane], speed = Math.hypot(t.vx, t.vy), full = TAU * Math.max(lane.rx, lane.ry) / lane.period;
      const reach = Math.min(1.1, .45 + .65 * speed / Math.max(1, full));
      orbit.at(t.lane, t.angle - Math.min(.7, reach * d * 1.7 * TAU / lane.period / Math.max(1, full * .5, speed)), spot);
      view.trail.style.transform = `${at} rotate(${Math.atan2(t.y - spot.y, t.x - spot.x).toFixed(4)}rad) translateX(${px(-d * .45)}) scaleX(${reach.toFixed(3)})`;
      const fade = Math.round((.4 + .6 * Math.min(1, speed / Math.max(1, full * .5))) * (.78 + .22 * t.depth) * 25) / 25;
      if (fade !== view.faded) { view.faded = fade; view.trail.style.opacity = fade; }
    }
    if (sun) {
      const b = sun.breath, breath = b ? b.lo + (b.hi - b.lo) * (.5 - .5 * Math.cos(TAU * clock / b.seconds)) : 1 + .02 * Math.sin(clock * .9);
      const at = `translate3d(${px(width / 2)},${px(height / 2)},0)`;
      sun.aura.style.transform = `${at} scale(${(1.02 + (breath - 1) * .55).toFixed(4)})`;
      sun.energy.style.transform = `${at} rotate(${(clock * .16 % TAU).toFixed(4)}rad)`;
    }
    for (const s of sparks) {
      orbit.at(Math.min(s.lane, lanes.length - 1), s.angle, spot);
      s.el.style.transform = `translate3d(${px(spot.x)},${px(spot.y)},0)`;
    }
  }

  document.addEventListener('visibilitychange', wake);
  new MutationObserver(wake).observe(root, { attributes: true, attributeFilter: ['class'] });
  const stageNode = document.getElementById('stage');
  if (stageNode) new MutationObserver(wake).observe(stageNode, { subtree: true, attributes: true, attributeFilter: ['aria-hidden'] });

  /* ---------- Inspector: the selected token, its briefing and the motion button ---------- */
  const $id = (id) => document.getElementById(id);
  const logo = $id('inspectorLogo'), play = $id('playBriefing'), more = $id('inspectorMore'), inspector = $id('inspector');
  let current = '', briefing = { symbol: '', state: 'idle' };
  function describe(symbol, source) {
    current = symbol;
    if (play) play.disabled = false;
    if (logo) {
      if ((logo.getAttribute('src') || '') !== (source || '')) {
        if (source) logo.src = source; else { logo.removeAttribute('src'); logo.hidden = true; }
      }
    }
    label();
  }
  function label() {
    if (!play) return;
    const mine = briefing.symbol === current, state = mine ? briefing.state : 'idle';
    setAttr(play, 'data-state', state);
    const text = state === 'playing' ? 'Pause briefing' : state === 'paused' ? 'Resume briefing' : 'Play briefing';
    setText(play.querySelector('span'), text);
    setAttr(play, 'aria-label', `${text}: ${current}`);
  }
  if (logo) { logo.onload = () => { logo.hidden = false; }; logo.onerror = () => { logo.hidden = true; }; }
  if (play) {
    // Only the page around the radar has the radio. The standalone radar has no briefings.
    play.hidden = window.parent === window;
    play.addEventListener('click', () => {
      // The page listens in this same tap, because phones only start audio inside a tap.
      const event = new CustomEvent('mf:play-briefing', { detail: current, cancelable: true });
      if (window.dispatchEvent(event) && window.parent !== window) window.parent.postMessage({ type: 'mf:play-briefing', symbol: current }, window.origin);
    });
    window.addEventListener('message', (e) => {
      if (e.origin !== window.origin || e.source !== window.parent || e.data?.type !== 'mf:briefing') return;
      if (typeof e.data.symbol !== 'string' || !['idle', 'playing', 'paused'].includes(e.data.state)) return;
      briefing = { symbol: e.data.symbol, state: e.data.state };
      label();
    });
  }
  more?.addEventListener('click', () => {
    const open = inspector.classList.toggle('open');
    more.setAttribute('aria-expanded', String(open));
  });

  window.mfOrbitView = {
    render, select, describe,
    setPaused(on) { paused = on; wake(); },
    get orbit() { return orbit; },
    get moving() { return !!frame; },
    stats,
  };
})();
