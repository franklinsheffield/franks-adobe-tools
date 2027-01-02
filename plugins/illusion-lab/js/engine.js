"use strict";
// Illusion Lab engine: real perceptual illusions built from a photo (pure JS, no host calls).
//   stripes  op-art lines (or rings) pushed by depth, so the subject swells out of flat stripes
//   bulge    a flat grid of squares and discs, magnified where the depth is near (Vasarely)
//   drift    wheels of dark > shade > light > tint steps that seem to turn (peripheral drift)
//   float    subject and background in crossed check patterns, so the subject slides (Ouchi)
//   grid     a black and white photo under thin colour lines; the eye fills in the colour
//   after    stare at the dot on the colour negative, then look at the grey photo: it turns colour
//   stereo   a "magic eye" picture: look through it and the depth appears
//   droste   the picture inside itself, straight or as an endless spiral
// Pattern sizes are COUNTS across the short side of the whole picture, so the preview, Apply and
// any export size show the same design. Depth: 0 = far, 1 = near (core/depth.js).
const M = require("../core/imgmath.js");
const Depth = require("../core/depth.js");
const { clamp, boxBlur, hexToRgb } = M;
const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const lum3 = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const step01 = (d) => clamp(d + 0.5, 0, 1);               // coverage of an edge d pixels inside

// mean colour of the photo in soft areas, for tinting patterns
function softPhoto(pl, w, h, r) { return [pl.R, pl.G, pl.B].map((p) => boxBlur(Float32Array.from(p), w, h, r, 2)); }

// A square wave of phase p (period 1), `duty` of it on, anti-aliased by the phase change per pixel
function wave(p, duty, dp) {
  const f = p - Math.floor(p), half = duty / 2, d = half - Math.abs(f - 0.5);  // + inside the line, in periods
  if (dp > 0.9) return duty;
  const a = step01(d / Math.max(dp, 1e-6));
  return dp > 0.45 ? lerp(a, duty, (dp - 0.45) / 0.45) : a;
}

// ---------- stripes ----------
function stripes(cx) {
  const { w, h, n, D, L, P, ox, oy, short } = cx, S = P.stripes, period = short / Math.max(2, S.count);
  const an = S.angle * Math.PI / 180, nx = Math.sin(an), ny = Math.cos(an), push = S.lift / 100 * 6, tone = P.photo / 100;
  const ph = new Float32Array(n), sway = S.sway / 100 * 3;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, X = x - ox, Y = y - oy;
    const u = S.shape === "rings" ? Math.hypot(X, Y) : X * nx + Y * ny, v = X * ny - Y * nx;
    ph[i] = u / period + push * D[i] + (sway ? sway * Math.sin(v / short * TAU) : 0);
  }
  const out = new Float32Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, x1 = x < w - 1 ? i + 1 : i, x0 = x ? i - 1 : i, y1 = y < h - 1 ? i + w : i, y0 = y ? i - w : i;
    const dp = Math.hypot((ph[x1] - ph[x0]) / (x1 - x0 || 1), (ph[y1] - ph[y0]) / ((y1 - y0) / w || 1));
    out[i] = wave(ph[i], clamp(0.5 + tone * 0.7 * (L[i] - 0.5), 0.12, 0.88), dp);
  }
  return out;                                             // 1 = light line
}

// ---------- bulge ----------
// Displacement whose spread follows the depth: solves laplacian(f) = -(D - mean) on a small grid, so
// near areas are magnified and far areas squeezed without folding the pattern over itself.
function bulgeField(D, w, h, amount) {
  const k = Math.max(1, Math.max(w, h) / 112), gw = Math.max(4, Math.round(w / k)), gh = Math.max(4, Math.round(h / k)), G = new Float32Array(gw * gh);
  let mean = 0;
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    let s = 0, c = 0;
    for (let yy = Math.floor(y * h / gh); yy < Math.max(Math.floor((y + 1) * h / gh), Math.floor(y * h / gh) + 1) && yy < h; yy++)
      for (let xx = Math.floor(x * w / gw); xx < Math.max(Math.floor((x + 1) * w / gw), Math.floor(x * w / gw) + 1) && xx < w; xx++) { s += D[yy * w + xx]; c++; }
    G[y * gw + x] = c ? s / c : 0; mean += G[y * gw + x];
  }
  mean /= gw * gh;
  const f = new Float32Array(gw * gh), om = 2 / (1 + Math.sin(Math.PI / Math.max(gw, gh)));
  for (let it = 0; it < 260; it++) for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {   // SOR, no flow through the frame
    const i = y * gw + x, a = f[y * gw + Math.max(0, x - 1)], b = f[y * gw + Math.min(gw - 1, x + 1)], c = f[Math.max(0, y - 1) * gw + x], d = f[Math.min(gh - 1, y + 1) * gw + x];
    f[i] += om * ((a + b + c + d + (G[i] - mean)) / 4 - f[i]);
  }
  const at = (x, y) => {
    x = clamp(x, 0, gw - 1); y = clamp(y, 0, gh - 1);
    const x0 = Math.min(gw - 2, Math.floor(x)), y0 = Math.min(gh - 2, Math.floor(y)), u = x - x0, v = y - y0, i = y0 * gw + x0;
    return lerp(lerp(f[i], f[i + 1], u), lerp(f[i + gw], f[i + gw + 1], u), v);
  };
  const sx = w / gw, sy = h / gh, gx = new Float32Array(w * h), gy = new Float32Array(w * h), q = amount;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = (x + 0.5) / sx - 0.5, b = (y + 0.5) / sy - 0.5, i = y * w + x;
    gx[i] = x + q * sx * (at(a + 1, b) - at(a - 1, b)) / 2; gy[i] = y + q * sy * (at(a, b + 1) - at(a, b - 1)) / 2;
  }
  // the small grid is linear between its points: smooth the bends away
  for (const F of [gx, gy]) boxBlur(F, w, h, Math.max(1, k), 2);
  return { gx, gy };
}
function bulge(cx, C) {
  const { w, h, n, D, P, ox, oy, short, pl, ink } = cx, B = P.bulge, cell = short / Math.max(3, B.count), photo = P.photo / 100;
  const { gx, gy } = bulgeField(D, w, h, B.amount / 100 * 1.5);
  const id = new Int32Array(n), map = new Map(), sums = [];
  const du = new Float32Array(n), dv = new Float32Array(n), sc = new Float32Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, u = (gx[i] - ox) / cell, v = (gy[i] - oy) / cell, cu = Math.floor(u), cv = Math.floor(v), key = (cu + 4096) * 8192 + cv + 4096;
    let k = map.get(key); if (k == null) { k = sums.length; map.set(key, k); sums.push([0, 0, 0, 0, (cu + cv) & 1, 0]); }
    const s = sums[k]; s[0] += pl.R[i]; s[1] += pl.G[i]; s[2] += pl.B[i]; s[3]++; s[5] += D[i]; id[i] = k; du[i] = u - cu - 0.5; dv[i] = v - cv - 0.5;
    const xa = x < w - 1 ? i + 1 : i, xb = x ? i - 1 : i, ya = y < h - 1 ? i + w : i, yb = y ? i - w : i;
    sc[i] = Math.max(1e-6, Math.sqrt(Math.abs((gx[xa] - gx[xb]) * (gy[ya] - gy[yb]) - (gx[ya] - gx[yb]) * (gy[xa] - gy[xb]))) / 2 / cell);   // cells per pixel
  }
  const { dark, light, c1, c2 } = ink;
  const cols = sums.map((s) => {
    const p = [s[0] / s[3], s[1] / s[3], s[2] / s[3]], l = lum3(p[0], p[1], p[2]) / 255, d = s[5] / s[3];
    const sq = (s[4] ? dark : c1), di = (s[4] ? c2 : light);
    // photo: the square takes the picture's colour, the disc a lighter or darker partner of it
    const up = l < 0.5, partner = p.map((v) => (up ? lerp(v, 255, 0.62) : v * 0.3)), deep = p.map((v) => (up ? v * 0.75 : lerp(v, 255, 0.25)));
    return { sq: sq.map((v, k) => lerp(v, deep[k], photo)), di: di.map((v, k) => lerp(v, partner[k], photo)), r: 0.5 * B.disc / 100 * (0.72 + 0.28 * d) };
  });
  for (let i = 0; i < n; i++) {
    const c = cols[id[i]], a = step01((c.r - Math.hypot(du[i], dv[i])) / sc[i]);
    const gap = step01((0.5 - B.gap / 200 - Math.max(Math.abs(du[i]), Math.abs(dv[i]))) / sc[i]) * (B.gap > 0 ? 1 : 0) + (B.gap > 0 ? 0 : 1);
    for (let k = 0; k < 3; k++) C[i * 3 + k] = lerp(dark[k], lerp(c.sq[k], c.di[k], a), gap);
  }
}

// ---------- drift ----------
function drift(cx, C) {
  const { w, h, L, P, ox, oy, short, pl, ink } = cx, R = P.drift, one = R.wheels <= 1, cell = one ? Math.hypot(w, h) : short / R.wheels;
  const seg = Math.max(6, Math.round(R.steps)), rad = one ? cell / 2 : cell * 0.5, ringK = TAU / seg * 1.25, photo = P.photo / 100;
  const soft = softPhoto(pl, w, h, Math.max(1, cell * (one ? 0.004 : 0.03)));
  const { dark, light, c1, c2 } = ink, SS = 2;
  // the four steps in brightness order: dark, shade, light, tint. That order is what makes it turn.
  const W = [0.22, 0.28, 0.22, 0.28], E = [0.22, 0.5, 0.72, 1];
  const rowOff = cell * Math.sqrt(3) / 2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; let r0 = 0, g0 = 0, b0 = 0;
    const ph = [soft[0][i], soft[1][i], soft[2][i]], pl0 = Math.max(6, lum3(ph[0], ph[1], ph[2]));
    const hue = clamp((pl0 - 6) / 26, 0, 1);               // near-black has no colour worth showing: keep it neutral
    const at = (l) => ph.map((v) => clamp(lerp(l, v * l / pl0, hue), 0, 255));
    const shade = photo ? at(70).map((v, k) => lerp(c1[k], v, photo)) : c1, tint = photo ? at(175).map((v, k) => lerp(c2[k], v, photo)) : c2;
    const tone = lerp(1, 0.3 + 1.05 * L[i], photo * 0.85);
    for (let s = 0; s < SS * SS; s++) {
      const X = x + ((s % SS) + 0.5) / SS - ox, Y = y + (((s / SS) | 0) + 0.5) / SS - oy;
      let dx = X, dy = Y, turn = 1;
      if (!one) {                                         // hexagonal packing: nearest wheel centre
        const row = Math.round(Y / rowOff); let best = 1e18, br = 0, bc = 0;
        for (let q = row - 1; q <= row + 1; q++) { const shift = (q & 1) * 0.5, c = Math.round(X / cell - shift), ex = X - (c + shift) * cell, ey = Y - q * rowOff, d2 = ex * ex + ey * ey; if (d2 < best) { best = d2; dx = ex; dy = ey; br = q; bc = c; } }
        turn = (br + bc) & 1 ? -1 : 1;
      }
      const d = Math.hypot(dx, dy); let c;
      if (d > rad * 0.985 && !one) c = tint;
      else if (d < rad * (one ? 0.012 : 0.06)) c = dark;
      else {
        const ring = Math.floor(Math.log(rad / d) / ringK), a = Math.atan2(dy, dx) / TAU * seg * turn + (ring & 1) * 0.5, f = a - Math.floor(a);
        c = f < E[0] ? dark : f < E[1] ? shade : f < E[2] ? light : tint;
      }
      r0 += c[0]; g0 += c[1]; b0 += c[2];
    }
    const q = tone / (SS * SS); C[i * 3] = r0 * q; C[i * 3 + 1] = g0 * q; C[i * 3 + 2] = b0 * q;
  }
}

// ---------- float ----------
function float(cx) {
  const { w, h, n, D, L, P, ox, oy, short } = cx, F = P.float, thin = short / Math.max(4, F.count), long = thin * Math.max(1.5, F.ratio), cut = F.cut / 100;
  const px = D, tone = P.photo / 100, out = new Float32Array(n), depthEdge = 1 / Math.max(6, short / 40);
  const check = (a, b, duty) => {                         // a = across the bricks (thin), b = along them (long)
    const row = Math.floor(a / thin), f = a / thin - row, near = f < 0.5 ? row - 1 : row + 1, e = (f < 0.5 ? f : 1 - f) * thin;
    const val = (r) => { const u = b / long / 2 + (r & 1) * 0.5; return wave(u, duty, 1 / (long * 2)); };
    const v = val(row); return e < 0.5 ? lerp((v + val(near)) / 2, v, e * 2) : v;
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, X = x - ox, Y = y - oy, duty = clamp(0.5 + tone * 0.6 * (L[i] - 0.5), 0.15, 0.85);
    const k = clamp((px[i] - cut) / depthEdge + 0.5, 0, 1);
    out[i] = k <= 0 ? check(Y, X, duty) : k >= 1 ? check(X, Y, duty) : lerp(check(Y, X, duty), check(X, Y, duty), k);
  }
  return out;
}

// ---------- colour grid ----------
function grid(cx, C) {
  const { w, h, n, P, ox, oy, short, pl } = cx, G = P.grid, period = short / Math.max(4, G.count), width = clamp(G.width / 100, 0.04, 0.9), boost = 1 + G.boost / 100 * 3;
  const an = G.angle * Math.PI / 180, ca = Math.cos(an), sa = Math.sin(an), dp = 1 / period;
  const soft = softPhoto(pl, w, h, Math.max(1, period * 0.35));
  for (let i = 0; i < n; i++) {
    const X = i % w - ox, Y = ((i / w) | 0) - oy, u = (X * ca + Y * sa) / period, v = (Y * ca - X * sa) / period;
    let a;
    if (G.pattern === "dots") { const fu = u - Math.floor(u) - 0.5, fv = v - Math.floor(v) - 0.5; a = step01((width * 0.62 - Math.hypot(fu, fv)) * period); }
    else { a = wave(v, width, dp); if (G.pattern === "grid") a = Math.max(a, wave(u, width, dp)); }
    const g = lum3(pl.R[i], pl.G[i], pl.B[i]), sl = lum3(soft[0][i], soft[1][i], soft[2][i]);
    for (let k = 0; k < 3; k++) C[i * 3 + k] = lerp(g, clamp(g + (soft[k][i] - sl) * boost, 0, 255), a);
  }
}

// ---------- afterimage ----------
function after(cx) {
  const { w, h, n, P, ox, oy, short, pl } = cx, T = P.after, grey = new Float32Array(n * 3), neg = new Float32Array(n * 3);
  const soft = softPhoto(pl, w, h, Math.max(1, short / 160)), k0 = 0.6 + T.strength / 100 * 1.9;
  for (let i = 0; i < n; i++) {
    const l = lum3(pl.R[i], pl.G[i], pl.B[i]), sl = lum3(soft[0][i], soft[1][i], soft[2][i]), base = lerp(150, l, 0.12);
    // opposite colour at an even brightness, scaled as one so the hue stays exact at the limits
    const o = [0, 1, 2].map((k) => (sl - soft[k][i]) * k0); let q = 1;
    for (const v of o) { if (base + v > 255) q = Math.min(q, (255 - base) / v); if (base + v < 0) q = Math.min(q, base / -v); }
    for (let k = 0; k < 3; k++) { neg[i * 3 + k] = base + o[k] * q; grey[i * 3 + k] = l; }
  }
  const r = short * 0.012;                                // the dot sits at the same place on both pictures
  for (const F of [neg, grey]) for (let y = Math.max(0, Math.floor(oy - 3 * r)); y < Math.min(h, oy + 3 * r + 1); y++) for (let x = Math.max(0, Math.floor(ox - 3 * r)); x < Math.min(w, ox + 3 * r + 1); x++) {
    const d = Math.hypot(x - ox, y - oy), a = step01(r * 1.7 - d), b = step01(r - d), i = (y * w + x) * 3;
    for (let k = 0; k < 3; k++) F[i + k] = lerp(lerp(F[i + k], 255, a), 0, b);
  }
  return { grey, neg };
}

// ---------- stereogram ----------
// Each row repeats a strip; where the picture is near the repeat is shorter. Looking through the picture
// (each eye on neighbouring strips) turns that difference into depth. sepAt() is the repeat at a pixel.
function sepAt(d, E, amount) { return E * (1 - 0.34 * amount * d); }
function stereo(cx, C) {
  const { w, h, D, P, pl, ink, short } = cx, T = P.stereo, E = w / Math.max(4, Math.round(T.strips)), amount = T.depth / 100;
  const tw = Math.max(8, Math.ceil(E)), kx = tw / E, tex = new Float32Array(tw * h * 3), rnd = M.rng(7919), photo = P.photo / 100;
  const base = [ink.dark, ink.c1, ink.c2, ink.light], n = w * h;
  const pick = () => { const b = base[(rnd() * 4) | 0], i = Math.min(n - 1, (rnd() * n) | 0), f = 0.75 + rnd() * 0.6, p = [pl.R[i] * f, pl.G[i] * f, pl.B[i] * f]; return rnd() < photo ? p : b; };
  for (let i = 0; i < tw * h; i++) for (let k = 0; k < 3; k++) tex[i * 3 + k] = base[0][k];
  // blobs from big to small, wrapped sideways so the strip repeats without a seam
  const g = lerp(0.16, 0.05, T.grain / 100), rows = h / E;
  for (const [size, many] of [[g, 1.6], [g * 0.6, 2.6], [g * 0.36, 3.4]]) {
    const r = Math.max(0.8, size * E), count = Math.min(400000, Math.round(many * rows / (Math.PI * size * size)));
    for (let q = 0; q < count; q++) {
      const px = rnd() * E, py = rnd() * h, rr = r * (0.6 + rnd() * 0.7), c = pick();
      for (let y = Math.max(0, Math.ceil(py - rr - 1)); y <= Math.min(h - 1, py + rr + 1); y++) for (let x = Math.floor((px - rr) * kx) - 1; x <= (px + rr) * kx + 1; x++) {
        const a = step01(rr - Math.hypot(x / kx - px, y - py)); if (a <= 0) continue;
        const j = (y * tw + ((x % tw) + tw) % tw) * 3; for (let k = 0; k < 3; k++) tex[j + k] += (c[k] - tex[j + k]) * a;
      }
    }
  }
  const T0 = new Float32Array(w);
  for (let y = 0; y < h; y++) {
    const o = y * w;
    for (let x = 0; x < w; x++) {
      const s = sepAt(D[o + clamp(Math.round(x - E / 2), 0, w - 1)], E, amount), p = x - s;
      // strip position, unwrapped: it grows by one strip every repeat, so blending neighbours is safe
      if (p < 0) T0[x] = x; else { const a = Math.floor(p), f = p - a; T0[x] = E + T0[a] * (1 - f) + T0[Math.min(x, a + 1) === x ? a : a + 1] * f; }
      let u = (T0[x] % E) * kx; if (u < 0) u += tw; const a = Math.floor(u) % tw, b = (a + 1) % tw, f = u - Math.floor(u);
      for (let k = 0; k < 3; k++) C[(o + x) * 3 + k] = lerp(tex[(y * tw + a) * 3 + k], tex[(y * tw + b) * 3 + k], f);
    }
  }
  if (T.guide) {                                          // two dots one strip apart: when they look like three, the depth is there
    const r = Math.max(2, short * 0.011), gy = r * 3.2;
    for (const gx of [w / 2 - E / 2, w / 2 + E / 2]) for (let y = 0; y < Math.min(h, gy + 2 * r + 2); y++) for (let x = Math.max(0, Math.floor(gx - 2 * r - 1)); x < Math.min(w, gx + 2 * r + 2); x++) {
      const d = Math.hypot(x - gx, y - gy), a = step01(r * 1.6 - d), b = step01(r - d), i = (y * w + x) * 3;
      for (let k = 0; k < 3; k++) C[i + k] = lerp(lerp(C[i + k], 255, a), 0, b);
    }
  }
}

// ---------- droste ----------
function mips(pl, w, h) {
  const out = [{ w, h, p: [pl.R, pl.G, pl.B] }];
  while (Math.min(out[out.length - 1].w, out[out.length - 1].h) > 4) {
    const a = out[out.length - 1], W = a.w >> 1, H = a.h >> 1;
    out.push({ w: W, h: H, p: a.p.map((s) => { const d = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = 2 * y * a.w + 2 * x; d[y * W + x] = (s[i] + s[i + 1] + s[i + a.w] + s[i + a.w + 1]) / 4; } return d; }) });
  }
  return out;
}
function droste(cx, C) {
  const { w, h, P, pl, ink } = cx, Q = P.droste, s = 100 / clamp(Q.size, 10, 85), ls = Math.log(s), px = clamp(Q.x, 5, 95) / 100 * (w - 1), py = clamp(Q.y, 5, 95) / 100 * (h - 1);
  const arms = Math.round(Q.twist), b = -arms * ls / TAU, mip = mips(pl, w, h), stretch = Math.hypot(1, b), rim = Q.rim / 100 * 0.05 * Math.min(w, h);
  const L = px, T = py, R = w - 1 - px, B = h - 1 - py, unit = Math.sqrt(Math.min(L, R) * Math.min(T, B)) || 1;
  const get = (lv, k, x, y) => {
    const m = mip[lv], f = 1 / (1 << lv); x = clamp((x + 0.5) * f - 0.5, 0, m.w - 1); y = clamp((y + 0.5) * f - 0.5, 0, m.h - 1);
    const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(m.w - 1, x0 + 1), y1 = Math.min(m.h - 1, y0 + 1), u = x - x0, v = y - y0, p = m.p[k];
    return lerp(lerp(p[y0 * m.w + x0], p[y0 * m.w + x1], u), lerp(p[y1 * m.w + x0], p[y1 * m.w + x1], u), v);
  };
  const SS = 2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r0 = 0, g0 = 0, b0 = 0;
    for (let q = 0; q < SS * SS; q++) {
      const X = x + ((q % SS) + 0.5) / SS - 0.5 - px, Y = y + (((q / SS) | 0) + 0.5) / SS - 0.5 - py, r = Math.hypot(X, Y) || 1e-3;
      let vx = X, vy = Y;
      if (arms) { const lr = Math.log(r / unit), th = Math.atan2(Y, X), m = Math.exp(lr - b * th) * unit, a = th + b * lr; vx = m * Math.cos(a); vy = m * Math.sin(a); }
      // the largest copy that still lies inside the picture
      const edge = Math.max(vx > 0 ? vx / R : -vx / L, vy > 0 ? vy / B : -vy / T, 1e-9), z = Math.exp(-Math.ceil(Math.log(edge) / ls - 1e-9) * ls);
      vx *= z; vy *= z;
      const sx = px + vx, sy = py + vy, scale = Math.hypot(vx, vy) / r * stretch / SS, lv = clamp(Math.log2(Math.max(1, scale)), 0, mip.length - 1), l0 = Math.floor(lv), l1 = Math.min(mip.length - 1, l0 + 1), f = lv - l0;
      const near = Math.min(sx, sy, w - 1 - sx, h - 1 - sy);
      if (rim > 0 && near < rim) { r0 += ink.light[0]; g0 += ink.light[1]; b0 += ink.light[2]; continue; }
      r0 += lerp(get(l0, 0, sx, sy), get(l1, 0, sx, sy), f); g0 += lerp(get(l0, 1, sx, sy), get(l1, 1, sx, sy), f); b0 += lerp(get(l0, 2, sx, sy), get(l1, 2, sx, sy), f);
    }
    const i = (y * w + x) * 3, k = 1 / (SS * SS); C[i] = r0 * k; C[i + 1] = g0 * k; C[i + 2] = b0 * k;
  }
}

const NAMES = { stripes: "Swelling lines", bulge: "Bulging grid", drift: "Turning wheels", float: "Floating checks", grid: "Colour lines on grey", stereo: "Hidden 3D", droste: "Endless picture" };
const USES_DEPTH = ["stripes", "bulge", "float", "stereo"];

async function render(src, P, hooks) {
  const yieldFn = (hooks && hooks.yield) || (async () => {});
  const w = src.w, h = src.h, n = w * h, sc = P.scale == null ? 1 : P.scale;
  const pl = M.planes(src), A = pl.A, st = NAMES[P.style] || P.style === "after" ? P.style : "stripes";
  let D = null, L, used = "";
  if (USES_DEPTH.includes(st) || (P.view && P.view.depth)) { const b = Depth.build(src, P); D = b.D; L = b.L; used = b.used; } else L = M.luminance(src).L;
  await yieldFn();
  const toBytes = (C) => { const o = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) o[i * 4 + k] = clamp(Math.round(C[i * 3 + k]), 0, 255); o[i * 4 + 3] = A[i]; } return o; };
  const notes = used ? ["Depth: " + used] : [];
  if (P.view && P.view.depth) { const C = new Float32Array(n * 3); for (let i = 0; i < n; i++) C[i * 3] = C[i * 3 + 1] = C[i * 3 + 2] = D[i] * 255; return { w, h, layers: [{ name: "Depth map", rgba: toBytes(C), blend: "NORMAL" }], notes }; }
  const ink = { dark: hexToRgb(P.look.dark), light: hexToRgb(P.look.light), c1: hexToRgb(P.look.shade), c2: hexToRgb(P.look.tint) };
  const short = Math.min((P.fullW || w / sc) * sc, (P.fullH || h / sc) * sc);
  const cx = { w, h, n, D, L, P, pl, ink, short, ox: (w - 1) / 2, oy: (h - 1) / 2 };
  if (st === "after") {
    const r = after(cx), grey = { name: "Look here second (grey photo)", rgba: toBytes(r.grey), blend: "NORMAL" }, neg = { name: "Stare at the dot 20 s, then hide this layer", rgba: toBytes(r.neg), blend: "NORMAL" };
    return { w, h, layers: P.after.show === "grey" ? [neg, grey] : [grey, neg], notes };
  }
  const C = new Float32Array(n * 3);
  if (st === "stripes" || st === "float") {
    const K = st === "stripes" ? stripes(cx) : float(cx), byPhoto = P.look.paint === "photo";
    for (let i = 0; i < n; i++) {
      let hi = ink.light, lo = ink.dark;
      if (byPhoto) { const l = Math.max(8, lum3(pl.R[i], pl.G[i], pl.B[i])), f = 205 / l; hi = [Math.min(255, pl.R[i] * f), Math.min(255, pl.G[i] * f), Math.min(255, pl.B[i] * f)]; }
      else if (P.look.paint === "depth") { const d = D[i]; hi = [lerp(ink.c1[0], ink.c2[0], d), lerp(ink.c1[1], ink.c2[1], d), lerp(ink.c1[2], ink.c2[2], d)]; }
      for (let k = 0; k < 3; k++) C[i * 3 + k] = lerp(lo[k], hi[k], K[i]);
    }
  } else ({ bulge, drift, grid, stereo, droste })[st](cx, C);
  await yieldFn();
  return { w, h, layers: [{ name: NAMES[st], rgba: toBytes(C), blend: "NORMAL" }], notes };
}

const needsDepth = (P) => (USES_DEPTH.includes(P.style) || !!(P.view && P.view.depth)) && Depth.wanted(P);
module.exports = { render, needsDepth, composite: M.composite, demoImage: M.demoImage, STYLES: Object.keys(NAMES).concat("after"), USES_DEPTH, _internal: { sepAt, bulgeField, wave } };
