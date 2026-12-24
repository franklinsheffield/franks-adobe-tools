"use strict";
// Pixel Scape physics tests: breaking, falling and floating things, cloth, smoke, running water, liquid, the sea, and how a baked
// result plays back. Run them alone with TEST_ONLY="Physics" node tests/run.js
const path = require("path"), assert = require("assert");
const J = path.resolve(__dirname, "../plugins/worlds-brew/js");

module.exports = async function (t) {
  const P = require(J + "/physics.js"), S = require(J + "/scene.js"), H = require(J + "/simshape.js"), B = require(J + "/simbreak.js"), W = require(J + "/simsea.js");
  let R = null; const rapier = async () => { if (!R) { R = require("@dimforge/rapier3d-compat"); await R.init(); } return R; };
  const scene = (objs, dur, more) => S.withDefaults(Object.assign({ sky: "Noon", ground: true, water: false, waterLvl: 0, cam: { yaw: 0, pitch: 10, dist: 10, fov: 45, tx: 0, ty: 1, tz: 0 }, motion: { v: 1, fps: 30, dur, tracks: [] }, objs }, more));
  const sim = (kind, name, o) => Object.assign({ kind }, name ? P.LOOKS[kind][name] : {}, o), bake = async (sc, hooks) => P.bake(sc, { rapier: await rapier() }, hooks || {});
  const near = (a, b, e, what) => assert.ok(Math.abs(a - b) <= e, `${what}: ${a} should be ${b} give or take ${e}`);

  await t("Physics: every pattern cuts a shape into pieces that together have its volume", () => {
    for (const type of ["cube", "sphere", "torus"]) for (const pattern of B.PATTERNS) {
      const o = S.obj(type, 0, 0, 0, 1, "Matte"), whole = B.fracture(o, 1, { pattern: "Chunks", seed: 1 }), cut = B.fracture(o, 24, { pattern, seed: 3 }), sum = (f) => f.reduce((v, p) => v + p.vol, 0);
      assert.ok(cut.length > (type === "torus" ? 5 : 15), type + " " + pattern + ": " + cut.length + " pieces"); near(sum(cut) / sum(whole), 1, 1e-6, type + " " + pattern + " volume");
    }
  });

  await t("Physics: a dropped cube comes to rest on the ground, and a moment gives the same pose in any order", async () => {
    const o = S.obj("cube", 0, 3, 0, 0.5, "Matte", { ry: 20, sim: sim("solid", "Crate") }), r = await bake(scene([o], 3)), at = (s) => Array.from(P.objectAt(r, o.id, s).pose);
    near(at(3)[1], 0.5, 0.02, "resting height"); near(at(0)[1], 3, 1e-4, "start height"); near(at(0.4)[1], 3 - 0.5 * 9.81 * 0.16, 0.08, "free fall");
    const a = at(0.7); at(2.5); at(0.1); assert.deepStrictEqual(at(0.7), a);
  });

  await t("Physics: a vase is whole until it lands, then every piece stays above the ground", async () => {
    const o = S.obj("sphere", 0, 3, 0, 0.5, "Matte", { sim: sim("break", "Vase") }), r = await bake(scene([o], 3)), f = r.bodies.units[0].brokeAt; near(f, 30 * Math.sqrt(2 * 2.5 / 9.81), 2, "frame it breaks");
    const low = (s) => { const q = P.objectAt(r, o.id, s).P; let y = 1e9; for (let i = 1; i < q.length; i += 3) y = Math.min(y, q[i]); return y; }; assert.ok(low(3) > -0.03, "lowest point " + low(3)); near(P.objectAt(r, o.id, 0).pose[1], 3, 1e-4, "whole at the start");
  });

  await t("Physics: wood floats and iron sinks", async () => {
    const wood = S.obj("cube", 0, 1, 0, 0.6, "Matte", { sim: sim("solid", null, { dens: 500 }) }), iron = S.obj("sphere", 4, 1, 0, 0.5, "Matte", { sim: sim("solid", null, { dens: 7000 }) });
    const r = await bake(scene([wood, iron], 2, { ground: false, water: true, sea: Object.assign({ on: true }, P.LOOKS.sea["Calm lake"]) })); near(P.objectAt(r, wood.id, 2).pose[1], 0, 0.3, "wood"); assert.ok(P.objectAt(r, iron.id, 2).pose[1] < -3);
  });

  await t("Physics: cloth drapes over a ball without going into it, and hardly stretches", async () => {
    const o = S.obj("mesh", 0, 2.3, 0, 1.5, "Matte", { rx: 90, mesh: P.sheet(3, 3, 24), sim: sim("cloth", "Tablecloth") }), r = await bake(scene([S.obj("sphere", 0, 1, 0, 1, "Matte"), o], 1.5)), q = P.objectAt(r, o.id, 1.5).P; let least = 9, top = -9;
    for (let i = 0; i < q.length; i += 3) { least = Math.min(least, Math.hypot(q[i], q[i + 1] - 1, q[i + 2])); top = Math.max(top, q[i + 1]); } assert.ok(least > 0.99, "nearest point to the middle of the ball " + least); near(top, 2.01, 0.05, "top of the cloth");
  });

  await t("Physics: smoke rises from its source and stays inside its box", async () => {
    const o = S.obj("sphere", 0, 0.3, 0, 0.3, "Stone", { sim: sim("smoke", "Chimney", { detail: 32, tall: 4, wide: 2, wind: 0 }) }), r = await bake(scene([o], 1.5)), height = (s) => { const k = P.objectAt(r, o.id, s).smoke; let m = 0, y = 0; for (let i = 0; i < k.nx * k.ny * k.nz; i++) { const v = k.data[i * 2]; m += v; y += v * (Math.floor(i / k.nx) % k.ny); } assert.strictEqual(k.data.length, k.nx * k.ny * k.nz * 2); return m ? k.min[1] + y / m * k.h : 0; };
    assert.ok(height(1.5) > height(0.4) + 0.3, height(0.4) + " to " + height(1.5));
  });

  await t("Physics: a burst dam keeps its volume of water", async () => {
    const o = S.obj("cube", 0, 1, 0, 1, "Matte", { sim: sim("flow", "Dam burst", { area: 16, open: false }) }), r = await bake(scene([o], 1)), F = r.flow.get(o.id), sum = (D) => D.reduce((a, b) => a + b, 0) * F.R.h * F.R.h, w = P.objectAt(r, o.id, 1).water;
    assert.ok(F.F.length >= 30); near(sum(F.F[F.F.length - 1].D), 8, 0.1, "cubic metres"); assert.ok(w.P.every(Number.isFinite)); assert.ok(w.wet.some((v) => v) && w.wet.some((v) => !v));
  });

  await t("Physics: the sea has the height asked for and repeats without a jump", () => {
    const sea = new W.Sea(Object.assign(P.clean("sea", { height: 2, length: 30 }), { loop: 4 })), pick = () => { const a = []; for (let i = 0; i < 1500; i++) a.push(sea.height((i * 37.7) % 400, (i * 91.3) % 400)); return a; };
    sea.set(0); const a = pick(), m = a.reduce((x, y) => x + y, 0) / a.length, hs = 4 * Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); near(hs, 2, 0.6, "wave height");
    sea.set(3); assert.ok(pick().some((v, i) => Math.abs(v - a[i]) > 0.2), "it moves"); sea.set(4); pick().forEach((v, i) => near(v, a[i], 1e-3, "after one round"));
  });

  await t("Physics: settings are cleaned, saved with the scene, and tell when a result is out of date", async () => {
    assert.strictEqual(P.clean("cloth", { wind: 1e9 }).wind, 30); assert.strictEqual(P.clean("smoke", { tint: "red" }).tint, "#C9CCD2"); assert.strictEqual(P.clean("nope", {}), null);
    const o = S.obj("cube", 0, 2, 0, 0.5, "Matte", { sim: sim("solid", "Rubber") }), sc = scene([o], 0.5), back = S.fromJSON(S.toJSON(sc)); assert.deepStrictEqual(back.objs[0].sim, o.sim);
    const r = await bake(sc); assert.strictEqual(P.stale(sc, r), false); o.sim.bounce = 1; assert.strictEqual(P.stale(sc, r), true);
    P.clearCache(); assert.strictEqual(await P.bake(scene([S.obj("sphere", 0, 1, 0, 0.3, "Matte", { sim: sim("smoke", "Campfire", { detail: 32 }) })], 3), {}, { stop: () => true }), null, "cancelled");
  });

  await t("Physics: uneven breaks still close, still fit together and keep the shape", () => {
    for (const type of ["cube", "sphere"]) {
      const o = S.obj(type, 0, 0, 0, 1, "Matte"), cut = B.fracture(o, 12, { pattern: "Chunks", seed: 3 }), odd = B.roughen(o, cut, 60, 20000), vol = (f) => f.reduce((v, q) => v + Math.abs(B.measure(q.polys).vol), 0); near(vol(odd) / vol(cut), 1, 0.006, type + " volume");
      let moved = 0; for (const q of odd) { const E = new Map(); for (const { p } of q.polys) p.forEach((a, i) => { const b = p[(i + 1) % p.length], x = a.slice(0, 3).join(), y = b.slice(0, 3).join(); if (x === y) return; const k = x < y ? x + "|" + y : y + "|" + x; E.set(k, (E.get(k) || 0) + (x < y ? 1 : -1)); for (let e = 0; e < 3; e++) assert.ok(Math.abs(a[e]) < 1.001, type + " sticks out"); }); assert.ok([...E.values()].every((v) => v === 0), type + " has a gap"); moved += q.polys.length; } assert.ok(moved > 5000, moved + " triangles");
    }
    const same = []; assert.strictEqual(B.roughen(null, same, 0), same, "0 leaves the pieces as they are");
  });

  await t("Physics: chips and dust come out when it breaks, not before, and chips land on the ground", async () => {
    const o = S.obj("cube", 0, 0.5, 0, 0.5, "Matte", { sim: sim("break", "Explode", { pieces: 10, time: 0.5, chips: 60, dust: 60 }) }), r = await bake(scene([o], 2.5)), u = r.bodies.units[0]; assert.strictEqual(u.chips.n, 60);
    assert.ok(u.chips.F[5].every((v, i) => (i % 7 ? true : v !== v)), "no chips yet"); assert.strictEqual(P.dustAt(r, o.id, 0.3), null); assert.ok(P.dustAt(r, o.id, 0.8).smoke.data.sum > 1, "dust in the air"); const kept = require("v8").deserialize(require("v8").serialize(r)); assert.ok(P.dustAt(kept, o.id, 0.8), "the dust is still there after saving and loading the result"); assert.strictEqual(P.dustAt(kept, o.id, 0.3), null);
    const F = u.chips.F[u.chips.F.length - 1]; for (let i = 0; i < 60; i++) { assert.ok(Number.isFinite(F[i * 7]), "chip " + i + " came off"); assert.ok(F[i * 7 + 1] > -0.01, "chip " + i + " above the ground"); }
    const m = P.objectAt(r, o.id, 0.7); assert.ok(m.P.every(Number.isFinite) && m.N.every(Number.isFinite)); assert.strictEqual(m.uv.length / 2, m.P.length / 3);
  });

  await t("Physics: liquid stays level in a pool, and a stream brings the litres asked for", async () => {
    const pool = S.obj("sphere", 0, 0.5, 0, 0.2, "Matte", { sim: sim("liquid", "Water", { mode: "Pool", pool: 0.5, area: 2, tall: 1.2, detail: 24 }) }), r = await bake(scene([pool], 1)), q = P.objectAt(r, pool.id, 1).liquid; let hi = -1e9; for (let i = 0; i < q.n; i++) hi = Math.max(hi, q.P[i * 3 + 1]); near(hi, 0.5, 0.08, "water level");
    const E = new Map(); for (let i = 0; i < q.m; i += 3) for (let k = 0; k < 3; k++) { const a = q.I[i + k], b = q.I[i + (k + 1) % 3], e = a < b ? a + "|" + b : b + "|" + a; E.set(e, (E.get(e) || 0) + (a < b ? 1 : -1)); } assert.ok([...E.values()].every((v) => v === 0), "the skin is closed");
    const L = require(J + "/simliquid.js"), s = P.clean("liquid", sim("liquid", "Water", { rate: 40, area: 2, tall: 2, detail: 32, walls: true })), l = L.liquid(S.obj("sphere", 0, 1.6, 0, 0.12, "Matte"), s, [], { fps: 30, gravity: 9.81, floor: 0 }); for (let i = 0; i < 30; i++) l.step(); near(typeof l.litres === "function" ? l.litres() : l.litres, 40, 4, "litres after a second");
  });

  await t("Physics: small pockets of water sealed in by solid things don't upset the open water", async () => {
    // open water in one half, solid in the other with small hollows sliding along: nowhere for the water in them to go
    const L = require(J + "/simliquid.js"), s = P.clean("liquid", sim("liquid", "Water block", { area: 2, tall: 1.6, detail: 24, start: 0, push: 0 })), h = 2 / 24; let c = [0, 0, 0], top = 0;
    const hollow = (v, e, half) => { const q = (v - e) / (6 * h); return half - Math.abs(q - Math.round(q)) * 6 * h; };
    const body = { r: 3, pos: [0, 0, 0], setPose(p) { c = p; }, hit: (x, y, z) => Math.max(-x, Math.min(hollow(x, c[0], h * 1.15), hollow(y, c[1], h * 0.55), hollow(z, c[2], h * 0.55))) };
    const l = L.liquid(S.obj("cube", 0, 0.8, 0, 0.7, "Matte"), s, [{ body, at: (t) => [[t * 0.74, t * 0.3, t * 0.46], [0, 0, 0, 1]] }], { fps: 30, gravity: 9.81, floor: 0 });
    for (let i = 0; i < 24; i++) { l.step(); const f = l.frame(); for (let k = 0; k < f.n * 3; k++) top = Math.max(top, Math.abs(f.V[k]) / 100); }
    assert.ok(top > 1 && top < 30, "fastest water " + top + " m/s");
  });

  await t("Physics: solid things fall through an object that is a liquid", async () => {
    const w = S.obj("cube", 0, 0.5, 0, 0.5, "Matte", { sim: sim("liquid", "Water block", { detail: 24, area: 2, tall: 1.5, start: 9 }) }), b = S.obj("sphere", 0, 3, 0, 0.2, "Matte", { sim: sim("solid", "Crate") }), r = await bake(scene([w, b], 1.5)); near(P.objectAt(r, b.id, 1.5).pose[1], 0.2, 0.05, "ball on the ground");
  });

  await t("Physics: finer cloth keeps its corners and is smooth in between", () => {
    const C = require(J + "/simcloth.js"), n = 5, X = [], tri = [], uv = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) X.push(i, (i + j) % 2 * 0.2, j); for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i; tri.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); } for (const q of tri) uv.push(q % n, Math.floor(q / n));
    const f = C.finer({ tri: Uint32Array.from(tri), uv: Float32Array.from(uv), muv: null, col: null, n: n * n }), Y = f.spread(Float32Array.from(X)); assert.strictEqual(f.tri.length, tri.length * 16); assert.strictEqual(f.uv.length, f.tri.length * 2); assert.strictEqual(Y.length, f.n * 3); for (const c of [0, n - 1, n * n - n, n * n - 1]) for (let e = 0; e < 3; e++) near(Y[c * 3 + e], X[c * 3 + e], 1e-6, "corner"); let hi = 0; for (let i = 0; i < f.n; i++) { const x = Y[i * 3], z = Y[i * 3 + 2]; if (x > 1 && x < 3 && z > 1 && z < 3) hi = Math.max(hi, Math.abs(Y[i * 3 + 1] - 0.1)); } assert.ok(hi < 0.05, "ridges left: " + hi);
  });

  await t("Physics: Make permanent gives plain objects that save and load", async () => {
    const v = S.obj("sphere", 0, 2, 0, 0.5, "Matte", { sim: sim("break", "Vase") }), c = S.obj("cube", 2, 2, 0, 0.5, "Matte", { sim: sim("solid", "Crate") }), sc = scene([v, c], 1.5), sn = P.snapshot(sc, await bake(sc), 1.5);
    assert.ok(sn.objs.every((o) => !o.sim)); assert.strictEqual(sn.objs.find((o) => o.id === v.id).type, "mesh"); near(sn.objs.find((o) => o.id === c.id).y, 0.5, 0.1, "cube on the ground"); assert.strictEqual(S.fromJSON(S.toJSON(sn)).objs.length, 2); assert.strictEqual(sc.objs[0].type, "sphere", "the scene itself is untouched");
  });

  await t("Physics: every setting has a name, a default inside its range and a help text", () => {
    const all = Object.keys(P.KINDS).map((k) => [k, P.KINDS[k].params]).concat([["sea", P.SEA]]); for (const [k, list] of all) { for (const [key, name, a, b, , d, help] of list) { assert.ok(name && help && help.length > 8, k + "." + key); if (Array.isArray(a)) assert.ok(a.includes(d), k + "." + key); else if (typeof a === "number") assert.ok(d >= a && d <= b, k + "." + key); } for (const n in P.LOOKS[k]) { const s = P.LOOKS[k][n], keep = P.clean(k, s); for (const key in s) assert.strictEqual(keep[key], s[key], k + " " + n + " " + key); } }
  });
};
