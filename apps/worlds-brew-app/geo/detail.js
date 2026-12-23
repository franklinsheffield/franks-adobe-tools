"use strict";
// Pixel Scape Terrain Lab: close-up detail (host-free: Node and the app window).
//   relief()   MEASURED: the fine heights a scene mesh leaves out, as a grey picture for a Relief surface layer
//   ground()   INVENTED: bumps finer than the survey's own spacing, as strong as the real ground around them is rough
//   photo()    INVENTED: grain finer than the photo's own pixels, as strong as the real contrast around it
//   tile()     INVENTED: a repeating ground texture for a surface layer, for cameras close to the ground
// What is invented is random, not measured: the app and terrain.json always say so.
const LEVELS = { off: 0, natural: 1, strong: 1.8 };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// gradient noise, about -1..1, repeating every `per` cells if given
const GX = new Float32Array(64), GY = new Float32Array(64); for (let i = 0; i < 64; i++) { GX[i] = Math.cos(i / 64 * 2 * Math.PI); GY[i] = Math.sin(i / 64 * 2 * Math.PI); }
const hash = (x, y, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ h >>> 13, 1103515245); return (h ^ h >>> 16) >>> 0; };
function noise(x, y, s, per) {
  const xi = Math.floor(x), yi = Math.floor(y), a = x - xi, b = y - yi, u = a * a * a * (a * (a * 6 - 15) + 10), v = b * b * b * (b * (b * 6 - 15) + 10), w = per ? (q) => ((q % per) + per) % per : (q) => q;
  const x0 = w(xi), x1 = w(xi + 1), y0 = w(yi), y1 = w(yi + 1), p = hash(x0, y0, s) & 63, q = hash(x1, y0, s) & 63, r = hash(x0, y1, s) & 63, t = hash(x1, y1, s) & 63;
  const A = GX[p] * a + GY[p] * b, B = GX[q] * (a - 1) + GY[q] * b, C = GX[r] * a + GY[r] * (b - 1), D = GX[t] * (a - 1) + GY[t] * (b - 1);
  return (A + (B - A) * u + (C - A) * v + (A - B - C + D) * u * v) * 1.5;
}
// a box blur over (2r + 1) cells, run twice, w x h
function blur(src, w, h, r) {
  let a = src; r = Math.max(1, Math.round(r));
  for (let pass = 0; pass < 2; pass++) {
    const t = new Float32Array(w * h), o = new Float32Array(w * h);
    for (let y = 0; y < h; y++) { let s = 0; for (let x = -r; x <= r; x++) s += a[y * w + clamp(x, 0, w - 1)]; for (let x = 0; x < w; x++) { t[y * w + x] = s / (2 * r + 1); s += a[y * w + Math.min(w - 1, x + r + 1)] - a[y * w + Math.max(0, x - r)]; } }
    for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += t[clamp(y, 0, h - 1) * w + x]; for (let y = 0; y < h; y++) { o[y * w + x] = s / (2 * r + 1); s += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x]; } }
    a = o;
  }
  return a;
}
// how strong the smallest real detail is around each cell (a local standard deviation)
function energy(f, w, h, r) { const m = blur(f, w, h, r), e = new Float32Array(w * h); for (let i = 0; i < e.length; i++) { const d = f[i] - m[i]; e[i] = d * d; } const b = blur(e, w, h, r); for (let i = 0; i < b.length; i++) b[i] = Math.sqrt(Math.max(0, b[i])); return b; }

// heights with invented bumps below the measured spacing -> a new dem, or the same one when the survey is as fine as the grid.
// Natural ground looks alike at every size, so each halving of the size keeps a fixed share (about half) of the height.
function ground(dem, box, level, seed) {
  const k = LEVELS[level] || 0, n = dem.n, step = Math.max(box.w, box.d) / (n - 1), M = dem.measuredM || dem.pixelM; if (!k || !(step < M * 0.75)) return dem;
  const r = Math.max(2, M * 1.5 / step), e = energy(dem.h, n, n, r), h = Float32Array.from(dem.h), oct = [], sx = box.w / (n - 1), sz = box.d / (n - 1); seed = seed || 1;
  for (let l = M * 2, q = 0; l >= step * 2.4; l /= 2.03, q++) oct.push([1 / l, 1.1 * Math.pow(l / (M * 3), 0.95), q]);
  if (!oct.length) return dem;
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const p = j * n + i, a = e[p]; let s = 0;
    if (a > 0.02) { const x = i * sx, z = j * sz; for (const [f, w, q] of oct) { const v = noise(x * f + q * 13.7, z * f - q * 9.1, seed + q); s += (0.6 * v + 0.4 * (0.45 - Math.abs(noise(x * f * 0.8 + 41, z * f * 0.8 + q * 5.3, seed + 50 + q)) * 1.6)) * w; } }   // half rounded, half ridged
    h[p] += s * Math.min(a, M * 0.6) * k; if (h[p] < lo) lo = h[p]; if (h[p] > hi) hi = h[p];
  }
  return Object.assign({}, dem, { h, min: lo, max: hi, invented: { belowM: M, level } });
}

// a photo with invented grain below its own pixel size -> a new picture, or the same one when it is sharp enough already.
// mask(i): 1 where the pixel comes from the coarse photo (left out: everywhere)
function photo(pic, widthM, measuredM, level, seed) {
  const k = LEVELS[level] || 0, step = widthM / pic.w, W = pic.w, H = pic.h; if (!k || !measuredM || !(step < measuredM * 0.7)) return pic;
  const c = Math.max(2, Math.round(measuredM / step)), w = Math.max(2, Math.ceil(W / c)), h = Math.max(2, Math.ceil(H / c)), L = new Float32Array(w * h);   // brightness at the photo's real pixels
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const q = (Math.min(H - 1, y * c + (c >> 1)) * W + Math.min(W - 1, x * c + (c >> 1))) * 4; L[y * w + x] = pic.d[q] * 0.3 + pic.d[q + 1] * 0.59 + pic.d[q + 2] * 0.11; }
  const e = energy(L, w, h, 2), d = new Uint8Array(pic.d), oct = []; seed = seed || 1; for (let l = c * 1.6, q = 0; l >= 2.2; l /= 2.1, q++) oct.push([1 / l, 0.75 * Math.pow(0.72, q), q]);
  for (let y = 0; y < H; y++) {
    const fy = clamp((y + 0.5) / c - 0.5, 0, h - 1.001), y0 = fy | 0, ay = fy - y0;
    for (let x = 0; x < W; x++) {
      const fx = clamp((x + 0.5) / c - 0.5, 0, w - 1.001), x0 = fx | 0, ax = fx - x0, p = y0 * w + x0, a = (e[p] * (1 - ax) + e[p + 1] * ax) * (1 - ay) + (e[p + w] * (1 - ax) + e[p + w + 1] * ax) * ay; if (a < 0.4) continue;
      let s = 0; for (const [f, am, q] of oct) s += noise(x * f + q * 7.7, y * f - q * 3.1, seed + q) * am;
      const q = (y * W + x) * 4, base = d[q] * 0.3 + d[q + 1] * 0.59 + d[q + 2] * 0.11, g = clamp(1 + s * Math.min(a, 26) * k / Math.max(24, base), 0.45, 1.7); for (let t = 0; t < 3; t++) d[q + t] = clamp(d[q + t] * g, 0, 255);   // brightness only: the colours stay real
    }
  }
  return Object.assign({}, pic, { d, invented: { belowM: measuredM, level } });
}

const toSRGB = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
const GAMMA = new Uint8Array(4097); for (let i = 0; i <= 4096; i++) GAMMA[i] = Math.round(toSRGB(i / 4096) * 255);   // surface layers read colour as sRGB
const enc = (v) => GAMMA[clamp(Math.round(v * 4096), 0, 4096)];
// what a mesh of `coarse` points a side leaves out of the heights, as grey: 0.5 = none, black / white = -range / +range metres.
// Laid out like the terrain's texture (a photo, then `band` of plain grey for the base). null when there is nothing to add
function relief(dem, box, coarse, resample, opt) {
  const n = dem.n; if (n <= coarse * 1.2) return null; const px = Math.min(2048, n), up = resample(resample(dem.h, n, coarse), coarse, px), fine = px === n ? dem.h : resample(dem.h, n, px), v = new Float32Array(px * px); let sq = 0;
  // a bump pushes along the surface normal, but these are vertical metres: cos(slope) of them on a slope. Squared, so
  // walls (where a picture seen from above is stretched) don't turn into stripes
  const ex = (opt && opt.exag) || 1, gx = ex * (px - 1) / box.w / 2, gz = ex * (px - 1) / box.d / 2;
  for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) {
    const i = y * px + x, a = (up[y * px + Math.min(px - 1, x + 1)] - up[y * px + Math.max(0, x - 1)]) * gx, b = (up[Math.min(px - 1, y + 1) * px + x] - up[Math.max(0, y - 1) * px + x]) * gz;
    v[i] = (fine[i] - up[i]) / (1 + a * a + b * b); sq += v[i] * v[i];
  }
  const range = Math.max(0.05, Math.sqrt(sq / v.length) * 5), h = Math.max(16, Math.round(px * box.d / box.w)), H = Math.round(h / (1 - (opt && opt.band || 0))), d = new Uint8Array(px * H * 4).fill(255), mid = enc(0.5);
  for (let y = 0; y < H; y++) { const row = Math.min(px - 1, Math.round(y / Math.max(1, h - 1) * (px - 1))) * px; for (let x = 0; x < px; x++) { const q = (y * px + x) * 4; d[q] = d[q + 1] = d[q + 2] = y < h ? enc(0.5 + v[row + x] / range / 2) : mid; } }
  return { w: px, h: H, d, name: "Fine relief", rangeM: range };
}
// a repeating height picture for a Relief layer: it shapes the light on the ground and leaves the photo's colours alone.
// aspect = height / width of the area one copy covers, so the grain isn't stretched. It fades out by itself with distance
function tile(size, aspect, seed) {
  const w = size, h = Math.max(32, Math.round(size * aspect)), L = new Float32Array(w * h); let mean = 0, sq = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = x / w, v = y / h; let s = 0, a = 1; for (let f = 8, q = 0; f <= size / 3; f *= 2, q++) { const m = noise(u * f, v * f, seed + q, f); s += (q % 2 ? 0.4 - Math.abs(m) * 1.5 : m) * a; a *= 0.52; }   // from 1/8 of a copy down: nothing big enough to show the repeat
    const c = noise(u * 32, v * 32, seed + 77, 32), st = noise(u * 64, v * 64, seed + 91, 64); s += Math.max(0, st - 0.42) * 0.7 - Math.max(0, 0.05 - Math.abs(c)) * 1.6; L[y * w + x] = s; mean += s;   // stones and small cracks
  }
  mean /= L.length; for (let i = 0; i < L.length; i++) { L[i] -= mean; sq += L[i] * L[i]; } const k = 0.13 / Math.sqrt(sq / L.length || 1), d = new Uint8Array(w * h * 4);
  for (let i = 0; i < L.length; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = enc(clamp(0.5 + L[i] * k, 0.05, 0.95)); d[i * 4 + 3] = 255; }
  return { w, h, d, name: "Close-up detail" };
}
module.exports = { LEVELS, ground, photo, relief, tile, noise, blur, energy };
