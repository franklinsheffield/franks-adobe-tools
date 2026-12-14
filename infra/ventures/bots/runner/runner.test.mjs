import test from 'node:test';
import assert from 'node:assert/strict';
process.env.JOB_KEY = 'jk'; process.env.HELPER_KEY = 'hk'; process.env.PIXEL_DISCORD_APP_ID = 'app'; process.env.PICKUP_SECONDS = '300';
const { server, terrain, queueTerrain, nextTerrain, sweep, runOracle } = await import('./runner.mjs');

test('terrain jobs queue for a helper and expire with a Discord notice', async () => {
  queueTerrain({ token: 'tok', place: 'Phoenix' }, 0);
  const j = nextTerrain('mac', 1000);
  assert.equal(j.inputs.place, 'Phoenix'); assert.equal(nextTerrain('mac', 1000), null);
  queueTerrain({ token: 'late' }, 0);
  const calls = [];
  const n = await sweep(301000, async (u, i) => { calls.push({ u, i }); return {}; });
  assert.equal(n, 1); assert.match(calls[0].u, /webhooks\/app\/late\/messages/); assert.match(JSON.parse(calls[0].i.body).content, /offline/);
  assert.equal(terrain.pending.length, 0);
});

test('oracle jobs spawn job.js with the interaction env, two at a time', () => {
  const kids = [];
  const fake = (cmd, args, opts) => { const k = { opts, on: (e, f) => (k.exit = f), kill() {} }; kids.push(k); return k; };
  for (const c of ['a', 'b', 'c']) runOracle({ token: 't' + c, command: c, payload: 'p' }, fake);
  assert.equal(kids.length, 2); assert.equal(kids[0].opts.env.COMMAND, 'a'); assert.equal(kids[0].opts.env.TOKEN, 'ta');
  kids[0].exit(0); assert.equal(kids.length, 3); kids[1].exit(0); kids[2].exit(0);
});

test('http: keys are enforced and helper long-poll gets a queued job', async () => {
  await new Promise(r => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await fetch(base + '/jobs/terrain', { method: 'POST', body: '{"inputs":{"token":"x"}}' })).status, 401);
    assert.equal((await fetch(base + '/helper/next', { headers: { authorization: 'Bearer jk' } })).status, 401);
    const poll = fetch(base + '/helper/next', { headers: { authorization: 'Bearer hk', 'x-helper-name': 'mac' } });
    await new Promise(r => setTimeout(r, 50));
    const q = await fetch(base + '/jobs/terrain', { method: 'POST', headers: { authorization: 'Bearer jk' }, body: '{"inputs":{"token":"x","place":"Tokyo"}}' });
    assert.equal(q.status, 202);
    const got = await (await poll).json();
    assert.equal(got.inputs.place, 'Tokyo');
    assert.equal((await fetch(base + '/helper/done/' + got.id, { method: 'POST', headers: { authorization: 'Bearer hk' } })).status, 200);
  } finally { server.close(); }
});

test('cron schedule matches the Cloudflare triggers', async () => {
  const { cronsDue } = await import('./runner.mjs');
  const t = (iso) => Date.parse(iso);
  assert.deepEqual(cronsDue(t('2026-12-14T13:09:30Z'), t('2026-12-14T13:10:10Z')), ['*/10 * * * *']);
  assert.deepEqual(cronsDue(t('2026-12-14T13:16:50Z'), t('2026-12-14T13:17:10Z')), ['17 13 * * *']);
  assert.deepEqual(cronsDue(t('2026-12-14T13:11:00Z'), t('2026-12-14T13:11:20Z')), []);
  assert.equal(cronsDue(t('2026-12-14T12:00:30Z'), t('2026-12-14T13:30:30Z')).length, 2); // a gap catches up once each
});
