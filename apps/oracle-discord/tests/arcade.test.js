// 🕹️ The Arcade (2026-12-16): three original solo score games next door to the Board Room. ✦ only, never 💎.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { ARCADE_GAMES, ARCADE_ROOMS, ARCADE_PAY, RUNS_PAID, recordRun, arcadeOf } from "../activity/src/arcade/room.js";

const page = (p) => readFileSync(new URL(`../activity/src/arcade/pages/${p}`, import.meta.url), "utf8");

test("every Arcade game has its own page wired to the kit and the end-of-game contract", () => {
  const kit = page("arcade-kit.js");
  for (const k of ["window.onGameEnd", '"arcade:gameend"', 'ag: 1, t: "end"', "location.origin", "matchId", "winnerHouse: null", "prefers-reduced-motion"]) assert.ok(kit.includes(k), k);
  assert.equal(ARCADE_GAMES.length, 3);
  for (const g of ARCADE_GAMES) {
    const html = page(`${g.game}.html`);
    assert.match(html, /<script src="arcade-kit\.js"><\/script>/, g.game);
    assert.match(html, new RegExp(`id: "${g.game}"`), g.game);
    assert.match(html, /ArcadeKit\.run\(/);
    assert.equal(g.page, `games/${g.game}`);
  }
  assert.deepEqual(ARCADE_ROOMS.map((r) => r.id), ["arcade", ...ARCADE_GAMES.map((g) => g.id)]);
  assert.match(readFileSync(new URL("../activity/build.mjs", import.meta.url), "utf8"), /src\/arcade\/pages\//);
});

test("runs pay a little ✦, more for a new best, only the first runs of the day, and never Essence", () => {
  const prog = {};
  let r = recordRun(prog, "orbitkeeper", 300); assert.equal(r.xp, ARCADE_PAY.run, "a first score pays the run, no best bonus"); assert.ok(r.newBest);
  assert.equal(recordRun(prog, "orbitkeeper", 20).xp, 0, "a tiny run pays nothing");
  r = recordRun(prog, "orbitkeeper", 500); assert.equal(r.xp, ARCADE_PAY.run + ARCADE_PAY.best); assert.equal(r.best, 500);
  r = recordRun(prog, "orbitkeeper", 100); assert.equal(r.xp, ARCADE_PAY.run); assert.equal(r.best, 500);
  for (let i = 0; i < RUNS_PAID; i++) r = recordRun(prog, "orbitkeeper", 100);
  assert.equal(r.xp, 0, "past the daily paid runs");
  assert.equal(recordRun(prog, "sigilsnap", 100).xp, ARCADE_PAY.run, "each game counts its own runs");
  arcadeOf(prog).day = "2000-01-01"; assert.equal(recordRun(prog, "orbitkeeper", 100).xp, ARCADE_PAY.run, "a new day resets the count");
  assert.equal(prog.arcade.best.orbitkeeper, 500, "bests stay");
  const src = readFileSync(new URL("../activity/src/arcade/room.js", import.meta.url), "utf8");
  assert.match(src, /award\(r\.xp, 0\)/); assert.doesNotMatch(src, /award\([^)]*,\s*[1-9]/);
});

test("the Arcade has its own Common Grounds entrance: no door in the twins' multiplayer rooms", async () => {
  const { boardHtml, ARCADE } = await import("../activity/src/boardroom/room.js");
  assert.equal(ARCADE.status, "live");
  assert.doesNotMatch(boardHtml((s) => String(s), "board"), /ARCADE/);
  assert.doesNotMatch(boardHtml((s) => String(s), "battle"), /ARCADE/);
  const { PLACES } = await import("../activity/src/castle.js");
  assert.ok(PLACES.find((p) => p.id === "arcade" && p.hall && p.room === "arcade"));
  const hall = readFileSync(new URL("../activity/src/hosts/hall.js", import.meta.url), "utf8");
  assert.match(hall, /\.\.\.ARCADE_ROOM_IDS\]/);
  assert.ok(existsSync(new URL("../activity/src/arcade/pages/arcade-kit.js", import.meta.url)));
});
