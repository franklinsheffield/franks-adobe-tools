// The Alchemist's Gambit room (activity/src/gambit/room.js): who may play which House, and the Board Room listing.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { gambitHouses, gambit } from "../activity/src/gambit/room.js";
import { BOARD_GAMES } from "../activity/src/boardroom/room.js";

test("Gambit: members play the Houses they joined; all five once they've joined all five", () => {
  assert.deepEqual(gambitHouses({ path: ["parlour"] }, "oracle"), ["seance"]);
  assert.deepEqual(gambitHouses({ path: ["alchemist", "observatory"] }, "oracle"), ["alchemist", "observatory"]);
  assert.deepEqual(gambitHouses({}, "scriptorium"), ["scriptorium"]);
  assert.deepEqual(gambitHouses({}, "nowhere"), ["oracle"]);
  assert.equal(gambitHouses({ path: ["oracle", "alchemist", "observatory", "parlour", "scriptorium"] }, "oracle").length, 5);
});

test("Gambit: Magus on the Scholar's Path opens all five Houses; below Magus keeps your own", () => {
  assert.equal(gambitHouses({ path: ["parlour"] }, "oracle", 600).length, 5);
  assert.deepEqual(gambitHouses({ path: ["parlour"] }, "oracle", 599), ["seance"]);
  assert.equal(gambitHouses({}, "oracle", 1200).length, 5);
});

test("Gambit: listed live in the Board Room, on the board row, and its page ships with the build", () => {
  const g = BOARD_GAMES.find((x) => x.id === "alchemists-gambit");
  assert.equal(g.status, "live"); assert.equal(g.room, gambit.id); assert.equal(gambit.row, "board");
  const page = new URL("../activity/src/gambit/alchemists-gambit.html", import.meta.url);
  assert.ok(existsSync(page));
  const html = readFileSync(page, "utf8");
  assert.match(html, /embed=1/); assert.match(html, /arcade:gameend/);
  assert.match(readFileSync(new URL("../activity/build.mjs", import.meta.url), "utf8"), /games\/alchemists-gambit\.html/);
});
