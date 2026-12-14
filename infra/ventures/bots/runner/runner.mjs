// Ventures job runner (replaces GitHub Actions for the Discord bots on sn-main). No dependencies.
// /jobs/oracle  : runs apps/oracle-discord/scripts/job.js here, 2 at a time (light: charts + text).
// /jobs/terrain : queues a Pixel Scape render for a desktop Render helper (renders never run on the server).
// /helper/*     : the Render helper's long-poll + done calls, with its own key.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { randomUUID, timingSafeEqual } from 'node:crypto';

const E = process.env;
const PORT = Number(E.PORT || 8090);
const PICKUP_MS = Number(E.PICKUP_SECONDS || 300) * 1000;   // no helper took it -> tell Discord renders are offline
const TOKEN_MS = 14 * 60 * 1000;                            // Discord interaction tokens last 15 minutes
const ORACLE_MAX = Number(E.ORACLE_CONCURRENCY || 2);

const same = (a, b) => { a = Buffer.from(String(a || '')); b = Buffer.from(String(b || '')); return a.length === b.length && a.length > 0 && timingSafeEqual(a, b); };
const bearer = req => String(req.headers.authorization || '').replace(/^Bearer /, '');

// ---- Oracle: run job.js locally ---------------------------------------------------------------------
const oracleQueue = []; let oracleRunning = 0;
export function runOracle(inputs, spawnImpl = spawn) {
  oracleQueue.push(inputs); if (oracleQueue.length > 30) oracleQueue.shift();
  pumpOracle(spawnImpl);
}
function pumpOracle(spawnImpl) {
  while (oracleRunning < ORACLE_MAX && oracleQueue.length) {
    const i = oracleQueue.shift(); oracleRunning++;
    const child = spawnImpl('node', ['scripts/job.js'], {
      cwd: E.ORACLE_DIR || '/app/oracle', stdio: ['ignore', 'inherit', 'inherit'],
      env: { PATH: E.PATH, HOME: E.HOME, NODE_ENV: 'production', TOKEN: i.token, COMMAND: i.command, PAYLOAD: i.payload,
        PRIVATE: i.private || 'false', DISCORD_APP_ID: E.ORACLE_DISCORD_APP_ID, ORACLE_KEY: E.ORACLE_KEY },
    });
    const kill = setTimeout(() => child.kill('SIGKILL'), 8 * 60 * 1000);
    child.on('exit', code => { clearTimeout(kill); oracleRunning--; if (code) console.error('oracle job exit', code, i.command); pumpOracle(spawnImpl); });
  }
}

// ---- Pixel Scape: queue for desktop helpers ---------------------------------------------------------
export const terrain = { pending: [], taken: new Map(), helpers: new Map(), waiters: [] };
export function queueTerrain(inputs, now = Date.now()) {
  const job = { id: randomUUID(), inputs, at: now };
  const w = terrain.waiters.shift();
  if (w) { take(job, w.helper, now); w.resolve(job); } else terrain.pending.push(job);
  return job;
}
function take(job, helper, now) { terrain.taken.set(job.id, { ...job, helper, takenAt: now }); }
export function nextTerrain(helper, now = Date.now()) {
  terrain.helpers.set(helper, now);
  const job = terrain.pending.shift();
  if (job) take(job, helper, now);
  return job || null;
}
async function patchDiscord(appId, token, content, fetchImpl = fetch) {
  return fetchImpl(`https://discord.com/api/v10/webhooks/${appId}/${token}/messages/@original`, {
    method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ content }) }).catch(() => null);
}
export async function sweep(now = Date.now(), fetchImpl = fetch) {
  const late = terrain.pending.filter(j => now - j.at > PICKUP_MS);
  terrain.pending = terrain.pending.filter(j => now - j.at <= PICKUP_MS);
  for (const j of late) await patchDiscord(E.PIXEL_DISCORD_APP_ID, j.inputs.token,
    'Pixel Scape renders are offline right now (no render computer is on). Try again later.', fetchImpl);
  for (const [id, j] of terrain.taken) if (now - j.at > TOKEN_MS) terrain.taken.delete(id);
  for (const [h, t] of terrain.helpers) if (now - t > 10 * 60 * 1000) terrain.helpers.delete(h);
  return late.length;
}

// ---- Oracle Chamber crons (wrangler's local runtime doesn't fire [triggers]) ----------------------------
export function cronsDue(prev, now) {   // the Cloudflare crons: "*/10 * * * *" and "17 13 * * *" (UTC)
  const out = [], tick = (ms) => Math.floor(ms / 60000);
  for (let m = tick(prev) + 1; m <= tick(now); m++) {
    const d = new Date(m * 60000);
    if (d.getUTCMinutes() % 10 === 0) out.push('*/10 * * * *');
    if (d.getUTCHours() === 13 && d.getUTCMinutes() === 17) out.push('17 13 * * *');
  }
  return [...new Set(out)];
}
async function fireCrons(prev, now, fetchImpl = fetch) {
  for (const cron of cronsDue(prev, now)) {
    const r = await fetchImpl(E.CRON_URL + '?cron=' + encodeURIComponent(cron), { method: 'POST', headers: { authorization: 'Bearer ' + E.CRON_KEY } }).catch(e => ({ status: e.message }));
    if (r.status !== 200) console.error('cron', cron, r.status);
  }
}

// ---- HTTP --------------------------------------------------------------------------------------------
function send(res, code, body) { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(body == null ? '' : JSON.stringify(body)); }
async function json(req) { let s = ''; for await (const c of req) { s += c; if (s.length > 16384) throw new Error('big'); } return s ? JSON.parse(s) : {}; }

export const server = createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url, 'http://x');
    if (pathname === '/healthz') return send(res, 200, { ok: true, oracleRunning, terrainPending: terrain.pending.length, helpersOnline: terrain.helpers.size });

    if (req.method === 'POST' && (pathname === '/jobs/oracle' || pathname === '/jobs/terrain')) {
      if (!same(bearer(req), E.JOB_KEY)) return send(res, 401, { error: 'key' });
      const { inputs } = await json(req);
      if (!inputs || !inputs.token) return send(res, 400, { error: 'inputs' });
      if (pathname === '/jobs/oracle') runOracle(inputs); else queueTerrain(inputs);
      return send(res, 202, { ok: true });
    }

    // Render helper (reached through Traefik at https://bots.<domain>/helper/...)
    if (pathname.startsWith('/helper/')) {
      if (!same(bearer(req), E.HELPER_KEY)) return send(res, 401, { error: 'key' });
      const helper = String(req.headers['x-helper-name'] || 'helper').slice(0, 40);
      if (req.method === 'GET' && pathname === '/helper/next') {
        const job = nextTerrain(helper);
        if (job) return send(res, 200, { id: job.id, inputs: job.inputs });
        // long-poll up to 25 s
        const got = await new Promise(resolve => {
          const w = { helper, resolve }; terrain.waiters.push(w);
          setTimeout(() => { const k = terrain.waiters.indexOf(w); if (k >= 0) { terrain.waiters.splice(k, 1); resolve(null); } }, 25000);
          req.on('close', () => { const k = terrain.waiters.indexOf(w); if (k >= 0) terrain.waiters.splice(k, 1); });
        });
        return got ? send(res, 200, { id: got.id, inputs: got.inputs }) : send(res, 204);
      }
      const m = pathname.match(/^\/helper\/done\/([0-9a-f-]{36})$/);
      if (req.method === 'POST' && m) { terrain.taken.delete(m[1]); return send(res, 200, { ok: true }); }
    }
    send(res, 404, { error: 'not found' });
  } catch { send(res, 400, { error: 'bad request' }); }
});

if (process.argv[1] === new URL(import.meta.url).pathname) {
  for (const k of ['JOB_KEY', 'HELPER_KEY']) if (!E[k]) { console.error(k + ' is required'); process.exit(1); }
  setInterval(() => sweep().catch(e => console.error('sweep', e.message)), 30000);
  if (E.CRON_URL && E.CRON_KEY) { let last = Date.now(); setInterval(() => { const now = Date.now(); fireCrons(last, now); last = now; }, 20000); }
  server.listen(PORT, () => console.log('ventures runner on :' + PORT));
}
