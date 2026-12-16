"use strict";
// Mosh Lab engine tests (node tests/engine-tests.js). Also writes tests/out/engine-sheet.png: every look on the synth clip.
const assert = require("assert"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const M = require("../src/mosh.js"), S = require("./synth.js");
const PNG = require("../../../shared/png.js");
let pass = 0; const fails = [];
function test(name, fn) { try { fn(); pass++; console.log("ok   " + name); } catch (e) { fails.push(name); console.log("FAIL " + name + "\n     " + e.message); } }
const hash = (f) => crypto.createHash("md5").update(f.data).digest("hex");
const diff = (a, b) => { let s = 0; for (let i = 0; i < a.data.length; i += 4) for (let c = 0; c < 3; c++) s += Math.abs(a.data[i + c] - b.data[i + c]); return s / (a.w * a.h * 3); };
function render(frames, layers, seed) { const m = M.createMosher({ layers, seed: seed || 1 }); return frames.map((f, i) => m.step(f, i)); }

const N = 24, CUT = 12, clip = S.clip(N, CUT);

test("motion estimate finds a known shift", () => {
  const f = S.clip(3, 99)[0], g = S.frame(f.w, f.h, (x, y) => { const j = (y * f.w + Math.max(0, x - 4)) * 4; return [f.data[j], f.data[j + 1], f.data[j + 2]]; });
  const fd = M.motion(M.analyse(f), M.analyse(g), 16);
  // g(x) = f(x - 4)  ->  mv x should be about -4 in the middle blocks
  const mid = fd.mx[Math.floor(fd.bh / 2) * fd.bw + Math.floor(fd.bw / 2)];
  assert(Math.abs(mid + 4) <= 1.5, "mid vector " + mid);
});
test("cut detector finds the cut", () => {
  const cuts = M.findCuts(clip.map(M.analyse));
  assert.deepStrictEqual(cuts, [CUT]);
});
test("no layers = frames pass through untouched", () => {
  render(clip, []).forEach((o, i) => assert.strictEqual(hash(o), hash(clip[i])));
});
test("outside a range the real frame passes through", () => {
  const out = render(clip, [{ fx: "melt", in: CUT, out: CUT + 4 }]);
  for (const i of [0, 5, CUT - 1, CUT + 4, N - 1]) assert.strictEqual(hash(out[i]), hash(clip[i]), "frame " + i);
});
test("melt holds the old shot at the cut and keeps it after", () => {
  const out = render(clip, [{ fx: "melt", in: CUT, out: N, params: { residual: 0 } }]);
  assert(diff(out[CUT], clip[CUT - 1]) < 1, "cut frame should equal last old frame");
  const later = out[CUT + 6];
  assert(diff(later, clip[CUT - 1]) < diff(later, clip[CUT + 6]), "moshed frame should look more like the old shot than the new one");
});
test("melt moves pixels with the new shot's motion", () => {
  const out = render(clip, [{ fx: "melt", in: CUT, out: N, params: { residual: 0 } }]);
  assert(diff(out[CUT + 5], out[CUT]) > 2, "picture should change while moshing");
});
test("bloom keeps pouring in one direction", () => {
  const out = render(clip, [{ fx: "bloom", in: 4, out: CUT }]);
  assert(diff(out[10], clip[10]) > 2);
});
test("drift / rot / tear / sort change the picture", () => {
  for (const fx of ["drift", "rot", "tear", "sort"]) {
    const out = render(clip, [{ fx, in: 0, out: N, params: fx === "rot" ? { amount: 0.8 } : fx === "tear" ? { amount: 0.9 } : {} }]);
    assert(diff(out[CUT - 2], clip[CUT - 2]) > 0.5, fx);
  }
});
test("renders are deterministic and seed-dependent", () => {
  const L = [{ fx: "melt", in: CUT, out: N }, { fx: "rot", in: 0, out: N }, { fx: "tear", in: 0, out: N }];
  const a = render(clip, L, 5).map(hash).join(), b = render(clip, L, 5).map(hash).join(), c = render(clip, L, 6).map(hash).join();
  assert.strictEqual(a, b); assert.notStrictEqual(a, c);
});
test("2.0 keyframes: envelope interpolates and a zero key leaves the real frame", () => {
  assert.strictEqual(M.envelope(null, 5), 1);
  assert.strictEqual(M.envelope([[10, 0], [20, 1]], 15), 0.5);
  assert.strictEqual(M.envelope([[20, 1], [10, 0]], 0), 0);
  const out = render(clip, [{ fx: "melt", in: CUT, out: N, keys: [[CUT, 0], [N, 0]] }]);
  for (const i of [CUT, CUT + 3, N - 1]) assert(diff(out[i], clip[i]) < 0.5, "frame " + i + " should be untouched");
  const half = render(clip, [{ fx: "rot", in: 0, out: N, params: { amount: 1 }, keys: [[0, 0.3]] }]);
  const full = render(clip, [{ fx: "rot", in: 0, out: N, params: { amount: 1 } }]);
  assert(diff(half[8], clip[8]) < diff(full[8], clip[8]), "lower key = less glitch");
});
test("2.0 mosh masks: centre mask keeps the edges clean, invert keeps the centre clean", () => {
  const L = (mask) => [{ fx: "melt", in: CUT, out: N, params: { residual: 0 }, mask }];
  const c = render(clip, L({ kind: "centre", size: 0.2, soft: 0.05 })), e = render(clip, L({ kind: "centre", size: 0.2, soft: 0.05, invert: true }));
  const i = CUT + 4, f = clip[i], px = (fr, x, y) => { const j = (y * fr.w + x) * 4; return [fr.data[j], fr.data[j + 1], fr.data[j + 2]]; };
  assert.deepStrictEqual(px(c[i], 1, 1), px(f, 1, 1), "corner untouched with centre mask");
  const cx = f.w >> 1, cy = f.h >> 1;
  assert.deepStrictEqual(px(e[i], cx, cy), px(f, cx, cy), "centre untouched with inverted mask");
  const m = M.maskFor({ kind: "map", picture: { w: 2, h: 1, data: Float32Array.from([0, 1]) } }, f);
  assert.strictEqual(m[0], 0); assert.strictEqual(m[f.w - 1], 1);
  assert.strictEqual(M.maskFor({ kind: "none" }, f), null);
});
test("2.0 follow the beat: keys jump on loud frames and fall back", () => {
  const level = new Float32Array(40); level[10] = 1; level[30] = 1;
  const keys = M.beatKeys(level, 0, 40);
  assert.strictEqual(keys.length, 40);
  const v = (i) => keys[i][1];
  assert(v(10) > 0.9 && v(30) > 0.9, "beats hit full strength");
  assert(v(9) < 0.2 && v(20) < v(12), "quiet between beats");
});
test("seeking restarts clean (no stale motion)", () => {
  const m = M.createMosher({ layers: [{ fx: "melt", in: 0, out: N }], seed: 1 });
  m.step(clip[0], 0); m.step(clip[1], 1);
  assert.strictEqual(hash(m.step(clip[15], 15)), hash(clip[15]));
});
test("every look builds layers and renders", () => {
  const cuts = M.findCuts(clip.map(M.analyse));
  assert.strictEqual(M.LOOKS.length, 16);
  for (const look of M.LOOKS) {
    const layers = M.lookLayers(look, N, cuts);
    const m = M.createMosher({ layers, seed: 3 });
    const swap = S.clip(N, 0);
    clip.forEach((f, i) => { const o = m.step(f, i, look.needsSwap ? { swapA: M.analyse(swap[i]), swapPrevA: M.analyse(swap[Math.max(0, i - 1)]) } : null); assert.strictEqual(o.data.length, f.data.length); });
  }
});

// contact sheet: rows = looks, columns = frames 8..22 step 2
(function sheet() {
  const cuts = M.findCuts(clip.map(M.analyse)), cols = [8, 10, 12, 14, 16, 18, 20, 22], fw = clip[0].w, fh = clip[0].h, pad = 2;
  const rows = [{ name: "source", frames: clip }].concat(M.LOOKS.map((look) => {
    const m = M.createMosher({ layers: M.lookLayers(look, N, cuts), seed: 3 }), swap = S.clip(N, 0);
    return { name: look.name, frames: clip.map((f, i) => m.step(f, i, look.needsSwap ? { swapA: M.analyse(swap[i]), swapPrevA: M.analyse(swap[Math.max(0, i - 1)]) } : null)) };
  }));
  const W = cols.length * (fw + pad) + pad, H = rows.length * (fh + pad) + pad, d = new Uint8Array(W * H * 3);
  rows.forEach((r, ry) => cols.forEach((c, cx) => {
    const f = r.frames[c], ox = pad + cx * (fw + pad), oy = pad + ry * (fh + pad);
    for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) { const i = (y * fw + x) * 4, o = ((oy + y) * W + ox + x) * 3; d[o] = f.data[i]; d[o + 1] = f.data[i + 1]; d[o + 2] = f.data[i + 2]; }
  }));
  fs.mkdirSync(path.join(__dirname, "out"), { recursive: true });
  fs.writeFileSync(path.join(__dirname, "out", "engine-sheet.png"), Buffer.from(PNG.encodePNG(d, W, H, 3)));
})();

console.log("\n" + pass + " passed, " + fails.length + " failed");
if (fails.length) process.exit(1);
