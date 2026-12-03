// Battle Grounds inside the Board Room (Frank 03/12/2026): with Ranked on, the Board Room plays battle music, and a ranked
// game starts only once both players have set the same wager and both have accepted it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { freshDeal, offer, accept, clearSeat, matched, agreed, agreedStake, waitingOn } from "../activity/src/boardroom/deal.js";

test("a wager needs both offers, the same stake, and both acceptances", () => {
  let d = freshDeal();
  assert.ok(!agreed(d)); assert.match(waitingOn(d), /Both players set a wager/);
  d = offer(d, "w", 10); assert.match(waitingOn(d), /waiting on Luna/);
  d = offer(d, "b", 25); assert.ok(!matched(d)); assert.match(waitingOn(d), /differ/);
  assert.deepEqual(accept(d, "w"), d, "no accepting different stakes");
  d = offer(d, "w", 25); assert.ok(matched(d)); assert.match(waitingOn(d), /Sol and Luna to accept/);
  d = accept(d, "w"); assert.ok(!agreed(d)); assert.match(waitingOn(d), /Luna to accept/);
  d = accept(d, "b"); assert.ok(agreed(d)); assert.equal(agreedStake(d), 25); assert.equal(waitingOn(d), null);
});

test("changing an offer or a seat clears both acceptances", () => {
  let d = accept(accept(offer(offer(freshDeal(), "w", 5), "b", 5), "w"), "b");
  assert.ok(agreed(d));
  assert.ok(!agreed(offer(d, "b", 10)), "a new offer reopens the deal");
  assert.ok(!agreed(offer(d, "b", 5)), "even re-offering the same stake asks both to accept again");
  const c = clearSeat(d, "w"); assert.equal(c.offer.w, null); assert.deepEqual(c.ok, { w: false, b: false });
  assert.equal(agreedStake(accept(accept(offer(offer(freshDeal(), "w", 0), "b", 0), "w"), "b")), 0, "both can agree to no stake");
});

test("framed tables: no ranked start until the deal is agreed; the agreed stake goes on the books", () => {
  const f = readFileSync(new URL("../activity/src/boardroom/framed.js", import.meta.url), "utf8");
  assert.match(f, /ready = net\.seats\.w && net\.seats\.b && \(!ranked \|\| agreed\(net\.deal\)\)/);
  assert.match(f, /if \(ranked && !agreed\(net\.deal\)\) return say\(waitingOn/);
  assert.match(f, /stake: agreedStake\(net\.deal\) \|\| 0/);
  assert.match(f, /m\.k === "offer" \|\| m\.k === "accept"\) \{ hostWager\(from, m\)/);
  assert.doesNotMatch(f, /data-stake/, "the host no longer sets the stake alone");
  const w = readFileSync(new URL("../activity/src/boardroom/wager-client.js", import.meta.url), "utf8");
  assert.match(w, /data-offer=/); assert.match(w, /id="fr-accept"/); assert.match(w, /Match their/);
});

test("Ranked on plays battle music in the Board Room and at the table", () => {
  const room = readFileSync(new URL("../activity/src/boardroom/room.js", import.meta.url), "utf8");
  const f = readFileSync(new URL("../activity/src/boardroom/framed.js", import.meta.url), "utf8");
  assert.match(room, /detail: \{ mode: battle \? "battle" : "board" \}/);
  assert.match(f, /if \(ranked\) music\("battle"\);/);
});
