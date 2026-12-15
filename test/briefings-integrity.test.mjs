import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';

const root = new URL('../briefings/', import.meta.url);
const symbols = ['SOL','JUP','BONK','RAY','PYTH','PENGU','JTO','ORCA','HNT','DRIFT'];
const manifest = JSON.parse(fs.readFileSync(new URL('manifest.json', root), 'utf8'));

test('recorded radio has exactly ten expected stations and safe media paths', () => {
  assert.deepEqual(Object.keys(manifest).sort(), [...symbols].sort());
  const hashes = new Set();
  for (const symbol of symbols) {
    const entry = manifest[symbol];
    assert.equal(entry.file, symbol.toLowerCase() + '.mp3');
    const bytes = fs.readFileSync(new URL(entry.file, root));
    assert.ok(bytes.length > 1000 && bytes.length < 5_000_000, symbol);
    const validHeader = bytes.subarray(0, 3).toString() === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0);
    assert.ok(validHeader, symbol);
    hashes.add(createHash('sha256').update(bytes).digest('hex'));
  }
  assert.equal(hashes.size, symbols.length, 'no station reuses another station’s media');
});

test('recorded transcript entries use valid speakers, timestamps and plain text', () => {
  const voiceIds = new Set(['lgLugeUVLjaikI8T0ukn', 'w0wrCFJVxWAQEgNWVMsD']);
  for (const symbol of symbols) {
    const entry = manifest[symbol];
    const date = Date.parse(entry.timestamp);
    assert.ok(Number.isFinite(date) && date <= Date.now() + 300_000, symbol);
    assert.ok(Array.isArray(entry.dialogue) && entry.dialogue.length >= 2, symbol);
    const speakers = new Set();
    for (const turn of entry.dialogue) {
      assert.ok(voiceIds.has(turn.voice_id), symbol);
      speakers.add(turn.voice_id);
      assert.equal(typeof turn.text, 'string', symbol);
      assert.ok(turn.text.trim().length > 0 && turn.text.length < 1200, symbol);
      assert.doesNotMatch(turn.text, /https?:\/\/|<\/?(?:script|iframe|object|embed|form|input)\b/i, symbol);
    }
    assert.equal(speakers.size, 2, symbol);
  }
});
