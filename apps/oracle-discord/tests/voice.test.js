// Voices: the human cast (voices.js, voicebank.js), and the soft text-box tick (voice-sfx.js) for lines without a recording.
import test from "node:test";
import assert from "node:assert/strict";
import { prosody, syllable, VOICE_MOOD, EMOTE_SFX } from "../activity/src/voice-sfx.js";
import { STORE } from "../activity/src/store.js";
import { MOODS } from "../activity/src/mood.js";
import { ORACLE_VOICES, PERSONA_VOICES, HOST_VOICES, ROLES, rolesFor, castOf } from "../activity/src/voices.js";
import { template, script, renderable, lineKey, clipFor } from "../activity/src/voicebank.js";
import { PERSONAS } from "../activity/src/personas.js";

const BASE = { type: "square", base: 330, step: 28, vowel: 60, dur: 0.045, lp: 2600 };
const voices = STORE.filter((s) => s.kind === "voice");
const rng = (seed = 7) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const sing = (v, text, rand = rng()) => { const P = prosody(text), st = { tune: 0, word: 0 }; return [...text].map((c, i) => (/\p{L}/u.test(c) ? syllable({ ...BASE, ...v }, c, P[i], st, rand) : null)).filter(Boolean); };

test("prosody: sentences, word starts and shouting", () => {
  const P = prosody("Is it so? YES! Well…");
  assert.equal(P[0].mark, "?"); assert.equal(P[0].pos, 0); assert.ok(P[0].start); assert.ok(!P[1].start); assert.ok(P[6].pos > P[3].pos);
  assert.equal(P[10].mark, "!"); assert.ok(P[10].cap); assert.ok(!P[0].cap); assert.equal(P[15].mark, "…");
  assert.equal(prosody("no end").length, 6); assert.equal(prosody("no end")[0].mark, ".");
});

test("the Voices shelf sells only human voices, each with a casting brief; nothing synthesised", () => {
  assert.ok(voices.length >= 5);
  for (const it of voices) { assert.ok(!it.v, it.id + " has no synth settings"); const c = ORACLE_VOICES.find((v) => v.id === it.id); assert.ok(c && /Female|woman/.test(c.brief) && c.preview, it.id); }
  assert.ok(!voices.some((v) => /duck|kazoo|robot|alien|chipmunk|meow|goblin/i.test(v.id + v.name)));
  assert.equal(voices.filter((v) => v.price === 0).length, 1);
});

test("every personality and House host has its own human voice and spoken address", () => {
  for (const k of Object.keys(PERSONAS).filter((k) => PERSONAS[k])) { const c = PERSONA_VOICES[k]; assert.ok(c && c.brief && c.address && c.settings, k); }
  const hosts = Object.entries(HOST_VOICES).filter(([, v]) => v);
  assert.equal(hosts.length, 8); // four House hosts, the Morrow Twins, Juno Morrow and The Watcher
  for (const [id, h] of hosts) { assert.ok(h.brief && h.alts.length === 2 && h.address && h.archetype, id); }
  const briefs = [...Object.values(PERSONA_VOICES), ...Object.values(HOST_VOICES), ...ORACLE_VOICES].filter(Boolean).map((v) => v.brief);
  assert.equal(new Set(briefs).size, briefs.length, "no two roles share a casting brief");
  assert.match(HOST_VOICES.alchemist.who, /she/); assert.match(HOST_VOICES.scriptorium.brief, /Gender-neutral/);
  // ElevenLabs Voice Design prompt rules: language first, quality stated, persona and emotion given, no FX words
  const all = [...briefs, ...Object.values(HOST_VOICES).filter(Boolean).flatMap((h) => h.alts)];
  for (const b of all) { assert.match(b, /^Native English, .+\. .+\. Studio quality\. Persona: .+\. Emotion: .+\. .{20,}/, b); assert.doesNotMatch(b, /reverb|echo|phone|tape|radio/i, b); }
  for (const r of ROLES) { const c = castOf(r); assert.ok(c.guidance >= 20 && c.guidance <= 45, r); assert.ok((c.preview || "").length >= 150, r + " preview is long enough to be stable"); }
  assert.equal(ROLES.length, ORACLE_VOICES.length + 9 + 4 + 3 + 1); // + the Morrow Twins, Juno and The Watcher
});

test("roles: a personality's own lines first, then the House host, then the Oracle's voice", () => {
  assert.deepEqual(rolesFor({ host: "parlour", persona: "pirate", voice: "oracle-hush" }), ["persona:pirate", "host:parlour", "oracle:oracle-hush"]);
  assert.deepEqual(rolesFor({ host: "oracle", persona: "mystic", voice: "duck" }), ["oracle:oracle-warm"]);
  assert.equal(castOf("host:parlour").address, "darling"); assert.equal(castOf("oracle:oracle-warm").address, "seeker"); assert.equal(castOf("nope:x"), null);
});

test("voice bank: one recording per template serves every member, found under whichever role owns the line", () => {
  const tpl = "Welcome back, {name}. The candles missed you.";
  assert.equal(template("Welcome back, **Frank**. The  candles missed you.", "Frank"), tpl);
  assert.equal(script(tpl, "darling"), "Welcome back, darling. The candles missed you.");
  assert.ok(renderable(tpl)); assert.ok(!renderable("It's {result}. Wow."));
  const k = lineKey(tpl), M = { "host:parlour": [k] };
  assert.equal(clipFor(["persona:pirate", "host:parlour"], "Welcome back, Ada. The candles missed you.", "Ada", M), `voice/host-parlour/${k}.mp3`);
  assert.equal(clipFor(["persona:pirate"], "Welcome back, Ada. The candles missed you.", "Ada", M), null);
});

test("questions rise, statements fall, shouting is louder, moods colour the voice", () => {
  const flat = { scale: [0, 0, 0, 0, 0, 0, 0], vowelUp: 0 }, P = prosody("aaaaaaaa? aaaaaaaa. AAAA aaaa!");
  const at = (i, M) => syllable({ ...BASE, ...flat }, "a", { ...P[i], start: false }, { tune: 0, word: 0 }, () => 0.5, M);
  assert.ok(at(7).pitch > at(0).pitch * 1.2, "a question rises"); assert.ok(at(17).pitch < at(10).pitch, "a statement falls");
  assert.ok(at(20).gain > at(26).gain, "capitals are louder");
  assert.ok(at(0, VOICE_MOOD.angry).pitch < at(0).pitch); assert.ok(at(0, VOICE_MOOD.joy).pitch > at(0).pitch); assert.ok(at(0, VOICE_MOOD.sleepy).dur > at(0).dur);
  for (const m of Object.keys(VOICE_MOOD)) assert.ok(MOODS[m] && EMOTE_SFX[m], m);
});

test("bracket cues are never spoken: pauses become an ellipsis, other cues are dropped", async () => {
  const { script, cleanCues } = await import("../activity/src/voicebank.js");
  assert.equal(cleanCues("Hello. [soft laugh] Sit down."), "Hello. Sit down.");
  assert.doesNotMatch(script("Wait [pause] there, {name}. [whispers] Quiet.", "friend"), /\[|\]/);
});

test("a voice or personality without every line recorded is locked and can't be bought; Mystic never locks", async () => {
  const { voiceLocked, voiceRoleOf, item, buy } = await import("../activity/src/store.js");
  assert.equal(voiceRoleOf(item("pirate")), "persona:pirate"); assert.equal(voiceRoleOf(item("mystic")), null);
  assert.equal(voiceLocked("pirate", []), true); assert.equal(voiceLocked("pirate", ["persona:pirate"]), false); assert.equal(voiceLocked("mystic", []), false);
  const { READY } = await import("../activity/src/voice-manifest.js");
  const p = { owned: [], essence: 9999 };
  assert.equal(buy(p, "oracle-bright"), READY.includes("oracle:oracle-bright"));
});

test("joined lines play each recorded sentence run in order and skip the parts with no recording", async () => {
  const { clipsFor, lineKey } = await import("../activity/src/voicebank.js");
  const M = { "oracle:x": [lineKey("Sit, {name}. Science and magic are the same river."), lineKey("Return when the question changes.")] };
  assert.deepEqual(clipsFor(["oracle:x"], "Hello there. Sit, Ada. Science and magic are the same river. Return when the question changes.", "Ada", M),
    [`voice/oracle-x/${M["oracle:x"][0]}.mp3`, `voice/oracle-x/${M["oracle:x"][1]}.mp3`]);
  assert.deepEqual(clipsFor(["oracle:x"], "Nothing here is recorded.", "Ada", M), []);
});
