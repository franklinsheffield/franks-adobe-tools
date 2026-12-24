"use strict";
// Illusion Lab 1.0: every look renders, and each illusion has the property that makes it work.
const assert = require("assert");
module.exports = async function (t) {
  const E = require("../plugins/illusion-lab/js/engine.js"), S = require("../plugins/illusion-lab/js/state.js");
  const lum = (d, i) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
  const W = 240, H = 180, src = E.demoImage(W, H);
  // a smooth ball in the middle, near = 1
  const ball = (w, h) => { const D = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) D[y * w + x] = Math.max(0, 1 - Math.hypot(x - w / 2, y - h / 2) / (h * 0.4)) ** 0.5; return D; };
  const opts = (p, w, h) => { const P = S.merge(S.DEFAULTS, p); P.scale = 1; P.fullW = w || W; P.fullH = h || H; return P; };
  const run = async (p, s) => { const q = s || src; return E.render(q, opts(p, q.w, q.h)); };

  await t("Illusion Lab: 23 looks render, are deterministic, opaque and keep transparency", async () => {
    assert.strictEqual(S.PRESETS.length, 23);
    const holed = Object.assign({}, src, { data: Uint8Array.from(src.data) }); holed.data[3] = 0;
    for (const pr of S.PRESETS) {
      const a = await run(pr.p, holed), b = await run(pr.p, holed);
      a.layers.forEach((L, i) => { assert.ok(Buffer.compare(Buffer.from(L.rgba), Buffer.from(b.layers[i].rgba)) === 0, pr.name + " deterministic"); assert.strictEqual(L.rgba[3], 0, pr.name + " keeps holes"); assert.strictEqual(L.rgba[7], 255, pr.name); });
      const c = a.layers[a.layers.length - 1].rgba, seen = new Set(); for (let i = 0; i < c.length; i += 404) seen.add(c[i] + "," + c[i + 1] + "," + c[i + 2]);
      assert.ok(seen.size > 1, pr.name + " is not blank");
    }
  });
  await t("Illusion Lab Magic 3D: the hidden depth can be matched back out of the picture", async () => {
    const w = 640, h = 90, D = ball(w, h), s = { w, h, c: 4, data: E.demoImage(w, h).data, depth: D };
    const P = { style: "stereo", photo: 0, depth: { smooth: 0 }, stereo: { strips: 8, depth: 80, guide: false } }, a = (await run(P, s)).layers[0].rgba, Ew = w / 8;
    let n = 0, sx = 0, sy = 0, xx = 0, yy = 0, xy = 0;
    for (let y = 6; y < h - 6; y += 6) for (let x = Ew + 10; x < w - 10; x += 6) {
      let best = 1e9, bs = 0;
      for (let sp = Math.floor(Ew * 0.7); sp <= Ew + 1; sp++) { let e = 0; for (let v = -4; v <= 4; v += 2) for (let u = -8; u <= 8; u += 2) for (let k = 0; k < 3; k++) e += Math.abs(a[((y + v) * w + x + u) * 4 + k] - a[((y + v) * w + x + u - sp) * 4 + k]); if (e < best) { best = e; bs = sp; } }
      const d = 1 - bs / Ew, q = D[y * w + Math.round(x - Ew / 2)]; n++; sx += d; sy += q; xx += d * d; yy += q * q; xy += d * q;
    }
    const corr = (n * xy - sx * sy) / Math.sqrt((n * xx - sx * sx) * (n * yy - sy * sy));
    assert.ok(corr > 0.95, "near = shorter repeat, correlation " + corr.toFixed(3));
  });
  await t("Illusion Lab Fill in: most of the picture is pure grey, yet its local average keeps the photo's hues", async () => {
    const a = (await run({ style: "grid", grid: { count: 15 } })).layers[0].rgba; let grey = 0, dot = 0, na = 0, nb = 0;
    for (let i = 0; i < a.length; i += 4) if (Math.max(a[i], a[i + 1], a[i + 2]) - Math.min(a[i], a[i + 1], a[i + 2]) <= 2) grey++;
    assert.ok(grey / (W * H) > 0.3, "grey share " + (grey / (W * H)).toFixed(2));
    const B = 12;
    for (let by = 0; by + B <= H; by += B) for (let bx = 0; bx + B <= W; bx += B) {
      const m = [0, 0, 0], q = [0, 0, 0]; for (let y = by; y < by + B; y++) for (let x = bx; x < bx + B; x++) for (let k = 0; k < 3; k++) { m[k] += a[(y * W + x) * 4 + k]; q[k] += src.data[(y * W + x) * 4 + k]; }
      const l = lum(m, 0), l2 = lum(q, 0); for (let k = 0; k < 3; k++) { const u = m[k] - l, v = q[k] - l2; dot += u * v; na += u * u; nb += v * v; }
    }
    assert.ok(dot / Math.sqrt(na * nb) > 0.95, "hue match " + (dot / Math.sqrt(na * nb)).toFixed(3));
  });
  await t("Illusion Lab After: the negative carries the opposite colour of the photo, the second layer is grey, and Look puts it on top", async () => {
    const r = await run({ style: "after" }), g = r.layers[0].rgba, a = r.layers[1].rgba; let same = 0, all = 0;
    for (let i = 0; i < a.length; i += 4) {
      assert.ok(Math.max(g[i], g[i + 1], g[i + 2]) - Math.min(g[i], g[i + 1], g[i + 2]) <= 1, "grey photo is grey");
      const l = lum(a, i), q = lum(src.data, i); for (let k = 0; k < 3; k++) { const u = a[i + k] - l, v = src.data[i + k] - q; if (Math.abs(v) > 25 && Math.abs(u) > 5) { all++; if (u * v > 0) same++; } }
    }
    assert.ok(all > 1000 && same / all < 0.05, "same-sign share " + (same / all).toFixed(3));
    const s2 = await run({ style: "after", after: { show: "grey" } }); assert.deepStrictEqual(Buffer.from(s2.layers[1].rgba), Buffer.from(g));
  });
  await t("Illusion Lab Turn: steps run dark, shade, light, tint around the ring, and neighbouring wheels run opposite ways", async () => {
    const w = 400, h = 400, s = E.demoImage(w, h), L = S.DEFAULTS.look, hex = (v) => [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16)), C = [L.dark, L.shade, L.light, L.tint].map(hex);
    const lv = C.map((c) => lum(c, 0)); assert.ok(lv[0] < lv[1] && lv[1] < lv[3] && lv[3] < lv[2], "dark < shade < tint < light: " + lv.map(Math.round));
    const order = async (p, cx, rad) => {
      const a = (await run(p, s)).layers[0].rgba, seq = []; let ok = 0, bad = 0;
      for (let k = 0; k < 3600; k++) { const an = k / 3600 * 2 * Math.PI, i = (Math.round(199.5 + rad * Math.sin(an)) * w + Math.round(cx + rad * Math.cos(an))) * 4, id = C.findIndex((c) => Math.abs(c[0] - a[i]) + Math.abs(c[1] - a[i + 1]) + Math.abs(c[2] - a[i + 2]) < 6); if (id >= 0 && id !== seq[seq.length - 1]) seq.push(id); }
      for (let i = 1; i < seq.length; i++) if ((seq[i] - seq[i - 1] + 4) % 4 === 1) ok++; else bad++;
      return ok / (ok + bad);
    };
    const p = { style: "drift", photo: 0, drift: { wheels: 2, steps: 10 } };   // wheels at x = 199.5 and 399.5 (and -0.5)
    const one = await order({ style: "drift", photo: 0, drift: { wheels: 1, steps: 10 } }, 199.5, 150), mid = await order(p, 199.5, 85);
    assert.ok(one > 0.95 && mid > 0.95, one + " " + mid);
    assert.ok(await order({ style: "drift", photo: 0, drift: { wheels: 4, steps: 8 } }, 299.5, 44) < 0.1, "the wheel next door runs the other way");
  });
  await t("Illusion Lab Bulge: discs are bigger where the picture is near, and the grid never folds", async () => {
    const w = 300, h = 300, f = E._internal.bulgeField(ball(w, h), w, h, 1.5), dx = (x, y) => f.gx[y * w + x + 1] - f.gx[y * w + x], dy = (x, y) => f.gy[(y + 1) * w + x] - f.gy[y * w + x];
    assert.ok(dx(150, 150) < 0.75 && dx(20, 20) > 1, "centre " + dx(150, 150).toFixed(2) + ", corner " + dx(20, 20).toFixed(2));
    for (let y = 0; y < h - 1; y += 3) for (let x = 0; x < w - 1; x += 3) assert.ok(dx(x, y) > 0 && dy(x, y) > 0, "fold at " + x + "," + y);
  });
  await t("Illusion Lab Swell and Float: flat depth gives an even pattern; the subject changes it", async () => {
    const w = 200, h = 200, flat = { w, h, c: 4, data: new Uint8Array(w * h * 4).fill(255), depth: new Float32Array(w * h) }, near = Object.assign({}, flat, { depth: ball(w, h) });
    const p = { photo: 0, depth: { smooth: 0 }, stripes: { count: 20, lift: 60 } }, a = (await run(p, flat)).layers[0].rgba, b = (await run(p, near)).layers[0].rgba;
    let even = true; for (let y = 0; y < h; y++) for (let x = 1; x < w; x++) if (a[(y * w + x) * 4] !== a[y * w * 4]) even = false;
    assert.ok(even, "straight lines on a flat picture"); assert.notDeepStrictEqual(Buffer.from(a), Buffer.from(b));
    const f = (await run({ style: "float", photo: 0, depth: { smooth: 0 }, float: { count: 40 } }, near)).layers[0].rgba;
    const runs = (x0, y0, ddx, ddy) => { let c = 0; for (let k = 1; k < 50; k++) if ((f[((y0 + k * ddy) * w + x0 + k * ddx) * 4] > 128) !== (f[((y0 + (k - 1) * ddy) * w + x0 + (k - 1) * ddx) * 4] > 128)) c++; return c; };
    assert.ok(runs(76, 102, 1, 0) > runs(102, 76, 0, 1), "subject checks stand up"); assert.ok(runs(3, 12, 1, 0) < runs(12, 3, 0, 1), "background checks lie flat");
  });
  await t("Illusion Lab Endless: zooming in by one copy gives the same picture (a spiral also turns as it shrinks)", async () => {
    const w = 401, h = 401, s = E.demoImage(w, h);
    for (const twist of [0, 1, -2]) {
      const a = (await run({ style: "droste", droste: { size: 50, twist } }, s)).layers[0].rgba; let e = 0, n = 0;
      // one copy smaller = the complex factor 2^(-1/(1 + ib))
      const b = -twist * Math.log(2) / (2 * Math.PI), q = Math.log(2) / (1 + b * b), m = Math.exp(-q), cs = m * Math.cos(q * b), sn = m * Math.sin(q * b);
      for (let y = -190; y <= 190; y += 10) for (let x = -190; x <= 190; x += 10) { if (Math.hypot(x, y) < 40) continue; const i = ((200 + y) * w + 200 + x) * 4, j = (Math.round(200 + x * sn + y * cs) * w + Math.round(200 + x * cs - y * sn)) * 4; for (let k = 0; k < 3; k++) { e += Math.abs(a[i + k] - a[j + k]); n++; } }
      assert.ok(e / n < 8, "twist " + twist + " mean difference " + (e / n).toFixed(1));
    }
  });
  await t("Illusion Lab: preview and full size show the same design", async () => {
    const big = E.demoImage(720, 540);
    for (const p of [{ style: "drift", drift: { wheels: 2, steps: 10 } }, { style: "bulge", bulge: { count: 8 } }, { style: "stripes", stripes: { count: 12, lift: 20 } }]) {
      const A = (await run(p, big)).layers[0].rgba, Q = opts(p, 720, 540); Q.scale = 1 / 3; const b = (await E.render(src, Q)).layers[0].rgba; let e = 0;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let m = 0; for (let v = 0; v < 3; v++) for (let u = 0; u < 3; u++) m += A[((y * 3 + v) * 720 + x * 3 + u) * 4]; e += Math.abs(m / 9 - b[(y * W + x) * 4]); }
      assert.ok(e / (W * H) < 22, p.style + " mean difference " + (e / (W * H)).toFixed(1));
    }
  });
};
