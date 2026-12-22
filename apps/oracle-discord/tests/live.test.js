// The Living Server (src/live/): every feature, with a fake KV, a fake Discord and a fixed clock.
import test from "node:test";
import assert from "node:assert/strict";
import { CONFIG_KEY, dayKey, discord, FEATURES, HOSTS, isMorning, mondayOf } from "../src/live/core.js";
import { tick } from "../src/live/tick.js";
import { liveInteraction } from "../src/live/buttons.js";
import { momentsOf, onProgress, standing } from "../src/live/moments.js";
import { bestOf, dispatchPost, featured } from "../src/live/dispatch.js";
import { cupKey, scoreDay, seasonNo, seasonOf, settleCup, standings } from "../src/live/cup.js";
import { advance, WORKS, workView } from "../src/live/greatwork.js";
import { channelOf, syncOpen } from "../src/live/tables.js";
import { ballot, nextNight, runNight, winnerOf } from "../src/live/night.js";
import { answerRiddle, riddleOf, riddlePost, tally } from "../src/live/riddle.js";
import { checkIntro, startReply } from "../src/live/start.js";
import { countDay } from "../src/live/partners.js";
import { FORFEIT, postAlarm, postRoute, postTable, REMIND, resultOf, turnId } from "../src/live/bypost.js";
import { runExhibition } from "../src/live/exhibition.js";
import { liveView } from "../src/live/api.js";
import { flip, hideList, nightEvent, NEW_ROOMS, quietRooms, roomBody, showList, VIEW } from "../src/live/setup.js";
import { DAILIES, POST_GAMES, TABLES } from "../src/live/games.js";
import { LEVELS } from "../activity/src/levels.js";
import { hasReferee } from "../activity/referee.mjs";
import { joinPost } from "../activity/src/live/post-table.js";
import { liveHtml, hangHtml, myTurns } from "../activity/src/live/panel.js";

const U = (n) => String(100000000000000000n + BigInt(n));
function fakeKv(seed = {}) {
  const m = new Map(Object.entries(seed).map(([k, v]) => [k, { v: typeof v === "string" ? v : JSON.stringify(v) }]));
  return { m, async get(k, t) { const x = m.get(k); return !x ? null : t === "json" ? JSON.parse(x.v) : x.v; }, async getWithMetadata(k) { const x = m.get(k); return x ? { value: x.v, metadata: x.meta } : { value: null }; },
    async put(k, v, o = {}) { m.set(k, { v, meta: o.metadata }); }, async delete(k) { m.delete(k); },
    async list({ prefix, cursor }) { const all = [...m.keys()].filter((k) => k.startsWith(prefix)).sort(), at = +(cursor || 0), page = all.slice(at, at + 3); return { keys: page.map((name) => ({ name, metadata: m.get(name).meta })), list_complete: at + 3 >= all.length, cursor: String(at + 3) }; } };
}
/** A fake Discord: records calls; answer(method, path, body) may return data, or false for a failure. */
function fakeDiscord(answer = () => undefined) {
  const calls = []; let n = 0;
  const f = async (url, o = {}) => { const path = url.replace("https://discord.com/api/v10", ""), body = o.body ? JSON.parse(o.body) : null, c = { method: o.method || "GET", path, body }; calls.push(c); const a = answer(c.method, path, body); if (a instanceof Response) return a;
    return a === false ? new Response("{}", { status: 500 }) : new Response(JSON.stringify(a === undefined ? { id: "m" + ++n } : a), { status: 200 }); };
  return { calls, f, posts: () => calls.filter((c) => c.method === "POST" && c.path.endsWith("/messages")) };
}
const CFG = (...on) => ({ on: Object.fromEntries(on.map((f) => [f, true])), ch: { path: "1", dispatch: "2", cup: "3", greatwork: "4", night: "5", riddle: "6", intro: "7", exhibition: "8", exhibitvote: "9", voice: "10" }, roles: { dispatch: "r1", tables: "r2", night: "r3", cup: "r4" }, night: { dow: 5, hour: 19, minute: 0 } });
const env = (kv) => ({ PROFILES: kv, DISCORD_BOT_TOKEN: "t" });
const at = (s) => Date.parse(s);
const fits = (b) => { for (const e of b.embeds || []) { assert.ok((e.title || "").length <= 256 && e.description.length <= 4096); assert.ok(!/undefined|NaN|null/.test(JSON.stringify(e)), JSON.stringify(e)); }
  for (const r of b.components || []) { assert.ok(r.components.length <= 5); for (const c of r.components) { if (c.type === 2) assert.ok(c.label.length <= 80 && c.label.length > 0); if (c.custom_id) assert.ok(c.custom_id.length <= 100); } } };

test("off by default: no config means no posts, no writes and no in-game page", async () => {
  const kv = fakeKv(), d = fakeDiscord();
  assert.deepEqual(await tick(env(kv), at("2027-01-04T14:00:00Z"), d.f), []); assert.equal(d.calls.length, 0); assert.equal(kv.m.size, 0);
  const r = await liveInteraction(env(kv), { type: 3, data: { custom_id: "live:mom" }, member: { user: { id: U(1) } } }, { fetchImpl: d.f });
  assert.match(r.data.content, /isn't open/); assert.equal(await liveInteraction(env(kv), { type: 3, data: { custom_id: "guide:x" } }), null);
  const v = await liveView(env(kv), { id: U(1) }, "2026-12-22"); assert.ok(!Object.values(v.on).some(Boolean));
});
test("posts can only ping the roles named, never members or everyone", async () => {
  const d = fakeDiscord(); await discord({ DISCORD_BOT_TOKEN: "t" }, d.f).post("1", { content: "@everyone" }, ["r", null]); assert.deepEqual(d.calls[0].body.allowed_mentions, { parse: [], roles: ["r"] });
});
test("Dispatch: once a morning, retried after a failure, names cleaned", async () => {
  const kv = fakeKv({ [CONFIG_KEY]: CFG("dispatch"), "daily:rummy:2026-12-21": { e: { [U(1)]: { n: "@everyone *Mira*", s: 40, w: 1, t: 1 }, [U(2)]: { n: "Bo", s: 90, w: 0, t: 2 } } } });
  let ok = false; const d = fakeDiscord(() => (ok ? undefined : false));
  await tick(env(kv), at("2026-12-22T12:00:00Z"), d.f); assert.equal(d.calls.length, 0, "not morning yet");
  assert.deepEqual(await tick(env(kv), at("2026-12-22T13:20:00Z"), d.f), []); ok = true;
  assert.deepEqual(await tick(env(kv), at("2026-12-22T13:30:00Z"), d.f), ["dispatch"]); assert.deepEqual(await tick(env(kv), at("2026-12-22T13:40:00Z"), d.f), []);
  const b = d.posts().at(-1).body; fits(b); assert.match(b.embeds[0].description, /Mira\*\* with 40/); assert.ok(!b.embeds[0].description.includes("@everyone")); assert.equal(b.content, "<@&r1>");
  const hosts = new Set(); for (let i = 0; i < 10; i++) { const day = dayKey(at("2026-12-22T00:00:00Z") + i * 864e5); hosts.add(dispatchPost(day, []).embeds[0].author.name); fits(dispatchPost(day, [])); assert.equal(featured(day).length, 3); }
  assert.equal(hosts.size, 5); assert.equal((await bestOf(kv, "2026-12-21"))[0].count, 2); assert.ok(isMorning(at("2026-12-22T13:10:00Z")));
});
test("Moments: baseline is silent, each step is said once, the hidden levels never are", async () => {
  const kv = fakeKv(), d = fakeDiscord(), api = discord({ DISCORD_BOT_TOKEN: "t" }, d.f), me = { id: U(5), username: "Mira" }, cfg = CFG("moments"), go = (p) => onProgress({ kv, cfg, api, me, p });
  assert.deepEqual(await go({ xp: 900, path: ["oracle"] }), []); assert.equal((await go({ xp: 2500, path: ["oracle"] })).length, 1); fits(d.posts()[0].body); assert.match(d.posts()[0].body.embeds[0].description, /Level 4, Groundsworn/);
  await go({ xp: 100 }); await go({ xp: 2500, path: ["oracle"] }); assert.equal(d.posts().length, 1, "older progress from another device repeats nothing");
  assert.equal((await go({ xp: 2500, path: ["oracle"], trophies: { rummy: { tier: 4 } } }))[0].k, "prism");
  const path = ["oracle", "alchemist", "observatory", "parlour", "scriptorium"]; assert.deepEqual((await go({ xp: 9000, path })).map((x) => x.k), ["level", "sealed"]);
  assert.equal(standing({ xp: 99999, ring: { at: 1 }, half: true }).lv, 10); assert.deepEqual(momentsOf(standing({ xp: 99999 }), { xp: 99999, ring: { at: 1 }, half: true }).news, []);
  const before = d.posts().length; await liveInteraction({ PROFILES: Object.assign(kv, {}), DISCORD_BOT_TOKEN: "t" }, { type: 3, data: { custom_id: "live:mom" }, user: me }, { fetchImpl: d.f });
  await kv.put(CONFIG_KEY, JSON.stringify(cfg)); const r = await liveInteraction(env(kv), { type: 3, data: { custom_id: "live:mom" }, user: me }, { fetchImpl: d.f }); assert.match(r.data.content, /\*\*off\*\*/);
  await go({ xp: LEVELS[6].at, path }); assert.equal(d.posts().length, before, "switched off: nothing is announced");
});
test("Pings: the button adds the role, then takes it away", async () => {
  const kv = fakeKv({ [CONFIG_KEY]: CFG("pings") }), d = fakeDiscord(), it = (roles) => ({ type: 3, data: { custom_id: "live:ping:night" }, member: { roles, user: { id: U(1) } } });
  assert.match((await liveInteraction(env(kv), it([]), { fetchImpl: d.f })).data.content, /\*\*on\*\*/); assert.match((await liveInteraction(env(kv), it(["r3"]), { fetchImpl: d.f })).data.content, /\*\*off\*\*/);
  assert.deepEqual(d.calls.map((c) => c.method), ["PUT", "DELETE"]); assert.match(d.calls[0].path, /\/roles\/r3$/);
});
test("Pulse: a private message to the owner on Mondays, counts only", async () => {
  const kv = fakeKv({ [CONFIG_KEY]: CFG("pulse"), "daily:rummy:2026-12-22": { e: { [U(1)]: { n: "Secretname", s: 1, w: 1 } } } });
  for (const [d, u] of [["2026-12-22", 1], ["2026-12-23", 2], ["2026-12-16", 1]]) await kv.put(`act:${d}:${U(u)}`, "1"); await kv.put("multi:2026-12-24:rummy:x", "1");
  const d = fakeDiscord((m, p) => (p.endsWith("/channels") ? { id: "dm" } : m === "GET" ? { owner_id: U(9) } : undefined));
  assert.deepEqual(await tick(env(kv), at("2026-12-28T13:20:00Z"), d.f), ["pulse"]); const p = d.posts()[0]; assert.equal(p.path, "/channels/dm/messages");
  assert.match(p.body.content, /\*\*2\*\* played \(1 the week before\)\. \*\*1\*\* of them came back/); assert.ok(!p.body.content.includes("Secretname") && !p.body.content.includes(U(1)));
  assert.deepEqual(await tick(env(fakeKv({ [CONFIG_KEY]: CFG("pulse") })), at("2026-12-29T13:20:00Z"), d.f), []);
});
test("House Cup: capped, averaged per active member, never counted twice, closes each quarter", async () => {
  const doc = { e: {}, week: { id: "", e: {} }, last: "" }; scoreDay(doc, "2027-01-04", { a: [1, 1, 1, 1, 1, 1, 1], b: [0, 0, 0], c: [1, 1, 1] }, { a: "oracle", b: "oracle", c: "parlour" });
  assert.equal(doc.e.a.p, 15); assert.equal(standings(doc)[0].score, 9); scoreDay(doc, "2027-01-04", { a: [1] }, { a: "oracle" }); assert.equal(doc.e.a.p, 15);
  assert.equal(seasonOf("2027-03-31"), "2027-Q1"); assert.equal(seasonNo("2027-Q2"), 2); assert.equal(mondayOf("2027-01-03"), "2026-12-28");
  const kv = fakeKv({ [cupKey("2027-Q1")]: doc, ["progress:" + U(1)]: { path: ["alchemist"] } });
  assert.deepEqual(await settleCup({ kv: fakeKv(), day: "2026-12-31", runs: { a: [1] } }), { closed: null });
  const { closed } = await settleCup({ kv, day: "2027-04-01", runs: { [U(1)]: [1] } }); assert.equal(closed.house, "oracle"); assert.equal((await kv.get("cup:conch", "json")).season, "2027-Q1");
  assert.equal(standings(await kv.get(cupKey("2027-Q2"), "json"))[0].house, "alchemist");
  const k2 = fakeKv({ [CONFIG_KEY]: CFG("cup"), "progress:a": { path: ["oracle"] }, "daily:rummy:2027-01-10": { e: { a: { n: "A", s: 1, w: 1 } } }, "arcade:sigil-snap:2027-01-04": { e: { a: { n: "A", h: "seance", s: 9, t: 1 } } } }), d = fakeDiscord();
  assert.deepEqual(await tick(env(k2), at("2027-01-11T13:20:00Z"), d.f), ["settle-cup", "cup-closed", "cup-card"]); fits(d.posts()[0].body); assert.equal(d.posts().length, 1);
  assert.equal((await k2.get(cupKey("2027-Q1"), "json")).e.a.p, 10, "daily 3 + arcade 7");
});
test("Great Work: any daily moves it on, each day counts once, finishing opens the story for all", async () => {
  let doc = null, got = null, day = at("2027-01-01T00:00:00Z"); ({ doc, finished: got } = advance(doc, dayKey(day), 59, 1)); assert.equal(got, null); assert.equal(advance(doc, dayKey(day), 50, 1).doc.n, 59);
  ({ doc, finished: got } = advance(doc, dayKey(day + 864e5), 1, 1)); assert.equal(got.id, WORKS[0].id); assert.equal(workView(doc).done[0].story.length, 3); assert.equal(workView(doc).now.name, WORKS[1].name);
  assert.equal(workView({ i: 4, n: 0, done: [] }).now, null);
  const kv = fakeKv({ [CONFIG_KEY]: CFG("greatwork"), gw: { i: 0, n: 59, last: "2026-12-20", done: [] }, "daily:rummy:2026-12-21": { e: { a: { s: 1 } } } }), d = fakeDiscord();
  assert.deepEqual(await tick(env(kv), at("2026-12-22T13:20:00Z"), d.f), ["settle-greatwork", "work-card"]); fits(d.posts()[0].body); assert.match(d.posts()[0].body.embeds[0].title, /^Finished/);
});
test("Table's open: posts after a wait in the game's own channel, clears when someone sits", async () => {
  const G = "1530029383404884069", inst = `i-1-gc-${G}-777`; assert.equal(channelOf(inst), "777"); assert.equal(channelOf("i-1-pc-5"), null); assert.equal(channelOf("i-1-gc-9-777"), null);
  const kv = fakeKv({ [CONFIG_KEY]: CFG("tables", "pulse") }), d = fakeDiscord(), s = new Map([["where", { game: "rummy", inst }]]); let alarm = 0;
  const storage = { get: async (k) => s.get(k), put: async (k, v) => s.set(k, v), delete: async (k) => s.delete(k), setAlarm: async (t) => { alarm = t; } }, go = (members, due) => syncOpen({ storage, env: env(kv), members, due, now: 1e12, fetchImpl: d.f }), A = { id: "a", name: "Ann" }, B = { id: "b", name: "Bo" };
  await go([A]); assert.equal(d.calls.length, 0); assert.equal(alarm, 1e12 + 25000); await go([A], true); assert.match(d.calls[0].body.content, /Rummy\*\* needs one more\. Ann/); assert.equal(d.calls[0].path, "/channels/777/messages");
  await go([A, B]); assert.equal(d.calls[1].method, "DELETE"); assert.ok([...kv.m.keys()].some((k) => k.startsWith("multi:"))); await go([]); await go([A], true); assert.equal(d.calls.length, 2, "quiet for ten minutes");
});
test("Game night: a ballot two days before, one opening, the vote decides", async () => {
  const kv = fakeKv(), cfg = CFG("night"), start = at("2026-12-26T02:00:00Z"); assert.equal(nextNight(at("2026-12-22T00:00:00Z"), cfg.night), start); assert.equal(nextNight(start, cfg.night), start);
  const poll = { results: { answer_counts: [{ id: 3, count: 4 }, { id: 1, count: 2 }] } }, d = fakeDiscord((m) => (m === "GET" ? { poll } : undefined)), api = discord({ DISCORD_BOT_TOKEN: "t" }, d.f), go = (t) => runNight({ kv, cfg, api, now: at(t) });
  assert.equal(await go("2026-12-23T20:00:00Z"), null); assert.equal(await go("2026-12-24T02:10:00Z"), "ballot"); assert.equal(await go("2026-12-24T02:20:00Z"), null);
  assert.equal(await go("2026-12-26T02:00:00Z"), "open"); assert.equal(await go("2026-12-26T02:10:00Z"), null); assert.match(d.posts()[1].body.embeds[0].description, /Constellation Rummy/); fits(d.posts()[1].body);
  assert.ok(winnerOf(null, start)); assert.ok(ballot(start).poll.answers.length <= 10);
});
test("Riddle: 400 days of four different years with one truth; one answer each; the reveal adds up", async () => {
  for (let i = 0; i < 400; i++) { const day = dayKey(at("2026-12-22T00:00:00Z") + i * 864e5), r = riddleOf(day); assert.equal(new Set(r.options.map((o) => o.text)).size, 4, day); assert.equal(r.options.filter((o) => !o.by).length, 1); assert.equal(new Set(r.options.filter((o) => o.by).map((o) => o.by.id)).size, 3); fits(riddlePost(day)); }
  const day = "2026-12-22", kv = fakeKv({ [CONFIG_KEY]: CFG("riddle") }), now = at("2026-12-22T15:00:00Z"), right = riddleOf(day).options.findIndex((o) => !o.by), wrong = (right + 1) % 4;
  await answerRiddle(kv, day, "a", right, now); await answerRiddle(kv, day, "b", wrong, now); assert.match(await answerRiddle(kv, day, "a", wrong, now), /already answered/); for (const x of "cde") await answerRiddle(kv, day, x, wrong, now);
  assert.equal((await tally(kv, day))[wrong], 4); assert.match(await answerRiddle(kv, day, "z", 0, at("2026-12-23T14:00:00Z")), /closed/); assert.match(await answerRiddle(kv, day, "z", 9, now), /faded/);
  const d = fakeDiscord(); await tick(env(kv), at("2026-12-23T13:20:00Z"), d.f); assert.match(d.posts()[0].body.embeds[0].description, /1 of 5 got it\.[\s\S]*fooled 4/); fits(d.posts()[0].body);
  const live = await liveInteraction(env(fakeKv({ [CONFIG_KEY]: CFG("riddle") })), { type: 3, data: { custom_id: `live:rid:${day}:0` }, member: { user: { id: U(3) } } }, { now }); assert.match(live.data.content, /Locked in/); assert.equal(live.data.flags, 64);
});
test("First ten minutes: steps tick off, the intro is filtered, posted once and answered by the host", async () => {
  const kv = fakeKv({ [CONFIG_KEY]: CFG("start") }), d = fakeDiscord(), user = { id: U(1), global_name: "Mira" }, press = (id, type = 3, extra = {}) => liveInteraction(env(kv), { type, data: { custom_id: id, ...extra }, member: { user } }, { fetchImpl: d.f }), say = (t) => press("live:intro", 5, { components: [{ components: [{ custom_id: "line", value: t }] }] });
  assert.match((await press("live:start")).data.content, /▫️ Pick your House/); assert.equal((await press("live:intro")).type, 9); assert.match((await say("hello all")).data.content, /House first/);
  await kv.put("progress:" + U(1), JSON.stringify({ path: ["parlour"], daily: { rummy: { played: 1 } } })); assert.match((await press("live:start")).data.content, /✅ Play one short game/);
  assert.ok(!checkIntro("join discord.gg/abc").ok); assert.ok(!checkIntro("a perfectly fine long line of many words here, then http://x.y").ok); assert.match((await say("see https://x.com")).data.content, /No links/); assert.equal(d.posts().length, 0);
  assert.match((await say("I like *old* magic tricks")).data.content, /Posted/); const b = d.posts()[0].body; fits({ embeds: [b.embeds[0]] }); assert.match(b.embeds[1].author.name, /Madame Rook/); assert.match(b.embeds[0].description, /I like old magic tricks/);
  assert.match((await say("again")).data.content, /already said hello/); assert.equal(startReply({ house: "oracle", played: true, intro: true }).components.length, 0);
});
test("Study partners: invite, accept, a missed day pauses and never wipes, leaving clears up", async () => {
  const kv = fakeKv({ [CONFIG_KEY]: CFG("partners") }), d = fakeDiscord(), A = { id: U(1), username: "Ann" }, B = { id: U(2), username: "Bo" }, go = (user, id, data = {}) => liveInteraction(env(kv), { type: 3, data: { custom_id: id, ...data }, user }, { fetchImpl: d.f });
  assert.equal((await go(A, "live:sp")).data.components[0].components[0].type, 5); assert.match((await go(A, "live:sp:ask", { values: [B.id], resolved: { users: { [B.id]: B } } })).data.content, /sent/);
  assert.match((await go(A, "live:sp:ask", { values: [A.id], resolved: { users: { [A.id]: A } } })).data.content, /another person/); assert.match((await go({ id: U(3) }, `live:sp:yes:${A.id}`)).data.content, /run out/);
  assert.match((await go(B, `live:sp:yes:${A.id}`)).data.content, /with \*\*Ann/);
  await kv.put("daily:rummy:2026-12-21", JSON.stringify({ e: { [A.id]: { s: 1 }, [B.id]: { s: 1 } } })); await kv.put("daily:rummy:2026-12-22", JSON.stringify({ e: { [A.id]: { s: 1 } } }));
  await tick(env(kv), at("2026-12-22T13:20:00Z"), d.f); assert.match((await go(A, "live:sp")).data.content, /streak: \*\*1\*\* day/); await tick(env(kv), at("2026-12-23T13:20:00Z"), d.f); assert.match((await go(B, "live:sp")).data.content, /\*\*1\*\* day \(paused/);
  const p = { m: [{ id: "a" }], streak: 4, best: 4, last: "2026-01-02" }; assert.equal(countDay(p, "2026-01-02", new Set(["a"])), p);
  await go(A, "live:sp:leave"); assert.ok(![...kv.m.keys()].some((k) => k.startsWith("pact")), "a group of one closes");
});
const memory = () => { const s = new Map(); let alarm = null; return { s, alarmAt: () => alarm, get: async (k) => (s.has(k) ? structuredClone(s.get(k)) : undefined), put: async (k, v) => s.set(k, structuredClone(v)), delete: async (k) => s.delete(k), setAlarm: async (t) => { alarm = t; }, deleteAlarm: async () => { alarm = null; } }; };
test("Play by post: all five games run to the end; only the player to move moves; secrets stay secret", async () => {
  const { REFEREES } = await import("../activity/referee.mjs");
  for (const game of Object.keys(POST_GAMES)) {
    assert.ok(hasReferee(game)); const st = memory(), sent = [], o = { dm: async (id, b) => sent.push([id, b.content]), now: 1000, seed: 7 }, A = { id: "a", name: "Ann" }, B = { id: "b", name: "Bo" }, go = (x) => postTable(st, x, o);
    assert.equal((await go({ op: "new", id: "g", game, me: A })).status, 200); assert.equal((await go({ op: "accept", me: A })).status, 400); let r = await go({ op: "accept", me: B }); assert.equal(r.status, 200); assert.equal((await go({ op: "accept", me: { id: "c" } })).status, 409); assert.equal((await go({ op: "view", me: { id: "c" } })).status, 403);
    assert.equal(sent.length, 1); const idle = r.body.turn === "a" ? "b" : "a"; assert.equal((await go({ op: "move", me: { id: idle }, move: { type: "pass" } })).status, 400);
    for (let i = 0; i < 3000; i++) { const rec = await st.get("bp"), t = turnId(rec); if (!t) break; const E = REFEREES[game].E, L = E.legalMoves(rec.ref.s); r = await go({ op: "move", me: { id: t }, move: L[(i * 7) % L.length] }); assert.equal(r.status, 200, game + JSON.stringify(r.body)); }
    const end = await st.get("bp"); if (!resultOf(end)) await go({ op: "move", me: { id: turnId(end) }, move: { type: "resign" } }); assert.ok(resultOf(await st.get("bp")), game); assert.match(sent.at(-1)[1], /is over/); assert.equal(st.alarmAt(), null);
  }
});
test("Play by post: a reminder after three days, a forfeit after seven; a call table's alarm is left alone", async () => {
  const st = memory(), sent = [], dm = async (id, b) => sent.push([id, b.content]); await postTable(st, { op: "new", id: "g", game: "hexcraft", me: { id: "a", name: "Ann" } }, { dm, now: 0 }); await postTable(st, { op: "accept", me: { id: "b", name: "Bo" } }, { dm, now: 0 });
  assert.equal(st.alarmAt(), REMIND); const t = turnId(await st.get("bp")); assert.equal(await postAlarm(st, { dm, now: REMIND }), true); assert.equal(sent.at(-1)[0], t); assert.match(sent.at(-1)[1], /waiting/); assert.equal(st.alarmAt(), FORFEIT);
  await postAlarm(st, { dm, now: FORFEIT }); assert.equal(resultOf(await st.get("bp")), t === "a" ? "b" : "a"); assert.equal(await postAlarm(memory(), { dm }), false);
});
test("Play by post through the API and the in-game table", async () => {
  const kv = fakeKv({ [CONFIG_KEY]: CFG("bypost") }), objs = new Map(), TABLES_NS = { idFromName: (n) => n, get: (n) => ({ fetch: async (_u, o) => { if (!objs.has(n)) objs.set(n, memory()); const r = await postTable(objs.get(n), JSON.parse(o.body), { dm: async () => {} }); return new Response(JSON.stringify(r.body), { status: r.status }); } }) };
  const e = { ...env(kv), TABLES: TABLES_NS }, A = { id: U(1), username: "Ann" }, B = { id: U(2), username: "Bo" }, call = (me) => async (b) => (await postRoute(e, me, b)).body, r = await postRoute(e, A, { op: "new", game: "hexcraft" }), id = r.body.id;
  assert.equal((await postRoute(e, A, { op: "new", game: "constructor" })).status, 400); assert.equal((await postRoute(e, A, { op: "view", id: "../x" })).status, 400); assert.equal((await liveView(e, B, "2027-01-01")).post.open[0].name, "Ann");
  assert.equal((await postRoute(e, B, { op: "accept", id })).status, 200); const v = await liveView(e, A, "2027-01-01"); assert.equal(v.post.mine.length, 1); assert.equal(v.post.open.length, 0); assert.equal(myTurns(v), v.post.mine[0].turn === A.id ? 1 : 0);
  const first = v.post.mine[0].turn === A.id ? A : B, t = await joinPost(id, call(first), { every: () => 1, stop() {} }), got = []; t.on("ref", (x) => got.push(x)); await t.ref({ sync: true }); assert.equal(got[0].turn, got[0].side); assert.equal(t.isHost(), false);
  await t.ref({ move: { type: "nonsense" } }); assert.match(got.find((x) => x.error).error, /legal/); for (let i = 0; i < 5; i++) await postRoute(e, A, { op: "new", game: "hexcraft" }); assert.match((await postRoute(e, A, { op: "new", game: "hexcraft" })).body.error, /limit/);
});
test("Exhibition: vote on the 1st, own work refused, winner's picture kept, frame shown in the game", async () => {
  const snow = (t) => String((BigInt(at(t)) - 1420070400000n) << 22n), x = snow("2026-12-05T00:00:00Z"), y = snow("2026-12-09T00:00:00Z"), old = snow("2026-11-09T00:00:00Z"), kv = fakeKv({ [CONFIG_KEY]: CFG("exhibition") });
  const d = fakeDiscord((m, p) => (p.includes("threads/active") ? { threads: [{ id: x, parent_id: "8", name: "Moon", owner_id: U(1) }, { id: old, parent_id: "8", name: "Old", owner_id: U(1) }, { id: snow("2026-12-07T00:00:00Z"), parent_id: "other", name: "No" }] } : p.includes("archived") ? { threads: [{ id: y, parent_id: "8", name: "Sun", owner_id: U(2) }] }
    : p === "https://cdn/x.png" ? new Response(new Uint8Array(8), { headers: { "content-type": "image/png" } }) : m === "GET" ? { author: { username: "Bo" }, attachments: [{ url: "https://cdn/x.png", size: 8, content_type: "image/png" }] } : undefined));
  assert.deepEqual(await tick(env(kv), at("2027-01-01T13:20:00Z"), d.f), ["exhibition:vote"]); fits(d.posts()[0].body); assert.equal(d.posts()[0].body.components[0].components[0].options.length, 2);
  const vote = (u, i) => liveInteraction(env(kv), { type: 3, data: { custom_id: "live:exh:2026-12", values: [String(i)] }, member: { user: { id: U(u) } } }); assert.match((await vote(2, 1)).data.content, /yours/); await vote(3, 0); await vote(3, 1); await vote(4, 1);
  assert.deepEqual(await tick(env(kv), at("2027-01-05T13:20:00Z"), d.f), []); assert.deepEqual(await tick(env(kv), at("2027-01-06T13:20:00Z"), d.f), ["exhibition:winner"]); assert.deepEqual(await tick(env(kv), at("2027-01-06T13:30:00Z"), d.f), []);
  const w = await kv.get("exh:winner", "json"); assert.deepEqual([w.t, w.n, w.img], ["Sun", "Bo", true]); assert.match((await vote(5, 0)).data.content, /closed/);
  const esc = (s) => String(s).replace(/</g, "&lt;"); assert.match(hangHtml(await liveView(env(kv), { id: U(1) }, "2027-01-06"), esc, "/img"), /Sun<br>Bo/); assert.equal(hangHtml(null, esc, ""), "");
});
test("the in-game page draws every section, before and after the season starts", async () => {
  const kv = fakeKv({ [CONFIG_KEY]: CFG(...FEATURES), gw: { i: 1, n: 5, last: "", done: [{ id: "lamp", at: 1 }] }, "cup:conch": { house: "parlour", season: "2027-Q1" } }), v = await liveView(env(kv), { id: U(1) }, "2026-12-22"), h = liveHtml(v, (s) => String(s), "/img");
  for (const s of ["House Cup", "Great Work", "Courtyard Lamp", "Study partners", "Play by post", "Exhibition", "01/01/2027", "Conch"]) assert.ok(h.includes(s), s); assert.ok(!/undefined|NaN/.test(h)); assert.ok(!/<form/.test(h));
});
test("quiet map: hiding keeps staff in, and undo restores the exact permissions", () => {
  const V = String(VIEW), T = String(VIEW | 2048n), ows = [{ id: "g", type: 0, allow: "0", deny: V }, { id: "staff", type: 0, allow: T, deny: "0" }, { id: "bot", type: 1, allow: T, deny: "0" }, { id: "cls", type: 0, allow: T, deny: "0" }], keep = ["g", "staff"], hid = hideList(ows, keep);
  assert.ok(!(BigInt(hid[3].allow) & VIEW) && BigInt(hid[3].deny) & VIEW); assert.deepEqual(hid.slice(0, 3), ows.slice(0, 3)); assert.deepEqual(showList(hid, keep), ows); assert.equal(hideList(hid, keep), null); assert.equal(showList(ows, keep), null);
  const now = at("2026-12-22T00:00:00Z"), snow = (t) => String((BigInt(at(t)) - 1420070400000n) << 22n), rooms = quietRooms([{ name: "🏛-mentalist", type: 0, last_message_id: snow("2026-12-21T00:00:00Z") }, { name: "oracle-common", type: 0, last_message_id: snow("2026-12-20T00:00:00Z") }, { name: "🔮-oracle-notebook", type: 15 }, { name: "Parlour Wing Voice", type: 2 }, { name: "🔮-oracle", type: 0 }, { name: "common-grounds", type: 0 }], now).map((c) => c.name);
  assert.deepEqual(rooms, ["🏛-mentalist", "🔮-oracle-notebook", "Parlour Wing Voice"]);
});
test("setup: switches refuse to turn on what isn't set up; rooms and event are well formed", () => {
  assert.match(flip({ on: {}, ch: {}, roles: {} }, ["dispatch"], true).problems[0], /run setup/); assert.match(flip(CFG(), ["nope"], true).problems[0], /no feature/); const all = flip(CFG(), ["all"], true); assert.deepEqual(all.problems, []); assert.equal(Object.keys(all.cfg.on).length, 13); assert.equal(flip(all.cfg, ["riddle"], false).cfg.on.riddle, false);
  for (const r of NEW_ROOMS) { const b = roomBody(r, { guild: "g", staff: "s", bot: "b", classRoles: ["c"], parentId: "p" }); assert.ok((b.available_tags || []).length <= 20 && (b.available_tags || []).every((t) => t.name.length <= 20 || assert.fail(t.name))); assert.equal(new Set(b.permission_overwrites.map((o) => o.id)).size, b.permission_overwrites.length); }
  assert.deepEqual(nightEvent(at("2026-12-26T02:00:00Z"), "v").recurrence_rule.by_weekday, [5]); assert.equal(HOSTS.length, 5); for (const g of Object.keys(POST_GAMES)) assert.ok(TABLES[g]); assert.ok(Object.values(DAILIES).every((x) => HOSTS.some((h) => h.id === x[2])));
});
