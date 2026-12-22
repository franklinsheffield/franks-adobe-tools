"use strict";
// Mosh Lab app checks without Electron (node tests/app-tests.js). The real app is checked headless with ML_SELFTEST
// (see README).
const assert = require("assert"), fs = require("fs"), path = require("path");
const M = require("../src/mosh.js");
const html = fs.readFileSync(path.join(__dirname, "..", "renderer", "index.html"), "utf8");
const js = fs.readFileSync(path.join(__dirname, "..", "renderer", "app.js"), "utf8");
let pass = 0; const fails = [];
function test(name, fn) { try { fn(); pass++; console.log("ok   " + name); } catch (e) { fails.push(name); console.log("FAIL " + name + "\n     " + e.message); } }

test("every control in the window has hover help", () => {
  // a control is covered when it, or the label / element wrapping it, carries data-help
  const body = html.split("<body>")[1];
  const tags = [...body.matchAll(/<(button|select|input|canvas)\b[^>]*>/g)];
  const missing = [];
  for (const m of tags) {
    if (/data-help=/.test(m[0])) continue;
    const before = body.slice(0, m.index), open = before.lastIndexOf("<label"), close = before.lastIndexOf("</label>");
    if (open > close && /data-help=/.test(before.slice(open, before.indexOf(">", open) + 1))) continue;
    if (m[1] === "canvas" && /id="view"/.test(m[0])) continue;      // the picture itself
    missing.push(m[0]);
  }
  assert.deepStrictEqual(missing, []);
});
test("layer card controls get help text", () => {
  for (const k of ["amount", "residual", "block", "repeat", "decay", "lo", "hi"]) assert(new RegExp('dial\\("' + k + '",[^\\n]*"[^"]{12,}"\\)').test(js), k);
  assert(/toggle\("Liquid",[^\n]*"[^"]{12,}"/.test(js));
});
test("2.0 strength and mask controls carry help text", () => {
  for (const k of ["add", "fin", "fout", "beat", "clear"]) assert(new RegExp("data-k=" + k + " data-help='[^']{12,}'").test(js), k);
  assert(/dial\("lo", "From", 0.45, "[^"]{12,}"\)/.test(js) && /toggle\("Invert",[^\n]*"[^"]{12,}"/.test(js));
  for (const id of Object.keys(M.MASKS)) assert(M.MASKS[id].name, id);
});
test("every effect has a name, help and defaults", () => {
  for (const [id, e] of Object.entries(M.EFFECTS)) { assert(e.name && e.help.length > 15 && e.defaults, id); }
});
test("16 looks with unique ids and known effects", () => {
  assert.strictEqual(M.LOOKS.length, 16);
  assert.strictEqual(new Set(M.LOOKS.map((l) => l.id)).size, 16);
  for (const l of M.LOOKS) for (const x of l.layers) assert(M.EFFECTS[x.fx], l.id + " " + x.fx);
});
test("cut looks without cuts start a third of the way in", () => {
  const L = M.lookLayers(M.LOOKS[0], 90, []);
  assert.strictEqual(L[0].in, 30);
});
test("mosh length scales cut looks", () => {
  const a = M.lookLayers(M.LOOKS[0], 900, [100], { length: 1 })[0], b = M.lookLayers(M.LOOKS[0], 900, [100], { length: 2 })[0];
  assert.strictEqual(b.out - b.in, 2 * (a.out - a.in));
});
test("button rows use the equal-width row style", () => {
  const css = fs.readFileSync(path.join(__dirname, "..", "renderer", "app.css"), "utf8");
  assert(/\.row \{[^}]*grid-auto-columns: 1fr/.test(css));
  assert(/\.side \{[^}]*overflow-y: scroll/.test(css), "side panel must scroll vertically");
});

// ---------- 2.1: project files and My looks ----------
const Project = require("../src/project.js");
const layers = () => {
  const pic = new Float32Array(6).map((_, i) => i / 5), ids = Object.keys(M.EFFECTS);
  return [
    { fx: ids[0], in: 10, out: 40, params: { ...M.EFFECTS[ids[0]].defaults }, seed: 3, keys: [[10, 0], [20, 1], [40, 0.25]] },
    { fx: ids[1], in: 50, out: 100, params: { ...M.EFFECTS[ids[1]].defaults }, seed: 4, mask: { kind: Object.keys(M.MASKS).find((k) => k !== "none"), invert: true, soft: 0.5, picture: { w: 3, h: 2, data: pic }, pictureName: "map.png" } }
  ];
};
const saved = (o) => Project.saveProject({ file: "/clips/a.mp4", swapFile: null, look: M.LOOKS[0].id, len: 100, seed: 7, layers: layers(), exports: { fps: 24 }, ...o }, "/work/p.moshlab");
test("project: layers, keys, masks, map picture and settings survive save and open", () => {
  const p = Project.loadProject(saved()), back = Project.readLayers(p.layers, 100, (v) => v), want = layers();
  assert.deepStrictEqual([p.look, p.len, p.seed, p.exports, p.second], [M.LOOKS[0].id, 100, 7, { fps: 24 }, null]);
  back.forEach((l, i) => { for (const k of ["fx", "in", "out", "params", "seed", "keys"]) assert.deepStrictEqual(l[k], want[i][k], k); });
  const m = back[1].mask; assert.strictEqual(m.invert, true); assert.strictEqual(m.pictureName, "map.png");
  m.picture.data.forEach((v, i) => assert(Math.abs(v - i / 5) < 0.003));
});
test("project: damaged, foreign and newer files are refused with a clear message", () => {
  assert.throws(() => Project.loadProject("{half"), /damaged/); assert.throws(() => Project.loadProject("[]"), /not a Mosh Lab project/);
  assert.throws(() => Project.loadProject(JSON.stringify({ ...JSON.parse(saved()), version: 99 })), /newer/);
});
test("project: unusable layers are dropped and times stay inside the clip", () => {
  const bad = [null, 4, { fx: "nope", in: 0, out: 9 }, { fx: "constructor", in: 0, out: 9 }, { fx: layers()[0].fx, in: "1", out: 9 }];
  assert.deepStrictEqual(Project.readLayers(bad, 100, (v) => v), []);
  for (const l of Project.readLayers(layers(), 30, (v) => v)) { assert(l.in >= 0 && l.in < l.out && l.out <= 30, l.in + "-" + l.out); for (const [f] of l.keys || []) assert(f <= 30); }
});
test("project: the clip is found after moving the folder, and reported when it is gone", () => {
  const c = JSON.parse(saved({ file: "/work/clips/a.mp4" })).clip, at = (...f) => (x) => f.includes(x);
  assert.strictEqual(Project.findClip(c, "/new/p.moshlab", at("/new/clips/a.mp4", "/work/clips/a.mp4")), path.resolve("/new/clips/a.mp4"));
  assert.strictEqual(Project.findClip(c, "/new/p.moshlab", at("/work/clips/a.mp4")), "/work/clips/a.mp4");
  assert.strictEqual(Project.findClip(c, "/new/p.moshlab", at(path.join("/new", "a.mp4"))), path.join("/new", "a.mp4"));
  assert.strictEqual(Project.findClip(c, "/new/p.moshlab", () => false), null);
});
test("looks: a saved look stretches to a clip of another length", () => {
  const e = JSON.parse(JSON.stringify(Project.saveLook("mine", { seed: 7, layers: layers() }, 100))); assert(Project.isLook(e));
  const l = Project.loadLook(e, 200); assert.strictEqual(l.seed, 7);
  assert.deepStrictEqual(l.layers.map((x) => [x.in, x.out]), [[20, 80], [100, 200]]); assert.deepStrictEqual(l.layers[0].keys, [[20, 0], [40, 1], [80, 0.25]]);
});

console.log("\n" + pass + " passed, " + fails.length + " failed");
if (fails.length) process.exit(1);
