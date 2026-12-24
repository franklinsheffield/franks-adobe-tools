"use strict";
// Match Lab engine (pure JS, no host calls). Frames are { w, h, data } with RGBA bytes.
//   findDrift(keys)             per-key correction that undoes colour drift inside one shot
//   matchPalette(clip, hero)    one static grade that moves a clip's colours to the hero's
//   A grade is 12 numbers: three rows of [r, g, b, offset] on sRGB values 0..1.
// Both stages lean towards "change nothing": every fit is pulled to the identity, and tiny corrections are dropped.

const ID = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const apply = (m, r, g, b) => [m[0] * r + m[1] * g + m[2] * b + m[3], m[4] * r + m[5] * g + m[6] * b + m[7], m[8] * r + m[9] * g + m[10] * b + m[11]];
// b after a
function chain(a, b) {
  const o = new Array(12);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) o[r * 4 + c] = b[r * 4] * a[c] + b[r * 4 + 1] * a[4 + c] + b[r * 4 + 2] * a[8 + c] + (c === 3 ? b[r * 4 + 3] : 0);
  return o;
}
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const blend = (m, amount) => mix(ID(), m, amount);

// ---------- small pictures ----------
// box average down to about `size` wide, as 0..1 floats (three planes)
function small(frame, size) {
  const step = Math.max(1, Math.floor(frame.w / (size || 160))), w = Math.floor(frame.w / step), h = Math.floor(frame.h / step);
  const out = { w, h, r: new Float32Array(w * h), g: new Float32Array(w * h), b: new Float32Array(w * h), y: new Float32Array(w * h) }, k = 1 / (step * step * 255);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0;
    for (let j = 0; j < step; j++) for (let i = 0, p = ((y * step + j) * frame.w + x * step) * 4; i < step; i++, p += 4) { r += frame.data[p]; g += frame.data[p + 1]; b += frame.data[p + 2]; }
    const q = y * w + x; out.r[q] = r * k; out.g[q] = g * k; out.b[q] = b * k; out.y[q] = 0.2126 * out.r[q] + 0.7152 * out.g[q] + 0.0722 * out.b[q];
  }
  return out;
}

// cut black letterbox / pillarbox bars off a set of small pictures from one shot (AI clips often have them); `box` = what is left, 0..1
function trimBars(pics) {
  const { w, h } = pics[0], dark = (pick, n) => pics.every((s) => { let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, s.y[pick(i)]); return m < 0.03; });
  let t = 0, b = h, l = 0, r = w;
  while (t < h * 0.3 && dark((i) => t * w + i, w)) t++;
  while (b > h * 0.7 && dark((i) => (b - 1) * w + i, w)) b--;
  while (l < w * 0.4 && dark((i) => i * w + l, h)) l++;
  while (r > w * 0.6 && dark((i) => i * w + r - 1, h)) r--;
  if (!t && b === h && !l && r === w) return pics;
  t = t && t + 1; l = l && l + 1; if (b < h) b--; if (r < w) r--; // the half-dark edge row goes too
  const cut = (s, c) => { const o = new Float32Array((r - l) * (b - t)); for (let y = t; y < b; y++) o.set(s[c].subarray(y * w + l, y * w + r), (y - t) * (r - l)); return o; };
  return pics.map((s) => ({ w: r - l, h: b - t, box: [l / w, t / h, r / w, b / h], r: cut(s, "r"), g: cut(s, "g"), b: cut(s, "b"), y: cut(s, "y") }));
}

// ---------- drift ----------
// Matched 10 px blocks between two small pictures. The score ignores brightness and contrast, so drift can't hide a match.
const B = 10;
function blockMatches(a, b, reach) {
  const out = [], n = B * B;
  const mean = (p, w, x, y) => { let s = 0; for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) s += p[(y + j) * w + x + i]; return s / n; };
  const ncc = (x, y, ma, sa, u, v) => {
    if (u < 0 || v < 0 || u + B > b.w || v + B > b.h) return -1;
    let sb = 0, sbb = 0, sab = 0;
    for (let j = 0; j < B; j++) for (let i = 0, p = (y + j) * a.w + x, q = (v + j) * b.w + u; i < B; i++) { const vb = b.y[q + i]; sb += vb; sbb += vb * vb; sab += (a.y[p + i] - ma) * vb; }
    const va = sbb - sb * sb / n; return va < 1e-6 ? -1 : sab / Math.sqrt(sa * va);
  };
  for (let y = 0; y + B <= a.h; y += B) for (let x = 0; x + B <= a.w; x += B) {
    const ma = mean(a.y, a.w, x, y); let sa = 0;
    for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) { const d = a.y[(y + j) * a.w + x + i] - ma; sa += d * d; }
    if (sa / n < 1e-4) continue;
    let best = ncc(x, y, ma, sa, x, y), bu = x, bv = y;
    for (let v = -reach; v <= reach; v += 2) for (let u = -reach; u <= reach; u += 2) { const c = ncc(x, y, ma, sa, x + u, y + v); if (c > best) { best = c; bu = x + u; bv = y + v; } }
    const cu = bu, cv = bv;
    for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const c = ncc(x, y, ma, sa, cu + u, cv + v); if (c > best) { best = c; bu = cu + u; bv = cv + v; } }
    if (best < 0.9) continue;
    // four quarter-block colours per match: flat areas and edges both count
    const H = B / 2, m2 = (p, w, X, Y) => { let s = 0; for (let j = 0; j < H; j++) for (let i = 0; i < H; i++) s += p[(Y + j) * w + X + i]; return s / (H * H); };
    for (const [i, j] of [[0, 0], [H, 0], [0, H], [H, H]]) {
      const A = [m2(a.r, a.w, x + i, y + j), m2(a.g, a.w, x + i, y + j), m2(a.b, a.w, x + i, y + j)], C = [m2(b.r, b.w, bu + i, bv + j), m2(b.g, b.w, bu + i, bv + j), m2(b.b, b.w, bu + i, bv + j)];
      if (Math.min(...A, ...C) < 0.012 || Math.max(...A, ...C) > 0.985) continue; // clipped colours say nothing about the grade
      out.push({ a: A, b: C });
    }
  }
  return out;
}

// symmetric positive definite solve (Cholesky), several right-hand sides; destroys A
function solve(A, n, rhs) {
  for (let j = 0; j < n; j++) {
    let d = A[j * n + j]; for (let k = 0; k < j; k++) d -= A[j * n + k] * A[j * n + k];
    d = Math.sqrt(Math.max(d, 1e-12)); A[j * n + j] = d;
    for (let i = j + 1; i < n; i++) { let s = A[i * n + j]; for (let k = 0; k < j; k++) s -= A[i * n + k] * A[j * n + k]; A[i * n + j] = s / d; }
  }
  return rhs.map((b) => {
    const x = Float64Array.from(b);
    for (let i = 0; i < n; i++) { for (let k = 0; k < i; k++) x[i] -= A[i * n + k] * x[k]; x[i] /= A[i * n + i]; }
    for (let i = n - 1; i >= 0; i--) { for (let k = i + 1; k < n; k++) x[i] -= A[k * n + i] * x[k]; x[i] /= A[i * n + i]; }
    return x;
  });
}

// keys: small pictures of one shot, evenly spaced. Returns one grade per key, relative to keys[anchor].
// Every matched block says "after correction these two colours are equal"; all of them are solved together.
function findDrift(keys, anchor, opts) {
  const o = Object.assign({ ridge: 0.1, smooth: 3, floor: 0.012, reach: 14 }, opts), N = keys.length; anchor = anchor || 0;
  if (N < 2) return keys.map(ID);
  const links = [];
  for (const s of [1, 2, 4, 8, 16]) for (let i = 0; i + s < N; i += s > 4 ? 2 : 1) { const m = blockMatches(keys[i], keys[i + s], o.reach); if (m.length >= 24) links.push({ i, j: i + s, m, w: 1 / m.length }); }
  if (!links.length) return keys.map(ID);
  let grades = keys.map(ID);
  const n = N * 4;
  for (let pass = 0; pass < 4; pass++) {
    const A = new Float64Array(n * n), R = [0, 1, 2].map(() => new Float64Array(n));
    for (const L of links) for (const q of L.m) {
      const p = apply(grades[L.i], ...q.a), r = apply(grades[L.j], ...q.b), e = Math.hypot(p[0] - r[0], p[1] - r[1], p[2] - r[2]);
      const w = L.w * (pass ? 1 / (1 + (e / 0.012) ** 2) : 1), va = [q.a[0], q.a[1], q.a[2], 1], vb = [q.b[0], q.b[1], q.b[2], 1];
      for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
        A[(L.i * 4 + a) * n + L.i * 4 + b] += w * va[a] * va[b]; A[(L.j * 4 + a) * n + L.j * 4 + b] += w * vb[a] * vb[b];
        A[(L.i * 4 + a) * n + L.j * 4 + b] -= w * va[a] * vb[b]; A[(L.j * 4 + a) * n + L.i * 4 + b] -= w * vb[a] * va[b];
      }
    }
    for (let k = 0; k < N; k++) for (let c = 0; c < 4; c++) {
      const id = k * 4 + c, hold = k === anchor ? 1e4 : 0;
      for (let r = 0; r < 3; r++) R[r][id] += (o.ridge * 0.05 + hold) * (r === c ? 1 : 0);
      A[id * n + id] += o.ridge * 0.05 + hold;
      if (k) { const z = o.smooth * 0.02, u = id - 4; A[id * n + id] += z; A[u * n + u] += z; A[id * n + u] -= z; A[u * n + id] -= z; }
    }
    const X = solve(A, n, R);
    grades = keys.map((_, k) => [0, 1, 2].flatMap((r) => [0, 1, 2, 3].map((c) => X[r][k * 4 + c])));
  }
  return driftSize(keys, grades) < o.floor ? keys.map(ID) : grades;
}
// biggest average colour change a set of key grades makes (0..1)
function driftSize(keys, grades) {
  let worst = 0;
  keys.forEach((s, k) => { let d = 0, n = 0; for (let i = 0; i < s.y.length; i += 23) { const p = apply(grades[k], s.r[i], s.g[i], s.b[i]); d += Math.hypot(p[0] - s.r[i], p[1] - s.g[i], p[2] - s.b[i]) / 1.732; n++; } worst = Math.max(worst, d / n); });
  return worst;
}

// ---------- palettes ----------
// k-means colours of several small pictures (seeded, so results repeat). grades: optional correction per picture.
function palette(pics, grades, k) {
  k = k || 80; const pts = [], per = Math.ceil(6000 / pics.length);
  pics.forEach((s, f) => { const st = Math.max(1, Math.floor(s.y.length / per)); for (let i = (f * 7) % st; i < s.y.length; i += st) pts.push(grades ? apply(grades[f], s.r[i], s.g[i], s.b[i]) : [s.r[i], s.g[i], s.b[i]]); });
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const cen = [pts[Math.floor(rnd() * pts.length)]], d2 = new Float64Array(pts.length).fill(1e9), D = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  while (cen.length < k) { let sum = 0; const c = cen[cen.length - 1]; pts.forEach((p, i) => { d2[i] = Math.min(d2[i], D(p, c)); sum += d2[i]; }); if (sum < 1e-9) break; let t = rnd() * sum, i = 0; while (i < pts.length - 1 && (t -= d2[i]) > 0) i++; cen.push(pts[i]); }
  let c = cen.map((p) => p.slice()), wt;
  for (let it = 0; it < 8; it++) {
    const s = c.map(() => [0, 0, 0, 0]);
    for (const p of pts) { let b = 0, bd = 1e9; for (let i = 0; i < c.length; i++) { const d = D(p, c[i]); if (d < bd) { bd = d; b = i; } } s[b][0] += p[0]; s[b][1] += p[1]; s[b][2] += p[2]; s[b][3]++; }
    c = c.map((p, i) => (s[i][3] ? [s[i][0] / s[i][3], s[i][1] / s[i][3], s[i][2] / s[i][3]] : p)); wt = s.map((v) => v[3]);
  }
  const out = c.map((p, i) => ({ c: p, w: Math.sqrt(wt[i] / pts.length) })).filter((p) => p.w > 0), tot = out.reduce((a, p) => a + p.w, 0);
  out.forEach((p) => { p.w /= tot; });
  return out;
}

// distance between colours: lightness and two colour-difference axes, colour weighted up
const opp = (p) => [0.33 * p[0] + 0.5 * p[1] + 0.17 * p[2], 1.1 * (p[0] - p[1]), 0.7 * (p[2] - 0.5 * (p[0] + p[1]))];

// ---------- static match ----------
// Unbalanced transport: a colour that exists in only one of the clips finds no partner and is left out of the fit.
function matchPalette(src, dst, opts) {
  const o = Object.assign({ ridge: 0.012, cross: 0.12, black: 0.3, reach: 0.02, floor: 0.008, gain: 0.0004 }, opts);
  const T = dst.map((q) => opp(q.c)), ns = src.length, nt = dst.length;
  const stat = (P) => [0, 1, 2].map((c) => { const m = P.reduce((a, p) => a + p.w * p.c[c], 0); return [m, Math.sqrt(P.reduce((a, p) => a + p.w * (p.c[c] - m) ** 2, 0))]; });
  const plan = (g, eps, rho) => {
    const S = src.map((p) => opp(apply(g, ...p.c))), K = new Float64Array(ns * nt), u = new Float64Array(ns).fill(1), v = new Float64Array(nt).fill(1), f = rho / (rho + eps);
    let cost = 0;
    for (let i = 0; i < ns; i++) for (let j = 0; j < nt; j++) K[i * nt + j] = Math.exp(-((S[i][0] - T[j][0]) ** 2 + (S[i][1] - T[j][1]) ** 2 + (S[i][2] - T[j][2]) ** 2) / eps);
    for (let it = 0; it < 25; it++) {
      for (let i = 0; i < ns; i++) { let s = 1e-30; for (let j = 0; j < nt; j++) s += K[i * nt + j] * v[j]; u[i] = Math.pow(src[i].w / s, f); }
      for (let j = 0; j < nt; j++) { let s = 1e-30; for (let i = 0; i < ns; i++) s += K[i * nt + j] * u[i]; v[j] = Math.pow(dst[j].w / s, f); }
    }
    for (let i = 0; i < ns; i++) for (let j = 0; j < nt; j++) K[i * nt + j] *= u[i] * v[j];
    // how badly the two palettes still disagree: distance to the nearest partner, both ways, capped
    const near = (P, Q, W) => { let t = 0; P.forEach((p, i) => { let b = 1; for (const q of Q) b = Math.min(b, (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2); t += W[i].w * Math.min(b, 0.02); }); return t; };
    cost = near(S, T, src) + near(T, S, dst);
    return { K, cost };
  };
  const fit = (K) => {
    const A = new Float64Array(16), R = [0, 1, 2].map(() => new Float64Array(4));
    for (let i = 0; i < ns; i++) { const x = [...src[i].c, 1]; for (let j = 0; j < nt; j++) { const w = K[i * nt + j]; if (w < 1e-9) continue; for (let a = 0; a < 4; a++) { for (let b = 0; b < 4; b++) A[a * 4 + b] += w * x[a] * x[b]; for (let r = 0; r < 3; r++) R[r][a] += w * x[a] * dst[j].c[r]; } } }
    const g = [];
    for (let r = 0; r < 3; r++) {
      const M = A.slice(), b = R[r].slice();
      for (let c = 0; c < 4; c++) { const k = c === 3 ? o.black : c === r ? o.ridge : o.cross; M[c * 5] += k; if (c === r) b[c] += k; }
      g.push(...solve(M, 4, [b])[0]);
    }
    return g;
  };
  const size = (g) => src.reduce((a, p) => { const q = apply(g, ...p.c); return a + p.w * Math.hypot(q[0] - p.c[0], q[1] - p.c[1], q[2] - p.c[2]) / 1.732; }, 0);
  const a = stat(src), b = stat(dst), start = ID();
  for (let c = 0; c < 3; c++) { const k = clamp(b[c][1] / Math.max(0.02, a[c][1]), 0.5, 2); start[c * 5] = k; start[c * 4 + 3] = b[c][0] - k * a[c][0]; }
  const runs = [ID(), blend(start, 0.5), start].map((g) => {
    for (const eps of [0.03, 0.02, 0.012, 0.008, 0.005, 0.003, 0.002, 0.0015, 0.0015, 0.0015]) g = fit(plan(g, eps, Math.max(o.reach, eps)).K);
    return { g, score: plan(g, 0.0015, o.reach).cost + 0.02 * size(g) ** 2 };
  });
  runs.sort((x, y) => x.score - y.score);
  const g = calmTint(runs[0].g);
  // a clip that already matches stays as it is: the grade must bring the palettes clearly closer
  return size(g) < o.floor || plan(ID(), 0.0015, o.reach).cost - runs[0].score < o.gain ? ID() : g;
}

// A wrong white balance tints greys by up to about 18%. A bigger tint comes from clips that show different things (a magenta
// stage against a blue street), and would turn whites green, so it is held back. Brightness and contrast stay as fitted.
function calmTint(g) {
  const W = [0.2126, 0.7152, 0.0722], sum = [0, 1, 2].map((r) => g[r * 4] + g[r * 4 + 1] + g[r * 4 + 2]), L = W[0] * sum[0] + W[1] * sum[1] + W[2] * sum[2], O = W[0] * g[3] + W[1] * g[7] + W[2] * g[11];
  const c = Math.max(...[0.3, 0.6, 0.9].map((v) => { const p = apply(g, v, v, v); return (Math.max(...p) - Math.min(...p)) / v; })); if (c <= 0.16) return g;
  const t = (0.16 + 0.06 * Math.tanh((c - 0.16) / 0.06)) / c, o = g.slice();
  for (let r = 0; r < 3; r++) { const d = (t - 1) * (sum[r] - L); for (let k = 0; k < 3; k++) o[r * 4 + k] += d * W[k]; o[r * 4 + 3] += (t - 1) * (g[r * 4 + 3] - O); }
  return o;
}

// ---------- using a grade ----------
// grade a whole frame; soft shoulder/toe so pushed colours don't clip hard
const soft = (v) => (v > 0.97 ? 0.97 + 0.03 * Math.tanh((v - 0.97) / 0.03) : v < 0.02 ? 0.02 - 0.02 * Math.tanh((0.02 - v) / 0.02) : v);
function gradeFrame(frame, g) {
  const d = frame.data, out = new Uint8Array(d.length), k = 1 / 255;
  if (g.every((v, i) => Math.abs(v - ID()[i]) < 1e-9)) { out.set(d); return { w: frame.w, h: frame.h, data: out }; }
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i] * k, gg = d[i + 1] * k, b = d[i + 2] * k;
    out[i] = soft(g[0] * r + g[1] * gg + g[2] * b + g[3]) * 255 + 0.5; out[i + 1] = soft(g[4] * r + g[5] * gg + g[6] * b + g[7]) * 255 + 0.5; out[i + 2] = soft(g[8] * r + g[9] * gg + g[10] * b + g[11]) * 255 + 0.5; out[i + 3] = d[i + 3];
  }
  return { w: frame.w, h: frame.h, data: out };
}
// grade at frame i from key grades placed at frame numbers `at`
function gradeAt(at, grades, i) {
  if (i <= at[0]) return grades[0];
  for (let k = 1; k < at.length; k++) if (i <= at[k]) return mix(grades[k - 1], grades[k], (i - at[k - 1]) / (at[k] - at[k - 1]));
  return grades[grades.length - 1];
}

module.exports = { ID, apply, chain, mix, blend, small, trimBars, blockMatches, findDrift, driftSize, palette, matchPalette, calmTint, gradeFrame, gradeAt, solve };
