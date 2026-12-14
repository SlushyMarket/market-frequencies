import { test } from 'node:test';
import assert from 'node:assert/strict';
import { area, buildPayload, commitBody, commitKind, parseNumstat } from '../scripts/discord-devlog.mjs';

const event = {
  ref: 'refs/heads/main',
  before: 'a'.repeat(40),
  after: 'b'.repeat(40),
  compare: 'https://github.com/SlushyMarket/market-frequencies/compare/aaa...bbb',
  repository: { full_name: 'SlushyMarket/market-frequencies', html_url: 'https://github.com/SlushyMarket/market-frequencies', default_branch: 'main' },
  pusher: { name: 'pashamuhammadd' },
  head_commit: { timestamp: '2026-12-14T09:00:00Z' },
  commits: [
    {
      id: 'a448526000000000000000000000000000000000',
      url: 'https://github.com/x/c/a448526',
      message: 'Add Volume Aftershock option\n\nNeon Plasma Towers on 1D @everyone.\n\nCo-Authored-By: Claude <x@y>',
      author: { username: 'pashamuhammadd' },
    },
    { id: '94ac0be000000000000000000000000000000000', url: 'https://github.com/x/c/94ac0be', message: 'Merge pull request #16 from SlushyMarket/hackathon-final-polish-v1', author: { name: 'Pasha' } },
  ],
};
const stats = sha => (sha.startsWith('a448')
  ? [
      { file: 'chart-volume.js', added: 120, removed: 4, binary: false },
      { file: 'volume-aftershock.js', added: 72, removed: 0, binary: false },
      { file: 'test/volume-aftershock.test.mjs', added: 77, removed: 0, binary: false },
    ]
  : []);
const fields = e => Object.fromEntries(e.fields.map(f => [f.name, f.value]));

test('classifies commits', () => {
  assert.equal(commitKind('Add Volume Aftershock option'), 'feat');
  assert.equal(commitKind('fix(radio): clipping'), 'fix');
  assert.equal(commitKind('Merge pull request #16 from x'), 'merge');
  assert.equal(commitKind('V38 preview: recover radio'), 'chore');
});

test('parses numstat and names areas for a flat repo', () => {
  assert.deepEqual(parseNumstat('3\t1\tindex.html\n-\t-\tbriefings/sol.mp3\n'), [
    { file: 'index.html', added: 3, removed: 1, binary: false },
    { file: 'briefings/sol.mp3', added: 0, removed: 0, binary: true },
  ]);
  assert.equal(area('index.html'), 'index');
  assert.equal(area('chart-volume.js'), 'chart-volume');
  assert.equal(area('api/candles.js'), 'api');
  assert.equal(area('briefings/sol.mp3'), 'briefings');
});

test('drops attribution trailers and blocks pings', () => {
  assert.equal(commitBody(event.commits[0].message), 'Neon Plasma Towers on 1D @everyone.');
  const p = buildPayload(event, stats, () => null);
  assert.deepEqual(p.allowed_mentions.parse, []);
  assert.ok(p.embeds[0].description.includes('@​everyone'));
  assert.ok(!p.embeds[0].description.includes('Co-Authored-By'));
});

test('builds the embed with repo, totals, PR link and production note', () => {
  const e = buildPayload(event, stats, () => null).embeds[0];
  assert.equal(e.title, '🚀 [SlushyMarket/market-frequencies:main] 2 new commits');
  assert.ok(e.description.includes('`+269 -4` · 3 files'));
  const f = fields(e);
  assert.equal(f.Diff, '`+269 -4` in 3 files');
  assert.ok(f.Areas.includes('`chart-volume` ×1'));
  assert.equal(f['Pull request'], '[#16](https://github.com/SlushyMarket/market-frequencies/pull/16)');
  assert.equal(f.Branch, '`main` (production)');
  assert.ok(JSON.stringify(buildPayload(event, stats, () => null)).length < 6000);
});

test('range diff sets the totals, new branches and deletions are marked', () => {
  assert.equal(fields(buildPayload(event, stats, () => [{ file: 'index.html', added: 2, removed: 1, binary: false }]).embeds[0]).Diff, '`+2 -1` in 1 file');
  assert.match(buildPayload({ ...event, ref: 'refs/heads/preview-x', before: '0'.repeat(40), created: true }, stats, () => null).embeds[0].title, /^🌱 new branch/);
  assert.match(buildPayload({ ...event, deleted: true, commits: [] }, stats, () => null).embeds[0].title, /deleted/);
});
