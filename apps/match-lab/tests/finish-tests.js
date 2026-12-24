"use strict";
// Checks of everything around the colour engine: cuts, LUT, skin, sharpness, grain, drift limits, set files. No video, no window.
const assert = require("assert"), path = require("path"), M = require("../src/match.js"), F = require("../src/finish.js"), S = require("../src/set.js");
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const world = (n, w) => Array.from({ length: n }, () => ({ x: rnd() * w, y: rnd() * 180, r: 8 + rnd() * 34, c: [30 + rnd() * 190, 30 + rnd() * 190, 30 + rnd() * 190] }));
const A = world(70, 520), Bw = world(70, 520);
function frame(blobs, off, f, w, h) {
  w = w || 320; h = h || 180; const d = new Uint8Array(w * h * 4), k = w / 320;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let c = [90, 95, 100]; for (const b of blobs) if (Math.hypot(x / k + off - b.x, y / k - b.y) < b.r) c = b.c; const o = f ? f(c) : c, p = (y * w + x) * 4; for (let q = 0; q < 3; q++) d[p + q] = Math.max(0, Math.min(255, o[q])); d[p + 3] = 255; }
  return { w, h, data: d };
}
const diff = (a, b) => { let s = 0; for (let i = 0; i < a.data.length; i++) s += Math.abs(a.data[i] - b.data[i]); return s / (a.w * a.h * 3); };
const G = [0.92, 0.05, 0, 0.03, 0.02, 1.05, 0, -0.01, 0, 0.1, 0.8, 0.05];
let n = 0; const test = (name, fn) => { fn(); n++; console.log("ok", name); };

test("a cut inside a clip is found on the right frame; drift, a pan and a flash are not cuts", () => {
  const small = (f) => M.small(f, 48), tint = (t) => (c) => [c[0] * (1 + 0.3 * t), c[1], c[2] * (1 - 0.3 * t)];
  assert.deepStrictEqual(F.findCuts(Array.from({ length: 24 }, (_, i) => small(frame(i < 14 ? A : Bw, i * 2)))), [14]);
  assert.deepStrictEqual(F.findCuts(Array.from({ length: 20 }, (_, i) => small(frame(A, i * 3, tint(i / 19))))), []);
  assert.deepStrictEqual(F.findCuts(Array.from({ length: 20 }, (_, i) => small(frame(A, i * 2, i === 9 ? (c) => c.map((v) => v + 120) : null)))), []);
});
test("a cut keeps the two scenes apart: neither is pulled to the other", () => {
  const red = (c) => [c[0] * 1.1, c[1] * 0.9, c[2] * 0.8], an = S.analyse(Array.from({ length: 24 }, (_, i) => frame(i < 12 ? A : Bw, i, i < 12 ? null : red)));
  assert.deepStrictEqual(an.cuts, [12]); assert.strictEqual(an.shots.length, 2); assert(an.shots.every((s) => !s.drift), "no drift found");
});
test("key frames cover a shot from its first to its last frame", () => { for (const [a, b] of [[0, 3], [0, 48], [10, 131], [5, 900]]) { const k = F.keysFor(a, b, 40); assert.strictEqual(k[0], a); assert.strictEqual(k[k.length - 1], b - 1); assert(k.length <= 41 && k.every((v, i) => !i || v > k[i - 1]), k.join()); } });
test("a recipe that asks for nothing changes nothing and has no LUT effect", () => {
  const R = S.recipe({ grade: M.ID(), sharp: 0, shots: [] }, S.defaults(S.CLIP), S.defaults(S.SET), 1), f = frame(A, 0); assert(F.idle(R)); assert.strictEqual(diff(f, F.finish(f, R, 3)), 0);
  const l = F.cube(R, "x", 5).split("\n").filter((r) => /^[\d.]+ [\d.]+ [\d.]+$/.test(r)); assert.strictEqual(l.length, 125); assert.strictEqual(l[1], "0.250000 0.000000 0.000000");
});
test("the LUT gives the same picture as the app", () => {
  const R = S.recipe({ grade: G, sharp: 0, shots: [] }, { ...S.defaults(S.CLIP), warmth: 0.2, exposure: 0.3 }, S.defaults(S.SET), 1), rows = F.cube(R, "x", 33).split("\n").filter((r) => /^[\d.]+ [\d.]+ [\d.]+$/.test(r)).map((r) => r.split(" ").map(Number)), f = frame(A, 0), out = F.finish(f, R, 0); let worst = 0;
  for (let i = 0; i < f.data.length; i += 4 * 97) {
    const p = [0, 1, 2].map((c) => f.data[i + c] / 255 * 32), b = p.map((v) => Math.min(31, Math.floor(v))), t = p.map((v, c) => v - b[c]), o = [0, 0, 0];
    for (let q = 0; q < 8; q++) { const a = [q & 1, (q >> 1) & 1, q >> 2], w = a.reduce((s, v, c) => s * (v ? t[c] : 1 - t[c]), 1), r = rows[(b[2] + a[2]) * 1089 + (b[1] + a[1]) * 33 + b[0] + a[0]]; for (let c = 0; c < 3; c++) o[c] += w * r[c]; }
    for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(o[c] * 255 - out.data[i + c]));
  }
  assert(worst < 2, "worst " + worst);
});
test("strength 0 leaves the colours alone, 50% lands between", () => {
  const f = frame(A, 0), at = (m) => F.finish(f, S.recipe({ grade: G, sharp: 0, shots: [] }, { ...S.defaults(S.CLIP), match: m }, S.defaults(S.SET), 1), 0); assert.strictEqual(diff(f, at(0)), 0); const h = diff(f, at(0.5)), w = diff(f, at(1)); assert(h > w * 0.35 && h < w * 0.65, h + " " + w);
});
test("skin stays skin when it is protected; other colours do not care", () => {
  const green = [0.8, 0, 0, 0, 0, 1.12, 0, 0.03, 0, 0, 0.95, 0], o = [0, 0, 0], q = [0, 0, 0], run = (c, p, skin) => F.colour({ grade: green, skin: p })(...c, skin);
  for (const c of [[0.82, 0.62, 0.52], [0.55, 0.37, 0.28], [0.34, 0.22, 0.16]]) { assert(F.skin(...c) > 0.6, "seen as skin " + F.skin(...c)); run(c, 0, o); run(c, 1, q); const red = (v) => (v[0] - v[1]) / v[0]; assert(red(q) > red(o) + 0.1, red(o) + " " + red(q)); }
  for (const c of [[0.2, 0.4, 0.8], [0.3, 0.7, 0.3], [0.5, 0.5, 0.5]]) { assert(F.skin(...c) < 0.01); run(c, 0, o); run(c, 1, q); o.forEach((v, i) => assert(Math.abs(v - q[i]) < 1e-9)); }
});
test("shadows keep their own tint", () => { const o = [0, 0, 0]; F.colour({ grade: [1, 0, 0, 0, 0, 1, 0, 0.06, 0, 0, 1, 0] })(0.004, 0.004, 0.004, o); assert(Math.max(...o) - Math.min(...o) < 0.004, o.join()); });
test("a grade that would paint whites green is held back, a normal white balance is not", () => {
  const cast = (g) => { const p = M.apply(g, 0.9, 0.9, 0.9); return (Math.max(...p) - Math.min(...p)) / 0.9; }, wb = [1.06, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0.94, 0], wild = [0.7, 0, 0, 0, 0, 1.2, 0, 0, 0, 0, 0.8, 0];
  assert.strictEqual(M.calmTint(wb), wb); assert(cast(M.calmTint(wild)) < 0.225, cast(M.calmTint(wild))); const y = (g) => { const p = M.apply(g, 0.5, 0.5, 0.5); return 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]; }; assert(Math.abs(y(wild) - y(M.calmTint(wild))) < 1e-9, "same brightness");
});
test("a soft clip is sharpened and a sharp one softened towards the hero, at any size", () => {
  const f = frame(A, 0, null, 960, 540), blur = (s) => { const o = { w: f.w, h: f.h, data: f.data.slice() }; F.sharpen(o, s); return o; }, crisp = blur(-0.3), dull = blur(-0.75), a = F.sharpStats(crisp), b = F.sharpStats(dull), up = F.sharpFor([b], F.sharpness([a])), down = F.sharpFor([a], F.sharpness([b]));
  assert(up > 0.15 && down < -0.15, up + " " + down); assert.strictEqual(F.sharpFor([a], F.sharpness([a])), 0);
  const fixed = { ...dull, data: dull.data.slice() }; F.sharpen(fixed, up); const want = F.sharpness([a]), was = Math.abs(F.sharpness([b]) - want), now = Math.abs(F.sharpness([F.sharpStats(fixed)]) - want); assert(now < was * 0.4, was + " -> " + now);
  const big = frame(A, 0, null, 1280, 720); F.sharpen(big, -0.3); assert(Math.abs(F.sharpness([F.sharpStats(big)]) / want - 1) < 0.3, "size does not count much");
});
test("grain: same strength on every clip, different on every frame, none in pure black, repeatable", () => {
  const flat = (v) => ({ w: 256, h: 144, data: new Uint8ClampedArray(256 * 144 * 4).fill(v) }), sd = (f) => { let s = 0, q = 0, m = 0; for (let i = 0; i < f.data.length; i += 4) { s += f.data[i]; q += f.data[i] ** 2; m++; } return Math.sqrt(q / m - (s / m) ** 2); }, go = (v, i, s) => { const f = flat(v); F.grain(f, 0.5, 1.6, i, s); return f; };
  assert(Math.abs(sd(go(128, 1, 1)) - sd(go(128, 9, 5))) < 0.4); assert(diff(go(128, 1, 1), go(128, 2, 1)) > 2); assert(sd(go(0, 1, 1)) < sd(go(128, 1, 1)) * 0.3); assert.strictEqual(diff(go(128, 4, 2), go(128, 4, 2)), 0);
});
test("a whole set: wrong clips come closer, a matching one is left alone, a big change is only partly steadied", () => {
  const cold = (c) => [c[0] * 0.8, c[1] * 0.94, c[2] * 1.04 + 6], shot = (o, f) => Array.from({ length: 24 }, (_, i) => frame(A, o + i, f && ((c) => f(c, i / 23)))), an = (fr) => { const a = S.analyse(fr); a.sharp = [F.sharpStats(S.cropped(fr[12], a.box))]; return a; };
  const hero = S.heroLook(an(shot(20)), 5), set = S.defaults(S.SET), go = (fr) => { const a = an(fr), R = S.recipe(S.matchTo(a, hero), { ...S.defaults(S.CLIP), sharp: 0 }, set, 1); return { a, R }; };
  let q = go(shot(40, cold)), bad = frame(A, 40 + 12, cold), good = frame(A, 52); assert(diff(F.finish(bad, q.R, 12), good) < diff(bad, good) * 0.5, "closer"); assert(F.idle(go(shot(30)).R), "left alone");
  const warm = (c, t) => [c[0] * (1 + 0.16 * t), c[1], c[2] * (1 - 0.16 * t)]; q = go(shot(40, warm)); bad = frame(A, 63, (c) => warm(c, 1)); assert(q.a.shots[0].drift); assert(diff(F.finish(bad, q.R, 23), frame(A, 63)) < diff(bad, frame(A, 63)) * 0.5, "steadied");
  const dusk = (c, t) => c.map((v) => v * (1 - 0.6 * t)); q = go(shot(40, dusk)); assert(q.a.shots[0].big && M.driftSize(q.a.shots[0].keys, q.a.shots[0].drift) < 0.11);
});
test("bars are kept out of the sharpness check", () => { const f = frame(A, 0), c = S.cropped(f, [0, 0.1, 1, 0.9]); assert.deepStrictEqual([c.w, c.h], [320, 144]); assert.strictEqual(c.data[0], f.data[18 * 320 * 4]); assert.strictEqual(S.cropped(f, [0, 0, 1, 1]), f); });
test("set files: order, hero and dials come back; damaged values are put right", () => {
  const dir = path.resolve("/films/a"), st = { hero: { clip: 1, frame: 7 }, set: { grain: 0.2, size: 2 }, clips: ["x 1.mp4", "y.mov"].map((f, i) => ({ file: path.join(dir, "clips", f), dials: { ...S.defaults(S.CLIP), match: 0.5 + i / 10 } })) }, o = S.load(S.save(st, path.join(dir, "my.matchlab")));
  assert.deepStrictEqual(o.hero, st.hero); assert.deepStrictEqual(o.set, st.set); assert.deepStrictEqual(o.clips.map((c) => c.dials), st.clips.map((c) => c.dials)); const moved = path.resolve("/other/my.matchlab"); assert.strictEqual(S.locate(o.clips[0], moved, (p) => p === path.resolve("/other/clips/x 1.mp4")), path.resolve("/other/clips/x 1.mp4"));
  const b = S.load(JSON.stringify({ app: "Match Lab", v: 1, hero: { clip: 99, frame: -3 }, set: { grain: 9 }, clips: [{ path: "/a.mp4", dials: { match: "x", skin: -4 } }, null] })); assert.deepStrictEqual(b.hero, { clip: 0, frame: 0 }); assert.strictEqual(b.set.grain, 1); assert.strictEqual(b.clips.length, 1); assert.strictEqual(b.clips[0].dials.match, 1); assert.strictEqual(b.clips[0].dials.skin, 0);
  assert.throws(() => S.load("{}")); assert.throws(() => S.load("no"));
});
test("names: clips in natural order, safe file names", () => { assert.deepStrictEqual(S.byName(["/a/shot10.mp4", "/a/shot2.mp4", "/a/Shot1.mp4"]).map((f) => path.basename(f)), ["Shot1.mp4", "shot2.mp4", "shot10.mp4"]); assert.strictEqual(S.outName(2, "/a/night: market?.mp4"), "03 night- market-"); });
test("export: BT.709 picture data, and never a much lower data rate than the source", () => {
  const V = require("../src/video.js"), px = (r, g, b) => new Uint8ClampedArray(16).map((v, i) => [r, g, b, 255][i % 4]);
  assert.deepStrictEqual([...V.yuv709(px(255, 255, 255), 2, 2)], [235, 235, 235, 235, 128, 128]); assert.deepStrictEqual([...V.yuv709(px(0, 0, 0), 2, 2)], [16, 16, 16, 16, 128, 128]); assert.deepStrictEqual([...V.yuv709(px(255, 0, 0), 2, 2)], [63, 63, 63, 63, 102, 240]);
  const info = { w: 1920, h: 1080, fps: 24, bitrate: 20e6 }; assert(V.bitrateFor(info, info, "high") > 20e6); assert(V.bitrateFor({ ...info, bitrate: 1e6 }, info, "high") > 8e6); assert(V.bitrateFor(info, { w: 960, h: 540 }, "high") < 10e6); assert(V.bitrateFor(info, info, "medium") < V.bitrateFor(info, info, "best"));
});
console.log(n + " tests passed");
