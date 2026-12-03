// Board Room playtest fixes (03/12/2026, Batch C): a "Show me" demo in every framed page (The Watcher plays both sides
// of a short opening with captions, never reported), and a toast that says why a tapped piece can't move.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FRAMED_PAGES } from "../activity/src/boardroom/games.js";

const page = (p) => readFileSync(new URL(`../activity/src/boardroom/pages/${p}.html`, import.meta.url), "utf8");

test("every framed page has a Show me demo with captions, and a demo game is never reported", () => {
  for (const p of FRAMED_PAGES) {
    const s = page(p);
    assert.match(s, /function demo\(cfg\)/, p + ": kit demo");
    assert.match(s, /embed, demo, why \};/, p + ": exported");
    assert.match(s, /if \(root\.agDemoOn\) return payload;/, p + ": no report during a demo");
    assert.match(s, /if \(root\.agDemoStop\) root\.agDemoStop\(false\);/, p + ": the table ends a demo");
    const m = s.match(/Arcade\.demo\(\{ moves: (\d+), lines: (\[.*?\]\]),/);
    assert.ok(m, p + ": page demo");
    const lines = JSON.parse(m[2]);
    assert.ok(lines.length >= 4 && lines[0][0] === 0, p + ": at least 4 captions, starting at once");
    assert.ok(lines.every(([n]) => n < +m[1]), p + ": every caption shows before the demo ends");
    assert.match(s, /\.aiMove\(G\)\); return !G\.result; \} \}\);/, p + ": The Watcher plays the demo");
  }
});

test("tapping a piece that can't move says why", () => {
  for (const p of ["nine-seals", "sigil-crossing", "hierophants-escape", "wolf-and-coven", "passage-of-the-dead", "pilgrims-road"]) {
    assert.match(page(p), /Arcade\.why\(/, p);
  }
});
