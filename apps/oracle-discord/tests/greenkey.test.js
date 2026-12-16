// The Watcher's Green Key, the hidden ½ (activity/src/greenkey.js, greenkey-kv.js, Worker /api/gkey, Gateway).
import { test } from "node:test";
import assert from "node:assert/strict";
import { STEPS, letterFor, wordFor, canonKey, blinkDay, greenToday, greenKeyHtml, done } from "../activity/src/greenkey.js";
import { gkeyMark, gkeyState, gkeyDoor, gkeySpeak, peopleWins } from "../activity/src/greenkey-kv.js";
import { levelSync } from "../activity/worker.mjs";
import { Gateway } from "../activity/gateway.mjs";

const esc = (s) => String(s);
const kvMock = (init = {}) => { const m = new Map(Object.entries(init).map(([k, v]) => [k, JSON.stringify(v)]));
  return { m, get: async (k, t) => { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, put: async (k, v) => { m.set(k, v); } }; };
const ID = "123456789", KEY = "test-key";

test("letters are the member's own and stable", async () => {
  const a = await wordFor(KEY, ID), b = await wordFor(KEY, "987654321");
  assert.match(a, /^[A-HJ-NPR-Z]{4}$/); assert.equal(a, await wordFor(KEY, ID)); assert.notEqual(a, b);
  assert.equal(a[2], await letterFor(KEY, ID, "make")); assert.equal(canonKey(" ab-c d!"), "ABCD");
  assert.ok(blinkDay(ID) >= 0 && blinkDay(ID) < 7);
});

test("state: steps, letters only for found steps, a member win counts as play at level 4+", async () => {
  const kv = kvMock({ ["progress:" + ID]: { v: 1, xp: 2400, rooms: { record: { g: { gambit: { p: [1, 0, 0] } } } } } }), env = { PROFILES: kv, ORACLE_KEY: KEY };
  assert.equal(peopleWins({ rooms: { record: { g: { a: { p: [2, 1, 0], a: [5, 0, 0] }, b: { p: [1, 0, 0] } } } } }), 3, "practice wins don't count");
  let s = await gkeyState(env, ID); assert.ok(s.steps.play); assert.deepEqual(Object.keys(s.letters), ["play"]); assert.equal(s.half, false);
  assert.equal(await gkeyMark(env, ID, "read"), true); assert.equal(await gkeyMark(env, ID, "read"), false); assert.equal(await gkeyMark(env, ID, "nope"), false);
  s = await gkeyState(env, ID); assert.equal(done(s.steps), 2);
  const low = kvMock({ ["progress:" + ID]: { v: 1, xp: 100, rooms: { record: { g: { gambit: { p: [1, 0, 0] } } } } } });
  assert.equal((await gkeyState({ PROFILES: low, ORACLE_KEY: KEY }, ID)).steps.play, undefined, "below level 4 nothing counts");
});

test("door: level 4+ and only on the member's green day", async () => {
  const env = { PROFILES: kvMock({ ["progress:" + ID]: { v: 1, xp: 2400 } }), ORACLE_KEY: KEY };
  const day = blinkDay(ID), on = new Date(Date.UTC(2026, 11, 13 + day)), off = new Date(Date.UTC(2026, 11, 13 + ((day + 1) % 7)));
  assert.equal(greenToday(ID, on), true);
  assert.equal((await gkeyDoor(env, ID, off)).status, 409);
  const r = await gkeyDoor(env, ID, on); assert.equal(r.ok, true); assert.ok(r.letters.door);
  assert.equal((await gkeyDoor({ PROFILES: kvMock({ ["progress:" + ID]: { v: 1, xp: 900 } }), ORACLE_KEY: KEY }, ID, on)).status, 403);
});

test("speak: all four letters, in order, gives the ½ once and a private note", async () => {
  const kv = kvMock({ ["progress:" + ID]: { v: 1, xp: 2400 } }), env = { PROFILES: kv, ORACLE_KEY: KEY }, notes = [];
  for (const s of ["door", "read", "make"]) await gkeyMark(env, ID, s);
  assert.equal((await gkeySpeak(env, ID, "ABCD")).status, 403, "play still missing");
  await gkeyMark(env, ID, "play");
  assert.equal((await gkeySpeak(env, ID, "ZZZZ")).status, 400);
  const w = await wordFor(KEY, ID), r = await gkeySpeak(env, ID, w.toLowerCase().split("").join(" "), async (t) => { notes.push(t); return true; });
  assert.equal(r.fresh, true); assert.equal(r.dm, true); assert.equal(notes.length, 1);
  assert.equal((await gkeySpeak(env, ID, w)).fresh, false);
  assert.match(greenKeyHtml(await gkeyState(env, ID), esc), /Green Key is yours/);
  assert.equal((await gkeySpeak({ PROFILES: kv }, ID, w)).status, 503, "no key, no word");
});

test("panel: hints for every step, the word box once all four are found", () => {
  const a = greenKeyHtml({ steps: { door: 1 }, letters: { door: "K" } }, esc);
  assert.equal((a.match(/sec-card/g) || []).length, STEPS.length); assert.match(a, /Letter 1: <code>K/); assert.doesNotMatch(a, /gk-word/);
  assert.match(greenKeyHtml({ steps: { door: 1, read: 1, make: 1, play: 1 }, letters: {} }, esc), /gk-word/);
});

test("/api/level reports the ½ from KV and syncs the hidden role", async () => {
  const kv = kvMock({ "progress:7": { v: 1, xp: 2400 }, "half:7": { at: 1 } });
  const fetchImpl = async (url) => (url.endsWith("/members/7") ? { ok: true, json: async () => ({ joined_at: "2026-12-10T00:00:00Z", roles: [] }) } : { ok: true });
  const r = await levelSync({ DISCORD_BOT_TOKEN: "x", PROFILES: kv, HOUSE_GATE: "on", ROLE_IDS: JSON.stringify({ "lv:4": "4", half: "5" }) }, "7", "1530029383404884069", fetchImpl);
  assert.equal(r.half, true); assert.deepEqual(r.roles, { added: 2, removed: 0, failed: 0 });
});

test("Gateway: a thought in Machine Mind and a post in #showcase mark steps; a DM speaks the word", async () => {
  const kv = kvMock({ ["progress:" + ID]: { v: 1, xp: 2400 } }), store = new Map(), sent = [];
  const gw = new Gateway({ storage: { get: async (k) => store.get(k), put: async (k, v) => store.set(k, v), delete: async (k) => store.delete(k), getAlarm: async () => 1, setAlarm: async () => {} } }, { PROFILES: kv, ORACLE_KEY: KEY, GUILD_ID: "1" });
  const CH = { t1: { type: 11, name: "Some book", parent_id: "f1" }, f1: { type: 15, name: "📚・machine-mind・15" }, s1: { type: 0, name: "showcase" }, g1: { type: 0, name: "general" } };
  gw.api = async (method, path, body) => { if (method === "GET") { const c = CH[path.split("/").pop()]; return { ok: !!c, json: async () => c }; } sent.push([path, body]); return { ok: true, json: async () => ({}) }; };
  const msg = (o) => ({ id: "m", author: { id: ID }, guild_id: "1", attachments: [], embeds: [], ...o });
  await gw.greenKey(msg({ channel_id: "t1", content: "nice" }));
  assert.equal(await kv.get("gkey:" + ID, "json"), null, "too short for a thought");
  await gw.greenKey(msg({ channel_id: "t1", content: "This chapter on perceptrons changed how I think about learning." }));
  await gw.greenKey(msg({ channel_id: "s1", content: "my render", attachments: [{ id: "a" }] }));
  await gw.greenKey(msg({ channel_id: "g1", content: "hello there everyone, long enough message" }));
  const st = await kv.get("gkey:" + ID, "json"); assert.ok(st.read && st.make); assert.equal(st.door, undefined);
  await gkeyMark({ PROFILES: kv }, ID, "door"); await gkeyMark({ PROFILES: kv }, ID, "play");
  const w = await wordFor(KEY, ID);
  assert.equal(await gw.greenKey({ id: "d", author: { id: ID }, channel_id: "dm", content: "greenroom " + w }), true);
  assert.ok(await kv.get("half:" + ID, "json")); assert.match(sent.at(-1)[1].content, /Green/);
  assert.equal(await gw.greenKey({ id: "d2", author: { id: ID }, channel_id: "dm", content: "hello oracle" }), false, "other DMs go on to the gifts reader");
});

test("lantern: 💎 50 from saved progress, lights the next unfound step once, says where (never a letter)", async () => {
  const { gkeyLantern } = await import("../activity/src/greenkey-kv.js");
  const { lanternFor, nextStep, LANTERN_COST } = await import("../activity/src/greenkey.js");
  const kv = kvMock({ ["progress:" + ID]: { v: 1, xp: 2400, essence: 70 }, ["gkey:" + ID]: { door: 1 } }), env = { PROFILES: kv, ORACLE_KEY: KEY };
  assert.equal(nextStep({ door: 1 }), "read"); assert.equal(LANTERN_COST, 50);
  let r = await gkeyLantern(env, ID); assert.equal(r.ok, true); assert.equal(r.fresh, true); assert.equal(r.step, "read");
  assert.equal(r.progress.essence, 20); assert.equal((await kv.get("progress:" + ID, "json")).essence, 20);
  r = await gkeyLantern(env, ID); assert.equal(r.fresh, false, "a lit step is free"); assert.equal((await kv.get("progress:" + ID, "json")).essence, 20);
  await gkeyMark(env, ID, "read");
  r = await gkeyLantern(env, ID); assert.equal(r.status, 402, "too poor for the next one");
  const s = await gkeyState(env, ID); assert.equal(s.lit.read, lanternFor("read", ID));
  const word = await wordFor(KEY, ID); for (const st of STEPS) assert.ok(!lanternFor(st.id, ID).includes(word));
  assert.match(greenKeyHtml({ steps: { door: 1, read: 1 }, letters: {}, lit: {} }, esc), /gk-lantern/);
  assert.equal((await gkeyLantern({ PROFILES: kvMock({ ["progress:" + ID]: { v: 1, xp: 100, essence: 500 } }), ORACLE_KEY: KEY }, ID)).status, 403);
});

test("clue lines: level 11 only, follow the next unfound step, then the green door", async () => {
  const { clueFor, CLUES } = await import("../activity/src/greenkey.js");
  assert.equal(clueFor({ steps: {} }, 10), null, "nothing below level 11");
  assert.equal(clueFor(null, 11), CLUES.door);
  assert.equal(clueFor({ steps: { door: 1, read: 1 } }, 11), CLUES.make);
  assert.equal(clueFor({ steps: { door: 1, read: 1, make: 1, play: 1 } }, 11), CLUES.speak);
  assert.equal(clueFor({ half: true }, 11), CLUES.half);
});
