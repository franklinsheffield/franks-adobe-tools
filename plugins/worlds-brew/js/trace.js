"use strict";
// Pixel Scape pictures to 3D, hard lines: finds the flat shapes in any picture and hands them back as clean vector outlines.
// text3d.js then gives them thickness and bevelled edges, exactly like an SVG logo.
//
//   const r = trace({ w, h, d }, { style: "Colours" });    // d: RGBA bytes
//   r.svg -> T.build({ kind: "logo", svg: r.svg })
//
// How it works: every pixel gets one of a few colours; the borders between those areas are followed once each, so two neighbours
// always share exactly the same line. The soft (anti-aliased) edge pixels tell where the line really runs, to a fraction of a pixel.
// Corners are found first and stay sharp; the parts between them become smooth curves.
const STYLES = ["Auto", "Colours", "Ink lines", "Cut-out"], BACKS = ["Auto", "Everywhere", "Keep"], ORDERS = ["Size", "Light on top", "Dark on top"];
const DEFAULTS = { style: "Auto", colours: 6, detail: "Normal", specks: 0.15, corners: 50, smooth: 0.4, ink: 0, back: "Auto", order: "Size" };
const GRAINY = 0.012;   // see grain()
const SIDE = { Draft: 360, Normal: 720, High: 1200 };
const MOST = { Draft: 1200, Normal: 3500, High: 8000 };   // curves in the whole drawing; more than this would take minutes to bevel
const num = (v, d, lo, hi) => { v = typeof v === "number" && isFinite(v) ? v : d; return Math.max(lo, Math.min(hi, v)); };
const one = (v, list, d) => (list.includes(v) ? v : d);
function settings(s) {
  const D = DEFAULTS, o = Object.assign({}, D, s);
  return { style: one(o.style, STYLES, D.style), colours: Math.round(num(o.colours, D.colours, 2, 16)), detail: one(o.detail, Object.keys(SIDE), D.detail), specks: num(o.specks, D.specks, 0, 5), corners: num(o.corners, D.corners, 15, 120),
    smooth: num(o.smooth, D.smooth, 0.1, 4), ink: num(o.ink, 0, -0.5, 0.5), back: one(o.back, BACKS, D.back), order: one(o.order, ORDERS, D.order) };
}

/* ---------- the picture ---------- */
// resize to about `side` pixels on the longer side: averages when it shrinks, blends when a small picture grows. Colours are premultiplied floats 0..1
function resize(img, side) {
  const { w, h, d } = img; if (!(w > 0 && h > 0) || d.length < w * h * 4) throw new Error("This picture can't be read.");
  let k = side / Math.max(w, h); if (k > 1) k = Math.min(k, 3); const W = Math.max(2, Math.round(w * k)), H = Math.max(2, Math.round(h * k)), out = new Float32Array(W * H * 4), src = new Float32Array(w * h * 4);
  for (let i = 0; i < w * h * 4; i += 4) { const a = d[i + 3] / 255; src[i] = d[i] / 255 * a; src[i + 1] = d[i + 1] / 255 * a; src[i + 2] = d[i + 2] / 255 * a; src[i + 3] = a; }
  if (W === w && H === h) return { w, h, p: src };
  const axis = (n, N) => { const r = n / N, L = []; for (let i = 0; i < N; i++) { const q = []; if (r > 1) { const a = i * r, b = a + r; for (let j = Math.floor(a); j < Math.min(n, Math.ceil(b)); j++) { const v = Math.min(b, j + 1) - Math.max(a, j); if (v > 1e-9) q.push(j, v / r); } } else { const c = Math.max(0, Math.min(n - 1, (i + 0.5) * r - 0.5)), j = Math.floor(c), t = c - j; q.push(j, 1 - t); if (t > 0) q.push(j + 1, t); } L.push(q); } return L; };
  const X = axis(w, W), Y = axis(h, H), mid = new Float32Array(W * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) { const q = X[x], o = (y * W + x) * 4; for (let j = 0; j < q.length; j += 2) { const s = (y * w + q[j]) * 4, v = q[j + 1]; for (let c = 0; c < 4; c++) mid[o + c] += src[s + c] * v; } }
  for (let y = 0; y < H; y++) { const q = Y[y]; for (let j = 0; j < q.length; j += 2) { const v = q[j + 1], r = q[j] * W * 4, o = y * W * 4; for (let i = 0; i < W * 4; i++) out[o + i] += mid[r + i] * v; } }
  return { w: W, h: H, p: out };
}
const lin = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const LIN = Float32Array.from({ length: 1025 }, (_, i) => lin(i / 1024));
function oklab(r, g, b) {   // distances here match what the eye sees
  r = LIN[Math.round(Math.max(0, Math.min(1, r)) * 1024)]; g = LIN[Math.round(Math.max(0, Math.min(1, g)) * 1024)]; b = LIN[Math.round(Math.max(0, Math.min(1, b)) * 1024)];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459939 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function labs(im) { const n = im.w * im.h, out = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const a = Math.max(1e-3, im.p[i * 4 + 3]), q = oklab(im.p[i * 4] / a, im.p[i * 4 + 1] / a, im.p[i * 4 + 2] / a); out[i * 3] = q[0]; out[i * 3 + 1] = q[1]; out[i * 3 + 2] = q[2]; } return out; }
const dist = (A, i, B, j) => Math.hypot(A[i] - B[j], A[i + 1] - B[j + 1], A[i + 2] - B[j + 2]);

// The background: 1 where the picture is see-through, or where a plain colour reaches in from the edge. -> { mask, kind: "clear" | "plain" | null }
function background(im, lab, mode) {
  const { w, h, p } = im, n = w * h, mask = new Uint8Array(n); if (mode === "Keep") return { mask, kind: null };
  let clear = 0; for (let i = 0; i < n; i++) if (p[i * 4 + 3] < 0.5) { mask[i] = 1; clear++; }
  if (clear > n * 0.005) return { mask, kind: "clear" };
  // the most common colour along the border has to cover most of it
  const rim = []; for (let x = 0; x < w; x++) rim.push(x, (h - 1) * w + x); for (let y = 1; y < h - 1; y++) rim.push(y * w, y * w + w - 1);
  let best = -1, most = 0; for (let k = 0; k < rim.length; k += Math.max(1, rim.length >> 5)) { let c = 0; for (const i of rim) if (dist(lab, rim[k] * 3, lab, i * 3) < 0.05) c++; if (c > most) { most = c; best = rim[k]; } }
  mask.fill(0); if (best < 0 || most < rim.length * 0.6) { const b = backdrop(im, lab, mode === "Everywhere"); return b ? { mask: b, kind: "plain" } : { mask, kind: null }; }
  const mean = [0, 0, 0]; let c = 0; for (const i of rim) if (dist(lab, best * 3, lab, i * 3) < 0.05) { for (let q = 0; q < 3; q++) mean[q] += lab[i * 3 + q]; c++; } for (let q = 0; q < 3; q++) mean[q] /= c;
  const like = (i) => dist(lab, i * 3, mean, 0) < 0.07; let gone = 0;
  if (mode === "Everywhere") { for (let i = 0; i < n; i++) if (like(i)) { mask[i] = 1; gone++; } }
  else { const st = []; for (const i of rim) if (!mask[i] && like(i)) { mask[i] = 1; st.push(i); } while (st.length) { const i = st.pop(), x = i % w; gone++; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && !mask[j] && like(j)) { mask[j] = 1; st.push(j); } } }
  if (gone > n * 0.995) { mask.fill(0); return { mask, kind: null }; }
  if (most < rim.length * 0.97) { const b = backdrop(im, lab, mode === "Everywhere"); if (b && b.reduce((q, v) => q + v, 0) > gone * 1.02) return { mask: b, kind: "plain" }; }   // one colour covers only part of the edge
  return { mask, kind: "plain" };
}

/* ---------- grain and uneven backgrounds ---------- */
// How grainy the picture is: the middle value of how far a pixel's lightness is from the 3 x 3 around it. Clean art is about 0, film grain 0.02 and more
function grain(lab, w, h) {
  const H = new Uint32Array(1000); let all = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = (y * w + x) * 3, r = w * 3, m = (lab[i - r - 3] + lab[i - r] + lab[i - r + 3] + lab[i - 3] + lab[i + 3] + lab[i + r - 3] + lab[i + r] + lab[i + r + 3]) / 8; H[Math.min(999, Math.floor(Math.abs(lab[i] - m) * 2000))]++; all++; }
  let c = 0, k = 0; while (k < 999 && (c += H[k]) < all / 2) k++; return k / 2000;
}
// Takes the grain out and keeps the edges (Zhang et al. 2014, rolling guidance filter, written from the formulas): blur away everything as small
// as a grain, then let that picture decide which neighbours are averaged; each round the edges come back sharper
function degrain(im, g) {
  const { w, h, p } = im, n = w * h, R = 4, out = new Float32Array(n * 4), range = 1 / (2 * Math.pow(Math.max(0.05, Math.min(0.1, g * 2)), 2)), G = new Float32Array(n * 4), t = new Float32Array(n * 4), near = [];
  for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) if (u * u + v * v <= R * R + 1) near.push([u, v, Math.exp(-(u * u + v * v) / 9)]);
  const K = [-2, -1, 0, 1, 2].map((q) => Math.exp(-q * q / 2.6)), sum = K.reduce((a, b) => a + b, 0), run = (A, B, a, m, sa, sb) => { for (let j = 0; j < m; j++) for (let i = 0; i < a; i++) for (let c = 0; c < 4; c++) { let s = 0; for (let q = -2; q < 3; q++) s += A[(j * sb + Math.max(0, Math.min(a - 1, i + q)) * sa) * 4 + c] * K[q + 2]; B[(j * sb + i * sa) * 4 + c] = s / sum; } };
  run(p, t, w, h, 1, w); run(t, G, h, w, w, 1);
  const DU = Int32Array.from(near, (q) => q[0]), DV = Int32Array.from(near, (q) => q[1]), DW = Float32Array.from(near, (q) => q[2]), D = near.length, FALL = Float32Array.from({ length: 1025 }, (_, i) => Math.exp(-i / 128)), step = range * 128;
  for (let round = 0; round < 3; round++) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, r = G[i], g1 = G[i + 1], b1 = G[i + 2], a1 = G[i + 3]; let a = 0, b = 0, c = 0, d = 0, k = 0;
      for (let q = 0; q < D; q++) { const X = x + DU[q], Y = y + DV[q]; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = (Y * w + X) * 4, e0 = r - G[j], e1 = g1 - G[j + 1], e2 = b1 - G[j + 2], e3 = a1 - G[j + 3], e = (e0 * e0 + e1 * e1 + e2 * e2 + e3 * e3) * step; if (e > 1024) continue; const z = DW[q] * FALL[e | 0]; a += p[j] * z; b += p[j + 1] * z; c += p[j + 2] * z; d += p[j + 3] * z; k += z; }
      out[i] = a / k; out[i + 1] = b / k; out[i + 2] = c / k; out[i + 3] = d / k;
    }
    G.set(out);
  }
  return { w, h, p: out };
}
// A background that changes slowly, such as a soft glow or a dark corner: it is followed inwards from the edge, each step compared with
// the background colour close by. -> 1 where it is background, or null if the edge of the picture isn't one smooth background
function backdrop(im, lab, everywhere) {
  const { w, h, p } = im, n = w * h, s = Math.max(1, Math.max(w, h) / 240), W = Math.max(8, Math.round(w / s)), H = Math.max(8, Math.round(h / s)), N = W * H, q = new Float32Array(N * 3), cnt = new Float32Array(N), cell = (x, y) => Math.min(H - 1, Math.floor(y * H / h)) * W + Math.min(W - 1, Math.floor(x * W / w));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const j = cell(x, y), i = (y * w + x) * 3; for (let c = 0; c < 3; c++) q[j * 3 + c] += lab[i + c]; cnt[j]++; } for (let j = 0; j < N; j++) for (let c = 0; c < 3; c++) q[j * 3 + c] /= cnt[j] || 1;
  const ring = []; for (let x = 0; x < W; x++) ring.push(x); for (let y = 1; y < H; y++) ring.push(y * W + W - 1); for (let x = W - 2; x >= 0; x--) ring.push((H - 1) * W + x); for (let y = H - 2; y > 0; y--) ring.push(y * W);
  const on = new Uint8Array(N), m = ring.length, span = Math.round(m / 24); let held = 0;
  ring.forEach((i, k) => { const mid = [0, 1, 2].map((c) => { const v = []; for (let d = -span; d <= span; d += 2) v.push(q[ring[(k + d + m) % m] * 3 + c]); return v.sort((a, b) => a - b)[v.length >> 1]; }); if (dist(q, i * 3, mid, 0) < 0.07) { on[i] = 1; held++; } });
  if (held < m * 0.85) return null;
  const field = (r) => { const k = Float32Array.from(on), F = [0, 1, 2].map((c) => { const a = new Float32Array(N); for (let i = 0; i < N; i++) if (on[i]) a[i] = q[i * 3 + c]; return boxBlur(a, W, H, r); }); boxBlur(k, W, H, r); return { k, F }; };
  for (let it = 0; it < Math.max(W, H) * 2; it++) { const { k, F } = field(3), more = []; for (let i = 0; i < N; i++) { if (on[i] || k[i] < 0.02) continue; const x = i % W; if (!((x && on[i - 1]) || (x < W - 1 && on[i + 1]) || on[i - W] || on[i + W])) continue; if (Math.hypot(q[i * 3] - F[0][i] / k[i], q[i * 3 + 1] - F[1][i] / k[i], q[i * 3 + 2] - F[2][i] / k[i]) < 0.045) more.push(i); } if (!more.length) break; for (const i of more) on[i] = 1; }
  // the background colour everywhere, carried on behind the subject
  const B = new Float32Array(N * 3), have = new Uint8Array(N); for (let r = 3; ; r *= 2) { const { k, F } = field(r); let open = 0; for (let i = 0; i < N; i++) { if (have[i]) continue; if (k[i] > 0.02) { have[i] = 1; for (let c = 0; c < 3; c++) B[i * 3 + c] = F[c][i] / k[i]; } else open++; } if (!open || r > Math.max(W, H)) break; }
  const d = new Float32Array(n), bins = new Uint32Array(500); let c0 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, fx = Math.max(0, Math.min(W - 1.001, (x + 0.5) * W / w - 0.5)), fy = Math.max(0, Math.min(H - 1.001, (y + 0.5) * H / h - 0.5)), X = Math.floor(fx), Y = Math.floor(fy), a = fx - X, b = fy - Y, j = (Y * W + X) * 3; let e = 0;
    for (let c = 0; c < 3; c++) { const v = (B[j + c] * (1 - a) + B[j + 3 + c] * a) * (1 - b) + (B[j + W * 3 + c] * (1 - a) + B[j + W * 3 + 3 + c] * a) * b; e += (lab[i * 3 + c] - v) ** 2; } d[i] = Math.sqrt(e); if (on[cell(x, y)]) { bins[Math.min(499, Math.floor(d[i] * 1000))]++; c0++; }
  }
  let c = 0, mid = 0; while (mid < 499 && (c += bins[mid]) < c0 / 2) mid++; const T = Math.max(0.05, Math.min(0.12, mid / 1000 * 4));   // what is left of the grain must stay background
  const mask = new Uint8Array(n), st = []; const start = (i) => { if (!mask[i] && d[i] < T) { mask[i] = 1; st.push(i); } }; for (let x = 0; x < w; x++) { start(x); start((h - 1) * w + x); } for (let y = 0; y < h; y++) { start(y * w); start(y * w + w - 1); }
  if (everywhere) for (let i = 0; i < n; i++) start(i);
  let gone = 0; while (st.length) { const i = st.pop(), x = i % w; gone++; if (x) start(i - 1); if (x < w - 1) start(i + 1); if (i >= w) start(i - w); if (i < n - w) start(i + w); }
  if (gone < n * 0.1 || gone > n * 0.995) return null; return mask;
}
// Loose dots around the subject, such as stars, dust and leftover grain, join the background; `least` in pixels
function dots(mask, w, h, least) {
  const n = w * h, id = new Uint8Array(n); for (let s = 0; s < n; s++) { if (mask[s] || id[s]) continue; const at = [s]; id[s] = 1; for (let k = 0; k < at.length; k++) { const i = at[k], x = i % w; for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) { const X = x + u, j = i + v * w + u; if (X >= 0 && X < w && j >= 0 && j < n && !mask[j] && !id[j]) { id[j] = 1; at.push(j); } } } if (at.length < least) for (const i of at) mask[i] = 1; }
  return mask;
}

// the picture at a working size, without its grain
function picture(img, side) { let im = resize(img, side), lab = labs(im); const g = grain(lab, im.w, im.h); if (g > GRAINY) { im = degrain(im, g); lab = labs(im); } return { im, lab, grain: g }; }

// a working picture back as an ordinary one
function bytes(im) { const { w, h, p } = im, d = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h * 4; i += 4) { const a = Math.max(1e-3, p[i + 3]); d[i] = p[i] / a * 255; d[i + 1] = p[i + 1] / a * 255; d[i + 2] = p[i + 2] / a * 255; d[i + 3] = p[i + 3] * 255; } return { w, h, d }; }

/* ---------- areas of one colour ---------- */
// how much each pixel differs from its neighbours; edge pixels are blends and must not become colours of their own
function edges(lab, w, h) { const e = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; let m = 0; if (x) m = Math.max(m, dist(lab, i * 3, lab, (i - 1) * 3)); if (x < w - 1) m = Math.max(m, dist(lab, i * 3, lab, (i + 1) * 3)); if (y) m = Math.max(m, dist(lab, i * 3, lab, (i - w) * 3)); if (y < h - 1) m = Math.max(m, dist(lab, i * 3, lab, (i + w) * 3)); e[i] = m; } return e; }
function palette(lab, edge, skip, k) {   // a few colours that describe the picture best (weighted k-means on a small colour table; same picture, same answer)
  const bins = new Map(); for (let i = 0; i < edge.length; i++) { if (skip[i]) continue; const wt = edge[i] < 0.03 ? 1 : 0.03, key = Math.round(lab[i * 3] * 40) * 1e6 + Math.round((lab[i * 3 + 1] + 0.5) * 60) * 1e3 + Math.round((lab[i * 3 + 2] + 0.5) * 60); let b = bins.get(key); if (!b) bins.set(key, (b = [0, 0, 0, 0])); b[0] += lab[i * 3] * wt; b[1] += lab[i * 3 + 1] * wt; b[2] += lab[i * 3 + 2] * wt; b[3] += wt; }
  const B = [...bins.values()].map((b) => [b[0] / b[3], b[1] / b[3], b[2] / b[3], b[3]]).sort((a, b) => b[3] - a[3]); if (!B.length) return [];
  const all = B.reduce((s, b) => s + b[3], 0), C = [B[0].slice(0, 3)], near = B.map((b) => dist(b, 0, C[0], 0));
  while (C.length < k) { let at = -1, top = 0; B.forEach((b, i) => { const v = near[i] * near[i] * Math.pow(b[3] / all, 0.35); if (near[i] > 0.045 && v > top) { top = v; at = i; } }); if (at < 0) break; C.push(B[at].slice(0, 3)); B.forEach((b, i) => { near[i] = Math.min(near[i], dist(b, 0, C[C.length - 1], 0)); }); }
  for (let it = 0; it < 24; it++) { const S = C.map(() => [0, 0, 0, 0]); for (const b of B) { let m = 0, md = Infinity; for (let j = 0; j < C.length; j++) { const q = dist(b, 0, C[j], 0); if (q < md) { md = q; m = j; } } for (let q = 0; q < 3; q++) S[m][q] += b[q] * b[3]; S[m][3] += b[3]; } let move = 0; S.forEach((s, j) => { if (!s[3]) return; const q = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; move = Math.max(move, dist(q, 0, C[j], 0)); C[j] = q; }); if (move < 1e-4) break; }
  const out = []; for (const c of C) if (!out.some((q) => dist(q, 0, c, 0) < 0.035)) out.push(c); return out;
}
// Soft edges: a pixel that is only the blend between two areas next to it joins the nearer one, whatever colour it looks like by itself.
// p: premultiplied picture; M: a label per pixel, open space included; K: each label's colour in the same form as p
function defringe(M, p, K, w, h) {
  const n = K.length, solid = new Uint8Array(w * h), out = M.slice(), seen = new Uint8Array(n), D = (i, c) => Math.hypot(p[i] - c[0], p[i + 1] - c[1], p[i + 2] - c[2], p[i + 3] - c[3]);
  // solid: in a 3 x 3 block of its own colour ...
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x, l = M[i]; let ok = true; for (let v = -w; v <= w && ok; v += w) for (let u = -1; u < 2; u++) if (M[i + v + u] !== l) { ok = false; break; } if (ok) for (let v = -w; v <= w; v += w) for (let u = -1; u < 2; u++) solid[i + v + u] = 1; }
  // ... or exactly the right colour (thin lines), unless that colour is hardly more than a blend of two others
  const all = new Float64Array(n), firm = new Float64Array(n); for (let i = 0; i < M.length; i++) { all[M[i]]++; firm[M[i]] += solid[i]; }
  const blend = (l) => { for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) if (a !== l && b !== l && all[a] && all[b]) { const A = K[a], B = K[b]; let q = 0, l2 = 0; for (let c = 0; c < 4; c++) { const d = B[c] - A[c]; q += (K[l][c] - A[c]) * d; l2 += d * d; } q /= l2 || 1; if (q > 0.05 && q < 0.95 && Math.hypot(...A.map((v, c) => v + (B[c] - v) * q - K[l][c])) < 0.12) return true; } return false; };
  const pure = K.map((c, l) => firm[l] > all[l] * 0.3 || !blend(l)); for (let i = 0; i < M.length; i++) if (!solid[i] && pure[M[i]] && D(i * 4, K[M[i]]) < 0.05) solid[i] = 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (solid[i]) continue; const near = []; seen.fill(0); for (let v = -2; v < 3; v++) for (let u = -2; u < 3; u++) { const X = x + u, Y = y + v; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (solid[j] && !seen[M[j]]) { seen[M[j]] = 1; near.push(M[j]); } }
    let m = -1, best = 0.09; for (let a = 0; a < near.length; a++) for (let b = a + 1; b < near.length; b++) { const A = K[near[a]], B = K[near[b]]; let q = 0, l2 = 0; for (let c = 0; c < 4; c++) { const d = B[c] - A[c]; q += (p[i * 4 + c] - A[c]) * d; l2 += d * d; } if (l2 < 1e-4) continue; q = Math.max(0, Math.min(1, q / l2)); const e = D(i * 4, A.map((v, c) => v + (B[c] - v) * q)); if (e < best) { best = e; m = q < 0.5 ? near[a] : near[b]; } }
    if (m >= 0) out[i] = m;
  }
  return out;
}
// areas smaller than `least` pixels join the neighbour they touch most; with keep, a colour never joins the open space (-1)
function despeckle(L, w, h, least, keep) { if (least > 1) for (let k = 0; k < 8 && join(L, w, h, least, keep); k++); return L; }
function join(L, w, h, least, keep) {
  const n = w * h, id = new Int32Array(n).fill(-1), st = []; let c = 0;
  const todo = []; for (let s = 0; s < n; s++) { if (id[s] >= 0) continue; const l = L[s], at = []; id[s] = c; st.push(s); while (st.length) { const i = st.pop(), x = i % w; if (at.length <= least) at.push(i); for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && id[j] < 0 && L[j] === l) { id[j] = c; st.push(j); } } if (at.length < least) todo.push(at); c++; }
  todo.sort((a, b) => a.length - b.length); for (const at of todo) { const l = L[at[0]], t = new Map(); for (const i of at) { const x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && L[j] !== l) t.set(L[j], (t.get(L[j]) || 0) + 1); if (keep) for (const j of [x && i - w - 1, x < w - 1 && i - w + 1, x && i + w - 1, x < w - 1 && i + w + 1]) if (j > 0 && j < n && L[j] !== l) t.set(L[j], (t.get(L[j]) || 0) + 0.1); } let m = l, top = 0; for (const [k, v] of t) if (v > top && !(keep && k < 0)) { top = v; m = k; } for (const i of at) L[i] = m; }
  return todo.length;
}
// every pixel takes the most common label around it
function majority(L, w, h, r) { const out = L.slice(), t = new Map(); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, l = L[i]; if (x && y && x < w - 1 && y < h - 1 && L[i - 1] === l && L[i + 1] === l && L[i - w] === l && L[i + w] === l) continue; t.clear(); let m = l, top = 0; for (let v = Math.max(0, y - r); v <= Math.min(h - 1, y + r); v++) for (let u = Math.max(0, x - r); u <= Math.min(w - 1, x + r); u++) { const q = L[v * w + u], c = (t.get(q) || 0) + 1; t.set(q, c); if (c > top || (c === top && q === l)) { top = c; m = q; } } out[i] = m; } return out; }
function boxBlur(a, w, h, r) { r = Math.max(1, Math.round(r)); const t = new Float32Array(a.length), run = (A, B, n, m, sa, sb) => { for (let j = 0; j < m; j++) { let s = 0; const o = j * sb; for (let i = -r; i <= r; i++) s += A[o + Math.max(0, Math.min(n - 1, i)) * sa]; for (let i = 0; i < n; i++) { B[o + i * sa] = s / (2 * r + 1); s += A[o + Math.min(n - 1, i + r + 1) * sa] - A[o + Math.max(0, i - r) * sa]; } } }; run(a, t, w, h, 1, w); run(t, a, h, w, w, 1); return a; }
// dark lines on paper: 1 = ink. The paper may be unevenly lit (a phone photo of a drawing)
function inkMask(im, lab, bias) {
  const { w, h } = im, n = w * h, g = new Float32Array(n), paper = new Float32Array(n); for (let i = 0; i < n; i++) g[i] = im.p[i * 4 + 3] < 0.5 ? 1 : lab[i * 3];
  const R = Math.max(4, Math.round(Math.max(w, h) / 24)); for (let y = 0; y < h; y += 1) { for (let x = 0; x < w; x++) paper[y * w + x] = g[y * w + x]; }
  const wide = (A, nn, m, sa, sb) => { const B = new Float32Array(A.length), dq = new Int32Array(nn + 2 * R + 1); for (let j = 0; j < m; j++) { let a = 0, b = 0; const o = j * sb; for (let i = 0; i < nn + R; i++) { if (i < nn) { const v = A[o + i * sa]; while (b > a && A[o + dq[b - 1] * sa] <= v) b--; dq[b++] = i; } while (dq[a] < i - 2 * R) a++; if (i >= R) B[o + (i - R) * sa] = A[o + dq[a] * sa]; } } return B; };
  let P = wide(wide(paper, w, h, 1, w), h, w, w, 1); boxBlur(P, w, h, R); boxBlur(P, w, h, R);
  const v = new Float32Array(n), H = new Float64Array(256); for (let i = 0; i < n; i++) { v[i] = Math.max(0, Math.min(1, g[i] / Math.max(0.15, P[i]))); H[Math.min(255, Math.floor(v[i] * 256))]++; }
  let sum = 0, all = 0; for (let i = 0; i < 256; i++) { sum += i * H[i]; all += H[i]; } let a = 0, sa = 0, top = -1, cut = 128; for (let i = 0; i < 256; i++) { a += H[i]; sa += i * H[i]; if (!a || a === all) continue; const q = a * (all - a) * Math.pow(sa / a - (sum - sa) / (all - a), 2); if (q > top) { top = q; cut = i + 1; } }
  const T = Math.max(0.05, Math.min(0.97, cut / 256 + bias)); return { v, cut: T };
}

/* ---------- following the borders ---------- */
// L: one label per pixel (-1 = open). move(i, j) -> how far the border between pixel i and pixel j lies from the middle, towards j (in pixels)
// -> [{ a, b, pts, closed }]: a is the label on the left of the walk, b on the right
function borders(L, w, h, move) {
  const W = w + 1, at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : L[y * w + x]), dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  // the pixels on the left and right of a step from corner (x, y) in direction d (y grows downwards)
  const sides = (x, y, d) => (d === 0 ? [[x, y - 1], [x, y]] : d === 1 ? [[x, y], [x - 1, y]] : d === 2 ? [[x - 1, y], [x - 1, y - 1]] : [[x - 1, y - 1], [x, y - 1]]);
  const live = (x, y, d) => { const nx = x + dirs[d][0], ny = y + dirs[d][1]; if (nx < 0 || ny < 0 || nx > w || ny > h) return false; const [l, r] = sides(x, y, d); return at(l[0], l[1]) !== at(r[0], r[1]); };
  const degree = (x, y) => { let n = 0; for (let d = 0; d < 4; d++) if (live(x, y, d)) n++; return n; };
  const used = new Uint8Array(W * (h + 1) * 2), slot = (x, y, d) => (d === 0 ? (y * W + x) * 2 : d === 1 ? (y * W + x) * 2 + 1 : d === 2 ? (y * W + x - 1) * 2 : ((y - 1) * W + x) * 2 + 1), out = [];
  const place = (x, y, d) => {   // where the border crosses the middle of this step
    const [l, r] = sides(x, y, d), inL = l[0] >= 0 && l[1] >= 0 && l[0] < w && l[1] < h, inR = r[0] >= 0 && r[1] >= 0 && r[0] < w && r[1] < h, mx = x + dirs[d][0] / 2, my = y + dirs[d][1] / 2; if (!inL || !inR) return [mx, my];
    const t = move(l[1] * w + l[0], r[1] * w + r[0]); return [mx + (r[0] - l[0]) * t, my + (r[1] - l[1]) * t]; };
  function walk(x, y, d, loop) {
    const [l, r] = sides(x, y, d), sx = x, sy = y, pts = loop ? [] : [[x, y]];
    for (;;) { used[slot(x, y, d)] = 1; pts.push(place(x, y, d)); x += dirs[d][0]; y += dirs[d][1]; if (loop ? x === sx && y === sy : degree(x, y) !== 2) break; for (const t of [3, 0, 1]) { const e = (d + t) % 4; if (live(x, y, e) && !used[slot(x, y, e)]) { d = e; break; } } }
    if (!loop) pts.push([x, y]); out.push({ a: at(l[0], l[1]), b: at(r[0], r[1]), pts, closed: loop, from: sy * W + sx, to: y * W + x });
  }
  for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) { const g = degree(x, y); if (g > 2) for (let d = 0; d < 4; d++) if (live(x, y, d) && !used[slot(x, y, d)]) walk(x, y, d, false); }
  for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) for (let d = 0; d < 2; d++) if (live(x, y, d) && !used[slot(x, y, d)]) walk(x, y, d, true);
  return out;
}

/* ---------- lines into corners and curves ---------- */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], len = (a) => Math.hypot(a[0], a[1]), unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; }, dot = (a, b) => a[0] * b[0] + a[1] * b[1], add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k];
function fitLine(p) {   // the straight line through a few points: [middle, direction]
  let x = 0, y = 0; for (const q of p) { x += q[0]; y += q[1]; } x /= p.length; y /= p.length; let xx = 0, xy = 0, yy = 0; for (const q of p) { const a = q[0] - x, b = q[1] - y; xx += a * a; xy += a * b; yy += b * b; }
  const f = 0.5 * Math.atan2(2 * xy, xx - yy); let d = [Math.cos(f), Math.sin(f)]; if (dot(d, sub(p[p.length - 1], p[0])) < 0) d = [-d[0], -d[1]]; return [[x, y], d];
}
const bend = (a, b) => Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], dot(a, b)));
// indexes of the real corners, and where each one would be without the camera's softness
function corners(p, closed, limit) {
  const n = p.length, out = [], get = (i) => (closed ? p[((i % n) + n) % n] : p[i]), ok = (i) => closed || (i >= 0 && i < n), turn = (i, near, far) => { if (!ok(i - far) || !ok(i + far)) return 0; const A = [], B = []; for (let k = far; k >= near; k--) A.push(get(i - k)); for (let k = near; k <= far; k++) B.push(get(i + k)); return bend(fitLine(A)[1], fitLine(B)[1]); };
  if (n < 12) return out; const arm = Math.min(7, Math.floor(n / 4)), T = new Float64Array(n); for (let i = 0; i < n; i++) T[i] = turn(i, 1, Math.min(5, arm)); const lim = limit * Math.PI / 180;
  for (let i = 0; i < n; i++) { if (T[i] < lim) continue; let peak = true; for (let k = 1; k <= 4 && peak; k++) { const a = closed ? T[(i - k + n) % n] : T[i - k] || 0, b = closed ? T[(i + k) % n] : T[i + k] || 0; if (a > T[i] || b >= T[i] && b > T[i]) peak = false; } if (!peak || (out.length && i - out[out.length - 1].i < 3)) continue;
    // a small circle keeps turning further out; a corner has done all its turning in one spot
    const wide = turn(i, 2, arm); if (T[i] < wide * 0.72) continue;
    const A = [], B = []; for (let k = arm; k >= 2; k--) if (ok(i - k)) A.push(get(i - k)); for (let k = 2; k <= arm; k++) if (ok(i + k)) B.push(get(i + k)); let at = get(i);
    if (A.length > 2 && B.length > 2) { const [q, u] = fitLine(A), [r, v] = fitLine(B), c = u[0] * v[1] - u[1] * v[0]; if (Math.abs(c) > 0.25) { const e = sub(r, q), t = (e[0] * v[1] - e[1] * v[0]) / c, x = add(q, u, t); if (len(sub(x, at)) < 2.2) at = x; } }
    out.push({ i, at }); }
  return out;
}
// Smooth curves through points, no further than `tol` from any of them (Schneider's method, Graphics Gems 1990, written from the description)
function fitCurve(p, t1, t2, tol, out, deep) {
  const n = p.length, a = p[0], b = p[n - 1], L = len(sub(b, a)); if (n === 2) { out.push([add(a, t1, L / 3), add(b, t2, L / 3), b]); return; }
  if (L > 1e-6) { const u = unit(sub(b, a)); let far = 0; for (const q of p) { const d = sub(q, a); far = Math.max(far, Math.abs(d[0] * u[1] - d[1] * u[0])); } if (far < tol * 0.7 && dot(t1, u) > 0.97 && dot(t2, u) < -0.97) { out.push([b]); return; } }
  const s = [0]; for (let i = 1; i < n; i++) s.push(s[i - 1] + len(sub(p[i], p[i - 1]))); const total = s[n - 1] || 1, u = s.map((v) => v / total); let at = n >> 1;
  for (let it = 0; it < 5; it++) {
    let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0; for (let i = 0; i < n; i++) { const t = u[i], v = 1 - t, b1 = 3 * t * v * v, b2 = 3 * t * t * v, b0 = v * v * v + b1, b3 = t * t * t + b2, A = [t1[0] * b1, t1[1] * b1], B = [t2[0] * b2, t2[1] * b2], e = [p[i][0] - a[0] * b0 - b[0] * b3, p[i][1] - a[1] * b0 - b[1] * b3]; c00 += dot(A, A); c01 += dot(A, B); c11 += dot(B, B); x0 += dot(A, e); x1 += dot(B, e); }
    const D = c00 * c11 - c01 * c01; let k1 = D > 1e-9 ? (x0 * c11 - x1 * c01) / D : 0, k2 = D > 1e-9 ? (c00 * x1 - c01 * x0) / D : 0; if (!(k1 > L * 1e-3 && k2 > L * 1e-3 && k1 < total * 1.5 && k2 < total * 1.5)) k1 = k2 = (L || total) / 3;
    const P1 = add(a, t1, k1), P2 = add(b, t2, k2), P = (t) => { const v = 1 - t; return [0, 1].map((k) => v * v * v * a[k] + 3 * v * v * t * P1[k] + 3 * v * t * t * P2[k] + t * t * t * b[k]); };
    let worst = 0; for (let i = 1; i < n - 1; i++) { const e = len(sub(P(u[i]), p[i])); if (e > worst) { worst = e; at = i; } } if (worst <= tol) { out.push([P1, P2, b]); return; } if (worst > tol * 6) break;
    for (let i = 1; i < n - 1; i++) { const t = u[i], v = 1 - t, q = sub(P(t), p[i]), d1 = [0, 1].map((k) => 3 * v * v * (P1[k] - a[k]) + 6 * v * t * (P2[k] - P1[k]) + 3 * t * t * (b[k] - P2[k])), d2 = [0, 1].map((k) => 6 * v * (P2[k] - 2 * P1[k] + a[k]) + 6 * t * (b[k] - 2 * P2[k] + P1[k])), g = dot(d1, d1) + dot(q, d2); if (Math.abs(g) > 1e-9) u[i] = Math.max(0, Math.min(1, t - dot(q, d1) / g)); }
  }
  at = Math.max(1, Math.min(n - 2, at)); if (deep > 40) { for (let i = 1; i < n; i++) out.push([p[i]]); return; }
  const w = Math.min(4, at, n - 1 - at), t = unit(sub(p[at - w], p[at + w])); fitCurve(p.slice(0, at + 1), t1, t, tol, out, deep + 1); fitCurve(p.slice(at), [-t[0], -t[1]], t2, tol, out, deep + 1);
}
const endDir = (p, from, step) => { const n = Math.min(6, p.length - 1); let d = [0, 0]; for (let k = 1; k <= n; k++) d = add(d, unit(sub(p[from + step * k], p[from])), 1 / k); return unit(d); };
// a border -> { start, segs: [[end] | [c1, c2, end]] }
function smoothChain(ch, limit, tol) {
  let p = ch.pts; const closed = ch.closed; if (!closed && p.length < 3) return { start: p[0], segs: p.slice(1).map((q) => [q]) };
  // one light pass against the pixel steps left over on soft pictures. Corners are measured before it
  const cs = corners(p, closed, limit), n = p.length, keep = new Set(cs.flatMap((c) => [c.i - 1, c.i, c.i + 1].map((i) => (i + n) % n))), soft = p.map((q, i) => { if (keep.has(i) || (!closed && (i === 0 || i === n - 1))) return q; const a = p[(i - 1 + n) % n], b = p[(i + 1) % n]; return [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4]; });
  const parts = [], cut = (i, j, a, b) => { const out = []; for (let k = i; k <= j; k++) out.push(soft[k % n]); if (a) { out[0] = a; while (out.length > 3 && len(sub(out[1], a)) < 1.6) out.splice(1, 1); } if (b) { out[out.length - 1] = b; while (out.length > 3 && len(sub(out[out.length - 2], b)) < 1.6) out.splice(out.length - 2, 1); } parts.push(out); };
  const segs = []; let start;
  if (closed && !cs.length) { const q = soft.concat([soft[0]]), w = Math.min(4, n >> 2) || 1, t = unit(sub(soft[w % n], soft[(n - w) % n])); start = q[0]; fitCurve(q, t, [-t[0], -t[1]], tol, segs, 0); return { start, segs }; }
  if (closed) { cs.forEach((c, k) => { const e = cs[(k + 1) % cs.length]; cut(c.i, e.i > c.i ? e.i : e.i + n, c.at, e.at); }); start = cs[0].at; }
  else { let i = 0, a = null; for (const c of cs) { if (c.i < 2 || c.i > n - 3) continue; cut(i, c.i, a, c.at); i = c.i; a = c.at; } cut(i, n - 1, a, null); start = p[0]; }
  for (const q of parts) { if (q.length < 2) continue; fitCurve(q, endDir(q, 0, 1), endDir(q, q.length - 1, -1), tol, segs, 0); }
  return { start, segs };
}
function reverse(c) { const pts = [c.start]; for (const s of c.segs) pts.push(s[s.length - 1]); const segs = []; for (let i = c.segs.length - 1; i >= 0; i--) { const s = c.segs[i]; segs.push(s.length === 1 ? [pts[i]] : [s[1], s[0], pts[i]]); } return { start: pts[pts.length - 1], segs }; }
// every label's outline as SVG path text, from the shared borders
function outlines(chains, curves, count, W) {
  const paths = Array.from({ length: count }, () => []), f = (v) => String(Math.round(v * 100) / 100), text = (list) => { let s = "M" + f(list[0].start[0]) + " " + f(list[0].start[1]); for (const c of list) for (const g of c.segs) s += (g.length === 1 ? "L" : "C") + g.map((q) => f(q[0]) + " " + f(q[1])).join(" "); return s + "Z"; };
  for (let l = 0; l < count; l++) {
    const from = new Map(), mine = []; chains.forEach((c, i) => { if (c.a !== l && c.b !== l) return; const fwd = c.a === l, cv = fwd ? curves[i] : reverse(curves[i]); if (c.closed) { paths[l].push(text([cv])); return; } const p = c.pts, first = fwd ? p[1] : p[p.length - 2], last = fwd ? p[p.length - 2] : p[1], e = { cv, s: fwd ? c.from : c.to, t: fwd ? c.to : c.from, first, last, used: false }; mine.push(e); if (!from.has(e.s)) from.set(e.s, []); from.get(e.s).push(e); });
    for (const e0 of mine) { if (e0.used) continue; const list = []; let e = e0; while (e && !e.used) { e.used = true; list.push(e.cv); if (e.t === e0.s && (from.get(e.t) || []).filter((q) => !q.used).length === 0) break; const next = (from.get(e.t) || []).filter((q) => !q.used || q === e0); if (!next.length) break; if (next.length > 1) { const at = [e.t % W, Math.floor(e.t / W)], d = sub(at, e.last); const ang = (q) => { const v = sub(q.first, at); return Math.atan2(d[0] * v[1] - d[1] * v[0], dot(d, v)); }; next.sort((q, r) => ang(q) - ang(r)); } e = next[0]; if (e === e0) break; } paths[l].push(text(list)); }
  }
  return paths.map((p) => p.join(""));
}

/* ---------- putting it together ---------- */
const hex = (c) => "#" + c.map((v) => Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, "0")).join("");
// which style suits a picture: mostly two greys = a line drawing; otherwise flat colours
function guess(im, lab, bg) { let grey = 0, dark = 0, light = 0, n = 0; for (let i = 0; i < bg.length; i++) { if (im.p[i * 4 + 3] < 0.5) continue; n++; if (Math.hypot(lab[i * 3 + 1], lab[i * 3 + 2]) < 0.035) grey++; if (lab[i * 3] < 0.5) dark++; else if (lab[i * 3] > 0.7) light++; } return n && grey > n * 0.97 && dark + light > n * 0.85 && dark < n * 0.4 && light > n * 0.4 ? "Ink lines" : "Colours"; }
// -> { svg, style, colours: ["#rrggbb"], w, h, notes }
function trace(img, s) {
  const o = settings(s), { im, lab } = picture(img, SIDE[o.detail]), { w, h, p } = im, n = w * h, bg = background(im, lab, o.back), notes = [], style = o.style === "Auto" ? guess(im, lab, bg.mask) : o.style;
  let L = new Int16Array(n), C = [], val = null, cut = 0.5;
  // the mean colour of each area, away from its edges (premultiplied, with how solid it is); the last one is the open space
  const means = (L) => { const K = C.length, mean = Array.from({ length: K + 1 }, () => [0, 0, 0, 0, 0]);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, l = L[i], q = l < 0 ? K : l, inner = x && y && x < w - 1 && y < h - 1 && L[i - 1] === l && L[i + 1] === l && L[i - w] === l && L[i + w] === l, k = inner ? 1 : 1e-3, m = mean[q]; for (let c = 0; c < 4; c++) m[c] += p[i * 4 + c] * k; m[4] += k; }
    return mean.map((m) => m.slice(0, 4).map((v) => v / (m[4] || 1))); };
  if (style === "Ink lines") { const k = inkMask(im, lab, o.ink); val = k.v; cut = k.cut; for (let i = 0; i < n; i++) L[i] = val[i] < cut ? 0 : -1; C = [[0, 0, 0]]; }
  else if (style === "Cut-out") { if (!bg.kind) notes.push("This picture has no plain or see-through background, so the whole picture became one shape."); for (let i = 0; i < n; i++) L[i] = bg.mask[i] ? -1 : 0; C = [[0, 0, 0]]; }
  else { C = palette(lab, edges(lab, w, h), bg.mask, o.colours); if (!C.length) throw new Error("This picture is empty."); for (let i = 0; i < n; i++) { if (bg.mask[i]) { L[i] = -1; continue; } let m = 0, md = Infinity; for (let j = 0; j < C.length; j++) { const q = dist(lab, i * 3, C[j], 0); if (q < md) { md = q; m = j; } } L[i] = m; }
    const m = means(L), M = L.map((v) => (v < 0 ? C.length : v)); L = defringe(M, p, m, w, h).map((v) => (v === C.length ? -1 : v)); }
  let K, mean, area, paths, specks = Math.max(1, Math.round(n * o.specks / 1000)), tol = o.smooth, calm = false;
  const alone = bg.kind && style !== "Ink lines" && style !== "Cut-out";
  for (let round = 0; ; round++) {
    // with the background gone, loose dots go whole and the rest of the subject only joins the subject, so thin strings stay
    if (alone) { const m = dots(Uint8Array.from(L, (v) => (v < 0 ? 1 : 0)), w, h, specks > 1 ? Math.max(specks, n * 0.0003) : 1); for (let i = 0; i < n; i++) if (m[i]) L[i] = -1; }
    L = despeckle(L, w, h, specks, alone); K = C.length; mean = means(L); area = new Float64Array(K + 1); for (let i = 0; i < n; i++) area[L[i] < 0 ? K : L[i]]++;
    // how much of pixel i belongs to the other side, from its colour
    const share = (i, own, other) => { let a = 0, b = 0; for (let c = 0; c < 4; c++) { const d = other[c] - own[c]; a += (p[i * 4 + c] - own[c]) * d; b += d * d; } return b < 1e-4 ? 0 : Math.max(0, Math.min(1, a / b)); };
    const move = calm ? () => 0 : val ? (i, j) => { const a = val[i], b = val[j]; return Math.abs(b - a) < 1e-4 ? 0 : Math.max(-0.5, Math.min(0.5, (cut - a) / (b - a) - 0.5)); }
      : (i, j) => { const A = mean[L[i] < 0 ? K : L[i]], B = mean[L[j] < 0 ? K : L[j]]; return Math.max(-0.9, Math.min(0.9, share(j, B, A) - share(i, A, B))); };
    const chains = borders(L, w, h, move), curves = chains.map((c) => smoothChain(c, o.corners, tol)), many = curves.reduce((q, c) => q + c.segs.length, 0);
    if (many <= MOST[o.detail] || round > 5) { paths = outlines(chains, curves, K, w + 1); break; }
    if (!round) notes.push("This picture is very detailed, so its smallest areas were joined together."); specks = Math.max(30, specks * 2.5); tol = Math.min(1.6, tol * 1.35);
    if (many > MOST[o.detail] * 1.5) { L = majority(L, w, h, 2); calm = true; }   // ragged borders, as in grass or fur
  }
  const list = paths.map((d, l) => ({ d, l, area: area[l], light: C[l][0], colour: hex(mean[l].slice(0, 3).map((v) => v / Math.max(1e-3, mean[l][3]))) })).filter((q) => q.d); if (!list.length) throw new Error(style === "Ink lines" ? "No dark lines were found in this picture. Move Ink up, or choose Colours." : "No shapes were found in this picture.");
  const seen = new Set(); for (const q of list) { while (seen.has(q.colour)) q.colour = "#" + (Math.max(1, parseInt(q.colour.slice(1), 16)) - 1).toString(16).padStart(6, "0"); seen.add(q.colour); }   // two areas never share a name
  list.sort(o.order === "Size" ? (a, b) => b.area - a.area : o.order === "Light on top" ? (a, b) => a.light - b.light : (a, b) => b.light - a.light);
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" data-traced="1">` + list.map((q) => `<path fill="${q.colour}" fill-rule="evenodd" d="${q.d}"/>`).join("") + "</svg>", style, colours: list.map((q) => q.colour), w, h, notes };
}
module.exports = { DEFAULTS, STYLES, BACKS, ORDERS, settings, trace, resize, labs, background, boxBlur, edges, inkMask, grain, degrain, dots, picture, bytes };
