import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext, runInNewContext } from 'node:vm';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const core = read('qa89-radar-core.js'), html = read('discovery-radar.html'), index = read('index.html');
const cut = (text, from, to) => { const a = text.indexOf(from), b = text.indexOf(to, a); assert.ok(a >= 0 && b > a, `${from} is still in the file`); return text.slice(a, b); };

/* ---------- A page that is just large enough for radar-orbit.js ---------- */
class Element {
  constructor(tag) {
    Object.assign(this, { tag, children: [], parentNode: null, attributes: {}, handlers: {}, textContent: '', hidden: false });
    this.style = { setProperty(k, v) { this[k] = v; } };
    const el = this, names = () => (el.attributes.class || '').split(' ').filter(Boolean), put = list => el.setAttribute('class', list.join(' '));
    this.classList = { contains: n => names().includes(n), add: n => put([...new Set([...names(), n])]), remove: n => put(names().filter(x => x !== n)),
      toggle(n, on = !names().includes(n)) { on ? this.add(n) : this.remove(n); return on; } };
    this.dataset = new Proxy({}, { get: (_, k) => el.attributes['data-' + k], set: (_, k, v) => { el.setAttribute('data-' + k, String(v)); return true; } });
  }
  get className() { return this.attributes.class || ''; } set className(v) { this.setAttribute('class', v); }
  get isConnected() { return !!this.parentNode; }
  setAttribute(k, v) { this.attributes[k] = v; for (const f of this.watchers || []) f(); }
  getAttribute(k) { return this.attributes[k] ?? null; }
  removeAttribute(k) { delete this.attributes[k]; }
  append(...list) { for (const e of list) { e.remove(); e.parentNode = this; this.children.push(e); } }
  remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(e => e !== this); this.parentNode = null; }
  addEventListener(type, f) { (this.handlers[type] ||= []).push(f); }
  emit(type, event = {}) { for (const f of this.handlers[type] || []) f({ target: this, ...event }); }
  all() { return this.children.flatMap(e => [e, ...e.all()]); }
  matches() { return true; }
  closest(sel) { for (let e = this; e; e = e.parentNode) if (e.classList.contains(sel.slice(1))) return e; return null; }
  querySelector(sel) { return this.all().find(e => sel[0] === '.' ? e.classList.contains(sel.slice(1)) : e.tag === sel) || null; }
}

function page({ embedded = true } = {}) {
  const ids = Object.fromEntries(['stage', 'inspectorLogo', 'playBriefing', 'inspectorMore', 'inspector'].map(id => [id, new Element(id)]));
  ids.playBriefing.append(new Element('span'));
  const documentElement = new Element('html'), events = new Element('window'), posted = [];
  let now = 0, next = 1, queue = new Map(), boxes = [];
  const document = Object.assign(new Element('document'), { documentElement, hidden: false, createElement: t => new Element(t), createElementNS: (_, t) => new Element(t), getElementById: id => ids[id] || null });
  const window = { document, origin: 'https://radar.test', addEventListener: (t, f) => events.addEventListener(t, f),
    dispatchEvent(e) { let stopped = false; events.emit(e.type, { detail: e.detail, preventDefault() { stopped = true; } }); return !stopped; } };
  window.parent = embedded ? { postMessage: m => posted.push(m) } : window;
  const context = createContext(Object.assign(window, { window, console,
    CustomEvent: class { constructor(type, o) { this.type = type; this.detail = o.detail; } },
    MutationObserver: class { constructor(f) { this.f = f; } observe(el) { (el.watchers ||= []).push(this.f); } },
    ResizeObserver: class { constructor(f) { this.f = f; } observe() { boxes.push(this.f); } },
    requestAnimationFrame: f => { queue.set(next, f); return next++; }, cancelAnimationFrame: id => queue.delete(id) }));
  runInContext(read('radar-orbit-engine.js'), context);
  runInContext(read('radar-orbit.js'), context);
  return { ids, document, events, posted, view: context.mfOrbitView, root: documentElement,
    size(width, height) { for (const f of boxes) f([{ contentRect: { width, height } }]); },
    frames(n, ms = 1000 / 60) { for (let i = 0; i < n; i++) { now += ms; const run = [...queue.values()]; queue = new Map(); for (const f of run) f(now); } },
    waiting: () => queue.size,
    token: name => ids.stage.all().find(e => e.attributes['data-asset'] === name),
    at(name) { const t = context.mfOrbitView.orbit.token(name); return [t.x, t.y]; } };
}
const NAMES = ['SOL', 'JUP', 'BONK', 'PYTH', 'HNT', 'PENGU', 'JTO', 'RAY', 'ORCA', 'DRIFT'];
const reading = (symbol, more = {}) => ({ symbol, logo: symbol + '.png', reading: '+1.00%', label: symbol + ' label', tone: 'positive', level: .4, trend: '', selected: symbol === 'SOL', breath: { lo: .9, hi: 1.1, seconds: 6, level: 2 }, ...more });
const draw = (p, rows = NAMES.map(n => reading(n)), options = {}) => p.view.render(p.ids.stage, rows, { select() {}, paused: false, ...options });
function ready(options) { const p = page(options); draw(p); p.size(1314, 472); p.frames(3); return p; }
const moved = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

test('SOL stays in the center while every other token moves', () => {
  const p = ready(), sol = p.token('SOL').style.transform, before = NAMES.slice(1).map(p.at);
  p.frames(120);
  assert.equal(p.token('SOL').style.transform, sol);
  NAMES.slice(1).forEach((n, i) => assert.ok(moved(before[i], p.at(n)) > 5, n));
  assert.ok(!p.token('JUP').style.transform.includes('rotate'), 'names and logos stay upright');
});

test('Pause stops the clock and Resume goes on from the same place', () => {
  const p = ready(); p.frames(60);
  const before = p.at('ORCA');
  p.view.setPaused(true);
  assert.equal(p.waiting(), 0, 'no animation frame is left');
  p.frames(600, 100);
  assert.deepEqual(p.at('ORCA'), before);
  p.view.setPaused(false); p.frames(2);
  assert.ok(moved(before, p.at('ORCA')) < 1.5, 'no jump');
  p.frames(60);
  assert.ok(moved(before, p.at('ORCA')) > 5);
});

test('the clock stops in a hidden tab, in Spectrum and on another page, and never catches up', () => {
  const p = ready();
  const cases = [
    [() => { p.document.hidden = true; p.document.emit('visibilitychange'); }, () => { p.document.hidden = false; p.document.emit('visibilitychange'); }],
    [() => p.ids.stage.setAttribute('aria-hidden', 'true'), () => p.ids.stage.setAttribute('aria-hidden', 'false')],
    [() => p.root.classList.add('mf-inactive'), () => p.root.classList.remove('mf-inactive')],
  ];
  for (const [hide, show] of cases) {
    p.frames(30); const before = p.at('RAY');
    hide(); assert.equal(p.view.moving, false); assert.equal(p.waiting(), 0);
    p.frames(500, 1000);
    show(); assert.equal(p.view.moving, true);
    p.frames(2); assert.ok(moved(before, p.at('RAY')) < 1.5);
  }
});

test('a paused Orbit still shows new data and new selections', () => {
  const p = ready(); p.view.setPaused(true);
  const el = p.token('BONK'), before = p.at('BONK');
  draw(p, NAMES.map(n => reading(n, n === 'BONK' ? { reading: '-9.50%', tone: 'negative', selected: true } : { selected: false })), { paused: true });
  assert.equal(p.token('BONK'), el, 'the element, and with it the focus, is kept');
  assert.equal(el.querySelector('.tokenReading').textContent, '-9.50%');
  assert.equal(el.attributes['data-tone'], 'negative');
  assert.deepEqual(p.at('BONK'), before);
  assert.equal(p.waiting(), 0);
});

test('one token is selected, and a refresh or a rotation keeps it', () => {
  const chosen = [], p = page(), options = { select: n => chosen.push(n) };
  draw(p, undefined, options); p.size(1314, 472); p.frames(2);
  p.ids.stage.children[0].emit('click', { target: p.token('PYTH').querySelector('.tokenLogo') });
  const pressed = () => NAMES.filter(n => p.token(n).attributes['aria-pressed'] === 'true');
  assert.deepEqual([chosen, pressed()], [['PYTH'], ['PYTH']]);
  draw(p, NAMES.map(n => reading(n, { selected: n === 'PYTH' })), options); p.size(595, 271); p.frames(2);
  assert.deepEqual(pressed(), ['PYTH']);
  assert.ok(p.token('PYTH').classList.contains('selected'));
});

test('tokens are real buttons in a steady order with a full label', () => {
  const p = ready(), order = () => p.ids.stage.all().filter(e => e.tag === 'button').map(e => e.attributes['data-asset']);
  assert.deepEqual(order(), NAMES);
  p.frames(300); draw(p);
  assert.deepEqual(order(), NAMES, 'motion and new data do not change the focus order');
  for (const n of NAMES) assert.equal(p.token(n).attributes['aria-label'], n + ' label');
  assert.equal(p.ids.stage.all().filter(e => e.attributes['aria-live']).length, 0, 'motion is never announced');
});

test('only a mouse that moves holds a token, a touch holds it until the finger is lifted', () => {
  const p = ready(), scene = p.ids.stage.children[0], held = n => p.view.orbit.token(n).held;
  const mouse = (n, x) => scene.emit('pointermove', { target: p.token(n), pointerType: 'mouse', clientX: x, clientY: 5 });
  mouse('HNT', 10); assert.ok(held('HNT'));
  mouse('RAY', 10); assert.ok(held('HNT') && !held('RAY'), 'a resting mouse changes nothing');
  mouse('RAY', 11); assert.ok(!held('HNT') && held('RAY'));
  scene.emit('pointerleave'); assert.ok(!held('RAY'));
  scene.emit('pointerdown', { target: p.token('JTO') }); assert.ok(held('JTO'));
  p.events.emit('pointerup'); assert.ok(!held('JTO'));
});

test('tokens can appear, disappear and have no data', () => {
  const p = ready();
  draw(p, NAMES.slice(0, 7).map(n => reading(n, n === 'JTO' ? { reading: '—', tone: 'unknown', level: 0, breath: null, logo: '' } : {})));
  p.frames(5);
  assert.equal(p.token('DRIFT'), undefined);
  assert.equal(p.token('JTO').attributes['data-tone'], 'unknown');
  assert.equal(p.token('JTO').attributes['data-compression'], 'unknown');
  draw(p); p.frames(5);
  assert.ok(p.token('DRIFT'));
  assert.ok(p.view.orbit.clearance().pair > 0);
});

test('the briefing button follows the player of the page and is hidden without that page', () => {
  const p = ready(), play = p.ids.playBriefing, text = () => play.querySelector('span').textContent;
  p.view.describe('ORCA', 'orca.png');
  assert.equal(play.hidden, false); assert.equal(text(), 'Play briefing');
  const message = data => p.events.emit('message', { origin: 'https://radar.test', source: p.view && p.posted && p.document && p.parent, data });
  play.emit('click');
  assert.deepEqual(p.posted.map(m => [m.type, m.symbol]), [['mf:play-briefing', 'ORCA']]);
  p.events.addEventListener('mf:play-briefing', e => e.preventDefault()); play.emit('click');
  assert.equal(p.posted.length, 1, 'the page answered inside the tap, so no message is needed');
  message({ type: 'mf:briefing', symbol: 'ORCA', state: 'playing' });
  assert.equal(text(), 'Play briefing', 'a message from another window is ignored');
  assert.equal(page({ embedded: false }).ids.playBriefing.hidden, true);
});

/* ---------- What the numbers mean ---------- */
const readings = ({ data, metric = 'vs SOL', period = '24H', selected = 'SOL', states = {} }) => runInNewContext(
  'const ' + cut(core, 'fmt = (v) =>', 'esc = (s)') + 'end = 0;' + cut(core, '    function val(a)', '    let volumeHistory=') + cut(core, '    function orbitReading(a)', '    function draw() {') + ';data.map(orbitReading)',
  { data, metric, period, selected, snapshot: false, sonarAsOf: '2026-01-02', sonarState: n => states[n] || null, sonarProfiles: [0, 1, 2, 3, 4].map(level => ({ lo: .9, hi: 1.1, seconds: 4 + level })),
    amplifiedPerformance: v => Math.abs(v), known: Number.isFinite });

test('vs SOL: sign, color and SOL as its own USD change', () => {
  const [sol, up, down, none] = readings({ data: [{ n: 'SOL', own: { '24H': -3.82 }, v: 0, vol: 4 }, { n: 'ORCA', v: 7.18, vol: 45 }, { n: 'JTO', v: -.37, vol: 15 }, { n: 'RAY', v: null, vol: null }], selected: 'JTO', states: { JTO: { level: 1, label: 'Compressing', day: '2026-01-01' } } });
  assert.deepEqual([sol, up, down, none].map(r => r.tone), ['anchor', 'positive', 'negative', 'unknown']);
  assert.match(sol.label, /^SOL -3\.82% · 24H USD change · /); assert.match(sol.reading, /-3\.82%/);
  assert.match(up.reading, /\+7\.18%/); assert.match(down.reading, /-0\.37%/); assert.match(down.label, /^JTO -0\.37% · 24H vs SOL · Compressing · 2026-01-01$/);
  assert.ok(up.level > down.level); assert.equal(none.level, 0);
  assert.deepEqual([sol, up, down, none].map(r => r.selected), [false, false, true, false]);
  assert.ok(down.breath && !up.breath, 'only a known compression state breathes');
  assert.ok([sol, up, down, none].every(r => r.trend === ''));
});

test('Volume activity: the number has no sign, an arrow shows the direction against SOL', () => {
  const [sol, up, down, none] = readings({ metric: 'Volume activity', data: [{ n: 'SOL', v: 0, vol: 4.66 }, { n: 'ORCA', v: 7.18, vol: 60 }, { n: 'JTO', v: -.37, vol: 15.68 }, { n: 'RAY', v: 1, vol: null }] });
  assert.deepEqual([sol, up, down, none].map(r => r.trend), ['', 'up', 'down', '']);
  assert.ok([sol, up, down].every(r => !/[+-]/.test(r.reading)));
  assert.equal(up.level, 1); assert.ok(down.level > .3 && down.level < .32);
  assert.equal(none.tone, 'unknown');
  assert.match(down.label, /Relative performance -0\.37%/);
});

/* ---------- How the pages load it ---------- */
test('less motion: still from the start, follows the setting, and the visitor can still start it', () => {
  const end = 'lessMotion.addEventListener?.("change",follow);follow();', code = cut(core, '    function setMotion(stopped)', end) + end + '}';
  const start = matches => { let change; const media = { matches, addEventListener: (_, f) => { change = f; } }, button = new Element('button'), stage = new Element('div');
    const context = createContext({ paused: false, panorama: true, qa37CanvasEnabled: false, qa78Pixi: false, matchMedia: () => media, window: {}, $: id => id === 'motion' ? button : stage });
    runInContext(code, context);
    return { context, button, set(v) { media.matches = v; change(); } }; };
  const a = start(true);
  assert.equal(a.context.paused, true, 'still on the first draw');
  a.button.onclick(); assert.equal(a.context.paused, false, 'the button wins');
  const b = start(false);
  assert.equal(b.context.paused, false); b.set(true); assert.equal(b.context.paused, true); b.set(false); assert.equal(b.context.paused, false);
  b.button.onclick(); b.set(true); b.set(false); assert.equal(b.context.paused, true, 'a visitor who paused stays paused');
});

test('the radar inside the page is the same document as the standalone radar', () => {
  const copy = index.match(/ srcdoc="([^"]*)"/)[1].replaceAll('&quot;', '"').replaceAll('&#x27;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
  assert.equal(copy, html);
  const order = ['/radar-orbit-engine.js', '/radar-orbit.js', '/qa89-radar-core.js'].map(n => html.indexOf(`src="${n}`));
  assert.ok(order.every(i => i > 0) && order[0] < order[1] && order[1] < order[2], 'the Orbit is there before the core starts');
  assert.ok(!index.replace(/ srcdoc="[^"]*"/, '').includes('/radar-orbit'), 'Chart Labs and Radio do not load the Orbit');
});

test('the Orbit only draws: no audio, no requests, no analytics, and every picture is named after its content', async () => {
  const { contentHash } = await import('../scripts/version-assets.mjs');
  for (const name of ['radar-orbit-engine.js', 'radar-orbit.js']) assert.doesNotMatch(read(name), /AudioContext|new Audio|fetch\(|XMLHttp|localStorage|gtag|mfTrack|getBoundingClientRect|offsetWidth/, name);
  const css = read('radar-orbit.css') + read('radar-panel.css'), art = [...new Set(css.match(/\/assets\/orbit\/[\w.-]+/g))], cached = new Set(JSON.parse(read('vercel.json')).headers.map(r => r.source));
  assert.ok(art.length > 10);
  for (const file of art) {
    assert.ok(cached.has(file), `${file} is cached for a year`);
    assert.ok(file.includes('-' + contentHash(file.slice(1), readFileSync(new URL('..' + file, import.meta.url))) + '.'), file);
  }
});
