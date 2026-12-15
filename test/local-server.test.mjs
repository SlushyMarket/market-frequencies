import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer, loadEnvFile } from '../scripts/local-server.mjs';

let server, base;
const realFetch = globalThis.fetch;
const savedKey = process.env.COINGECKO_API_KEY;
before(async () => {
  delete process.env.COINGECKO_API_KEY;
  server = createServer();
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.close();
  globalThis.fetch = realFetch;
  if (savedKey === undefined) delete process.env.COINGECKO_API_KEY; else process.env.COINGECKO_API_KEY = savedKey;
});
const get = p => realFetch(base + p);

test('serves the app and its scripts', async () => {
  const page = await get('/');
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  assert.match(await page.text(), /Market Frequencies/);
  assert.equal((await get('/chart-volume.js')).status, 200);
  assert.equal((await get('/briefings/manifest.json')).status, 200);
});

test('never serves dotfiles, source folders or paths outside the app', async () => {
  for (const p of ['/.env.example', '/.github/workflows/discord-devlog.yml', '/api/../lib/coingecko.mjs', '/lib/coingecko.mjs', '/scripts/local-server.mjs', '/%2e%2e/etc/passwd', '/..%2fpackage.json', '/audit%2F..%2F.env.example', '/audit%2F..%2Flib%2Fcoingecko.mjs', '/package.json', '/README.md', '/assets/brand/.env.local']) {
    assert.equal((await get(p)).status, 404, p);
  }
  assert.equal((await get('/api/unknown')).status, 404);
});

test('encoded paths and asset symlinks cannot disclose synthetic local config', async () => {
  const marker = path.resolve('security-audit-local-marker.txt');
  const symlink = path.resolve('assets/brand/security-audit-marker.png');
  assert.equal(fs.existsSync(marker), false);
  assert.equal(fs.existsSync(symlink), false);
  fs.writeFileSync(marker, 'synthetic-not-a-real-secret', { flag:'wx' });
  try {
    fs.symlinkSync(marker, symlink);
    for (const p of ['/audit%2F..%2Fsecurity-audit-local-marker.txt', '/assets/brand/security-audit-marker.png']) {
      const response = await get(p);
      assert.equal(response.status, 404);
      assert.doesNotMatch(await response.text(), /synthetic-not-a-real-secret/);
    }
  } finally {
    if (fs.existsSync(symlink)) fs.unlinkSync(symlink);
    fs.unlinkSync(marker);
  }
});

test('runs the Vercel handlers: no key gives a clear 503', async () => {
  const r = await get('/api/markets');
  assert.equal(r.status, 503);
  assert.match((await r.json()).error, /not configured/);
  assert.equal((await get('/api/candles?id=solana&tf=9d')).status, 400);
});

test('passes the key to CoinGecko server side and returns the handler JSON', async () => {
  process.env.COINGECKO_API_KEY = 'test-key';
  let sent;
  globalThis.fetch = async (url, init) => {
    sent = { url: String(url), key: init?.headers?.['x-cg-pro-api-key'] };
    return new Response(JSON.stringify([{ id: 'solana', name: 'Solana', symbol: 'sol', image: 'x', current_price: 1, market_cap: 2, total_volume: 3 }]), { status: 200 });
  };
  const r = await get('/api/markets');
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.equal(body.source, 'CoinGecko');
  assert.equal(body.markets[0].id, 'solana');
  assert.match(sent.url, /^https:\/\/pro-api\.coingecko\.com\/api\/v3\/coins\/markets/);
  assert.equal(sent.key, 'test-key');
  globalThis.fetch = realFetch;
  delete process.env.COINGECKO_API_KEY;
});

test('reads .env.local without overriding variables that are already set', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mf-env-'));
  const file = path.join(dir, '.env.local');
  fs.writeFileSync(file, '# comment\nCOINGECKO_API_KEY="abc"\nPORT=4000\n');
  const env = { PORT: '5000' };
  assert.deepEqual(loadEnvFile(file, env), ['COINGECKO_API_KEY']);
  assert.equal(env.COINGECKO_API_KEY, 'abc');
  assert.equal(env.PORT, '5000');
  assert.deepEqual(loadEnvFile(path.join(dir, 'missing'), env), []);
});
