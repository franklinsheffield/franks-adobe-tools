"use strict";
// Illusion Lab 1.1: every look renders, and each illusion has the property that makes it work.
const assert = require("assert");
module.exports = async function (t) {
  const E = require("../plugins/illusion-lab/js/engine.js"), S = require("../plugins/illusion-lab/js/state.js");
  const lum = (d, i) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
  const W = 240, H = 180, src = E.demoImage(W, H);
  // a smooth ball in the middle, near = 1
  const ball = (w, h) => { const D = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) D[y * w + x] = Math.max(0, 1 - Math.hypot(x - w / 2, y - h / 2) / (h * 0.4)) ** 0.5; return D; };
  const opts = (p, w, h) => { const P = S.merge(S.DEFAULTS, p); P.scale = 1; P.fullW = w || W; P.fullH = h || H; return P; };
  const run = async (p, s) => { const q = s || src; return E.render(q, opts(p, q.w, q.h)); };

  await t("Illusion Lab: 26 looks render, are deterministic, opaque and keep transparency", async () => {
    assert.strictEqual(S.PRESETS.length, 26);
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
  await t("Illusion Lab Flow: steps run dark, shade, light, tint around the ring, and neighbouring wheels run opposite ways", async () => {
    const w = 400, h = 400, s = E.demoImage(w, h), L = S.DEFAULTS.look, hex = (v) => [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16)), C = [L.dark, L.shade, L.light, L.tint].map(hex);
    const lv = C.map((c) => lum(c, 0)); assert.ok(lv[0] < lv[1] && lv[1] < lv[3] && lv[3] < lv[2], "dark < shade < tint < light: " + lv.map(Math.round));
    const order = async (drift, cx, rad) => {
      const a = (await run({ style: "drift", photo: 0, drift: Object.assign({ layout: "wheels", flip: false }, drift) }, s)).layers[0].rgba, seq = []; let ok = 0, bad = 0;
      for (let k = 0; k < 3600; k++) { const an = k / 3600 * 2 * Math.PI, i = (Math.round(199.5 + rad * Math.sin(an)) * w + Math.round(cx + rad * Math.cos(an))) * 4, id = C.findIndex((c) => Math.abs(c[0] - a[i]) + Math.abs(c[1] - a[i + 1]) + Math.abs(c[2] - a[i + 2]) < 6); if (id >= 0 && id !== seq[seq.length - 1]) seq.push(id); }
      for (let i = 1; i < seq.length; i++) if ((seq[i] - seq[i - 1] + 4) % 4 === 1) ok++; else bad++;
      return ok / (ok + bad);
    };
    const one = await order({ wheels: 1, steps: 10 }, 199.5, 150), mid = await order({ wheels: 2, steps: 10 }, 199.5, 84);
    assert.ok(one > 0.9 && mid > 0.9, one + " " + mid);
    assert.ok(await order({ wheels: 4, steps: 8 }, 299.5, 44) < 0.1, "the wheel next door runs the other way");
  });
  // a square in the middle as the subject, like Select Subject gives
  const square = (w, h) => { const m = new Uint8Array(w * h); for (let y = h / 4; y < h * 3 / 4; y++) for (let x = w / 4; x < w * 3 / 4; x++) m[(y | 0) * w + (x | 0)] = 255; return { w, h, c: 1, data: m }; };
  await t("Illusion Lab Flow: with the photo mixed in, every lane keeps near-black and near-white, and a far look still shows the photo", async () => {
    for (const v of [40, 128, 215]) {                       // a dark, a middle and a light photo with one brighter half
      const w = 360, h = 240, data = new Uint8Array(w * h * 4); for (let i = 0; i < w * h; i++) { const k = (i % w) < w / 2 ? v : Math.min(255, v + 40); data[i * 4] = k; data[i * 4 + 1] = k * 0.8; data[i * 4 + 2] = k * 0.5; data[i * 4 + 3] = 255; }
      const a = (await run({ style: "drift", photo: 100, drift: { lanes: 12 } }, { w, h, c: 4, data })).layers[0].rgba; let bl = 0, wh = 0, l = 0, r = 0;
      for (let i = 0; i < w * h; i++) { const q = lum(a, i * 4); if (q < 12) bl++; if (q > 240) wh++; if (i % w < w / 2 - 30) l += q; else if (i % w > w / 2 + 30) r += q; }
      assert.ok(bl / (w * h) > 0.05 && wh / (w * h) > 0.05, v + ": black " + (bl / w / h).toFixed(3) + ", white " + (wh / w / h).toFixed(3)); assert.ok(r > l * 1.15, "the brighter half stays brighter");
    }
  });
  await t("Illusion Lab Flow: the subject runs against its background, or stays a plain photo", async () => {
    const w = 400, h = 400, s = Object.assign({}, E.demoImage(w, h), { subject: square(w, h) }), base = { style: "drift", photo: 0, drift: { lanes: 10, flip: true } };
    const a = (await run(base, s)).layers[0].rgba, b = (await run({ style: "drift", photo: 0, drift: { lanes: 10, flip: false } }, s)).layers[0].rgba; let inn = 0, out = 0;
    for (let y = 20; y < 380; y += 3) for (let x = 20; x < 380; x += 3) { const same = Math.abs(a[(y * w + x) * 4] - b[(y * w + x) * 4]) < 4, far = Math.max(Math.abs(x - 200), Math.abs(y - 200)); if (far < 85 && !same) inn++; if (far > 115 && !same) out++; }
    assert.ok(inn > 500 && out === 0, "changed inside " + inn + ", outside " + out);
    const c = (await run({ style: "drift", photo: 100, clear: true }, s)).layers[0].rgba; for (let y = 120; y < 280; y += 9) for (let x = 120; x < 280; x += 9) assert.ok(Math.abs(c[(y * w + x) * 4] - s.data[(y * w + x) * 4]) <= 1, "subject untouched");
    const none = await run(base, E.demoImage(w, h)); assert.ok(none.notes.some((q) => /No subject/.test(q)), "says so when there is no subject");
  });
  await t("Illusion Lab Hole: black in the middle fading out evenly, always larger than the subject; the glow fades to pure white", async () => {
    const w = 400, h = 400, data = new Uint8Array(w * h * 4).fill(170); for (let i = 3; i < data.length; i += 4) data[i] = 255; const s = { w, h, c: 4, data };
    const row = async (p, q) => { const a = (await run(p, q || s)).layers[0].rgba; return (x) => a[(200 * w + x) * 4]; };
    let f = await row({ style: "hole", hole: { dot: 0, behind: false } }), last = -1; assert.ok(f(200) < 3); for (let x = 200; x < 398; x++) { assert.ok(f(x) >= last - 1, "no step at " + x); last = f(x); } assert.ok(last > 140);
    f = await row({ style: "hole", hole: { kind: "glow", behind: false } }); assert.ok(f(200) > 253 && f(395) < f(290) && f(290) < 253, "glow");
    f = await row({ style: "hole", hole: { dot: 0, size: 15 } }, Object.assign({ subject: square(w, h) }, s)); assert.ok(f(200) === 170 && f(305) < 60, "dark shows around a large subject: " + f(305));
  });
  await t("Illusion Lab Lean in: every box has white and black edges, and neighbouring rings lean opposite ways", async () => {
    const w = 400, h = 400, data = new Uint8Array(w * h * 4).fill(128); for (let i = 3; i < data.length; i += 4) data[i] = 255; const a = (await run({ style: "loom" }, { w, h, c: 4, data })).layers[0].rgba, b = (await run({ style: "loom", loom: { tilt: 0 } }, { w, h, c: 4, data })).layers[0].rgba;
    let wh = 0, bl = 0; for (let i = 0; i < a.length; i += 4) { if (a[i] > 250) wh++; if (a[i] < 5) bl++; } assert.ok(wh > 800 && bl > 800 && Math.abs(wh - bl) / (wh + bl) < 0.2, wh + " white, " + bl + " black"); assert.notDeepStrictEqual(Buffer.from(a), Buffer.from(b));
  });
  await t("Illusion Lab Sparks: discs are at least 2x the lanes and 8x the squares in light, on dark and light photos", async () => {
    const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    for (const v of [20, 128, 250]) {
      const w = 330, h = 330, data = new Uint8Array(w * h * 4).fill(v); for (let i = 3; i < data.length; i += 4) data[i] = 255; const a = (await run({ style: "sparkle", photo: 100 }, { w, h, c: 4, data })).layers[0].rgba, at = (x, y) => lin(a[(Math.round(y) * w + Math.round(x)) * 4]), o = 164.5;
      assert.ok(at(o, o) > 0.98 && at(o, o) > 2 * at(o + 15, o) && at(o, o) > 8 * at(o + 15, o + 15) && at(o + 15, o) > 1.4 * at(o + 15, o + 15), v + ": " + [at(o, o), at(o + 15, o), at(o + 15, o + 15)].map((q) => q.toFixed(3)));
    }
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
  await t("Illusion Lab: preview and full size show the same design", async () => {
    const big = E.demoImage(720, 540);
    for (const p of [{ style: "drift", drift: { layout: "wheels", wheels: 2, steps: 10, flip: false } }, { style: "drift", photo: 100, drift: { lanes: 8 } }, { style: "sparkle", photo: 100 }, { style: "hole", photo: 100 }, { style: "bulge", bulge: { count: 8 } }, { style: "stripes", stripes: { count: 12, lift: 20 } }]) {
      const A = (await run(p, big)).layers[0].rgba, Q = opts(p, 720, 540); Q.scale = 1 / 3; const b = (await E.render(src, Q)).layers[0].rgba; let e = 0;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let m = 0; for (let v = 0; v < 3; v++) for (let u = 0; u < 3; u++) m += A[((y * 3 + v) * 720 + x * 3 + u) * 4]; e += Math.abs(m / 9 - b[(y * W + x) * 4]); }
      assert.ok(e / (W * H) < 22, p.style + " mean difference " + (e / (W * H)).toFixed(1));
    }
  });
};
