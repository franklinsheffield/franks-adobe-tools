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
  assert.strictEqual(M.LOOKS.length, 28);
  for (const look of M.LOOKS) {
    const layers = M.lookLayers(look, N, cuts);
    const m = M.createMosher({ layers, seed: 3 });
    const swap = S.clip(N, 0);
    clip.forEach((f, i) => { const o = m.step(f, i, look.needsSwap ? { swapA: M.analyse(swap[i]), swapPrevA: M.analyse(swap[Math.max(0, i - 1)]) } : null); assert.strictEqual(o.data.length, f.data.length); });
  }
});

// ---------- 2.3 ----------
const { CONTROLS, MASK, MASK_CONTROLS } = require("../src/controls.js"), V = require("../src/vary.js"), px3 = (f, x, y) => [...f.data.subarray((y * f.w + x) * 4, (y * f.w + x) * 4 + 3)];
const TOP = Object.keys(M.EFFECTS).filter((k) => !M.MOTION_FX.has(k)), NEW = ["echo", "stutter", "tunnel", "smear", "slit", "mirror", "bend", "split", "crush", "acid", "snow"];
test("2.3 every new effect changes the picture, repeats exactly, keeps alpha and the source frames", () => {
  const before = clip.map(hash).join();
  for (const fx of NEW) { const L = [{ fx, in: 2, out: N }], a = render(clip, L), b = render(clip, L); assert(a.some((o, i) => diff(o, clip[i]) > 0.5), fx); assert.strictEqual(a.map(hash).join(), b.map(hash).join(), fx); assert.strictEqual(hash(a[1]), hash(clip[1]), fx + " before its start"); for (let i = 3; i < a[10].data.length; i += 4) assert.strictEqual(a[10].data[i], 255, fx + " alpha"); }
  assert.strictEqual(clip.map(hash).join(), before, "source frames untouched");
});
test("2.3 slit scan shows the right moment in every strip, mirror reflects, stutter holds, crush counts colours", () => {
  const D = 8, out = render(clip, [{ fx: "slit", in: 0, out: N, params: { depth: D } }]), W = clip[0].w;
  for (let k = 0; k < D; k++) { const x = Math.floor((k + 0.5) * W / D); assert.deepStrictEqual(px3(out[10], x, 40), px3(clip[10 - k], x, 40), "strip " + k); }
  const m = render(clip, [{ fx: "mirror", in: 0, out: N, params: { shape: "four" } }])[5]; for (const [x, y] of [[3, 4], [70, 30]]) for (const [a, b] of [[W - 1 - x, y], [x, m.h - 1 - y]]) assert.deepStrictEqual(px3(m, x, y), px3(m, a, b));
  const st = render(clip, [{ fx: "stutter", in: 0, out: N, params: { amount: 1, hold: 4 } }]); for (let i = 0; i < N; i++) assert.strictEqual(hash(st[i]), hash(clip[i - i % 4]), "frame " + i);
  const c = new Set(render(clip, [{ fx: "crush", in: 0, out: N, params: { levels: 2 } }])[5].data); assert([...c].every((v) => v === 0 || v === 255));
});
test("2.3 dial keyframes: straight, smooth and jump; opacity and mask dials too", () => {
  const k = [[0, 0], [10, 1]]; assert.deepStrictEqual([M.valueAt(k, 2.5), M.valueAt(k, 2.5, "smooth"), M.valueAt(k, 9, "hold"), M.valueAt(k, 10, "hold")], [0.25, 0.15625, 0, 1]);
  const L = { fx: "split", in: 0, out: N, dials: { angle: [[0, 0], [20, 90]], opacity: [[0, 1], [20, 0]], "mask.size": [[0, 0.1], [20, 0.5]] }, mask: { kind: "centre" } }, s = M.settingsAt(L, 10, 1);
  assert.deepStrictEqual([s.P.angle, s.opacity, +s.mask.size.toFixed(6), L.mask.size], [45, 0.5, 0.3, undefined]);
  const out = render(clip, [L]); assert.strictEqual(hash(out[20]), hash(clip[20]), "opacity 0 leaves the frame alone"); assert(diff(out[1], clip[1]) > 0);
});
test("2.3 blending: known values, opacity, and a blended melt keeps its own pixels moving", () => {
  const one = (v) => ({ w: 1, h: 1, data: Uint8Array.from([v, v, v, 255]) }), mix = (m, o) => M.blendLayer(one(100), one(200), m, o == null ? 1 : o, null).data[0];
  assert.deepStrictEqual(["normal", "lighten", "darken", "add", "difference", "multiply", "subtract"].map((m) => mix(m)), [100, 200, 100, 255, 100, 78, 100]); assert.strictEqual(mix("normal", 0.5), 150);
  const L = { fx: "melt", in: CUT, out: N }, plain = render(clip, [L]), d = render(clip, [{ ...L, blend: "difference" }]);
  for (const i of [CUT + 1, N - 2]) for (const [x, y] of [[20, 20], [90, 50]]) assert.deepStrictEqual(px3(d[i], x, y), px3(plain[i], x, y).map((v, c) => Math.abs(v - px3(clip[i], x, y)[c])));
});
test("2.3 mute, solo, order, and effects on top do not build up in the mosh", () => {
  const a = { fx: "tear", in: 0, out: N }, b = { fx: "mirror", in: 0, out: N }, H = (L) => render(clip, L).map(hash).join();
  assert.strictEqual(H([a, { ...b, mute: true }]), H([a])); assert.strictEqual(H([a, { ...b, solo: true }]), H([b])); assert.notStrictEqual(H([a, b]), H([b, a]));
  const melt = { fx: "melt", in: CUT, out: N }, bend = { fx: "bend", in: 0, out: N, params: { amount: 0.4 } }, m = render(clip, [melt]), on = render(clip, [melt, bend]), fed = render(clip, [melt, { ...bend, feeds: true }]);
  const alone = M.createMosher({ layers: [bend], seed: 1 }), want = m.map((f, i) => alone.step(f, i)); assert.strictEqual(hash(on[N - 1]), hash(want[N - 1]), "bend lies on top of the plain melt"); assert.notStrictEqual(hash(fed[N - 1]), hash(on[N - 1]));
});
test("2.3 motion, push and refresh", () => {
  const still = Array.from({ length: 10 }, () => clip[0]), go = render(still, [{ fx: "drift", in: 0, out: 10, params: { amount: 1, residual: 0, flow: 0.625, heading: 0 } }]);
  const x = 60; assert.deepStrictEqual(px3(go[3], x, 48), px3(clip[0], x - 6, 48).map((v) => v), "0 degrees moves right, 2 px a frame at this size");
  const r = render(clip, [{ fx: "melt", in: CUT, out: N, params: { refresh: 4 } }]); assert.strictEqual(hash(r[CUT + 4]), hash(clip[CUT + 4])); assert.notStrictEqual(hash(r[CUT + 5]), hash(clip[CUT + 5]));
});
test("2.4 a slow push really moves, without blur: 0.3 pixels a frame is 9 pixels after 30", () => {
  const still = Array.from({ length: 31 }, () => clip[0]), go = render(still, [{ fx: "drift", in: 0, out: 31, params: { amount: 1, residual: 0, flow: 0.3 / (160 * 0.02), heading: 0 } }]), last = go[30], W = last.w;
  const off = (dx) => { let s = 0; for (let y = 20; y < 76; y++) for (let x = 20; x < 140; x++) s += Math.abs(last.data[(y * W + x) * 4] - clip[0].data[(y * W + x - dx) * 4]); return s; };
  const best = [...Array(16).keys()].sort((a, b) => off(a) - off(b))[0]; assert(best >= 8 && best <= 10, "moved " + best); assert.strictEqual(off(best), 0, "every pixel is an original one");
});
test("2.4 pull and twist turn around the middle; at rest nothing changes", () => {
  const f = M.zeroField({ w: 160, h: 96 }, 16); assert.strictEqual(M.steer(f, { gain: 1, flow: 0, pull: 0, twist: 0 }, 160, 96), f);
  const at = (fd, x, y) => { const k = Math.floor(y / 16) * fd.bw + Math.floor(x / 16); return [fd.mx[k], fd.my[k]]; };
  const out = M.steer(f, { pull: 1 }, 160, 96); assert(at(out, 150, 90)[0] < -1 && at(out, 150, 90)[1] < -1 && at(out, 5, 5)[0] > 1, "pixels come from nearer the middle: the picture grows");
  const tw = M.steer(f, { twist: 5 }, 160, 96); assert(at(tw, 150, 48)[1] < -3 && at(tw, 5, 48)[1] > 3, "right side comes from above: clockwise");
});
test("2.4 motion smaller than an analysis pixel is found; a still picture stays still", () => {
  const big = (dx) => { const w = 1280, h = 320, d = new Uint8Array(w * h * 4).fill(255); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = 128 + 60 * Math.sin((x - dx) / 23) + 50 * Math.sin(y / 17 + (x - dx) / 41); d.fill(v, (y * w + x) * 4, (y * w + x) * 4 + 3); } return { w, h, data: d }; };
  const a = M.analyse(big(0)), b = M.analyse(big(2)), f = M.motion(a, b, 32), mid = [...f.mx].sort((x, y) => x - y)[f.mx.length >> 1]; assert(mid < -0.9 && mid > -3.1, "2 pixels of a 4 pixel step: " + mid); assert(M.motion(a, a, 32).mx.every((v) => v === 0));
});
test("2.4 key curves start slow or end slow; seamless loop joins the last picture to the first", () => {
  const k = [[0, 0], [10, 1]]; assert(M.valueAt(k, 3, "in") < 0.05 && M.valueAt(k, 3, "out") > 0.6); for (const c of Object.keys(M.CURVES)) assert.deepStrictEqual([M.valueAt(k, 0, c), M.valueAt(k, 10, c)], [0, 1]);
  const { leadFor, looper } = require("../src/loop.js"); assert.deepStrictEqual([leadFor(0, 24, 99, 9, 9), leadFor(1, 24, 99, 9, 9), leadFor(5, 24, 30, 9, 9), leadFor(5, 60, 9999, 3840, 2160)], [0, 24, 10, 12]);
  const n = 30, L = 8, one = (v) => ({ w: 1, h: 1, data: Uint8Array.from([v, v, v, 255]) }), r = looper(n, L), out = []; for (let i = 0; i < n; i++) { const f = r.push(one(i * 8), i); if (f) out.push(f.data[0]); }
  assert.strictEqual(out.length, r.count); assert.strictEqual(out[0], L * 8); assert(Math.abs(out[out.length - 1] - (L - 1) * 8) < 12, "ends where the first picture begins: " + out.slice(-3));
});
test("2.3 new masks stay in 0..1 and really split the picture; the colour mask finds the orange disc", () => {
  for (const kind of Object.keys(M.MASKS).filter((k) => k !== "none" && k !== "map" && k !== "moving")) { const m = M.maskFor({ kind }, clip[2]); let lo = 9, hi = -9; for (const v of m) { lo = Math.min(lo, v); hi = Math.max(hi, v); } assert(lo >= 0 && hi <= 1 && hi - lo > 0.5, kind + " " + lo + ".." + hi); assert(MASK[kind].every((k) => MASK_CONTROLS[k])); }
  const m = M.maskFor({ kind: "colour", hue: 0.08, size: 0.1 }, clip[2]); assert(m[48 * 160 + 26] > 0.95 && m[48 * 160 + 120] < 0.05);
});
test("2.3 surprise and variations: repeatable, different, inside every dial, clip length kept", () => {
  const seen = new Set();
  for (let s = 1; s <= 60; s++) { const L = V.surprise(200, [50, 120], s, 100, {}); assert.deepStrictEqual(L, V.surprise(200, [50, 120], s, 100, {})); assert(L.length >= 1 && L.length <= 6, L.length + " layers"); seen.add(JSON.stringify(L)); assert(!L.some((l) => l.fx === "swap"));
    for (const l of [...L, ...V.vary(L, s, 100)]) { assert(l.in >= 0 && l.out <= 200 && l.in < l.out); for (const [k, v] of Object.entries(l.params)) { const c = CONTROLS[k]; assert(c.kind === "num" ? v >= c.min && v <= c.max : c.kind === "on" ? typeof v === "boolean" : c.options[v], l.fx + "." + k + " " + v); } } }
  assert.strictEqual(seen.size, 60);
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
