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

test("Panes: splits stay between 20% and 80%, and anything unreadable falls back to the stylesheet", async () => {
  const { clampFrac, tracks } = await import("../activity/src/panes.js");
  assert.equal(clampFrac(0.05), 0.2); assert.equal(clampFrac(0.95), 0.8); assert.equal(clampFrac(0.5), 0.5);
  assert.equal(clampFrac("x"), null); assert.equal(clampFrac(NaN), null);
  assert.equal(tracks(0.25), "minmax(0,25.0fr) minmax(0,75.0fr)");
});

test("Glyphs: the quill swaps for an older stand-in only on devices that can't draw it", async () => {
  const { swapText, STAND_IN } = await import("../activity/src/glyphs.js");
  assert.equal(swapText("🪶 Scriptorium", new Set(["🪶"])), STAND_IN["🪶"] + " Scriptorium");
  assert.equal(swapText("🪶 Scriptorium", new Set()), "🪶 Scriptorium");
  assert.equal(swapText("🪶🪶", new Set(["🪶"])), STAND_IN["🪶"].repeat(2));
});
