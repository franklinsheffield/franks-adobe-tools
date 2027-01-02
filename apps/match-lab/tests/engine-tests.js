"use strict";
// Quick engine checks on made-up frames (no ffmpeg, no photos).
const assert = require("assert"), M = require("../src/match.js");
const W = 320, H = 180;
// blurry coloured blobs seen through a sliding window
let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const blobs = Array.from({ length: 60 }, () => ({ x: rnd() * 460, y: rnd() * H, r: 14 + rnd() * 40, c: [30 + rnd() * 190, 30 + rnd() * 190, 30 + rnd() * 190] }));
function frame(off, f) {
  const d = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let c = [90, 95, 100]; for (const b of blobs) if (Math.hypot(x + off - b.x, y - b.y) < b.r) c = b.c;
    const o = f ? f(c) : c, p = (y * W + x) * 4; for (let k = 0; k < 3; k++) d[p + k] = Math.max(0, Math.min(255, o[k])); d[p + 3] = 255;
  }
  return { w: W, h: H, data: d };
}
const diff = (a, b) => { let s = 0; for (let i = 0; i < a.data.length; i++) s += Math.abs(a.data[i] - b.data[i]); return s / (W * H * 3); };
const isId = (g) => g.every((v, i) => v === M.ID()[i]);
let n = 0; const test = (name, fn) => { fn(); n++; console.log("ok", name); };

test("chain applies the first grade, then the second", () => {
  const a = [1.1, 0, 0, 0.1, 0, 0.9, 0.1, 0, 0, 0, 1, 0], b = [0.5, 0.2, 0, 0, 0, 1, 0, 0.05, 0.1, 0, 1, 0], p = M.apply(b, ...M.apply(a, 0.3, 0.5, 0.7)), q = M.apply(M.chain(a, b), 0.3, 0.5, 0.7);
  p.forEach((v, i) => assert(Math.abs(v - q[i]) < 1e-12));
});
test("an identity grade changes nothing", () => assert.strictEqual(diff(frame(0), M.gradeFrame(frame(0), M.ID())), 0));
test("a steady panning shot is left alone", () => assert(M.findDrift([0, 6, 12, 18, 24].map((o) => M.small(frame(o)))).every(isId)));
test("drift in a panning shot is undone", () => {
  const warm = (t) => (c) => [c[0] * (1 + 0.18 * t), c[1], c[2] * (1 - 0.18 * t)], ts = [0, 0.25, 0.5, 0.75, 1], bad = ts.map((t, i) => frame(i * 6, warm(t))), g = M.findDrift(bad.map((f) => M.small(f)));
  const before = diff(bad[4], frame(24)), after = diff(M.gradeFrame(bad[4], g[4]), frame(24)); assert(after < before * 0.4, `${before} -> ${after}`);
});
test("a clip that already matches is left alone", () => assert(isId(M.matchPalette(M.palette([M.small(frame(10))]), M.palette([M.small(frame(0))])))));
test("a wrong grade is mostly undone from a different view", () => {
  const f = (c) => [c[0] * 0.75 + 12, c[1] * 0.8 + 6, c[2] * 0.95], bad = frame(40, f), g = M.matchPalette(M.palette([M.small(bad)]), M.palette([M.small(frame(0))]));
  const before = diff(bad, frame(40)), after = diff(M.gradeFrame(bad, g), frame(40)); assert(after < before * 0.5, `${before} -> ${after}`);
});
test("black bars are cut off", () => {
  const f = frame(0); for (let y = 0; y < H; y++) if (y < 24 || y >= H - 24) f.data.fill(0, y * W * 4, (y + 1) * W * 4);
  const t = M.trimBars([M.small(f)])[0]; assert(t.h <= 66 && t.h >= 62 && t.w === 160, `${t.w}x${t.h}`); assert.strictEqual(M.trimBars([M.small(frame(0))])[0].h, 90);
});
test("results repeat", () => { const p = () => JSON.stringify(M.palette([M.small(frame(3))])); assert.strictEqual(p(), p()); });
console.log(n + " tests passed");
