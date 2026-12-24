// Keeps "cache for a year" JavaScript and CSS safe: its address changes whenever its content changes.
//
//   npm run assets         update the ?v= addresses (index.html, discovery-radar.html, vercel.json)
//   npm run assets:check   change nothing, fail if an address is out of date (also part of npm test)
//   npm run assets:strip   take the versions out, only to apply a patch made before them; then run assets
//
// Which files: every .js, .mjs or .css with an "immutable" rule in vercel.json, unless its name already
// carries a matching content hash (qa75-direct-gl-50fd60107713.mjs) or a release number (pixi-8.24.0).
// A stylesheet whose content no longer matches the hash in its name gets a ?v= too, and then keeps it.
// File names stay the same, so new QA patches apply as before. See docs/asset-versioning.md.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CONFIG = 'vercel.json';
const HASH_IN_NAME = /-([0-9a-f]{12})\.[a-z0-9]+$/;
const RELEASE_IN_NAME = /-\d+\.\d+\.\d+[.-]/;
const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Line endings in text files are ignored, so a Windows checkout gives the same version. */
export function contentHash(name, body) {
  const bytes = /\.(m?js|css|json|svg)$/.test(name) ? Buffer.from(Buffer.from(body).toString('latin1').replace(/\r\n/g, '\n'), 'latin1') : body;
  return createHash('sha256').update(bytes).digest('hex').slice(0, 12);
}

/** Works out every edit without writing: { changes: Map(file, text), problems, notes, versions }. */
export function plan(root, { strip = false } = {}) {
  const read = file => fs.readFileSync(path.join(root, file), 'utf8');
  const problems = [], notes = [], changes = new Map(), versions = new Map();
  const before = read(CONFIG), config = JSON.parse(before);

  for (const rule of config.headers) {
    if (!rule.headers.some(h => h.key.toLowerCase() === 'cache-control' && /immutable/.test(h.value))) continue;
    const name = rule.source.slice(1), file = path.join(root, name);
    if (!fs.existsSync(file)) { problems.push(`${CONFIG}: ${rule.source} is cached for a year but the file does not exist`); continue; }
    const hash = contentHash(name, fs.readFileSync(file)), named = name.match(HASH_IN_NAME)?.[1];
    // Once versioned, stay versioned: browsers may still hold an older copy under the plain address.
    if ((named === hash && !rule.has) || (!named && RELEASE_IN_NAME.test(name))) continue;
    if (!/\.(m?js|css)$/.test(name)) { notes.push(`${name}: cached for a year, but its content does not match its name. Rename it when it changes.`); continue; }
    // A script with a hash in its name is loaded by another script, where a ?v= cannot be kept up to date.
    if (named && !name.endsWith('.css')) { problems.push(`${name}: content changed but the name did not. Rename it to use ${hash}.`); continue; }
    versions.set(name, hash);
    // Only the current version may be kept for a year. Any other address of the file is rechecked.
    if (strip) delete rule.has;
    else rule.has = [{ type: 'query', key: 'v', value: hash }];
  }

  // A quote (also as &quot; inside srcdoc) or "<" (Link header) starts an address.
  const update = text => [...versions].reduce((out, [name, hash]) => out.replace(new RegExp(`(["'<]|&quot;)/?${escape(name)}(?:\\?[^"'<>&\\s]*)?(?=["'>]|&quot;)`, 'g'), `$1/${name}${strip ? '' : `?v=${hash}`}`), text);
  for (const rule of config.headers) for (const h of rule.headers) if (h.key.toLowerCase() === 'link') h.value = update(h.value);
  const after = JSON.stringify(config, null, 2) + (before.endsWith('\n') ? '\n' : '');
  if (JSON.stringify(JSON.parse(before)) !== JSON.stringify(config)) changes.set(CONFIG, after);

  for (const file of fs.readdirSync(root)) {
    if (/\.html$/.test(file)) {
      const text = read(file), next = update(text);
      if (next !== text) changes.set(file, next);
    } else if (/\.(m?js|css|webmanifest)$/.test(file)) {
      const text = read(file);
      for (const name of versions.keys()) if (new RegExp(`["'\`(]\\.?/?${escape(name)}["'\`?)]`).test(text)) problems.push(`${file}: loads ${name} directly. Load it from the HTML, so its version can be kept up to date.`);
    }
  }
  return { changes, problems, notes, versions };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const check = process.argv.includes('--check'), strip = process.argv.includes('--strip');
  const { changes, problems, notes, versions } = plan(root, { strip });
  if (!strip) for (const [name, hash] of versions) console.log(`/${name}?v=${hash}`);
  for (const note of notes) console.log(`Note: ${note}`);
  if (!check) for (const [file, text] of changes) { fs.writeFileSync(path.join(root, file), text); console.log(`Updated ${file}`); }
  else if (changes.size) problems.push(`Out of date: ${[...changes.keys()].join(', ')}. Run "npm run assets" and commit the result.`);
  if (problems.length) { console.error(problems.join('\n')); process.exitCode = 1; }
  else console.log(strip ? 'Versions removed. Run "npm run assets" before committing.' : changes.size ? 'Versions updated.' : 'All versions are up to date.');
}
