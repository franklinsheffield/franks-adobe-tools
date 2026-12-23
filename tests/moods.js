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
    for (const fl of Object.keys(M.LAMPS)) { const o = { id: 5, type: "light", fl }, a = []; for (let i = 0; i < 400; i++) { const q = M.lampAt(o, i / 24); assert.ok(q.k >= 0 && q.k < 1.8 && q.hue >= 0 && q.hue < 1, fl + " " + q.k); a.push(q.k + q.hue); assert.deepStrictEqual(M.lampAt(o, i / 24), q); } const span = Math.max(...a) - Math.min(...a); assert.ok(fl === "Steady" || fl === "Music" ? span === 0 : span > 0.2, fl + " " + span); assert.strictEqual(M.lampAt(Object.assign({}, o, { flAmt: 0 }), 1.3).k, 1); }
    let on = 0; for (let i = 1; i < 240; i++) if (M.lampAt({ fl: "Strobe" }, i / 24).k > M.lampAt({ fl: "Strobe" }, (i - 1) / 24).k) on++; assert.ok(on <= 20, "at most two flashes a second at speed 1: " + on);
    assert.strictEqual(M.turnHue("#FF0000", 1 / 3), "#00FF00"); const s = scene(); s.objs.push(S.light(0, 1, 0, "#FF0000", 200, 5, { fl: "Strobe" })); assert.strictEqual(M.lampsAt(s, 0.3).objs.at(-1).pow, 0); assert.strictEqual(s.objs.at(-1).pow, 200);
  });
  await t("Moods: light shapers are sound models that stand between the sun and the subject", () => {
    for (const k of Object.keys(M.SHAPERS)) { const q = M.shaper(k), m = MODELS.finishMesh(k, q.P, q.I); assert.ok(m.tris > 2, k); for (let i = 0; i < 2; i++) { let hi = 0; for (let j = i; j < m.v.length; j += 3) hi = Math.max(hi, Math.abs(m.v[j])); assert.ok(hi > 0.95, k + " fills its square"); } }
    const s = scene(), at = M.shaperAt(s), c = s.cam, d = [at.x - c.tx, at.y - c.ty, at.z - c.tz], n = Math.hypot(...d), D = Math.PI / 180; assert.ok(Math.abs(d[1] / n - Math.sin(Math.max(8, s.sunAlt) * D)) < 0.01); assert.ok(Math.abs(Math.atan2(d[0], d[2]) / D - ((s.sunAz + 180) % 360 - 180)) < 1);
  });
  await t("Moods along a film: they fade from one to the next, take edits at the playhead, and survive saving", () => {
    const s = scene(), start = s.sunPow, dusk = find("Moonlight"), neon = find("Neon night"); MO.ensure(s).dur = 10; MO.setMood(s, 4, dusk, 2); assert.deepStrictEqual(s.motion.moods.map((c) => [c.t, c.name]), [[0, "Start"], [4, "Moonlight"]], "the start keeps its own look"); MO.setMood(s, 5, neon, 2);
    const at = (v) => MO.sceneAt(s, v), kind = at(0).sky, look = at(0).camLook; assert.strictEqual(at(0).sunPow, start); assert.strictEqual(at(3.9).sunPow, start); assert.strictEqual(at(9).skyHor, neon.set.skyHor); assert.strictEqual(at(9).fxVig, neon.set.fxVig);
    let was = at(4).fxGlow; for (let v = 4; v <= 7.2; v += 0.05) { const q = at(v); assert.ok(Math.abs(q.fxGlow - was) < 4, "no jumps at " + v); was = q.fxGlow; assert.strictEqual(q.sky, kind); assert.strictEqual(q.camLook, look); }
    MO.pose(s, 9); s.fxVig = 77; assert.strictEqual(MO.record(s, 9), 1); assert.strictEqual(at(9).fxVig, 77); assert.strictEqual(at(3).fxVig, 0); assert.strictEqual(neon.set.fxVig, 34, "the ready-made mood is left alone"); assert.strictEqual(MO.record(MO.pose(s, 9), 9), 0);
    const old = MO.clone(s.motion), c = MO.editMood(s.motion, s.motion.moods[2], { t: 8 }); assert.strictEqual(c.t, 8); assert.strictEqual(old.moods[2].t, 5, "undo keeps the old list"); assert.ok(MO.moves(s));
    const lit = scene(); lit.fxBeams = 60; MO.ensure(lit).dur = 10; MO.setMood(lit, 5, neon, 1); assert.strictEqual(MO.sceneAt(lit, 9).fxBeams, 60, "beams stay on when a mood comes in");
    const back = S.fromJSON(S.toJSON(s)); assert.deepStrictEqual(back.motion.moods, s.motion.moods); assert.deepStrictEqual(MO.clean({ moods: [{ t: "x" }, { t: -1 }, null, { t: 1, set: { fxVig: 9e9 } }] }).moods.map((q) => [q.t, q.set.fxVig]), [[1, 100]]);
  });
  await t("Music: beats and parts of a track are found, lamps and picture follow them, and broken data is refused", () => {
    const MU = require(J + "/music.js"), R = 44100, a = new Float32Array(R * 4); for (let i = 0; i < a.length; i++) { const x = i / R, b = x % 0.5; a[i] = 0.7 * Math.sin(377 * b) * Math.exp(-b * 9) + (x > 2 ? 0.2 * Math.sin(50265 * x) : 0); }
    const m = MU.clean(Object.assign({ name: "Beat", file: "../beat.wav", from: 0 }, MU.analyse([a, a], R))); assert.strictEqual(m.n, 240); assert.ok(!/[/\\]/.test(m.file)); for (let k = 0; k < 8; k++) { assert.ok(MU.level(m, "Beat", k * 0.5 + 0.05) > 0.6, "hit " + k); assert.ok(MU.level(m, "Beat", k * 0.5 + 0.45) < 0.15, "rest " + k); }
    assert.ok(MU.level(m, "Treble", 1) < 0.1 && MU.level(m, "Treble", 3) > 0.7); assert.strictEqual(MU.level(m, "Bass", 99), 0); assert.strictEqual(MU.level(null, "Bass", 0), 0); assert.ok(MU.level(Object.assign({}, m, { from: 0.25 }), "Beat", 0.3) > 0.6, "a later start");
    const s = scene(); s.objs.push(S.light(0, 1, 0, "#FF0000", 200, 5, { fl: "Music", flBand: "Beat" })); assert.strictEqual(M.lampsAt(s, 1).objs.at(-1).pow, 200, "steady without a track"); MO.ensure(s).music = m; const pow = (v) => M.lampsAt(s, v).objs.at(-1).pow; assert.ok(pow(1.05) > 150 && pow(1.45) < 60);
    assert.ok(!M.active(s)); s.musGlow = 60; s.musLight = 50; assert.ok(M.active(s)); assert.ok(M.heard(s, 1.05).fxGlow > 35 && M.heard(s, 1.05).gain > 1.1 && M.heard(s, 1.45).gain < 1); assert.strictEqual(s.fxGlow, 0); M.apply(s, find("Noir"), 100, K); assert.strictEqual(s.musGlow, 60, "a mood keeps the music dials");
    const back = S.fromJSON(S.toJSON(s)); assert.deepStrictEqual(back.motion.music, m); for (const bad of [{}, { fps: 60, n: 240 }, Object.assign({}, m, { bass: "<b>" }), Object.assign({}, m, { n: 1e9 })]) assert.strictEqual(MU.clean(bad), null); assert.strictEqual(MU.level(MU.clean(Object.assign({ name: "x" }, MU.analyse([new Float32Array(R)], R))), "Beat", 0.5), 0, "silence stays dark");
  });
  await t("Mood from a photo: sky, sun and night are read from the picture, and each step brings the scene closer", () => {
    const PIC = require(J + "/moodpic.js"), W = 200, H = 112, paint = (f) => { const d = new Uint8Array(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = f(x / W, y / H); for (let i = 0; i < 3; i++) d[(y * W + x) * 4 + i] = Math.max(0, Math.min(255, c[i])); d[(y * W + x) * 4 + 3] = 255; } return { w: W, h: H, d }; };
    const sunset = paint((x, y) => (y > 0.6 ? [50, 35, 40] : Math.hypot((x - 0.75) * 1.78, y - 0.4) < 0.05 ? [255, 250, 220] : [60 + 300 * y, 70 + 110 * y, 140 - 90 * y])), q = PIC.read(sunset), g = PIC.guess(q, "Sunset", { fov: 40, pitch: 5, aspect: 1.78 }); assert.ok(g.set.sunRel < 180 && g.set.sunRel > 140, "the sun is on the right: " + g.set.sunRel); assert.ok(g.set.sunAlt < 15); const hor = M.rgb(g.set.skyHor), zen = M.rgb(g.set.skyZen); assert.ok(hor[0] > hor[2] && zen[2] > zen[0], "warm horizon, blue top");
    assert.strictEqual(PIC.guess(PIC.read(paint(() => [8, 10, 20]))).set.sky, "Night"); assert.ok(PIC.guess(PIC.read(paint(() => [0, 0, 0])))); const bars = PIC.read(paint((x, y) => (y < 0.12 || y > 0.88 ? [0, 0, 0] : [200, 200, 200]))); assert.ok(bars.avg > 0.75, "black bars are left out");
    const shot = PIC.read(paint((x, y) => [120, 130, 150 - 40 * y])), step = PIC.closer(g.set, q, shot, 0.7, true); assert.ok(step.set.camEV < 0, "darker, as the photo is"); assert.ok(step.set.fxContrast > 0); assert.ok(step.off > PIC.closer(g.set, q, q, 0.7, true).off); assert.deepStrictEqual(M.clean({ name: "x", set: step.set }).set, step.set, "inside the limits");
  });
};
