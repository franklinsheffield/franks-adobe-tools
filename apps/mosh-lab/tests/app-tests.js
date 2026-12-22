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
const Ctl = require("../src/controls.js");
test("every setting of every effect has a control with help, and its default fits the dial", () => {
  for (const [id, e] of Object.entries(M.EFFECTS)) for (const [k, v] of Object.entries(e.defaults)) { const c = Ctl.CONTROLS[k]; assert(c && c.label && c.help.length > 12, id + "." + k); assert(Ctl.clean(c, v) && (c.kind !== "num" || Ctl.fit(c, v) === v), id + "." + k + " default"); }
  for (const [k, c] of Object.entries(Ctl.MASK_CONTROLS)) assert(c.label && c.help.length > 12 && Ctl.fit(c, c.def) === c.def, k);
  assert.deepStrictEqual(Object.keys(Ctl.MASK).sort(), Object.keys(M.MASKS).filter((k) => k !== "none").sort());
  for (const l of M.LOOKS) for (const x of l.layers) for (const [k, v] of Object.entries(x.params || {})) assert(k in M.EFFECTS[x.fx].defaults && Ctl.clean(Ctl.CONTROLS[k], v) && (Ctl.CONTROLS[k].kind !== "num" || Ctl.fit(Ctl.CONTROLS[k], v) === v), l.id + " " + k);
  for (const x of js.matchAll(/act\("(\w+)", "([^"]*)"/g)) assert(x[2].length > 12, x[1]);
});
test("2.0 strength and mask controls carry help text", () => {
  for (const k of ["add", "fin", "fout", "beat", "clear"]) assert(new RegExp("data-k=" + k + " data-help='[^']{12,}'").test(js), k);
  assert(/toggle\("Invert",[^\n]*"[^"]{12,}"/.test(js));
  for (const id of Object.keys(M.MASKS)) assert(M.MASKS[id].name, id);
});
test("every effect has a name, help and defaults", () => {
  for (const [id, e] of Object.entries(M.EFFECTS)) { assert(e.name && e.help.length > 15 && e.defaults, id); }
});
test("28 looks with unique ids and known effects", () => {
  assert.strictEqual(M.LOOKS.length, 28);
  assert.strictEqual(new Set(M.LOOKS.map((l) => l.id)).size, 28);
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

test("2.3 project and look: dial keys, blend, opacity, mute, range survive; nonsense is dropped or brought into range", () => {
  const L = [{ fx: "split", in: 10, out: 40, params: { amount: 0.5, angle: 45 }, seed: 1, dials: { amount: [[10, 0.2], [40, 1]], "mask.size": [[20, 0.4]], opacity: [[10, 1]] }, blend: "screen", opacity: 0.5, curve: "smooth", feeds: true, mute: true, drive: "angle", mask: { kind: "centre", x: 0.2 } }];
  const p = Project.loadProject(saved({ layers: L, range: [5, 60] })); assert.deepStrictEqual(p.range, [5, 60]); assert.deepStrictEqual(Project.readLayers(p.layers, 100, (v) => v), L);
  assert.deepStrictEqual(Project.loadLook(JSON.parse(JSON.stringify(Project.saveLook("x", { seed: 1, layers: L }, 100))), 200).layers[0].dials.amount, [[20, 0.2], [80, 1]]);
  const bad = Project.readLayers([{ ...L[0], params: { amount: 9, angle: "x", nope: 1 }, dials: { amount: [[10, 99], ["a", 1]], depth: [[1, 2]], constructor: [[1, 1]] }, blend: "toString", curve: "zig", drive: "nope", opacity: 7 }], 100, (v) => v)[0];
  assert.deepStrictEqual([bad.params, bad.dials, bad.blend, bad.curve, bad.drive, bad.opacity], [{ amount: 1 }, { amount: [[10, 1]] }, undefined, undefined, undefined, 1]);
  const old = JSON.parse(saved()); old.version = 1; delete old.range; assert.strictEqual(Project.loadProject(JSON.stringify(old)).range, null);
});

// ---------- 2.2: song splitter ----------
const os = require("os"), crypto = require("crypto"), Stems = require("../src/stems.js");
const later = [];
const testAsync = (name, fn) => later.push(async () => { try { await fn(); pass++; console.log("ok   " + name); } catch (e) { fails.push(name); console.log("FAIL " + name + "\n     " + e.message); } });
test("follow: every part has a name and a way to make keys, and the chosen part survives a project and a look", () => {
  assert.deepStrictEqual(Object.keys(M.FOLLOW).sort(), ["all", ...Stems.PARTS].sort());
  for (const f of Object.values(M.FOLLOW)) assert(f.name && f.keys(new Float32Array(30), 0, 30).length === 30);
  const L = layers(); L[0].follow = "vocals"; L[1].follow = "constructor-ish";
  const back = Project.readLayers(Project.loadProject(saved({ layers: L })).layers, 100, (v) => v);
  assert.strictEqual(back[0].follow, "vocals"); assert.strictEqual(back[1].follow, undefined);
  assert.strictEqual(Project.loadLook(JSON.parse(JSON.stringify(Project.saveLook("x", { seed: 1, layers: L }, 100))), 50).layers[0].follow, "vocals");
  assert(/data-help='[^']{12,}'><span>Listen to</.test(js), "help on Listen to");
});
test("levelKeys: a held part keeps the layer up, and silence lets it fall", () => {
  const lv = new Float32Array(60).fill(0.8, 10, 30), k = M.levelKeys(lv, 0, 60).map((q) => q[1]);
  assert(k[5] < 0.1 && k[12] > 0.9 && k[29] > 0.9 && k[59] < 0.15, [k[5], k[12], k[29], k[59]].join(" "));
});
test("splitter: the pieces cover every sample of the song once", () => {
  for (const total of [1, 5000, Stems.SEG, 1000001]) { let at = 0; for (const p of Stems.pieces(total)) { assert.strictEqual(p.from, at); assert(p.to > p.from && p.at <= p.from && p.to <= p.at + Stems.SEG); at = p.to; } assert.strictEqual(at, total); }
});
testAsync("splitter: parts land in the right frames across pieces, and leftover noise is not called a part", async () => {
  const fps = 25, total = Stems.RATE * 20, info = { fps, frames: 500 };
  // fake model: the left channel is the drums, the right channel is the bass, the vocals are only faint leakage
  const read = (at, n) => { const x = new Float32Array(2 * n); for (let i = 0; i < n; i++) { const s = at + i; if (s < 0 || s >= total) continue; const t = s / Stems.RATE; if (t % 1 < 0.1) x[i] = 0.5; if (t >= 10) x[n + i] = 0.4; } return x; };
  const run = (m) => { const S = Stems.SEG, o = new Float32Array(8 * S); for (let i = 0; i < S; i++) { o[i] = o[S + i] = m[i]; o[2 * S + i] = o[3 * S + i] = m[S + i]; o[6 * S + i] = m[i] * 0.01; } return o; };
  const seen = [], lv = await Stems.levels(total, info, read, run, (n, of) => seen.push(n + "/" + of));
  for (let f = 0; f < 500; f++) { const hit = f % 25 < 2; if (hit) assert(lv.drums[f] > 0.99, "drum at " + f); else if (f % 25 > 3) assert(lv.drums[f] < 0.01, "quiet at " + f); }
  assert(lv.bass[249] < 0.01 && lv.bass[251] > 0.99); assert.strictEqual(lv.vocals, null); assert.strictEqual(lv.other, null);
  assert.strictEqual(seen[seen.length - 1], seen.length + "/" + seen.length);
});
testAsync("splitter download: keeps only a complete file with the right checksum", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mosh-stems-")), data = crypto.randomBytes(5000);
  const model = { file: "m.onnx", url: "x", bytes: 5000, sha256: crypto.createHash("sha256").update(data).digest("hex") };
  const serve = (d, ok) => async () => ({ ok: ok !== false, status: 404, body: new Blob([d.subarray(0, 3000), d.subarray(3000)]).stream() });
  try {
    await assert.rejects(Stems.download(dir, serve(crypto.randomBytes(5000)), null, null, model), /damaged/);
    await assert.rejects(Stems.download(dir, serve(data.subarray(0, 4000)), null, null, model), /damaged/);
    await assert.rejects(Stems.download(dir, serve(data, false), null, null, model), /404/);
    await assert.rejects(Stems.download(dir, serve(data), null, AbortSignal.abort(), model), /cancelled/);
    assert.deepStrictEqual(fs.readdirSync(dir), []);
    let p = 0; await Stems.download(dir, serve(data), (v) => (p = v), null, model);
    assert.strictEqual(p, 1); assert(fs.readFileSync(path.join(dir, "m.onnx")).equals(data)); assert.deepStrictEqual(fs.readdirSync(dir), ["m.onnx"]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

(async () => { for (const f of later) await f();
console.log("\n" + pass + " passed, " + fails.length + " failed");
if (fails.length) process.exit(1);
})();
