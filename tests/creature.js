"use strict";
// Pixel Scape creatures, particles and footprints: bones for any model, moves that don't slide, effects that follow from the time alone.
const path = require("path"), assert = require("assert");
const J = path.join(path.resolve(__dirname, ".."), "plugins/worlds-brew/js");
// one closed skin round a body, four legs, a neck and a tail: a box lattice, so the finder has a surface to walk over
function beast() {
  const N = 40, part = (x, y, z) => { const seg = (a, b, r) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], t = Math.max(0, Math.min(1, ((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2))); return Math.hypot(x - a[0] - d[0] * t, y - a[1] - d[1] * t, z - a[2] - d[2] * t) < r; };
    return seg([0, 0, -0.4], [0, 0, 0.4], 0.2) || [[-0.22, 0.35], [0.22, 0.35], [-0.22, -0.35], [0.22, -0.35]].some(([lx, lz]) => seg([lx * 0.6, 0, lz], [lx * 1.5, -0.8, lz], 0.07)) || seg([0, 0.1, 0.4], [0, 0.6, 0.8], 0.09) || seg([0, 0, -0.4], [0, 0.1, -0.95], 0.06); };
  const at = new Map(), v = [], f = [], on = (i, j, k) => part((i + 0.5) / N * 2 - 1, (j + 0.5) / N * 2 - 1, (k + 0.5) / N * 2 - 1), id = (i, j, k) => { const q = i + "," + j + "," + k; if (!at.has(q)) { at.set(q, v.length / 3); v.push(i / N * 2 - 1, j / N * 2 - 1, k / N * 2 - 1); } return at.get(q); };
  const face = (a, b, c, d) => f.push(a, b, c, a, c, d);
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) for (let k = 0; k < N; k++) { if (!on(i, j, k)) continue; const p = (a, b, c) => id(i + a, j + b, k + c);
    if (!on(i + 1, j, k)) face(p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), p(1, 0, 1)); if (!on(i - 1, j, k)) face(p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0)); if (!on(i, j + 1, k)) face(p(0, 1, 0), p(0, 1, 1), p(1, 1, 1), p(1, 1, 0));
    if (!on(i, j - 1, k)) face(p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1)); if (!on(i, j, k + 1)) face(p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1)); if (!on(i, j, k - 1)) face(p(0, 0, 0), p(0, 1, 0), p(1, 1, 0), p(1, 0, 0)); }
  return { v: new Float32Array(v), f: new Uint32Array(f), tris: f.length / 3 };
}
module.exports = async function (t) {
  const CR = require(J + "/creature.js"), PT = require(J + "/particles.js"), FS = require(J + "/footsteps.js"), S = require(J + "/scene.js"), MO = require(J + "/motion.js"), mesh = beast(), rig = CR.guess(mesh, {}), c = CR.load(mesh, rig);
  const one = (clip, length = 4) => [{ clip: "creature:" + clip, start: 0, length, from: 0, speed: 1, blend: 0 }], finite = (a) => { for (const x of a) if (!Number.isFinite(x)) return false; return true; };

  await t("Creature: the bones of a four-legged model are found", () => {
    const legs = rig.limbs.filter((q) => q.role === "leg"); assert.strictEqual(legs.length, 4, JSON.stringify(rig.limbs.map((q) => q.role))); assert.ok(rig.body.length >= 2);
    for (const q of legs) assert.ok(q.pts[q.pts.length - 1][1] < -0.6, "a leg reaches the ground"); assert.deepStrictEqual(CR.clean(JSON.parse(JSON.stringify(rig))), CR.clean(rig)); assert.strictEqual(CR.clean({ body: [], limbs: "x" }), null);
  });
  await t("Creature: every move gives sound points, and standing still is the model itself", () => {
    assert.deepStrictEqual(Array.from(c.poseAt([], 0).positions), Array.from(mesh.v)); const moves = CR.movesFor(rig); assert.ok(moves.length > 5);
    for (const m of moves) for (const s of [0, 0.4, 1.7]) { const r = c.poseAt(one(m.id), s); assert.ok(finite(r.positions) && finite(r.normals), m.id); let far = 0; for (const x of r.positions) far = Math.max(far, Math.abs(x)); assert.ok(far < 6, m.id + " stays together: " + far); }
  });
  await t("Creature: walking feet that are down stay where they are", () => {
    const list = c.rig.limbs.map((q, i) => i).filter((i) => c.rig.limbs[i].role === "leg"), at = (i, s) => { const b = c.bonesAt(one("walk"), s), e = b.lines.filter((q) => q.limb === i).pop().b; return [e[0] + b.travel.x, e[1], e[2] + b.travel.z]; }; assert.ok(c.bonesAt(one("walk"), 3).travel.z > 0.2, "it gets somewhere"); let held = 0;
    for (const i of list) for (let s = 0.5; s < 3; s += 0.05) { const a = at(i, s), b = at(i, s + 0.02), low = Math.min(...list.map((k) => c.rig.limbs[k].pts[c.rig.limbs[k].pts.length - 1][1])); if (a[1] < low + 0.004 && b[1] < low + 0.004) { held++; assert.ok(Math.hypot(a[0] - b[0], a[2] - b[2]) < 0.006, "no sliding"); } } assert.ok(held > 40);
  });
  await t("Creature: tips follow late and settle, knees never turn over, and any moment can be asked for on its own", () => {
    const loose = CR.load(mesh, Object.assign({}, rig, { life: 1 })), stiff = CR.load(mesh, Object.assign({}, rig, { life: 0 })), tip = (k, role, s, clip) => k.bonesAt(one(clip), s).lines.filter((q) => q.role === role).pop().b; let far = 0; for (let s = 0.8; s < 1.6; s += 0.05) { const a = tip(loose, "neck", s, "roar"), b = tip(stiff, "neck", s, "roar"); far = Math.max(far, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])); } assert.ok(far > 0.05, "the head lags behind: " + far);
    const knee = (s) => loose.bonesAt(one("walk"), s).lines.filter((q) => q.role === "leg").map((q) => q.b); let was = knee(0.5); for (let s = 0.5 + 1 / 48; s < 3; s += 1 / 48) { const now = knee(s); now.forEach((p, k) => assert.ok(Math.hypot(p[0] - was[k][0], p[1] - was[k][1], p[2] - was[k][2]) < 0.16, "a jump at " + s.toFixed(2))); was = now; }
    const alone = Array.from(CR.load(mesh, rig).poseAt(one("walk"), 2.3).positions); for (const s of [0.1, 3, 1.2]) loose.poseAt(one("walk"), s); assert.deepStrictEqual(Array.from(loose.poseAt(one("walk"), 2.3).positions), alone);
  });
  await t("Creature: rigs, particles and footprints are saved with the scene, and bad ones are left out", () => {
    const o = Object.assign(S.obj("sphere", 0, 1, 0, 1), { emit: PT.make("Embers", { count: 77 }), steps: FS.make({ depth: 2 }) }), sc = S.withDefaults({ objs: [o, Object.assign(S.obj("sphere", 0, 1, 0, 1), { emit: { kind: "Nope" }, steps: 4 })] }), [a, b] = S.fromJSON(S.toJSON(sc)).objs;
    assert.strictEqual(a.emit.count, 77); assert.strictEqual(a.steps.depth, 2); assert.ok(!b.emit && !b.steps); assert.strictEqual(PT.make("Smoke", { count: 1e9 }).count, PT.MAX); assert.strictEqual(FS.make({ depth: -4, shape: "?" }).depth, 0);
  });

  await t("Particles: each kind follows from the time alone and fades out", () => {
    for (const kind of Object.keys(PT.KINDS)) { const o = Object.assign(S.obj("light", 0, 1, 0, 0.1), { id: 9, emit: PT.make(kind, { from: "Middle", start: 1, stop: 2 }) }), sc = S.withDefaults({ sky: "Dusk", objs: [o] }), at = (s) => PT.system(sc, o, s, null);
      assert.strictEqual(at(0.9).n, 0, kind + " waits"); const a = at(1.6), b = at(1.6); assert.ok(a.n > 0, kind); assert.deepStrictEqual(a.pos.slice(0, a.n * 3), b.pos.slice(0, b.n * 3)); assert.ok(finite(a.pos) && finite(a.size) && finite(a.col), kind); assert.strictEqual(at(60).n, 0, kind + " ends"); }
  });
  await t("Particles: dust takes the colour of a lamp beside it", () => {
    const o = Object.assign(S.obj("light", 0, 0.5, 0, 0.1), { id: 4, pow: 0, emit: PT.make("Dust") }), lamp = Object.assign(S.obj("light", 0, 1, 0, 0.1), { col: "#FF2000", pow: 80, range: 9 }), red = (list) => { const s = PT.system(S.withDefaults({ sky: "Night", objs: list }), o, 3, null); let r = 0, b = 0; for (let i = 0; i < s.n; i++) { r += s.col[i * 3]; b += s.col[i * 3 + 2]; } return r / b; }; assert.ok(red([o, lamp]) > red([o]) * 1.3);
  });

  const walker = () => Object.assign(S.obj("mesh", 1, 1, 2, 2), { id: 71, mesh, rig: { creature: rig }, ry: 90, steps: FS.make() }), film = (o, clip) => { const m = MO.blank(); m.dur = 3; MO.setStrips(m, o.id, one(clip, 3)); return m; };
  await t("Footprints: a walk leaves a trail the way it goes, a stand leaves only where it stands", () => {
    const o = walker(), L = FS.steps(o, c, film(o, "walk")), feet = new Set(L.map((p) => p.foot)); assert.ok(L.length > 8, "steps: " + L.length); assert.strictEqual(feet.size, 4); for (let i = 1; i < L.length; i++) assert.ok(L[i].t >= L[i - 1].t);
    for (const k of feet) { const F = L.filter((p) => p.foot === k); assert.ok(F[F.length - 1].x > F[0].x + 0.2, "turned a quarter, it walks along x"); } assert.ok(L.every((p) => finite([p.x, p.y, p.z, p.turn, p.long, p.wide]))); const still = walker(); still.id = 72; assert.strictEqual(FS.steps(still, c, film(still, "idle")).length, 4);
    const spot = walker(); spot.id = 73; spot.stay = true; const T = FS.steps(spot, c, film(spot, "walk")); assert.ok(Math.max(...T.map((p) => p.x)) - Math.min(...T.map((p) => p.x)) < 3.2, "on the spot");
  });
  await t("Footprints: marks lie on the ground under them, and nowhere without ground", () => {
    const slope = { p: [-9, -1.8, -9, 9, 1.8, -9, 9, 1.8, 9, -9, 1.8 * -1, 9], index: [0, 1, 2, 0, 2, 3], m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }, p = { x: 2, y: 0.5, z: 1, turn: 0.4, long: 0.3, wide: 0.12, t: 0 }, [q] = FS.drape([p], [slope], null);
    for (let i = 0; i < q.pos.length; i += 3) assert.ok(Math.abs(q.pos[i + 1] - q.pos[i] * 0.2) < 1e-4); assert.strictEqual(FS.drape([p], [], null)[0], null); assert.strictEqual(FS.drape([p], [], 0)[0], null, "too high over the flat ground"); assert.ok(FS.drape([Object.assign({}, p, { y: 0.05 })], [], 0)[0]);
    for (const s of FS.SHAPES.slice(1)) { assert.ok(FS.press(s, 0, s === "Claw" ? -0.25 : 0) < -0.4, s + " presses in"); const pic = FS.picture(s); let most = 0; for (let i = 0; i < pic.w; i++) most = Math.max(most, pic.rgba[i * 4 + 3], pic.rgba[(pic.w * (pic.h - 1) + i) * 4 + 3]); assert.ok(most < 12, s + " ends inside its picture"); }
  });
  await t("Footprints: each step kicks up dust once", () => {
    const o = walker(), L = FS.steps(o, c, film(o, "walk")), first = L.find((p) => p.hit > 0), at = (s) => FS.dust(o, L, s, () => 0).length; assert.strictEqual(at(-0.5), 0); assert.ok(at(first.t + 0.1) >= 1); assert.strictEqual(at(99), 0); o.steps = FS.make({ dust: 0 }); assert.strictEqual(at(first.t + 0.1), 0);
  });
};
module.exports.beast = beast;   // the app test uses the same model
