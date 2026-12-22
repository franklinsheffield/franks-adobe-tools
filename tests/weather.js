"use strict";
// Pixel Scape weather: rain and snow follow from the time alone, stay put in the world, and hide behind things.
const path = require("path"), assert = require("assert");
const J = path.join(path.resolve(__dirname, ".."), "plugins/worlds-brew/js");
module.exports = async function (t) {
  const WX = require(J + "/weather.js"), S = require(J + "/scene.js"), E = require(J + "/engine.js");
  const cam = { yaw: 30, pitch: 8, dist: 14, fov: 50, tx: 0, ty: 1.5, tz: 0 }, sc = (o) => S.withDefaults(Object.assign({ sky: "Dusk", sunAz: 200, sunAlt: 12, haze: 0, fog: 0, fogH: 1, clouds: 0, objs: [] }, o));
  const grey = () => new Uint8Array(160 * 90 * 4).fill(40), changed = (a) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (a[i] !== 40) n++; return n; };

  await t("Weather: a scene without weather is left exactly as it was", () => {
    assert.ok(!WX.active(sc({}))); assert.deepStrictEqual(WX.drops(sc({}), cam, 1), []); assert.strictEqual(changed(WX.paint(grey(), 160, 90, sc({}), cam, 1)), 0);
  });
  await t("Weather: the same time gives the same drops; more weather gives more", () => {
    const a = WX.drops(sc({ rain: 60 }), cam, 2.5), b = WX.drops(sc({ rain: 60 }), cam, 2.5); assert.deepStrictEqual(a, b);
    const n = (s) => WX.drops(sc(s), cam, 0).reduce((q, g) => q + g.n, 0); assert.ok(n({ rain: 30 }) < n({ rain: 90 })); assert.ok(n({ rain: 50, snow: 50 }) > n({ snow: 50 }));
    for (const g of a) for (const v of g.pos) assert.ok(Number.isFinite(v));
  });
  await t("Weather: drops fall, and stay put in the world while the camera moves", () => {
    for (const kind of ["rain", "snow"]) {
      const s = sc({ [kind]: 100 }), a = WX.drops(s, cam, 1)[0], later = WX.drops(s, cam, 1.02)[0], moved = WX.drops(s, Object.assign({}, cam, { tx: 0.5 }), 1)[0]; let down = 0, still = 0;
      for (let i = 0; i < a.n; i++) { if (later.pos[i * 6 + 1] < a.pos[i * 6 + 1]) down++; if (Math.abs(moved.pos[i * 6] - a.pos[i * 6]) < 1e-3) still++; }
      assert.ok(down > a.n * 0.93, kind + " falls"); assert.ok(still > a.n * 0.95 && still < a.n, kind + " only wraps at the edge");
    }
  });
  await t("Weather: paint draws over the picture and things in front hide it", () => {
    for (const kind of ["rain", "snow"]) {
      const s = sc({ [kind]: 100 }), open = changed(WX.paint(grey(), 160, 90, s, cam, 1)), wall = changed(WX.paint(grey(), 160, 90, s, cam, 1, new Float32Array(160 * 90).fill(0.01))), sky = changed(WX.paint(grey(), 160, 90, s, cam, 1, new Float32Array(160 * 90).fill(-1)));
      assert.ok(open > 100, kind + " shows"); assert.strictEqual(wall, 0); assert.strictEqual(sky, open);
    }
    const lum = (sky, sunAlt) => { const p = WX.paint(grey().fill(0), 160, 90, sc({ sky, sunAlt, snow: 100 }), cam, 1); let m = 0; for (const v of p) m = Math.max(m, v); return m; }; assert.ok(lum("Night", 30) < lum("Noon", 40), "dim at night");
  });
  await t("Weather: fits the ray tracer's own picture and depth", async () => {
    const s = sc({ snow: 100, ground: true, cam, objs: [S.obj("sphere", 0, 1.5, 0, 1.5, "Matte")] }), r = await E.render(s, cam, 96, 54, { passes: true }), was = r.rgba.slice(); WX.paint(r.rgba, 96, 54, s, cam, 1, r.depth); assert.notDeepStrictEqual(r.rgba, was);
  });
};
