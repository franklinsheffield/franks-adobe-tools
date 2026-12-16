// Board Room playtest fixes (03/12/2026, Batch A): the frame's ribbon and turn lock, two-tap Resign, the table's lobby
// message, your own power online, and Star Pilgrimage's Watcher ring turns (Chaos only, announced ahead).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { FRAMED_PAGES } from "../activity/src/boardroom/games.js";

const page = (p) => readFileSync(new URL(`../activity/src/boardroom/pages/${p}.html`, import.meta.url), "utf8");
const src = (p) => readFileSync(new URL(`../activity/src/boardroom/${p}`, import.meta.url), "utf8");

test("every framed page carries the playtest kit: ribbon, turn lock, lobby, two-tap Resign", () => {
  for (const p of FRAMED_PAGES) {
    const s = page(p);
    assert.match(s, /const AG_KIT_CSS = /, p + ": kit CSS");
    assert.match(s, /ribbon\.id = 'ag-ribbon'/, p + ": ribbon");
    assert.match(s, /if \(d\.t === 'lobby'\) \{ N\.lobby = /, p + ": lobby message");
    assert.match(s, /body\.ag-lobby \.local-only/, p + ": lobby hides the local setup");
    assert.match(s, /body\.ag-wait aside \.btn/, p + ": buttons dim off-turn");
    assert.match(s, /Tap again to resign/, p + ": two-tap Resign");
    assert.match(s, /const status = \(\) => \{ up\(\{ t: 'turn'.*paint\(\); \};/, p + ": status repaints the ribbon");
  }
});

test("the table tells the frame where you sit, in the lobby and in the game", () => {
  const f = src("framed.js"), m = src("multi.js");
  assert.match(f, /toFrame\(\{ t: "lobby", you: /);
  assert.match(f, /t: "setup", setup: net\.setup, side: s, acts: net\.acts, you: /);
  assert.match(f, /t: "rstate".*you: x\.side \?/);
  assert.match(m, /toFrame\(\{ t: "lobby", you: /);
  assert.match(m, /t: "rstate".*you: x\.side != null/);
});

test("online, the power panel shows your own House power, castable only on your turn", () => {
  for (const p of ["nine-seals", "hierophants-escape", "sigil-crossing", "five-pointed", "hexcraft", "watchers-web", "wolf-and-coven"]) {
    const s = page(p);
    assert.match(s, /const c = NET\.online && NET\.side \? NET\.side : G\.turn/, p);
    assert.match(s, /c === G\.turn|c !== G\.turn/, p + ": cast gated to your turn");
  }
});

test("Star Pilgrimage: Shifting Rings without Chaos never turns a ring by itself; Chaos still does, every 3 rounds", () => {
  const SP = createRequire(import.meta.url)("../activity/referee/star-pilgrimage.cjs");
  const run = (opts) => {
    let s = SP.newGame({ ...opts, seed: 7 }), turns = 0;
    for (let n = 0; n < 200 && !s.result; n++) { const m = SP.aiMove(s); s = SP.apply(s, m); if (s.fx && s.fx.watcherShift) turns++; }
    return turns;
  };
  assert.equal(run({ players: 2, rings: true }), 0);
  assert.equal(run({ players: 3, rings: true }), 0);
  assert.ok(run({ chaos: true }) > 0);
  const p = page("star-pilgrimage");
  assert.match(p, /if \(s\.chaos && \(s\.round - 1\) % 3 === 0\)/);
  assert.match(p, /function watcherWarning\(\)/);
  assert.match(p, /function ringTurn\(k, dir\)/);
  assert.match(p, /grind: \(\) =>/);
});

// Layer Lens (2026-12-16): Three Layers is back on the Watcher's Web board picker, drawn as three flat boards side by side
// (stacked on phones) with a lens that lights the touching points on the neighbouring layers, instead of the floating tower.
test("Watcher's Web: 3 Layers uses the flat Layer Lens view", () => {
  const html = readFileSync(new URL("../activity/src/boardroom/pages/watchers-web.html", import.meta.url), "utf8");
  assert.match(html, /<button id="s3l" aria-pressed="false">3 Layers<\/button>/);
  assert.match(html, /if \(layers === 3\) return buildLens\(\);/);
  assert.match(html, /if \(layers === 3\) \{ renderLens\(\);/);
  assert.match(html, /return lensPt\(x, y, z\);/);
  assert.match(html, /Math\.abs\(oz - z\) > 1/, "only the layer directly above and below touch");
});
