// Headcount server: static UI, token checks, the league and embeddable SVG cards.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv } from './src/env.mjs';
import { makeCoingecko } from './src/coingecko.mjs';
import { analyzeToken } from './src/report.mjs';
import { isValidAddress } from './src/solana.mjs';
import { cardSvg } from './src/card.mjs';

loadEnv();
const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PORT = Number(process.env.PORT || 8791);
const cg = makeCoingecko();
const cache = new Map();
const CACHE_MS = 5 * 60 * 1000;
const inflight = new Map();
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
}

async function cached(key, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  if (inflight.has(key)) return inflight.get(key);
  const p = fn()
    .then((value) => (cache.set(key, { at: Date.now(), value }), value))
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

const readDoc = (name) => {
  const f = join(ROOT, 'docs', name);
  return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null;
};

async function check(mint) {
  if (mint === 'sample') {
    const s = readDoc('sample.json');
    if (s) return s;
  }
  if (!isValidAddress(mint)) {
    const e = new Error('That does not look like a Solana token address.');
    e.status = 400;
    throw e;
  }
  return cached(mint, () => analyzeToken({ mint, cg }));
}

async function serveStatic(pathname, res) {
  const file = normalize(join(ROOT, 'public', pathname === '/' ? 'index.html' : pathname));
  if (!file.startsWith(join(ROOT, 'public'))) return send(res, 403, { error: 'Forbidden' });
  try {
    if (!(await stat(file)).isFile()) throw new Error('not a file');
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream', 'cache-control': 'public, max-age=300' });
    res.end(await readFile(file));
  } catch {
    send(res, 404, { error: 'Not found' });
  }
}

export const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const p = url.pathname;
  try {
    if (p === '/api/health') return send(res, 200, { ok: true, coingecko: cg.plan });
    if (p === '/api/check') return send(res, 200, await check(String(url.searchParams.get('mint') || '').trim()));
    if (p === '/api/league') {
      const l = readDoc('league.json');
      return l ? send(res, 200, l) : send(res, 404, { error: 'No league yet. Run npm run league.' });
    }
    const m = /^\/card\/([1-9A-HJ-NP-Za-km-z]{32,44}|sample)\.svg$/.exec(p);
    if (m) {
      const r = await check(m[1]);
      res.writeHead(200, { 'content-type': 'image/svg+xml; charset=utf-8', 'cache-control': 'public, max-age=300', 'access-control-allow-origin': '*' });
      return res.end(cardSvg(r));
    }
    return serveStatic(p, res);
  } catch (e) {
    return send(res, e.status || 500, { error: e.message });
  }
});

if (process.argv[1] && fileURLToPath(import.meta.url) === normalize(process.argv[1])) {
  server.listen(PORT, () => console.log(`Headcount on http://localhost:${PORT}`));
}
