"use strict";
// Pixel Scape texture painting: unwrapping (unwrap.js), the paint engine (paint.js) and packed pictures (qoi.js).
const path = require("path"), assert = require("assert"), J = path.resolve(__dirname, "../plugins/worlds-brew/js");

module.exports = async function (t) {
  const U = require(J + "/unwrap.js"), PT = require(J + "/paint.js"), Q = require(J + "/qoi.js"), M = require(J + "/models.js"), S = require(J + "/scene.js"), E = require(J + "/engine.js"), SF = require(J + "/surface.js");
  const N = (s) => "Texture painting: " + s, near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, (m || "") + " " + a + " is not " + b);
  const same = (a, b) => Buffer.compare(Buffer.from(a.buffer, a.byteOffset, a.byteLength), Buffer.from(b.buffer, b.byteOffset, b.byteLength)) === 0;
  const spiral = (n) => { const P = [], I = []; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 6, y = i / n * 2 - 1; P.push(0.3 * Math.cos(a), y, 0.3 * Math.sin(a), Math.cos(a), y, Math.sin(a)); if (i < n) { const q = i * 2; I.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); } } return M.finishMesh("Spiral", P, I); };
  const soup = (m) => { const v = []; m.f.forEach((i) => v.push(m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2])); return M.finishMesh("Soup", v, m.f.map((_, k) => k)); };
  const at = (P, p, dir) => P.picker.hit(p, dir);

  await t(N("unwrap gives every face its own spot, for closed, open, folded-over and unwelded models"), () => {
    for (const [n, m] of [["pawn", M.SAMPLES.pawn], ["rock", M.SAMPLES.rock], ["torus", PT.shapeMesh("torus")], ["cube", PT.shapeMesh("cube")], ["spiral stair", spiral(300)], ["loose triangles", soup(PT.shapeMesh("sphere"))]]) {
      const u = U.unwrap(m, { size: 1024 }), q = Object.assign({}, m, { uv: u.uv }), map = U.texelMap(q, 1024, 0);
      assert.strictEqual(u.uv.length, m.f.length * 2); assert.strictEqual(map.outside, 0, n + ": all inside the picture"); assert.ok(map.clash <= map.inside * 2e-5, n + ": faces share " + map.clash + " dots"); assert.ok(u.used > 0.3, n + ": uses " + u.used.toFixed(2)); assert.ok(U.checkUV(q, 512).ok, n);
    }
    assert.strictEqual(U.unwrap(PT.shapeMesh("cube"), { size: 512 }).patches, 6, "a cube has six sides"); assert.strictEqual(U.unwrap(soup(PT.shapeMesh("sphere")), { size: 512 }).patches, U.unwrap(PT.shapeMesh("sphere"), { size: 512 }).patches, "repeated points are joined first");
    assert.throws(() => U.unwrap({ v: new Float32Array(9), f: new Uint32Array([0, 1, 2]) }), /no surface/);
  });
  await t(N("patches keep a gap, the picture's detail is even, stretch stays low"), () => {
    const m = M.SAMPLES.pawn, u = U.unwrap(m, { size: 1024, pad: 6 }), own = new Int32Array(1024 * 1024).fill(-1), map = U.texelMap(Object.assign({}, m, { uv: u.uv }), 1024, 0); for (let i = 0; i < m.tris; i++) for (let j = map.start[i]; j < map.start[i + 1]; j++) own[map.dots[j]] = u.patch[i];
    let gap = 99; for (let y = 0; y < 1024; y++) for (let x = 0; x < 1024; x++) { const a = own[y * 1024 + x]; if (a < 0) continue; for (let d = 1; d <= 10 && x + d < 1024; d++) { const b = own[y * 1024 + x + d]; if (b >= 0 && b !== a) { gap = Math.min(gap, d); break; } } }
    assert.ok(gap >= u.pad * 2 - 1, "gap " + gap + " for pad " + u.pad);
    const { area } = U.faceNormals(m); let lo = 1e9, hi = 0; for (let i = 0; i < m.tris; i++) { if (area[i] < 1e-4) continue; const o = i * 6, v = u.uv, a = Math.abs((v[o + 2] - v[o]) * (v[o + 5] - v[o + 1]) - (v[o + 4] - v[o]) * (v[o + 3] - v[o + 1])) / 2 / area[i]; lo = Math.min(lo, a); hi = Math.max(hi, a); } assert.ok(hi / lo < 5, "detail differs by " + (hi / lo).toFixed(1));
  });
  await t(N("a model's own texture coordinates are kept when they can be painted on, and spotted when they can't"), () => {
    const m = PT.shapeMesh("cube"), full = new Float32Array(m.f.length * 2); for (let i = 0; i < full.length; i += 12) full.set([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], i);   // every side uses the whole picture
    assert.ok(/share/.test(U.checkUV(Object.assign({}, m, { uv: full })).why)); assert.ok(/repeats/.test(U.checkUV(Object.assign({}, m, { uv: full.map((x) => x * 3) })).why)); assert.strictEqual(U.checkUV(m).ok, false);
    const o = S.meshObj(Object.assign({}, m, { uv: U.unwrap(m, { size: 512 }).uv }), 0, 0, 1, "Matte"), was = o.mesh; assert.strictEqual(PT.prepare(o).unwrapped, false); assert.strictEqual(o.mesh, was);
    // a picture on the old coordinates moves to the new ones, and looks the same from outside
    const pic = SF.makeImage("quarters", 64, (u, v) => [u < 0.5 ? 255 : 0, v < 0.5 ? 255 : 0, 80]), p = S.meshObj(Object.assign({}, m, { uv: full }), 0, 0, 1, "Matte"); p.layers = [SF.layer({ name: "Old", img: pic, wrap: "UV" })];
    const look = (ob, tri, w) => { const uv = ob.mesh.uv, i = tri * 6, c = [0, 0, 0, 0]; SF.sample(ob.layers[0].img, uv[i] * w[0] + uv[i + 2] * w[1] + uv[i + 4] * w[2], uv[i + 1] * w[0] + uv[i + 3] * w[1] + uv[i + 5] * w[2], c); return c.map((x) => Math.round(x * 255)); };
    const before = [3, 8, 11].map((k) => look(p, k, [0.7, 0.2, 0.1])), r = PT.prepare(p, { size: 512 }); assert.ok(r.unwrapped && /share/.test(r.why)); [3, 8, 11].forEach((k, i) => look(p, k, [0.7, 0.2, 0.1]).forEach((x, j) => near(x, before[i][j], 3)));
  });
  await t(N("built-in shapes become models of the same size, facing outwards"), () => {
    for (const type of ["sphere", "cube", "cylinder", "cone", "torus"]) {
      const o = S.obj(type, 1, 2, 3, 1.5, "Matte"), m = PT.shapeMesh(type); let vol = 0; for (let i = 0; i < m.f.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => m.f[i + k] * 3), v = m.v; vol += (v[a] * (v[b + 1] * v[c + 2] - v[b + 2] * v[c + 1]) + v[a + 1] * (v[b + 2] * v[c] - v[b] * v[c + 2]) + v[a + 2] * (v[b] * v[c + 1] - v[b + 1] * v[c])) / 6; }
      const want = { sphere: 4 / 3 * Math.PI, cube: 8, cylinder: 2 * Math.PI, cone: 2 / 3 * Math.PI, torus: 2 * Math.PI ** 2 * 0.72 * 0.28 ** 2 }[type]; near(vol, want, want * 0.01, type + " volume");
      const r = PT.prepare(o, { size: 512 }); assert.ok(r.shape && r.unwrapped && o.type === "mesh" && o.s === 1.5 && o.y === 2);
    }
    assert.strictEqual(PT.canPaint(S.obj("terrain", 0, 0, 0, 4, "Stone")), false); assert.throws(() => PT.prepare(S.light(0, 1, 0)), /can't/);
  });

  const ball = (size) => { const o = S.obj("sphere", 0, 1, 0, 1, "Matte"); PT.prepare(o, { size }); const L = PT.addLayer(o, { size }); return { o, L, P: PT.createPainter(o, L) }; };
  await t(N("one dab is round on the model and crosses patch borders with no gap"), () => {
    const { o, P } = ball(512), U0 = U.unwrap(PT.space(o), { size: 512 }).patch; let seams = 0;
    P.begin({ colour: [255, 0, 0], radius: 0.6, hardness: 0.6 }); const dirs = [[1, 1, 1], [-1, -1, 1], [1, -1, -1]].map((d) => { const l = Math.hypot(...d); return d.map((x) => x / l); });
    dirs.forEach((d) => { const h = at(P, d.map((x) => x * 3), d.map((x) => -x)); P.dab({ point: h.point, normal: h.normal, pressure: 1 }); }); P.end();
    for (const d of dirs) { const a = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], u = [a[1] * d[2] - a[2] * d[1], a[2] * d[0] - a[0] * d[2], a[0] * d[1] - a[1] * d[0]], w = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]], seen = new Set();
      for (const [r, lo, hi] of [[0.3, 0.98, 1], [0.75, 0, 0.02]]) for (let k = 0; k < 60; k++) { const c = Math.cos(k * 0.1047) * r, s = Math.sin(k * 0.1047) * r, l = Math.hypot(...u), q = d.map((x, i) => x + (u[i] * c + w[i] * s) / l), h = at(P, q.map((x) => x * 3), q.map((x) => -x)), e = P.pick(h); if (r < 0.5) seen.add(U0[h.tri]); assert.ok(e.amount >= lo - 1e-6 && e.amount <= hi, "ring " + r + ": " + e.amount); }
      seams += seen.size > 1; }
    assert.ok(seams > 0, "at least one dab lies over a border");
  });
  await t(N("opacity caps a whole stroke, flow builds up, erase and undo / redo / undo again are exact"), () => {
    const { P, L } = ball(256), h = at(P, [0, 0, 3], [0, 0, -1]), d = { point: h.point, normal: h.normal, pressure: 1 }, blank = L.img.d.slice(), flat = L.pbr.d.slice();
    P.begin({ colour: [10, 200, 30], radius: 0.4, opacity: 0.5 }); for (let i = 0; i < 6; i++) P.dab(d); const r1 = P.end(); near(P.pick(h).amount, 0.5, 0.01, "six dabs, half opacity"); assert.strictEqual(L.rev, r1); const one = L.img.d.slice();
    P.begin({ colour: [10, 200, 30], radius: 0.4, flow: 0.2 }); P.dab(d); near(P.pick(h).amount, 0.6, 0.01, "one light dab"); for (let i = 0; i < 20; i++) P.dab(d); assert.ok(P.pick(h).amount > 0.97); const r2 = P.end(), two = L.img.d.slice();
    P.begin({ mode: "erase", radius: 0.4, opacity: 0.5 }); P.dab(d); P.end(); near(P.pick(h).amount, 0.5, 0.02);
    L.rev = r2; assert.ok(PT.restore(L)); assert.ok(same(L.img.d, two)); L.rev = 0; PT.restore(L); assert.ok(same(L.img.d, blank) && same(L.pbr.d, flat)); L.rev = r1; PT.restore(L); assert.ok(same(L.img.d, one)); assert.strictEqual(PT.restore(L), false);
    P.begin({ colour: [1, 2, 3], radius: 0.2 }); P.dab(d); P.end(); L.rev = r2; PT.restore(L); assert.notStrictEqual(L.rev, r2, "a new stroke drops the old way forward");
    P.begin({ radius: 0.2 }); assert.strictEqual(P.end(), null, "no dab, no undo step");
  });
  await t(N("far side of a thin wall stays clean, paint carries on round an edge"), () => {
    const o = S.obj("cube", 0, 1, 0, 1, "Matte", { sz: 0.05 }); PT.prepare(o, { size: 512 }); const P = PT.createPainter(o, PT.addLayer(o, { size: 512 })), h = at(P, [0, 0, 3], [0, 0, -1]), e = at(P, [0.95, 0, 3], [0, 0, -1]);
    P.begin({ radius: 0.4 }); P.dab(h); P.dab(e); P.end(); assert.ok(P.pick(h).amount > 0.99); assert.strictEqual(P.pick(at(P, [0, 0, -3], [0, 0, 1])).amount, 0, "behind"); assert.ok(P.pick(at(P, [3, 0, 0], [-1, 0, 0])).amount > 0.9, "round the edge");
  });
  await t(N("materials bring their own shine and relief; raise, lower and soften work; fill covers a side, a part or everything"), () => {
    const o = S.obj("cube", 0, 1, 0, 1, "Matte"); PT.prepare(o, { size: 512 }); const L = PT.addLayer(o, { size: 512 }), P = PT.createPainter(o, L), front = at(P, [0.1, 0.1, 3], [0, 0, -1]), top = at(P, [0.1, 3, 0.1], [0, -1, 0]), grey = (fn) => SF.makeImage("m", 64, (u, v) => { const g = fn(u, v); return [g, g, g]; });
    const mat = PT.material("Steel", { colour: SF.makeImage("c", 64, () => [90, 100, 120]), height: grey((u) => (u < 0.5 ? 255 : 0)), rough: grey(() => 51), metal: 1 });
    P.fill({ material: mat, tile: 1 }, P.region("side", front.tri)); let e = P.pick(front); assert.deepStrictEqual(e.colour, [90, 100, 120]); near(e.rough, 0.2, 0.01); near(e.metal, 1, 0.01); assert.ok(Math.abs(e.height) > 0.95, "relief from the height picture"); assert.strictEqual(P.pick(top).amount, 0, "the top is another side");
    P.fill({ colour: [9, 8, 7] }, P.region("part", front.tri)); assert.deepStrictEqual(P.pick(top).colour, [9, 8, 7]); assert.strictEqual(P.region("all").length, 12);
    P.begin({ mode: "raise", radius: 0.5, amount: 0.4 }); P.dab(top); P.end(); near(P.pick(top).height, 0.4, 0.01); P.begin({ mode: "lower", radius: 0.5, amount: 0.6 }); P.dab(top); P.end(); near(P.pick(top).height, -0.2, 0.01); assert.deepStrictEqual(P.pick(top).colour, [9, 8, 7], "relief leaves the colour alone");
    P.begin({ mode: "soften", radius: 0.5 }); for (let i = 0; i < 30; i++) P.dab(top); P.end(); assert.ok(Math.abs(P.pick(top).height) < 0.19);
  });
  await t(N("a logo prints the right way round, only where the camera can see"), () => {
    const o = S.obj("cube", 0, 1, 0, 1, "Matte"); PT.prepare(o, { size: 512 }); const L = PT.addLayer(o, { size: 512 }), P = PT.createPainter(o, L), pic = SF.makeImage("logo", 64, (u, v) => [u < 0.5 ? 255 : 0, v > 0.5 ? 255 : 0, 0, 255]);   // left red, top green
    const f = 1 / Math.tan(0.35), n = 0.1, z = 100, clip = [f, 0, 0, 0, 0, f, 0, 0, 0, 0, (z + n) / (n - z), -1, 0, 0, 2 * z * n / (n - z) + 5 * (z + n) / (z - n), 5];   // camera at 0, 0, 5 looking at the origin
    P.stamp({ pic, clip, eye: [0, 0, 5], W: 400, H: 400, x: 200, y: 200, w: 160 }, { rough: 0.1, amount: 0.3 }); const see = (x, y) => P.pick(at(P, [x, y, 3], [0, 0, -1]));
    assert.deepStrictEqual(see(-0.3, 0.3).colour, [255, 255, 0]); assert.deepStrictEqual(see(0.3, 0.3).colour, [0, 255, 0]); assert.deepStrictEqual(see(-0.3, -0.3).colour, [255, 0, 0]); near(see(0.3, -0.3).height, 0.3, 0.01); near(see(0.3, 0.3).rough, 0.1, 0.01); assert.strictEqual(see(0.95, 0).amount, 0); assert.strictEqual(P.pick(at(P, [0.3, 0.3, -3], [0, 0, 1])).amount, 0, "nothing on the back");
  });
  await t(N("painted layers save small, open the same, and show in the ray tracer"), async () => {
    const r = new Uint8Array(64 * 64 * 4); let s = 9; for (let i = 0; i < r.length; i++) { s = (s * 16807) % 2147483647; r[i] = i % 1024 < 500 ? s & 255 : i & 192; } const back = Q.decode(Q.encode(r, 64, 64)); assert.ok(same(back.d, r) && back.w === 64);
    const { o, L, P } = ball(1024), h = at(P, [0, 0, 3], [0, 0, -1]), sc = S.loadPreset("Chrome Garden"); sc.objs = [o]; sc.cam = { yaw: 0, pitch: 5, dist: 5, fov: 45, tx: 0, ty: 1, tz: 0 }; const plain = await E.render(sc, sc.cam, 96, 54);
    P.begin({ colour: [255, 0, 0], radius: 0.7, hardness: 1 }); P.dab(h); P.end(); const a = await E.render(sc, sc.cam, 96, 54); assert.ok(!same(plain.rgba, a.rgba)); let red = 0; for (let i = 0; i < a.rgba.length; i += 4) if (a.rgba[i] > 60 && a.rgba[i + 1] < 30) red++; assert.ok(red > 30, red + " red pixels");
    const file = S.toJSON(sc); assert.ok(file.length < 3e6, "file is " + file.length); const o2 = S.fromJSON(file).objs[0], L2 = o2.layers[0]; assert.ok(same(L2.img.d, L.img.d) && same(L2.pbr.d, L.pbr.d) && L2.paint && L2.rev === 0); PT.createPainter(o2, L2);
  });
  await t(N("paint is carried to a changed model by nearest place; a copy paints on its own pictures"), () => {
    const { o, L, P } = ball(256), h = at(P, [0, 0, 3], [0, 0, -1]); P.begin({ colour: [0, 0, 255], radius: 0.5, hardness: 0.8 }); P.dab(h); P.end();
    const n = S.meshObj(M.finishMesh("Half", ...(() => { const m = PT.shapeMesh("sphere"), P2 = Array.from(m.v).map((x, i) => (i % 3 === 0 ? Math.max(0, x) : x)); return [P2, Array.from(m.f)]; })()), 0, 0, 1, "Matte"); n.y = 1; n.x = 0.5; o.x = 0; PT.prepare(n, { size: 256 }); const C = PT.carry(o, L, n); n.layers = [C]; const Q2 = PT.createPainter(n, C); assert.ok(Q2.pick(at(Q2, [-0.4, 0, 3], [0, 0, -1])).colour[2] > 200); assert.strictEqual(Q2.pick(at(Q2, [0.2, 0.6, 3], [0, 0, -1])).amount, 0);
    const twin = Object.assign({}, L); PT.ownPictures(twin); assert.ok(twin.img !== L.img && same(twin.img.d, L.img.d)); const before = L.img.d.slice(), T = PT.createPainter(o, twin); T.fill({ colour: [1, 1, 1] }); assert.ok(same(L.img.d, before));
    const m = PT.exportMaps(L); assert.strictEqual(m.height.length, 256 * 256); assert.strictEqual(m.height[0], 32768); o.sx = 2; assert.ok(P.stale());
  });
};
