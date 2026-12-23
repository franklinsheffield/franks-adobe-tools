"use strict";
// Pixel Scape plants: the same settings grow the same plants, they stand on the ground, and the wind follows from the time alone.
const path = require("path"), assert = require("assert");
const J = path.join(path.resolve(__dirname, ".."), "plugins/worlds-brew/js");
module.exports = async function (t) {
  const KINDS_WITH_LEAVES = ["Fern", "Bush", "Oak", "Birch", "Pine", "Palm"], PL = require(J + "/plants.js"), S = require(J + "/scene.js");
  const plant = (s, ground) => { const r = PL.build(s, ground); return S.obj("mesh", 0, r.mid, 0, r.half, "Matte", { mesh: r.model, smooth: false, plant: Object.assign({}, r.settings, { half: r.half }) }); };
  const near = (a, b, e, m) => assert.ok(Math.abs(a - b) < e, (m || "") + ": " + a + " / " + b);

  await t("Plants: every kind grows, stands at its own height and stays within its size on disk", () => {
    for (const kind of Object.keys(PL.KINDS)) for (const field of [null, PL.KINDS[kind].field]) {
      const r = PL.build(Object.assign({ kind }, field)), m = r.model; assert.ok(m.tris > 10 && m.tris < PL.BUDGET.Normal * 1.2, kind + " " + m.tris); assert.ok(m.v.every((v) => Number.isFinite(v) && Math.abs(v) <= 1.0001), kind + " fits its box");
      assert.strictEqual(m.tc.length, m.f.length); assert.strictEqual(m.sw.length * 3, m.v.length * 2); near(r.low, 0, 0.12, kind + " stands on the ground"); assert.strictEqual(r.n, field ? field.count : 1);
      if (!field) { const h = r.half * 2 * m.hy; assert.ok(h > PL.KINDS[kind].h * 0.4 && h < PL.KINDS[kind].h * 1.6, kind + " is " + h + " tall"); }
    }
  });
  await t("Plants: the same seed gives the same plants, another seed gives others; settings from old files are filled in", () => {
    const a = PL.build({ kind: "Bush", seed: 4 }).model, b = PL.build({ kind: "Bush", seed: 4 }).model, c = PL.build({ kind: "Bush", seed: 5 }).model; assert.deepStrictEqual(a.v, b.v); assert.deepStrictEqual(a.tc, b.tc); assert.notDeepStrictEqual(Array.from(a.v.slice(0, 300)), Array.from(c.v.slice(0, 300)));
    const s = PL.settings({ kind: "Cabbage", count: "x", size: 99, season: "Winter" }); assert.deepStrictEqual([s.kind, s.count, s.size, s.season], ["Grass", 1, 6, "Summer"]);
  });
  await t("Plants: seasons and an own colour change the leaves, not the shape", () => {
    const mean = (s) => { const c = PL.build(Object.assign({ kind: "Oak" }, s)).model.tc, m = [0, 0, 0]; for (let i = 0; i < c.length; i++) m[i % 3] += c[i]; return m.map((v) => v * 3 / c.length); };
    const summer = mean({}), autumn = mean({ season: "Autumn" }), blue = mean({ leafCol: "#2040FF" }); assert.ok(summer[1] > summer[0]); assert.ok(autumn[0] > autumn[1] * 1.2); assert.ok(blue[2] > blue[0]);
    assert.deepStrictEqual(PL.build({ kind: "Oak" }).model.v, PL.build({ kind: "Oak", season: "Autumn" }).model.v);
  });
  await t("Plants: a field follows the ground and leaves out what is too steep or under water", () => {
    const slope = (x) => (x < 0 ? null : x * 0.5), spots = PL.places(PL.settings({ kind: "Grass", count: 300, area: 5 }), slope); assert.ok(spots.length > 100); for (const q of spots) { assert.ok(q.x >= 0); near(q.y, q.x * 0.5, 1e-9); }
    assert.strictEqual(PL.places(PL.settings({ kind: "Grass", count: 300, area: 5, steep: 20 }), slope).length, 0); assert.throws(() => PL.build({ kind: "Oak" }, () => null), /Nothing can grow/);
    const few = PL.places(PL.settings({ count: 200, area: 6 })); let close = 9; for (let i = 0; i < few.length; i++) for (let j = 0; j < i; j++) close = Math.min(close, Math.hypot(few[i].x - few[j].x, few[i].z - few[j].z)); assert.ok(close > 0.1, "spread out: " + close);
  });
  await t("Plants: the wind bends the tips and never the roots, and the same time looks the same", () => {
    for (const kind of ["Grass", "Oak", "Palm"]) {
      const o = plant({ kind }), sc = S.withDefaults({ objs: [o], wind: 0, wxWind: 60 }), a = PL.swayed(o, sc, 2), b = PL.swayed(o, sc, 2), c = PL.swayed(o, sc, 3.1), v = o.mesh.v; assert.deepStrictEqual(a, b); assert.notDeepStrictEqual(a, c);
      let top = 0, foot = 0, along = 0, over = 0; for (let i = 0; i < v.length; i += 3) { const d = Math.hypot(a[i] - v[i], a[i + 1] - v[i + 1], a[i + 2] - v[i + 2]) * o.s, y = (v[i + 1] + o.mesh.hy) / 2 / o.mesh.hy; if (y < 0.02) foot = Math.max(foot, d); if (y > 0.8) top = Math.max(top, d); along += a[i] - v[i]; over += Math.abs(a[i + 2] - v[i + 2]); }
      assert.ok(top > 0.02 * PL.KINDS[kind].h * 0.5, kind + " tips move " + top); assert.ok(foot < top * 0.12, kind + " stays rooted: " + foot + " / " + top); assert.ok(Math.abs(along) > over * 0.5, kind + " goes with the wind");
      const turned = Object.assign({}, o, { ry: 90 }), q = PL.swayed(turned, sc, 2); let z = 0, x = 0; for (let i = 0; i < v.length; i += 3) { x += Math.abs(q[i] - v[i]); z += Math.abs(q[i + 2] - v[i + 2]); } assert.ok(z > x, kind + " turned: the wind keeps its own direction");
    }
    const o = plant({ kind: "Fern", sway: 0 }); assert.strictEqual(PL.swayed(o, S.withDefaults({ objs: [o] }), 1), null);
  });
  await t("Plants: every corner lies in the leaf, the plain strip or the bark of its picture, and saves with the scene", () => {
    const SK = require(J + "/plantskin.js"), M = require(J + "/models.js"), cut = SK.PLAIN[0] / SK.W * 255, bark = SK.BARK[0] / SK.W * 255;
    for (const kind in PL.KINDS) {
      const m = PL.build({ kind, seed: 4 }).model, pu = m.pu; assert.strictEqual(m.skin, kind); assert.strictEqual(pu.length, m.f.length * 2); const parts = new Set();
      for (let i = 0; i < pu.length; i += 6) { const p = [0, 2, 4].map((k) => (pu[i + k] >= bark ? "bark" : pu[i + k] >= cut ? "plain" : "leaf")); assert.ok(p[0] === p[1] && p[1] === p[2], kind + ": a triangle across two parts"); parts.add(p[0]); }
      if (kind !== "Fern") assert.ok(parts.has("bark"), kind + " has bark or blades"); if (KINDS_WITH_LEAVES.includes(kind)) assert.ok(parts.has("leaf"), kind + " has leaves");
      const b = M.meshFromJSON(JSON.parse(JSON.stringify(M.meshToJSON(m)))); assert.strictEqual(b.skin, kind); assert.deepStrictEqual(b.pu, pu);
    }
    assert.strictEqual(M.meshFromJSON(M.meshToJSON(Object.assign({}, PL.build({ kind: "Oak" }).model, { pu: undefined, skin: undefined }))).skin, undefined, "a plant from 0.20 has none");
  });
  await t("Plants: the pictures: a leaf with a clear outside, solid bark that closes around the stem, both repeat upwards", () => {
    const SK = require(J + "/plantskin.js");
    for (const kind of ["Oak", "Pine", "Palm"]) {
      const s = SK.skin(kind), at = (x, y, c) => s.rgba[(y * s.w + x) * 4 + c], [a, b] = SK.LEAF; assert.strictEqual(SK.skin(kind), s, "made once"); let clear = 0, full = 0; for (let y = 0; y < s.h; y++) for (let x = a; x < b; x++) at(x, y, 3) > 90 ? full++ : clear++; assert.ok(clear > full * 0.5 && full > 5000, kind + " leaf " + full + " / " + clear);
      const x0 = Math.round(128 / 255 * s.w), x1 = Math.round(254 / 255 * s.w); let seam = 0, near = 0, top = 0; for (let y = 0; y < s.h; y++) { assert.strictEqual(at(x0 + 9, y, 3), 255); seam += Math.abs(at(x0, y, 1) - at(x1, y, 1)); near += Math.abs(at(x0, y, 1) - at(x0 + 2, y, 1)); } for (let x = x0; x < x1; x++) top += Math.abs(at(x, 0, 1) - at(x, s.h - 1, 1));
      assert.ok(seam / s.h < near / s.h + 4, kind + " seam " + seam / s.h + " against " + near / s.h); assert.ok(top / (x1 - x0) < 16, kind + " bark repeats upwards: " + top / (x1 - x0));
    }
    assert.strictEqual(SK.skin("Cactus"), null);
  });
  await t("Plants: saved scenes keep the plants and their wind", () => {
    const o = plant({ kind: "Bush", count: 3, area: 2, season: "Autumn" }), sc = S.withDefaults({ sky: "Noon", ground: true, objs: [o], cam: { yaw: 0, pitch: 5, dist: 6, fov: 45, tx: 0, ty: 0.6, tz: 0 } }), q = S.fromJSON(S.toJSON(sc)).objs[0]; assert.deepStrictEqual(q.plant, o.plant); assert.deepStrictEqual(q.mesh.sw, o.mesh.sw); assert.deepStrictEqual(q.mesh.v, o.mesh.v);
    assert.deepStrictEqual(PL.swayed(q, sc, 1), PL.swayed(o, sc, 1));
  });
};
