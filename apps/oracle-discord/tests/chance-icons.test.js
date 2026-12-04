// Chance and countdown icons per House (Board Room playtest 03/12/2026, fix 22): candles stay with the Séance Parlour,
// the Scriptorium gets a round wax seal with an embossed emblem, and the other Houses get their own.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CHANCE, chanceFor, chanceIcon, chanceRow, chanceMini, chanceWords, CHANCE_CSS } from "../activity/src/chance-icons.js";
import { HOSTS } from "../activity/src/hosts/index.js";

test("every House has its own chance icon; the Parlour keeps candles, the Scriptorium burns wax seals", () => {
  for (const h of HOSTS) assert.ok(CHANCE[h.id], h.id + " needs a CHANCE entry");
  assert.equal(new Set(Object.values(CHANCE).map((c) => c.id)).size, Object.keys(CHANCE).length, "no two Houses share an icon");
  assert.equal(CHANCE.parlour.id, "candle");
  assert.equal(CHANCE.scriptorium.id, "seal");
  assert.equal(chanceFor("boardroom").id, "candle", "halls keep the classic candle");
  assert.match(chanceIcon("scriptorium"), /<svg/);
  assert.match(chanceIcon("parlour"), /gm-candle/, "candles keep the equipped-candle markup");
});

test("a row shows what is left, what was lost and the one being lost now", () => {
  const r = chanceRow("scriptorium", 2, 5, 2);
  assert.equal((r.match(/class="ci ci-seal"/g) || []).length, 2);
  assert.equal((r.match(/ci-seal snuff/g) || []).length, 1);
  assert.equal((r.match(/ci-seal out/g) || []).length, 2);
  assert.match(r, /aria-label="2 of 5 wax seals left"/);
  for (const k of Object.values(CHANCE)) if (k.id !== "candle") { assert.match(CHANCE_CSS, new RegExp(`\\.ci-${k.id}\\.snuff`), k.id + " animates when lost"); assert.match(CHANCE_CSS, new RegExp(`\\.ci-${k.id}\\.out`)); }
  assert.match(chanceMini("scriptorium"), /<svg/, "no wax seal emoji exists: a tiny drawing instead");
});

test("the words follow the House: no candles outside the Parlour", () => {
  const lines = ["Every miss snuffs a candle.", "The last candle gutters out…", "Two candles left. Careful now.", "All the candles are out. Every pair is shown now: study them and try again.", "Cleared, by candle stub! One star."];
  for (const h of ["oracle", "alchemist", "observatory", "scriptorium"]) for (const l of lines) assert.doesNotMatch(chanceWords(l, h), /candle/, `${h}: ${l}`);
  assert.equal(chanceWords("Every miss snuffs a candle.", "scriptorium"), "Every miss costs a wax seal.");
  assert.equal(chanceWords("Every miss snuffs a candle.", "parlour"), "Every miss snuffs a candle.");
});

test("Grimoire Memory counts its chances in the House's icon, with the House's sound", () => {
  const room = readFileSync(new URL("../activity/src/memory/room.js", import.meta.url), "utf8");
  const sfx = readFileSync(new URL("../activity/src/memory/sfx.js", import.meta.url), "utf8");
  const style = readFileSync(new URL("../activity/src/memory/style.js", import.meta.url), "utf8");
  assert.match(room, /chanceRow\(H\(\), g\.candles, g\.of, snuff\)/);
  assert.match(room, /SFX\.lose\(chanceFor\(H\(\)\)\.id\)/);
  assert.match(room, /say = \(t, \.\.\.a\) => ctx\.say\(W\(t\), \.\.\.a\)/);
  assert.doesNotMatch(room, /class="gm-candle/, "no hard-coded candles left");
  for (const k of ["moon", "flask", "comet", "seal"]) assert.match(sfx, new RegExp(`kind === "${k}"`));
  assert.match(style, /CSS \+ CHANCE_CSS/);
});
