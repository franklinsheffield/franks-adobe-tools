"use strict";
// Pixel Scape moods: the settings, the strength dial, mood files, lamps over time and light shapers.
const path = require("path"), assert = require("assert");
const J = path.join(path.resolve(__dirname, ".."), "plugins/worlds-brew/js");

module.exports = async function (t) {
  const M = require(J + "/mood.js"), S = require(J + "/scene.js"), MO = require(J + "/motion.js"), E = require(J + "/engine.js"), MODELS = require(J + "/models.js"), K = S.SKIES;
  const scene = () => { const s = S.loadPreset("Chrome Garden"); s.cam.yaw = 30; return s; }, look = (s) => Object.fromEntries(M.KEYS.map((k) => [k, s[k]])), find = (n) => M.MOODS.find((m) => m.name === n);
  await t("Moods: every ready-made mood is whole, and turning one on, over another and off leaves the scene as it was", () => {
    assert.strictEqual(new Set(M.MOODS.map((m) => m.name)).size, M.MOODS.length); const s = scene(), before = look(s);
    for (const m of M.MOODS) { assert.deepStrictEqual(M.clean(m).set, m.set, m.name + " is inside the limits"); M.apply(s, m, 100, K); for (const k in m.set) if (k !== "sunRel") assert.strictEqual(s[k], m.set[k], m.name + " " + k); if (m.set.sunRel != null) assert.strictEqual(s.sunAz, (30 + m.set.sunRel) % 360); }
    M.remove(s, K); assert.deepStrictEqual(look(s), before); assert.ok(!M.active(s)); assert.ok(!("moodBase" in s));
  });
  await t("Moods: strength runs from the scene to the mood and back, and keeps what was moved by hand", () => {
    const s = scene(), before = look(s), set = (v) => { s.moodAmt = v; return M.tune(s, K); }; s.sunAz = before.sunAz = 350; M.apply(s, { name: "x", set: { sky: "Night", sunRel: 340, sunPow: 200, fxVig: 40, skyHor: "#FF0000" } }, 100, K); const full = look(s); assert.strictEqual(s.sunAz, 10);
    assert.ok(set(50)); assert.strictEqual(s.sunAz % 360, 0, "the short way round"); assert.strictEqual(s.sunPow, (before.sunPow + 200) / 2); assert.strictEqual(s.fxVig, 20); assert.ok(M.isHex(s.skyHor)); assert.ok(!set(50), "nothing to do");
    set(0); assert.deepStrictEqual(look(s), before); set(100); assert.deepStrictEqual(look(s), full); s.fxVig = 77; set(30); assert.strictEqual(s.fxVig, 77); M.apply(s, find("Dream"), 100, K); M.remove(s, K); assert.strictEqual(s.fxVig, 77); assert.strictEqual(s.sunPow, before.sunPow);
  });
  await t("Moods: files carry only known settings inside their limits, and travel with the scene file", () => {
    const s = scene(); M.apply(s, find("Neon night"), 60, K); const m = M.fromFile(M.toFile(M.capture(s, "Mine"))), q = scene(); q.cam.yaw = 200; M.apply(q, m, 100, K); assert.strictEqual(q.fxGlow, s.fxGlow); assert.strictEqual(q.skyZen, s.skyZen); assert.ok(Math.abs(((q.sunAz - 200) - (s.sunAz - 30)) % 360) < 0.11, "the sun keeps its place in the picture");
    const odd = M.clean({ name: "<b>../x</b>", set: { fxGrain: 9e9, fxWarm: "hot", sky: "Moon", sunCol: "red", objs: [], __proto__: { a: 1 }, fxVig: NaN } }); assert.deepStrictEqual(odd.set, { fxGrain: 100 }); assert.ok(!/[<>/\\]/.test(odd.name));
    assert.throws(() => M.fromFile("{}"), /not a Pixel Scape mood/); assert.throws(() => M.fromFile("x"), /not a Pixel Scape mood/); assert.throws(() => M.fromFile('{"kind":"pixel-scape-mood","v":2}'), /newer/);
    const back = S.fromJSON(S.toJSON(s)); assert.strictEqual(back.moodName, "Neon night"); back.moodAmt = 0; M.tune(back, K); assert.deepStrictEqual(look(back), look(scene()));
  });
  await t("Moods: own sky colours reach the ray tracer, and mood dials can be keyed over time", () => {
    const s = S.withDefaults({ sky: "Noon", sunAz: 0, sunAlt: 40, haze: 0, fog: 0, fogH: 1, clouds: 0, water: false, ground: false, objs: [], cam: { yaw: 0, pitch: -30, dist: 5, fov: 40, tx: 0, ty: 1, tz: 0 } }); assert.deepStrictEqual(S.skyOf(s), K.Noon); s.skyZen = s.skyHor = "#FF0000"; const k = S.skyOf(s); assert.deepStrictEqual(k.zen, [1, 0, 0]); assert.deepStrictEqual(k.amb, K.Noon.amb); assert.ok(E.compile(s));
    MO.setKey(MO.ensure(s), "scene", "fxVig", 0, 0); MO.setKey(s.motion, "scene", "fxVig", 2, 80); assert.ok(Math.abs(MO.sceneAt(s, 1).fxVig - 40) < 1);
  });
  await t("Moods: lamps change over time, the same way every time, and steady ones stay steady", () => {
    for (const fl of Object.keys(M.LAMPS)) { const o = { id: 5, type: "light", fl }, a = []; for (let i = 0; i < 400; i++) { const q = M.lampAt(o, i / 24); assert.ok(q.k >= 0 && q.k < 1.8 && q.hue >= 0 && q.hue < 1, fl + " " + q.k); a.push(q.k + q.hue); assert.deepStrictEqual(M.lampAt(o, i / 24), q); } const span = Math.max(...a) - Math.min(...a); assert.ok(fl === "Steady" ? span === 0 : span > 0.2, fl + " " + span); assert.strictEqual(M.lampAt(Object.assign({}, o, { flAmt: 0 }), 1.3).k, 1); }
    let on = 0; for (let i = 1; i < 240; i++) if (M.lampAt({ fl: "Strobe" }, i / 24).k > M.lampAt({ fl: "Strobe" }, (i - 1) / 24).k) on++; assert.ok(on <= 20, "at most two flashes a second at speed 1: " + on);
    assert.strictEqual(M.turnHue("#FF0000", 1 / 3), "#00FF00"); const s = scene(); s.objs.push(S.light(0, 1, 0, "#FF0000", 200, 5, { fl: "Strobe" })); assert.strictEqual(M.lampsAt(s, 0.3).objs.at(-1).pow, 0); assert.strictEqual(s.objs.at(-1).pow, 200);
  });
  await t("Moods: light shapers are sound models that stand between the sun and the subject", () => {
    for (const k of Object.keys(M.SHAPERS)) { const q = M.shaper(k), m = MODELS.finishMesh(k, q.P, q.I); assert.ok(m.tris > 2, k); for (let i = 0; i < 2; i++) { let hi = 0; for (let j = i; j < m.v.length; j += 3) hi = Math.max(hi, Math.abs(m.v[j])); assert.ok(hi > 0.95, k + " fills its square"); } }
    const s = scene(), at = M.shaperAt(s), c = s.cam, d = [at.x - c.tx, at.y - c.ty, at.z - c.tz], n = Math.hypot(...d), D = Math.PI / 180; assert.ok(Math.abs(d[1] / n - Math.sin(Math.max(8, s.sunAlt) * D)) < 0.01); assert.ok(Math.abs(Math.atan2(d[0], d[2]) / D - ((s.sunAz + 180) % 360 - 180)) < 1);
  });
};
