import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const Sonar = require('../sonar-v14.js');
// Golden output produced by Slushy's original V14 web/app.js (SlushyMarkets tag sonar-v14-rc1)
// on the same synthetic candles. Preserve the original fixture and sound design.
const golden = JSON.parse(readFileSync(new URL('./fixtures/sonar-v14-golden.json', import.meta.url), 'utf8'));
const plain = value => JSON.parse(JSON.stringify(value));

test('calculate matches V14 on every candle', () => {
  assert.deepEqual(plain(Sonar.calculate(golden.candles)), golden.bars);
});

test('fixture covers compression, release and breakout states', () => {
  assert.ok(golden.bars.some(b => b.compressed));
  assert.ok(golden.bars.some(b => b.release));
  assert.ok(golden.bars.some(b => !b.compressed && b.frozen && b.distance > 0));
  assert.ok(golden.bars.some(b => b.pulseCross));
});

test('persistence pulses match V14 across the whole replay', () => {
  const bars = Sonar.calculate(golden.candles);
  let state = null, phase = 1, beat = 0;
  bars.forEach((bar, i) => {
    const r = Sonar.planPulses(bar, state, phase, beat);
    state = r.state; phase = r.phase; beat = r.beatIndex;
    // Node 22 and 24 round the tempo curve differently, in the last few
    // digits only. Compare times to one picosecond and phase to 1e-12.
    // Event count, order, voices, frequency, gain and beat index stay exact.
    const expected = golden.pulses[i], label = 'candle ' + i;
    const { phase: actualPhase, events, ...rest } = plain(r);
    const { phase: targetPhase, events: targetEvents, ...target } = expected;
    assert.deepEqual(rest, target, label);
    assert.ok(Math.abs(actualPhase - targetPhase) < 1e-12, label + ' phase');
    assert.equal(events.length, targetEvents.length, label);
    events.forEach(({ at, duration, ...note }, j) => {
      const { at: start, duration: length, ...reference } = targetEvents[j];
      assert.deepEqual(note, reference, label);
      assert.ok(Math.abs(at - start) < 1e-12, label + ' onset ' + j);
      assert.ok(Math.abs(duration - length) < 1e-12, label + ' duration ' + j);
    });
  });
});

test('wall notes, knock, echo and chimes match V14', () => {
  const bars = Sonar.calculate(golden.candles);
  bars.forEach((bar, i) => {
    assert.deepEqual(plain(Sonar.sonarEvents(bar)), golden.events[i], 'events ' + i);
    assert.deepEqual(plain(Sonar.transitionCue(bar, bars[i - 1] ?? null)), golden.cues[i], 'cue ' + i);
  });
});

test('V14 timing limits: echo cap 370 ms, pulse floors 55 ms and 24 ms', () => {
  assert.equal(Sonar.echoCap, .370);
  assert.equal(Sonar.candleInterval, 520);
  assert.ok(Math.abs(Sonar.delay({ distance: 1e6, frozen: { top: 2, bottom: 1 }, close: 9 }) - .370) < 1e-9);
  assert.ok(Math.abs(Sonar.pulseTempo({ pulseState: 'compression', pulseBars: 14, pulseBias: 0 }).interval - .055) < 1e-9);
  assert.ok(Math.abs(Sonar.pulseTempo({ pulseState: 'released', pulseBars: 35, pulseBias: 0 }).interval - .024) < 1e-9);
});
