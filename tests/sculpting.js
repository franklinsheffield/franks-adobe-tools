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

  const S = require(J + "/sculpt.js"), SC = require(J + "/scene.js");
  // edges with one triangle (open) or more than two (bad), and the volume inside
  const report = (v, f) => { const N = v.length / 3, E = new Map(); let vol = 0, open = 0, bad = 0;
    for (let q = 0; q < f.length; q += 3) { for (let k = 0; k < 3; k++) { const a = f[q + k], b = f[q + (k + 1) % 3]; E.set(a * N + b, (E.get(a * N + b) || 0) + 1); } const [a, b, c] = [f[q] * 3, f[q + 1] * 3, f[q + 2] * 3]; vol += (v[a] * (v[b + 1] * v[c + 2] - v[b + 2] * v[c + 1]) + v[a + 1] * (v[b + 2] * v[c] - v[b] * v[c + 2]) + v[a + 2] * (v[b] * v[c + 1] - v[b + 1] * v[c])) / 6; }
    for (const [q, c] of E) { const r = E.get(q % N * N + Math.floor(q / N)) || 0; if (!r) open++; else if (c > 1 || r > 1) bad++; } return { open, bad, vol }; };
  const from = (x, y, pressure) => ({ origin: [x, y, 5], dir: [0, 0, -1], pressure }), V = [0, 0, -1];
  const stroke = (s, use, x0 = -0.2, y0 = 0.1, x1 = 0.25, y1 = 0.15) => { const ok = s.begin(from(x0, y0), V, use); for (let i = 1; i <= 6; i++) s.move(from(x0 + (x1 - x0) * i / 6, y0 + (y1 - y0) * i / 6)); s.end(); return ok; };
  const ball = () => S.createSculpt(S.shape("sphere")), front = (s, x, y) => s.hover(from(x, y)).point[2];

  await t("Sculpting: starting shapes are closed and the right size; coarse models get more triangles without changing shape; terrains and lights are left out", () => {
    for (const [type, want] of [["sphere", 4 * Math.PI / 3], ["cube", 8], ["cylinder", 2 * Math.PI], ["cone", 2 * Math.PI / 3], ["torus", 2 * Math.PI * Math.PI * 0.72 * 0.28 * 0.28]]) { const s = S.createSculpt(S.fromObject(SC.obj(type, 0, 0, 0, 1, "Matte"))), r = report(s.v, s.f); assert.ok(r.open === 0 && r.bad === 0 && Math.abs(r.vol / want - 1) < 0.01, type + " " + JSON.stringify(r)); }
    const rock = M.SAMPLES.rock, s = S.createSculpt(rock); assert.ok(s.tris > rock.tris * 4); near(report(s.v, s.f).vol, report(rock.v, rock.f).vol, 1e-4, "same shape"); assert.strictEqual(report(s.v, s.f).open, 0);
    assert.ok(!S.canSculpt(SC.obj("terrain", 0, 0, 0, 1, "Matte")) && !S.canSculpt(SC.light(0, 1, 0)) && S.canSculpt(SC.meshObj(rock, 0, 0, 1, "Stone")));
  });
  await t("Sculpting: every brush does its job, only under the brush, and undo / redo are exact", () => {
    for (const [brush] of S.BRUSHES) {
      const s = ball().set({ brush, size: 0.3, strength: 0.7 }); if (brush === "smooth" || brush === "flatten" || brush === "chip") { s.set({ brush: "rough" }); stroke(s); s.set({ brush }); }
      const v0 = s.v.slice(), m0 = s.mask && s.mask.slice(), vol = report(s.v, s.f).vol, z0 = front(s, 0, 0.12); assert.ok(stroke(s), brush + " hits the ball"); const v1 = s.v.slice(), z1 = front(s, 0, 0.12), d = report(s.v, s.f).vol - vol;
      let far = 0, moved = 0; for (let i = 0; i < v0.length; i += 3) { const c = gap(v0.subarray(i, i + 3), v1.subarray(i, i + 3)); if (c > 0) moved++; if (v0[i + 2] < 0 && c > 0) far++; assert.ok(Number.isFinite(c)); }
      if (brush === "mask") { assert.strictEqual(moved, 0); assert.ok(Math.max(...s.mask) > 0.5); } else { assert.ok(moved > 20, brush + " moved " + moved); assert.strictEqual(far, 0, brush + " left the far side alone"); }
      if (brush === "draw" || brush === "clay" || brush === "inflate") assert.ok(z1 > z0 + 0.01 && d > 0, brush + " builds up"); if (brush === "carve" || brush === "chip") assert.ok(d < 0, brush + " cuts in");
      assert.ok(s.undo()); assert.deepStrictEqual(s.v, v0, brush + ": undo"); if (brush === "mask") assert.ok(!m0 && s.mask.every((x) => x === 0)); assert.ok(s.redo()); assert.deepStrictEqual(s.v, v1, brush + ": redo");
    }
    const s = ball().set({ brush: "draw" }), z = front(s, 0, 0.12); stroke(s, { invert: true }); assert.ok(front(s, 0, 0.12) < z - 0.01, "inverted, Draw presses in"); assert.ok(!s.begin(from(3, 3), V), "a miss starts nothing"); assert.ok(!s.end());
  });
  await t("Sculpting: Smooth evens out grain, Chip leaves a flat facet, Hook pulls a limb to the cursor", () => {
    const bumps = (s) => { let q = 0, c = 0; for (let x = -0.15; x <= 0.2; x += 0.02) { const h = s.hover(from(x, 0.12)); q += Math.abs(Math.hypot(...h.point) - 1); c++; } return q / c; };
    const a = ball().set({ brush: "rough", strength: 1, size: 0.3 }); a.addDetail(true); stroke(a); const b0 = bumps(a); a.set({ brush: "smooth" }); for (let i = 0; i < 6; i++) stroke(a); assert.ok(bumps(a) < b0 * 0.7, "smoother: " + bumps(a) + " from " + b0);
    const c = ball().set({ brush: "chip", size: 0.4, strength: 0.6 }); c.addDetail(true); c.begin(from(0, 0), V); c.end(); const N = [[0, 0], [0.08, 0], [0, 0.08], [-0.08, 0], [0, -0.08]].map(([x, y]) => c.hover(from(x, y)).normal); for (const n of N) assert.ok(n[0] * N[0][0] + n[1] * N[0][1] + n[2] * N[0][2] > 0.998, "flat");
    const slab = S.shape("cube"); for (let i = 2; i < slab.v.length; i += 3) slab.v[i] *= 0.05; const thin = S.createSculpt(slab).set({ brush: "chip", size: 0.6, strength: 1 }); for (let i = 0; i < 12; i++) { thin.begin(from(0, 0), V); thin.end(); } assert.ok(front(thin, 0, 0) > thin.picker.hit([0, 0, -5], [0, 0, 1]).point[2], "a thin slab is never cut through");
    const h = ball().set({ brush: "hook", size: 0.3, strength: 1 }); h.begin(from(0, 0.9), V); for (let i = 1; i <= 8; i++) h.move(from(0, 0.9 + i * 0.1)); h.end(); let top = 0; for (let i = 1; i < h.v.length; i += 3) top = Math.max(top, h.v[i]); assert.ok(top > 1.5, "pulled up to " + top);
    h.remesh(96); const r = report(h.v, h.f); assert.ok(r.open === 0, "closed after the pull and remesh");
  });
  await t("Sculpting: mirror is exact, the mask protects, pressure softens", () => {
    const s = ball().set({ brush: "clay", mirror: { x: true } }); stroke(s, null, 0.02, 0.1, 0.5, 0.3); const P = s.picker; for (let i = 0; i < s.v.length; i += 30) assert.ok(P.nearest([-s.v[i], s.v[i + 1], s.v[i + 2]]).dist < 2e-3, "mirrored");
    const m = ball().set({ brush: "mask", strength: 1, hardness: 0.8, size: 0.4 }); for (let i = 0; i < 4; i++) stroke(m, null, 0, 0, 0.02, 0); const z = front(m, 0, 0); m.set({ brush: "draw", size: 0.2 }); stroke(m, null, 0, 0, 0.02, 0); near(front(m, 0, 0), z, 1e-3, "masked"); m.invertMask(); m.clearMask(); stroke(m, null, 0, 0, 0.02, 0); assert.ok(front(m, 0, 0) > z + 0.005, "free again");
    const lift = (p) => { const q = ball().set({ brush: "draw" }); q.begin(from(0, 0, p), V); q.end(); return front(q, 0, 0) - 1; }; assert.ok(lift(0.3) < lift(1) * 0.6 && lift(0.3) > 0);
  });
  await t("Sculpting: Add detail and Remesh keep the shape, join overlapping parts, keep colours, undo, and stop at the limit", () => {
    const tc = Uint8Array.from({ length: M.SAMPLES.rock.f.length }, () => 90), s = S.createSculpt(Object.assign({}, M.SAMPLES.rock, { tc })), v0 = s.v.slice(), n0 = s.tris, vol = report(s.v, s.f).vol;
    assert.strictEqual(s.addDetail(), n0 * 4); near(report(s.v, s.f).vol, vol, 1e-4); for (const res of [48, 97]) { s.remesh(res); const r = report(s.v, s.f); assert.ok(r.open === 0 && r.bad === 0 && Math.abs(r.vol / vol - 1) < 0.01, res + " " + JSON.stringify(r)); }
    assert.ok(s.toModel().model.tc.every((x) => x === 90)); while (s.undo()); assert.strictEqual(s.tris, n0); assert.deepStrictEqual(s.v, v0);
    const one = S.shape("sphere"), two = { v: Float32Array.from([...one.v, ...one.v.map((x, i) => (i % 3 ? x : x + 1))]), f: Uint32Array.from([...one.f, ...one.f.map((i) => i + one.v.length / 3)]) }, j = S.createSculpt(two), want = 2 * 4 * Math.PI / 3 - Math.PI * 5 / 12; j.remesh(80); near(report(j.v, j.f).vol, want, want * 0.01, "two balls one apart become one skin");
    assert.throws(() => S.createSculpt(one, { maxTris: 50000 }).addDetail(), /more than 50,000/); assert.throws(() => S.createSculpt({ v: Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0]), f: Uint32Array.from([0, 1, 2]) }).remesh(32), /flat sheet|no inside/);
  });
  await t("Sculpting: the finished model stays where the object stood, stretch and turn included, and saves with the scene", () => {
    const o = SC.meshObj(M.SAMPLES.pawn, 2, -1, 1.3, "Stone", { ry: 35, sx: 1.4, sz: 0.8, disp: 0.1 }), s = S.createSculpt(S.fromObject(o));
    const world = (q, x, y, z) => { const a = q.ry * Math.PI / 180, c = Math.cos(a), n = Math.sin(a), X = x * q.s * q.sx, Y = y * q.s * q.sy, Z = z * q.s * q.sz; return [q.x + c * X + n * Z, q.y + Y, q.z - n * X + c * Z]; };
    s.set({ brush: "grab", size: 0.5 }); s.begin(from(0, 0.6), V); s.move(from(0.7, 1.2)); s.end(); const p = Object.assign({}, o, { sx: 1, sy: 1, sz: 1 }), before = Array.from(s.v), { model, fit } = s.toModel(), done = Object.assign({}, o, S.place(o, fit), { mesh: model });
    for (let i = 0; i < before.length; i += 297) assert.ok(gap(world(p, before[i], before[i + 1], before[i + 2]), world(done, model.v[i], model.v[i + 1], model.v[i + 2])) < 1e-5, "same place");
    assert.ok(Math.max(...model.v.map(Math.abs)) <= 1 + 1e-6); const sc = SC.withDefaults({ objs: [done] }), back = SC.fromJSON(JSON.parse(JSON.stringify(SC.toJSON(sc)))).objs[0]; assert.deepStrictEqual(back.mesh.v, model.v); assert.deepStrictEqual([back.x, back.y, back.s], [done.x, done.y, done.s]);
  });
};
