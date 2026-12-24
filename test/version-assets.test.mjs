import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { contentHash, plan } from '../scripts/version-assets.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (dir, file) => fs.readFileSync(path.join(dir, file), 'utf8');
const YEAR = { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' };
const names = ['qa91-parent.js', 'qa89-radar-core.js'];

/** A small copy of the site's structure: normal HTML, encoded srcdoc and a Link header. */
function site(t, extra = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'assets-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const files = {
    'core.js': 'let core = 1;\n',
    'parent.js': 'let parent = 1;\n',
    'other.js': 'let other = 1;\n',
    'index.html': '<link rel="preload" as="script" href="/core.js"><iframe srcdoc="&lt;link rel=&quot;preload&quot; href=&quot;/core.js&quot;&gt;&lt;script src=&quot;/core.js&quot;&gt;&lt;/script&gt;"></iframe><script src="/other.js"></script><script defer src="/parent.js"></script>',
    'vercel.json': JSON.stringify({ headers: [{ source: '/core.js', headers: [YEAR] }, { source: '/parent.js', headers: [YEAR] }, { source: '/', headers: [{ key: 'Link', value: '</core.js>; rel=preload; as=script' }] }] }, null, 2) + '\n',
    ...extra,
  };
  for (const [file, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, file), text);
  const apply = options => { const result = plan(dir, options); for (const [file, text] of result.changes) fs.writeFileSync(path.join(dir, file), text); return result; };
  return { dir, files, apply };
}

test('this repository: every year-long script address matches its content', () => {
  const { changes, problems, versions } = plan(root);
  assert.deepEqual(problems, []);
  assert.deepEqual([...changes.keys()], [], 'run "npm run assets" and commit the result');
  for (const name of names) assert.equal(versions.get(name), contentHash(name, fs.readFileSync(path.join(root, name))));
});

test('this repository: preload, Link header, srcdoc and script use one identical address', () => {
  const config = JSON.parse(read(root, 'vercel.json'));
  const links = config.headers.flatMap(r => r.headers).filter(h => h.key === 'Link').map(h => h.value);
  assert.equal(links.length, 2);
  const { versions } = plan(root);
  for (const [text, expected] of [[read(root, 'index.html'), { 'qa91-parent.js': 1, 'qa89-radar-core.js': 3 }], [read(root, 'discovery-radar.html'), { 'qa89-radar-core.js': 2 }], [links[0], { 'qa89-radar-core.js': 1 }], [links[1], { 'qa89-radar-core.js': 1 }]]) {
    for (const [name, count] of Object.entries(expected)) {
      const found = text.match(new RegExp(`/${name.replaceAll('.', '\\.')}[^"'<>&\\s]*`, 'g'));
      assert.deepEqual(found, Array(count).fill(`/${name}?v=${versions.get(name)}`));
    }
  }
});

test('this repository: only the current version is cached for a year, pages are not', () => {
  const { headers } = JSON.parse(read(root, 'vercel.json'));
  for (const name of names) {
    const rules = headers.filter(r => r.source === `/${name}`);
    assert.equal(rules.length, 1);
    assert.deepEqual(rules[0].has, [{ type: 'query', key: 'v', value: contentHash(name, fs.readFileSync(path.join(root, name))) }]);
    assert.deepEqual(rules[0].headers, [YEAR]);
  }
  for (const source of ['/', '/index.html']) assert.equal(headers.find(r => r.source === source).headers.find(h => h.key === 'Cache-Control').value, 'private, max-age=300, must-revalidate');
});

test('this repository: analytics has one loader and mf-analytics.js is not loaded again', () => {
  assert.doesNotMatch(read(root, 'index.html'), /mf-analytics\.js/);
  assert.equal(read(root, 'qa91-parent.js').split('/_vercel/insights/script.js').length - 1, 1);
});

test('versions every kind of reference, leaves other scripts alone and is idempotent', t => {
  const { dir, apply } = site(t);
  apply();
  const html = read(dir, 'index.html'), core = `/core.js?v=${contentHash('core.js', 'let core = 1;\n')}`;
  assert.equal(html.split(core).length - 1, 3);
  assert.equal(html.split('/core.js').length - 1, 3);
  assert.match(html, /src="\/other\.js"/);
  assert.match(read(dir, 'vercel.json'), new RegExp(`<${core.replace('?', '\\?')}>; rel=preload`));
  assert.equal(apply().changes.size, 0);
});

test('changed content gets a new version, and only for that file', t => {
  const { dir, apply } = site(t);
  const first = apply().versions;
  fs.writeFileSync(path.join(dir, 'parent.js'), 'let parent = 2;\n');
  assert.deepEqual([...plan(dir).changes.keys()].sort(), ['index.html', 'vercel.json'], 'the check notices the stale version');
  const second = apply().versions;
  assert.notEqual(second.get('parent.js'), first.get('parent.js'));
  assert.equal(second.get('core.js'), first.get('core.js'));
  assert.ok(!read(dir, 'index.html').includes(first.get('parent.js')));
  fs.writeFileSync(path.join(dir, 'parent.js'), 'let parent = 1;\n');
  assert.equal(apply().versions.get('parent.js'), first.get('parent.js'));
});

test('Windows line endings do not change a version, binary files are hashed as they are', () => {
  assert.equal(contentHash('a.js', 'x\r\ny\r\n'), contentHash('a.js', 'x\ny\n'));
  assert.notEqual(contentHash('a.webp', Buffer.from('x\r\n')), contentHash('a.webp', Buffer.from('x\n')));
});

test('strip gives back the original files, so older patches still apply', t => {
  const { dir, files, apply } = site(t);
  apply();
  apply({ strip: true });
  for (const file of ['index.html', 'vercel.json']) assert.equal(read(dir, file), files[file]);
});

test('reports what it cannot fix by itself', t => {
  const rule = source => ({ source, headers: [YEAR] });
  const { dir } = site(t, {
    'loader.js': 'import("/core.js");',
    'lib-000000000000.js': 'changed after naming',
    'vendor-1.2.3.js': 'a release',
    'vercel.json': JSON.stringify({ headers: ['/core.js', '/gone.js', '/lib-000000000000.js', '/vendor-1.2.3.js'].map(rule) }),
  });
  const { problems, versions } = plan(dir);
  assert.equal(problems.length, 3);
  assert.match(problems.join('\n'), /gone\.js is cached for a year but the file does not exist/);
  assert.match(problems.join('\n'), /lib-000000000000\.js: content changed but the name did not/);
  assert.match(problems.join('\n'), /loader\.js: loads core\.js directly/);
  assert.deepEqual([...versions.keys()], ['core.js']);
});
