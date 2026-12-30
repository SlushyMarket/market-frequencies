import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../radio-studio.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

// Every declaration with the media queries around it.
function declarations() {
  const open = [], out = [];
  for (const [, text, mark] of css.matchAll(/([^{};]*)([{};])/g)) {
    if (mark === '{') { open.push(text.trim()); continue; }
    if (text.includes(':')) out.push({ text: text.trim(), rule: open.at(-1), media: open.filter(x => x.startsWith('@media')).join(' ') });
    if (mark === '}') open.pop();
  }
  assert.equal(open.length, 0);
  return out;
}

test('radio transitions and animations run only without a reduced motion preference', () => {
  const moving = declarations().filter(({ text }) => /^(?:-webkit-)?(?:transition|animation)(?:-[a-z]+)?\s*:/.test(text) && !/:\s*none\b/.test(text));
  assert.ok(moving.length >= 4, 'the stylesheet still has its transitions');
  for (const { text, rule, media } of moving) assert.match(media, /prefers-reduced-motion:\s*no-preference/, `${rule} { ${text} }`);
});

test('previous and next keep a 44 px column on the narrowest screens', () => {
  const narrow = declarations().filter(({ rule, text }) => rule.endsWith('.hifiKeys') && text.startsWith('grid-template-columns'));
  assert.ok(narrow.some(({ media }) => media.includes('max-width:374px')));
  for (const { text } of narrow) assert.equal(text.match(/minmax\(44px,1fr\)/g)?.length, 2, text);
});
