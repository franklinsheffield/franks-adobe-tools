// The Last Trick and the hidden level 11 (activity/src/hosts/lasttrick.js, levels.js, Worker /api/ring).
// The real answers and the word live only in the private seal script; these tests use their own sealed table.
import { test } from "node:test";
import assert from "node:assert/strict";
import { canon, canonWord, sealAct, openAct, wordTag, checkWord, SEALED, FINAL, ACTS, stage, ready, recordAct, actsDone, pieces, trickHtml, ringHtml, secretText } from "../activity/src/hosts/lasttrick.js";
import { CLUES, HOST_IDS } from "../activity/src/hosts/disguise.js";
import { levelOf, levelName, levelLabel, rolesWanted, roleSpecs } from "../activity/src/levels.js";
import { takeRing, ringSecret, ringPublic, ringStaff, levelSync } from "../activity/worker.mjs";

const esc = (s) => String(s);
const L10 = 24900;
const allClues = () => ({ clues: CLUES.map((c) => c.id), seen: [...HOST_IDS], greets: {} });
const kvMock = (init = {}) => { const m = new Map(Object.entries(init).map(([k, v]) => [k, JSON.stringify(v)]));
  return { m, get: async (k, t) => { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, put: async (k, v) => { m.set(k, v); } }; };

test("canon: case, accents, punctuation and filler words don't matter", () => {
  assert.equal(canon("  The SON!"), "son"); assert.equal(canon("cracking her toe-joints"), "toejoints"); assert.equal(canon("Sixty-four"), "sixtyfour");
  assert.equal(canon("Pótassium."), "potassium"); assert.equal(canon(""), ""); assert.equal(canonWord("magic lantern!"), "MAGICLANTERN");
});

test("sealed acts open only with an accepted answer, and give back their piece", async () => {
  const sealed = { oracle: [await sealAct("oracle", canon("a test answer"), "1:AB"), await sealAct("oracle", canon("other one"), "1:AB")] };
  assert.equal(await openAct("oracle", "Test answer!", sealed), "1:AB");
  assert.equal(await openAct("oracle", "OTHER ONE", sealed), "1:AB");
  assert.equal(await openAct("oracle", "wrong", sealed), null);
  assert.equal(await openAct("alchemist", "test answer", sealed), null, "another House's table");
  assert.equal(await checkWord("whatever", await wordTag("Magic Lantern")), false);
  assert.equal(await checkWord("magic-lantern", await wordTag("Magic Lantern")), true);
});

test("the real table: every House sealed, no plain answers or word in it", () => {
  for (const h of HOST_IDS) { assert.ok(SEALED[h].length >= 1, h); for (const e of SEALED[h]) { assert.match(e.t, /^[0-9a-f]{16}$/); assert.match(e.x, /^[0-9a-f]{8}$/); } assert.ok(ACTS[h].ask && ACTS[h].where && ACTS[h].got); }
  assert.match(FINAL, /^[0-9a-f]{24}$/);
});

test("stages: locked, near (Dossier but below 10), open, word, ring", () => {
  const p = { xp: 100, alias: { clues: [] } };
  assert.equal(stage(p), "locked"); p.alias = allClues(); assert.equal(stage(p), "near"); assert.equal(ready(p), false);
  p.xp = L10; assert.equal(stage(p), "open"); assert.equal(ready(p), true);
  assert.equal(recordAct(p, "oracle", "bad"), false); assert.equal(recordAct(p, "nobody", "1:AB"), false);
  HOST_IDS.forEach((h, i) => assert.equal(recordAct(p, h, `${5 - i}:ZZ`), true));
  assert.equal(recordAct(p, "oracle", "1:AB"), false, "an act is solved once");
  assert.equal(actsDone(p), 5); assert.deepEqual(pieces(p).map((x) => x.n), [1, 2, 3, 4, 5]); assert.equal(stage(p), "word");
  p.ring = { at: 1 }; assert.equal(stage(p), "ring");
  const g = { grant: 10, xp: 0, alias: allClues() }; assert.equal(stage(g), "open", "a level 10 grant counts");
});

test("level 11: only past 10, keeps the public Lv 10 role, adds the hidden ones", () => {
  assert.equal(levelOf({ xp: 100, ring: { at: 1 } }), 2, "the ring means nothing below 10");
  assert.equal(levelOf({ xp: L10, ring: { at: 1 } }), 11); assert.equal(levelOf({ xp: 0, grant: 10, ring: { at: 1 } }), 11);
  assert.equal(levelOf({ xp: 0, grant: 11 }), 10, "grants never reach 11"); assert.equal(levelOf({ grant: 12, ring: { at: 1 } }), 12);
  assert.equal(levelName(11), "Proprietor"); assert.equal(levelLabel({ xp: L10, ring: { at: 1 }, half: true }), "11.5");
  assert.deepEqual(rolesWanted({ xp: L10, ring: { at: 1 } }), ["lv:10", "ring"]);
  assert.deepEqual(rolesWanted({ xp: L10, ring: { at: 1 }, half: true }), ["lv:10", "half", "ring", "greenroom"]);
  assert.deepEqual(rolesWanted({ xp: L10 }), ["lv:10"]);
  const keys = roleSpecs().map((r) => r.key); for (const k of ["half", "ring", "greenroom"]) assert.ok(keys.includes(k));
  assert.ok(roleSpecs().filter((r) => ["half", "ring", "greenroom"].includes(r.key)).every((r) => !r.color && !r.hoist), "hidden roles: no colour, not hoisted");
});

test("panels render: the act here takes an answer, the word box shows with five pieces", () => {
  const p = { xp: L10, alias: allClues() };
  const a = trickHtml(p, "parlour", esc); assert.match(a, /id="lt-ans"/); assert.match(a, /0 of 5/); assert.doesNotMatch(a, /id="lt-word"/);
  HOST_IDS.forEach((h, i) => recordAct(p, h, `${i + 1}:QQ`));
  const b = trickHtml(p, "oracle", esc); assert.match(b, /id="lt-word"/); assert.doesNotMatch(b, /id="lt-ans"/); assert.match(b, /1·QQ/);
  assert.match(ringHtml({ ring: { at: 1 } }, esc), /lt-secret/);
  assert.doesNotMatch(ringHtml({ ring: { at: 1, secret: { text: "hi", status: "approved" } } }, esc), /lt-secret/);
  assert.equal(secretText("<b>@everyone</b>  hi\n"), "b everyone /b hi");
});

test("/api/ring: the Worker checks the saved progress, records the ring once and sends a private note", async () => {
  const me = { id: "77", global_name: "Ada" }, calls = [];
  const fetchImpl = async (url, o = {}) => { calls.push(url); return url.endsWith("/users/@me/channels") ? { ok: true, json: async () => ({ id: "dm1" }) } : { ok: true, json: async () => ({}) }; };
  const prog = { v: 1, xp: L10, alias: allClues(), trick: { acts: Object.fromEntries(HOST_IDS.map((h, i) => [h, `${i + 1}:QQ`])) } };
  let kv = kvMock({ "progress:77": { ...prog, xp: 100 } }), env = { PROFILES: kv, DISCORD_BOT_TOKEN: "x" };
  assert.equal((await takeRing(env, me, { word: "x" }, fetchImpl, 1, async () => true)).status, 403, "below level 10");
  kv = kvMock({ "progress:77": prog }); env = { PROFILES: kv, DISCORD_BOT_TOKEN: "x" };
  assert.equal((await takeRing(env, me, { word: "nope" }, fetchImpl)).status, 400, "the real word check refuses a wrong word");
  const r = await takeRing(env, me, { word: "right" }, fetchImpl, 1000, async () => true);
  assert.equal(r.ok, true); assert.equal(r.fresh, true); assert.equal(r.dm, true); assert.ok(calls.some((u) => u.endsWith("/channels/dm1/messages")));
  assert.equal((await takeRing(env, me, { word: "right" }, fetchImpl, 2000, async () => true)).fresh, false, "once");
  assert.deepEqual(await ringPublic(env, "credits"), { names: ["Ada"] });
  assert.equal((await ringSecret(env, { id: "5" }, { text: "hello there" })).status, 403, "holders only");
  const s = await ringSecret(env, me, { text: "Under the third shelf, a mirror." }); assert.equal(s.secret.status, "waiting");
  assert.deepEqual(await ringPublic(env, "whispers"), { line: null }, "nothing until staff approve");
  const req = (method, body, key = "k") => ({ method, headers: { get: (h) => (h === "x-wallet-key" ? key : null) }, json: async () => body });
  assert.equal((await ringStaff({ ...env, WALLET_KEY: "k" }, req("GET", null, "bad"))).status, 403);
  assert.equal((await ringStaff({ ...env, WALLET_KEY: "k" }, req("GET"))).count, 1);
  assert.equal((await ringStaff({ ...env, WALLET_KEY: "k" }, req("POST", { userId: "77", ok: true }))).secret.status, "approved");
  assert.deepEqual(await ringPublic(env, "whispers"), { line: { text: "Under the third shelf, a mirror.", by: "Ada" } });
  assert.equal((await ringSecret(env, me, { text: "change it" })).status, 409, "an approved secret is final");
  await ringSecret(env, me, { credit: false }); assert.deepEqual(await ringPublic(env, "credits"), { names: [] });
});

test("/api/level: the ring comes from KV, not from the saved progress", async () => {
  const kv = kvMock({ "progress:7": { v: 1, xp: L10, ring: { at: 5 } } });
  const fetchImpl = async (url, o = {}) => (url.endsWith("/members/7") ? { ok: true, json: async () => ({ joined_at: "2026-12-10T00:00:00Z", roles: [] }) } : { ok: true });
  const env = { DISCORD_BOT_TOKEN: "x", PROFILES: kv, HOUSE_GATE: "on", ROLE_IDS: JSON.stringify({ "lv:10": "10", ring: "11" }) };
  let r = await levelSync(env, "7", "1530029383404884069", fetchImpl);
  assert.deepEqual(r.roles, { added: 1, removed: 0, failed: 0 }, "a ring written by the client alone gives no role"); assert.equal(r.ring, undefined);
  await kv.put("ring:7", JSON.stringify({ at: 9, credit: true }));
  r = await levelSync(env, "7", "1530029383404884069", fetchImpl);
  assert.deepEqual(r.roles, { added: 2, removed: 0, failed: 0 }); assert.deepEqual(r.ring, { at: 9, credit: true });
});
