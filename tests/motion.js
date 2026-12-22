"use strict";
// Pixel Scape motion (0.17): the keyframe format, the curves, baked physics, clips, camera moves, and full rotation in the ray tracer.
const path = require("path"), assert = require("assert");
const J = path.join(path.resolve(__dirname, ".."), "plugins/worlds-brew/js");
module.exports = async function (t) {
  const MO = require(J + "/motion.js"), S = require(J + "/scene.js"), E = require(J + "/engine.js"), ED = require(J + "/editor.js"), M = require(J + "/models.js");
  const close = (a, b, e, msg) => assert.ok(Math.abs(a - b) <= (e || 1e-6), (msg || "") + " " + a + " vs " + b);
  const scene = () => S.withDefaults({ sky: "Noon", sunAz: 200, sunAlt: 32, haze: 0, fog: 0, fogH: 1, clouds: 0, water: false, ground: true, waterLvl: 0, cam: { yaw: 30, pitch: 16, dist: 16, fov: 45, tx: 0, ty: 1, tz: 0 }, objs: [S.obj("cube", 0, 1, 0, 1, "Gold"), S.light(1, 2, 3, "#FF0000", 100, 5)], name: "m" });

  await t("Motion: values hit their keys, hold outside them, and smooth curves never overshoot", () => {
    const m = MO.blank(); [[0, 0], [1, 10], [2, 10], [3, 4], [4, 20]].forEach(([a, v]) => MO.setKey(m, 7, "x", a, v)); const tr = MO.track(m, 7, "x");
    tr.k.forEach((k) => close(MO.valueAt(tr, k.t), k.v)); assert.strictEqual(MO.valueAt(tr, -1), 0); assert.strictEqual(MO.valueAt(tr, 99), 20);
    for (let q = 0; q < 1; q += 0.02) { const a = MO.valueAt(tr, q), b = MO.valueAt(tr, 1 + q), c = MO.valueAt(tr, 2 + q); assert.ok(a >= 0 && a <= 10 && Math.abs(b - 10) < 1e-9 && c <= 10 + 1e-9 && c >= 4 - 1e-9); }
    const s = MO.blank(); [[0, 0], [1, 1], [2, 2]].forEach(([a, v]) => MO.setKey(s, 7, "x", a, v)); const st = MO.track(s, 7, "x");
    close((MO.valueAt(st, 1.001) - MO.valueAt(st, 0.999)) / 0.002, 1, 1e-3, "passes through a middle key without stopping");
  });
  await t("Motion: every way of easing starts at one key and ends at the next", () => {
    for (const [e] of MO.EASES.concat([[[0.4, 0, 0.2, 1]]])) { const m = MO.blank(); MO.setKey(m, 7, "x", 1, 5, e); MO.setKey(m, 7, "x", 3, 9); const tr = MO.track(m, 7, "x"); close(MO.valueAt(tr, 1), 5); close(MO.valueAt(tr, 3), 9); if (e === "hold") assert.strictEqual(MO.valueAt(tr, 2.99), 5); if (e === "linear") close(MO.valueAt(tr, 2), 7); }
    const c = MO.blank(); MO.setKey(c, 7, "pcol", 0, "#ff0000"); MO.setKey(c, 7, "pcol", 2, "#0000FF"); const tr = MO.track(c, 7, "pcol"); assert.strictEqual(MO.valueAt(tr, 0), "#FF0000"); assert.strictEqual(MO.valueAt(tr, 2), "#0000FF"); assert.match(MO.valueAt(tr, 1), /^#[0-9A-F]{6}$/);
  });
  await t("Motion: turns convert both ways, and tumbling physics takes the short way between steps", () => {
    for (const o of [{ rx: 20, ry: 130, rz: -70 }, { rx: -80, ry: 5, rz: 170 }, { rx: 0, ry: 45, rz: 0 }, { rx: 90, ry: 30, rz: 0 }]) { const a = MO.rotMat(o); [MO.matDeg(a), MO.quatDeg(MO.degQuat(o))].forEach((b) => MO.rotMat(b).forEach((v, i) => close(v, a[i], 1e-5))); }
    const sc = scene(), id = sc.objs[0].id, q0 = MO.degQuat({ rx: 0 }), q1 = MO.degQuat({ rx: 60 }).map((v) => -v);
    MO.bake(MO.ensure(sc), id, "quat", { t0: 1, fps: 10, v: [...q0, ...q1] }); MO.bake(sc.motion, id, "y", { t0: 1, fps: 10, v: [5, 3] });
    MO.pose(sc, 1.05); close(sc.objs[0].rx, 30, 1e-6); close(sc.objs[0].y, 4); MO.pose(sc, 0); close(sc.objs[0].y, 5); const at = MO.sceneAt(sc, 1.05); close(at.objs[0].y, 4); assert.strictEqual(at.objs[0].id, id); close(sc.objs[0].y, 5, 0, "the live scene stays"); MO.pose(sc, 9); close(sc.objs[0].rx, 60, 1e-6); close(sc.objs[0].y, 3);
  });
  await t("Motion: saves with the scene, follows its objects to their new ids, and old scenes are untouched", () => {
    const sc = scene(), id = sc.objs[1].id; assert.ok(!("motion" in S.fromJSON(S.toJSON(sc))));
    MO.setKey(MO.ensure(sc), id, "pow", 0, 10); MO.setKey(sc.motion, id, "pow", 2, 90, "bounce"); MO.setKey(sc.motion, 999999, "x", 0, 1); MO.keyCamera(sc, 1); MO.setStrips(sc.motion, id, [{ clip: "walk", start: 0, length: 2 }]); sc.motion.look = id;
    const b = S.fromJSON(S.toJSON(sc)), n = b.objs[1].id; assert.notStrictEqual(n, id); assert.strictEqual(b.motion.look, n); assert.deepStrictEqual(MO.track(b.motion, n, "pow").k, [{ t: 0, v: 10, e: "auto" }, { t: 2, v: 90, e: "bounce" }]);
    assert.strictEqual(MO.strips(b.motion, n)[0].speed, 1); assert.strictEqual(b.motion.tracks.filter((q) => q.on === 999999).length, 0); assert.strictEqual(b.motion.tracks.filter((q) => q.on === "cam").length, 7);
  });
  await t("Motion: broken or hostile motion data is cleaned, never trusted", () => {
    for (const bad of [null, 3, "x", { tracks: 5 }, { tracks: [null, { on: "cam" }, { on: "cam", p: "__proto__", k: [{ t: 0, v: 1 }] }, { on: 1, p: "x", k: [{ t: NaN, v: 1 }, { t: 1, v: "a" }] }, { on: 1, p: "quat", bake: { v: [1, 2] } }, { on: 1, p: "x", bake: { v: [1, null] } }] }]) assert.deepStrictEqual(MO.clean(bad).tracks, []);
    const c = MO.clean({ fps: 1e9, dur: -4, shake: 900, tracks: [{ on: 1, p: "x", k: [{ t: 2, v: 1 }, { t: 0, v: 3, e: "nope" }] }] }); assert.deepStrictEqual([c.fps, c.dur, c.shake], [120, 0.1, 100]); assert.deepStrictEqual(c.tracks[0].k, [{ t: 0, v: 3, e: "auto" }, { t: 2, v: 1, e: "auto" }]);
  });
  await t("Motion: editing an animated value adds a key there; looking around does not change the film", () => {
    const sc = scene(), o = sc.objs[0], m = MO.ensure(sc); MO.setKey(m, o.id, "x", 0, 0); MO.setKey(m, o.id, "x", 2, 4); MO.keyCamera(sc, 0);
    MO.pose(sc, 1); assert.strictEqual(MO.record(sc, 1), 0, "nothing changed"); o.x = 9; o.z = 5; sc.cam.yaw = 77; assert.strictEqual(MO.record(sc, 1), 1); assert.strictEqual(MO.track(m, o.id, "x").k.length, 3); assert.strictEqual(MO.track(m, o.id, "z"), null); assert.strictEqual(MO.track(m, "cam", "yaw").k.length, 1);
    const copy = MO.clone(m); MO.track(m, o.id, "x").k[0].v = 50; assert.strictEqual(MO.track(copy, o.id, "x").k[0].v, 0, "undo copies are separate");
  });
  await t("Motion: Record keys what changed since the edit before, from where it was; duplicates take their moves along; deleted objects leave none", () => {
    const sc = scene(), o = sc.objs[0], before = MO.sceneAt(sc, 0); o.x = 5; o.y += 0.0002; sc.sunAlt = 60; o.mat = "Matte"; o.refl = 0.4; assert.strictEqual(MO.recordAll(before, sc, 2), 2);
    assert.deepStrictEqual(MO.track(sc.motion, o.id, "x").k.map((k) => [k.t, k.v]), [[0, 0], [2, 5]]); assert.deepStrictEqual(MO.track(sc.motion, "scene", "sunAlt").k.map((k) => k.v), [32, 60]);
    const d = ED.duplicate(sc, o); assert.deepStrictEqual(MO.track(sc.motion, d.id, "x").k.map((k) => +k.v.toFixed(3)), [2.2, 7.2]); ED.remove(sc, o); MO.prune(sc); assert.ok(!MO.track(sc.motion, o.id, "x") && MO.track(sc.motion, d.id, "x"));
    for (const n in MO.CLIPS) { MO.applyClip(sc, d.id, MO.CLIPS[n], { at: 0 }); MO.pose(sc, 0.4); assert.ok(d.s > 0 && Number.isFinite(d.y), n); } for (const n in MO.SUN_MOVES) { MO.sunMove(sc, n); MO.pose(sc, 2.5); assert.ok(sc.sunAlt > -3 && sc.sunAlt <= 60, n); }
  });
  await t("Motion: keys slide together, stay on frames and inside the film", () => {
    const m = MO.blank(); [0, 1, 2].forEach((q) => MO.setKey(m, 1, "x", q, q)); const tr = MO.track(m, 1, "x"); MO.moveKeys(m, tr.k.slice(1).map((key) => ({ tr, key })), 0.51); assert.deepStrictEqual(tr.k.map((k) => +k.t.toFixed(3)), [0, 1.5, 2.5]);
    MO.moveKeys(m, [{ tr, key: tr.k[2] }], 99); assert.strictEqual(tr.k[2].t, 5); MO.moveKeys(m, [{ tr, key: tr.k[2] }], -3.5); assert.strictEqual(tr.k.length, 2, "landing on a key replaces it"); assert.deepStrictEqual(MO.keyTimes(m), [0, 1.5]);
  });
  await t("Motion: clips land on the object, repeat, and copies carry their moves", () => {
    const sc = scene(), o = sc.objs[0]; o.y = 3; o.ry = 10;
    MO.applyClip(sc, o.id, { name: "hop", dur: 1, tracks: [{ p: "y", how: "add", k: [{ t: 0, v: 0 }, { t: 0.5, v: 2 }, { t: 1, v: 0 }] }, { p: "ry", how: "add", k: [{ t: 0, v: 0, e: "linear" }, { t: 1, v: 360, e: "linear" }] }, { p: "s", how: "times", k: [{ t: 0, v: 1 }, { t: 1, v: 1.5 }] }] }, { at: 1, times: 5 });
    assert.strictEqual(sc.motion.dur, 6); MO.pose(sc, 1.5); close(o.y, 5); MO.pose(sc, 6); close(o.y, 3); close(o.ry, 1810); close(o.s, 1.5);
    MO.copyTracks(sc.motion, o.id, 555); assert.strictEqual(sc.motion.tracks.filter((q) => q.on === 555).length, 3); MO.dropObject(sc.motion, o.id); assert.strictEqual(sc.motion.tracks.length, 3);
  });
  await t("Motion: camera moves run the whole length; dolly zoom keeps the subject the same size; hand-held is never saved", () => {
    for (const name in MO.CAM_MOVES) { const sc = scene(); MO.cameraMove(sc, name); const seen = new Set(); for (const q of [0, 2.5, 5]) { MO.pose(sc, q); const c = sc.cam; assert.ok(Object.values(c).every(Number.isFinite), name); seen.add(JSON.stringify(c)); } assert.ok(seen.size >= 2, name + " moves"); }
    const sc = scene(), size = (c) => c.dist * Math.tan(c.fov * Math.PI / 360), a = size(sc.cam); MO.cameraMove(sc, "Dolly zoom"); for (let q = 0; q <= 5; q += 0.25) { MO.pose(sc, q); close(size(sc.cam) / a, 1, 0.01, "at " + q); }
    sc.motion.shake = 100; sc.motion.look = sc.objs[0].id; sc.objs[0].x = 6; const keep = JSON.stringify(sc.cam), c = MO.cameraAt(sc, 1.3); assert.strictEqual(JSON.stringify(sc.cam), keep); assert.ok(Math.abs(c.tx - 6) < 1 && c.yaw !== sc.cam.yaw); assert.deepStrictEqual(MO.cameraAt(sc, 1.3), c, "the same every time");
  });
  await t("Motion: a tipped object is drawn tipped by the ray tracer (solids and models alike) and rests on the ground", async () => {
    const mask = async (o) => { const sc = S.withDefaults({ sky: "Noon", sunAz: 200, sunAlt: 32, haze: 0, fog: 0, fogH: 1, clouds: 0, water: false, ground: false, waterLvl: 0, objs: [o] }); const r = await E.render(sc, { yaw: 0, pitch: 0, dist: 8, fov: 45, tx: 0, ty: 0, tz: 0 }, 48, 48, { passes: true }); return r; };
    const box = (r) => { let x0 = 99, x1 = -1, y0 = 99, y1 = -1; r.ids.forEach((v, i) => { if (v === 0) { const x = i % 48, y = (i / 48) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } }); return [x1 - x0, y1 - y0]; };
    const tall = (e) => S.obj("cylinder", 0, 0, 0, 0.8, "Matte", Object.assign({ sy: 2.5 }, e)), a = box(await mask(tall({}))), b = box(await mask(tall({ rz: 90 }))); assert.ok(a[1] > a[0] * 2 && b[0] > b[1] * 2, a + " / " + b);
    const pawn = (e) => S.obj("mesh", 0, 0, 0, 1.6, "Matte", Object.assign({ mesh: M.SAMPLES.pawn }, e)), p = box(await mask(pawn({}))), q = box(await mask(pawn({ rz: 90 }))); assert.ok(p[1] > p[0] && q[0] > q[1], p + " / " + q);
    const sc = scene(), o = sc.objs[0]; o.rz = 45; ED.dropToGround(sc, o); close(o.y, Math.SQRT2, 1e-3); o.rz = 0; ED.dropToGround(sc, o); close(o.y, 1, 1e-3);
  });
  await t("Motion: the sky follows the sun: high sun keeps every sky as it was, sunset reddens, night falls smoothly", () => {
    const at = (sky, sunAlt) => S.skyAt({ sky, sunAlt }), lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    for (const n in S.SKIES) for (const a of [20, 35, 90]) assert.deepStrictEqual(at(n, a), S.SKIES[n], n);
    for (const n of ["Dawn", "Dusk", "Alien"]) assert.deepStrictEqual(at(n, 5), S.SKIES[n], n + " keeps its own low sun");
    assert.deepStrictEqual(at("Night", -30), S.SKIES.Night, "the moon stays");
    assert.ok(at("Noon", 2).hor[0] / at("Noon", 2).hor[2] > 3 && at("Noon", 30).hor[0] < at("Noon", 30).hor[2], "blue by day, red at sunset");
    for (const n of ["Noon", "Dawn", "Dusk", "Alien"]) {
      assert.deepStrictEqual(at(n, -20).sun, [0, 0, 0]); assert.ok(lum(at(n, -20).zen) < 0.03, n + " is dark at night");
      for (let a = 25; a > -16; a -= 0.25) { const p = at(n, a), q = at(n, a - 0.25); for (const k in p) p[k].forEach((v, i) => assert.ok(Math.abs(v - q[k][i]) < 0.06, `${n} ${k} jumps at ${a}`)); assert.ok(lum(q.sun) <= lum(p.sun) + 1e-9, n + " sun only dims"); }
    }
    const own = JSON.stringify(S.SKIES); at("Noon", 40).zen[0] = 9; assert.strictEqual(JSON.stringify(S.SKIES), own, "gives copies");
  });
  await t("Camera path: points go where they are put, keep their aim and full circles, and nothing else moves", () => {
    const CP = require(J + "/campath.js"), at = (sc, q) => CP.posOf(CP.camAt(sc, q)), same = (a, b, e) => ["x", "y", "z"].forEach((k) => close(a[k], b[k], e || 1e-6, k));
    const sc = scene(), cam0 = JSON.stringify(sc.cam); assert.deepStrictEqual([CP.samples(sc, 10), CP.points(sc)], [[], []]); assert.strictEqual(CP.append(sc, 2), 0); sc.cam.yaw = 100; assert.strictEqual(CP.append(sc, 2), 2); sc.cam.dist = 9; assert.strictEqual(CP.append(sc, 2), 4); sc.cam.yaw = 170; assert.strictEqual(CP.append(sc, 2), 6); assert.strictEqual(sc.motion.dur, 6, "the film grows");
    const was = CP.points(sc), seen = JSON.stringify(sc.cam); assert.ok(CP.moveTo(sc, 2, { x: 5, y: 3, z: -4 })); same(at(sc, 2), { x: 5, y: 3, z: -4 }); const now = CP.points(sc); same(now[1].aim, was[1].aim); [0, 2, 3].forEach((i) => same(now[i].pos, was[i].pos)); assert.strictEqual(JSON.stringify(sc.cam), seen, "the view stays"); assert.notStrictEqual(seen, cam0);
    CP.aimAt(sc, 4, { x: 1, y: 2, z: 3 }); const p = CP.points(sc)[2]; same(p.pos, was[2].pos); same(p.aim, { x: 1, y: 2, z: 3 }); assert.ok(!CP.moveTo(sc, 4, { x: 1, y: 2, z: 3 }), "not onto its own aim");
    const n = CP.insert(sc, 3), before = CP.times(sc.motion); assert.strictEqual(n, 3); assert.strictEqual(CP.insert(sc, 3), null); assert.deepStrictEqual(before, [0, 2, 3, 4, 6]); CP.remove(sc, 3); assert.deepStrictEqual(CP.times(sc.motion), [0, 2, 4, 6]);
    const end = CP.close(sc); assert.strictEqual(end, 8); same(at(sc, 8), at(sc, 0)); assert.strictEqual(CP.close(sc), null); [0, 2, 4, 6, 8].forEach((q) => CP.remove(sc, q)); assert.strictEqual(sc.motion.tracks.length, 0, "no empty tracks");
    const o = scene(); MO.cameraMove(o, "Orbit"); const y = () => MO.track(o.motion, "cam", "yaw").k.map((k) => k.v); const e0 = at(o, 5); CP.moveTo(o, 5, { x: e0.x + 0.5, y: e0.y, z: e0.z }); assert.ok(y()[1] - y()[0] > 300, "still a full turn: " + y());
    o.motion.look = o.objs[0].id; MO.setKey(o.motion, o.objs[0].id, "x", 0, 0); MO.setKey(o.motion, o.objs[0].id, "x", 5, 10); close(CP.camAt(o, 5).tx, 10); CP.moveTo(o, 5, { x: 12, y: 4, z: 6 }); same(at(o, 5), { x: 12, y: 4, z: 6 });
  });
  await t("Camera path: even speed shares time by distance and keeps every point", () => {
    const CP = require(J + "/campath.js"), sc = scene(); Object.assign(sc.cam, { yaw: 0, pitch: 10, dist: 10 }); [[0, 0], [4, 10], [5, 90], [6, 180]].forEach(([q, yaw]) => { sc.cam.yaw = yaw; MO.keyCamera(sc, q); });
    const pace = () => { const P = CP.samples(sc, 60).slice(6, -6), v = P.slice(1).map((p, i) => Math.hypot(p.x - P[i].x, p.y - P[i].y, p.z - P[i].z)); return Math.max(...v) / Math.max(1e-6, Math.min(...v)); }, a = pace(), P = CP.points(sc).map((p) => p.pos); assert.ok(CP.even(sc)); const b = pace(), T = CP.times(sc.motion);
    assert.ok(b < 3 && b < a / 3, a + " -> " + b); assert.strictEqual(T.length, 4); assert.deepStrictEqual([T[0], T[3]], [0, 6]); T.forEach((q) => close(q * 30, Math.round(q * 30), 1e-6)); CP.points(sc).forEach((p, i) => ["x", "y", "z"].forEach((k) => close(p.pos[k], P[i][k])));
    const still = scene(); [0, 1, 2].forEach((q) => MO.keyCamera(still, q)); assert.ok(!CP.even(still), "a camera that never travels has nothing to share");
  });
};
