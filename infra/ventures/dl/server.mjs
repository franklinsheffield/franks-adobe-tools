// Lab download + licence hub (dl.stratnavmarketing.com). No dependencies: Node 22 built-ins only.
// Serves the page in ./site, lists what manifest.json offers, and hands out a file only to someone with
// a valid Gumroad licence key or a member code. Free items (free: true) download without a key.
import { createServer } from 'node:http';
import { createReadStream, readFileSync, statSync, existsSync } from 'node:fs';
import { createHmac, timingSafeEqual, randomBytes } from 'node:crypto';
import { join, normalize, extname, basename } from 'node:path';

const ROOT = new URL('.', import.meta.url).pathname;
const FILES = process.env.DL_FILES_DIR || '/files';
const SECRET = process.env.DL_LINK_SECRET || randomBytes(32).toString('hex'); // links die on restart if unset
const MEMBER_CODES = new Set((process.env.DL_MEMBER_CODES || '').split(',').map(s => s.trim()).filter(Boolean));
const LINK_MINUTES = Number(process.env.DL_LINK_MINUTES || 15);
const PORT = Number(process.env.PORT || 8080);

export function loadManifest(path = process.env.DL_MANIFEST || join(ROOT, 'manifest.json')) {
  const m = JSON.parse(readFileSync(path, 'utf8'));
  for (const it of m.items) {
    if (!/^[a-z0-9-]+$/.test(it.id)) throw new Error(`bad id ${it.id}`);
    if (it.file.includes('..') || it.file.startsWith('/')) throw new Error(`bad file ${it.file}`);
  }
  return m;
}
let manifest = loadManifest();

// ---- signed, short-lived download links -------------------------------------------------------------
export function sign(id, exp, secret = SECRET) {
  return createHmac('sha256', secret).update(`${id}.${exp}`).digest('base64url');
}
export function verifyLink(id, exp, sig, now = Date.now(), secret = SECRET) {
  if (!id || !exp || !sig || Number(exp) < now) return false;
  const a = Buffer.from(sign(id, exp, secret)), b = Buffer.from(String(sig));
  return a.length === b.length && timingSafeEqual(a, b);
}
function linkFor(id) {
  const exp = Date.now() + LINK_MINUTES * 60_000;
  return `/get/${id}?exp=${exp}&sig=${sign(id, exp)}`;
}

// ---- access check: member code or Gumroad licence ----------------------------------------------------
// Which items a key unlocks: a member code unlocks every item with "members": true; a Gumroad licence
// unlocks the items whose "gumroad" list holds that licence's product id (a bundle lists several items).
export async function unlock(key, { fetchImpl = fetch, codes = MEMBER_CODES, items = manifest.items } = {}) {
  key = String(key || '').trim();
  if (!key || key.length > 100) return [];
  if (codes.has(key)) return items.filter(i => i.members).map(i => i.id);
  const products = [...new Set(items.flatMap(i => i.gumroad || []))];
  for (const product_id of products) {
    const r = await fetchImpl('https://api.gumroad.com/v2/licenses/verify', {
      method: 'POST',
      body: new URLSearchParams({ product_id, license_key: key, increment_uses_count: 'false' }),
    }).catch(() => null);
    const j = r && r.ok ? await r.json().catch(() => null) : null;
    const p = j && j.success && j.purchase;
    if (p && !p.refunded && !p.chargebacked && !p.disputed && !(p.subscription_ended_at || p.subscription_cancelled_at)) {
      return items.filter(i => (i.gumroad || []).includes(product_id)).map(i => i.id);
    }
  }
  return [];
}

// ---- tiny rate limit on unlock attempts (per IP, 10 a minute) ------------------------------------------
const hits = new Map();
function limited(ip) {
  const now = Date.now(), h = (hits.get(ip) || []).filter(t => now - t < 60_000);
  h.push(now); hits.set(ip, h);
  if (hits.size > 5000) hits.clear();
  return h.length > 10;
}

function publicItem(it) {
  const p = join(FILES, it.file);
  const size = existsSync(p) ? statSync(p).size : null;
  const { id, title, group, os, version, notes, free, members, licence } = it;
  return { id, title, group, os, version, notes, free: !!free, members: !!members, licence, size, ready: size !== null,
    gated: !free };
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json' };
const HEAD = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'" };

function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { ...HEAD, 'content-type': type, 'cache-control': 'no-store' });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

async function readBody(req) {
  let s = '';
  for await (const c of req) { s += c; if (s.length > 4096) throw new Error('too big'); }
  return s;
}

export const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',')[0].trim();

    if (url.pathname === '/healthz') return send(res, 200, { ok: true, items: manifest.items.length });

    if (url.pathname === '/api/items' && req.method === 'GET') {
      return send(res, 200, { title: manifest.title, groups: manifest.groups, items: manifest.items.map(publicItem) });
    }

    if (url.pathname === '/api/unlock' && req.method === 'POST') {
      if (limited(ip)) return send(res, 429, { error: 'Too many tries. Wait a minute.' });
      const { key } = JSON.parse((await readBody(req)) || '{}');
      const ids = await unlock(key);
      if (!ids.length) return send(res, 403, { error: 'That key or code did not unlock anything.' });
      const links = Object.fromEntries(ids.filter(id => manifest.items.find(i => i.id === id && existsSync(join(FILES, i.file))))
        .map(id => [id, linkFor(id)]));
      return send(res, 200, { links, minutes: LINK_MINUTES });
    }

    const m = url.pathname.match(/^\/get\/([a-z0-9-]+)$/);
    if (m && req.method === 'GET') {
      const it = manifest.items.find(i => i.id === m[1]);
      if (!it) return send(res, 404, { error: 'Not found' });
      if (!it.free && !verifyLink(it.id, url.searchParams.get('exp'), url.searchParams.get('sig')))
        return send(res, 403, { error: 'This link has expired. Unlock again on the page.' });
      const p = join(FILES, it.file);
      if (!existsSync(p)) return send(res, 404, { error: 'Not uploaded yet' });
      const st = statSync(p);
      res.writeHead(200, { ...HEAD, 'content-type': 'application/octet-stream', 'content-length': st.size,
        'content-disposition': `attachment; filename="${basename(it.file).replace(/"/g, '')}"`, 'cache-control': 'private, no-store' });
      return createReadStream(p).pipe(res);
    }

    if (req.method === 'POST' && url.pathname === '/api/reload') { // localhost only, after an upload
      if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)) return send(res, 403, {});
      manifest = loadManifest(); return send(res, 200, { ok: true });
    }

    // static page
    const rel = url.pathname === '/' ? 'index.html' : normalize(url.pathname).replace(/^[/\\]+/, '');
    if (rel.includes('..')) return send(res, 404, {});
    const p = join(ROOT, 'site', rel);
    if (!existsSync(p) || !statSync(p).isFile()) return send(res, 404, { error: 'Not found' });
    res.writeHead(200, { ...HEAD, 'content-type': TYPES[extname(p)] || 'application/octet-stream', 'cache-control': 'public, max-age=300' });
    createReadStream(p).pipe(res);
  } catch (e) {
    send(res, 400, { error: 'Bad request' });
  }
});

if (process.argv[1] === new URL(import.meta.url).pathname) {
  if (!process.env.DL_LINK_SECRET) console.warn('DL_LINK_SECRET unset: links reset on restart');
  server.listen(PORT, () => console.log(`dl hub on :${PORT}, ${manifest.items.length} items`));
}
