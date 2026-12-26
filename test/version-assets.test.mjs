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
// Their content changed after they were named, so the hash in the name is not enough.
const sheets = ['qa79-radar-style-3bfaf3d39f8c.css', 'qa79-shell-e5dc9de2d498.css'];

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

test('this repository: every year-long script and stylesheet address matches its content', () => {
  const { changes, problems, versions } = plan(root);
  assert.deepEqual(problems, []);
  assert.deepEqual([...changes.keys()], [], 'run "npm run assets" and commit the result');
  for (const name of [...names, ...sheets]) assert.equal(versions.get(name), contentHash(name, fs.readFileSync(path.join(root, name))));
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
  for (const name of [...names, ...sheets]) {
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

/** Addresses of <link rel="..."> tags for stylesheets in one document, in order. */
const styles = (html, rel) => [...html.matchAll(/<link\b[^>]*>/g)].map(m => m[0]).filter(tag => tag.includes(`rel="${rel}"`) && (rel === 'stylesheet' || tag.includes('as="style"'))).map(tag => tag.match(/href="([^"]*)"/)[1]);

test('this repository: each stylesheet is loaded once, with the address its preload uses', () => {
  const index = read(root, 'index.html');
  const srcdoc = index.match(/srcdoc="([^"]*)"/)[1].replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>');
  const page = styles(index, 'stylesheet'), frame = styles(srcdoc, 'stylesheet'), radar = styles(read(root, 'discovery-radar.html'), 'stylesheet');
  for (const list of [page, frame, radar]) assert.equal(new Set(list.map(href => href.split('?')[0])).size, list.length, 'a stylesheet is loaded twice');

  const { versions } = plan(root);
  const [style, shell] = sheets.map(name => `/${name}?v=${versions.get(name)}`);
  assert.ok(page.includes(shell) && frame.includes(style) && radar.includes(style));

  const linked = JSON.parse(read(root, 'vercel.json')).headers.flatMap(r => r.headers).filter(h => h.key === 'Link').map(h => h.value.match(/<([^>]*)>[^,]*as=style/)[1]);
  assert.deepEqual(linked, [style, style]);
  for (const href of [...styles(index, 'preload'), ...linked]) assert.ok(page.includes(href) || frame.includes(href), `${href} is preloaded but loaded under another address`);
});

test('this repository: every year-long stylesheet matches its name or its version', () => {
  const rules = JSON.parse(read(root, 'vercel.json')).headers.filter(r => r.source.endsWith('.css') && r.headers.some(h => /immutable/.test(h.value)));
  assert.equal(rules.length, 7);
  for (const { source, has } of rules) {
    const name = source.slice(1), hash = contentHash(name, fs.readFileSync(path.join(root, name)));
    if (has) assert.deepEqual(has, [{ type: 'query', key: 'v', value: hash }]);
    else assert.ok(name.endsWith(`-${hash}.css`), name);
  }
});

/** A stylesheet named after its content, used by the page, its srcdoc and a Link header. */
const CSS = 'a { color: red }\n', sheet = `shell-${contentHash('a.css', CSS)}.css`;
const styled = t => site(t, {
  [sheet]: CSS,
  'index.html': `<link rel="preload" as="style" href="/${sheet}"><link rel="stylesheet" href="/${sheet}"><iframe srcdoc="&lt;link rel=&quot;stylesheet&quot; href=&quot;/${sheet}&quot;&gt;"></iframe><script src="/core.js"></script>`,
  'vercel.json': JSON.stringify({ headers: [{ source: `/${sheet}`, headers: [YEAR] }, { source: '/core.js', headers: [YEAR] }, { source: '/', headers: [{ key: 'Link', value: `</${sheet}>; rel=preload; as=style` }] }] }, null, 2) + '\n',
});
const addresses = dir => (read(dir, 'index.html') + read(dir, 'vercel.json').replace(/"source".*/g, '')).match(new RegExp(`/${sheet}[^"'<>&\\s]*`, 'g'));

test('CSS: a matching name needs no version, changed content gets one everywhere', t => {
  const { dir, apply } = styled(t);
  assert.deepEqual([...apply().versions.keys()], ['core.js']);
  assert.deepEqual(addresses(dir), Array(4).fill(`/${sheet}`));

  const core = read(dir, 'index.html').match(/core\.js\?v=\w+/)[0], changed = 'a { color: blue }\n';
  fs.writeFileSync(path.join(dir, sheet), changed);
  assert.deepEqual([...plan(dir).changes.keys()].sort(), ['index.html', 'vercel.json'], 'the check notices the change');
  assert.deepEqual(apply().problems, []);
  const hash = contentHash(sheet, changed);
  assert.deepEqual(addresses(dir), Array(4).fill(`/${sheet}?v=${hash}`));
  assert.deepEqual(JSON.parse(read(dir, 'vercel.json')).headers[0].has, [{ type: 'query', key: 'v', value: hash }]);
  assert.ok(read(dir, 'index.html').includes(core), 'the script version did not move');
  assert.equal(apply().changes.size, 0);

  fs.writeFileSync(path.join(dir, sheet), changed.replaceAll('\n', '\r\n'));
  assert.equal(plan(dir).changes.size, 0, 'Windows line endings are not a change');
});

test('CSS: going back to the original content keeps a version, strip removes it', t => {
  const { dir, files, apply } = styled(t);
  fs.writeFileSync(path.join(dir, sheet), 'a { color: blue }\n');
  apply();
  fs.writeFileSync(path.join(dir, sheet), CSS);
  assert.equal(apply().versions.get(sheet), contentHash(sheet, CSS));
  assert.deepEqual(addresses(dir), Array(4).fill(`/${sheet}?v=${contentHash(sheet, CSS)}`));
  apply({ strip: true });
  for (const file of ['index.html', 'vercel.json']) assert.equal(read(dir, file), files[file]);
});

test('CSS: a versioned stylesheet imported by another stylesheet is reported', t => {
  const { dir } = styled(t);
  fs.writeFileSync(path.join(dir, sheet), 'a { color: blue }\n');
  fs.writeFileSync(path.join(dir, 'other.css'), `@import url(/${sheet});\n`);
  assert.match(plan(dir).problems.join('\n'), /other\.css: loads shell-\w+\.css directly/);
});
