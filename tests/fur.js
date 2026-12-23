"use strict";
// Pixel Scape fur and moving surfaces: growing, the brush, saving, loops and the ray tracer.   TEST_ONLY="Fur" or "Moving" node tests/run.js
const path = require("path"), assert = require("assert");
const J = path.join(__dirname, "../plugins/worlds-brew/js");

module.exports = async function (t) {
  const F = require(J + "/fur.js"), MV = require(J + "/surfacemotion.js"), SF = require(J + "/surface.js"), S = require(J + "/scene.js"), P = require(J + "/paint.js"), M = require(J + "/models.js"), MO = require(J + "/motion.js"), E = require(J + "/engine.js");
  const shape = (type) => { const m = P.shapeMesh(type); return { v: m.v, f: m.f, n: M.vertexNormals(m.v, m.f) }; }, ball = shape("sphere"), one = [1, 1, 1];
  const hairy = (more) => F.look(S.obj("sphere", 0, 1, 0, 1, "Matte"), "Soft fur") && Object.assign(F.look(S.obj("sphere", 0, 1, 0, 1, "Matte"), "Soft fur"), more);
  const far = (g) => { let r = 0; for (let i = 0; i < g.pos.length; i += 3) r = Math.max(r, Math.hypot(g.pos[i], g.pos[i + 1], g.pos[i + 2])); return r; };

  await t("Fur: every look grows on every shape, outside the skin, with whole numbers and the same strands each time", () => {
    for (const name of Object.keys(F.LOOKS)) { const o = F.look(S.obj("sphere", 0, 1, 0, 1, "Matte"), name), g = F.grow(o, ball, one, { count: 1500 }); assert.ok(g.count > 1000, name + " " + g.count); for (const k of ["pos", "nor", "col", "sway"]) assert.ok(g[k].every(Number.isFinite), name + " " + k); assert.ok(g.idx.every((i) => i < g.pos.length / 3)); for (let i = 0; i < g.pos.length; i += 3) assert.ok(Math.hypot(g.pos[i], g.pos[i + 1], g.pos[i + 2]) > 0.95, name + " goes into the skin"); }
    for (const type of ["cube", "cylinder", "cone", "torus"]) assert.ok(F.grow(hairy(), shape(type), one, { count: 800 }).count > 500, type);
    const a = F.grow(hairy(), ball, one, { count: 900 }), b = F.grow(hairy(), ball, one, { count: 900 }); assert.deepStrictEqual(a.pos, b.pos); assert.ok(far(F.grow(hairy({ furLen: 40 }), ball, one, { count: 900 })) > far(a) + 0.05, "longer");
    assert.ok(F.canGrow({ type: "cube" }) && !F.canGrow({ type: "light" }) && !F.canGrow({ type: "terrain" }));
  });
  await t("Fur: the brush combs, shaves, lengthens and resets, only where it touches", () => {
    const m = F.blankMap(ball.v), at = [0, 0, 1], read = (p) => F.readMap(m, ...p, [0, 0, 0, 1]); assert.ok(!F.used(m));
    for (let i = 0; i < 20; i++) F.dab(m, "comb", at, 0.4, one, { dir: [1, 0, 0], flow: 0.8 }); assert.ok(read(at)[0] > 0.8 && Math.abs(read(at)[1]) < 0.05); assert.ok(read([0, 0, -1]).every((x, i) => x === (i === 3 ? 1 : 0)), "the back is untouched"); assert.ok(F.used(m));
    for (let i = 0; i < 20; i++) F.dab(m, "shave", at, 0.4, one, { flow: 0.8 }); assert.ok(read(at)[3] < 0.1); const o = hairy({ furMap: m }), g = F.grow(o, ball, one, { count: 3000 }); assert.ok(g.count < F.grow(hairy(), ball, one, { count: 3000 }).count, "a bald patch");
    for (let i = 0; i < 40; i++) F.dab(m, "longer", at, 0.4, one, { flow: 0.8 }); assert.ok(read(at)[3] > 1.8); for (let i = 0; i < 60; i++) F.dab(m, "reset", at, 0.6, one, { flow: 1 }); assert.ok(Math.abs(read(at)[3] - 1) < 0.05 && Math.abs(read(at)[0]) < 0.05);
  });
  await t("Fur: settings and brushing survive saving, also inside a bigger file; damaged brushing is dropped", () => {
    const m = F.blankMap(ball.v); F.dab(m, "comb", [0, 1, 0], 0.5, one, { dir: [0, 0, 1], flow: 1 }); const sc = S.withDefaults({ objs: [hairy({ furLen: 33, furMap: m })] }), j = JSON.parse(JSON.stringify(S.toJSON(sc))), o = S.fromJSON(j).objs[0];
    assert.deepStrictEqual([o.fur, o.furLen, o.furCurl], [true, 33, 8]); assert.deepStrictEqual(o.furMap.d, m.d); assert.ok(JSON.stringify(j).length < 60000, "only the brushed cells are written");
    assert.strictEqual(S.fromJSON(S.toJSON(S.withDefaults({ objs: [S.obj("cube", 0, 1, 0, 1, "Matte")] }))).objs[0].fur, false); assert.strictEqual(F.unpackMap({ n: 9999, lo: [0, 0, 0], hi: [1, 1, 1], r: "" }, () => []), null);
  });
  await t("Moving surfaces: flow, churn, ripple and pulse end a looping film exactly where they start", () => {
    const pic = { w: 2, h: 2, d: new Uint8ClampedArray(16) }, L = (o) => SF.layer(Object.assign({ img: pic }, o)), out = [0, 0, 0], out2 = [0, 0, 0];
    for (const mv of MV.KINDS.slice(1)) for (const mvSpeed of [0.03, 0.2, -0.7]) for (const mvDir of [0, 37, 90, 200]) { const q = L({ mv, mvSpeed, mvDir }), a = MV.at(q, 0, 5), b = MV.at(q, 5, 5), mid = MV.at(q, 1.3, 5), near = (x, y) => { const d = Math.abs(x - y) % 1; return Math.min(d, 1 - d) < 1e-6; };
      assert.ok(near(a.ox, b.ox) && near(a.oy, b.oy) && near(a.ph, b.ph), mv + " " + mvSpeed); assert.ok(mid.ox !== a.ox || mid.oy !== a.oy || mid.ph !== a.ph, mv + " moves"); }
    const r = MV.at(L({ mv: "Ripple", mvAmt: 80, mvSize: 3 }), 0.4); MV.bend(r, 0.2, 0.7, out); MV.bend(r, 1.2, 1.7, out2); assert.ok(Math.abs(out2[0] - out[0] - 1) < 1e-9 && Math.abs(out2[1] - out[1] - 1) < 1e-9, "the waves tile with the picture");
    assert.ok(!MV.moving(L({}))); assert.ok(MV.moving(L({ mv: "Flow" }))); assert.strictEqual(MV.kindOf(L({ mv: "Flow", paint: true })), 0); assert.strictEqual(MV.kindOf(L({ mv: "Pulse", paint: true })), 4);
  });
  await t("Moving surfaces: the ray tracer draws them at the asked time; still layers and old scenes stay as they were", async () => {
    const mk = (name) => { const sc = S.loadPreset("Chrome Garden"); sc.objs = [S.obj("cube", 0, 1, 0, 1, "Matte")]; sc.objs[0].layers = SF.preset(name); sc.cam = { yaw: 30, pitch: 15, dist: 5, fov: 45, tx: 0, ty: 1, tz: 0 }; return sc; }, at = async (sc, s) => Buffer.from((await E.render(sc, sc.cam, 48, 27, { t: s })).rgba);
    const lava = mk("Lava"); assert.ok(!(await at(lava, 0)).equals(await at(lava, 1.1)), "lava moves"); const bricks = mk("Red bricks"); assert.ok((await at(bricks, 0)).equals(await at(bricks, 1.1)), "bricks don't");
    lava.motion = Object.assign(MO.blank(), { dur: 2 }); assert.ok((await at(lava, 0)).equals(await at(lava, 2)), "loops"); assert.ok(MO.moves(lava), "it can be filmed"); assert.ok(!MO.moves(Object.assign(bricks, { motion: MO.blank() })));
    const o = S.fromJSON(JSON.parse(JSON.stringify(S.toJSON(lava)))).objs[0]; assert.strictEqual(o.layers[0].mv, lava.objs[0].layers[0].mv); assert.ok(MO.alive({ objs: [hairy({ furSway: 40 })] }) && !MO.alive({ objs: [hairy({ furSway: 0 })] }));
  });
  await t("Translucent finishes carry their light settings; other finishes switch them off; they can be keyed", () => {
    const o = S.obj("sphere", 0, 1, 0, 1, "Matte"); for (const n of ["Wax", "Skin", "Jade", "Leaf", "Milk", "Gummy"]) { S.finish(o, n); assert.ok(o.ptrans > 0 && /^#[0-9A-F]{6}$/i.test(o.pscat), n); } S.finish(o, "Steel"); assert.strictEqual(o.ptrans, 0);
    for (const p of ["ptrans", "furLen", "furSway"]) assert.ok(MO.info(o.id, p), p);
  });
};
