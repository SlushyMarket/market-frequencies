import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Runs the real radio-studio.js against a small stand-in page. The page has no animation frames, timers or
// audio classes, so the script would throw if the waveform started to use any of them.
const source = readFileSync(new URL('../radio-studio.js', import.meta.url), 'utf8');
const FLAT = 'M0 12H240', LAYERS = ['far', 'near', 'body', 'glow', 'line', 'core'];

// A reading in the player's own format: 256 samples, 12 is the middle, 11 is full scale.
const reading = (level, cycles) => Array.from({ length: 256 }, (_, i) =>
  `${i ? 'L' : 'M'}${(i * 240 / 255).toFixed(1)} ${(12 + Math.sin(i / 255 * Math.PI * 2 * cycles) * level * 11).toFixed(1)}`).join(' ');

function radio({ reducedMotion = false } = {}) {
  const watchers = [];
  let writes = 0;
  const node = () => {
    const attributes = {}, style = {};
    return {
      attributes, textContent: '', hidden: true, dataset: {}, children: [], classList: { add() {} },
      style: Object.assign(style, { getPropertyValue: name => style[name] ?? '', setProperty: (name, value) => { style[name] = value; } }),
      getAttribute: name => attributes[name] ?? null,
      setAttribute(name, value) { attributes[name] = String(value); writes++; },
    };
  };
  const nodes = {}, byId = id => nodes[id] ??= node();
  const layers = LAYERS.map(node), wave = { children: layers }, lamps = [node(), node()];
  byId('hifi').querySelector = () => wave;
  byId('hifi').querySelectorAll = () => lamps;
  byId('hifiWavePath').attributes.d = FLAT;
  vm.runInNewContext(source, {
    document: { getElementById: byId },
    matchMedia: () => ({ matches: reducedMotion }),
    MutationObserver: class { constructor(run) { this.run = run; } observe(target) { watchers.push([target, this.run]); } },
  });
  return {
    show(d) {
      byId('hifiWavePath').attributes.d = d;
      writes = 0;
      for (const [target, run] of watchers) if (target === byId('hifiWavePath')) run();
      return writes;
    },
    drawn: () => Object.fromEntries(LAYERS.map((name, i) => [name, layers[i].attributes.d])),
  };
}
const allFlat = Object.fromEntries(LAYERS.map(name => [name, FLAT]));

test('every waveform layer is flat again after the sound stops', () => {
  for (let active = 1; active <= 6; active++) {
    const page = radio();
    for (let i = 0; i < active; i++) page.show(reading(.4, 2 + i));
    assert.notEqual(page.drawn().line, FLAT, 'the waveform is drawn while there is sound');
    for (let i = 0; i < 8; i++) page.show(FLAT);
    assert.deepEqual(page.drawn(), allFlat, `${active} readings with sound, then 8 without`);
  }
});

test('a pause in speech clears the trails within four readings, and then nothing is redrawn', () => {
  const page = radio(), quiet = reading(.005, 3);
  for (let i = 0; i < 4; i++) page.show(reading(.4, 2 + i));
  for (let i = 0; i < 4; i++) page.show(quiet);
  assert.deepEqual(page.drawn(), allFlat);
  for (let i = 0; i < 20; i++) assert.equal(page.show(i % 2 ? quiet : FLAT), 0);
});

test('a new station does not keep the waveform of the one before it', () => {
  for (const gap of [0, 1, 2, 3, 8]) {
    const page = radio(), old = new Set();
    for (let i = 0; i < 4; i++) { page.show(reading(.5, 2 + i)); old.add(page.drawn().line); }
    for (let i = 0; i < gap; i++) page.show(FLAT);
    for (let i = 0; i < 4; i++) page.show(reading(.3, 20 + i));
    for (const [name, d] of Object.entries(page.drawn())) assert.ok(!old.has(d), `${name}, ${gap} silent readings between`);
    for (let i = 0; i < 8; i++) page.show(FLAT);
    assert.deepEqual(page.drawn(), allFlat);
  }
});

test('with reduced motion the trails are never drawn', () => {
  const page = radio({ reducedMotion: true });
  for (let i = 0; i < 4; i++) {
    page.show(reading(.4, 2 + i));
    const { far, near, line } = page.drawn();
    assert.deepEqual([far, near], [FLAT, FLAT]);
    assert.notEqual(line, FLAT);
  }
  for (let i = 0; i < 8; i++) page.show(FLAT);
  assert.deepEqual(page.drawn(), allFlat);
});
