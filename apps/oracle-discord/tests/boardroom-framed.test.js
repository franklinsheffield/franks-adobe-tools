// Board Room framed games (activity/src/boardroom/framed.js, games.js): pay, who may move, options, and the live listing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { payFor, mayAct, cleanOpts, PAY } from "../activity/src/boardroom/framed.js";
import { FRAMED, FRAMED_PAGES } from "../activity/src/boardroom/games.js";
import { BOARD_GAMES } from "../activity/src/boardroom/room.js";

test("pay: online winner, online loser, watchers, Watcher practice, one screen, short games", () => {
  assert.equal(payFor({ online: true, side: "w", winner: "w", moves: 20 }, 10), PAY.win);
  assert.equal(payFor({ online: true, side: "b", winner: "w", moves: 20 }, 10), PAY.played);
  assert.equal(payFor({ online: true, side: null, winner: "w", moves: 20 }, 10), 0);
  assert.equal(payFor({ vsAI: true, you: "b", winner: "b", moves: 20 }, 10), PAY.watcherWin);
  assert.equal(payFor({ vsAI: true, you: "w", winner: "b", moves: 20 }, 10), PAY.practice);
  assert.equal(payFor({ moves: 20 }, 10), PAY.practice);
  assert.equal(payFor({ online: true, side: "w", winner: "w", moves: 9 }, 10), 0);
});

test("only the player to move acts; anyone seated may resign their own side", () => {
  assert.ok(mayAct({ type: "place", i: 3 }, "w", "w"));
  assert.ok(!mayAct({ type: "place", i: 3 }, "b", "w"));
  assert.ok(!mayAct({ type: "place", i: 3 }, null, "w"));
  assert.ok(mayAct({ type: "resign", c: "b" }, "b", "w"));
  assert.ok(!mayAct({ type: "resign", c: "w" }, "b", "w"));
  assert.ok(!mayAct("place", "w", "w"));
});

test("options keep to their listed choices", () => {
  const ew = FRAMED.find((r) => r.id === "essencewells"), opts = [{ key: "seeds", def: 4, choices: [[3, "3"], [4, "4"], [5, "5"], [6, "6"]] }];
  assert.ok(ew);
  assert.deepEqual(cleanOpts(opts, { seeds: 6 }), { seeds: 6 });
  assert.deepEqual(cleanOpts(opts, { seeds: 99 }), { seeds: 4 });
  assert.deepEqual(cleanOpts(opts, {}), { seeds: 4 });
});

test("every framed room is live in the Board Room, in its row, with its page wired for online play", () => {
  assert.equal(FRAMED.length, FRAMED_PAGES.length);
  for (const [k, r] of FRAMED.entries()) {
    const g = BOARD_GAMES.find((x) => x.room === r.id);
    assert.ok(g, r.id + " listed"); assert.equal(g.status, "live"); assert.equal(r.row, "board");
    const page = new URL(`../activity/src/boardroom/pages/${FRAMED_PAGES[k]}.html`, import.meta.url);
    assert.ok(existsSync(page), FRAMED_PAGES[k] + " page");
    const html = readFileSync(page, "utf8");
    assert.match(html, /Arcade\.embed\(/); assert.match(html, /function embed\(cfg\)/);
  }
});

test("Board Room ids are unique and every live game has a room", () => {
  const ids = BOARD_GAMES.map((g) => g.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const g of BOARD_GAMES.filter((x) => x.status === "live")) assert.ok(g.room, g.id);
});
