// The House guide (/guide): facts match the game's source, questions find the right answer, every House voice keeps
// every fact, and every message fits Discord's limits.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ENTRIES, TOPICS, READS, SHELVES, GATE_ON, entryById, entriesIn } from "../src/guide/knowledge.js";
import { search } from "../src/guide/search.js";
import { VOICES, HOUSE_ORDER, speak } from "../src/guide/voices.js";
import { HOSTS as GUIDE_HOSTS } from "../src/guide/channels.js";
import { handleGuide, answerMessage, menuMessage, cardMessage, guideCommand, houseFor, MISS_PREFIX, HOUSE_PREF } from "../src/guide/index.js";
import { HOSTS } from "../activity/src/hosts/index.js";
import { STORE, DAILY, DAY_PASS, KINDS } from "../activity/src/store.js";
import { HOUSE_ROLES } from "../activity/src/levels.js";
import { FORUM_GAMES } from "../src/board-forum.js";

const kv = () => { const m = new Map(); return { m, get: async (k) => m.get(k) ?? null, put: async (k, v) => { m.set(k, v); } }; };

test("store prices, reading limits and the day pass match store.js", () => {
  assert.equal(READS.dayPass, DAY_PASS);
  for (const r of ["Seeker", "Spark", "Flame"]) assert.equal(READS[r], DAILY.find((d) => d.rank === r).n, r);
  for (const r of ["Star", "Oracle-touched"]) assert.equal(DAILY.find((d) => d.rank === r).n, Infinity, r);
  for (const [, name, lo, hi] of SHELVES) {
    const kind = KINDS.find(([, label]) => label.endsWith(name))[0], prices = STORE.filter((s) => s.kind === kind).map((s) => s.price);
    assert.equal(lo, Math.min(...prices.filter((p) => p > 0)), name); assert.equal(hi, Math.max(...prices), name);
  }
  assert.equal(SHELVES.length, KINDS.length);
});
test("the House gate flag matches the Activity's config", () => {
  const on = /HOUSE_GATE\s*=\s*"on"/.test(readFileSync(new URL("../activity/wrangler.toml", import.meta.url), "utf8"));
  assert.equal(GATE_ON, on);
});
test("House channels and colours match the game's hosts", () => {
  for (const g of GUIDE_HOSTS) assert.deepEqual(g.channelIds, HOSTS.find((h) => h.id === g.id).channelIds, g.id);
  for (const id of HOUSE_ORDER) assert.equal(VOICES[id].color, parseInt(HOUSE_ROLES[id].color.slice(1), 16), id);
});
test("entries are well formed: unique ids, known topics, related ids exist, every board game covered", () => {
  assert.equal(new Set(ENTRIES.map((e) => e.id)).size, ENTRIES.length);
  for (const e of ENTRIES) {
    assert.ok(TOPICS.some((t) => t.id === e.topic), e.id);
    assert.ok(e.lines.length && e.next && e.src, e.id);
    for (const r of e.related) assert.ok(entryById(r), `${e.id} -> ${r}`);
    assert.ok(!/undefined|NaN|\$\{/.test(e.lines.join(" ") + e.title), e.id);
  }
  for (const g of FORUM_GAMES) assert.ok(entryById("g-" + g.id), g.id);
  for (const t of TOPICS) assert.ok(entriesIn(t.id).length >= 1 && entriesIn(t.id).length <= 25, t.id);
});
test("questions find the right answer", () => {
  const cases = {
    "how do wagers work": "wager", "how much can I bet": "wager", "what are house points": "hp", "how do I earn essence": "earn",
    "how do I play chess": "g-alchemists-gambit", "backgammon rules": "g-pilgrims-road", "what is the party room": "party",
    "how do I play with friends": "party", "how do I pick a house": "doors", "can I switch houses": "doors", "how do I get to level 2": "levels",
    "what is magus": "path", "how much is a robe": "store", "pixel scape pass": "pixel", "how do I open the game": "enter",
    "why cant I launch from the forum post": "forum", "what happens if we both say we won": "settle", "how do I get scholar's path points": "path",
    "what ranks are there in the game": "rank", "difference between essence and house points": "overview", "Hnefatafl": "g-hierophants-escape",
    "what is the battle grounds": "battle", "where is the castle map": "castle", "practice against the computer": "watcher",
  };
  for (const [q, want] of Object.entries(cases)) assert.equal((search(q)[0] || {}).entry?.id, want, q);
  for (const q of ["what is the weather", "", "   "]) assert.deepEqual(search(q), [], q);
});
test("every House voice keeps every fact, and Altair keeps channel mentions intact", () => {
  for (const e of ENTRIES) for (const h of HOUSE_ORDER) {
    const s = speak(e, h).replace(/\*/g, "");
    for (const line of e.lines) assert.ok(s.includes(line.replace(/\*/g, "")), `${h}/${e.id}: ${line}`);
    assert.ok(s.length < 4000, `${h}/${e.id}`);
  }
  assert.match(speak(entryById("battle"), "observatory"), /<#\d+>/);
  assert.match(speak(entryById("wager"), "observatory"), /\*\*25%\*\*/);
});
test("messages fit Discord: ≤5 buttons a row, ≤5 rows, labels ≤80, custom_ids ≤100, mentions off", () => {
  const check = (m) => {
    assert.ok(m.components.length <= 5); assert.deepEqual(m.allowed_mentions, { parse: [] });
    for (const r of m.components) { assert.ok(r.components.length <= 5); for (const c of r.components) {
      if (c.custom_id) assert.ok(c.custom_id.length <= 100, c.custom_id);
      if (c.label) assert.ok(c.label.length <= 80 && c.label.length > 0, c.label);
      if (c.emoji) assert.match(c.emoji.name, /^\p{Extended_Pictographic}/u, `button emoji ${c.emoji.name}`); // Discord rejects symbols like ✦
      if (c.options) assert.ok(c.options.length <= 25 && c.options.every((o) => o.label.length <= 100));
    } }
    for (const e of m.embeds) assert.ok(e.description.length <= 4096);
  };
  for (const e of ENTRIES) for (const h of HOUSE_ORDER) { check(answerMessage(e, h)); check(answerMessage(e, h, { shared: true })); }
  for (const h of HOUSE_ORDER) { check(menuMessage(h)); for (const t of TOPICS) check(menuMessage(h, t.id)); }
  check(cardMessage());
  assert.ok(guideCommand.options.every((o) => o.description.length <= 100) && guideCommand.description.length <= 100);
});
test("/guide answers privately in the right House, remembers a pick, and shares on request", async () => {
  const env = { PROFILES: kv() }, user = { id: "42", username: "t" };
  const cmd = (options, channel_id = "1") => ({ type: 2, channel_id, member: { user }, data: { name: "guide", options } });
  let r = await handleGuide(env, cmd([{ name: "question", value: "how do wagers work" }]));
  assert.equal(r.type, 4); assert.equal(r.data.flags, 64); assert.equal(r.data.embeds[0].color, VOICES.oracle.color);
  r = await handleGuide(env, cmd([{ name: "question", value: "how do wagers work" }], "1575977195048927232")); // #🪶-scriptorium
  assert.equal(r.data.embeds[0].color, VOICES.scriptorium.color);
  r = await handleGuide(env, cmd([{ name: "question", value: "wagers" }, { name: "house", value: "parlour" }]));
  assert.equal(r.data.embeds[0].color, VOICES.parlour.color); assert.equal(env.PROFILES.m.get(HOUSE_PREF + "42"), "parlour");
  assert.equal(await houseFor(env, { userId: "42", channelId: "1" }), "parlour");
  r = await handleGuide(env, cmd([{ name: "question", value: "wagers" }, { name: "share", value: true }]));
  assert.equal(r.type, 4); assert.equal(r.data.flags, undefined);
  r = await handleGuide(env, cmd([]));
  assert.equal(r.data.flags, 64); assert.ok(r.data.components.length >= 2);
});
test("misses are logged without the member's id; buttons update private answers and never the pinned card", async () => {
  // A snowflake-shaped id: the miss key ends in 8 random hex chars, so a short id like "42" can appear there by chance.
  const env = { PROFILES: kv() }, user = { id: "731234567890123456" };
  const r = await handleGuide(env, { type: 2, member: { user }, data: { name: "guide", options: [{ name: "question", value: "what is the weather" }] } });
  assert.equal(r.data.flags, 64);
  const misses = [...env.PROFILES.m].filter(([k]) => k.startsWith(MISS_PREFIX));
  assert.equal(misses.length, 1); assert.equal(misses[0][1], "what is the weather"); assert.ok(!misses[0][0].includes(user.id));
  const press = (custom_id, flags, values) => handleGuide(env, { type: 3, member: { user }, message: { flags }, data: { custom_id, values } });
  assert.equal((await press("guide:a:wager:alchemist", 64)).type, 7); // private answer: updated in place
  assert.equal((await press("guide:t:points:oracle", 0)).data.flags, 64); // pinned card: a new private reply
  assert.equal((await press("guide:m:observatory", 64, ["rank"])).data.embeds[0].color, VOICES.observatory.color);
  const share = await press("guide:s:wager:oracle", 64);
  assert.equal(share.type, 4); assert.equal(share.data.flags, undefined);
  assert.equal((await press("guide:ask", 0)).type, 9);
  const form = await handleGuide(env, { type: 5, member: { user }, data: { custom_id: "guide:q:observatory", components: [{ type: 1, components: [{ custom_id: "question", value: "how do I earn essence" }] }] } });
  assert.equal(form.data.embeds[0].color, VOICES.observatory.color);
  assert.equal(await handleGuide(env, { type: 3, member: { user }, data: { custom_id: "house:play" } }).then((x) => x.data.flags), 64);
});

test("off-topic questions get a House joke; game misses get 'not yet'; both are logged", async () => {
  const { missKind, JOKES } = await import("../src/guide/offtopic.js");
  const { MISS } = await import("../src/guide/voices.js");
  assert.equal(missKind("what's the weather like"), "offtopic");
  assert.equal(missKind("how do I get the moon tokens trophy in the comet game"), "game");
  for (const h of HOUSE_ORDER) { assert.ok(JOKES[h].length >= 8, h); for (const j of JOKES[h]) assert.ok(j.length < 400 && !/\{|\}/.test(j), j); }
  const env = { PROFILES: kv() }, user = { id: "7" };
  const ask = (value, house = "observatory") => handleGuide(env, { type: 2, member: { user }, data: { name: "guide", options: [{ name: "question", value }, { name: "house", value: house }] } });
  const joke = (await ask("what's your favourite pizza")).data.embeds[0].description;
  assert.ok(JOKES.observatory.some((j) => joke.includes(j)), joke);
  assert.equal((await ask("is there a zzyzx quest")).data.embeds[0].description, MISS.observatory);
  assert.equal([...env.PROFILES.m.keys()].filter((k) => k.startsWith(MISS_PREFIX)).length, 2);
});
test("crisis and serious questions: no joke, no House theatre, never logged, never shared", async () => {
  const { missKind, CRISIS_REPLY, SERIOUS_REPLY, JOKES } = await import("../src/guide/offtopic.js");
  for (const q of ["I want to die", "thinking about suicide", "I keep hurting myself", "i don't want to be here anymore"]) assert.equal(missKind(q), "crisis", q);
  for (const q of ["my dad passed away", "someone is harassing me in DMs", "I think my account was hacked"]) assert.equal(missKind(q), "serious", q);
  const env = { PROFILES: kv() }, user = { id: "7" };
  const ask = (value, share) => handleGuide(env, { type: 2, member: { user }, data: { name: "guide", options: [{ name: "question", value }, ...(share ? [{ name: "share", value: true }] : [])] } });
  let r = await ask("I want to die, the battle grounds wager ruined me", true);
  assert.equal(r.data.flags, 64); assert.equal(r.data.embeds[0].description, CRISIS_REPLY); assert.deepEqual(r.data.components, []);
  assert.match(CRISIS_REPLY, /988/); assert.match(CRISIS_REPLY, /findahelpline\.com/);
  r = await ask("someone keeps harassing me in the party room");
  assert.equal(r.data.embeds[0].description, SERIOUS_REPLY);
  assert.ok(!Object.values(JOKES).flat().some((j) => r.data.embeds[0].description.includes(j)));
  assert.equal(env.PROFILES.m.size, 0);
});
test("House room questions find the room", () => {
  const cases = { "how does the seance ghost game work": "r-seance", "how do I play element duel": "r-duel", "how do I decode runes": "r-decoder",
    "constellation rummy rules": "r-rummy", "what is the calendar keeper": "r-calendar", "how do I find constellations": "r-stars", "comet hunter": "r-comet" };
  for (const [q, want] of Object.entries(cases)) assert.equal((search(q)[0] || {}).entry?.id, want, q);
});
test("reading commands match the bot's modules; wider coverage routes right; the secret Grimoire stays secret", async () => {
  const { READING_COMMANDS } = await import("../src/guide/readings.js");
  const { MODULES, PERSONAL } = await import("../src/registry.js");
  assert.deepEqual(READING_COMMANDS.map((c) => c.name).sort(), [...MODULES].sort());
  for (const c of READING_COMMANDS) assert.equal(!!c.birth, PERSONAL.has(c.name), c.name);
  const cases = { "how do commissions work": "r-commissions", "what trophies are there": "trophies", "how do I get a gold trophy": "trophies",
    "what is the bombe room": "r-bombe", "fireworks": "r-fireworks", "how do I save my birth date": "birth", "what readings can the oracle do": "oracle-cmd",
    "where is the secret grimoire": "grimoire-secret", "how do I identify minerals": "r-minerals", "what is tonights bill": "r-bookings", "enigma": "r-bombe",
    "mind reading game": "r-mentalist", "how do I play possession": "r-possession", "messier objects": "r-messier" };
  for (const [q, want] of Object.entries(cases)) assert.equal((search(q)[0] || {}).entry?.id, want, q);
  const secret = JSON.stringify(entryById("grimoire-secret")).toLowerCase();
  for (const w of ["atbash", "incantation", "knock", "eye 3", "three times", "spine", "seal", "sheshach", "bring your"]) assert.ok(!secret.includes(w), w);
});
