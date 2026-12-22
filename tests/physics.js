"use strict";
// Pixel Scape physics tests: breaking, falling and floating things, cloth, smoke, running water, the sea, and how a baked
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

  await t("Physics: Make permanent gives plain objects that save and load", async () => {
    const v = S.obj("sphere", 0, 2, 0, 0.5, "Matte", { sim: sim("break", "Vase") }), c = S.obj("cube", 2, 2, 0, 0.5, "Matte", { sim: sim("solid", "Crate") }), sc = scene([v, c], 1.5), sn = P.snapshot(sc, await bake(sc), 1.5);
    assert.ok(sn.objs.every((o) => !o.sim)); assert.strictEqual(sn.objs.find((o) => o.id === v.id).type, "mesh"); near(sn.objs.find((o) => o.id === c.id).y, 0.5, 0.1, "cube on the ground"); assert.strictEqual(S.fromJSON(S.toJSON(sn)).objs.length, 2); assert.strictEqual(sc.objs[0].type, "sphere", "the scene itself is untouched");
  });

  await t("Physics: every setting has a name, a default inside its range and a help text", () => {
    const all = Object.keys(P.KINDS).map((k) => [k, P.KINDS[k].params]).concat([["sea", P.SEA]]); for (const [k, list] of all) { for (const [key, name, a, b, , d, help] of list) { assert.ok(name && help && help.length > 8, k + "." + key); if (Array.isArray(a)) assert.ok(a.includes(d), k + "." + key); else if (typeof a === "number") assert.ok(d >= a && d <= b, k + "." + key); } for (const n in P.LOOKS[k]) { const s = P.LOOKS[k][n], keep = P.clean(k, s); for (const key in s) assert.strictEqual(keep[key], s[key], k + " " + n + " " + key); } }
  });
};
