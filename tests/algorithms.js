"use strict";
// Output quality rules for the 2027-01 engine round: what the pictures must do, not how they are made.
const assert = require("assert"), path = require("path");
const R = (p) => require(path.join(__dirname, "..", p));
const canvas = (w, h, f) => { const d = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = f(x, y), i = (y * w + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; } return { w, h, c: 4, data: d }; };
module.exports = async (t) => {
  const M = R("shared/imgmath.js");
  for (const [name, dir] of [["Glow", "plugins/mobglow/js"], ["Glow in After Effects, Premiere and OBS", "ports/halo-3"]]) await t("Better output: " + name + " keeps a red sign red and the lit wall readable at full strength", async () => {
    const E = R(dir + "/engine.js"), S = R(dir + "/state.js"), w = 160, h = 120;
    const src = canvas(w, h, (x, y) => (x > 60 && x < 100 && y > 45 && y < 75 ? [255, 40, 30] : (x >> 3) & 1 ? [120, 110, 100] : [60, 55, 50]));
    const P = S.merge(S.DEFAULTS, { glow: { radius: 200, strength: 400, threshold: dir.startsWith("ports") ? 1 : 0.4 } }); P.scale = 1;
    const o = M.composite(await E.render(src, P), { type: "black" }, src), px = (x, y) => [0, 1, 2].map((c) => o[(y * w + x) * 3 + c]);
    const sign = px(80, 60); assert.ok(sign[0] > 240 && sign[1] < 215 && sign[2] < 215, "sign stays red: " + sign);
    const a = px(108, 60), b = px(116, 60), lit = Math.max(a[0], b[0]); assert.ok(lit < 254 && Math.abs(a[1] - b[1]) > 6, "stripes still show in the glow: " + a + " / " + b);
  });
  await t("Better output: Glow grows evenly with Radius (no steps)", async () => {
    const E = R("plugins/mobglow/js/engine.js"), S = R("plugins/mobglow/js/state.js"), w = 120, h = 80, src = canvas(w, h, (x, y) => (Math.hypot(x - 60, y - 40) < 5 ? [255, 255, 255] : [8, 8, 8]));
    const sums = []; for (let r = 100; r <= 112; r += 2) { const P = S.merge(S.DEFAULTS, { glow: { radius: r } }); P.scale = 1; const L = (await E.render(src, P)).layers.pop().rgba; let s = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (Math.hypot(x - 60, y - 40) > 9) s += L[(y * w + x) * 4]; sums.push(s); }
    const d = sums.slice(1).map((v, i) => v - sums[i]); assert.ok(Math.max(...d.map(Math.abs)) > 0, "Radius does something");
    const mean = d.reduce((a, b) => a + Math.abs(b), 0) / d.length; assert.ok(Math.max(...d.map(Math.abs)) < mean * 3, "no jump: " + d);
  });
  await t("Better output: Paint strokes stop at shape edges (Edge control), stencils have no crumbs", async () => {
    const E = R("plugins/paint-brew/js/engine.js"), S = R("plugins/paint-brew/js/state.js"), w = 240, h = 180;
    const disc = canvas(w, h, (x, y) => (Math.hypot(x - 120, y - 90) < 50 ? [200, 40, 40] : [235, 235, 225]));
    const miss = async (edges) => { const P = S.merge(S.DEFAULTS, { style: "oil", brush: { size: 50, detail: 2, edges }, texture: { impasto: 0, canvas: 0 }, colour: { saturation: 0 } }); P.scale = 1; const o = E.composite(await E.render(disc, P), { type: "white" }, disc); let e = 0; for (let i = 0; i < w * h; i++) e += (o[i * 3 + 1] < 140) !== (disc.data[i * 4 + 1] < 140) ? 1 : 0; return e; };
    const loose = await miss(0), held = await miss(90); assert.ok(held < loose, "fewer pixels over the edge: " + held + " vs " + loose);
  });
  await t("Better output: Datamosh moves the picture but leaves it readable", async () => {
    const E = R("plugins/decompressor/js/engine.js"), S = R("plugins/decompressor/js/state.js"), src = M.demoImage(240, 180);
    const look = S.PRESETS.find((p) => p.name === "Datamosh Drift"), run = async (amount) => { const P = S.merge(S.merge(S.DEFAULTS, look.p), { mosh: { amount } }); P.scale = 1; return (await E.render(src, P)).layers[0].rgba; };
    const a = await run(0), b = await run(35); let moved = 0; const n = 240 * 180; for (let i = 0; i < n; i++) if (Math.abs(a[i * 4] - b[i * 4]) + Math.abs(a[i * 4 + 1] - b[i * 4 + 1]) > 12) moved++;
    assert.ok(moved > n * 0.05 && moved < n * 0.45, "about a third of the picture moves, the rest stands: " + (moved / n).toFixed(2));
  });
  await t("Better output: Concentric rings draws rings around the picture's centre", async () => {
    const E = R("plugins/dithers-brew/js/engine.js"), S = R("plugins/dithers-brew/js/state.js"), w = 201, h = 201, src = canvas(w, h, () => [128, 128, 128]);
    const P = S.merge(S.DEFAULTS, S.PRESETS.find((p) => p.name === "Concentric rings").p); P.scale = 1; P.ppi = 300; const o = E.composite(await E.render(src, P), { type: "white" });
    let same = 0, all = 0; for (let r = 8; r < 95; r += 1) { const c = (a) => o[((100 + Math.round(Math.sin(a) * r)) * w + 100 + Math.round(Math.cos(a) * r)) * 3]; all++; if ([0, 1, 2, 3].every((q) => Math.abs(c(q * Math.PI / 2) - c(0)) < 30)) same++; }
    assert.ok(same / all > 0.95, "same ink at the same distance, in every direction: " + same + "/" + all);
  });
  await t("Better output: a sky-and-ground Chroma look on a full photo is coloured metal, not grey", async () => {
    const E = R("plugins/chrometone/js/engine.js"), S = R("plugins/chrometone/js/state.js"), src = canvas(160, 120, (x, y) => { const v = 120 + 60 * Math.sin(x / 9) * Math.cos(y / 11); return [v, v, v]; });
    const P = S.merge(S.DEFAULTS, S.PRESETS.find((p) => p.name === "Sunset Slab").p); P.scale = 1; const o = M.composite(await E.render(src, P), { type: "black" }, src); let sat = 0; for (let i = 0; i < 160 * 120; i++) sat += Math.max(o[i * 3], o[i * 3 + 1], o[i * 3 + 2]) - Math.min(o[i * 3], o[i * 3 + 1], o[i * 3 + 2]);
    assert.ok(sat / (160 * 120) > 30, "colour in the metal: " + (sat / 19200).toFixed(1));
  });
  await t("Better output: Subject chrome is a solid body, follows a depth map, and can drop the background", async () => {
    const E = R("plugins/chrometone/js/engine.js"), S = R("plugins/chrometone/js/state.js"), FX = R("plugins/chrometone/js/fx.js"), w = 160, h = 120, n = w * h;
    const subject = new Float32Array(n).map((_, i) => (Math.hypot(i % w - 80, ((i / w) | 0) - 60) < 42 ? 1 : 0)), src = Object.assign(canvas(w, h, () => [120, 120, 120]), { subject });
    const H = FX.inflate(subject, w, h), at = (x, y) => y * w + x; assert.ok(H[at(80, 60)] > H[at(105, 60)] && H[at(105, 60)] > H[at(118, 60)] && H[at(118, 60)] > 0 && H[at(10, 10)] === 0, "a dome: high in the middle, nothing outside");
    const run = async (surface, extra) => { const P = S.merge(S.DEFAULTS, S.merge(S.PRESETS.find((p) => p.name === "Subject Chrome").p, { surface, finish: { bloom: 0 } })); P.scale = 1; P.out.layers = "merged"; return E.render(Object.assign({}, src, extra), P); };
    const spread = (r) => { const o = E.composite(r, { type: "black" }); let lo = 255, hi = 0; for (let i = 0; i < n; i++) if (Math.hypot(i % w - 80, ((i / w) | 0) - 60) < 25) { lo = Math.min(lo, o[i * 3]); hi = Math.max(hi, o[i * 3]); } return hi - lo; };
    const solid = spread(await run({ body: 75 })); assert.ok(solid > 90, "light and dark run over the middle of the body: " + solid);
    const gone = E.composite(await run({ behind: "remove" }), { type: "black" }), kept = E.composite(await run({ behind: "keep" }), { type: "black" }); assert.strictEqual(gone[at(6, 6) * 3], 0); assert.ok(Math.abs(kept[at(6, 6) * 3] - 120) < 3, "the photo stays when it is kept");
    const depth = new Float32Array(n).map((_, i) => (i % w) / w), a = E.composite(await run({}), { type: "black" }), b = E.composite(await run({}, { depth }), { type: "black" }), c = E.composite(await run({}, { depth: depth.map((v) => v * 0.5 + 0.2), depthRange: [0.2, 0.7] }), { type: "black" }), d = E.composite(await run({}, { depth, depthRange: [0, 1] }), { type: "black" });
    const diff = (x, y) => x.reduce((q, v, i) => q + Math.abs(v - y[i]), 0) / x.length; assert.ok(diff(a, b) > 3, "the depth map shapes the metal"); assert.ok(diff(c, d) < 1, "a clip's depth range takes out brightness changes: " + diff(c, d));
  });
};
