"use strict";
// Pixel Scape: detailed mountains (0.16). The scene keeps a small 96 x 96 height grid per terrain (scene.js): that is what the
// dials, the brush and the Photoshop panel work on. This module grows it into a real mountain, in steps of twice the detail:
//   grid -> 256 -> 512 (live view, Draft) -> 1024 (Final), each step adding finer ridges and then letting rain run down it.
// Rain is simulated drop by drop: it cuts gullies, carries the rubble down and leaves it where the slope eases off.
// Result: { n, h, flow, sed, top, id }: heights in units of the peak, how much water passed and how much rubble was left (0..1).
const { clamp, hash2 } = require("./noise.js");
const S = require("./scene.js");
const LEVELS = [256, 512, 1024], LIVE = 512, FINAL = 1024;
let UID = 1;

// gradient noise, -1..1 (value noise shows its square grid when it is enlarged this much)
const GX = new Float32Array(64), GY = new Float32Array(64); for (let i = 0; i < 64; i++) { GX[i] = Math.cos(i / 64 * 6.2831853); GY[i] = Math.sin(i / 64 * 6.2831853); }
function gnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), a = x - xi, b = y - yi, u = a * a * a * (a * (a * 6 - 15) + 10), v = b * b * b * (b * (b * 6 - 15) + 10);
  const g = (i, j, dx, dy) => { const k = hash2(i, j) * 64 | 0; return GX[k] * dx + GY[k] * dy; };
  const p = g(xi, yi, a, b), q = g(xi + 1, yi, a - 1, b), r = g(xi, yi + 1, a, b - 1), s = g(xi + 1, yi + 1, a - 1, b - 1);
  return (p + (q - p) * u + (r - p) * v + (p - q - r + s) * u * v) * 1.5;
}
// a grid drawn at another size with smooth curves (Catmull-Rom), so the coarse grid never shows as facets
function resize(src, m, n) {
  const out = new Float32Array(n * n), tmp = new Float32Array(n * m), W = new Float32Array(n * 4), I = new Int32Array(n * 4);
  for (let i = 0; i < n; i++) { const x = i / (n - 1) * (m - 1), k = Math.min(m - 2, Math.floor(x)), t = x - k, t2 = t * t, t3 = t2 * t;
    W[i * 4] = (-t3 + 2 * t2 - t) / 2; W[i * 4 + 1] = (3 * t3 - 5 * t2 + 2) / 2; W[i * 4 + 2] = (-3 * t3 + 4 * t2 + t) / 2; W[i * 4 + 3] = (t3 - t2) / 2; for (let q = 0; q < 4; q++) I[i * 4 + q] = clamp(k - 1 + q, 0, m - 1); }
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const w = i * 4, r = j * m; tmp[j * n + i] = src[r + I[w]] * W[w] + src[r + I[w + 1]] * W[w + 1] + src[r + I[w + 2]] * W[w + 2] + src[r + I[w + 3]] * W[w + 3]; }
  for (let j = 0; j < n; j++) { const w = j * 4, a = I[w] * n, b = I[w + 1] * n, c = I[w + 2] * n, d = I[w + 3] * n; for (let i = 0; i < n; i++) out[j * n + i] = tmp[a + i] * W[w] + tmp[b + i] * W[w + 1] + tmp[c + i] * W[w + 2] + tmp[d + i] * W[w + 3]; }
  return out;
}
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const detailOf = (o) => (o.detail == null ? 70 : o.detail) / 100, weatherOf = (o) => (o.weather == null ? 60 : o.weather) / 100;

// tall narrow terrains get gentler ridges, or every crest becomes a needle (in steps, so the height dial rarely restarts the work)
const steep = (o) => Math.round(Math.min(1, 0.45 / Math.max(0.05, (o.h || 1) / (o.s || 1))) * 8) / 8;

// the starting grid without its finest speckle (which is only noise at that size), plus an imported map's own fine detail
function start(o, n) {
  const N = S.HM_N, base = S.heightmap(o); let a = base;
  if (!o.hmap && !(o.terrace > 0)) { a = new Float32Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const p = j * N + i, l = i ? p - 1 : p, r = i < N - 1 ? p + 1 : p, u = j ? p - N : p, d = j < N - 1 ? p + N : p; a[p] = base[p] * 0.4 + (base[l] + base[r] + base[u] + base[d]) * 0.15; } }
  const h = resize(a, N, n), hi = o.hmap && o.hmap.hi;
  if (hi) { const f = new Float32Array(hi.d.length); for (let p = 0; p < f.length; p++) f[p] = hi.d[p] / 65535; const fine = resize(f, hi.n, n), low = resize(o.hmap.d, N, n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const p = j * n + i, e = Math.max(Math.abs(i / (n - 1) * 2 - 1), Math.abs(j / (n - 1) * 2 - 1)); h[p] += (fine[p] - low[p]) * (1 - smooth(0.88, 0.97, e)); } }
  return h;
}
// ridges: sharp crests that split into smaller crests, bent by a slow warp. Octaves f0 .. f1 cells across the terrain
function* ridges(o, h, n, from, to) {
  const k = detailOf(o) * (o.hmap ? 0.3 : 1) * (o.terrace > 0 ? 0.35 : 1) * steep(o); if (k <= 0) return;
  const sd = (o.seed || 0) * 13.7 + 5, oct = []; let f = 5, a = 0.2; for (let q = 0; q < 9; q++) { if (q >= from && q < to) oct.push([f, a, q]); f *= 2.03; a *= 0.47; }
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const p = j * n + i, amp = smooth(-0.04, 0.42, h[p]); if (amp <= 0) continue;
      const u = i / (n - 1), v = j / (n - 1), wx = u + gnoise(u * 3 + sd, v * 3) * 0.06 + gnoise(u * 11, v * 11 + sd) * 0.012, wy = v + gnoise(u * 3, v * 3 + sd + 40) * 0.06 + gnoise(u * 11 + 9, v * 11 + sd) * 0.012; let s = 0;
      for (const [fr, am, q] of oct) { let r = 1 - Math.abs(gnoise(wx * fr + sd + q * 17.1, wy * fr - q * 9.3)) * 1.7; r = r * Math.abs(r); s += (r - 0.38) * am; }
      h[p] += s * amp * k;
    }
    if ((j & 15) === 15) yield;
  }
}
// rain: each drop rolls downhill, digging while it speeds up and dropping its load when it slows down or pools
function* rain(o, h, n, drops, flow, sed, seed) {
  const k = weatherOf(o) * (o.hmap ? 0.5 : 1); if (k <= 0) return;
  let rs = (seed * 7919 + 17) >>> 0; const rnd = () => { rs = (Math.imul(rs, 1664525) + 1013904223) >>> 0; return rs / 4294967296; };
  const R = n > 512 ? 2 : 3, BO = [], BW = []; let sum = 0; for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) { const d = Math.hypot(x, y); if (d < R) { BO.push(y * n + x); BW.push(1 - d / R); sum += 1 - d / R; } } for (let i = 0; i < BW.length; i++) BW[i] /= sum;
  const sc = n / 256, total = Math.round(drops * k), life = Math.round(44 * Math.sqrt(sc)), nb = BO.length, M = R + 1, was = h.slice();   // the shape before the rain: basins fill and gullies cut only so far, so craters and sculpting stay
  for (let c = 0; c < total; c++) {
    let x = M + rnd() * (n - 2 * M - 1), y = M + rnd() * (n - 2 * M - 1), dx = 0, dy = 0, sp = 1, water = 1, load = 0;
    if (h[(y | 0) * n + (x | 0)] < 0.01) continue;
    for (let t = 0; t < life; t++) {
      const xi = x | 0, yi = y | 0, p = yi * n + xi, u = x - xi, v = y - yi, a = h[p], b = h[p + 1], d = h[p + n], e = h[p + n + 1];
      const gx = (b - a) * (1 - v) + (e - d) * v, gy = (d - a) * (1 - u) + (e - b) * u, h0 = a * (1 - u) * (1 - v) + b * u * (1 - v) + d * (1 - u) * v + e * u * v;
      dx = dx * 0.06 - gx * 0.94; dy = dy * 0.06 - gy * 0.94; const l = Math.hypot(dx, dy); if (l < 1e-9) break; dx /= l; dy /= l; x += dx; y += dy;
      if (x < M || y < M || x > n - 1 - M || y > n - 1 - M) break;
      flow[p] += water;
      const x2 = x | 0, y2 = y | 0, q = y2 * n + x2, u2 = x - x2, v2 = y - y2, h1 = h[q] * (1 - u2) * (1 - v2) + h[q + 1] * u2 * (1 - v2) + h[q + n] * (1 - u2) * v2 + h[q + n + 1] * u2 * v2, dh = h1 - h0;
      const cap = Math.max(-dh * sc, 0.0006) * sp * water * 5 / sc;
      if (load > cap || dh > 0) { const m = dh > 0 ? Math.min(dh, load) : (load - cap) * 0.3; load -= m; if (h[p] - was[p] > 0.045) continue; h[p] += m * (1 - u) * (1 - v); h[p + 1] += m * u * (1 - v); h[p + n] += m * (1 - u) * v; h[p + n + 1] += m * u * v; sed[p] += m * sc; }
      else if (was[p] - h[p] < 0.16) { const m = Math.min((cap - load) * 0.32, -dh); for (let i = 0; i < nb; i++) h[p + BO[i]] -= m * BW[i]; load += m; }
      sp = Math.sqrt(Math.max(0.01, sp * sp - dh * sc * 6)); water *= 0.985; if (h1 < -0.02) break;
    }
    if ((c & 1023) === 1023) yield;
  }
}
// rubble settles: slopes steeper than rock can hold slump a little, which also takes out single-cell spikes
function settle(h, n, hard) {
  const b = h.slice(); for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const p = j * n + i, m = (b[p - 1] + b[p + 1] + b[p - n] + b[p + n]) / 4, d = b[p] - m; h[p] = b[p] - (d > hard ? d - hard : d < -hard ? d + hard : 0) - d * 0.12; }
}
const spread = (a, n) => { const b = a.slice(); for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const p = j * n + i; a[p] = (b[p] * 4 + (b[p - 1] + b[p + 1] + b[p - n] + b[p + n]) * 2 + b[p - n - 1] + b[p - n + 1] + b[p + n - 1] + b[p + n + 1]) / 16; } };
function done(n, h, flow, sed) {   // water and rubble as 0..1 pictures
  const F = new Float32Array(n * n), D = new Float32Array(n * n), sc = 1 / (n / 256); let top = 0;
  for (let p = 0; p < n * n; p++) { F[p] = 1 - Math.exp(-flow[p] * 0.045); D[p] = 1 - Math.exp(-Math.max(0, sed[p]) * 90 * sc); if (h[p] > top) top = h[p]; }
  spread(F, n); spread(D, n); return { n, h, flow: F, sed: D, top, id: UID++ };
}

// ---- results are kept per height grid: heightmap() returns the same array until the shape changes
const cache = new WeakMap(), big = [], lastOf = new WeakMap();
const keyOf = (o) => [steep(o), detailOf(o), weatherOf(o), o.seed, o.hmap ? o.hmap.id : ""].join("|");
function shelf(o) { const b = S.heightmap(o); let c = cache.get(b); if (!c) cache.set(b, c = new Map()); const k = keyOf(o); let r = c.get(k); if (!r) { if (c.size > 6) c.clear(); c.set(k, r = {}); } return r; }
// work in small pieces: yields often, returns the finished level
function* build(o, level) {
  const sh = shelf(o), seed = (o.seed || 0) + 3; if (sh[level]) return sh[level];
  let st = null;
  for (let q = 0; q < LEVELS.length && LEVELS[q] <= level; q++) {
    const n = LEVELS[q]; if (sh["w" + n]) { st = sh["w" + n]; continue; }
    let h, flow, sed;
    if (!st) { h = start(o, n); flow = new Float32Array(n * n); sed = new Float32Array(n * n); yield* ridges(o, h, n, 0, 4); }
    else { h = resize(st.h, st.n, n); flow = resize(st.flow, st.n, n); sed = resize(st.sed, st.n, n); yield* ridges(o, h, n, q + 3, q + 4 + (q === 2 ? 1 : 0)); }
    yield; yield* rain(o, h, n, [90000, 150000, 260000][q], flow, sed, seed + q); settle(h, n, 0.02 * 256 / n); yield;
    st = { n, h, flow, sed }; if (n < FINAL) sh["w" + n] = st;
  }
  const r = done(st.n, st.h, st.flow, st.sed); sh[level] = r;
  if (level === FINAL) { big.push(sh); if (big.length > 4) { const old = big.shift(); if (!big.includes(old)) delete old[FINAL]; } }
  if (level <= LIVE) remember(o, r); return r;
}
function make(o, level) { const g = build(o, level); let s = g.next(); while (!s.done) s = g.next(); return s.value; }
const ready = (o, level) => shelf(o)[level || LIVE] || null;
// while a dial or the brush is moving: the new coarse shape with the last mountain's detail laid over it
function remember(o, r) { const b = start(o, r.n), d = new Float32Array(b.length); for (let p = 0; p < d.length; p++) d[p] = r.h[p] - b[p]; lastOf.set(o, { d, r, key: keyOf(o) }); }
function quick(o) {
  const sh = shelf(o), L = lastOf.get(o); if (sh.quick && sh.quickOf === (L && L.r.id)) return sh.quick;
  let r;
  if (L && L.key === keyOf(o)) { const n = L.r.n, h = start(o, n); let top = 0; for (let p = 0; p < h.length; p++) { h[p] += L.d[p] * smooth(-0.02, 0.1, h[p]); if (h[p] > top) top = h[p]; } r = { n, h, flow: L.r.flow, sed: L.r.sed, top, id: UID++ }; }
  else { const n = LEVELS[0], h = start(o, n), z = new Float32Array(n * n); for (const _ of ridges(o, h, n, 0, 4)); r = done(n, h, z, z); }
  sh.quick = r; sh.quickOf = L && L.r.id; return r;
}
// height at u, v (0..1 across the terrain), in units of the peak
function at(r, u, v) {
  const n = r.n, a = r.h; u = clamp(u, 0, 1) * (n - 1); v = clamp(v, 0, 1) * (n - 1); const i = Math.min(u | 0, n - 2), j = Math.min(v | 0, n - 2), x = u - i, y = v - j, p = j * n + i;
  return (a[p] * (1 - x) + a[p + 1] * x) * (1 - y) + (a[p + n] * (1 - x) + a[p + n + 1] * x) * y;
}
module.exports = { LIVE, FINAL, LEVELS, build, make, ready, quick, at, resize, gnoise };
