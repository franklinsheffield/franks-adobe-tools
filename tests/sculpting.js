"use strict";
// Pixel Scape sculpting tests: the shared brush picker (brush.js), then the sculpting engine (sculpt.js).
const path = require("path"), assert = require("assert");
const J = path.resolve(__dirname, "../plugins/worlds-brew/js");

module.exports = async function (t) {
  const B = require(J + "/brush.js"), M = require(J + "/models.js"), { hash2 } = require(J + "/noise.js");
  const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, (msg || "") + " " + a + " vs " + b);
  const rnd = ((n) => () => hash2(n++, 77))(1), gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

  await t("Brush picker: ray hits, nearest place, triangles and points in the ball agree with checking every triangle", () => {
    const m = M.SAMPLES.rock, P = B.createPicker(m), nt = m.f.length / 3, w = [0, 0, 0, 0]; let hits = 0;
    const at = (tri, b) => [0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + m.v[m.f[tri * 3 + c] * 3 + k] * b[c], 0));
    for (let i = 0; i < 150; i++) {
      const o = [rnd() * 6 - 3, rnd() * 6 - 3, rnd() * 6 - 3], to = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5], d = to.map((x, k) => x - o[k]), h = P.hit(o, d);
      let best = Infinity;
      for (let q = 0; q < nt; q++) { const one = B.createPicker({ v: m.v, f: m.f.slice(q * 3, q * 3 + 3) }).hit(o, d); if (one && one.t < best) best = one.t; }
      if (h) { hits++; near(h.t, best, 1e-6, "nearest hit"); assert.ok(gap(at(h.tri, h.bary), h.point) < 1e-5, "weights give the hit point"); near(Math.hypot(...h.normal), 1, 1e-9); } else assert.strictEqual(best, Infinity);
      const p = o.map((x) => x / 2.5), r = 0.1 + rnd() * 0.6, dist = Array.from({ length: nt }, (_, q) => Math.sqrt(B.closest(m.v, m.f[q * 3] * 3, m.f[q * 3 + 1] * 3, m.f[q * 3 + 2] * 3, p[0], p[1], p[2], w)));
      near(P.nearest(p).dist, Math.min(...dist), 1e-6, "nearest place");
      assert.deepStrictEqual(Array.from(P.trisNear(p, r)).sort((a, b) => a - b), dist.map((x, q) => (x <= r ? q : -1)).filter((q) => q >= 0));
      const want = [...new Set(m.f)].filter((a) => gap(p, [m.v[a * 3], m.v[a * 3 + 1], m.v[a * 3 + 2]]) <= r).sort((a, b) => a - b);
      assert.deepStrictEqual(Array.from(P.pointsNear(p, r)).sort((a, b) => a - b), want);
    }
    assert.ok(hits > 100, hits + " hits");
  });
  await t("Brush picker: refit follows moved points; empty models and misses return null", () => {
    const m = { v: Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0, 5, 0, 0, 6, 0, 0, 5, 1, 0]), f: Uint32Array.from([0, 1, 2, 3, 4, 5]) }, P = B.createPicker(m);
    near(P.hit([0.2, 0.2, 9], [0, 0, -1]).t, 9, 1e-9); m.v[2] = m.v[5] = m.v[8] = 3; P.refit([0]); near(P.hit([0.2, 0.2, 9], [0, 0, -1]).t, 6, 1e-6); near(P.hit([0.2, 0.2, 9], [0, 0, -3]).t, 2, 1e-6, "t counts in the ray's own length");
    assert.strictEqual(P.hit([3, 3, 9], [0, 0, -1]), null); assert.strictEqual(P.nearest([0, 0, 9], 2), null);
    const none = B.createPicker({ v: new Float32Array(0), f: new Uint32Array(0) }); assert.strictEqual(none.hit([0, 0, 1], [0, 0, -1]), null); assert.strictEqual(none.trisNear([0, 0, 0], 9).length, 0);
  });
  await t("Brush falloff and strokes: 1 to 0, hardness widens it; dabs are evenly spaced, carry pressure and skip the air between parts", () => {
    assert.deepStrictEqual([B.falloff(0), B.falloff(1), B.falloff(0.8, 1), B.falloff(1, 1)], [1, 0, 1, 0]); assert.ok(B.falloff(0.5, 0.6) === 1 && B.falloff(0.5, 0) < 1 && B.falloff(0.7, 0.2) > B.falloff(0.8, 0.2));
    // two flat plates with a gap between them
    const plate = (x) => [x, 0, 0, x + 2, 0, 0, x + 2, 2, 0, x, 2, 0], P = B.createPicker({ v: Float32Array.from(plate(-3).concat(plate(1))), f: Uint32Array.from([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]) }), D = [];
    const S = B.createStroke(P, { radius: 0.4, spacing: 0.25 }, (d) => D.push(d)), ray = (x, pressure) => ({ origin: [x, 1, 5], dir: [0, 0, -1], pressure });
    S.move(ray(-2.5, 0)); S.move(ray(2.5, 1)); const x = D.map((d) => d.point[0]);
    assert.ok(D[0].first && !D[1].first); assert.ok(x.every((q) => Math.abs(q) >= 1 - 1e-6), "no dab in the gap");
    const left = x.filter((q) => q < 0), right = x.filter((q) => q > 0); assert.ok(left.length >= 14 && right.length >= 14, left.length + " + " + right.length);
    for (const L of [left, right]) for (let i = 2; i < L.length; i++) near(L[i] - L[i - 1], 0.1, 0.03, "spacing");
    assert.ok(D[0].pressure === 0 && D[D.length - 1].pressure > 0.95 && D.every((d, i) => !i || d.pressure >= D[i - 1].pressure));
  });
};
