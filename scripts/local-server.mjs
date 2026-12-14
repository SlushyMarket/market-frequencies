// Runs Market Frequencies locally without the Vercel CLI: `npm start`, then open http://localhost:3000
// Serves the static app and runs the same /api handlers that Vercel runs in production.
// Reads COINGECKO_API_KEY from the environment or from .env.local (never printed). No dependencies.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

export function loadEnvFile(file, env = process.env) {
  if (!fs.existsSync(file)) return [];
  const loaded = [];
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m || env[m[1]] !== undefined) continue;
    env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    loaded.push(m[1]);
  }
  return loaded;
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.webp': 'image/webp' };
const API = new Set(['markets', 'radar', 'candles', 'volume-history']);
// Only the browser app is served; source folders and dotfiles are not.
const BLOCKED = /^(?:\.|api\/|lib\/|scripts\/|test\/|editorial\/|node_modules\/)/;

/** Adds the small part of the Vercel request and response API that the handlers use. */
function vercelShim(req, res, url) {
  req.query = Object.fromEntries(url.searchParams);
  res.status = code => { res.statusCode = code; return res; };
  res.json = body => { if (!res.getHeader('content-type')) res.setHeader('content-type', 'application/json; charset=utf-8'); res.end(JSON.stringify(body)); return res; };
  res.send = body => { res.end(body); return res; };
}

export function createServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const name = url.pathname.match(/^\/api\/([a-z-]+)\/?$/)?.[1];
    if (name) {
      if (!API.has(name)) { res.statusCode = 404; return res.end('Not found'); }
      vercelShim(req, res, url);
      try {
        await require(path.join(root, 'api', `${name}.js`))(req, res);
      } catch (error) {
        if (!res.headersSent) res.status(500).json({ error: 'Local server error' });
        console.error(`/api/${name}:`, error.message);
      }
      return;
    }
    let rel;
    try { rel = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html'; } catch { res.statusCode = 400; return res.end('Bad request'); }
    const file = path.resolve(root, rel);
    if (!file.startsWith(root + path.sep) || BLOCKED.test(rel.replaceAll('\\', '/'))) { res.statusCode = 404; return res.end('Not found'); }
    fs.readFile(file, (error, body) => {
      if (error) { res.statusCode = 404; return res.end('Not found'); }
      res.setHeader('content-type', TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream');
      res.end(body);
    });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  loadEnvFile(path.join(root, '.env.local'));
  const port = Number(process.env.PORT) || 3000;
  createServer().listen(port, () => {
    console.log(`Market Frequencies is running at http://localhost:${port}`);
    if (!process.env.COINGECKO_API_KEY) console.log('COINGECKO_API_KEY is not set: copy .env.example to .env.local and add your key, then restart.');
  });
}
