"use strict";
// Known-answer benchmark: real photos -> five differently framed panning clips per scene -> known colour errors and drift added.
// The answer is the clip before the error, so every method gets a true error (CIEDE2000).
//   node tests/bench.js <folder of photos> [json out]     photos need to be about 1400 px wide or more; ffmpeg must be installed
const fs = require("fs"), path = require("path"), cp = require("child_process"), M = require("../src/match.js");
const SC = +process.env.SCALE || 1, W = 320 * SC, H = 180 * SC, N = 48, KEY = 4;

function photo(file) {
  const pw = 960 * Math.min(SC, 2), r = cp.spawnSync("ffmpeg", ["-v", "error", "-i", file, "-vf", `scale=${pw}:-2`, "-f", "rawvideo", "-pix_fmt", "rgba", "-"], { maxBuffer: 1 << 28 });
  return { w: pw, h: r.stdout.length / 4 / pw, data: r.stdout };
}
let seed = 1; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647, pm = (a) => (rnd() * 2 - 1) * a;
const lin = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)), enc = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055), cl = (v) => Math.min(1, Math.max(0, v));
const LIN = Float64Array.from({ length: 256 }, (_, i) => lin(i / 255));

// errors are made in linear light with a curved contrast: a different model from the engine's, on purpose
const wrong = () => ({ ev: pm(0.55), temp: pm(0.16), tint: pm(0.07), con: pm(0.22), sat: pm(0.3), lift: rnd() * 0.05 });
const none = { ev: 0, temp: 0, tint: 0, con: 0, sat: 0, lift: 0 };
const add = (a, b, t) => Object.fromEntries(Object.keys(none).map((k) => [k, a[k] + (b ? b[k] * t : 0)]));
function spoil(f, e) {
  const out = new Uint8Array(f.data.length), g = Math.pow(2, e.ev), k = [g * (1 + e.temp), g * (1 + e.tint), g * (1 - e.temp)];
  const T = k.map((q) => Float64Array.from({ length: 256 }, (_, i) => { let v = cl(enc(cl(LIN[i] * q))); v = v + e.con * v * (1 - v) * (2 * v - 1) * 2; return e.lift + v * (1 - e.lift); }));
  for (let i = 0; i < out.length; i += 4) { const r = T[0][f.data[i]], gg = T[1][f.data[i + 1]], b = T[2][f.data[i + 2]], y = 0.2126 * r + 0.7152 * gg + 0.0722 * b, s = 1 + e.sat; out[i] = cl(y + (r - y) * s) * 255 + 0.5; out[i + 1] = cl(y + (gg - y) * s) * 255 + 0.5; out[i + 2] = cl(y + (b - y) * s) * 255 + 0.5; out[i + 3] = 255; }
  return { w: f.w, h: f.h, data: out };
}
function shot(p, zoom, x0, y0, x1, y1) {
  const out = [], cw = p.w * zoom, ch = cw * H / W;
  for (let n = 0; n < N; n++) {
    const t = n / (N - 1), ox = (p.w - cw) * (x0 + (x1 - x0) * t), oy = Math.max(0, p.h - ch) * (y0 + (y1 - y0) * t), d = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const fx = Math.min(p.w - 1.001, ox + (x + 0.5) * cw / W), fy = Math.min(p.h - 1.001, oy + (y + 0.5) * cw / W), ix = fx | 0, iy = fy | 0, ax = fx - ix, ay = fy - iy, q = (iy * p.w + ix) * 4, o = (y * W + x) * 4;
      for (let c = 0; c < 3; c++) d[o + c] = (p.data[q + c] * (1 - ax) + p.data[q + 4 + c] * ax) * (1 - ay) + (p.data[q + p.w * 4 + c] * (1 - ax) + p.data[q + p.w * 4 + 4 + c] * ax) * ay + 0.5;
      d[o + 3] = 255;
    }
    out.push({ w: W, h: H, data: d });
  }
  return out;
}

// ---------- CIEDE2000 ----------
function lab(r, g, b) { r = LIN[r]; g = LIN[g]; b = LIN[b]; const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116), x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; }
function de00(p, q) {
  const R = Math.PI / 180, C1 = Math.hypot(p[1], p[2]), C2 = Math.hypot(q[1], q[2]), c7 = Math.pow((C1 + C2) / 2, 7), G = 0.5 * (1 - Math.sqrt(c7 / (c7 + 6103515625))), a1 = p[1] * (1 + G), a2 = q[1] * (1 + G), c1 = Math.hypot(a1, p[2]), c2 = Math.hypot(a2, q[2]);
  const h = (a, b) => (a || b ? (Math.atan2(b, a) / R + 360) % 360 : 0), h1 = h(a1, p[2]), h2 = h(a2, q[2]), dL = q[0] - p[0], dC = c2 - c1; let dh = c1 * c2 ? h2 - h1 : 0; if (dh > 180) dh -= 360; if (dh < -180) dh += 360;
  const dH = 2 * Math.sqrt(c1 * c2) * Math.sin(dh / 2 * R), Lm = (p[0] + q[0]) / 2, Cm = (c1 + c2) / 2; let hm = h1 + h2; if (c1 * c2) hm = Math.abs(h1 - h2) <= 180 ? hm / 2 : hm < 360 ? hm / 2 + 180 : hm / 2 - 180;
  const T = 1 - 0.17 * Math.cos((hm - 30) * R) + 0.24 * Math.cos(2 * hm * R) + 0.32 * Math.cos((3 * hm + 6) * R) - 0.2 * Math.cos((4 * hm - 63) * R), C7 = Math.pow(Cm, 7), Rc = 2 * Math.sqrt(C7 / (C7 + 6103515625)), Sl = 1 + 0.015 * (Lm - 50) ** 2 / Math.sqrt(20 + (Lm - 50) ** 2), Sc = 1 + 0.045 * Cm, Sh = 1 + 0.015 * Cm * T, Rt = -Math.sin(60 * Math.exp(-(((hm - 275) / 25) ** 2)) * R) * Rc;
  return Math.sqrt((dL / Sl) ** 2 + (dC / Sc) ** 2 + (dH / Sh) ** 2 + Rt * (dC / Sc) * (dH / Sh));
}
function err(a, b) { let s = 0, n = 0; for (let i = 0; i < a.data.length; i += 4 * 37) { s += de00(lab(a.data[i], a.data[i + 1], a.data[i + 2]), lab(b.data[i], b.data[i + 1], b.data[i + 2])); n++; } return s / n; }

// ---------- simple rivals ----------
const avgStat = (pics) => ["r", "g", "b"].map((c) => { let s = 0, q = 0, n = 0; for (const p of pics) for (let i = 0; i < p.y.length; i += 5) { const v = p[c][i]; s += v; q += v * v; n++; } return [s / n, Math.sqrt(q / n - (s / n) ** 2)]; });
function meanStd(pics, hero) { const a = avgStat(pics), b = avgStat(hero), g = M.ID(); for (let c = 0; c < 3; c++) { const k = b[c][1] / a[c][1]; g[c * 5] = k; g[c * 4 + 3] = b[c][0] - k * a[c][0]; } return g; }
// darkest / brightest point per channel, as Blackmagic's manual describes the legacy Shot Match
function endPoints(pics, hero) { const e = (P) => ["r", "g", "b"].map((c) => { const v = P.flatMap((p) => Array.from(p[c]).filter((_, i) => i % 5 === 0)).sort((x, y) => x - y); return [v[Math.floor(v.length * 0.01)], v[Math.floor(v.length * 0.99)]]; }), a = e(pics), b = e(hero), g = M.ID(); for (let c = 0; c < 3; c++) { const k = (b[c][1] - b[c][0]) / Math.max(0.05, a[c][1] - a[c][0]); g[c * 5] = k; g[c * 4 + 3] = b[c][0] - k * a[c][0]; } return g; }

const at = []; for (let i = 0; i < N; i += KEY) at.push(i); if (at[at.length - 1] !== N - 1) at.push(N - 1);
// one hero clip and five others, each with its true version
function scene(file) {
  seed = 1; for (const ch of path.basename(file)) seed = (seed * 31 + ch.charCodeAt(0)) % 2147483646 + 1;
  const p = photo(file), hero = shot(p, 0.62, 0.45, 0.5, 0.6, 0.5);
  const plans = [["same", 0.55, 0.1, 0.4, 0.35, 0.5, none, null], ["colour", 0.5, 0, 0.3, 0.25, 0.4, wrong(), null], ["colour", 0.42, 0.95, 0.7, 0.75, 0.6, wrong(), null], ["colour+drift", 0.5, 0.3, 0.9, 0.6, 0.7, wrong(), wrong()], ["drift", 0.6, 0.8, 0.3, 0.5, 0.4, none, wrong()]];
  return { hero, clips: plans.map(([kind, z, a, b, c, d, e, dr]) => { const truth = shot(p, z, a, b, c, d); return { kind, truth, bad: truth.map((f, i) => spoil(f, add(e, dr, i / (N - 1)))) }; }) };
}
function run(files) {
  const rows = [];
  for (const file of files) {
    const S = scene(file), heroKeys = at.map((i) => M.small(S.hero[i])), heroPal = M.palette(heroKeys);
    for (const { kind, truth, bad } of S.clips) {
      const keys = at.map((i) => M.small(bad[i]));
      const t0 = Date.now(), dg = M.findDrift(keys), g = M.matchPalette(M.palette(keys, dg), heroPal), full = dg.map((x) => M.chain(x, g)), ms = Date.now() - t0;
      const gs = M.matchPalette(M.palette(keys), heroPal), ms1 = meanStd(keys, heroKeys), ep = endPoints(keys, heroKeys), test = [2, 13, 25, 36, 47];
      const score = (f) => test.reduce((s, i) => s + err(f(i), truth[i]), 0) / test.length;
      const flick = (f) => { const v = test.map((i) => { const x = f(i), y = truth[i]; let r = 0, gg = 0, bb = 0, n = 0; for (let k = 0; k < x.data.length; k += 4 * 11) { r += x.data[k] - y.data[k]; gg += x.data[k + 1] - y.data[k + 1]; bb += x.data[k + 2] - y.data[k + 2]; n++; } return [r / n, gg / n, bb / n]; }); let m = 0; for (const p1 of v) for (const p2 of v) m = Math.max(m, Math.hypot(p1[0] - p2[0], p1[1] - p2[1], p1[2] - p2[2]) / 1.732); return m; };
      const ours = (i) => M.gradeFrame(bad[i], M.gradeAt(at, full, i));
      rows.push({ scene: path.basename(file).slice(0, 24), kind, before: score((i) => bad[i]), ours: score(ours), noDrift: score((i) => M.gradeFrame(bad[i], gs)), meanStd: score((i) => M.gradeFrame(bad[i], ms1)), endPoints: score((i) => M.gradeFrame(bad[i], ep)), wobbleBefore: flick((i) => bad[i]), wobbleOurs: flick(ours), ms });
    }
  }
  return rows;
}
function table(rows) {
  const cols = ["before", "ours", "noDrift", "meanStd", "endPoints", "wobbleBefore", "wobbleOurs", "ms"], avg = (r, c) => r.reduce((s, x) => s + x[c], 0) / r.length;
  const line = (name, r) => console.log(name.padEnd(28) + cols.map((c) => avg(r, c).toFixed(2).padStart(13)).join(""));
  console.log("CIEDE2000, lower is better".padEnd(28) + cols.map((c) => c.padStart(13)).join(""));
  for (const k of ["same", "colour", "colour+drift", "drift"]) line(k, rows.filter((r) => r.kind === k));
  line("all", rows);
  console.log("closer than before:", rows.filter((r) => r.kind !== "same" && r.ours < r.before).length, "/", rows.filter((r) => r.kind !== "same").length);
}
module.exports = { run, scene, meanStd, endPoints, at, table, shot, spoil, photo, wrong, add, none, err, W, H, N };
if (require.main === module) {
  const dir = process.argv[2], files = fs.readdirSync(dir).filter((f) => /\.(webp|jpe?g|png)$/i.test(f)).sort().map((f) => path.join(dir, f)), rows = run(files);
  if (process.env.V) for (const r of rows) console.log(r.scene.padEnd(25), r.kind.padEnd(13), ["before", "ours", "noDrift", "meanStd", "endPoints"].map((c) => r[c].toFixed(1).padStart(6)).join(""));
  table(rows); if (process.argv[3]) fs.writeFileSync(process.argv[3], JSON.stringify(rows));
}
