"use strict";
// Pixel Scape pictures to 3D, shaded depth: a picture becomes a solid with a sculpted front, coloured by the picture itself.
//
//   const r = relief({ w, h, d }, { from: "Shape" });            // d: RGBA bytes
//   const o = S.meshObj(r.model, 0, 0, size, "Matte"); o.smooth = true; o.layers = [SF.layer({ name, img: r.img, wrap: "UV" })];
//
// Where the depth comes from (settings.from):
//   Shape - every part swells up from its outline, then the drawn light and shadow correct the slopes. For drawings, cartoons, icons
//   Light - light is high, dark is low (or the other way round). For patterns, coins, engravings, height maps
//   AI    - a depth picture made by the app's depth model ({ w, h, data }, near = high) as the third argument. For photos
// The front is cut along the picture's own outline, to a fraction of a pixel, and closed with walls and a back.
const earcut = require("earcut");
const { finishMesh } = require("./models.js"), { resize, labs, background, boxBlur, inkMask, picture, dots, bytes } = require("./trace.js"), { fill } = require("./skeleton.js");
const FROM = ["Auto", "Shape", "Light", "AI"], BACK = ["Flat", "Both sides"], CUT = ["Auto", "Everywhere", "Keep"], PART = { face: 0, side: 2, back: 3 };
const DEFAULTS = { from: "Auto", height: 0.3, base: 0.06, round: 1, parts: 0.35, shading: 0.5, fine: 0.25, smooth: 0.2, invert: false, back: "Flat", cut: "Auto", drop: 0, quality: "Normal" };
const SIDE = { Draft: 110, Normal: 230, High: 330 };   // points along the longer side: about 25, 110 and 220 thousand triangles
const PICTURE = 1024, WALL = 0.007;   // WALL: see the walls' colours in mesh()
const num = (v, d, lo, hi) => { v = typeof v === "number" && isFinite(v) ? v : d; return Math.max(lo, Math.min(hi, v)); }, one = (v, list, d) => (list.includes(v) ? v : d);
function settings(s) {   // fills gaps and keeps every value in range
  const D = DEFAULTS, o = Object.assign({}, D, s);
  return { from: one(o.from, FROM, D.from), height: num(o.height, D.height, 0.005, 2), base: num(o.base, D.base, 0.005, 2), round: num(o.round, D.round, 0, 1), parts: num(o.parts, D.parts, 0, 1), shading: num(o.shading, D.shading, 0, 1), fine: num(o.fine, D.fine, 0, 1),
    smooth: num(o.smooth, D.smooth, 0, 1), invert: !!o.invert, back: one(o.back, BACK, D.back), cut: one(o.cut, CUT, D.cut), drop: num(o.drop, 0, 0, 0.95), quality: one(o.quality, Object.keys(SIDE), D.quality) };
}

/* ---------- solving for a surface ---------- */
// The smooth surface u whose bending is f (laplacian u = f) and which is 0 wherever open is 0. Coarse grids first, so big shapes settle quickly
// inside (optional): how far inside each point is, so the 0 sits on the true outline between two points and not on the nearest point
function poisson(f, open, w, h, turns, inside) {
  if (Math.min(w, h) <= 8) { const u = new Float32Array(w * h); relax(u, f, open, w, h, 60); return u; }
  const W = (w + 1) >> 1, H = (h + 1) >> 1, F = new Float32Array(W * H), O = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, n = 0, k = 0; for (let v = 0; v < 2; v++) for (let q = 0; q < 2; q++) { const X = x * 2 + q, Y = y * 2 + v; if (X >= w || Y >= h) continue; n++; const i = Y * w + X; if (open[i]) { k++; s += f[i]; } } F[y * W + x] = k ? s / k * 4 : 0; O[y * W + x] = k * 2 > n ? 1 : 0; }
  const c = poisson(F, O, W, H, turns), u = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!open[i]) continue; const fx = Math.max(0, Math.min(W - 1, x / 2 - 0.25)), fy = Math.max(0, Math.min(H - 1, y / 2 - 0.25)), a = Math.floor(fx), b = Math.floor(fy), s = fx - a, t = fy - b, A = Math.min(W - 1, a + 1), B = Math.min(H - 1, b + 1); u[i] = (c[b * W + a] * (1 - s) + c[b * W + A] * s) * (1 - t) + (c[B * W + a] * (1 - s) + c[B * W + A] * s) * t; }
  relax(u, f, open, w, h, turns || 40, inside && near(inside, open, w, h)); return u;
}
function near(F, open, w, h) {   // the pull of the outline on each point next to it: 1 / distance
  const D = new Float32Array(w * h).fill(4), to = (i, j) => (open[j] ? 0 : 1 / Math.max(0.08, Math.min(1, F[i] / (F[i] - F[j]))) - 1);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (open[i]) D[i] += to(i, i - 1) + to(i, i + 1) + to(i, i - w) + to(i, i + w); } return D;
}
function relax(u, f, open, w, h, n, D) {   // red-black over-relaxation; beyond the picture counts as 0
  const k = 1.6; for (let it = 0; it < n; it++) for (let c = 0; c < 2; c++) for (let y = 0; y < h; y++) for (let x = (y + c) & 1; x < w; x += 2) { const i = y * w + x; if (!open[i]) continue; const s = (x ? u[i - 1] : 0) + (x < w - 1 ? u[i + 1] : 0) + (y ? u[i - w] : 0) + (y < h - 1 ? u[i + w] : 0); u[i] += ((s - f[i]) / (D ? D[i] : 4) - u[i]) * k; }
}
// a balloon over the open area: round at the rim, highest in the middle. 1 pixel of height = 1 pixel of width
// With F the outline is exact. The swelling starts almost straight up there, so its first two pixels go into the wall: a grid can't follow them
function swell(open, w, h, F) { let u = poisson(new Float32Array(w * h).fill(-4), open, w, h, 40, F); u = F ? over(u, open, w, h, 2) : boxBlur(u, w, h, 1); for (let i = 0; i < u.length; i++) u[i] = open[i] && u[i] > 0 ? Math.sqrt(u[i]) : 0; return u; }
// the average of a over the open points around each point
function over(a, open, w, h, r) { const s = new Float32Array(w * h), k = new Float32Array(w * h); for (let i = 0; i < s.length; i++) if (open[i]) { s[i] = a[i]; k[i] = 1; } boxBlur(s, w, h, r); boxBlur(k, w, h, r); for (let i = 0; i < s.length; i++) s[i] = k[i] > 1e-4 ? s[i] / k[i] : 0; return s; }
// smooths a, but not across edges of the guide picture g (He et al. 2010, guided filter, written from the formulas)
function guided(a, g, w, h, r, eps) {
  const n = w * h, mul = (p, q) => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = p[i] * q[i]; return o; }, B = (p) => boxBlur(Float32Array.from(p), w, h, r), mg = B(g), ma = B(a), gg = B(mul(g, g)), ga = B(mul(g, a)), A = new Float32Array(n), C = new Float32Array(n);
  for (let i = 0; i < n; i++) { A[i] = (ga[i] - mg[i] * ma[i]) / (gg[i] - mg[i] * mg[i] + eps); C[i] = ma[i] - A[i] * mg[i]; } const P = B(A), Q = B(C), o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = P[i] * g[i] + Q[i]; return o;
}
function stretch(a, on, lo, hi) {   // the given share of darkest and lightest values become 0 and 1
  const v = []; for (let i = 0; i < a.length; i++) if (on[i]) v.push(a[i]); if (!v.length) return a; const s = Float32Array.from(v).sort(), p = s[Math.floor(lo * (s.length - 1))], q = s[Math.floor(hi * (s.length - 1))], k = q - p > 1e-6 ? 1 / (q - p) : 0; for (let i = 0; i < a.length; i++) a[i] = Math.max(0, Math.min(1, (a[i] - p) * k)); return a;
}

// how much of each pixel along a plain background's edge is picture: its colour between the background's and the picture's own, just inside
function rim(F, mask, lab, w, h) {
  const n = w * h; for (let i = 0; i < n; i++) F[i] = mask[i] ? -0.5 : 0.5; const soft = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; let b = 0, o = 0; for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) mask[v * w + u] ? b++ : o++; if (!b || !o) continue;
    const B = [0, 0, 0]; let c = 0, far = 0, q = -1; for (let v = Math.max(0, y - 2); v <= Math.min(h - 1, y + 2); v++) for (let u = Math.max(0, x - 2); u <= Math.min(w - 1, x + 2); u++) { const j = v * w + u; if (mask[j]) { for (let k = 0; k < 3; k++) B[k] += lab[j * 3 + k]; c++; } } if (!c) continue; for (let k = 0; k < 3; k++) B[k] /= c;
    for (let v = Math.max(0, y - 2); v <= Math.min(h - 1, y + 2); v++) for (let u = Math.max(0, x - 2); u <= Math.min(w - 1, x + 2); u++) { const j = v * w + u, d = Math.hypot(lab[j * 3] - B[0], lab[j * 3 + 1] - B[1], lab[j * 3 + 2] - B[2]); if (d > far) { far = d; q = j; } } if (far < 0.05) continue;
    let s = 0; for (let k = 0; k < 3; k++) s += (lab[i * 3 + k] - B[k]) * (lab[q * 3 + k] - B[k]); soft.push(i, Math.max(-0.5, Math.min(0.5, s / (far * far) - 0.5)));
  }
  for (let k = 0; k < soft.length; k += 2) F[soft[k]] = soft[k + 1];
}

// a light blur (1 2 1): takes the wobble out of the outline, which would show as stripes on the walls. Thin lines survive
function soften(F, w, h, times) {
  const t = new Float32Array(F.length), run = (A, B, n, m, sa, sb) => { for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const o = j * sb + i * sa; B[o] = A[o] / 2 + (A[i ? o - sa : o] + A[i < n - 1 ? o + sa : o]) / 4; } };
  for (let k = 0; k < times; k++) { run(F, t, w, h, 1, w); run(t, F, h, w, w, 1); }
}

// cutting the far part away leaves loose bits: pieces under a fiftieth of the biggest one go too
function crumbs(F, w, h) {
  const id = new Int32Array(F.length), size = [0]; for (let s = 0; s < F.length; s++) { if (F[s] <= 0 || id[s]) continue; const k = size.length, st = [s]; id[s] = k; let c = 0; while (st.length) { const i = st.pop(), x = i % w; c++; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < F.length && F[j] > 0 && !id[j]) { id[j] = k; st.push(j); } } size.push(c); }
  const least = size.reduce((a, b) => Math.max(a, b), 0) / 50; for (let i = 0; i < F.length; i++) if (id[i] && size[id[i]] < least) F[i] = -0.5;
}

// how much of each grid point the subject covers, from the background found at full size. Lines too thin for the grid are kept, one point wide
function cover(F, mask, lab, W, H, w, h) {
  const f = new Float32Array(W * H); rim(f, mask, lab, W, H);   // soft edges count by how much subject they hold
  const c = new Float32Array(w * h), k = new Float32Array(w * h); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = Math.min(h - 1, Math.floor((y + 0.5) * h / H)) * w + Math.min(w - 1, Math.floor((x + 0.5) * w / W)); k[i]++; c[i] += f[y * W + x] + 0.5; }
  for (let i = 0; i < c.length; i++) { c[i] /= k[i] || 1; F[i] = c[i] - 0.5; } return c;
}
function thin(F, c, w, h) {
  const T = new Float32Array(F.length); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (c[i] < 0.15 || F[i] > 0) continue; let by = false; for (let v = -w; v <= w && !by; v += w) for (let u = -1; u < 2; u++) if (F[i + v + u] > 0.1) { by = true; break; } if (!by) T[i] = 1; }
  soften(T, w, h, 1); for (let i = 0; i < F.length; i++) F[i] = Math.max(F[i], T[i] - 0.22);
}

/* ---------- the three ways to depth: height 0..1 per grid point ---------- */
function fromShape(im, lab, on, o, F) {
  const { w, h } = im, n = w * h, L = new Float32Array(n); for (let i = 0; i < n; i++) L[i] = lab[i * 3];
  const whole = swell(on, w, h, F); let top = 0; for (const v of whole) top = Math.max(top, v);
  let Z = Float32Array.from(whole, (v) => v * o.round);
  if (o.parts > 0) {   // drawn lines are grooves: every area between them swells by itself
    const k = inkMask(im, lab, 0), line = new Uint8Array(n); let c = 0, all = 0; for (let i = 0; i < n; i++) { if (!on[i]) continue; all++; if (k.v[i] < k.cut && L[i] < 0.45) { line[i] = 1; c++; } }
    if (c > all * 0.003 && c < all * 0.35) { const open = on.map((v, i) => (v && !line[i] ? 1 : 0)), each = swell(open, w, h); let m = 0; for (const v of each) m = Math.max(m, v); for (let i = 0; i < n; i++) Z[i] = Z[i] * (1 - 0.45 * o.parts) + each[i] * o.parts * 0.9; }
  }
  if (o.shading > 0 && top > 0) {
    // Where does the drawn light come from? The swollen shape has a slope everywhere; the light direction is the one that explains the brightness best
    const G = guided(L, L, w, h, Math.max(2, Math.round(w / 40)), 0.004), nx = new Float32Array(n), ny = new Float32Array(n), M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], V = [0, 0, 0]; let mean = 0, c = 0;
    const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : whole[y * w + x]);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!on[i]) continue; const p = (at(x + 1, y) - at(x - 1, y)) / 2, q = (at(x, y + 1) - at(x, y - 1)) / 2, l = Math.sqrt(1 + p * p + q * q); nx[i] = -p / l; ny[i] = -q / l; mean += G[i]; c++; }
    mean /= c || 1; for (let i = 0; i < n; i++) if (on[i]) { const r = [1, nx[i], ny[i]]; for (let a = 0; a < 3; a++) { V[a] += r[a] * (G[i] - mean); for (let b = 0; b < 3; b++) M[a][b] += r[a] * r[b]; } }
    const s = solve3(M, V), P = Math.hypot(s[1], s[2]); let fit = 0, vary = 0; for (let i = 0; i < n; i++) if (on[i]) { const e = G[i] - mean; vary += e * e; const g = s[0] + s[1] * nx[i] + s[2] * ny[i]; fit += g * g; }
    const sure = vary > 1e-6 ? Math.min(1, fit / vary * 2.5) : 0;   // how much of the shading the shape explains: flat colours give 0, a shaded ball 1
    if (P > 0.02 && sure > 0.08) {   // brighter than expected: tip the surface towards the light there; darker: away from it
      const ux = s[1] / P, uy = s[2] / P, gx = new Float32Array(n), gy = new Float32Array(n), k = o.shading * sure * 0.9 / Math.max(0.12, P); for (let i = 0; i < n; i++) if (on[i]) { const e = Math.max(-0.7, Math.min(0.7, (G[i] - mean - s[0] - s[1] * nx[i] - s[2] * ny[i]) * k)); gx[i] = -e * ux; gy[i] = -e * uy; }
      const f = new Float32Array(n); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (on[i]) f[i] = (gx[i + 1] - gx[i - 1] + gy[i + w] - gy[i - w]) / 2; }
      const d = poisson(f, on, w, h); for (let i = 0; i < n; i++) Z[i] += d[i];
    }
  }
  let m = 0; for (let i = 0; i < n; i++) { if (!on[i] || Z[i] < 0) Z[i] = 0; m = Math.max(m, Z[i]); } for (let i = 0; i < n; i++) Z[i] /= m || 1; return { Z, L };
}
function solve3(M, V) { const A = M.map((r, i) => [...r, V[i]]); for (let i = 0; i < 3; i++) A[i][i] += 1e-6; for (let i = 0; i < 3; i++) { let p = i; for (let j = i + 1; j < 3; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j; [A[i], A[p]] = [A[p], A[i]]; if (Math.abs(A[i][i]) < 1e-9) return [0, 0, 0]; for (let j = 0; j < 3; j++) if (j !== i) { const k = A[j][i] / A[i][i]; for (let q = i; q < 4; q++) A[j][q] -= k * A[i][q]; } } return A.map((r, i) => r[3] / r[i]); }
function fromLight(lab, on, w, h) { const L = new Float32Array(w * h); for (let i = 0; i < L.length; i++) L[i] = lab[i * 3]; return { Z: stretch(guided(L, L, w, h, 2, 0.0006), on, 0.005, 0.995), L }; }
function fromDepth(depth, lab, on, w, h) {
  const L = new Float32Array(w * h), Z = new Float32Array(w * h), D = depth.data, a = depth.w, b = depth.h; if (!D || D.length < a * b) throw new Error("The depth picture can't be read.");
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, fx = Math.max(0, Math.min(a - 1, (x + 0.5) * a / w - 0.5)), fy = Math.max(0, Math.min(b - 1, (y + 0.5) * b / h - 0.5)), X = Math.floor(fx), Y = Math.floor(fy), s = fx - X, t = fy - Y, X1 = Math.min(a - 1, X + 1), Y1 = Math.min(b - 1, Y + 1); L[i] = lab[i * 3]; Z[i] = (D[Y * a + X] * (1 - s) + D[Y * a + X1] * s) * (1 - t) + (D[Y1 * a + X] * (1 - s) + D[Y1 * a + X1] * s) * t; }
  soften(Z, w, h, 2); return { Z: stretch(Z, on, 0.002, 0.998), L };   // without the blur, cliffs in the depth come out as saw teeth
}

/* ---------- the solid ---------- */
// F: how far inside each grid point is (> 0 inside); Z: height. The outline is cut between the points, so it is smooth, not a staircase
function mesh(F, Z, w, h, o, name) {
  const P = [], I = [], part = [], key = new Map(), k = 2 / (Math.max(w, h) - 1), cx = (w - 1) / 2, cy = (h - 1) / 2, both = o.back === "Both sides", floor = both ? 0 : -o.base * 2, H = o.height * 2, rim = both ? o.base : 0;
  const add = (x, y, z) => { P.push((x - cx) * k, (cy - y) * k, z); return P.length / 3 - 1; }, corner = (x, y) => { const i = y * w + x; let v = key.get(i); if (v == null) { v = add(x, y, rim + Z[i] * H); key.set(i, v); } return v; };
  const cross = (x, y, X, Y) => { let i = y * w + x, j = Y * w + X; if (i > j) { [x, y, X, Y] = [X, Y, x, y]; [i, j] = [j, i]; } const id = -(i * 2 + (j === i + 1 ? 0 : 1)) - 1; let v = key.get(id); if (v == null) { const t = Math.max(0.02, Math.min(0.98, F[i] / (F[i] - F[j]))); v = add(x + (X - x) * t, y + (Y - y) * t, rim + (Z[i] + (Z[j] - Z[i]) * t) * H); key.set(id, v); } return v; };
  const tri = (a, b, c, p) => { I.push(a, b, c); part.push(p); };
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
    const C = [[x, y], [x, y + 1], [x + 1, y + 1], [x + 1, y]], on = C.map(([a, b]) => F[b * w + a] > 0), n = on.filter(Boolean).length; if (!n) continue;
    if (n === 4) { const v = C.map((c) => corner(...c)), z = v.map((q) => P[q * 3 + 2]); if (Math.abs(z[0] - z[2]) <= Math.abs(z[1] - z[3])) { tri(v[0], v[1], v[2], 0); tri(v[0], v[2], v[3], 0); } else { tri(v[1], v[2], v[3], 0); tri(v[1], v[3], v[0], 0); } continue; }
    if (n === 2 && on[0] === on[2]) { for (let i = 0; i < 4; i++) if (on[i]) tri(cross(...C[(i + 3) % 4], ...C[i]), corner(...C[i]), cross(...C[i], ...C[(i + 1) % 4]), 0); continue; }   // two corners that touch stay apart
    const L = []; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; if (on[i]) L.push(corner(...C[i])); if (on[i] !== on[j]) L.push(cross(...C[i], ...C[j])); } for (let i = 1; i + 1 < L.length; i++) tri(L[0], L[i], L[i + 1], 0);
  }
  if (!I.length) throw new Error("Nothing is left of this picture. Turn Drop the far part down, or keep the background.");
  // the open edges of the front, followed round into loops
  const nf = I.length, seen = new Set(), N = P.length / 3; for (let i = 0; i < nf; i += 3) for (let j = 0; j < 3; j++) seen.add(I[i + j] * N + I[i + (j + 1) % 3]);
  const next = new Map(); for (const e of seen) { const a = Math.floor(e / N), b = e % N; if (!seen.has(b * N + a)) next.set(a, b); }
  const loops = [], left = new Set(next.keys()); for (const s of next.keys()) { if (!left.has(s)) continue; const L = []; let v = s; while (left.has(v)) { left.delete(v); L.push(v); v = next.get(v); } if (L.length > 2) loops.push(L); }
  const out = new Map(); for (const L of loops) L.forEach((a, i) => { const c = L[(i + 2) % L.length], b = L[(i + L.length - 2) % L.length], x = P[c * 3] - P[b * 3], y = P[c * 3 + 1] - P[b * 3 + 1], l = Math.hypot(x, y) || 1; out.set(a, [y / l, -x / l]); });   // which way is outwards
  if (both) {   // the same again, facing backwards
    const m = P.length / 3; for (const [a, q] of [...out]) out.set(a + m, q); for (let i = 0; i < m; i++) P.push(P[i * 3], P[i * 3 + 1], -P[i * 3 + 2]); for (let i = 0; i < nf; i += 3) { I.push(I[i] + m, I[i + 2] + m, I[i + 1] + m); part.push(PART.back); }
    for (const L of loops) L.forEach((a, i) => { const b = L[(i + 1) % L.length]; tri(b, a, a + m, PART.side); tri(b, a + m, b + m, PART.side); });
  } else {
    const low = loops.map((L) => L.map((a) => { P.push(P[a * 3], P[a * 3 + 1], floor); out.set(P.length / 3 - 1, out.get(a)); return P.length / 3 - 1; }));
    loops.forEach((L, j) => L.forEach((a, i) => { const q = (i + 1) % L.length, b = L[q], c = low[j][i], d = low[j][q]; tri(b, a, c, PART.side); tri(b, c, d, PART.side); }));
    const Q = []; for (const L of low) for (const v of L) Q[v] = [P[v * 3], P[v * 3 + 1]]; const T = fill(low, Q); for (let i = 0; i < T.length; i += 3) tri(T[i], T[i + 2], T[i + 1], PART.back);
  }
  // hard edges between front, wall and back: each keeps its own copy of the points. A swollen shape rolls into its wall (soft)
  const own = new Map(), V = [], J = I.map((v, i) => { const q0 = part[(i / 3) | 0], g = o.soft && q0 === PART.side ? PART.face : q0, id = v * 4 + g; let q = own.get(id); if (q == null) { q = V.length / 3; V.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); own.set(id, q); } return q; });
  // the walls take their colour from a little outside the outline, where skin() has evened it out; on the outline itself every pen line would run down the wall as a stripe
  const UV = [], reach = Math.max(w, h) * WALL, clamp = (v) => Math.max(0, Math.min(1, v)); I.forEach((v, i) => { const q = part[(i / 3) | 0] === PART.side ? out.get(v) : null; UV.push(clamp((P[v * 3] / k + cx + 0.5 + (q ? q[0] * reach : 0)) / w), clamp(1 - (cy - P[v * 3 + 1] / k + 0.5 + (q ? -q[1] * reach : 0)) / h)); });
  const model = finishMesh(name, V, J, null, UV); model.part = Uint8Array.from(part); const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < P.length; i++) { lo[i % 3] = Math.min(lo[i % 3], P[i]); hi[i % 3] = Math.max(hi[i % 3], P[i]); }
  return { model, raw: { P, I }, half: Math.max(...hi.map((v, i) => v - lo[i])) / 2 };
}
// the picture for the front: the colours at the outline are carried a little way out, so no background shows on the walls
function skin(img, cut) {   // cut: 1 where the background is, at the same size
  const im = resize(img, Math.min(PICTURE, Math.max(img.w, img.h))), { w, h, p } = im, n = w * h, d = new Uint8Array(n * 4), done = new Uint8Array(n); let edge = [];
  const mask = cut || new Uint8Array(n), far = mask.slice();
  if (cut) for (let k = 0; k < 2; k++) { const q = far.slice(); for (let i = 0; i < n; i++) if (!q[i]) { const x = i % w; if ((x && q[i - 1]) || (x < w - 1 && q[i + 1]) || (i >= w && q[i - w]) || (i < n - w && q[i + w])) far[i] = 1; } }   // soft edge pixels hold some background too
  if (cut) { const near = boxBlur(Float32Array.from(far, (v) => 1 - v), w, h, 3); for (let i = 0; i < n; i++) if (!mask[i] && near[i] < 1e-4) far[i] = 0; }   // but a thin line is all edge: it keeps its own colour
  for (let i = 0; i < n; i++) { const a = Math.max(1e-3, p[i * 4 + 3]); d[i * 4 + 3] = 255; if (!far[i]) { done[i] = 1; for (let c = 0; c < 3; c++) d[i * 4 + c] = Math.max(0, Math.min(255, Math.round(p[i * 4 + c] / a * 255))); } }
  if (!done.includes(1)) return { w, h, d };
  for (let i = 0; i < n; i++) if (done[i]) edge.push(i); const reach = Math.ceil(Math.max(w, h) / 40);
  for (let k = 0; k < reach && edge.length; k++) { const more = new Map(); for (const i of edge) { const x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && !done[j]) { let s = more.get(j); if (!s) more.set(j, (s = [0, 0, 0, 0])); s[0] += d[i * 4]; s[1] += d[i * 4 + 1]; s[2] += d[i * 4 + 2]; s[3]++; } } edge = []; for (const [j, s] of more) { for (let c = 0; c < 3; c++) d[j * 4 + c] = Math.round(s[c] / s[3]); done[j] = 1; edge.push(j); } }
  if (cut) {   // outside the outline: the average colour of the subject close by
    const own = Float32Array.from(far, (v) => 1 - v), R = Math.max(2, Math.round(Math.max(w, h) / 70)), wide = (a) => boxBlur(boxBlur(a, w, h, R), w, h, R), K = wide(Float32Array.from(own)), C = [0, 1, 2].map((c) => wide(Float32Array.from(own, (v, i) => v * d[i * 4 + c]))), gap = boxBlur(Float32Array.from(mask, (v) => 1 - v), w, h, 2);
    for (let i = 0; i < n; i++) if (mask[i] && K[i] > 1e-3) { const t = Math.min(1, (1 - gap[i]) * 1.4); for (let c = 0; c < 3; c++) d[i * 4 + c] += (C[c][i] / K[i] - d[i * 4 + c]) * t; }
  }
  return { w, h, d };
}
// -> { model, half: scale the object by this x half the picture's longer side, img: the picture for a UV layer, settings, from, notes }   depth: only for "AI"
function relief(img, s, depth, name) {
  const o = settings(s), notes = [], full = picture(img, Math.min(PICTURE, Math.max(img.w, img.h))), W = full.im.w, H = full.im.h;
  // the background is looked for at full size, where thin lines still show; loose dots such as stars go with it
  const big = o.cut === "Keep" ? null : background(full.im, full.lab, o.cut), cutOut = big && big.kind; if (cutOut === "plain") dots(big.mask, W, H, W * H * 0.0003);
  // a subject that fills little of the picture gets a finer grid, for about the same number of triangles
  let share = 1; if (cutOut) { share = 0; for (const v of big.mask) if (!v) share++; share /= W * H; }
  const im = resize(full.grain ? bytes(full.im) : img, Math.round(SIDE[o.quality] * Math.max(1, Math.min(1.8, Math.sqrt(0.45 / (share || 1)))))), { w, h, p } = im, n = w * h, lab = labs(im), fine = W >= w * 1.5;
  const from = o.from === "Auto" ? (depth ? "AI" : cutOut ? "Shape" : "Light") : o.from; if (from === "AI" && !depth) throw new Error("The depth model hasn't looked at this picture yet.");
  // how far inside the outline: soft edge pixels give the exact place
  let c = null; const F = new Float32Array(n).fill(1); if (cutOut === "clear") for (let i = 0; i < n; i++) F[i] = p[i * 4 + 3] - 0.5; else if (cutOut && !fine) rim(F, dots(background(im, lab, o.cut).mask, w, h, n * 0.0003), lab, w, h); else if (cutOut) c = cover(F, big.mask, full.lab, W, H, w, h);
  if (cutOut) soften(F, w, h, 2); if (c) thin(F, c, w, h);
  const on = Uint8Array.from(F, (v) => (v > 0 ? 1 : 0)); if (!on.includes(1)) throw new Error("This picture is empty.");
  if (from === "Shape" && !cutOut) { notes.push("This picture has no plain or see-through background, so the whole picture swells as one."); }
  const r = from === "Shape" ? fromShape(im, lab, on, o, F) : from === "AI" ? fromDepth(depth, lab, on, w, h) : fromLight(lab, on, w, h), { L } = r; let Z = r.Z;
  if (o.drop > 0 && from === "AI") { for (let i = 0; i < n; i++) F[i] = Math.min(F[i], (Z[i] - o.drop) * 6); crumbs(F, w, h); for (let i = 0; i < n; i++) Z[i] = Math.max(0, (Z[i] - o.drop) / (1 - o.drop)); }
  if (o.invert) for (let i = 0; i < n; i++) if (on[i]) Z[i] = 1 - Z[i];
  if (o.smooth > 0) { const q = Math.max(1, Math.round(o.smooth * w / 40)); const S = guided(Z, Z, w, h, q, 0.02 * o.smooth * o.smooth), full = boxBlur(Float32Array.from(on), w, h, q); for (let i = 0; i < n; i++) Z[i] += (S[i] - Z[i]) * Math.max(0, full[i] * 2 - 1); }   // less towards the outline, where the outside would pull it down
  if (o.fine > 0 && from !== "Light") { const B = boxBlur(boxBlur(Float32Array.from(L), w, h, 2), w, h, 2); for (let i = 0; i < n; i++) if (on[i]) Z[i] += Math.max(-0.2, Math.min(0.2, L[i] - B[i])) * o.fine * 0.12 * (o.invert ? -1 : 1); }
  for (let i = 0; i < n; i++) Z[i] = Math.max(0, Math.min(1.1, Z[i]));
  const inside = Uint8Array.from(F, (v) => (v > 0 ? 1 : 0)), edge = over(Z, inside, w, h, 2); for (let i = 0; i < n; i++) if (!inside[i]) Z[i] = edge[i];   // the walls end at the height of the surface next to them
  const m = mesh(F, Z, w, h, Object.assign({ soft: from === "Shape" }, o), name || "Picture"); return { model: m.model, raw: m.raw, half: m.half, img: skin(img, cutOut ? big.mask : null), settings: o, from, notes, w, h };
}
module.exports = { DEFAULTS, FROM, BACK, CUT, PART, settings, relief, swell, poisson, guided };
