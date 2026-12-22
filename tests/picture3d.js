"use strict";
// Pixel Scape pictures to 3D: hard lines (trace.js), shaded depth (relief.js) and the depth model's download.   TEST_ONLY="Picture 3D" node tests/run.js
const path = require("path"), fs = require("fs"), os = require("os"), assert = require("assert");
const ROOT = path.resolve(__dirname, ".."), J = path.join(ROOT, "plugins/worlds-brew/js");

module.exports = async function (t) {
  const X = require(J + "/trace.js"), R = require(J + "/relief.js"), T = require(J + "/text3d.js"), O = require(J + "/outline.js"), K = require(J + "/skeleton.js"), D = require(ROOT + "/apps/worlds-brew-app/depth/depth.js");
  const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, (m || "") + " " + a + " should be " + b);
  // a picture from a function of the place (0..1): [r, g, b, a], averaged over 4 x 4 points like a drawing program does
  function draw(w, h, fn) { const d = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = [0, 0, 0, 0]; for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) { const c = fn((x + (u + 0.5) / 4) / w, (y + (v + 0.5) / 4) / h), a = c[3] == null ? 1 : c[3]; for (let k = 0; k < 3; k++) s[k] += c[k] * a; s[3] += a; } for (let k = 0; k < 3; k++) d[(y * w + x) * 4 + k] = s[3] ? s[k] / s[3] : 0; d[(y * w + x) * 4 + 3] = s[3] / 16 * 255; } return { w, h, d }; }
  const white = [255, 255, 255], red = [200, 30, 40], blue = [20, 60, 160], black = [15, 15, 20], disc = (x, y, r) => Math.hypot(x - 0.5, y - 0.5) < r;
  function check(P, I) { const m = new Map(), n = P.length / 3; let v = 0; for (let i = 0; i < I.length; i += 3) { for (let k = 0; k < 3; k++) { const h = I[i + k] * n + I[i + (k + 1) % 3]; m.set(h, (m.get(h) || 0) + 1); } const q = (j) => [P[I[i + j] * 3], P[I[i + j] * 3 + 1], P[I[i + j] * 3 + 2]], a = q(0), b = q(1), c = q(2); v += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; }
    let open = 0; for (const [h, c] of m) if (m.get((h % n) * n + Math.floor(h / n)) !== c) open++; assert.strictEqual(open, 0, "sealed"); return v; }
  const area = (svg) => { const by = {}, r = O.readSVG(svg, { background: "Keep" }); assert.ok(r.apart); for (const it of O.flattenItems(r.items, true, null, true)) { let a = 0; for (const sh of O.shapes(it.paths)) for (const L of sh) a += K.area2(L) / 2; by[it.colour] = (by[it.colour] || 0) + Math.abs(a); } return Object.values(by).sort((a, b) => b - a); };

  await t("Picture 3D hard lines: areas keep their size, corners and colours; the background goes; thin lines and cut-outs", () => {
    const im = draw(300, 300, (x, y) => (disc(x, y, 0.15) ? blue : disc(x, y, 0.4) ? red : white)), r = X.trace(im, { style: "Colours" }), a = area(r.svg), ring = Math.PI * (0.16 - 0.0225), hole = Math.PI * 0.0225;
    assert.strictEqual(r.colours.length, 2, "the white paper is not a colour"); near(a[1] / a[0], hole / ring, 0.01, "ring and middle");
    const all = area(X.trace(im, { style: "Colours", back: "Keep" }).svg); assert.strictEqual(all.length, 3); near((all[0] + all[1] + all[2]) / all[2], 1 / hole, 0.25, "the parts fill the whole picture, without gaps");
    const sq = X.trace(draw(200, 200, (x, y) => (Math.abs(x - 0.5) < 0.3 && Math.abs(y - 0.5) < 0.3 ? red : white)), { style: "Colours" }); assert.ok((sq.svg.match(/C/g) || []).length <= 4, "a square stays four straight lines");
    const line = draw(300, 300, (x, y) => (Math.abs(Math.hypot(x - 0.5, y - 0.5) - 0.3) < 0.012 ? black : [235 - 60 * x, 235 - 60 * x, 225 - 60 * x])), ink = X.trace(line, {}); assert.strictEqual(ink.style, "Ink lines", "Auto finds a line drawing on unevenly lit paper"); assert.strictEqual(ink.colours.length, 1);
    const cut = X.trace(im, { style: "Cut-out" }); assert.strictEqual(area(cut.svg).length, 1); near(area(cut.svg)[0] / (a[0] + a[1]), 1, 0.01, "cut-out = everything");
    for (const s of [r, ink, cut]) { const b = T.build({ kind: "logo", svg: s.svg, depth: 0.1, bevelSize: 0.01, bevelHeight: 0.01 }); assert.ok(b.model.tris > 100); assert.deepStrictEqual(b.notes, []); }
    assert.throws(() => X.trace({ w: 0, h: 0, d: new Uint8Array(0) }, {}), /can't be read/);
  });

  await t("Picture 3D shaded depth: a flat disc becomes a dome, a sealed solid with the outline and the height it should have", () => {
    const im = draw(200, 200, (x, y) => (disc(x, y, 0.4) ? red : white)), r = R.relief(im, { height: 0.4, base: 0.1, fine: 0, smooth: 0 }), v = check(r.raw.P, r.raw.I), rad = 0.8 * 200 / 199, H = 0.8; assert.strictEqual(r.from, "Shape");
    let far = 0, top = -9, low = 9, off = 0, n = 0; for (let i = 0; i < r.raw.P.length; i += 3) { const [x, y, z] = r.raw.P.slice(i, i + 3), q = Math.hypot(x, y); far = Math.max(far, q); top = Math.max(top, z); low = Math.min(low, z); if (z > 0 && q < rad * 0.9) { off += Math.abs(z - H * Math.sqrt(1 - q * q / rad / rad)); n++; } }
    near(far, rad, 0.012, "radius"); near(top, H, 0.01, "height"); near(low, -0.2, 1e-6, "base"); assert.ok(off / n < 0.02 * H, "round like a ball: " + off / n); near(v, Math.PI * rad * rad * (0.2 + H * 2 / 3), 0.05, "volume");
    const both = R.relief(im, { height: 0.4, base: 0.1, fine: 0, smooth: 0, back: "Both sides" }); near(check(both.raw.P, both.raw.I), Math.PI * rad * rad * (0.2 + H * 4 / 3), 0.08, "both sides");
    assert.strictEqual(r.model.uv.length, r.model.tris * 6); assert.strictEqual(r.model.part.length, r.model.tris); const c = (100 * r.img.w + 0) * 4, e = (Math.round(r.img.h / 2) * r.img.w + Math.round(r.img.w * 0.095)) * 4; assert.ok(r.img.d[e] > 150 && r.img.d[e + 1] < 90, "no white rim: the picture's colour runs over the edge " + c);
    for (let i = 0; i < r.model.uv.length; i++) assert.ok(r.model.uv[i] >= 0 && r.model.uv[i] <= 1);
  });

  await t("Picture 3D shaded depth: drawn light, light and dark, depth pictures, inner parts, holes, clear settings and errors", () => {
    const mid = (r, x, y) => { let best = 9, z = 0; for (let i = 0; i < r.raw.P.length; i += 3) { const d = Math.hypot(r.raw.P[i] - x, r.raw.P[i + 1] - y); if (d < best - 1e-9 || (Math.abs(d - best) < 1e-9 && r.raw.P[i + 2] > z)) { best = d; z = r.raw.P[i + 2]; } } return z; };
    // a ball with a dent painted on its left half: lit from the left, the dent's near wall is dark and its far wall bright
    const lit = (x, y, dent) => { const X1 = (x - 0.5) / 0.4, Y1 = (y - 0.5) / 0.4, q = X1 * X1 + Y1 * Y1; if (q >= 1) return white; let nx = X1; const a = (x - 0.4) / 0.08, b = (y - 0.5) / 0.08, g = a * a + b * b; if (dent && g < 1) nx -= a * 1.2 * (1 - g); const l = 110 - 90 * Math.max(-1, Math.min(1, nx)); return [l, l * 0.4, l * 0.3]; };
    const o = { fine: 0, smooth: 0, parts: 0, shading: 1 }, plain = R.relief(draw(200, 200, (x, y) => lit(x, y, false)), o), dent = R.relief(draw(200, 200, (x, y) => lit(x, y, true)), o); assert.ok(mid(dent, -0.2, 0) < mid(plain, -0.2, 0) - 0.01, "the painted dent goes in: " + mid(dent, -0.2, 0) + " " + mid(plain, -0.2, 0)); check(dent.raw.P, dent.raw.I);
    const ramp = draw(120, 80, (x) => [x * 255, x * 255, x * 255]), up = R.relief(ramp, { from: "Light", smooth: 0 }), dn = R.relief(ramp, { from: "Light", smooth: 0, invert: true }); assert.strictEqual(R.relief(ramp, { cut: "Keep" }).from, "Light", "Auto without a background"); assert.ok(mid(up, 0.8, 0) > mid(up, 0, 0) && mid(up, 0, 0) > mid(up, -0.8, 0)); assert.ok(mid(dn, 0.8, 0) < mid(dn, -0.8, 0)); check(up.raw.P, up.raw.I);
    const grey = draw(100, 100, () => [128, 120, 110]), dep = { w: 40, h: 40, data: Float32Array.from({ length: 1600 }, (_, i) => (Math.hypot(i % 40 - 19.5, Math.floor(i / 40) - 19.5) < 10 || i === 41 ? 7 : 2)) }, ai = R.relief(grey, { from: "AI", cut: "Keep", height: 0.5, fine: 0, smooth: 0 }, dep); near(mid(ai, 0, 0) - mid(ai, 0.9, 0.9), 1, 1e-3, "near is high"); check(ai.raw.P, ai.raw.I);
    const less = R.relief(grey, { from: "AI", cut: "Keep", drop: 0.5 }, dep); check(less.raw.P, less.raw.I); let wide = 0; for (let i = 0; i < less.raw.P.length; i += 3) wide = Math.max(wide, Math.abs(less.raw.P[i])); near(wide, 0.51, 0.05, "the far part is cut away");
    const lines = (x, y) => (disc(x, y, 0.42) ? (Math.abs(x - 0.5) < 0.012 || Math.hypot(x - 0.5, y - 0.5) > 0.4 ? black : red) : white), part = R.relief(draw(200, 200, lines), { parts: 1, shading: 0, fine: 0, smooth: 0 }); assert.ok(mid(part, 0, 0) < mid(part, 0.4, 0) - 0.02, "a drawn line is a groove between two swellings");
    const ring = R.relief(draw(160, 160, (x, y) => (disc(x, y, 0.42) && !disc(x, y, 0.2) ? [...red, 1] : [0, 0, 0, 0])), {}); check(ring.raw.P, ring.raw.I); for (let i = 0; i < ring.raw.P.length; i += 3) assert.ok(Math.hypot(ring.raw.P[i], ring.raw.P[i + 1]) > 0.37, "the see-through hole stays open");
    for (const q of ["Draft", "High"]) for (const back of R.BACK) { const s = R.relief(draw(90, 140, lines), { quality: q, back }); check(s.raw.P, s.raw.I); assert.ok(s.model.tris < 400000); }
    assert.deepStrictEqual(R.settings({ from: "x", height: "a", smooth: 9 }), Object.assign({}, R.DEFAULTS, { smooth: 1 })); assert.throws(() => R.relief(grey, { from: "AI" }), /hasn't looked/); assert.throws(() => R.relief(draw(40, 40, () => [0, 0, 0, 0]), {}), /is empty/);
  });

  await t("Picture 3D grainy art, uneven backgrounds, stars and thin strings: the subject comes out whole and the rest goes", () => {
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2, grainy = (im, k) => { for (let i = 0; i < im.w * im.h; i++) { const v = rnd() * k; for (let c = 0; c < 3; c++) im.d[i * 4 + c] = Math.max(0, Math.min(255, im.d[i * 4 + c] + v)); } return im; };
    // a red disc with a thin feeler on a background that goes from dark brown at the sides to tan in the middle, all under film grain
    const glow = (x) => { const k = 1 - Math.min(1, Math.abs(x - 0.5) * 2.2) ** 2; return [100 + 75 * k, 78 + 72 * k, 40 + 65 * k]; }, feeler = (x, y) => Math.abs(y - 0.12) < 0.006 && x > 0.15 && x < 0.5, stem = (x, y) => Math.abs(x - 0.5) < 0.006 && y > 0.114 && y < 0.4;
    const art = (grain) => grainy(draw(420, 420, (x, y) => (disc(x, y, 0.25) ? red : feeler(x, y) || stem(x, y) ? black : glow(x))), grain), im = art(45), P1 = X.picture(im, 420); assert.ok(P1.grain > 0.012, "grain is noticed"); assert.strictEqual(X.picture(art(0), 420).grain < 0.004, true, "clean art is left alone");
    const g = X.background(P1.im, P1.lab, "Auto"), at = (x, y) => g.mask[Math.round(y * 420) * 420 + Math.round(x * 420)]; assert.strictEqual(g.kind, "plain"); for (const [x, y] of [[0.02, 0.02], [0.5, 0.05], [0.5, 0.95], [0.98, 0.5], [0.3, 0.2]]) assert.strictEqual(at(x, y), 1, "background at " + x + ", " + y); for (const [x, y] of [[0.5, 0.5], [0.3, 0.5], [0.2, 0.12], [0.5, 0.2]]) assert.strictEqual(at(x, y), 0, "subject at " + x + ", " + y);
    const h = X.trace(im, { style: "Colours", colours: 4 }); assert.ok(h.svg.length < 20000, "no confetti from the grain: " + h.svg.length); const clean = X.trace(art(0), { style: "Colours", colours: 4 }), A = area(h.svg), C = area(clean.svg); near(A[0] / C[0], 1, 0.05, "the disc keeps its size");
    // a string holds two things together; the stars around them go. Counted as pieces of the solid
    const night = draw(400, 400, (x, y) => { const s = [[0.1, 0.1], [0.85, 0.2], [0.2, 0.7], [0.8, 0.8]].some(([a, b]) => Math.hypot(x - a, y - b) < 0.006); return Math.hypot(x - 0.5, y - 0.2) < 0.1 ? red : Math.hypot(x - 0.5, y - 0.75) < 0.15 ? white : s || (Math.abs(x - 0.5) < 0.0035 && y > 0.2 && y < 0.75) ? white : [4, 5, 16]; });
    const pieces = (r) => { const up = Array.from({ length: r.raw.P.length / 3 }, (_, i) => i), top = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }; for (let i = 0; i < r.raw.I.length; i += 3) { up[top(r.raw.I[i])] = top(r.raw.I[i + 1]); up[top(r.raw.I[i + 1])] = top(r.raw.I[i + 2]); } return new Set(r.raw.I.map(top)).size; };
    for (const quality of ["Normal", "High"]) { const r = R.relief(night, { quality }); check(r.raw.P, r.raw.I); assert.strictEqual(pieces(r), 1, quality + ": the string holds and the stars are gone"); }
    const flat = X.trace(night, { style: "Colours" }), starts = [...flat.svg.matchAll(/M\s*(-?[\d.]+)[ ,](-?[\d.]+)/g)]; assert.ok(starts.length > 1); for (const q of starts) assert.ok(Math.abs(q[1] / flat.w - 0.5) < 0.2, "no stars in the hard lines either: " + q[0]);
  });

  await t("Picture 3D depth model: the picture is prepared at the model's size; only a complete, unchanged download is kept", async () => {
    const q = D.prepareInput(draw(300, 200, (x) => (x < 0.5 ? [255, 0, 0] : [0, 0, 0, 0]))), at = (c, x, y) => q.data[c * q.w * q.h + y * q.w + x]; assert.deepStrictEqual([q.w, q.h, q.data.length], [784, 518, 784 * 518 * 3]); near(at(0, 100, 200), (1 - 0.485) / 0.229, 1e-3); near(at(1, 100, 200), -0.456 / 0.224, 1e-3); near(at(2, 700, 200), (0.9 - 0.406) / 0.225, 1e-3, "see-through is light grey");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "px-depth-")), reply = (ok, parts) => async () => ({ ok, status: ok ? 200 : 503, body: (async function* () { yield* parts; })() });
    try {
      await assert.rejects(D.ensureModel(dir, () => {}, reply(true, [Buffer.from("not the model")])), /incomplete or changed/); await assert.rejects(D.ensureModel(dir, () => {}, reply(false, [])), /answered 503/); await assert.rejects(D.ensureModel(dir, () => {}, () => new Promise(() => {}), 50), /no answer/); assert.strictEqual(D.hasModel(dir), false); assert.deepStrictEqual(fs.readdirSync(dir), []);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
};
