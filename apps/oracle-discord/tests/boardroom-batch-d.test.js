// Board Room playtest fixes (03/12/2026, Batch D): Star Pilgrimage ring-turn limits and hop animation, Five Pointed
// Pentacle guide, Show threats, spell-wake pulse and move clock.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const page = (p) => readFileSync(new URL(`../activity/src/boardroom/pages/${p}.html`, import.meta.url), "utf8");
const SP = createRequire(import.meta.url)("../activity/referee/star-pilgrimage.cjs");

test("Star Pilgrimage: ring turns per seat are 3 / 2 / 1 by table size", () => {
  for (const [players, n] of [[2, 3], [3, 2], [4, 1], [6, 1]]) assert.equal(SP.shiftLimit(SP.newGame({ players, rings: true, seed: 1 })), n, players + " players");
  assert.equal(SP.shiftLimit(SP.newGame({ chaos: true, seed: 1 })), 1, "Chaos");
  assert.equal(SP.shiftsLeft(SP.newGame({ players: 2, seed: 1 }), 0), 0, "no rings, no turns");
});

test("Star Pilgrimage: no back-to-back ring turns in a 2-player game, and the limit holds", () => {
  let s = SP.newGame({ players: 2, rings: true, seed: 5 });
  const first = SP.actor(s);
  const shift = () => SP.legalMoves(s).find((m) => m.type === "shift");
  const move = () => SP.legalMoves(s).find((m) => m.type === "move");
  s = SP.apply(s, shift());
  assert.equal(shift(), undefined, "the other pilgrim can't answer a turn with a turn");
  assert.throws(() => SP.apply(s, { type: "shift", ring: 1, dir: 1 }));
  s = SP.apply(s, move());
  for (let k = 0; k < 2; k++) { assert.equal(SP.actor(s), first); s = SP.apply(s, shift()); s = SP.apply(s, move()); }
  assert.equal(SP.actor(s), first);
  assert.equal(SP.shiftsLeft(s, first), 0);
  assert.equal(shift(), undefined, "3 turns used");
});

test("Star Pilgrimage page shares the engine rule and hops marbles over jumps", () => {
  const p = page("star-pilgrimage");
  assert.match(p, /const shiftLimit = s => \(s\.seats\.length <= 2 \? 3 : s\.seats\.length === 3 \? 2 : 1\);/);
  assert.match(p, /function hop\(g, pts, per\)/);
  assert.match(p, /Pieces\.hop\(g, pts\)/);
  assert.match(p, /SP\.canShift\(G, c\)/);
});

test("Five Pointed: aligned Pentacle art, ghost, threats, wake pulse, move clock", () => {
  const p = page("five-pointed");
  assert.doesNotMatch(p, /watermark\(svg, SIZE \/ 2, SIZE \/ 2, SIZE \* \.34, 'pentagram'/, "the loose pentagram art is gone");
  assert.match(p, /FP\.PENTACLES\[0\]\.map/);
  assert.match(p, /function showGhost\(i\)/);
  assert.match(p, /id="threatsBox"/);
  assert.match(p, /const threatsAllowed = \(\) => !\(NET\.online && NET\.setup && NET\.setup\.ranked\)/);
  assert.match(p, /classList\.add\('woke'\)/);
  assert.match(p, /function armClock\(\)/);
  assert.match(p, /outs\[c\] >= 3/);
  assert.ok(readFileSync(new URL("../activity/src/boardroom/games.js", import.meta.url), "utf8").includes('key: "clock"'), "table option");
});
