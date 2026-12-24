"use strict";
// What time does to a surface: cracks, scratches, worn edges, dirt, rust, moss, snow, water. Pure JS.
// Each layer changes colour, height, roughness and metal together, so the normal map and the shine agree with the colour.
const Noise = require("./noise.js");
const c01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v), ss = (a, b, v) => { const t = c01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const rgb = (h) => { const v = parseInt(String(h).slice(1), 16) || 0; return [(v >> 16) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255]; };
function defaults() {
  return {
    cracks: { amount: 0, count: 6, width: 25, depth: 60, seed: 1 },
    scratch: { amount: 0, length: 30, spread: 40, seed: 1 },
    wear: { amount: 0, width: 30, patchy: 50, colour: "#B8B2A8", rough: 45, metal: false, seed: 1 },
    dirt: { amount: 0, spread: 40, patchy: 50, colour: "#3A2E22", rough: 95, seed: 1 },
    rust: { amount: 0, size: 40, colour: "#8A3F1C", seed: 1 },
    moss: { amount: 0, thick: 40, size: 40, colour: "#4C6B2A", seed: 1 },
    snow: { amount: 0, thick: 50, soft: 40, colour: "#F2F6FA", seed: 1 },
    water: { level: 0, damp: 40, murk: 30, colour: "#3B4A40", ripple: 0, seed: 1 }
  };
}
const on = (L) => !!L && (L.amount || L.level) > 0;
const active = (P) => Object.keys(defaults()).some((k) => on(P[k]));
// m: { w, h, albedo, height, rough, metal } is changed in place. blur(f, w, h, r, wrap) comes from material.js.
// Returns masks 0..1: { wear, dirt, growth, wet } for the masks map.
function apply(m, P, wrap, blur) {
  const { w, h, albedo: A, height: H, rough: R, metal: M } = m, n = w * h, s = Math.max(w, h) / 512, zero = () => new Float32Array(n), masks = { wear: zero(), dirt: zero(), growth: zero(), wet: zero() };
  const cover = (i, k, col, tex) => { for (let c = 0; c < 3; c++) A[i * 3 + c] += (c01(col[c] * tex) - A[i * 3 + c]) * k; };
  const speckle = (L, cells, oct) => Noise.smooth(w, h, cells, oct, L.seed || 1), centre = (f) => { let a = 0; for (let i = 0; i < n; i++) a += f[i]; a /= n; return (i) => c01(0.5 + (f[i] - a) * 2.4); };
  // the value that `share` (0..1) of f lies above, so an amount covers the same share of a flat wall and of deep gravel
  const cutAt = (f, share) => { let lo = Infinity, hi = -Infinity; for (let i = 0; i < n; i++) { if (f[i] < lo) lo = f[i]; if (f[i] > hi) hi = f[i]; } const N = 1024, hist = new Uint32Array(N), k = (N - 1) / Math.max(1e-6, hi - lo); for (let i = 0; i < n; i++) hist[(f[i] - lo) * k | 0]++; let c = 0, b = N; while (b > 0 && c < share * n) c += hist[--b]; return lo + b / k; };
  // cavity: how far a point lies under its surroundings; edge: how far above
  const relief = (r) => { const b = blur(H, w, h, r * s, wrap); return (i) => H[i] - b[i]; };
  if (on(P.cracks)) {
    const L = P.cracks, f = Noise.cells(w, h, L.count, 0.02 + L.width / 100 * 0.25, L.seed), where = centre(speckle(L, 3, 2)), t = L.amount / 100;
    for (let i = 0; i < n; i++) { const k = f[i] * ss(1 - t * 1.3, 1.3 - t * 1.3, where(i)); if (k <= 0) continue; H[i] = c01(H[i] - k * L.depth / 100 * 0.8); cover(i, k * 0.75, [A[i * 3] * 0.25, A[i * 3 + 1] * 0.25, A[i * 3 + 2] * 0.25], 1); R[i] += (0.95 - R[i]) * k; }
  }
  if (on(P.scratch)) {
    const L = P.scratch, f = Noise.scratches(w, h, Math.round(L.amount * 1.6), L.length / 100 * 0.8, L.spread / 100, L.seed);
    for (let i = 0; i < n; i++) if (f[i]) { H[i] = c01(H[i] - f[i] * 0.12); R[i] = c01(R[i] + f[i] * 0.22); cover(i, f[i] * 0.4, [0.8, 0.8, 0.8], 1); }
  }
  if (on(P.wear)) {
    const L = P.wear, up = relief(2 + L.width / 100 * 14), sp = centre(speckle(L, 10, 4)), t = L.amount / 100, col = rgb(L.colour), src = Float32Array.from(H);
    const e = Float32Array.from(src, (_, i) => up(i));
    for (let i = 0; i < n; i++) { const cut = 0.32 * (1 - t) + (0.5 - sp(i)) * 0.5 * L.patchy / 100, k = ss(cut, cut + 0.07, e[i]) * Math.min(1, t * 3); if (k <= 0) continue; masks.wear[i] = k; cover(i, k * 0.9, col, 0.8 + 0.4 * sp(i)); R[i] += (L.rough / 100 - R[i]) * k; if (L.metal) M[i] += (1 - M[i]) * k; }
  }
  if (on(P.rust)) {
    const L = P.rust, f = centre(speckle(L, 2 + (100 - L.size) / 100 * 14, 5)), g = centre(speckle({ seed: L.seed + 5 }, 40, 3)), t = L.amount / 100, col = rgb(L.colour);
    for (let i = 0; i < n; i++) { const k = ss(1 - t * 1.15, 1.18 - t * 1.15, f(i) + (0.5 - H[i]) * 0.15); if (k <= 0) continue; cover(i, k * 0.92, col, 0.55 + 0.9 * g(i)); R[i] += (0.92 - R[i]) * k; M[i] *= 1 - k; H[i] = c01(H[i] + (g(i) - 0.35) * 0.1 * k); masks.dirt[i] = Math.max(masks.dirt[i], k); }
  }
  if (on(P.dirt)) {
    const L = P.dirt, up = relief(4 + L.spread / 100 * 40), sp = centre(speckle(L, 6, 5)), t = L.amount / 100, col = rgb(L.colour), e = Float32Array.from(H, (_, i) => up(i));
    const low = e.map((v, i) => -v * 1.6 + (0.5 - H[i]) * 0.4 + (sp(i) - 0.5) * (0.25 + L.patchy / 100)), at = cutAt(low, t);
    for (let i = 0; i < n; i++) { const k = ss(at - 0.12, at + 0.2, low[i]) * 0.92; if (k <= 0) continue; masks.dirt[i] = Math.max(masks.dirt[i], k); cover(i, k, col, 0.75 + 0.5 * sp(i)); R[i] += (L.rough / 100 - R[i]) * k; M[i] *= 1 - k; }
  }
  if (on(P.moss)) {
    const L = P.moss, f = centre(speckle(L, 2 + (100 - L.size) / 100 * 12, 4)), g = centre(speckle({ seed: L.seed + 3 }, 60, 3)), t = L.amount / 100, col = rgb(L.colour);
    const grow = new Float32Array(n); for (let i = 0; i < n; i++) grow[i] = f(i) + (0.5 - H[i]) * 0.55 + (g(i) - 0.5) * 0.12; const at = cutAt(grow, t * 0.97);
    for (let i = 0; i < n; i++) { const k = ss(at - 0.06, at + 0.08, grow[i]); if (k <= 0) continue; masks.growth[i] = k; cover(i, Math.min(1, k * 1.15) * 0.96, col, 0.45 + 1.1 * g(i)); R[i] += (0.97 - R[i]) * k; M[i] *= 1 - k; H[i] = c01(H[i] + k * (L.thick / 100 * 0.3 + (g(i) - 0.5) * 0.16)); }
  }
  if (on(P.snow)) {
    // snow fills a level from above: it lies on what is high, then buries the rest as the amount grows
    const L = P.snow, f = centre(speckle(L, 4, 3)), g = centre(speckle({ seed: L.seed + 8 }, 90, 2)), t = L.amount / 100, col = rgb(L.colour), soft = 0.04 + L.soft / 100 * 0.35, base = blur(H, w, h, (2 + L.soft / 100 * 20) * s, wrap);
    const lie = new Float32Array(n); for (let i = 0; i < n; i++) lie[i] = base[i] * 0.6 + f(i) * 0.4 + (g(i) - 0.5) * 0.05; const at = cutAt(lie, Math.min(1, t * 1.05)) - (t > 0.9 ? (t - 0.9) * 5 * soft : 0);
    for (let i = 0; i < n; i++) { const k = ss(at - soft / 2, at + soft / 2, lie[i]); if (k <= 0) continue; masks.growth[i] = Math.max(masks.growth[i], k); cover(i, k, col, 0.93 + 0.07 * g(i)); R[i] += (0.72 - R[i]) * k; M[i] *= 1 - k; const top = c01(base[i] * 0.6 + L.thick / 100 * 0.5 + g(i) * 0.03); H[i] += (Math.max(H[i], top) - H[i]) * k; }
  }
  if (on(P.water)) {
    const L = P.water, lv = L.level / 100, col = rgb(L.colour), rip = L.ripple ? centre(speckle(L, 14, 2)) : null;
    for (let i = 0; i < n; i++) {
      const under = ss(-0.015, 0.015, lv - H[i]), damp = ss(-0.02 - L.damp / 100 * 0.45, 0.01, lv - H[i]) * Math.min(1, L.damp / 20), k = Math.max(under, damp * 0.75); if (k <= 0) continue;
      const dark = 1 - 0.42 * k * (1 - 0.6 * M[i]); for (let c = 0; c < 3; c++) A[i * 3 + c] *= dark;   // wet stone and soil look darker
      if (under) cover(i, under * L.murk / 100 * (0.45 + 0.55 * c01((lv - H[i]) * 3)), col, 1);
      R[i] += ((under > 0.5 ? 0.04 : Math.max(0.12, R[i] * 0.45)) - R[i]) * k; if (under) { M[i] *= 1 - under; H[i] += (lv + (rip ? (rip(i) - 0.5) * 0.06 * L.ripple / 100 : 0) - H[i]) * under; }
      masks.wet[i] = k;
    }
  }
  for (let i = 0; i < n; i++) { H[i] = c01(H[i]); R[i] = c01(R[i]); M[i] = c01(M[i]); }
  return masks;
}
module.exports = { defaults, active, apply, rgb };
