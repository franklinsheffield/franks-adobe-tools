// Gambit playtest P3: unlockable looks, the reading thread, the Seal of Silence clock rule.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gambitStats, unlocks, tableLook } from "../activity/src/gambit/looks.js";
import { lineLog, threadEntry, upsertJournal } from "../activity/src/thread.js";

test("Gambit looks: free sets are open; Seals, Marble, Star Chart and the House board are earned", () => {
  const fresh = unlocks(gambitStats(undefined, null));
  assert.deepEqual(fresh.pieces.filter((x) => x.open).map((x) => x.id), ["statue", "classic"]);
  assert.deepEqual(fresh.boards.filter((x) => x.open).map((x) => x.id), ["night"]);
  assert.ok(fresh.boards.every((x) => x.open || x.need));
  const vet = unlocks(gambitStats({ p: [2, 1, 0], a: [3, 1, 0] }, "scriptorium"));
  assert.ok(vet.pieces.every((x) => x.open)); assert.ok(vet.boards.every((x) => x.open)); // 3 people games, 5 wins, a House
  const almost = unlocks(gambitStats({ p: [1, 1, 0], a: [0, 2, 0] }, null));
  assert.equal(almost.pieces.find((x) => x.id === "alch").open, false);
  assert.equal(almost.boards.find((x) => x.id === "marble").open, false);
});

test("Gambit looks: a host can only pick what the host has unlocked", () => {
  const u = unlocks(gambitStats(undefined, null));
  assert.deepEqual(tableLook({ pieces: "alch", board: "star" }, u), { pieces: "statue", board: "night" });
  assert.deepEqual(tableLook({ pieces: "classic", board: "night" }, u), { pieces: "classic", board: "night" });
  assert.deepEqual(tableLook(null, u), { pieces: "statue", board: "night" });
});

test("Reading thread: one entry holds the reading, Go deeper and each question; saving again updates it", () => {
  const L = lineLog(); L.add("Earlier small talk.");
  const seq = L.n; L.add("The Tower, reversed."); L.add("Going deeper: the old walls come down."); L.add("Will it be soon?", "you"); L.add("Sooner than you think."); L.add("…");
  const T = { at: 111, sys: { key: "tarot", label: "Tarot", emoji: "🃏" }, title: "🃏 The Tower", embeds: [{ title: "🃏 The Tower" }], files: [] };
  const e = threadEntry(T, L.since(seq));
  assert.equal(e.thread, true); assert.equal(e.lines, 4); assert.equal(e.asks, 1);
  assert.match(e.words, /❓ You asked: Will it be soon\?/); assert.doesNotMatch(e.words, /small talk/);
  assert.equal(e.embeds.at(-1).title, "🧵 The whole thread");
  const list = upsertJournal([{ at: 5 }], e); assert.equal(list.length, 2);
  L.add("One more thing."); const again = upsertJournal(list, threadEntry(T, L.since(seq)));
  assert.equal(again.length, 2); assert.equal(again[0].lines, 5);
});

test("Seal of Silence: the turn it is cast on costs the caster no clock time", () => {
  const html = readFileSync(new URL("../activity/src/gambit/alchemists-gambit.html", import.meta.url), "utf8");
  assert.match(html, /spell: true, sid: spellId, by: c/);
  assert.match(html, /G\.plies\[i\]\.sid === 'silence' \? 0 :/);
});
