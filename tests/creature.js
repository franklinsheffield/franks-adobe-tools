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
  await t("Footprints: in settled snow a mark is a bank, a wall and a trodden floor, and nothing where no snow lies", () => {
    const step = (x, side) => ({ x, y: 0, z: 0, turn: 0, long: 0.3, wide: 0.12, t: 0, side }), lay = (S) => FS.drape(S, [], 0, FS.DEEP), per = (FS.DEEP.nu + 1) * (FS.DEEP.nv + 1), mid = (FS.DEEP.nv / 2) * (FS.DEEP.nu + 1) + FS.DEEP.nu / 2, full = () => 1;
    for (const s of FS.SHAPES.slice(1)) { const r = FS.trod(lay([step(0, 0)]), () => s, full, 1, 1), H = Array.from({ length: per }, (_, i) => r.pos[i * 3 + 1]), top = Math.max(...H); assert.ok(top > (s === "Boot" ? 0.03 : 0.015) && top < 0.06, s + ": the bank is " + top); assert.ok(H[0] < 0.004 && H[per - 1] < 0.004, s + " ends level with the snow around it"); if (s !== "Claw") assert.ok(H[mid] < top * 0.4, s + ": the floor lies lower"); assert.ok(r.index.length > 600 && r.ends[0] === r.index.length); assert.ok(finite(Array.from(r.pos))); }
    assert.strictEqual(FS.trod(lay([step(0, 0)]), () => "Boot", () => 0, 0.5, 1).index.length, 0); const two = FS.trod(lay([step(0, 0), step(0.1, 1)]), () => "Boot", full, 1, 1); assert.ok(two.pos[mid * 3 + 1] < 0.02 && two.pos[(per + mid) * 3 + 1] < 0.02, "the bank of one never fills the other"); assert.ok(two.ends[1] > two.ends[0]);
  });
  await t("Footprints: each step kicks up dust once", () => {
    const o = walker(), L = FS.steps(o, c, film(o, "walk")), first = L.find((p) => p.hit > 0), at = (s) => FS.dust(o, L, s, () => 0).length; assert.strictEqual(at(-0.5), 0); assert.ok(at(first.t + 0.1) >= 1); assert.strictEqual(at(99), 0); o.steps = FS.make({ dust: 0 }); assert.strictEqual(at(first.t + 0.1), 0);
  });
  await t("Creature: in a .glb the bones carry the skin exactly as the editor does, and a repeated move closes", () => {
    const G = require(J + "/glb.js"), n = mesh.f.length, W = c.weights, joints = new Uint16Array(n * 4), weights = new Float32Array(n * 4), points = new Float32Array(n * 3), normals = new Float32Array(n * 3); for (let i = 0; i < n; i++) { normals[i * 3 + 1] = 1; for (let k = 0; k < 3; k++) points[i * 3 + k] = mesh.v[mesh.f[i] * 3 + k]; for (let e = 0; e < 4; e++) { joints[i * 4 + e] = W.J[c.map[mesh.f[i]] * 4 + e]; weights[i * 4 + e] = W.K[c.map[mesh.f[i]] * 4 + e]; } }
    const mat = (a, [x, y, z, w]) => [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0, 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0, 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0, a[0], a[1], a[2], 1], rigged = { half: 1, bonesAt: (S0, s) => { const r = c.bonesAt(S0, s), M = r.lines.map((l) => mat(l.a, l.turn)); return { travel: r.travel, bones: c.bones.map((b, k) => ({ node: k, m: M[k], parent: b.up < 0 ? null : M[b.up] })) }; } };
    const clip = G.bake(rigged, one("roar"), 2, 30), up = (b) => (b.up < 0 ? b.a : b.a.map((v, k) => v - c.bones[b.up].a[k])), m = { name: "Beast", t: [0, 0, 0], q: [0, 0, 0, 1], s: [1, 1, 1], points, normals, mat: 0, skin: { joints, weights, bones: c.bones.map((b, k) => ({ name: "b" + k, up: b.up, t: up(b) })) }, clip };
    const { json, bin } = G.open(G.glb({ meshes: [m], materials: [{ name: "m", base: [1, 1, 1], metal: 0, rough: 1 }], pictures: [], lights: [], fps: 30, frames: 61 })), get = (i) => { const a = json.accessors[i], v = json.bufferViews[a.bufferView], w = { SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type], T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[a.componentType]; return new T(bin.slice(v.byteOffset, v.byteOffset + a.count * w * T.BYTES_PER_ELEMENT).buffer); };
    assert.strictEqual(json.skins.length, 1); const P = json.meshes[0].primitives[0].attributes, pos = get(P.POSITION), JT = get(P.JOINTS_0), WT = get(P.WEIGHTS_0), bind = get(json.skins[0].inverseBindMatrices); for (let i = 0; i < WT.length; i += 4) assert.strictEqual(WT[i] + WT[i + 1] + WT[i + 2] + WT[i + 3], 65535);
    // stand at one second, read back from the file's own keys
    const at = 1, A = json.animations.find((a) => a.name === "Characters"), now = json.nodes.map((q) => ({ t: q.translation || [0, 0, 0], q: q.rotation || [0, 0, 0, 1] })); for (const h of A.channels) { const s = A.samplers[h.sampler], T = get(s.input), V = get(s.output), w = h.target.path === "rotation" ? 4 : 3; let i = 0; while (i < T.length - 2 && T[i + 1] < at) i++; const u = (at - T[i]) / (T[i + 1] - T[i]); now[h.target.node][w === 4 ? "q" : "t"] = Array.from({ length: w }, (_, k) => V[i * w + k] * (1 - u) + V[(i + 1) * w + k] * u); }
    const mul4 = (a, b) => { const o = new Array(16).fill(0); for (let x = 0; x < 4; x++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[x * 4 + r] += a[k * 4 + r] * b[x * 4 + k]; return o; }, world = new Map(), go = (i, M) => { const l = Math.hypot(...now[i].q), W0 = mul4(M, mat(now[i].t, now[i].q.map((v) => v / l))); world.set(i, W0); (json.nodes[i].children || []).forEach((k) => go(k, W0)); }; json.scenes[0].nodes.forEach((i) => go(i, mat([0, 0, 0], [0, 0, 0, 1])));
    const bones = json.skins[0].joints.map((j, k) => mul4(world.get(j), bind.subarray(k * 16, k * 16 + 16))), want = c.poseAt(one("roar"), at).positions, box = (a) => { const b = [9, 9, 9, -9, -9, -9]; for (let i = 0; i < a.length; i++) { b[i % 3] = Math.min(b[i % 3], a[i]); b[i % 3 + 3] = Math.max(b[i % 3 + 3], a[i]); } return b; }, got = new Float32Array(pos.length);
    for (let i = 0; i < pos.length / 3; i++) for (let e = 0; e < 4; e++) { const w = WT[i * 4 + e] / 65535, M = bones[JT[i * 4 + e]]; if (w) for (let k = 0; k < 3; k++) got[i * 3 + k] += w * (M[k] * pos[i * 3] + M[4 + k] * pos[i * 3 + 1] + M[8 + k] * pos[i * 3 + 2] + M[12 + k]); }
    const a = box(got), b = box(want), rest = box(mesh.v); a.forEach((v, k) => assert.ok(Math.abs(v - b[k]) < 0.004, "side " + k + ": " + v + " / " + b[k])); assert.ok(a.some((v, k) => Math.abs(v - rest[k]) > 0.05), "and it has moved");
    const k = G.round(G.bake(rigged, one("walk", 9), 1.25 + 0.4, 30), 1.25); for (const q of k.bones) for (let j = 0; j < 4; j++) assert.ok(Math.abs(q.q[j] - q.q[q.q.length - 4 + j]) < 1e-9); assert.strictEqual(k.times.length, q0(k));
    function q0(r) { return r.bones[0].q.length / 4; }
  });
  await t("Games: the action sets, an enemy's numbers, and the arena's beast with its bones", () => {
    const G = require(J + "/game.js"), A = require(J + "/arena.js"), all = new Set(require(J + "/charmotion.js").allMoves().map((m) => m.id)), names = (l) => l.map((q) => q[0]);
    for (const set of Object.keys(G.SETS)) for (const q of G.movesOf("Player", set, "", true)) assert.ok(all.has(q[1]), q[1]); for (const a of G.ARMS) for (const q of G.movesOf("Enemy", "", a)) assert.ok(all.has(q[1]), q[1]);
    assert.ok(names(G.movesOf("Player", "Fighter")).includes("sword") && !names(G.movesOf("Player", "Explorer")).includes("jab")); assert.strictEqual(G.settings({ set: "x", health: 99 }).set, "Explorer"); assert.strictEqual(G.settings({ health: 99 }).health, 20);
    assert.deepStrictEqual(G.extras({ game: { role: "Enemy", health: 0, sees: "far", way: "Walks about", tint: "red" } }), { role: "Enemy", health: 1, might: 1, sees: 10, way: "Walks about", arms: "Fists", tint: "" });
    const b = A.brute(), e = new Map(); for (let i = 0; i < b.mesh.f.length; i += 3) for (let k = 0; k < 3; k++) { const q = b.mesh.f[i + k] + "," + b.mesh.f[i + (k + 1) % 3]; e.set(q, (e.get(q) || 0) + 1); } for (const [k, n] of e) assert.strictEqual(e.get(k.split(",").reverse().join(",")), n, "the skin is closed");
    const m = CR.creatureOf(b.mesh, CR.clean(b.rig)), can = new Set(CR.movesFor(m.rig).map((q) => q.id.slice(9))); for (const k of ["strike", "stomp", "roar", "rise", "run"]) assert.ok(can.has(k), k); for (const id of ["strike", "roar"]) assert.ok(finite(m.poseAt(one(id), 0.8).positions));
    assert.ok(G.check({ objs: [], game: { goal: "Beat everyone" } })[0].includes("no Enemy"));
  });
};
module.exports.beast = beast;   // the app test uses the same model
