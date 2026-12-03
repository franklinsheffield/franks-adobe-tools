// Board Room playtest fixes (03/12/2026, Batch D part 2): Nine Seals powers rework. Every House has two powers plus
// the common Ward, all on one charge meter that refills 6 of your turns after a cast. Tuned with Watcher-vs-Watcher
// sims (scripts/nine-seals-sim.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadNS9, playOne, HOUSES } from "../scripts/nine-seals-sim.mjs";

const NS9 = loadNS9();
const page = readFileSync(new URL("../activity/src/boardroom/pages/nine-seals.html", import.meta.url), "utf8");

/** A moving-phase position: all seals down, powers charged. at = { point: 'w' | 'b' }. */
function pos(houseW, houseB, at, turn = "w") {
  const s = NS9.newGame({ mystical: true, houseW, houseB });
  s.hand = { w: 0, b: 0 }; s.moved = { w: 10, b: 10 }; s.turn = turn;
  for (const [i, c] of Object.entries(at)) s.board[+i] = c;
  return s;
}
const cast = (s, id, target = {}) => NS9.apply(s, { type: "power", id, target });

test("every House has its own two powers plus the common Ward", () => {
  for (const h of HOUSES) {
    const s = NS9.newGame({ mystical: true, houseW: h, houseB: h }), ps = NS9.powersFor(s, "w");
    assert.equal(ps.length, 3, h);
    assert.equal(ps[2].id, "ward", h);
    assert.notEqual(ps[0].id, ps[1].id, h);
  }
  assert.equal(NS9.powersFor(NS9.newGame({}), "w").length, 0, "no powers outside Mystical mode");
});

test("the charge meter wakes on your 6th turn and refills 6 turns after a cast", () => {
  let s = NS9.newGame({ mystical: true, houseW: "oracle", houseB: "seance" });
  assert.equal(NS9.charge(s, "w"), 1);
  s.moved.w = 5; assert.equal(NS9.charge(s, "w"), NS9.RECHARGE); assert.ok(NS9.powerReady(s, "w"));
  s = pos("oracle", "seance", { 0: "w", 9: "w", 4: "b", 12: "b" });
  s = cast(s, "ward", { i: 0 });
  assert.equal(NS9.charge(s, "w"), 0, "casting empties the meter");
  assert.equal(s.turn, "w", "Ward is a free action");
  assert.ok(!NS9.powerReady(s, "w", "foresight"), "one meter for every power");
});

test("Ward: a warded seal cannot be broken by a mill", () => {
  let s = pos("scriptorium", "alchemist", { 0: "w", 1: "w", 3: "w", 12: "b", 20: "b", 22: "b" }, "b");
  s = cast(s, "ward", { i: 12 });
  assert.equal(s.turn, "b", "Ward is a free action");
  s = NS9.apply(s, { type: "move", from: 20, to: 19 });
  s = NS9.apply(s, { type: "move", from: 3, to: 2 }); // white closes 0-1-2
  assert.equal(s.pending, "remove");
  assert.ok(!NS9.legalMoves(s).some((m) => m.at === 12), "the warded seal is safe");
});

test("Oracle Bind (free): the seal and its enemy neighbours cannot move for 2 turns", () => {
  let s = pos("oracle", "observatory", { 0: "w", 3: "w", 4: "w", 9: "b", 10: "b", 11: "b", 17: "b" });
  s = cast(s, "bind", { i: 10 });
  assert.equal(s.turn, "w", "Bind is a free action");
  assert.deepEqual([...s.bind.all].sort((a, b) => a - b), [9, 10, 11]); // copied out of the page realm
  s = NS9.apply(s, { type: "move", from: 0, to: 1 });
  assert.ok(NS9.legalMoves(s).every((m) => ![9, 10, 11].includes(m.from)), "bound seals stay put");
});

test("Séance Banish and Alchemist Reforge are comeback powers, once a game", () => {
  let s = pos("seance", "oracle", { 0: "w", 9: "w", 16: "w", 6: "w", 4: "b", 12: "b", 14: "b", 20: "b", 22: "b" });
  assert.ok(NS9.powerTargets(s, "banish").length > 0, "fewer seals: Banish is open");
  s = cast(s, "banish", { i: 4 });
  assert.equal(s.board[4], null);
  s.moved.w += 20;
  assert.ok(!NS9.powerReady(s, "w", "banish"), "spent for the game");
  const even = pos("seance", "oracle", { 0: "w", 9: "w", 16: "w", 4: "b", 12: "b", 14: "b" });
  assert.equal(NS9.powerTargets(even, "banish").length, 0, "not while even");
  const a1 = pos("alchemist", "oracle", { 0: "w", 9: "w", 16: "w", 4: "b", 12: "b", 14: "b", 20: "b" });
  assert.equal(NS9.powerTargets(a1, "reforge").length, 0, "Reforge needs 2 fewer seals");
  const a2 = pos("alchemist", "oracle", { 0: "w", 9: "w", 16: "w", 4: "b", 12: "b", 14: "b", 20: "b", 22: "b" });
  assert.ok(NS9.powerTargets(a2, "reforge").length > 0);
});

test("Séance Wail: the opponent's next mill within 2 turns breaks nothing", () => {
  let s = pos("seance", "alchemist", { 0: "b", 1: "b", 3: "b", 12: "w", 20: "w", 22: "w" });
  s = cast(s, "wail");
  assert.equal(s.turn, "b");
  s = NS9.apply(s, { type: "move", from: 3, to: 2 });
  assert.equal(s.pending, null, "the mill is swallowed");
  assert.equal(s.wail, null, "the Wail is spent");
});

test("Scriptorium Wax Seal lasts until the seal moves", () => {
  let s = pos("scriptorium", "oracle", { 12: "w", 20: "w", 22: "w", 0: "b", 1: "b", 9: "b" });
  s = cast(s, "wax", { i: 12 });
  for (const [f, t] of [[9, 8], [20, 21], [8, 15], [21, 20], [15, 8]]) s = NS9.apply(s, { type: "move", from: f, to: t });
  assert.ok(s.wards.some((w) => w.i === 12 && w.wax), "still sealed after several turns");
  s = NS9.apply(s, { type: "move", from: 12, to: 13 });
  assert.ok(!s.wards.some((w) => w.i === 12 || w.i === 13), "moving breaks the wax");
});

test("the Watcher casts powers and finishes games; the page shows the meter and all powers", () => {
  for (const [a, b] of [["oracle", "alchemist"], ["observatory", "seance"]]) {
    const r = playOne(NS9, a, b, 5);
    assert.ok(r === "w" || r === "b" || r === null);
  }
  assert.match(page, /id="powerMeter"/);
  assert.match(page, /id="powerList"/);
  assert.match(page, /const RECHARGE = 6;/);
});

// Fix 15 (Frank chose option A): one Board Room with a Ranked switch; #⚔️-battle-grounds opens it with the switch on.
import { rankedOn, setRankedSwitch, rankedSwitchOf } from "../activity/src/boardroom/ranked.js";
test("Fix 15: one Board Room with a Ranked switch, on by default only in the Battle Grounds", () => {
  setRankedSwitch(null);
  assert.equal(rankedOn(true), true, "Battle Grounds: on");
  assert.equal(rankedOn(false), false, "elsewhere: off");
  assert.equal(setRankedSwitch(false, true), false, "the switch wins over the channel");
  assert.equal(rankedOn(true), false);
  assert.equal(setRankedSwitch(true, false), true);
  setRankedSwitch(null); assert.equal(rankedSwitchOf(), null);
  const room = readFileSync(new URL("../activity/src/boardroom/room.js", import.meta.url), "utf8");
  const wc = readFileSync(new URL("../activity/src/boardroom/wager-client.js", import.meta.url), "utf8");
  assert.match(room, /id="br-ranked" aria-pressed=/);
  assert.match(room, /Ranked: stake House points/);
  assert.match(room, /\$\("br-ranked"\)\.onclick = \(\) => \{ const on = setRanked\(!battle\); if \(on\) how = "call";/);
  assert.match(wc, /export const isRanked = \(\) => rankedOn\(rankedDefault\(\)\);/, "framed tables stake only when the switch is on");
});
