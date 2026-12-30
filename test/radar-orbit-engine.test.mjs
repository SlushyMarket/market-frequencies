import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const engine = createRequire(import.meta.url)('../radar-orbit-engine.js');
const NAMES = ['JUP', 'BONK', 'PYTH', 'HNT', 'PENGU', 'JTO', 'RAY', 'ORCA', 'DRIFT'];
// The space of the Orbit on a wide desktop, a laptop, a tablet, and on phones in both directions.
const SIZES = [[1868, 754], [1314, 472], [976, 395], [732, 648], [362, 414], [292, 239], [595, 271], [424, 241]];
const MINUTE = 60;
const place = t => [t.x, t.y], gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Runs the orbit and keeps the smallest free space it ever had. */
function run(orbit, seconds, each) {
  const min = { pair: Infinity, sun: Infinity, edge: Infinity };
  for (let i = 0, n = Math.round(seconds * 10); i < n; i++) {
    each?.(i);
    orbit.step(.1);
    const c = orbit.clearance();
    for (const k in min) min[k] = Math.min(min[k], c[k]);
  }
  return min;
}

test('no token touches another token, SOL or the border in 40 minutes of motion', () => {
  let total = 0;
  for (const [width, height] of SIZES) for (const start of [0, 977, 40321]) {
    const orbit = engine.create({ names: NAMES, width, height, start });
    const min = run(orbit, 100); total += 100;
    assert.ok(!orbit.layout.tight, `${width}x${height} has a full layout`);
    assert.ok(min.pair > 2 && min.sun > 2 && min.edge >= 0, `${width}x${height} from ${start}: ${JSON.stringify(min)}`);
  }
  assert.ok(total >= 40 * MINUTE);
});

test('holding tokens at any moment never causes a collision, and the orbit goes on afterwards', () => {
  for (const [index, [width, height]] of SIZES.entries()) {
    const orbit = engine.create({ names: NAMES, width, height }), random = engine.seeded('hold' + index);
    let held = null;
    const min = run(orbit, 5 * MINUTE, i => {
      if (i % 23 === 0 && random() < .7) { if (held) orbit.hold(held, false); held = random() < .6 ? NAMES[Math.floor(random() * 9)] : null; if (held) orbit.hold(held, true); }
    });
    assert.ok(min.pair > 0 && min.sun > 0 && min.edge >= 0, `${width}x${height}: ${JSON.stringify(min)}`);
    for (const name of NAMES) orbit.hold(name, false);
    run(orbit, 60);
    assert.ok(orbit.pace > .99 && orbit.tokens.every(t => t.late === 0), 'every token is back on its schedule');
  }
});

test('a held token stays in place for as long as it is held', () => {
  const orbit = engine.create({ names: NAMES, width: 1314, height: 472 });
  run(orbit, 5); orbit.hold('ORCA', true); run(orbit, 2);
  const before = place(orbit.token('ORCA'));
  run(orbit, 30);
  assert.ok(gap(before, place(orbit.token('ORCA'))) < .5);
  assert.ok(orbit.pace < .01, 'the others wait instead of running into it');
});

test('every token moves by itself: own place, own speed, never as one picture', () => {
  const orbit = engine.create({ names: NAMES, width: 1314, height: 472 });
  assert.deepEqual([...new Set(orbit.tokens.map(t => t.lane))].sort(), [0, 1], 'a wide screen has two orbits');
  assert.notEqual(Math.sign(orbit.layout.lanes[0].tilt), Math.sign(orbit.layout.lanes[1].tilt), 'the orbits lean to different sides');
  const from = orbit.tokens.map(place), distance = () => gap(place(orbit.token('JUP')), place(orbit.token('BONK')));
  const spread = [distance()], speeds = new Set();
  for (let i = 0; i < 30; i++) { run(orbit, 1); spread.push(distance()); }
  orbit.tokens.forEach((t, i) => { assert.ok(gap(from[i], place(t)) > 20, `${t.name} moved`); speeds.add(t.velocity.toFixed(5)); });
  assert.equal(speeds.size, 9);
  assert.ok(Math.max(...spread) - Math.min(...spread) > 20, 'distances between tokens change');
  for (const lane of orbit.layout.lanes) assert.ok(lane.period >= 60 && lane.period <= 180);
});

test('the frame rate does not change the motion', () => {
  const after = hz => { const o = engine.create({ names: NAMES, width: 1314, height: 472 }); for (let i = 0; i < 20 * hz; i++) o.step(1 / hz); return o.tokens.map(place); };
  const sixty = after(60);
  for (const hz of [30, 90, 120, 144]) after(hz).forEach((p, i) => assert.ok(gap(p, sixty[i]) < .5, `${hz} Hz`));
});

test('a long gap between two frames is not caught up', () => {
  const orbit = engine.create({ names: NAMES, width: 1314, height: 472 }), before = orbit.tokens.map(place);
  orbit.step(3600);
  // One step is at most a quarter of a second of motion.
  orbit.tokens.forEach((t, i) => assert.ok(gap(before[i], place(t)) < 10));
});

test('the same token always starts in the same way', () => {
  const [a, b] = [1, 2].map(() => engine.create({ names: NAMES, width: 1314, height: 472, start: 11 }));
  run(a, 50); run(b, 50);
  assert.deepEqual(a.tokens.map(place), b.tokens.map(place));
});

test('rotation and resizing keep the order, the time and the free space', () => {
  const orbit = engine.create({ names: NAMES, width: 362, height: 414 });
  run(orbit, 30);
  const clock = orbit.clock, lane = orbit.tokens.map(t => t.slot);
  for (const [w, h] of [[595, 271], [1314, 472], [362, 414]]) {
    orbit.resize(w, h);
    const c = orbit.clearance();
    assert.ok(c.pair > 0 && c.sun > 0 && c.edge >= 0, `${w}x${h}`);
  }
  assert.equal(orbit.clock, clock);
  assert.equal(new Set(orbit.tokens.map(t => t.lane + ':' + t.slot)).size, 9);
  assert.equal(lane.length, 9);
  assert.equal(orbit.resize(362, 414), false, 'the same size changes nothing');
});

test('any number of tokens fits, and a refresh with the same tokens moves nothing', () => {
  const many = Array.from({ length: 16 }, (_, i) => 'T' + i);
  for (const [width, height] of [[1314, 472], [362, 414]]) for (let n = 0; n <= many.length; n++) {
    const orbit = engine.create({ names: many.slice(0, n), width, height });
    assert.equal(orbit.tokens.length, n);
    if (n && !orbit.layout.tight) { const min = run(orbit, 20); assert.ok(min.pair > 0 && min.sun > 0 && min.edge >= 0, `${n} tokens at ${width}x${height}: ${JSON.stringify(min)}`); }
  }
  const orbit = engine.create({ names: NAMES, width: 1314, height: 472 });
  run(orbit, 12);
  const before = orbit.tokens.map(place);
  assert.equal(orbit.setNames([...NAMES]), false);
  assert.deepEqual(orbit.tokens.map(place), before);
  orbit.setNames(NAMES.slice(0, 8));
  assert.equal(orbit.token('DRIFT'), undefined);
  assert.ok(orbit.clearance().pair > 0);
});

test('SOL is about twice the size of a token and tokens use the width of a wide screen', () => {
  for (const [width, height] of SIZES) {
    const { bubble, sun, lanes } = engine.solve(width, height, 9);
    assert.ok(sun / bubble >= 1.7 && sun / bubble <= 2.3, `${width}x${height}: ${sun / bubble}`);
    assert.ok((2 * lanes[0].rx + bubble) / width > .85, `${width}x${height} uses the width`);
  }
});
