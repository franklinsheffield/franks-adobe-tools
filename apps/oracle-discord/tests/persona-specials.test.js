// Personality specials (persona-specials.js) and the larger personality pools (persona-extras.js).
import test from "node:test";
import assert from "node:assert/strict";
import { SPECIALS, special, ORIGINS, history, threads } from "../activity/src/persona-specials.js";
import { PERSONAS, personaSays } from "../activity/src/personas.js";
import { EXTRAS } from "../activity/src/persona-extras.js";
import { fresh, record, CODEX } from "../activity/src/game.js";
import { themeOf } from "../activity/src/codexthemes.js";

const tarot = (names) => ({ embeds: [{}], reading: { cards: names.map((name) => ({ name })) } });
const member = () => { const p = fresh(); for (let i = 0; i < 3; i++) record(p, "tarot", tarot(["The Sun", "The Star"])); record(p, "runes", { embeds: [{}], reading: { runes: [{ name: "Sowilo" }] } }); record(p, "celtic", { embeds: [{}], reading: { tree: "Hawthorn" } }); return p; };
const ctx = (p) => ({ name: "Frank", sys: { key: "tarot", label: "Tarot" }, result: "The Sun", items: ["The Sun", "The Moon"], prog: p, themeOf });

test("every bought personality has its own special, with a button, a pitch and pages built from real data", () => {
  for (const id of Object.keys(PERSONAS).filter((k) => PERSONAS[k])) {
    const S = SPECIALS[id]; assert.ok(S && S.button && S.pitch, id);
    for (const p of [fresh(), member()]) { const pages = special(id, ctx(p), () => 0.3); assert.ok(pages.length >= 2, id); for (const l of pages) { assert.equal(typeof l, "string"); assert.doesNotMatch(l, /\{\w+\}|undefined|NaN/, `${id}: ${l}`); assert.doesNotMatch(l, /you should|you must/i); } }
  }
  assert.equal(special("mystic", ctx(fresh())), null);
  assert.equal(new Set(Object.values(SPECIALS).map((s) => s.button)).size, Object.keys(SPECIALS).length, "each button is its own");
});

test("specials use the member's real history", () => {
  const p = member();
  assert.match(special("sports", ctx(p)).join(" "), /5 readings all-time, 3 of them in the Tarot/);
  assert.match(special("pirate", ctx(p)).join(" "), /Skull Rock: The (Sun|Star), where ye've landed 3 times/);
  assert.match(special("conspiracy", ctx(p)).join(" "), /links/); // The Sun and Sowilo share a theme
  assert.ok(threads(history(p, themeOf)).length >= 1);
  assert.match(special("grumpy", ctx(p)).join(" "), /15th-century Italy/);
});

test("Grumpy has a real history lesson for every Codex system", () => {
  for (const k of Object.keys(CODEX)) assert.ok(ORIGINS[k] && ORIGINS[k].length < 200, k);
  assert.ok(ORIGINS.magicdeck);
});

test("bigger personality pools: deep, bottom, codex, first, fresh and again for each, and more jokes", () => {
  for (const [id, X] of Object.entries(EXTRAS)) {
    const P = PERSONAS[id]; assert.ok(P, id); assert.ok(P.jokes.length >= 18, id + " jokes");
    for (const k of ["deep", "bottom", "codex", "first", "fresh", "again"]) assert.ok(P[k] && P[k].length >= 2, `${id}.${k}`);
    assert.ok(P.deep.length >= 6);
    assert.match(personaSays(id, "fresh", { item: "The Star", name: "Frank" }), /The Star/);
    assert.match(personaSays(id, "first", { system: "Runes", name: "Frank" }), /Runes|Frank/);
  }
  assert.equal(personaSays("mystic", "deep"), null);
  const all = Object.values(EXTRAS).flatMap((x) => Object.values(x).flat()); assert.equal(new Set(all).size, all.length, "no line repeats across personalities");
});
