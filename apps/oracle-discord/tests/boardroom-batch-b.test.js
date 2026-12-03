// Board Room playtest fixes (03/12/2026, Batch B): end cards and toasts in every framed page, settings that follow the
// account, call invites, the folding table panel, Play now on the hub, the quiet Oracle, the deferred gift and the menu.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FRAMED_PAGES } from "../activity/src/boardroom/games.js";
import { PREF_KEYS, PREFS_AT, snapPrefs, stampPrefs, applyPrefs, newerPrefs } from "../activity/src/prefs.js";
import { merge } from "../activity/src/game.js";

const read = (p) => readFileSync(new URL(`../activity/src/${p}`, import.meta.url), "utf8");
const page = (p) => read(`boardroom/pages/${p}.html`);

test("prefs: snap keeps small set values only, stamp copies on change, apply takes newer copies", () => {
  const store = { "oracle-speech": "voice", "oracle-sfx": "0", "oracle-lite": "x".repeat(500), stray: "1" };
  const get = (k) => (k in store ? store[k] : null);
  assert.deepEqual(snapPrefs(get), { "oracle-speech": "voice", "oracle-sfx": "0" });
  const prog = {};
  assert.equal(stampPrefs(prog, get, 100), true);
  assert.equal(prog.prefs.at, 100);
  assert.equal(stampPrefs(prog, get, 200), false, "unchanged settings keep their stamp");
  store["oracle-sfx"] = "1";
  assert.equal(stampPrefs(prog, get, 300), true);
  const out = {}; const set = (k, v) => { out[k] = v; };
  assert.equal(applyPrefs(prog, set, 400), false, "an older account copy never overwrites this device");
  assert.equal(applyPrefs(prog, set, 250), true);
  assert.deepEqual(out, { "oracle-speech": "voice", "oracle-sfx": "1" });
  assert.equal(PREFS_AT, "oracle-prefs-at");
  assert.ok(PREF_KEYS.includes("oracle-quiet-games") && PREF_KEYS.includes("ag-settings-v2"));
});

test("prefs: merging two copies of progress keeps the newer settings", () => {
  const a = { prefs: { at: 5, v: { "oracle-sfx": "0" } } }, b = { prefs: { at: 9, v: { "oracle-sfx": "1" } } };
  assert.equal(newerPrefs(a, b), b.prefs);
  assert.equal(newerPrefs(b, a), b.prefs);
  assert.equal(newerPrefs({}, a), a.prefs);
  const m = merge({ ...a, xp: 10 }, { ...b, xp: 4 });
  assert.equal(m.prefs.at, 9);
});

test("every framed page has the end card, toasts and the Quick game message", () => {
  for (const p of FRAMED_PAGES) {
    const s = page(p);
    assert.match(s, /root\.agToast = /, p + ": toast");
    assert.match(s, /arcade:gameend/, p + ": end card listens for the end");
    assert.match(s, /ag-end/, p + ": end card");
    assert.match(s, /See the board/, p + ": end card lets you look at the board");
    assert.match(s, /if \(d\.t === 'vsai'\)/, p + ": Quick game");
  }
  assert.match(page("nine-seals"), /window\.agToast\) \{ \/\/ phase banners/, "Nine Seals announces its phases");
});

test("the table folds while a game is on, opens at the end, and tells the Chamber the game is over", () => {
  const f = read("boardroom/framed.js"), m = read("boardroom/multi.js");
  for (const s of [f, m]) {
    assert.match(s, /<details class="fr-fold">/);
    assert.match(s, /new CustomEvent\("chamber:gameover"/);
    assert.match(s, /wireInvites\(/);
  }
  assert.match(f, /export const FOLD_CSS = /);
  assert.match(f, /ctx\.arg && ctx\.arg\.vsai/);
});

test("the hub: Play now, clickable tiles, the quiet Oracle switch", () => {
  const r = read("boardroom/room.js");
  assert.match(r, /id="br-quick"/);
  assert.match(r, /id="br-callnow"/);
  assert.match(r, /data-tile=/);
  assert.match(r, /ctx\.quiet\.set\(/);
});

test("main: quiet games, invites, deferred gift, settings sync, menu buttons", () => {
  const s = read("main.js"), h = read("index.html"), c = read("chamber.css");
  assert.match(s, /function setQuietGames\(/);
  assert.match(s, /function sendInvite\(/);
  assert.match(s, /function giftLater\(\)/);
  assert.match(s, /addEventListener\("chamber:gameover"/);
  assert.match(s, /stampPrefs\(/);
  assert.match(s, /applyPrefs\(/);
  assert.match(h, /id="book-quick"/);
  assert.match(h, /id="look-btn"/);
  assert.match(c, /\.book-quick\{display:inline-flex\}/);
  assert.match(h, /id="voice-kill"/);
  assert.match(s, /\$\("voice-kill"\)\.onclick = /);
});
