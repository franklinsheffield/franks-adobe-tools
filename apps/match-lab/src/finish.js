"use strict";
// Match Lab, everything around the colour engine (pure JS, no host calls). Frames are { w, h, data } with RGBA bytes.
//   findCuts(pics)                first frame of every new shot inside a clip
//   colour(recipe)                one grade + trims + skin protection as a function of a single colour (this is what a LUT holds)
//   sharpStats / sharpFor         how soft a clip looks at its edges, and the amount that brings it to the hero
//   finish(frame, recipe, i)      drift, colour, sharpness and grain on one frame
//   cube(recipe, name)            the same colour function as a .cube LUT
const M = require("./match.js");
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ramp = (v, a, b) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

// ---------- cuts ----------
// pics: one small picture (about 48 px wide) per frame. The score compares layout after evening out brightness, plus the colours,
// so a slow drift or a flash is not a cut. A cut also has to stand out from the movement around it.
function cutScore(a, b) {
  const n = a.y.length, st = (p) => { let s = 0, q = 0; for (let i = 0; i < n; i++) { s += p[i]; q += p[i] * p[i]; } return [s / n, Math.sqrt(Math.max(0, q / n - (s / n) ** 2)) + 0.02]; };
  const [ma, sa] = st(a.y), [mb, sb] = st(b.y); let c = 0, d = 0;
  for (let i = 0; i < n; i++) { c += (a.y[i] - ma) * (b.y[i] - mb); d += Math.abs(a.r[i] - b.r[i]) + Math.abs(a.g[i] - b.g[i]) + Math.abs(a.b[i] - b.b[i]); }
  return clamp(1 - c / n / (sa * sb), 0, 1) * 0.7 + Math.min(1, d / n / 3 * 4) * 0.3;
}
function findCuts(pics) {
  const s = [0]; for (let i = 1; i < pics.length; i++) s.push(cutScore(pics[i - 1], pics[i]));
  const cuts = [];
  for (let i = 1; i < s.length; i++) {
    if (s[i] < 0.3) continue;
    const near = []; for (let k = Math.max(1, i - 4); k <= Math.min(s.length - 1, i + 4); k++) if (k !== i) near.push(s[k]);
    near.sort((x, y) => x - y); if (s[i] < 3 * (near[near.length >> 1] || 0) || s[i] < 1.15 * (near[near.length - 1] || 0)) continue;
    // the pictures two frames either side must differ as well: a single odd frame or a flash is not a cut
    if (i > 1 && i + 1 < pics.length && cutScore(pics[i - 2], pics[i + 1]) < 0.25) continue;
    if (i - (cuts[cuts.length - 1] || 0) >= 3 && pics.length - i >= 3) cuts.push(i);
  }
  return cuts;
}
// frame numbers to look at closely, for one shot [a, b)
function keysFor(a, b, most) { const step = Math.max(4, Math.ceil((b - a) / (most || 40))), at = []; for (let i = a; i < b; i += step) at.push(i); if (at[at.length - 1] !== b - 1) { if (b - 1 - at[at.length - 1] < step / 2 && at.length > 1) at.pop(); at.push(b - 1); } return at; }

// ---------- colour ----------
// how much a colour looks like skin, 0..1: orange hue, medium colour strength, not too dark
function skin(r, g, b) {
  if (r <= g || g < b * 0.9) return 0;
  const mx = r, mn = Math.min(g, b), d = mx - mn, sat = d / mx, hue = 60 * (g - b) / d;
  return ramp(hue, -4, 8) * (1 - ramp(hue, 36, 50)) * ramp(sat, 0.1, 0.22) * (1 - ramp(sat, 0.66, 0.85)) * ramp(mx, 0.12, 0.3);
}
const soft = (v) => (v > 0.97 ? 0.97 + 0.03 * Math.tanh((v - 0.97) / 0.03) : v < 0.02 ? 0.02 - 0.02 * Math.tanh((0.02 - v) / 0.02) : v);
const IDENT = M.ID(), same = (g) => g.every((v, i) => Math.abs(v - IDENT[i]) < 1e-9);
// recipe: { grade, amount 0..1, exposure (stops), warmth -1..1, saturation -1..1, skin 0..1 }
function gradeOf(R) {
  let g = M.blend(R.grade || IDENT, R.amount == null ? 1 : R.amount);
  const e = Math.pow(2, (R.exposure || 0) / 2.2), w = (R.warmth || 0) * 0.18, s = 1 + (R.saturation || 0);
  if (e !== 1 || w) g = M.chain(g, [e * (1 + w), 0, 0, 0, 0, e, 0, 0, 0, 0, e * (1 - w), 0]);
  if (s !== 1) { const a = (1 - s) * 0.2126, b = (1 - s) * 0.7152, c = (1 - s) * 0.0722; g = M.chain(g, [a + s, b, c, 0, a, b + s, c, 0, a, b, c + s, 0]); }
  return g;
}
// returns f(r, g, b, out) on 0..1 values, or null when the recipe changes nothing
function colour(R) {
  const g = gradeOf(R), keep = R.skin || 0; if (same(g)) return null;
  return (r, gg, b, out) => {
    let x = g[0] * r + g[1] * gg + g[2] * b + g[3], y = g[4] * r + g[5] * gg + g[6] * b + g[7], z = g[8] * r + g[9] * gg + g[10] * b + g[11];
    const l0 = luma(r, gg, b), l1 = luma(x, y, z);
    // near black the grade may change the level but not the tint: a colourful hero must not colour the shadows
    if (l0 < 0.1) { const k = ramp(l0, 0, 0.1), dl = l1 - l0; x = r + dl + (x - r - dl) * k; y = gg + dl + (y - gg - dl) * k; z = b + dl + (z - b - dl) * k; }
    if (keep) {
      const w = skin(r, gg, b);
      if (w > 0) {
        const t = keep * w * (1 - skin(clamp(x, 0, 1), clamp(y, 0, 1), clamp(z, 0, 1)));
        if (t > 0.002) {   // skin that would stop looking like skin: pull its hue back to what it was, at the new brightness
          const a0 = r - l0, a1 = gg - l0, a2 = b - l0, c0 = x - l1, c1 = y - l1, c2 = z - l1;
          const k = clamp(Math.sqrt((c0 * c0 + c1 * c1 + c2 * c2) / (a0 * a0 + a1 * a1 + a2 * a2 + 1e-9)), 0.6, 1.4);
          x += (a0 * k - c0) * t; y += (a1 * k - c1) * t; z += (a2 * k - c2) * t;
        }
      }
    }
    out[0] = soft(x); out[1] = soft(y); out[2] = soft(z);
  };
}
// .cube LUT, 0..1 in and out. It holds the colour match only: drift, sharpness and grain change over time or space.
function cube(R, name, size) {
  const n = size || 33, f = colour(R), o = [0, 0, 0], rows = ["# Match Lab", 'TITLE "' + String(name || "match").replace(/["\r\n]/g, " ") + '"', "LUT_3D_SIZE " + n, "DOMAIN_MIN 0.0 0.0 0.0", "DOMAIN_MAX 1.0 1.0 1.0"];
  for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) {
    o[0] = r / (n - 1); o[1] = g / (n - 1); o[2] = b / (n - 1); if (f) f(o[0], o[1], o[2], o);
    rows.push(o.map((v) => clamp(v, 0, 1).toFixed(6)).join(" "));
  }
  return rows.join("\n") + "\n";
}

// ---------- sharpness ----------
function gauss(sigma) { const R = Math.max(1, Math.ceil(sigma * 2.6)), k = []; let s = 0; for (let i = -R; i <= R; i++) { const v = Math.exp(-i * i / (2 * sigma * sigma)); k.push(v); s += v; } return k.map((v) => v / s); }
function blur(p, w, h, sigma) {
  const k = gauss(sigma), R = (k.length - 1) / 2, t = new Float32Array(p.length), o = new Float32Array(p.length);
  for (let y = 0; y < h; y++) { const q = y * w; for (let x = 0; x < w; x++) { let s = 0; if (x >= R && x < w - R) for (let i = -R; i <= R; i++) s += p[q + x + i] * k[i + R]; else for (let i = -R; i <= R; i++) s += p[q + clamp(x + i, 0, w - 1)] * k[i + R]; t[q + x] = s; } }
  for (let y = 0; y < h; y++) { const q = y * w; for (let i = -R; i <= R; i++) { const a = clamp(y + i, 0, h - 1) * w, c = k[i + R]; for (let x = 0; x < w; x++) o[q + x] += t[a + x] * c; } }
  return o;
}
const lumaOf = (f) => { const n = f.w * f.h, y = new Float32Array(n), d = f.data; for (let i = 0, p = 0; i < n; i++, p += 4) y[i] = (0.2126 * d[p] + 0.7152 * d[p + 1] + 0.0722 * d[p + 2]) / 255; return y; };
const scaleOf = (f) => Math.min(f.w, f.h) / 720;   // a clip of any size is judged at the same viewing size
const fineSigma = (k) => Math.max(0.55, 0.9 * k);
// Fine detail against medium detail on the strongest edges, noise taken off. The parts are linear in the sharpening amount,
// so `at(s)` tells how sharp the frame would be after sharpening by s without doing it.
function sharpStats(frame) {
  const w = frame.w, h = frame.h, k = scaleOf(frame), s1 = fineSigma(k), s2 = Math.max(1.2, 2.2 * k), Y = lumaOf(frame);
  const b1 = blur(Y, w, h, s1), d = Y.map((v, i) => v - b1[i]), db = blur(d, w, h, s1), dd = d.map((v, i) => v - db[i]), m = b1.map((v) => v), b2 = blur(b1, w, h, s2), b2d = blur(db, w, h, s2);
  for (let i = 0; i < m.length; i++) { m[i] = b1[i] - b2[i]; db[i] -= b2d[i]; }
  const mag = m.map(Math.abs), order = Float32Array.from(mag.filter((_, i) => i % 7 === 0)).sort(), hi = order[Math.floor(order.length * 0.96)], lo = order[Math.floor(order.length * 0.3)];
  let e = [0, 0, 0, 0, 0, 0], n = 0, z = [0, 0, 0], q = 0;
  for (let i = 0; i < mag.length; i++) {
    if (mag[i] >= hi) { e[0] += d[i] * d[i]; e[1] += 2 * d[i] * dd[i]; e[2] += dd[i] * dd[i]; e[3] += m[i] * m[i]; e[4] += 2 * m[i] * db[i]; e[5] += db[i] * db[i]; n++; }
    else if (mag[i] <= lo) { z[0] += d[i] * d[i]; z[1] += 2 * d[i] * dd[i]; z[2] += dd[i] * dd[i]; q++; }
  }
  return { e: e.map((v) => v / Math.max(1, n)), z: z.map((v) => v / Math.max(1, q)), edge: hi };
}
function sharpness(list, s) {
  s = s || 0; const r = list.filter((q) => q.edge > 0.006).map(({ e, z }) => Math.sqrt(Math.max(1e-9, e[0] + s * e[1] + s * s * e[2] - z[0] - s * z[1] - s * s * z[2]) / Math.max(1e-9, e[3] + s * e[4] + s * s * e[5]))).sort((a, b) => a - b);
  return r.length ? r[r.length >> 1] : 0;
}
// amount that gives `list` the sharpness `want`: above 0 sharpens, below 0 softens. Small differences are left alone.
function sharpFor(list, want) {
  const now = sharpness(list); if (!now || !want || Math.abs(now / want - 1) < 0.1) return 0;
  let a = -0.85, b = 1.2; for (let i = 0; i < 20; i++) { const c = (a + b) / 2; if (sharpness(list, c) < want) a = c; else b = c; }
  return Math.round((a + b) * 50) / 100;
}
function sharpen(f, s) {
  const w = f.w, h = f.h, d = f.data, Y = lumaOf(f), b = blur(Y, w, h, fineSigma(scaleOf(f)));
  for (let i = 0, p = 0; i < Y.length; i++, p += 4) {
    let v = (Y[i] - b[i]) * s * 255; if (s > 0) v = v > 26 ? 26 : v < -26 ? -26 : v;   // no hard halos
    d[p] = clamp(d[p] + v, 0, 255) + 0.5; d[p + 1] = clamp(d[p + 1] + v, 0, 255) + 0.5; d[p + 2] = clamp(d[p + 2] + v, 0, 255) + 0.5;
  }
}

// ---------- grain ----------
const T = 512, tiles = new Map();
// even noise that repeats without a seam, `px` = size of a grain in pixels
function tile(px) {
  const key = Math.round(px * 10) / 10; if (tiles.has(key)) return tiles.get(key);
  let s = 90001; const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647, a = new Float32Array(T * T);
  for (let i = 0; i < a.length; i += 2) { const r = Math.sqrt(-2 * Math.log(rnd() + 1e-12)), t = 6.283185 * rnd(); a[i] = r * Math.cos(t); a[i + 1] = r * Math.sin(t); }
  const k = gauss(Math.max(0.35, key * 0.42)), R = (k.length - 1) / 2, t = new Float32Array(T * T), o = new Float32Array(T * T);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { let v = 0; for (let i = -R; i <= R; i++) v += a[y * T + ((x + i + T) & (T - 1))] * k[i + R]; t[y * T + x] = v; }
  let q = 0; for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { let v = 0; for (let i = -R; i <= R; i++) v += t[((y + i + T) & (T - 1)) * T + x] * k[i + R]; o[y * T + x] = v; q += v * v; }
  q = Math.sqrt(q / o.length); for (let i = 0; i < o.length; i++) o[i] /= q;
  if (tiles.size > 6) tiles.clear(); tiles.set(key, o); return o;
}
// amount 0..1, size = grain size on a 1080p picture. Strongest in the mid tones, like film. `i` and `seed` pick the frame's own pattern.
function grain(f, amount, size, i, seed) {
  const w = f.w, h = f.h, d = f.data, n = tile(clamp(size * Math.min(w, h) / 1080, 0.6, 12)), A = amount * 16;
  let s = ((seed || 1) * 7919 + (i + 1) * 104729) % 2147483647; const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647; rnd(); rnd();
  const ox = Math.floor(rnd() * T), oy = Math.floor(rnd() * T), fx = rnd() < 0.5 ? 1 : -1, fy = rnd() < 0.5 ? 1 : -1;
  const W = Float32Array.from({ length: 256 }, (_, v) => { const y = v / 255; return A * (0.18 + 0.82 * Math.pow(4 * y * (1 - y), 0.7)); });
  for (let y = 0, p = 0; y < h; y++) { const row = ((oy + fy * y) & (T - 1)) * T; for (let x = 0; x < w; x++, p += 4) { const v = n[row + ((ox + fx * x) & (T - 1))] * W[(d[p] * 54 + d[p + 1] * 183 + d[p + 2] * 19) >> 8]; d[p] = clamp(d[p] + v, 0, 255) + 0.5; d[p + 1] = clamp(d[p + 1] + v, 0, 255) + 0.5; d[p + 2] = clamp(d[p + 2] + v, 0, 255) + 0.5; } }
}

// ---------- one frame ----------
// recipe adds to the colour part: shots [{ a, b, at, drift }], steady 0..1, sharp, grain { amount, size, seed }
function driftAt(R, i) {
  if (!R.steady || !R.shots) return null; const s = R.shots.find((q) => i >= q.a && i < q.b) || R.shots[R.shots.length - 1];
  if (!s || !s.drift) return null; const g = M.blend(M.gradeAt(s.at, s.drift, i), R.steady); return same(g) ? null : g;
}
function idle(R) { return !colour(R) && !(R.steady && (R.shots || []).some((s) => s.drift)) && !R.sharp && !(R.grain && R.grain.amount); }
function finish(frame, R, i) {
  const d = frame.data, out = new Uint8ClampedArray(d.length), g = driftAt(R, i), f = R.fn === undefined ? colour(R) : R.fn, k = 1 / 255, o = [0, 0, 0];
  if (!g && !f) out.set(d);
  else for (let p = 0; p < d.length; p += 4) {
    let r = d[p] * k, gg = d[p + 1] * k, b = d[p + 2] * k;
    if (g) { const x = soft(g[0] * r + g[1] * gg + g[2] * b + g[3]), y = soft(g[4] * r + g[5] * gg + g[6] * b + g[7]); b = soft(g[8] * r + g[9] * gg + g[10] * b + g[11]); r = x; gg = y; }
    if (f) { f(r, gg, b, o); r = o[0]; gg = o[1]; b = o[2]; }
    out[p] = r * 255; out[p + 1] = gg * 255; out[p + 2] = b * 255; out[p + 3] = d[p + 3];
  }
  const F = { w: frame.w, h: frame.h, data: out };
  if (R.sharp) sharpen(F, R.sharp);
  if (R.grain && R.grain.amount) grain(F, R.grain.amount, R.grain.size, i, R.grain.seed);
  return F;
}

// how far two palettes are apart, about 0 (same colours) to 100: average distance to the nearest colour, both ways
function gap(P, Q, f) {
  const o = [0, 0, 0], A = f ? P.map((p) => { f(p.c[0], p.c[1], p.c[2], o); return { c: o.slice(), w: p.w }; }) : P;
  const near = (X, Y) => X.reduce((s, p) => s + p.w * Math.sqrt(Math.min(...Y.map((q) => (p.c[0] - q.c[0]) ** 2 + (p.c[1] - q.c[1]) ** 2 + (p.c[2] - q.c[2]) ** 2))), 0);
  return (near(A, Q) + near(Q, A)) / 2 / 1.732 * 100;
}

module.exports = { cutScore, findCuts, keysFor, skin, gradeOf, colour, cube, sharpStats, sharpness, sharpFor, sharpen, grain, driftAt, idle, finish, gap };
