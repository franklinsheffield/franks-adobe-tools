"use strict";
// Pixel Scape physics: moving water.
//   Sea      open water at any size, a sum of thousands of waves that travel at their real speeds (Tessendorf's published
//            method: a wave spectrum turned into a surface by a fast Fourier transform). Any moment can be asked for directly.
//   ripples  rings and wakes from objects that fall into or float on the sea
//   flow     springs, rivers and burst dams that run downhill over the scene and pool in hollows (shallow water in columns)
const H = require("./simshape.js");
const { clamp, rng } = H;
const { vnoise } = require("./noise.js");

// ---- fast Fourier transform of an n x n grid of complex numbers, in place (n = a power of two), inverse, not divided
const plans = new Map();
function plan(n) { if (plans.has(n)) return plans.get(n); const c = new Float64Array(n / 2), s = new Float64Array(n / 2), r = new Uint16Array(n), b = Math.log2(n); for (let i = 0; i < n / 2; i++) { c[i] = Math.cos(2 * Math.PI * i / n); s[i] = Math.sin(2 * Math.PI * i / n); } for (let i = 0; i < n; i++) { let v = 0; for (let k = 0; k < b; k++) if (i & (1 << k)) v |= 1 << (b - 1 - k); r[i] = v; } const p = { c, s, r }; plans.set(n, p); return p; }
function line(re, im, o, st, n, p) {
  for (let i = 0; i < n; i++) { const j = p.r[i]; if (j > i) { const a = o + i * st, b = o + j * st; let t = re[a]; re[a] = re[b]; re[b] = t; t = im[a]; im[a] = im[b]; im[b] = t; } }
  for (let m = 2; m <= n; m <<= 1) { const h = m >> 1, q = n / m; for (let i = 0; i < n; i += m) for (let k = 0; k < h; k++) { const a = o + (i + k) * st, b = a + h * st, wr = p.c[k * q], wi = p.s[k * q], xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr; re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi; } }
}
function ifft2(re, im, n) { const p = plan(n); for (let j = 0; j < n; j++) line(re, im, j * n, 1, n, p); for (let i = 0; i < n; i++) line(re, im, i, n, n, p); }

const G = 9.81, SEA = { height: 0.6, length: 14, dir: 30, spread: 45, chop: 70, foam: 40, detail: 60, speed: 100, loop: 0, seed: 1 };
class Sea {
  /* settings: height = crest to trough of the big waves (m), length = distance between big crests (m), dir = where they
     travel (degrees), spread = how mixed the directions are, chop = how sharp the crests are, foam, detail = small waves,
     speed = percent of real speed, loop = seconds after which the motion repeats (0 = never) */
  constructor(s) {
    this.s = s = Object.assign({}, SEA, s); const N = this.N = 128, kp = 2 * Math.PI / s.length, wp = Math.sqrt(G * kp), rnd = rng(s.seed * 77 + 5), nrm = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
    const La = s.length * 7, Lb = La / 6.854, kc = Math.PI * N / La * 0.7, th0 = s.dir * H.D2R, dx = Math.sin(th0), dz = Math.cos(th0); let vr = 0;
    this.bands = [[La, 0, kc], [Lb, kc, 1e9]].map(([L, k0, k1], b) => {
      const B = { L, w: new Float64Array(N * N), kx: new Float64Array(N * N), kz: new Float64Array(N * N), a: new Float64Array(N * N * 2), at: -1 };
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const q = j * N + i, kx = (i < N / 2 ? i : i - N) * 2 * Math.PI / L, kz = (j < N / 2 ? j : j - N) * 2 * Math.PI / L, k = Math.hypot(kx, kz), e = [nrm(), nrm()]; B.kx[q] = kx; B.kz[q] = kz; if (k < 1e-9 || k < k0 || k >= k1 || i === N / 2 || j === N / 2) continue;
        let w = Math.sqrt(G * k), S = Math.pow(w, -5) * Math.exp(-1.25 * Math.pow(wp / w, 4)); S *= Math.pow(3.3, Math.exp(-Math.pow((w - wp) / ((w <= wp ? 0.07 : 0.09) * wp), 2) / 2));   // the shape measured in real seas (JONSWAP)
        const c = (kx * dx + kz * dz) / k, pw = 2 + Math.pow((100 - s.spread) / 100, 2) * 60, D = c > 0 ? Math.pow(c, pw) : 0.02 * s.spread / 100 * Math.pow(-c, 2); S *= D * (0.5 * Math.sqrt(G / k)) / k * (k > kp * 3 ? Math.pow(s.detail / 60, 1.5) : 1);
        const A = Math.sqrt(S / 2) * 2 * Math.PI / L; B.a[q * 2] = e[0] * A; B.a[q * 2 + 1] = e[1] * A; vr += 2 * S * Math.pow(2 * Math.PI / L, 2);
        w *= s.speed / 100; if (s.loop > 0) { const u = 2 * Math.PI / s.loop; w = Math.max(1, Math.round(w / u)) * u; } B.w[q] = w;
      }
      B.H = new Float32Array(N * N); B.X = new Float32Array(N * N); B.Z = new Float32Array(N * N); B.J = new Float32Array(N * N); return B;
    });
    this.k = vr > 0 ? s.height / 4 / Math.sqrt(vr) : 0; this.t = NaN;   // the big waves are about four times the typical deviation
  }
  set(t) { // work out the surface at t seconds
    if (t === this.t) return this; this.t = t; const N = this.N, lam = this.s.chop / 100;
    for (const B of this.bands) {
      const a = new Float64Array(N * N), b = new Float64Array(N * N), c = new Float64Array(N * N), d = new Float64Array(N * N);
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const q = j * N + i, m = ((N - j) % N) * N + (N - i) % N, cs = Math.cos(B.w[q] * t), sn = Math.sin(B.w[q] * t), cm = Math.cos(B.w[m] * t), sm = Math.sin(B.w[m] * t), ar = B.a[q * 2], ai = B.a[q * 2 + 1], br = B.a[m * 2], bi = -B.a[m * 2 + 1];
        const hr = (ar * cs + ai * sn + br * cm - bi * sm) * this.k, hi = (ai * cs - ar * sn + bi * cm + br * sm) * this.k;   // waves run along +k; the mirrored half keeps the surface real
        const k = Math.hypot(B.kx[q], B.kz[q]) || 1, ux = B.kx[q] / k, uz = B.kz[q] / k; a[q] = hr; b[q] = hi;
        const xr = -hi * ux, xi = hr * ux, zr = -hi * uz, zi = hr * uz; c[q] = xr - zi; d[q] = xi + zr;   // the two sideways shifts share one transform: x comes back in the real part, z in the imaginary
      }
      ifft2(a, b, N); ifft2(c, d, N); const u = N / B.L / 2;
      for (let q = 0; q < N * N; q++) { B.H[q] = a[q]; B.X[q] = lam * c[q]; B.Z[q] = lam * d[q]; }
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const q = j * N + i, l = j * N + (i + N - 1) % N, r = j * N + (i + 1) % N, o = ((j + N - 1) % N) * N + i, p = ((j + 1) % N) * N + i; B.J[q] = ((B.X[r] - B.X[l]) + (B.Z[p] - B.Z[o])) * u; }
    }
    return this;
  }
  // the sideways and upward shift of the water that rests at x, z: out = [dx, height, dz, squeeze]
  shift(x, z, out, far) {
    const N = this.N; out[0] = out[1] = out[2] = out[3] = 0; const n = far > 220 ? 1 : 2;
    for (let e = 0; e < n; e++) { const B = this.bands[e], u = x / B.L * N, v = z / B.L * N, fu = Math.floor(u), fv = Math.floor(v), a = u - fu, b = v - fv, i = ((fu % N) + N) % N, j = ((fv % N) + N) % N, i1 = (i + 1) % N, j1 = (j + 1) % N, p = j * N + i, q = j * N + i1, r = j1 * N + i, s = j1 * N + i1, w0 = (1 - a) * (1 - b), w1 = a * (1 - b), w2 = (1 - a) * b, w3 = a * b;
      out[0] += B.X[p] * w0 + B.X[q] * w1 + B.X[r] * w2 + B.X[s] * w3; out[1] += B.H[p] * w0 + B.H[q] * w1 + B.H[r] * w2 + B.H[s] * w3; out[2] += B.Z[p] * w0 + B.Z[q] * w1 + B.Z[r] * w2 + B.Z[s] * w3; out[3] += B.J[p] * w0 + B.J[q] * w1 + B.J[r] * w2 + B.J[s] * w3; }
    return out;
  }
  height(x, z) { const o = this.o || (this.o = [0, 0, 0, 0]); let X = x, Z = z; for (let k = 0; k < 3; k++) { this.shift(X, Z, o, 0); X = x - o[0]; Z = z - o[2]; } return this.shift(X, Z, o, 0)[1]; }   // which bit of water is above this spot now
  foamAt(sq) { return this.s.foam ? clamp((-sq - (0.75 - this.s.foam / 100 * 0.6)) * 2.2, 0, 1) : 0; }
}

// ---- rings and wakes. bodies(t) = [[x, y, z, reach, volume]...] of everything that can touch the water
function ripples(area, env) {
  const N = 192, L = area.size, h = L / N, dt = 1 / env.fps, c = clamp(Math.sqrt(G * 0.5), 1, 3), sub = Math.max(2, Math.ceil(c * dt / h / 0.5)), e = dt / sub, k = c * c * e * e / h / h;
  let u = new Float32Array(N * N), v = new Float32Array(N * N), was = null; const edge = new Float32Array(N * N), max = { v: 0 };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const d = Math.min(i, j, N - 1 - i, N - 1 - j) / (N * 0.12); edge[j * N + i] = d >= 1 ? 1 : 1 - 0.12 * (1 - d) * (1 - d); }   // waves fade out at the border instead of bouncing back
  const sunk = (list) => { const S = new Float32Array(N * N); for (const [x, y, z, r, vol, lvl] of list) { const under = clamp((lvl - y + r) / (2 * r), 0, 1); if (!under) continue; const ci = (x - area.x) / h + N / 2, cj = (z - area.z) / h + N / 2, R = Math.max(1.5, r / h * 0.9), a0 = Math.max(1, Math.floor(ci - R * 2)), a1 = Math.min(N - 2, Math.ceil(ci + R * 2)), b0 = Math.max(1, Math.floor(cj - R * 2)), b1 = Math.min(N - 2, Math.ceil(cj + R * 2)), D = vol * under / (Math.PI * R * R * h * h);
      for (let j = b0; j <= b1; j++) for (let i = a0; i <= a1; i++) S[j * N + i] += D * Math.exp(-((i - ci) ** 2 + (j - cj) ** 2) / (R * R)); } return S; };
  return { N, L, x: area.x, z: area.z, step(list) {
    const S = sunk(list); if (was) { const g = 1 / sub; for (let n = 0; n < sub; n++) {
      for (let q = 0; q < N * N; q++) { const d = clamp(S[q] - was[q], -0.3, 0.3); u[q] += d * g * 0.9; }   // the water a body pushes aside has to go somewhere
      for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const q = j * N + i; v[q] = (v[q] + k * (u[q - 1] + u[q + 1] + u[q - N] + u[q + N] - 4 * u[q])) * 0.9985 * edge[q]; }
      for (let q = 0; q < N * N; q++) u[q] = (u[q] + v[q]) * edge[q]; } }
    was = S; for (let q = 0; q < N * N; q++) if (Math.abs(u[q]) > max.v) max.v = Math.abs(u[q]);
    const F = new Int16Array(N * N); for (let q = 0; q < N * N; q++) F[q] = clamp(u[q], -3, 3) * 10000; return F; } };
}
function rippleAt(R, F, x, z) { const N = R.N, u = (x - R.x) / R.L * N + N / 2, v = (z - R.z) / R.L * N + N / 2; if (u < 0 || v < 0 || u >= N - 1 || v >= N - 1) return 0; const i = u | 0, j = v | 0, a = u - i, b = v - j, q = j * N + i; return ((F[q] * (1 - a) + F[q + 1] * a) * (1 - b) + (F[q + N] * (1 - a) + F[q + N + 1] * a) * b) / 10000; }

// ---- running water. bedAt(x, z) = the height of whatever is there
const MODES = ["Spring", "Dam burst", "Rain"];
function flow(o, s, bedAt, env) {
  const N = Math.round(s.detail), L = s.area, h = L / N, x0 = o.x - L / 2 + h / 2, z0 = o.z - L / 2 + h / 2, bed = new Float32Array(N * N), d = new Float64Array(N * N), fx = new Float64Array((N + 1) * N), fz = new Float64Array(N * (N + 1)), fps = env.fps;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) bed[j * N + i] = bedAt(x0 + i * h, z0 + j * h);
  const R = Math.max(h * 1.6, o.s * Math.max(o.sx || 1, o.sz || 1)), src = []; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = Math.abs(x0 + i * h - o.x), b = Math.abs(z0 + j * h - o.z), r = o.type === "cube" ? Math.max(a, b) : Math.hypot(a, b); if (s.mode === "Rain" || r < R) src.push([j * N + i, s.mode === "Rain" ? 1 : 1 - (r / R) ** 2 * 0.7]); }
  const all = src.reduce((a, q) => a + q[1], 0); let now = 0;
  if (s.mode === "Dam burst") { const top = o.y + o.s * (o.sy || 1); for (const [q] of src) d[q] = Math.max(0, top - bed[q]); }   // the object is a block of water
  if (s.sea != null) for (let q = 0; q < N * N; q++) if (bed[q] < s.sea) d[q] = s.sea - bed[q];
  const deep = () => { let m = 0.05; for (let q = 0; q < N * N; q++) if (d[q] > m) m = d[q]; return m; };
  const wet = 1e-4;
  return { N, L, h, x: x0, z: z0, bed, step() {
    const t = now / fps; now++; const run = t >= s.start && (!(s.stop > 0) || t < s.stop), burst = s.mode === "Dam burst" && t < s.start;
    if (!burst) { const sub = clamp(Math.ceil(Math.sqrt(G * deep()) / fps / h / 0.35), 2, 24), e = 1 / fps / sub, fr = Math.exp(-s.drag / 100 * 6 * e);
      for (let n = 0; n < sub; n++) {
        if (run && s.mode !== "Dam burst") { const add = s.rate / 1000 * e / (h * h) / all; for (const [q, w] of src) d[q] += add * w; }   // litres a second
        // each column pushes water at its neighbours through the step in their surfaces
        const acc = (F, f, a, b) => { const ha = bed[a] + d[a], hb = bed[b] + d[b], top = Math.max(bed[a], bed[b]), dp = Math.max(0, Math.max(ha, hb) - top); if (dp <= wet) { F[f] = 0; return; } let v = F[f] * fr + G * e * (ha - hb) / h; const lim = Math.min(h / e * 0.25, 1.2 * Math.sqrt(2 * G * Math.max(Math.abs(ha - hb), dp))); v = clamp(v, -lim, lim); v /= 1 + e * 0.02 * Math.abs(v) / dp; F[f] = v; };   // F = speed; thin water is slowed by the ground
        for (let j = 0; j < N; j++) for (let i = 1; i < N; i++) acc(fx, j * (N + 1) + i, j * N + i - 1, j * N + i);
        for (let j = 1; j < N; j++) for (let i = 0; i < N; i++) acc(fz, j * N + i, (j - 1) * N + i, j * N + i);
        for (let i = 0; i < N; i++) { fz[i] = -out(i); fz[N * N + i] = out((N - 1) * N + i); fx[i * (N + 1)] = -out(i * N); fx[i * (N + 1) + N] = out(i * N + N - 1); }
        // move the water; a column never gives away more than it has
        const Q = e / h, give = (F, f, a, b) => { const v = F[f]; return v > 0 ? (a < 0 ? 0 : v * depth(a, b)) : v < 0 ? (b < 0 ? 0 : v * depth(b, a)) : 0; };
        const qx = this.qx || (this.qx = new Float64Array(fx.length)), qz = this.qz || (this.qz = new Float64Array(fz.length)), k = this.k || (this.k = new Float64Array(N * N));
        for (let j = 0; j < N; j++) for (let i = 0; i <= N; i++) qx[j * (N + 1) + i] = give(fx, j * (N + 1) + i, i ? j * N + i - 1 : -1, i < N ? j * N + i : -1);
        for (let j = 0; j <= N; j++) for (let i = 0; i < N; i++) qz[j * N + i] = give(fz, j * N + i, j ? (j - 1) * N + i : -1, j < N ? j * N + i : -1);
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const q = j * N + i, f = j * (N + 1) + i, o1 = (Math.max(0, qx[f + 1]) + Math.max(0, -qx[f]) + Math.max(0, qz[q + N]) + Math.max(0, -qz[q])) * Q; k[q] = o1 > d[q] ? d[q] / o1 : 1; }
        for (let j = 0; j < N; j++) for (let i = 0; i <= N; i++) { const f = j * (N + 1) + i, v = qx[f]; if (v > 0) qx[f] = i ? v * k[j * N + i - 1] : 0; else if (v < 0) qx[f] = i < N ? v * k[j * N + i] : 0; }
        for (let j = 0; j <= N; j++) for (let i = 0; i < N; i++) { const f = j * N + i, v = qz[f]; if (v > 0) qz[f] = j ? v * k[(j - 1) * N + i] : 0; else if (v < 0) qz[f] = j < N ? v * k[j * N + i] : 0; }
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const q = j * N + i, f = j * (N + 1) + i; d[q] = Math.max(0, d[q] + (qx[f] - qx[f + 1] + qz[q] - qz[q + N]) * Q); }
      } }
    const D = new Float32Array(N * N), V = new Uint8Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const q = j * N + i, f = j * (N + 1) + i; D[q] = d[q]; V[q] = d[q] > 0.004 ? Math.min(255, Math.hypot(fx[f] + fx[f + 1], fz[q] + fz[q + N]) / 2 * 40) : 0; } return { D, V };
  }, total: () => d.reduce((a, b) => a + b, 0) * h * h };
  function out(q) { return s.open === false || d[q] <= wet ? 0 : Math.sqrt(G * d[q]) * 0.7; }   // water leaves at the border of the area
  function depth(a, b) { return b < 0 ? d[a] : Math.min(d[a], Math.max(0, bed[a] + d[a] - Math.max(bed[a], bed[b]))); }
}
// the surface of running water as a grid; dry corners hide just under the ground, so the shoreline is where they cross.
// between = how far on to the next frame
function flowSurface(R, A, B, between, P, foam, wet) {
  const { N, h, bed } = R, D = new Float32Array(N * N), k = between || 0; for (let q = 0; q < N * N; q++) D[q] = A.D[q] * (1 - k) + (B ? B.D[q] : A.D[q]) * k;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const q = j * N + i; let y; if (wet) wet[q] = D[q] > 0.006 ? 1 : 0; if (D[q] > 0.006) y = bed[q] + D[q]; else { let deep = 0, wets = 0; y = 1e9; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const m = i + a, n = j + b; if (m < 0 || n < 0 || m >= N || n >= N) continue; const r = n * N + m; if (D[r] > 0.006) { y = Math.min(y, bed[r] + D[r]); deep += D[r]; wets++; } } y = y > 1e8 ? bed[q] - 0.08 - h * 0.3 : Math.min(y, bed[q] - 0.015 - deep / wets * 0.9); }   // dry corners dip under the ground, so the shore is a slanted line and not a staircase
    P[q * 3] = R.x + i * h; P[q * 3 + 1] = y; P[q * 3 + 2] = R.z + j * h; if (foam) foam[q] = D[q] > 0.006 ? clamp((A.V[q] / 40 - 1.6) * 0.45, 0, 0.9) * (0.55 + 0.9 * vnoise(i * 0.9, j * 0.9)) : 0; }
  return P;
}
module.exports = { Sea, SEA, ifft2, ripples, rippleAt, flow, flowSurface, MODES };
