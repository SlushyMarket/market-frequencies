import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { createVoice, bars, FLOOR, HOLD } = require('../radio-host.js');
const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const source = read('radio-host.js'), html = read('index.html'), css = read('radio-studio.css');
const MOUTHS = ['idle', 'closed', 'small', 'medium', 'wide', 'round', 'smile', 'teeth'];

/** Same numbers on every run. */
function dice(seed = 7) { return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; }
/** Plays readings, one every 33 ms, and returns every pose with its time. peak(ms) gives the loudness. */
function play(peak, ms, { volume = 1, seed, voice = createVoice({ random: dice(seed) }), from = 0 } = {}) {
  const poses = [];
  for (let t = 0; t < ms; t += 33) poses.push({ t: from + t, ...voice.step(peak(t), volume, from + t) });
  return poses;
}
/** Loudness like speech: syllables of about 200 ms with short pauses. */
const speech = t => t % 2400 > 2000 ? 0 : .5 * Math.max(0, Math.sin(t / 64)) ** 2 + .02;
function changes(poses, key = 'mouth') {
  const out = [];
  for (const pose of poses) if (pose[key] !== out.at(-1)?.value) out.push({ value: pose[key], t: pose.t });
  return out;
}

test('without a signal the host rests: friendly smile, open eyes, no light', () => {
  const rest = { mouth: 'idle', eyes: 'open', brows: 0, light: 0 };
  const voice = createVoice({ random: dice() });
  assert.deepEqual({ ...voice.step(null, 1, 0) }, rest);
  play(speech, 3000, { voice });
  assert.deepEqual({ ...voice.step(null, 1, 3000) }, rest, 'at once, also in the middle of a word');
  play(speech, 3000, { voice, from: 4000 });
  assert.deepEqual({ ...voice.step(.5, 0, 7000) }, rest, 'volume 0');
  play(speech, 3000, { voice, from: 8000 });
  assert.deepEqual({ ...voice.rest() }, rest);
});

test('silence never opens the mouth', () => {
  for (const quiet of [0, FLOOR / 2, FLOOR]) {
    const poses = play(() => quiet, 20000);
    assert.deepEqual([...new Set(poses.map(p => p.mouth))], ['idle']);
    assert.ok(poses.every(p => p.light === 0 && p.brows === 0));
  }
});

test('a short pause closes the mouth, a long one brings the smile back', () => {
  const poses = play(t => t < 1500 ? speech(t) : 0, 4000), after = ms => poses.find(p => p.t >= 1500 + ms);
  assert.equal(after(450).mouth, 'closed');
  assert.equal(after(1000).mouth, 'closed');
  assert.equal(after(1700).mouth, 'idle');
  assert.equal(after(1700).light, 0);
});

test('a louder voice opens the mouth wider', () => {
  // The first second is loud, so the rest is measured against it. Each value is in the middle of its range,
  // because a mouth closes later than it opens.
  const at = loud => {
    const seen = play(t => t < 1000 ? .8 : loud, 3000, { seed: 3 }).filter(p => p.t > 1600).map(p => p.mouth);
    return seen.at(-1);
  };
  assert.equal(at(FLOOR + .001), 'closed');
  assert.equal(at(.06), 'small');
  assert.equal(at(.2), 'medium');
  assert.equal(at(.75), 'wide');
});

test('speech uses the mouths of the artwork without flicker', () => {
  const poses = play(speech, 60000), mouths = changes(poses);
  for (const { value } of mouths) assert.ok(MOUTHS.includes(value), value);
  assert.ok(new Set(mouths.map(m => m.value)).size >= 6, 'more than three poses in a minute');
  for (let i = 1; i < mouths.length - 1; i++) {
    assert.ok(mouths[i + 1].t - mouths[i].t >= HOLD, `${mouths[i].value} was shown for ${mouths[i + 1].t - mouths[i].t} ms`);
  }
  assert.ok(HOLD >= 70 && HOLD <= 120);
  const perSecond = mouths.length / 60;
  assert.ok(perSecond > 2 && perSecond < 9, perSecond + ' changes per second');
});

test('a level that trembles at a limit does not switch the mouth', () => {
  for (const middle of [.1, .15, .25, .35, .5, .65, .8]) {
    const poses = play(t => t < 600 ? .9 : middle + (t / 33 % 2 ? .015 : -.015), 6000).filter(p => p.t > 1500);
    assert.ok(changes(poses).length <= 3, middle + ': ' + changes(poses).length);
  }
});

test('the volume does not change how the host speaks', () => {
  // Quiet parts are silence or stay above the floor at every volume used here, because the floor counts after the volume.
  const words = t => speech(t) && .06 + speech(t) * .8;
  const full = play(words, 20000, { seed: 5 }).map(p => p.mouth + p.eyes);
  for (const volume of [.5, .25]) {
    // The player reads the signal after its volume.
    assert.deepEqual(play(t => words(t) * volume, 20000, { volume, seed: 5 }).map(p => p.mouth + p.eyes), full);
  }
  assert.ok(changes(play(t => speech(t) * .1, 20000, { volume: .1 })).length > 30, 'also at volume 10%');
});

test('the host blinks every 3 to 7 seconds: half, shut, half, open', () => {
  const blinks = [], list = changes(play(speech, 120000), 'eyes');
  assert.equal(list[0].value, 'open');
  for (let i = 1; i + 3 < list.length; i += 4) {
    assert.deepEqual(list.slice(i, i + 4).map(e => e.value), ['half', 'shut', 'half', 'open']);
    const took = list[i + 3].t - list[i].t;
    assert.ok(took >= 120 && took <= 200, 'a blink of ' + took + ' ms');
    blinks.push(list[i].t);
  }
  assert.ok(blinks.length >= 17 && blinks.length <= 40);
  for (let i = 1; i < blinks.length; i++) {
    const gap = blinks[i] - blinks[i - 1];
    assert.ok(gap >= 3000 && gap <= 7300, 'a gap of ' + gap + ' ms');
  }
});

test('light and brows follow the loudness and stay in their range', () => {
  const poses = play(speech, 20000);
  assert.ok(poses.every(p => p.light >= 0 && p.light <= 1));
  assert.ok(Math.max(...poses.map(p => p.light)) > .5);
  assert.ok(poses.every(p => p.brows >= 0 && p.brows <= 5));
});

test('a long gap between two readings, as in a hidden tab, does no harm', () => {
  const voice = createVoice({ random: dice() });
  play(speech, 2000, { voice });
  const pose = voice.step(.4, 1, 900000);
  assert.ok(MOUTHS.includes(pose.mouth) && pose.eyes === 'open' && pose.light <= 1);
});

test('the meter shows the loudest sample of each part of the reading', () => {
  const points = Array.from({ length: 64 }, (_, i) => [String(i), i === 10 ? '1' : '12']).flat();
  const heights = bars(points, 32);
  assert.equal(heights.length, 32);
  assert.equal(heights[5], 1);
  assert.equal(heights.filter(Boolean).length, 1);
});

test('the page part has no clock and never touches the audio', () => {
  assert.doesNotMatch(source, /setTimeout|setInterval|requestAnimationFrame/);
  // The lights on the orbit are animations of the page. They are the only thing this file plays.
  const lights = 'live ? light.play() : light.pause()';
  assert.equal(source.split(lights).length, 2);
  assert.doesNotMatch(source.replace(lights, ''), /AudioContext|createAnalyser|getUserMedia|new Audio|\.play\(|\.volume\b|fetch\(/);
});

test('every picture of the Radio exists, carries its own hash and is cached for good', () => {
  const pieces = [...source.matchAll(/\['([a-z-]+)', \d+, \d+, \d+, \d+, '([0-9a-f]{12})'/g)].map(m => `/assets/radio/host-${m[1]}-${m[2]}.webp`);
  assert.equal(pieces.length, 19);
  const named = (source + css + html).match(/\/assets\/radio\/radio-[a-z-]+-[0-9a-f]{12}\.webp/g);
  const kept = new Set(JSON.parse(read('vercel.json')).headers
    .filter(rule => rule.headers.some(h => /immutable/.test(h.value))).map(rule => rule.source));
  for (const url of new Set([...pieces, ...named])) {
    const file = new URL('..' + url, import.meta.url);
    assert.ok(existsSync(file), url);
    assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 12), url.slice(-17, -5), url);
    assert.ok(kept.has(url), url + ' has no cache rule');
  }
});

test('the pieces stay on the square of the picture and in their order', () => {
  const pieces = [...source.matchAll(/\['([a-z-]+)', (\d+), (\d+), (\d+), (\d+), '/g)].map(m => [m[1], ...m.slice(2).map(Number)]);
  for (const [name, x, y, w, h] of pieces) assert.ok(x + w <= 1254 && y + h <= 1254, name);
  const at = name => pieces.findIndex(p => p[0] === name);
  for (const mouth of MOUTHS) assert.ok(at(mouth) > at('headphones-head') && at(mouth) < at('mic'), mouth);
  assert.ok(at('hoodie') === 0 && at('ear-glow') < at('hand-ear') && at('mixer') < at('hand-desk'));
});

test('the portal is decoration, and the still picture is there without the script', () => {
  const stage = html.slice(html.indexOf('<div class="radioStage"'), html.indexOf('<button id="radioMotion"'));
  assert.match(stage, /^<div class="radioStage" aria-hidden="true">/);
  assert.match(stage, /<div class="radioHost"><img src="[^"]+" width="960" height="960" alt="" loading="lazy"/);
  assert.doesNotMatch(stage, /<(button|a|input)\b/);
  assert.match(css, /\.radioStage\{[^}]*pointer-events:none/);
  assert.ok(html.indexOf('/radio-host.js') < html.indexOf('/radio-studio.js'), 'the host is ready before the first reading');
});
