// Wins, losses and rivals (activity/src/rivals.js): the shared results hook and the Rivals pages in Your Grimoire.
import test from "node:test";
import assert from "node:assert/strict";
import { recordResult, reportResult, recordOf, totals, aiTotals, rivalOf, rivalPages, rivalCardSvg, standing, MAX_OPP } from "../activity/src/rivals.js";

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const vs = (p, id, result, game = "alchemists-gambit", at = 1, extra = {}) => recordResult(p, { game, vs: "people", result, opponents: [{ id, name: "N" + id, house: "seance" }], at, ...extra });

test("Rivals: people games build the record and head-to-heads; Watcher practice stays apart", () => {
  const p = {};
  vs(p, "a", "win"); vs(p, "a", "loss"); vs(p, "b", "draw", "codexclash");
  recordResult(p, { game: "alchemists-gambit", vs: "ai", result: "win" });
  recordResult(p, { game: "gambit", vs: "local", result: "draw" }); // a room id maps to its Board Room game
  const r = recordOf(p);
  assert.deepEqual(totals(r), { w: 1, l: 1, d: 1, n: 3 });
  assert.deepEqual(aiTotals(r), { w: 1, l: 0, d: 0, n: 1 });
  assert.deepEqual(r.g["alchemists-gambit"], { p: [1, 1, 0], a: [1, 0, 0], l: 1 });
  assert.deepEqual([r.o.a.w, r.o.a.l, r.o.a.d], [1, 1, 0]);
  assert.equal(r.o.a.h, "seance"); assert.equal(r.plays, 5);
});

test("Rivals: the rival is the most played; ties go to the closest record, then the most recent", () => {
  const p = {};
  vs(p, "a", "win", undefined, 1); vs(p, "a", "win", undefined, 2);
  vs(p, "b", "win", undefined, 3); vs(p, "b", "loss", undefined, 4);
  assert.equal(rivalOf(recordOf(p)).id, "b"); // 2 games each, b is dead even
  const out = vs(p, "a", "loss", undefined, 5);
  assert.equal(out.rival.id, "a"); assert.equal(out.newRival, true);
  assert.equal(vs(p, "a", "win", undefined, 6).newRival, false);
});

test("Rivals: a match id is counted once; the opponent list stays small", () => {
  const p = {};
  vs(p, "a", "win", undefined, 1, { matchId: "m1" });
  assert.equal(vs(p, "a", "win", undefined, 2, { matchId: "m1" }).counted, false);
  assert.equal(totals(recordOf(p)).n, 1); vs(p, "a", "loss", undefined, 3); // a: 2 games, the rival
  for (let i = 0; i < MAX_OPP + 10; i++) vs(p, "x" + i, "loss", undefined, 10 + i);
  assert.equal(Object.keys(recordOf(p).o).length, MAX_OPP);
  assert.ok(recordOf(p).o.a, "the rival is kept");
  assert.ok(JSON.stringify(p).length < 6000, "fits the 32 KB progress cap with room to spare");
});

test("Rivals: reportResult saves, writes the Journal and announces a new Rival", () => {
  const logs = [], bubbles = []; let saved = 0;
  const ctx = { state: { prog: {} }, saveProgress: () => saved++, logEvent: (...a) => logs.push(a), bubble: (t) => bubbles.push(t) };
  const out = reportResult(ctx, { game: "codexclash", matchId: "x", vs: "people", result: "win", opponents: [{ id: "9", name: "Morgana" }] });
  assert.equal(saved, 1); assert.match(out.line, /Morgana is your Rival/);
  assert.equal(logs.length, 2); assert.match(logs[0][2], /Codex Clash: won against Morgana/);
  assert.equal(bubbles.length, 1);
  assert.equal(reportResult(ctx, { game: "codexclash", matchId: "x", vs: "people", result: "win" }).counted, false);
});

test("Rivals: the Grimoire pages and the card draw, with names escaped", () => {
  const p = {}; vs(p, "a", "win"); recordResult(p, { game: "alchemists-gambit", vs: "people", result: "loss", opponents: [{ id: "e", name: "<b>evil</b>" }], at: 2 });
  const [l, r] = rivalPages(p, esc, "Frank", (t, s) => `<h3>${t}</h3><i>${s}</i>`);
  assert.match(l, /Wins and losses/); assert.match(l, /Head to head/); assert.doesNotMatch(l + r, /<b>evil/);
  assert.match(r, /YOUR RIVAL/); assert.match(r, /<svg/);
  assert.match(rivalCardSvg(null, "Frank", esc), /No rival yet/);
  const [l0] = rivalPages({}, esc, "Frank", (t) => t); assert.match(l0, /Finish a game/);
  assert.equal(standing({ w: 3, l: 1 }), "You lead by 2"); assert.equal(standing({ w: 1, l: 2 }, "Ada"), "Ada leads by 1"); assert.equal(standing({ w: 1, l: 1 }), "Dead even");
});
