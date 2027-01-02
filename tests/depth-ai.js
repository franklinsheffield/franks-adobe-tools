"use strict";
// The shared depth AI (shared/depth-ai/) and how the tools use it. The model itself is not needed: a stand-in with a known answer takes its place.
const assert = require("assert"), fs = require("fs"), os = require("os"), path = require("path");
const ROOT = path.resolve(__dirname, "..");
module.exports = async (t) => {
  const D = require("../shared/depth-ai/depth-ai.js");
  const paint = (w, h, f) => { const data = new Uint8Array(w * h * 4); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) { const c = f((x + 0.5) / w, (y + 0.5) / h); data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = c[3] == null ? 255 : c[3]; } return { w, h, c: 4, data }; };
  const grey = (v) => [v, v, v];
  // reads "how near" straight from the red channel, on a scale and offset of its own for every call, as the real model does
  const fake = (scale = 1, add = 0) => async ({ w, h, data }) => ({ w, h, data: Float32Array.from({ length: w * h }, (_, i) => (data[i] * 0.229 + 0.485) * scale + add) });

  await t("depth AI: every app's copy is up to date", () => { const s = require("../tools/sync-depth-ai.js").sync(true); assert.deepStrictEqual(s, [], "run: node tools/sync-depth-ai.js"); });

  await t("depth AI: readings are sized by area in steps of 14, for any shape; see-through is light grey", async () => {
    for (const [w, h] of [[4000, 3000], [500, 3000], [9000, 600], [64, 64]]) for (const area of [D.COARSE, D.FINE]) {
      const s = D.sizeFor(w, h, area); assert.strictEqual(s.w % 14 + s.h % 14, 0); assert.ok(Math.abs(s.w * s.h / area - 1) < 0.06, [w, h, s.w, s.h].join(" "));
    }
    let q; await D.read(paint(300, 200, (x) => (x < 0.5 ? [255, 0, 0] : [0, 0, 0, 0])), (x) => { q = x; return fake()(x); }, { quality: "fast" });
    const at = (c, x, y) => q.data[c * q.w * q.h + y * q.w + x]; for (const [got, want] of [[at(0, 50, 200), (1 - 0.485) / 0.229], [at(1, 50, 200), -0.456 / 0.224], [at(2, q.w - 50, 200), (0.9 - 0.406) / 0.225]]) assert.ok(Math.abs(got - want) < 1e-3, got + " vs " + want);
  });

  await t("depth AI: a fine reading joins two that disagree on scale; one that is upside down is not used", async () => {
    const img = paint(420, 280, (x) => grey(x * 255)); let n = 0;
    const two = (a, b) => (x) => fake(...(n++ ? b : a))(x);
    const d = await D.read(img, two([1, 0], [7, 3]), { quality: "fine" }), F = D.fit(d, null, 420, 280); assert.strictEqual(n, 2); assert.ok(d.w * d.h > D.COARSE * 1.5);
    for (const x of [0.1, 0.5, 0.9]) assert.ok(Math.abs(F[140 * 420 + Math.round(x * 420)] - x) < 0.03, "near follows the picture at " + x);
    n = 0; const e = await D.read(img, two([1, 0], [-7, 3]), { quality: "fine" }); assert.ok(e.w * e.h < D.COARSE * 1.1, "the coarse one is kept");
  });

  await t("depth AI: edges become sharp, slopes stay smooth, everything stays 0..1", async () => {
    const w = 900, h = 600, soft = { w: 90, h: 60, data: Float32Array.from({ length: 5400 }, (_, i) => { const x = i % 90; return x < 43 ? 0.2 : x > 47 ? 0.9 : 0.2 + 0.7 * (x - 43) / 4; }) };
    const wide = (F) => { let n = 0; for (let x = 0; x < w; x++) { const v = F[300 * w + x]; if (v > 0.15 && v < 0.85) n++; } return n; };
    const before = wide(D.resize(soft.data, 90, 60, w, h).map((v) => (v - 0.2) / 0.7)), F = D.fit(soft, { lo: 0.2, hi: 0.9 }, w, h); assert.ok(before > 25 && wide(F) < before / 2, before + " -> " + wide(F));
    const S = D.fit({ w: 90, h: 60, data: Float32Array.from({ length: 5400 }, (_, i) => (i % 90) / 89) }, D.UNIT, w, h); let jump = 0; for (let x = 1; x < w; x++) jump = Math.max(jump, Math.abs(S[300 * w + x] - S[300 * w + x - 1])); assert.ok(jump < 0.01, "no steps in a slope: " + jump);
    for (const v of F) assert.ok(v >= 0 && v <= 1);
  });

  await t("depth AI: clips keep one range and stop flickering; what moves still moves; a cut starts again", async () => {
    const scene = (at) => paint(200, 140, (x, y) => (Math.abs(x - at) < 0.1 && y > 0.3 && y < 0.7 ? grey(230) : grey(40 + 90 * y))), wob = (i) => fake(1 + 0.12 * Math.sin(i * 2.1), 0.08 * Math.cos(i * 1.7));
    const frames = []; for (let i = 0; i < 10; i++) { const img = scene(0.3 + i * 0.02); frames.push({ img, d: await D.read(img, wob(i), { quality: "fast" }) }); }
    const rg = D.range(frames.map((f) => f.d)), S = new D.Steady(rg), A = [], B = [];
    for (const f of frames) { A.push(D.fit(f.d, rg, 200, 140)); B.push(D.fit(S.next(f.d, f.img), D.UNIT, 200, 140)); }
    const shake = (L) => { let s = 0; for (let k = 1; k < L.length; k++) s += Math.abs(L[k][100 * 200 + 180] - L[k - 1][100 * 200 + 180]); return s / (L.length - 1); };
    assert.ok(shake(B) < shake(A) * 0.4, "flicker " + shake(A) + " -> " + shake(B));
    assert.ok(B[9][70 * 200 + 96] > B[9][70 * 200 + 20] + 0.3, "the object is where it is now"); assert.ok(Math.abs(B[9][70 * 200 + 42] - B[9][70 * 200 + 20]) < 0.1, "and left nothing behind");
    const other = paint(200, 140, (x) => [255 * x, 200, 255 * (1 - x)]), d = await D.read(other, fake(), { quality: "fast" }), cut = S.next(d, other), fresh = new D.Steady(rg).next(d, other); assert.deepStrictEqual(cut.data, fresh.data);
  });

  await t("depth AI: only a complete, unchanged download is kept; a dead connection gives up; all apps share one copy", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lab-depth-")), reply = (ok, parts) => async () => ({ ok, status: ok ? 200 : 503, body: (async function* () { yield* parts; })() });
    try {
      await assert.rejects(D.ensureModel(dir, null, reply(true, [Buffer.from("not the model")])), /incomplete or changed/); await assert.rejects(D.ensureModel(dir, null, reply(false, [])), /answered 503/); await assert.rejects(D.ensureModel(dir, null, () => new Promise(() => {}), 50), /no answer/);
      assert.strictEqual(D.hasModel(dir), false); assert.deepStrictEqual(fs.readdirSync(dir), []); assert.ok(/^[0-9a-f]{64}$/.test(D.MODEL.sha256)); assert.strictEqual(D.MODEL.licence, "Apache-2.0");
      const { folder } = require("../shared/depth-ai/depth-main.js"), app = { getPath: (k) => path.join(dir, k) }; assert.strictEqual(folder(app), path.join(dir, "appData", "Lab", "models")); assert.strictEqual(folder(app, "/x"), "/x");
      fs.mkdirSync(path.join(dir, "userData", "models"), { recursive: true }); fs.writeFileSync(path.join(dir, "userData", "models", D.MODEL.file), ""); fs.truncateSync(path.join(dir, "userData", "models", D.MODEL.file), D.MODEL.bytes); assert.strictEqual(folder(app), path.join(dir, "userData", "models"), "a copy from before is used");
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });

  await t("depth AI in the tools: a ready depth field wins over the subject, is not stretched, keeps its edges; Brightness ignores it", () => {
    const S = require("../shared/depth.js"), src = paint(120, 80, (x) => grey(255 * (1 - x))), depth = Float32Array.from({ length: 9600 }, (_, i) => (i % 120 < 60 ? 0.3 : 0.6)), one = Object.assign({ depth, subject: new Float32Array(9600).fill(1) }, src);
    for (const source of ["smart", "layer"]) { const { D: F, used } = S.build(one, { depth: { source, smooth: 2, auto: true } }); assert.strictEqual(used, source); assert.ok(Math.abs(F[0] - 0.3) < 1e-6 && Math.abs(F[59] - 0.3) < 1e-6 && Math.abs(F[60] - 0.6) < 1e-6, source); }
    assert.ok(S.build(one, { depth: { source: "smart", smooth: 12 } }).D[59] > 0.35, "more Smooth still softens"); assert.ok(S.build(one, { depth: { source: "brightness", smooth: 0 } }).D[0] > 0.9); assert.strictEqual(S.build(one, { depth: { source: "smart", smooth: 0, invert: true } }).D[0], 1 - depth[0]);
  });

  await t("depth AI in the tools: each engine says when it needs depth, and uses it", async () => {
    const src = Object.assign(paint(160, 120, (x, y) => grey(255 * y)), {}), deep = Object.assign({ depth: Float32Array.from({ length: 19200 }, (_, i) => (i % 160) / 159) }, src);
    for (const [id, yes, no] of [["depthtone", {}, { depth: { source: "brightness" } }], ["ascii-lab", { map: { driver: "depth" }, depth: { source: "smart" } }, { map: { driver: "tone" }, depth: { source: "smart" } }], ["illusion-lab", { style: "stripes" }, { style: "drift" }], ["crt-phaser", { phase: { mode: "lidar" } }, { phase: { mode: "waveform" } }]]) {
      const E = require("../plugins/" + id + "/js/engine.js"), T = require("../plugins/" + id + "/js/state.js"), set = (p) => Object.assign(T.merge(T.DEFAULTS, p), { scale: 1, fullW: 160, fullH: 120 });
      assert.strictEqual(E.needsDepth(set(yes)), true, id); assert.strictEqual(E.needsDepth(set(no)), false, id);
      const look = async (s, p) => (await E.render(s, set(p))).layers.map((l) => Buffer.from(l.rgba || l.mask).toString("base64")).join(); assert.notStrictEqual(await look(deep, yes), await look(src, yes), id + " follows the depth"); assert.strictEqual(await look(deep, no), await look(src, no), id + " without depth is unchanged");
    }
  });
};
