import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { CUES, filesOf, allFiles, promptOf, urlOf } from "../activity/src/sfx-cues.js";
import { cueFor, loadFx, fxMuted } from "../activity/src/chamber-sfx.js";

const dir = new URL("../activity/sfx/", import.meta.url), src = new URL("../activity/src/", import.meta.url);
const mp3s = (d) => readdirSync(d).filter((f) => f.endsWith(".mp3")).map((f) => f.slice(0, -4)).sort();

test("every branded cue has its files: all in sfx/, the lite ones in sfx/lite/, and nothing left over", () => {
  assert.deepEqual(mp3s(dir), allFiles(false).sort());
  assert.deepEqual(mp3s(new URL("lite/", dir)), allFiles(true).sort());
  for (const f of allFiles(false)) assert.ok(promptOf(f), `${f} has a prompt`);
  assert.deepEqual(filesOf("move"), ["move-1", "move-2", "move-3"]); assert.deepEqual(filesOf("win"), ["win"]);
  assert.equal(urlOf("win", true), "sfx/lite/win.mp3");
});

test("the sounds stay small: lite is lighter than full dive, and both are well under a megabyte", () => {
  const size = (d, files) => files.reduce((n, f) => n + statSync(new URL(f + ".mp3", d)).size, 0);
  const full = size(dir, allFiles(false)), lite = size(new URL("lite/", dir), allFiles(true));
  assert.ok(full < 900_000, `full ${full}`); assert.ok(lite < full / 2, `lite ${lite}`);
  for (const f of allFiles(false)) assert.ok(statSync(new URL(f + ".mp3", dir)).size < 80_000, f);
});

test("lite mode keeps the cues that carry meaning and drops the decoration", () => {
  for (const id of ["ui-click", "ui-deny", "enter", "shop-buy", "reward-small", "trophy", "move", "capture", "spell", "win", "lose"]) assert.ok(CUES[id].lite, id);
  for (const id of ["ui-tab", "ui-open", "gate-candle", "shop-open", "house-oracle"]) assert.equal(CUES[id].lite, false, id);
  for (const h of ["oracle", "alchemist", "observatory", "parlour", "scriptorium"]) assert.ok(CUES["house-" + h], h);
});

test("the Sound FX setting: on at 70% by default, remembers off and the volume, and clamps bad values", () => {
  assert.deepEqual(loadFx(null), { on: true, vol: 0.7 });
  assert.deepEqual(loadFx('{"on":false,"vol":0.3}'), { on: false, vol: 0.3 });
  assert.deepEqual(loadFx('{"vol":7}'), { on: true, vol: 1 });
  assert.deepEqual(loadFx("not json"), { on: true, vol: 0.7 });
  assert.equal(typeof fxMuted(), "boolean");
});

test("each button picks its own sound from what it is", () => {
  const el = (o = {}) => ({ id: "", className: "", dataset: {}, textContent: "", getAttribute: (n) => (o.attrs || {})[n] ?? null, closest: (q) => (o.inside || []).some((s) => q.includes(s)) || null, ...o });
  assert.equal(cueFor(el()), "ui-click");
  assert.equal(cueFor(el({ id: "enter" })), "enter");
  assert.equal(cueFor(el({ id: "enter", disabled: true })), "ui-deny");
  assert.equal(cueFor(el({ id: "store-btn" })), "shop-open");
  assert.equal(cueFor(el({ dataset: { try: "robe-1" } })), "shop-try");
  assert.equal(cueFor(el({ dataset: { tab: "robe" } })), "ui-tab");
  assert.equal(cueFor(el({ attrs: { role: "tab" } })), "ui-tab");
  assert.equal(cueFor(el({ inside: [".seg"] })), "ui-tab");
  assert.equal(cueFor(el({ id: "menu-btn", attrs: { "aria-expanded": "false" } })), "ui-open");
  assert.equal(cueFor(el({ id: "menu-btn", attrs: { "aria-expanded": "true" } })), "ui-close");
  assert.equal(cueFor(el({ textContent: "Close" })), "ui-close");
  assert.equal(cueFor(el({ inside: ["#table"] })), null, "game boards make their own sounds");
  assert.equal(cueFor(el({ className: "bk-tab" })), null, "the Grimoire turns its own pages");
  assert.equal(cueFor(el({ dataset: { sfx: "win" } })), "win");
  assert.equal(cueFor(el({ dataset: { sfx: "none" } })), null);
});

test("every room's own sounds follow the Sound FX switch and volume", () => {
  const files = [];
  const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const u = new URL(e.name + (e.isDirectory() ? "/" : ""), d); if (e.isDirectory()) walk(u); else if (e.name.endsWith(".js")) files.push(u); } };
  walk(src);
  for (const u of files) {
    const t = readFileSync(u, "utf8"), name = u.pathname.split("/src/").pop();
    if (["voice-sfx.js", "chamber-sfx.js"].includes(name)) continue; // the Oracle's voice; the Sound FX output itself
    if (name === "arcade/pages/arcade-kit.js") { assert.match(t, /"oracle-sfx"/); assert.match(t, /connect\(fxOut\(actx\)\)/); continue; } // an Arcade page (no bundle): its own fxOut reads the same Sound FX setting
    assert.doesNotMatch(t, /\.destination\b/, `${name} connects past the Sound FX volume`);
    if (/new \(?(AC|window\.AudioContext)/.test(t)) assert.match(t, /fxOut\(/, `${name} makes sound without fxOut`);
  }
});

test("the build ships the sounds, and the Gambit board plays moves, captures, spells and the end", () => {
  assert.match(readFileSync(new URL("../activity/build.mjs", import.meta.url), "utf8"), /"sfx\/", "sfx\/lite\/"/);
  const html = readFileSync(new URL("gambit/alchemists-gambit.html", src), "utf8");
  for (const k of ["move-1", "capture", "check", "spell", "win", "lose", "draw", "oracle-sfx", "../sfx/lite/"]) assert.ok(html.includes(k), k);
});
