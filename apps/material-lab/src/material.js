"use strict";
// Material Lab (ML-12) engine: one photo -> tileable PBR maps (albedo, height, normal, roughness, metallic, AO).
// Pure JS, no DOM: the app, batch mode and the tests all call make(src, P).
// Images in: { w, h, data: RGBA Uint8 }. Maps out: Float32Array 0..1 per pixel (albedo / normal are 3 per pixel).

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

// ---------- resampling ----------
// centre square crop (or the whole image) resampled to size x size, as float RGB 0..1 (alpha composited on mid grey)
function prepare(src, size, square) {
  let sx = 0, sy = 0, sw = src.w, sh = src.h;
  if (square) { const s = Math.min(src.w, src.h); sx = (src.w - s) >> 1; sy = (src.h - s) >> 1; sw = sh = s; }
  const w = size, h = square ? size : Math.max(1, Math.round(size * sh / sw));
  const out = new Float32Array(w * h * 3), d = src.data;
  const kx = sw / w, ky = sh / h;
  for (let y = 0; y < h; y++) {
    const y0 = sy + y * ky, y1 = sy + (y + 1) * ky;
    for (let x = 0; x < w; x++) {
      const x0 = sx + x * kx, x1 = sx + (x + 1) * kx;
      let r = 0, g = 0, b = 0, n = 0;
      if (kx >= 1 && ky >= 1) {   // box average when shrinking
        for (let yy = Math.floor(y0); yy < Math.ceil(y1); yy++) for (let xx = Math.floor(x0); xx < Math.ceil(x1); xx++) {
          const j = (Math.min(src.h - 1, yy) * src.w + Math.min(src.w - 1, xx)) * 4, a = d[j + 3] / 255;
          r += d[j] * a + 128 * (1 - a); g += d[j + 1] * a + 128 * (1 - a); b += d[j + 2] * a + 128 * (1 - a); n++;
        }
      } else {   // bilinear when growing
        const fx = Math.min(src.w - 1, Math.max(0, (x0 + x1) / 2 - 0.5)), fy = Math.min(src.h - 1, Math.max(0, (y0 + y1) / 2 - 0.5));
        const ax = Math.floor(fx), ay = Math.floor(fy), bx = Math.min(src.w - 1, ax + 1), by = Math.min(src.h - 1, ay + 1), tx = fx - ax, ty = fy - ay;
        const px = (X, Y, c) => d[(Y * src.w + X) * 4 + c];
        const bl = (c) => (px(ax, ay, c) * (1 - tx) + px(bx, ay, c) * tx) * (1 - ty) + (px(ax, by, c) * (1 - tx) + px(bx, by, c) * tx) * ty;
        r = bl(0); g = bl(1); b = bl(2); n = 1;
      }
      const o = (y * w + x) * 3; out[o] = r / n / 255; out[o + 1] = g / n / 255; out[o + 2] = b / n / 255;
    }
  }
  return { w, h, rgb: out };
}

// ---------- blur (3 box passes ~ gaussian), wrap-around for tileable maps ----------
function boxLine(src, dst, n, stride, off, r, wrap) {
  const k = 1 / (2 * r + 1);
  const at = (i) => src[off + (wrap ? ((i % n) + n) % n : i < 0 ? 0 : i >= n ? n - 1 : i) * stride];
  let s = 0;
  for (let i = -r; i <= r; i++) s += at(i);
  for (let i = 0; i < n; i++) { dst[off + i * stride] = s * k; s += at(i + r + 1) - at(i - r); }
}
function blur(f, w, h, radius, wrap) {
  const r = Math.max(1, Math.round(radius / 1.7)); let a = Float32Array.from(f), b = new Float32Array(f.length);
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < h; y++) boxLine(a, b, w, 1, y * w, Math.min(r, w - 1), wrap);
    for (let x = 0; x < w; x++) boxLine(b, a, h, w, x, Math.min(r, h - 1), wrap);
  }
  return a;
}
function channel(rgb, n, c) { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = rgb[i * 3 + c]; return o; }
function luma(rgb, n) { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = lum(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]); return o; }
function mean(f) { let s = 0; for (let i = 0; i < f.length; i++) s += f[i]; return s / f.length; }
// stretch so the 1st..99th percentiles fill 0..1
function normalise(f) {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < f.length; i++) { if (f[i] < lo) lo = f[i]; if (f[i] > hi) hi = f[i]; }
  if (hi - lo < 1e-9) return f.fill(0.5);
  const B = 4096, hist = new Uint32Array(B), k0 = (B - 1) / (hi - lo);   // percentiles from a histogram (a sort is slow at 4K)
  for (let i = 0; i < f.length; i++) hist[((f[i] - lo) * k0) | 0]++;
  const pick = (q) => { let s = 0; const t = f.length * q; for (let b = 0; b < B; b++) { s += hist[b]; if (s >= t) return lo + b / k0; } return hi; };
  const a = pick(0.01), b = pick(0.99), k = b - a > 1e-6 ? 1 / (b - a) : 0;
  for (let i = 0; i < f.length; i++) f[i] = k ? clamp01((f[i] - a) * k) : 0.5;
  return f;
}

// ---------- clean-up ----------
// Remove lighting: divide out the large-scale brightness so shadows / hotspots flatten, keeping the colour
function delight(img, amount, wrap) {
  if (amount <= 0) return img;
  const { w, h, rgb } = img, n = w * h, L = luma(rgb, n), low = blur(L, w, h, Math.max(w, h) / 8, wrap), m = mean(L), t = amount / 100, out = new Float32Array(rgb.length);
  for (let i = 0; i < n; i++) {
    const g = Math.pow(m / Math.max(0.02, low[i]), t);
    for (let c = 0; c < 3; c++) out[i * 3 + c] = clamp01(rgb[i * 3 + c] * g);
  }
  return { w, h, rgb: out };
}
// Make tileable: blend each edge with the half-offset copy, whose middle is the photo's continuous centre
function tileable(img, blend) {
  if (blend <= 0) return img;
  const { w, h, rgb } = img, out = new Float32Array(rgb.length), bw = Math.max(1, w * blend / 200), bh = Math.max(1, h * blend / 200);
  const ss = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < h; y++) {
    const my = ss(Math.min(1, Math.min(y + 0.5, h - y - 0.5) / bh)), oy = (y + (h >> 1)) % h;
    for (let x = 0; x < w; x++) {
      const m = Math.min(1, ss(Math.min(1, Math.min(x + 0.5, w - x - 0.5) / bw)) * my), ox = (x + (w >> 1)) % w, i = (y * w + x) * 3, j = (oy * w + ox) * 3;
      for (let c = 0; c < 3; c++) out[i + c] = rgb[i + c] * m + rgb[j + c] * (1 - m);
    }
  }
  return { w, h, rgb: out };
}
function colour(img, bright, sat) {
  if (!bright && !sat) return img;
  const { w, h, rgb } = img, out = new Float32Array(rgb.length), gb = Math.pow(2, -bright / 100), s = 1 + sat / 100;
  for (let i = 0; i < w * h; i++) {
    const r = Math.pow(rgb[i * 3], gb), g = Math.pow(rgb[i * 3 + 1], gb), b = Math.pow(rgb[i * 3 + 2], gb), l = lum(r, g, b);
    out[i * 3] = clamp01(l + (r - l) * s); out[i * 3 + 1] = clamp01(l + (g - l) * s); out[i * 3 + 2] = clamp01(l + (b - l) * s);
  }
  return { w, h, rgb: out };
}

// ---------- maps ----------
function heightMap(albedo, w, h, H, wrap) {
  const n = w * h, L = luma(albedo, n), s = Math.max(w, h) / 512;
  const b1 = blur(L, w, h, 2 * s, wrap), b2 = blur(L, w, h, 10 * s, wrap), b3 = blur(L, w, h, 48 * s, wrap), b4 = blur(L, w, h, Math.max(w, h) / 4, wrap);
  const f = H.fine / 100, m = H.medium / 100, l = H.large / 100, out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = f * (L[i] - b1[i]) * 2 + m * (b1[i] - b2[i]) * 1.5 + l * (b2[i] - b3[i]) + (H.flat ? 0 : 0.3 * (b3[i] - b4[i]));
  normalise(out);
  const c = Math.pow(2, H.contrast / 50);
  for (let i = 0; i < n; i++) { let v = 0.5 + (out[i] - 0.5) * c; if (H.invert) v = 1 - v; out[i] = clamp01(v); }
  if (H.soften > 0) return blur(out, w, h, H.soften / 10 * s, wrap);
  return out;
}
// Sobel normals from height; OpenGL = green up (Blender, Unity, Godot, glTF), DirectX = green down (Unreal)
function normalMap(height, w, h, N, wrap) {
  const out = new Float32Array(w * h * 3), k = N.strength / 100 * 8 * (Math.max(w, h) / 512), dx = N.directx ? -1 : 1;
  const at = (x, y) => {
    if (wrap) { x = (x + w) % w; y = (y + h) % h; } else { x = x < 0 ? 0 : x >= w ? w - 1 : x; y = y < 0 ? 0 : y >= h ? h - 1 : y; }
    return height[y * w + x];
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const gx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1)) / 8;
    const gy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1)) / 8;
    let nx = -gx * k, ny = gy * k * dx, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const o = (y * w + x) * 3; out[o] = nx * 0.5 + 0.5; out[o + 1] = ny * 0.5 + 0.5; out[o + 2] = nz * 0.5 + 0.5;
  }
  return out;
}
function roughnessMap(albedo, height, w, h, R) {
  const n = w * h, L = luma(albedo, n), m = mean(L), c = R.contrast / 100 * 2, hm = R.fromHeight / 100, out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let d = (m - L[i]) * c + (0.5 - height[i]) * hm;   // darker / lower = rougher (dust and grit sit in the cavities)
    if (R.invert) d = -d;
    out[i] = clamp01(R.level / 100 + d);
  }
  return out;
}
function metallicMap(albedo, w, h, M) {
  const n = w * h, out = new Float32Array(n);
  if (M.mode === "Off") return out;
  if (M.mode === "Flat") return out.fill(M.level / 100);
  const t = M.threshold / 100, soft = 0.06;
  for (let i = 0; i < n; i++) {
    const r = albedo[i * 3], g = albedo[i * 3 + 1], b = albedo[i * 3 + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx > 0 ? (mx - mn) / mx : 0;
    const v = M.mode === "Bright areas" ? lum(r, g, b) : M.mode === "Grey areas" ? mx * (1 - sat) : sat;   // Bright = polished metal on dark, Grey = bare steel in paint, Colourful = gold / copper
    out[i] = (M.level / 100) * clamp01((v - t) / soft + 0.5);
  }
  return out;
}
// AO from height: how far each point sits below its neighbourhood, at a small and a wide radius
function aoMap(height, w, h, A, wrap) {
  const n = w * h, out = new Float32Array(n), s = Math.max(w, h) / 512 * A.radius / 10;
  const a = blur(height, w, h, 3 * s, wrap), b = blur(height, w, h, 12 * s, wrap), k = A.strength / 100 * 1.6;
  for (let i = 0; i < n; i++) out[i] = clamp01(1 - k * (Math.max(0, a[i] - height[i]) + 0.7 * Math.max(0, b[i] - height[i])));
  return out;
}

// ---------- settings ----------
function defaults() {
  return {
    source: { square: true, tile: 30, delight: 60, bright: 0, sat: 0 },
    height: { fine: 40, medium: 70, large: 60, contrast: 0, soften: 0, invert: false, flat: false },
    normal: { strength: 60, directx: false },
    rough: { level: 75, contrast: 40, fromHeight: 30, invert: false },
    metal: { mode: "Off", level: 100, threshold: 50 },
    ao: { radius: 10, strength: 60 }
  };
}
// starting points: only the differences from defaults()
const LOOKS = [
  ["Stone", {}],
  ["Brick", { height: { fine: 30, medium: 60, large: 90, contrast: 15 }, normal: { strength: 70 }, rough: { level: 82 }, ao: { radius: 14, strength: 75 } }],
  ["Concrete", { height: { fine: 70, medium: 40, large: 20 }, normal: { strength: 40 }, rough: { level: 85, contrast: 25 }, ao: { strength: 40 } }],
  ["Plaster", { height: { fine: 30, medium: 50, large: 40, soften: 10 }, normal: { strength: 30 }, rough: { level: 88, contrast: 15 }, ao: { strength: 35 } }],
  ["Wood", { source: { delight: 40 }, height: { fine: 60, medium: 40, large: 15 }, normal: { strength: 35 }, rough: { level: 62, contrast: 35 }, ao: { strength: 35 } }],
  ["Bark", { height: { fine: 40, medium: 80, large: 90, contrast: 25 }, normal: { strength: 90 }, rough: { level: 85 }, ao: { radius: 16, strength: 85 } }],
  ["Soil", { height: { fine: 70, medium: 70, large: 40 }, normal: { strength: 55 }, rough: { level: 90, contrast: 20 }, ao: { strength: 55 } }],
  ["Sand", { height: { fine: 85, medium: 30, large: 30, soften: 5 }, normal: { strength: 30 }, rough: { level: 80, contrast: 15 }, ao: { strength: 30 } }],
  ["Fabric", { source: { delight: 50 }, height: { fine: 90, medium: 30, large: 5 }, normal: { strength: 40 }, rough: { level: 92, contrast: 10, fromHeight: 10 }, ao: { radius: 6, strength: 40 } }],
  ["Leather", { height: { fine: 50, medium: 60, large: 20, soften: 8 }, normal: { strength: 45 }, rough: { level: 55, contrast: 30 }, ao: { strength: 45 } }],
  ["Metal plate", { height: { fine: 30, medium: 50, large: 50 }, normal: { strength: 45 }, rough: { level: 40, contrast: 60, fromHeight: 20 }, metal: { mode: "Flat", level: 100, threshold: 35 }, ao: { strength: 50 } }],
  ["Tiles", { height: { fine: 20, medium: 50, large: 100, contrast: 30 }, normal: { strength: 70 }, rough: { level: 35, contrast: 30, fromHeight: 60 }, ao: { radius: 12, strength: 80 } }]
];
function lookSettings(i) {
  const P = defaults(), d = (LOOKS[i] || LOOKS[0])[1];
  for (const k of Object.keys(d)) Object.assign(P[k], d[k]);
  P.look = (LOOKS[i] || LOOKS[0])[0];
  return P;
}

// ---------- the whole pipeline ----------
function make(src, P, size) {
  const S = P.source, wrap = S.tile > 0;
  let img = prepare(src, size || 512, S.square);
  img = delight(img, S.delight, wrap);
  img = tileable(img, S.tile);
  img = colour(img, S.bright, S.sat);
  const { w, h, rgb } = img;
  const height = heightMap(rgb, w, h, P.height, wrap);
  return {
    w, h, albedo: rgb, height,
    normal: normalMap(height, w, h, P.normal, wrap),
    rough: roughnessMap(rgb, height, w, h, P.rough),
    metal: metallicMap(rgb, w, h, P.metal),
    ao: aoMap(height, w, h, P.ao, wrap)
  };
}

// ---------- map -> 8-bit pixels for display / export ----------
const MAPS = [
  { id: "albedo", name: "Albedo", ch: 3 }, { id: "normal", name: "Normal", ch: 3 }, { id: "height", name: "Height", ch: 1 },
  { id: "rough", name: "Roughness", ch: 1 }, { id: "metal", name: "Metallic", ch: 1 }, { id: "ao", name: "AO", ch: 1 }
];
function toRGBA(f, ch, n) {
  const out = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    if (ch === 3) { out[i * 4] = f[i * 3] * 255 + 0.5; out[i * 4 + 1] = f[i * 3 + 1] * 255 + 0.5; out[i * 4 + 2] = f[i * 3 + 2] * 255 + 0.5; }
    else out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = f[i] * 255 + 0.5;
    out[i * 4 + 3] = 255;
  }
  return out;
}

module.exports = { make, prepare, blur, delight, tileable, colour, heightMap, normalMap, roughnessMap, metallicMap, aoMap, defaults, lookSettings, LOOKS, MAPS, toRGBA, clamp01, lum };
