"use strict";
// Material Lab (ML-14) engine: one photo -> tileable PBR maps (albedo, height, normal, roughness, metallic, AO).
// Pure JS, no DOM: the app, batch mode and the tests all call make(src, P).
// 2.0 adds glare removal, colour evening, break-up of repeats, curvature. Images in: { w, h, data: RGBA Uint8 }. Maps out: Float32Array 0..1 per pixel (albedo / normal are 3 per pixel).

const Surface = require("./surface.js"), Straighten = require("./straighten.js"), Noise = require("./noise.js");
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
// 2.0: pull down shiny hotspots (specular glare) towards the local brightness, so the colour map has no baked shine
function highlights(img, amount, wrap) {
  if (amount <= 0) return img;
  const { w, h, rgb } = img, n = w * h, L = luma(rgb, n), r = Math.max(w, h) / 16, t = amount / 100, out = Float32Array.from(rgb);
  const first = blur(L, w, h, r, wrap), clipped = new Float32Array(n);
  for (let i = 0; i < n; i++) clipped[i] = Math.min(L[i], first[i]);   // the surroundings without the hotspots themselves
  const low = blur(clipped, w, h, r, wrap);
  for (let i = 0; i < n; i++) {
    const cap = low[i] * (1.25 - 0.2 * t) + 0.02;   // anything brighter than this above its surroundings is glare
    if (L[i] <= cap) continue;
    const target = cap + (L[i] - cap) * (1 - t) * 0.35, g = target / L[i];
    for (let c = 0; c < 3; c++) { const v = rgb[i * 3 + c], grey = L[i]; out[i * 3 + c] = clamp01((grey + (v - grey) * (1 - 0.5 * t)) * g); }   // glare is also desaturated: bring the colour back towards the base
  }
  return { w, h, rgb: out };
}
// 2.0: even out colour: remove large colour blotches (each channel's large-scale drift from the average), keeping the detail
function evenColour(img, amount, wrap) {
  if (amount <= 0) return img;
  const { w, h, rgb } = img, n = w * h, t = amount / 100, out = new Float32Array(rgb.length);
  for (let c = 0; c < 3; c++) {
    const ch = channel(rgb, n, c), low = blur(ch, w, h, Math.max(w, h) / 6, wrap), m = mean(ch);
    for (let i = 0; i < n; i++) out[i * 3 + c] = clamp01(ch[i] + (m - low[i]) * t);
  }
  return { w, h, rgb: out };
}
// 2.0: break up repeats: mix in a shifted copy of the (already tileable) texture through a soft random mask, so
// big recognisable features stop lining up in a grid. Both the copy and the mask wrap, so the result still tiles.
// The mask is the same at every size (2.2), so an export breaks up in the same places as the preview.
function breakRepeats(img, amount, seed, wrap) {
  if (amount <= 0) return img;
  const { w, h, rgb } = img, n = w * h, t = amount / 100, mk = normalise(Noise.smooth(w, h, 6, 2, seed)), out = new Float32Array(rgb.length);
  const ox = Math.round(w * 0.381), oy = Math.round(h * 0.618), soft = 0.18, edge = 1 - 0.5 * t;   // more amount = more of the copy shows
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, j = ((y + oy) % h) * w + ((x + ox) % w), k = clamp01((mk[i] - edge) / soft + 0.5), sk = k * k * (3 - 2 * k);
    for (let c = 0; c < 3; c++) out[i * 3 + c] = rgb[i * 3 + c] * (1 - sk) + rgb[j * 3 + c] * sk;
  }
  return { w, h, rgb: out };
}
// how visible the wrap seam is: mean step across the wrap edges / mean step between neighbours inside (1 = invisible)
function seamScore(img) {
  const { w, h, rgb } = img; let seam = 0, inner = 0, ns = 0, ni = 0;
  const d = (a, b) => Math.abs(rgb[a * 3] - rgb[b * 3]) + Math.abs(rgb[a * 3 + 1] - rgb[b * 3 + 1]) + Math.abs(rgb[a * 3 + 2] - rgb[b * 3 + 2]);
  for (let y = 0; y < h; y++) { seam += d(y * w + w - 1, y * w); ns++; for (let x = 0; x < w - 1; x++) { inner += d(y * w + x, y * w + x + 1); ni++; } }
  for (let x = 0; x < w; x++) { seam += d((h - 1) * w + x, x); ns++; for (let y = 0; y < h - 1; y++) { inner += d(y * w + x, (y + 1) * w + x); ni++; } }
  return (seam / ns) / Math.max(1e-6, inner / ni);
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

// 2.2: colour grading of the colour map
function grade(img, C) {
  const tint = Surface.rgb(C.tint || "#FFFFFF"), t = (C.tintAmount || 0) / 100, v = (C.vary || 0) / 100;
  if (!C.hue && !C.warmth && !C.contrast && !t && !v) return img;
  const { w, h, rgb } = img, n = w * h, out = new Float32Array(rgb.length), a = C.hue * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a), wm = C.warmth / 100 * 0.2, k = Math.pow(2, C.contrast / 60);
  const M = [0.213 + cs * 0.787 - sn * 0.213, 0.715 - cs * 0.715 - sn * 0.715, 0.072 - cs * 0.072 + sn * 0.928, 0.213 - cs * 0.213 + sn * 0.143, 0.715 + cs * 0.285 + sn * 0.14, 0.072 - cs * 0.072 - sn * 0.283, 0.213 - cs * 0.213 - sn * 0.787, 0.715 - cs * 0.715 + sn * 0.715, 0.072 + cs * 0.928 + sn * 0.072];
  const mid = mean(luma(rgb, n)), f = v ? Noise.smooth(w, h, 4, 4, C.seed || 1) : null, tl = Math.max(0.05, lum(...tint));
  for (let i = 0; i < n; i++) {
    const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2]; let q = [M[0] * r + M[1] * g + M[2] * b, M[3] * r + M[4] * g + M[5] * b, M[6] * r + M[7] * g + M[8] * b];
    q[0] *= 1 + wm; q[2] *= 1 - wm; if (t) { const l = lum(q[0], q[1], q[2]); q = q.map((x, c) => x + (l * tint[c] / tl - x) * t); }
    const d = f ? 1 + (f[i] - 0.5) * 1.6 * v : 1; for (let c = 0; c < 3; c++) out[i * 3 + c] = clamp01((mid + (q[c] - mid) * k) * d);
  }
  return { w, h, rgb: out };
}
// 2.2: levels: the input range lo..hi fills outLo..outHi, mid moves the middle
function levels(f, lo, hi, mid, outLo, outHi) {
  if (!lo && hi === 100 && !mid && !outLo && outHi === 100) return f;
  const a = Math.min(lo, hi - 1) / 100, b = Math.max(hi, lo + 1) / 100, g = Math.pow(2, -mid / 50), p = outLo / 100, q = outHi / 100;
  return Float32Array.from(f, (v) => p + (q - p) * Math.pow(clamp01((v - a) / (b - a)), g));
}
// 2.2: parts that glow (0..1 mask) and parts that are cut out (1 = solid)
function pickMask(X, rgb, height, w, h, cut) {
  const n = w * h, out = new Float32Array(n).fill(cut ? 1 : 0), t = X.threshold / 100, soft = 0.01 + X.soft / 100 * 0.4, key = Surface.rgb(X.key || "#FFFFFF"); if (X.mode === "Off") return out;
  // bright and dark are measured against this photo's own range, so the threshold works on dim photos too
  const hist = new Uint32Array(256); for (let i = 0; i < n; i++) hist[Math.min(255, lum(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]) * 255 | 0)]++;
  const at = (q) => { let c = 0, i = 0; while (i < 255 && (c += hist[i]) < q * n) i++; return i / 255; }, lo = at(0.01), span = Math.max(0.02, at(0.99) - lo);
  for (let i = 0; i < n; i++) {
    const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2], l = clamp01((lum(r, g, b) - lo) / span), v = X.mode === "Bright areas" ? l : X.mode === "Dark areas" ? 1 - l : X.mode === "Low areas" ? 1 - height[i] : X.mode === "High areas" ? height[i] : 1 - Math.hypot(r - key[0], g - key[1], b - key[2]) / 1.2;
    const k = clamp01((v - t) / soft + 0.5); out[i] = cut ? 1 - k : k;
  }
  return out;
}

// ---------- maps ----------
// AI depth (see depth.js) resampled to the map size as a grey image, so it can go through the same tiling steps as the photo
function depthImage(depth, w, h) {
  const out = new Float32Array(w * h * 3), dw = depth.w, dh = depth.h, d = depth.data;
  for (let y = 0; y < h; y++) {
    const fy = Math.min(dh - 1, Math.max(0, (y + 0.5) * dh / h - 0.5)), ay = Math.floor(fy), by = Math.min(dh - 1, ay + 1), ty = fy - ay;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(dw - 1, Math.max(0, (x + 0.5) * dw / w - 0.5)), ax = Math.floor(fx), bx = Math.min(dw - 1, ax + 1), tx = fx - ax, i = (y * w + x) * 3;
      out[i] = out[i + 1] = out[i + 2] = (d[ay * dw + ax] * (1 - tx) + d[ay * dw + bx] * tx) * (1 - ty) + (d[by * dw + ax] * (1 - tx) + d[by * dw + bx] * tx) * ty;
    }
  }
  return { w, h, rgb: out };
}
const unit = (f) => { const m = mean(f); let v = 0; for (let i = 0; i < f.length; i++) v += (f[i] - m) ** 2; const k = 1 / (Math.sqrt(v / f.length) || 1); return f.map((x) => (x - m) * k); };
// The model also "sees" a big smooth bowl or slope on a flat surface photo, far larger than the real relief. Taking the wide
// average away at three sizes leaves the stones, bricks and cracks. (Measured on scans: match with the true height 0.01 -> 0.2.)
function depthRelief(D, w, h) {
  const s = Math.max(w, h) / 512, out = new Float32Array(w * h);
  for (const r of [12, 24, 48]) { const low = blur(D, w, h, r * s, false), u = unit(D.map((v, i) => v - low[i])); for (let i = 0; i < out.length; i++) out[i] += u[i]; }
  return unit(out);
}
// Are the light parts of this photo its high parts (1) or its low parts (-1)? The depth map tells us, so light mortar no longer
// comes out raised. Always worked out at one small size, so the preview and a 4K export can never disagree.
function detailSign(src, square, depth) {
  const { w, h, rgb } = prepare(src, 256, square), n = w * h, L = luma(rgb, n), D = channel(depthImage(depth, w, h).rgb, n, 0);
  const low = blur(L, w, h, 5, false), wide = blur(D, w, h, 6, false); let a = 0, b = 0, c = 0;
  for (let i = 0; i < n; i++) { const p = L[i] - low[i], q = D[i] - wide[i]; a += p * q; b += p * p; c += q * q; }
  return a / Math.sqrt(b * c || 1) < -0.05 ? -1 : 1;
}
// With AI depth the model gives the shapes (Large shapes) and the photo's brightness adds the fine and medium detail it is too coarse to see
function depthHeight(L, b1, b2, depth, w, h, H, wrap) {
  const n = w * h, s = Math.max(w, h) / 512, f = H.fine / 100, m = H.medium / 100, l = H.large / 100, sign = depth.sign * (H.invert ? -1 : 1);
  const relief = depth.map, detail = new Float32Array(n), out = new Float32Array(n);
  for (let i = 0; i < n; i++) detail[i] = f * (L[i] - b1[i]) * 2 + m * (b1[i] - b2[i]) * 1.5;
  const u = unit(detail), k = sign * 0.6 * Math.min(1, f + m);
  for (let i = 0; i < n; i++) out[i] = l * relief[i] + k * u[i];
  normalise(out);
  const c = Math.pow(2, H.contrast / 50);
  for (let i = 0; i < n; i++) out[i] = clamp01(0.5 + (out[i] - 0.5) * c);
  return H.soften > 0 ? blur(out, w, h, H.soften / 10 * s, wrap) : out;
}
function heightMap(albedo, w, h, H, wrap, depth) {
  const n = w * h, L = luma(albedo, n), s = Math.max(w, h) / 512;
  const b1 = blur(L, w, h, 2 * s, wrap), b2 = blur(L, w, h, 10 * s, wrap);
  if (depth) return depthHeight(L, b1, b2, depth, w, h, H, wrap);
  const b3 = blur(L, w, h, 48 * s, wrap), b4 = blur(L, w, h, Math.max(w, h) / 4, wrap);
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

// 2.0: curvature from height: convex edges light, cavities dark, flat = 50% grey (for edge wear / dirt masks in Substance, Blender, Unreal)
function curvatureMap(height, w, h, C, wrap) {
  const n = w * h, s = Math.max(w, h) / 512 * C.radius / 10, a = blur(height, w, h, 1.5 * s, wrap), b = blur(height, w, h, 6 * s, wrap), k = C.strength / 100 * 6, out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = clamp01(0.5 + k * ((height[i] - a[i]) + 0.6 * (a[i] - b[i])));
  return out;
}

// ---------- settings ----------
function defaults() {
  return {
    straight: Straighten.defaults(),
    source: { square: true, tile: 30, delight: 60, glare: 30, even: 0, mix: 0, seed: 1, bright: 0, sat: 0 },
    colour: { hue: 0, warmth: 0, contrast: 0, tint: "#C08040", tintAmount: 0, vary: 0, aoBake: 0, seed: 1 },
    height: { from: "Brightness", fine: 40, medium: 70, large: 60, contrast: 0, soften: 0, invert: false, flat: false, low: 0, high: 100, mid: 0 },
    normal: { strength: 60, grain: 0, flipX: false, directx: false },
    rough: { level: 75, contrast: 40, fromHeight: 30, vary: 0, low: 0, high: 100, invert: false },
    metal: { mode: "Off", level: 100, threshold: 50 },
    ao: { radius: 10, strength: 60 },
    curv: { radius: 10, strength: 60 },
    ...Surface.defaults(),
    emit: { mode: "Off", threshold: 70, soft: 20, key: "#FF6020", colour: "#FF7A30", strength: 100 },
    cut: { mode: "Off", threshold: 60, soft: 5, key: "#00FF00" }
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
// depth: { w, h, data } from depth.js for the same crop; only needed (and only used) when P.height.from is "AI depth"
const usesDepth = (P) => P.height.from === "AI depth";
function make(src, given, size, depth) {
  const P = Object.assign(defaults(), given), S = P.source, wrap = S.tile > 0;
  if (usesDepth(P) && !depth) throw new Error("AI depth is not ready for this photo");
  let img = prepare(src, size || 512, S.square);
  img = delight(img, S.delight, wrap);
  img = highlights(img, S.glare || 0, wrap);
  img = evenColour(img, S.even || 0, wrap);
  img = tileable(img, S.tile);
  if (wrap) img = breakRepeats(img, S.mix || 0, S.seed || 1, true);
  img = colour(img, S.bright, S.sat);
  const { w, h } = img, G = P.colour, n = w * h;
  let D = null;
  if (usesDepth(P)) {   // same tiling and repeat mask as the photo, so relief and colour stay lined up
    // the relief comes out first: tiling the raw depth would fold the model's big false slope into a visible line
    const relief = depthRelief(channel(depthImage(depth, w, h).rgb, w * h, 0), w, h);
    const grey = new Float32Array(w * h * 3); for (let i = 0; i < w * h; i++) grey[i * 3] = grey[i * 3 + 1] = grey[i * 3 + 2] = relief[i];
    D = tileable({ w, h, rgb: grey }, S.tile);
    if (wrap) D = breakRepeats(D, S.mix || 0, S.seed || 1, true);
    D = { map: channel(D.rgb, w * h, 0), sign: detailSign(src, S.square, depth) };
  }
  let height = heightMap(img.rgb, w, h, P.height, wrap, D);
  height = levels(height, P.height.low || 0, P.height.high == null ? 100 : P.height.high, P.height.mid || 0, 0, 100);
  const m = { w, h, albedo: img.rgb, height, rough: roughnessMap(img.rgb, height, w, h, P.rough), metal: metallicMap(img.rgb, w, h, P.metal) };
  const emit = pickMask(P.emit, img.rgb, height, w, h, false), cut = pickMask(P.cut, img.rgb, height, w, h, true);
  if (P.rough.vary) { const f = Noise.smooth(w, h, 5, 5, 11), k = P.rough.vary / 100 * 1.4; for (let i = 0; i < n; i++) m.rough[i] = clamp01(m.rough[i] + (f[i] - 0.5) * k); }
  m.rough = levels(m.rough, 0, 100, 0, P.rough.low || 0, P.rough.high == null ? 100 : P.rough.high);
  m.albedo = grade(img, G).rgb;
  let masks = null;
  if (Surface.active(P)) { if (m.albedo === img.rgb) m.albedo = Float32Array.from(img.rgb); masks = Surface.apply(m, P, wrap, blur); }
  let bumps = m.height;
  if (P.normal.grain) { const f = Noise.smooth(w, h, 128, 2, 5), k = P.normal.grain / 100 * 0.12; bumps = Float32Array.from(m.height, (v, i) => v + (f[i] - 0.5) * k); }
  const normal = normalMap(bumps, w, h, P.normal, wrap), ao = aoMap(m.height, w, h, P.ao, wrap), ec = Surface.rgb(P.emit.colour), es = P.emit.strength / 100, e3 = new Float32Array(n * 3), k3 = new Float32Array(n * 3);
  if (P.normal.flipX) for (let i = 0; i < n; i++) normal[i * 3] = 1 - normal[i * 3];
  if (G.aoBake) { const t = G.aoBake / 100, A = Float32Array.from(m.albedo); for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) A[i * 3 + c] *= 1 - t * (1 - ao[i]); m.albedo = A; }
  for (let i = 0; i < n; i++) { const e = emit[i] * es * (masks ? (1 - masks.growth[i]) * (1 - masks.dirt[i]) : 1); for (let c = 0; c < 3; c++) e3[i * 3 + c] = e * ec[c]; if (masks) { k3[i * 3] = masks.wear[i]; k3[i * 3 + 1] = masks.dirt[i]; k3[i * 3 + 2] = Math.max(masks.growth[i], masks.wet[i]); } }
  return Object.assign(m, { normal, ao, curv: curvatureMap(m.height, w, h, P.curv, wrap), emit: e3, cut, masks: k3 });
}

// ---------- map -> 8-bit pixels for display / export ----------
const MAPS = [
  { id: "albedo", name: "Albedo", ch: 3 }, { id: "normal", name: "Normal", ch: 3 }, { id: "height", name: "Height", ch: 1 },
  { id: "rough", name: "Roughness", ch: 1 }, { id: "metal", name: "Metallic", ch: 1 }, { id: "ao", name: "AO", ch: 1 },
  { id: "curv", name: "Curvature", ch: 1 }, { id: "emit", name: "Glow", ch: 3 }, { id: "cut", name: "Cut-out", ch: 1 }, { id: "masks", name: "Wear masks", ch: 3 }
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

module.exports = { make, usesDepth, normalise, prepare, blur, delight, tileable, colour, heightMap, normalMap, roughnessMap, metallicMap, aoMap, curvatureMap, highlights, evenColour, breakRepeats, grade, levels, seamScore, defaults, lookSettings, LOOKS, MAPS, toRGBA, clamp01, lum };
