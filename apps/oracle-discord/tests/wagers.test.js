// Battle Grounds House wagers: earned House points only, the game kit's caps, each member settles their own record.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WAGER, join, report, settle, stakeError, allowedTiers, recOf, STALE_MS } from "../activity/src/boardroom/wagers.js";

const A = "111111111111111111", B = "222222222222222222", T = Date.UTC(2026, 11, 1, 12);
const rich = { earned: 200, balance: 100 };
function play(stakeA, stakeB, resA, resB, houses = ["oracle", "alchemist"]) {
  let m = null, ra = rich, rb = rich;
  ({ rec: ra, match: m } = join(ra, m, { me: A, matchId: "m-0001", amount: stakeA, house: houses[0], opp: B, rank: "Star" }, T));
  ({ rec: rb, match: m } = join(rb, m, { me: B, matchId: "m-0001", amount: stakeB, house: houses[1], opp: A, rank: "Star" }, T));
  m = report(m, A, resA).match; m = report(m, B, resB).match;
  return { a: settle(ra, { "m-0001": m }, A, T + 1000), b: settle(rb, { "m-0001": m }, B, T + 1000) };
}

test("the caps are the game kit's", () => {
  assert.deepEqual(WAGER, { winPoints: 5, tiers: [5, 10, 25, 50], seekerMax: 5, maxShare: 0.25, dailyMax: 200, samePairDaily: 2 });
  const kit = readFileSync(new URL("../activity/src/boardroom/pages/essence-wells.html", import.meta.url), "utf8");
  assert.match(kit, /const WAGER = \{ winPoints: 5, tiers: \[5, 10, 25, 50\], seekerMax: 5, maxShare: 0\.25, dailyMax: 200, samePairDaily: 2/);
  const r = recOf(rich, T);
  assert.equal(stakeError(r, { amount: 10, rank: "Seeker", opp: B }), "✦ Seekers stake 5 at most");
  assert.match(stakeError(recOf({ earned: 20, balance: 20 }, T), { amount: 10, rank: "Star", opp: B }), /25%/);
  assert.match(stakeError(recOf({ earned: 1000, balance: 1000, staked: 190, day: "2026-12-01" }, T), { amount: 25, rank: "Star", opp: B }), /daily cap/);
  assert.match(stakeError(recOf({ ...rich, pairs: { [B]: 2 }, day: "2026-12-01" }, T), { amount: 5, rank: "Star", opp: B }), /same opponent/);
  assert.match(stakeError(r, { amount: 5, rank: "Star", opp: B, vsAI: true }), /Watcher/);
  assert.equal(stakeError(recOf({}, T), { amount: 0, rank: "Seeker", opp: B }), null); // unstaked ranked games are always open
  assert.deepEqual(allowedTiers(recOf({}, T), "Seeker"), [0]);
  assert.equal(recOf({ ...rich, staked: 200, day: "2026-11-30" }, T).staked, 0); // a new day resets the counters
});

test("a win takes both stakes plus the win points; the loser's stake moves to the winner's House", () => {
  const { a, b } = play(10, 10, "win", "loss");
  assert.equal(a.rec.balance, 100 - 10 + 20 + 5); assert.equal(a.rec.earned, 200 + 15); assert.equal(a.settled[0].houseDelta, 15);
  assert.equal(b.rec.balance, 90); assert.equal(b.rec.earned, 200); assert.equal(b.settled[0].houseDelta, -10);
  assert.deepEqual(a.rec.held, {}); assert.deepEqual(b.rec.held, {});
});

test("draws, unequal stakes, same House and disputes give stakes back", () => {
  let r = play(10, 10, "draw", "draw"); assert.equal(r.a.rec.balance, 100); assert.equal(r.b.rec.balance, 100);
  r = play(10, 0, "win", "loss"); assert.equal(r.a.rec.balance, 100); assert.equal(r.a.settled[0].outcome, "void"); assert.equal(r.a.rec.flags, 0);
  r = play(10, 10, "win", "loss", ["oracle", "oracle"]); assert.equal(r.a.settled[0].outcome, "void");
  r = play(10, 10, "win", "win"); assert.equal(r.a.rec.balance, 100); assert.equal(r.a.settled[0].outcome, "disputed"); assert.equal(r.a.rec.flags, 1);
});

test("a stake waits for both results, then comes back if the game is never finished", () => {
  let m = null, ra;
  ({ rec: ra, match: m } = join(rich, m, { me: A, matchId: "m-0002", amount: 5, house: "oracle", opp: B, rank: "Star" }, T));
  assert.equal(ra.balance, 95);
  assert.equal(settle(ra, { "m-0002": m }, A, T + 1000).settled.length, 0);
  const late = settle(ra, { "m-0002": m }, A, T + STALE_MS + 1);
  assert.equal(late.rec.balance, 100); assert.equal(late.settled[0].outcome, "expired");
  assert.equal(join(ra, m, { me: A, matchId: "m-0002", amount: 5, house: "oracle", opp: B, rank: "Star" }, T).rec.balance, 95); // joining twice takes nothing more
});

test("House points never touch Essence or the Store", () => {
  for (const f of ["wallet.js", "store.js"]) assert.doesNotMatch(readFileSync(new URL(`../activity/src/${f}`, import.meta.url), "utf8"), /wager|hp:/i, f);
  const w = readFileSync(new URL("../activity/src/boardroom/wagers.js", import.meta.url), "utf8");
  assert.doesNotMatch(w.replace(/^\/\/.*$/gm, ""), /essence|award\(/i);
});
