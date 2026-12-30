import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Runs the real radio-studio.js against a small stand-in page with a player that, like the real one, leaves the
// slider alone while it has focus and reports a new position only some time after a jump.
const source = readFileSync(new URL('../radio-studio.js', import.meta.url), 'utf8');
const clock = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

function radio({ total = 30, at = 0 } = {}) {
  const watchers = [], nodes = {}, seeks = [];
  let time = 1000;
  const node = () => {
    const attributes = {}, style = {};
    return {
      attributes, textContent: '', hidden: true, disabled: false, value: '0', dataset: {}, children: [], classList: { add() {} },
      style: Object.assign(style, { getPropertyValue: name => style[name] ?? '', setProperty: (name, value) => { style[name] = value; } }),
      getAttribute: name => attributes[name] ?? null,
      setAttribute(name, value) { attributes[name] = String(value); },
    };
  };
  const byId = id => nodes[id] ??= node();
  const document = { getElementById: byId, activeElement: null };
  byId('hifi').querySelector = () => null;
  byId('hifi').querySelectorAll = () => [];
  byId('hifiSeek').dispatchEvent = event => { assert.equal(event.type, 'input'); seeks.push(Number(byId('hifiSeek').value)); };
  vm.runInNewContext(source, {
    document, matchMedia: () => ({ matches: false }), Date: { now: () => time },
    Event: class { constructor(type) { this.type = type; } },
    MutationObserver: class { constructor(run) { this.run = run; } observe(target) { watchers.push([target, this.run]); } },
  });
  const seek = byId('hifiSeek'), page = {
    seek, seeks,
    // The player's own report. It moves the slider only while the slider has no focus.
    report(seconds) {
      byId('progress').value = String(seconds / total);
      if (document.activeElement !== seek) seek.value = byId('progress').value;
      byId('elapsed').textContent = total ? `${clock(seconds)} / ${clock(total)} · −0:00` : 'Ready';
      for (const [target, run] of watchers) if (target === byId('elapsed')) run();
    },
    wait: ms => { time += ms; },
    focus() { document.activeElement = seek; seek.onfocus(); },
    key(key, more = {}) {
      const event = { key, prevented: false, preventDefault() { this.prevented = true; }, ...more };
      seek.onkeydown(event);
      return event.prevented;
    },
    seconds: () => Number(seek.value) * total,
    spoken: () => seek.attributes['aria-valuetext'],
  };
  page.report(at);
  return page;
}
const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < .05, `${message ?? 'position'}: ${actual}, expected ${expected}`);

test('arrow keys move one second and page keys five, in both directions', () => {
  for (const [key, change] of [['ArrowRight', 1], ['ArrowUp', 1], ['ArrowLeft', -1], ['ArrowDown', -1], ['PageUp', 5], ['PageDown', -5]]) {
    const page = radio({ at: 12 });
    page.focus();
    assert.equal(page.key(key), true, key);
    near(page.seconds(), 12 + change, key);
    near(page.seeks[0] * 30, 12 + change, 'the player gets the same position');
    assert.equal(page.seeks.length, 1);
  }
});

test('a key starts from where the audio is, not from where the slider was left', () => {
  const page = radio({ at: 5 });
  page.focus();
  page.wait(10000);
  page.report(15);
  near(page.seconds(), 15, 'the slider follows while it has focus');
  page.key('ArrowRight');
  near(page.seconds(), 16);
});

test('quick presses add up before the player has reported the first one', () => {
  const page = radio({ at: 4 });
  page.focus();
  for (let i = 0; i < 6; i++) { page.key('ArrowRight'); page.wait(70); page.report(4); }
  near(page.seconds(), 10);
});

test('the slider stays between start and end', () => {
  const page = radio({ at: 2 });
  page.focus();
  page.key('PageDown');
  assert.equal(page.seconds(), 0);
  page.key('End');
  assert.equal(page.seconds(), 30);
  page.key('ArrowRight');
  assert.equal(page.seconds(), 30);
  page.key('Home');
  assert.equal(page.seconds(), 0);
});

test('other keys, shortcuts and an empty player are left to the browser', () => {
  const page = radio({ at: 8 });
  page.focus();
  for (const key of ['Tab', 'Enter', ' ', 'a', 'Escape']) assert.equal(page.key(key), false, key);
  for (const more of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }]) assert.equal(page.key('ArrowRight', more), false);
  assert.equal(page.seeks.length, 0);
  const empty = radio({ total: 0 });
  empty.focus();
  assert.equal(empty.key('ArrowRight'), false);
  assert.equal(empty.seeks.length, 0);
});

test('the slider does not move under a finger or a held mouse button', () => {
  const page = radio({ at: 5 });
  page.focus();
  page.seek.onpointerdown();
  page.seek.value = '.5';
  page.wait(3000);
  page.report(9);
  near(page.seconds(), 15, 'held');
  page.seek.onpointerup();
  assert.equal(page.spoken(), '0:15 of 0:30');
  page.report(9);
  near(page.seconds(), 15, 'just released, the player has not caught up');
  page.wait(1000);
  page.report(16);
  near(page.seconds(), 16, 'follows again');
});

test('the position is spoken as a time and does not count along while the slider has focus', () => {
  const page = radio({ at: 3 });
  assert.equal(page.spoken(), '0:03 of 0:30');
  page.report(4);
  assert.equal(page.spoken(), '0:04 of 0:30');
  page.focus();
  page.wait(5000);
  page.report(9);
  assert.equal(page.spoken(), '0:04 of 0:30');
  page.key('PageUp');
  assert.equal(page.spoken(), '0:14 of 0:30');
});
