"use strict";
// Pixel Scape modelling core tests: editable mesh, edit tools and the modifier stack (plugins/worlds-brew/js/polymesh.js, modifiers.js).
const path = require("path");
const assert = require("assert");
const J = path.join(path.resolve(__dirname, ".."), "plugins/worlds-brew/js");

module.exports = async function (t) {
  const P = require(J + "/polymesh.js"), X = require(J + "/modifiers.js"), M = require(J + "/models.js"), S = require(J + "/scene.js");
  const near = (a, b, e, msg) => assert.ok(Math.abs(a - b) <= (e || 1e-6), (msg || "") + " " + a + " is not " + b);
  const solid = (m, volume, e, msg) => { const c = P.check(m); assert.ok(c.closed, (msg || "") + " should be a closed solid: " + JSON.stringify(c)); if (volume != null) near(c.volume, volume, e, msg); return c; };
  const top = (m) => P.faceNormals(m).findIndex((n) => n[1] > 0.99), box = P.box(2, 2, 2);
  const wasm = await X.loadManifold((await import("manifold-3d")).default);

  await t("Modelling: starting shapes are closed solids; a plane is one open sheet", () => {
    solid(box, 8); solid(P.cylinder(32), Math.PI * 2, 0.05); assert.strictEqual(solid(P.sphere(2)).euler, 2);
    const g = P.check(P.grid(4, 2)); assert.deepStrictEqual([g.faces, g.points, g.open, g.bad], [8, 15, 12, 0]); assert.strictEqual(P.faceNormals(P.grid(1))[0][1], 1, "a plane faces up");
  });

  await t("Modelling: a model converts to an editable mesh and back with its shape, colours and texture coordinates", () => {
    const cube = "v 0 0 0\nv 4 0 0\nv 4 2 0\nv 0 2 0\nv 0 0 2\nv 4 0 2\nv 4 2 2\nv 0 2 2\nvt 0 0\nvt 1 0\nvt 1 1\nvt 0 1\n" + ["4 3 2 1", "5 6 7 8", "1 2 6 5", "2 3 7 6", "3 4 8 7", "4 1 5 8"].map((r) => "f " + r.split(" ").map((v, i) => v + "/" + (i + 1)).join(" ")).join("\n");
    const m = M.parseOBJ(cube, "crate.obj"); m.tc = Uint8Array.from({ length: m.tris * 3 }, (_, i) => Math.floor(i / 6) * 10);
    const p = P.fromModel(m); assert.strictEqual(p.f.length, 6, "triangle pairs become four-sided faces"); assert.strictEqual(p.v.length, 8); solid(p, 2 * 1 * 1);
    const { model, fit } = P.toModel(p); assert.strictEqual(model.tris, 12); assert.strictEqual(model.name, "crate.obj"); near(fit.half, 1); near(model.hy, m.hy);
    assert.strictEqual(model.v.length / 3, 24, "hard edges get their own points, so smooth shading keeps them crisp"); assert.strictEqual(P.toModel(p, { smooth: 180 }).model.v.length / 3, 8);
    assert.strictEqual(model.uv.length, 72); assert.deepStrictEqual([...new Set(model.tc)].sort((a, b) => a - b), [0, 10, 20, 30, 40, 50]);
    const again = P.fromModel(M.meshFromJSON(M.meshToJSON(model))); assert.strictEqual(again.f.length, 6); solid(again, 2);
    for (const k of ["pawn", "rock"]) { const s = P.fromModel(M.SAMPLES[k]); solid(s, null, 0, k); assert.ok(P.volume(s) > 0, k + " faces outwards"); }
    const b = P.unpack(P.pack(p)); assert.deepStrictEqual(b, JSON.parse(JSON.stringify(p)));
  });

  await t("Modelling: an edited object stays where it was in the scene", () => {
    const m0 = P.toModel(box), o = S.meshObj(m0.model, 1.5, -2, 0.8, "Matte", { ry: 35, sx: 1.4, sz: 0.6 }), world = (ob, v) => { const c = Math.cos(ob.ry * Math.PI / 180), s = Math.sin(ob.ry * Math.PI / 180), x = v[0] * ob.s * ob.sx, y = v[1] * ob.s * ob.sy, z = v[2] * ob.s * ob.sz; return [ob.x + c * x + s * z, ob.y + y, ob.z - s * x + c * z]; };
    const e = P.extrude(box, [1], { distance: 3 }).mesh, r = P.toModel(e), o2 = Object.assign({}, o, P.place(o, r.fit, m0.fit)), old = box.v[4];
    const inNew = old.map((x, k) => (x - r.fit.c[k]) / r.fit.half), a = world(o, old), b = world(o2, inNew); a.forEach((x, k) => near(b[k], x, 1e-9)); const viaM = X.apply(X.objMatrix(o2, r.fit), old); a.forEach((x, k) => near(viaM[k], x, 1e-9));
    const e2 = P.toModel(P.extrude(e, [0], { distance: 1 }).mesh), o3 = Object.assign({}, o2, P.place(o2, e2.fit, r.fit)); world(o3, old.map((x, k) => (x - e2.fit.c[k]) / e2.fit.half)).forEach((x, k) => near(x, a[k], 1e-9, "after a second edit"));
  });

  await t("Modelling: many-sided faces split into triangles that cover them exactly, concave ones too", () => {
    const L = P.make([[0, 0, 0], [3, 0, 0], [3, 1, 0], [2, 1, 0], [1, 1, 0], [1, 3, 0], [0, 3, 0], [0, 1.5, 0]], [[0, 1, 2, 3, 4, 5, 6, 7]]), T = P.triangulate(L, 0); assert.strictEqual(T.length, 6);
    let sum = 0; for (const k of T) { const [a, b, c] = k.map((i) => L.v[i]), ar = ((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2; assert.ok(ar > 0, "no flipped or empty triangles"); sum += ar; } near(sum, 5);
  });

  await t("Modelling: extrude (region, each face, along a direction, a flat sheet) and it never changes its input", () => {
    const before = P.pack(box), up = P.extrude(box, [top(box)], { distance: 1 }); solid(up.mesh, 12); assert.strictEqual(up.mesh.f.length, 10); assert.ok(P.faceNormals(up.mesh)[up.faces[0]][1] > 0.99, "the raised face stays picked");
    solid(P.extrude(box, [4, 1], { distance: 1 }).mesh, 18, 1e-6, "a corner region keeps even thickness"); solid(P.extrude(box, [4, 1], { distance: 1, each: true }).mesh, 16); solid(P.extrude(box, [4], { along: [1, 1, 0] }).mesh, 12); solid(P.extrude(box, [4], { distance: -0.5 }).mesh, 6);
    solid(P.extrude(P.grid(3), [0, 1, 2, 3, 4, 5, 6, 7, 8], { distance: 0.5 }).mesh, 2, 1e-6, "a sheet becomes a slab"); const two = P.grid(2); const c = P.check(P.extrude(two, [0, 3], { distance: 1 }).mesh); assert.deepStrictEqual([c.open, c.bad], [8, 0], "faces touching at one point rise as separate towers; the sheet's own border stays open");
    assert.strictEqual(P.pack(box), before); assert.throws(() => P.extrude(box, []), /pick one/);
  });

  await t("Modelling: inset keeps an even rim, can sink the middle, and stops before it folds", () => {
    const r = P.inset(box, [4], { width: 0.25 }); solid(r.mesh, 8); const c = r.mesh.f[r.faces[0]].v.map((i) => r.mesh.v[i]); near(Math.max(...c.map((p) => p[0])), 0.75); near(c[0][1], 1);
    solid(P.inset(box, [4], { width: 0.5, depth: -1 }).mesh, 8 - (4 + 1 + 2) / 3, 1e-6); const big = P.inset(box, [4], { width: 9 }); solid(big.mesh, 8); assert.ok(P.faceNormals(big.mesh)[big.faces[0]][1] > 0.99);
    const uv = P.make([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], [{ v: [0, 1, 2, 3], uv: [[0, 0], [1, 0], [1, 1], [0, 1]] }]), q = P.inset(uv, [0], { width: 0.1 }); q.mesh.f[q.faces[0]].uv.forEach((w, i) => { const p = q.mesh.v[q.mesh.f[q.faces[0]].v[i]]; near(w[0], p[0]); near(w[1], p[1]); });
  });

  await t("Modelling: bevel cuts exactly at 1 segment and becomes a true round at many", () => {
    const one = P.edges(box).slice(0, 1); solid(P.bevel(box, one, { width: 0.2 }).mesh, 8 - 0.2 * 0.2 / 2 * 2);
    const all = P.edges(box), w = 0.3, a = 2 - 2 * w, exact = a ** 3 + 6 * a * a * w + 3 * Math.PI * w * w * a + 4 / 3 * Math.PI * w ** 3; let last = 0;
    for (const s of [1, 2, 3, 4, 7, 12]) { const r = P.bevel(box, all, { width: w, segments: s }), c = solid(r.mesh, null, 0, s + " segments"); assert.strictEqual(c.euler, 2); assert.ok(c.volume > last && c.volume < exact); last = c.volume;
      for (const p of r.mesh.v) near(Math.hypot(...p.map((x) => Math.max(0, Math.abs(x) - (1 - w)))), w, 1e-6, "every point sits on the round"); }
    near(last, exact, 0.006); const cy = P.cylinder(24), rim = P.sharpEdges(cy); assert.strictEqual(rim.length, 48); solid(P.bevel(cy, rim, { width: 0.1, segments: 4 }).mesh);
    const window = X.boolean(box, X.transform(box, [0.5, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, 2, 0]), "subtract", wasm), wr = P.bevel(window, P.sharpEdges(window), { width: 0.1, segments: 1 }).mesh; solid(wr); assert.ok(window.f.length > 10, "a face with a hole is in pieces");
    for (const p of wr.v) if (Math.abs(p[2]) > 1 - 1e-6) assert.ok(p.slice(0, 2).every((x) => [0.6, 0.9].some((q) => Math.abs(Math.abs(x) - q) < 1e-6)), "a face in pieces bevels like a whole one: " + p);
    const wide = P.bevel(box, all, { width: 5, segments: 3 }); solid(wide.mesh); assert.ok(wide.mesh.v.every((p) => p.every((x) => Math.abs(x) <= 1 + 1e-9)), "too wide a bevel stops at the middle"); assert.throws(() => P.bevel(P.grid(1), [[0, 1]]), /face on both sides/);
  });

  await t("Modelling: loop cut runs round a ring, slides, crosses itself and ends cleanly at other faces", () => {
    const r = P.loopCut(box, [0, 3], { cuts: 2 }); solid(r.mesh, 8); assert.strictEqual(r.mesh.f.length, 14); assert.strictEqual(r.edges.length, 8);
    const s = P.loopCut(box, [0, 3], { slide: 0.5 }), y = s.mesh.v.slice(8).map((p) => p[1]); assert.strictEqual(y.length, 4); y.forEach((q) => near(q, 0.49)); assert.strictEqual(P.edgeLoop(s.mesh, s.edges[0]).length, 4, "the new line can be picked as a loop");
    const cy = P.cylinder(8), v = cy.f[0].v; solid(P.loopCut(cy, [v[0], v[1]]).mesh); solid(P.loopCut(cy, [v[1], v[2]]).mesh); assert.throws(() => P.loopCut(P.fromModel(M.SAMPLES.rock, { quads: false }), [0, 1].map((k) => P.edges(P.fromModel(M.SAMPLES.rock, { quads: false }))[0][k])), /four-sided/);
  });

  await t("Modelling: subdivide splits flat or rounds, keeps creases and open borders, and can take part of a mesh", () => {
    solid(P.subdivide(box, { levels: 2, smooth: false }).mesh, 8); const r = P.subdivide(box, { levels: 3 }).mesh; assert.strictEqual(solid(r).faces, 384); const d = r.v.map((p) => Math.hypot(...p)); assert.ok(Math.max(...d) / Math.min(...d) < 1.2, "a box rounds to nearly a ball");
    solid(P.subdivide(P.setCrease(box, P.edges(box), 1).mesh, { levels: 3 }).mesh, 8, 1e-6, "full creases keep the box"); const half = P.volume(P.subdivide(P.setCrease(box, P.edges(box), 0.5).mesh, { levels: 3 }).mesh); assert.ok(half > P.volume(r) && half < 8);
    const g = P.subdivide(P.grid(2), { levels: 2 }).mesh; assert.ok(g.v.every((p) => Math.abs(p[1]) < 1e-9 && Math.abs(p[0]) <= 1 + 1e-9)); const part = P.subdivide(box, { faces: [4], levels: 2 }); solid(part.mesh, 8); assert.strictEqual(part.faces.length, 16);
  });

  await t("Modelling: 240 random chains of edits all stay closed solids", () => {
    let sd; const rnd = () => { sd = (Math.imul(sd, 1103515245) + 12345) & 0x7fffffff; return sd / 0x7fffffff; }, ri = (n) => Math.floor(rnd() * n), some = (n) => [...new Set(Array.from({ length: 1 + ri(4) }, () => ri(n)))];
    for (let k = 0; k < 240; k++) { sd = k * 7919 + 1; let m = [P.box, () => P.cylinder(3 + ri(9)), () => P.sphere(1 + ri(2)), () => P.fromModel(M.SAMPLES.rock)][ri(4)](); const log = [];
      for (let i = 0; i < 4; i++) { const op = ri(5), E = P.edges(m); log.push(["extrude", "inset", "bevel", "loop", "subdivide"][op]);
        if (op === 0) m = P.extrude(m, some(m.f.length), { distance: 0.1 + rnd() * 0.3, each: rnd() < 0.3 }).mesh; else if (op === 1) m = P.inset(m, some(m.f.length), { width: rnd() * 0.4, depth: rnd() * 0.1, each: rnd() < 0.3 }).mesh;
        else if (op === 2) m = P.bevel(m, some(E.length).map((q) => E[q]), { width: 0.02 + rnd() * 0.2, segments: 1 + ri(5) }).mesh; else if (op === 3) { try { m = P.loopCut(m, E[ri(E.length)], { cuts: 1 + ri(3), slide: rnd() * 2 - 1 }).mesh; } catch (e) { assert.ok(/four-sided/.test(e.message), e.message); } }
        else if (m.f.length < 600) m = P.subdivide(m, { smooth: rnd() < 0.5 }).mesh;
        solid(m, null, 0, "chain " + k + " " + log.join(" > ")); assert.ok(m.v.every((p) => p.every((x) => Math.abs(x) < 9)), "chain " + k + ": a point flew off"); } }
  });

  await t("Modifiers: mirror joins at the plane, can cut first, and drops the inner wall", () => {
    const m = X.applyStack(box, [{ type: "mirror", axis: "x", offset: 1 }]).mesh; const c = solid(m, 16); assert.strictEqual(c.faces, 10); const far = X.applyStack(box, [{ type: "mirror", axis: "y", offset: 3 }]).mesh; assert.strictEqual(solid(far, 16).euler, 4, "two separate boxes");
    const cut = X.applyStack(P.sphere(3), [{ type: "mirror", axis: "z", offset: 0.4, cut: true, side: -1 }]).mesh; assert.strictEqual(solid(cut).euler, 2); near(P.bounds(cut).mx[2], 1.8, 1e-6);
  });
  await t("Modifiers: array steps by size or distance, turns copies in a ring and joins touching ones", () => {
    solid(X.applyStack(box, [{ type: "array", count: 4 }]).mesh, 32); const one = X.applyStack(box, [{ type: "array", count: 3, step: [0, 1, 0], merge: 0.001 }]).mesh; assert.strictEqual(solid(one, 24).euler, 2);
    const ring = X.applyStack(X.transform(box, [0.2, 0, 0, 2, 0, 0.2, 0, 0, 0, 0, 0.2, 0]), [{ type: "array", count: 4, step: [0, 0, 0], turn: [0, 90, 0] }]).mesh, b = P.bounds(ring); near(b.mn[0], -2.2); near(b.mx[2], 2.2); assert.strictEqual(P.check(ring).euler, 8);
  });
  await t("Modifiers: boolean cuts, joins and keeps the overlap, with exact volumes, colours and whole faces", () => {
    const red = X.transform(box, [1, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 1]); red.f = red.f.map((f) => Object.assign({}, f, { c: [255, 0, 0] })); const blue = Object.assign({}, box, { f: box.f.map((f) => Object.assign({}, f, { c: [0, 0, 255] })) });
    const cut = X.boolean(blue, red, "subtract", wasm); assert.strictEqual(solid(cut, 7).faces, 9, "flat faces come back whole"); assert.strictEqual(cut.f.filter((f) => f.c[0] === 255).length, 3, "the notch takes the cutter's colour");
    solid(X.boolean(blue, red, "union", wasm), 15); solid(X.boolean(blue, red, "intersect", wasm), 1); const hole = X.boolean(box, X.transform(P.cylinder(24), [0.5, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0.5, 0]), "subtract", wasm); assert.strictEqual(solid(hole).euler, 0, "a hole right through");
    const o = S.meshObj(P.toModel(box).model, 0, 0, 1, "Matte"), k = S.meshObj(P.toModel(box).model, 3, 1, 0.5, "Matte", { ry: 90 }), at = X.placeIn(o, k); X.apply(at, [1, 0, 0]).forEach((q, i) => near(q, [3, -0.5, 0.5][i], 1e-9));
  });
  await t("Modifiers: scene objects: shapes open at their own size, a tilted object stays put when edited, booleans follow moved shapes, files keep the edit, paint carries over", async () => {
    const js = path.join(__dirname, "../plugins/worlds-brew/js/"), S = require(js + "scene.js"), OE = require(js + "objedit.js"), PT = require(js + "paint.js"), PM = P, MF = X, corner = (o, p) => MF.apply(MF.objMatrix(o, o.edit.fit), p);
    for (const k of ["cube", "sphere", "cylinder", "cone", "torus"]) { const m = OE.shape(k), c = PM.check(m), b = PM.bounds(m); assert.ok(c.closed && c.volume > 0, k); assert.ok(Math.abs(b.mx[0] - 1) < 1e-9 && Math.abs(b.mn[0] + 1) < 1e-9, k + " size"); }
    const a = S.obj("cube", 1, 2, 3, 1, "Matte", { rx: 20, ry: 30, rz: 40, sx: 1.5 }), b = S.obj("sphere", 1.5, 2.9, 3, 0.8, "Matte"), objs = [a, b]; OE.apply(a, {}); const before = corner(a, [-1, -1, -1]);
    OE.apply(a, { base: PM.extrude(OE.open(a).base, [4], { distance: 1 }).mesh }); corner(a, [-1, -1, -1]).forEach((x, i) => assert.ok(Math.abs(x - before[i]) < 1e-9, "stays put"));
    assert.ok(OE.apply(a, { mods: [MF.modifier("boolean", { with: b.id })] }, { objs })[0].wait); assert.ok(OE.refresh(objs, null).wait); const wasm = await MF.loadManifold((await import("manifold-3d")).default);
    assert.strictEqual(OE.refresh(objs, wasm).changed, 1); assert.strictEqual(OE.refresh(objs, wasm).changed, 0); b.x += 0.2; assert.strictEqual(OE.refresh(objs, wasm).changed, 1); a.x += 4; b.x += 4; assert.strictEqual(OE.refresh(objs, wasm).changed, 0, "moving both changes nothing");
    assert.ok(OE.circular(b, a, { objs }) && !OE.circular(a, b, { objs })); const f = S.fromJSON(S.toJSON(S.withDefaults({ objs }))); assert.ok(OE.valid(f.objs[0])); assert.strictEqual(f.objs[0].edit.mods[0].with, f.objs[1].id); assert.strictEqual(OE.refresh(f.objs, wasm).changed, 0);
    const c = S.obj("cube", 0, 1, 0, 1, "Matte", { rz: 30 }); PT.prepare(c, { size: 256 }); PT.addLayer(c, { size: 256 }).img.d.fill(255); const from = Object.assign({}, c), base = OE.open(c).base; OE.apply(c, { base: PM.bevel(base, PM.sharpEdges(base, 30), { width: 0.2 }).mesh });
    assert.ok(OE.carryPaint(from, c) && OE.valid(c)); const d = c.layers[0].img.d; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] === 255) n++; assert.ok(n > 256 * 256 * 0.4, "painted dots: " + n);
    c.mesh = Object.assign({}, c.mesh, { v: c.mesh.v.slice() }); assert.ok(!OE.valid(c), "a sculpted model starts a new edit"); OE.refresh([c], wasm); assert.strictEqual(c.edit, undefined);
  });
  await t("Modifiers: a stack runs in order, skips what is off, and reports a step that can't run", () => {
    const list = [{ type: "mirror", axis: "x", offset: 1 }, { type: "boolean", with: "hole" }, { type: "bevel", width: 0.04, segments: 2 }, { type: "subdivide", on: false }], shapes = { hole: X.transform(P.cylinder(16), [0.4, 0, 0, 1, 0, 2, 0, 0, 0, 0, 0.4, 0]) };
    const r = X.applyStack(box, list, { manifold: wasm, mesh: (id) => shapes[id] }); assert.deepStrictEqual(r.errors, []); assert.strictEqual(solid(r.mesh).euler, 0); assert.ok(P.volume(r.mesh) < 16 - Math.PI * 0.16 * 2 * 0.95); assert.ok(P.toModel(r.mesh).model.tris > 100);
    assert.deepStrictEqual(X.applyStack(box, JSON.parse(JSON.stringify(list)), { manifold: wasm, mesh: (id) => shapes[id] }).mesh, r.mesh, "the same after saving and loading");
    const bad = X.applyStack(P.grid(1), [{ type: "boolean", with: box }, { type: "twist" }, { type: "array", count: 2 }], { manifold: wasm }); assert.deepStrictEqual(bad.errors.map((e) => [e.index, e.type]), [[0, "boolean"], [1, "twist"]]); assert.ok(/4 open edges/.test(bad.errors[0].message)); assert.strictEqual(bad.mesh.f.length, 2);
    assert.ok(/not loaded/.test(X.applyStack(box, [{ type: "boolean", with: box }]).errors[0].message));
  });
};
