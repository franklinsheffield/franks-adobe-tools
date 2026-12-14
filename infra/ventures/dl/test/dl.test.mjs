import test from 'node:test';
import assert from 'node:assert/strict';
process.env.DL_FILES_DIR = new URL('./fixtures', import.meta.url).pathname;
process.env.DL_MANIFEST = new URL('./fixtures/manifest.json', import.meta.url).pathname;
process.env.DL_LINK_SECRET = 'test-secret';
process.env.DL_MEMBER_CODES = 'MEMBER-1';
const { sign, verifyLink, unlock, server, loadManifest } = await import('../server.mjs');

const items = loadManifest(process.env.DL_MANIFEST).items;

test('signed links verify and expire', () => {
  const exp = Date.now() + 60000;
  assert.ok(verifyLink('a', exp, sign('a', exp)));
  assert.ok(!verifyLink('b', exp, sign('a', exp)));
  assert.ok(!verifyLink('a', Date.now() - 1, sign('a', Date.now() - 1)));
  assert.ok(!verifyLink('a', exp, 'nope'));
});

test('member code unlocks member items only', async () => {
  assert.deepEqual(await unlock('MEMBER-1', { items }), ['members-only']);
  assert.deepEqual(await unlock('wrong', { items, fetchImpl: async () => ({ ok: true, json: async () => ({ success: false }) }) }), []);
});

test('gumroad licence unlocks its product, refunds do not', async () => {
  const ok = async () => ({ ok: true, json: async () => ({ success: true, purchase: { refunded: false } }) });
  assert.deepEqual(await unlock('KEY', { items, fetchImpl: ok, codes: new Set() }), ['paid']);
  const refunded = async () => ({ ok: true, json: async () => ({ success: true, purchase: { refunded: true } }) });
  assert.deepEqual(await unlock('KEY', { items, fetchImpl: refunded, codes: new Set() }), []);
});

test('http: free downloads, gated needs a link, traversal blocked', async () => {
  await new Promise(r => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await fetch(base + '/get/free')).status, 200);
    assert.equal((await fetch(base + '/get/members-only')).status, 403);
    const u = await fetch(base + '/api/unlock', { method: 'POST', body: JSON.stringify({ key: 'MEMBER-1' }) });
    const { links } = await u.json();
    const g = await fetch(base + links['members-only']);
    assert.equal(g.status, 200); assert.equal(await g.text(), 'members\n');
    assert.equal((await fetch(base + '/..%2fserver.mjs')).status, 404);
    const list = await (await fetch(base + '/api/items')).json();
    assert.ok(list.items.every(i => !('file' in i) && !('gumroad' in i)));
  } finally { server.close(); }
});
