"use strict";
// Small pixel helpers shared by the app and the tests (no DOM).
// Resampling weights colour by opacity, so the hidden black behind transparent pixels never darkens an edge.

// box-filter downscale of an RGBA image so its longest side is <= max (returns the same image if already small)
function fit(src, max) {
  const k = Math.max(src.w, src.h) / max;
  if (k <= 1) return src;
  const w = Math.max(1, Math.round(src.w / k)), h = Math.max(1, Math.round(src.h / k)), out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * src.h / h), y1 = Math.max(y0 + 1, Math.floor((y + 1) * src.h / h));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * src.w / w), x1 = Math.max(x0 + 1, Math.floor((x + 1) * src.w / w));
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) {
        const j = (yy * src.w + xx) * 4, t = src.data[j + 3]; r += src.data[j] * t; g += src.data[j + 1] * t; b += src.data[j + 2] * t; a += t; n++;
      }
      const o = (y * w + x) * 4; if (a) { out[o] = r / a; out[o + 1] = g / a; out[o + 2] = b / a; } out[o + 3] = a / n;
    }
  }
  return { w, h, c: 4, data: out };
}
// bilinear resample to an exact size (used for print size)
function resize(src, w, h) {
  if (w === src.w && h === src.h) return src;
  if (w < src.w && h < src.h) { const f = fit(src, Math.max(w, h)); if (f.w === w && f.h === h) return f; }
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(src.h - 1, Math.max(0, (y + 0.5) * src.h / h - 0.5)), y0 = Math.floor(fy), y1 = Math.min(src.h - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(src.w - 1, Math.max(0, (x + 0.5) * src.w / w - 0.5)), x0 = Math.floor(fx), x1 = Math.min(src.w - 1, x0 + 1), tx = fx - x0;
      const o = (y * w + x) * 4, i = (y0 * src.w + x0) * 4 + 3, j = (y0 * src.w + x1) * 4 + 3, k = (y1 * src.w + x0) * 4 + 3, l = (y1 * src.w + x1) * 4 + 3;
      if ((src.data[i] & src.data[j] & src.data[k] & src.data[l]) !== 255) {   // an edge with transparency
        const wi = (1 - tx) * (1 - ty) * src.data[i], wj = tx * (1 - ty) * src.data[j], wk = (1 - tx) * ty * src.data[k], wl = tx * ty * src.data[l], sum = wi + wj + wk + wl;
        if (sum) for (let c = 3; c > 0; c--) out[o + 3 - c] = Math.round((src.data[i - c] * wi + src.data[j - c] * wj + src.data[k - c] * wk + src.data[l - c] * wl) / sum);
        out[o + 3] = Math.round(sum); continue;
      }
      for (let c = 0; c < 4; c++) {
        const a = src.data[(y0 * src.w + x0) * 4 + c], b = src.data[(y0 * src.w + x1) * 4 + c];
        const d = src.data[(y1 * src.w + x0) * 4 + c], e = src.data[(y1 * src.w + x1) * 4 + c];
        out[o + c] = Math.round((a + (b - a) * tx) * (1 - ty) + (d + (e - d) * tx) * ty);
      }
    }
  }
  return { w, h, c: 4, data: out };
}
// Mix: 100 = full effect, 0 = original (original composited on white)
function mix(rgb, src, amount) {
  if (amount >= 100) return rgb;
  const t = Math.max(0, amount) / 100, n = src.w * src.h, out = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = src.data[i * 4 + 3] / 255;
    for (let c = 0; c < 3; c++) {
      const o = src.data[i * 4 + c] * a + 255 * (1 - a);
      out[i * 3 + c] = Math.round(o + (rgb[i * 3 + c] - o) * t);
    }
  }
  return out;
}
function rgbToRgba(rgb, w, h) {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let i = 0, n = w * h; i < n; i++) { out[i * 4] = rgb[i * 3]; out[i * 4 + 1] = rgb[i * 3 + 1]; out[i * 4 + 2] = rgb[i * 3 + 2]; out[i * 4 + 3] = 255; }
  return out;
}
// does the picture have see-through parts?
function clear(img) { const d = img.data; for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true; return false; }
// a result made on white, with the transparency of `img` put back. Half-clear edges lose the white that was mixed in.
function cutOut(rgb, img) {
  const n = img.w * img.h, out = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    const a = img.data[i * 4 + 3]; if (!a) continue;
    for (let c = 0; c < 3; c++) out[i * 4 + c] = a === 255 ? rgb[i * 3 + c] : 255 - (255 - rgb[i * 3 + c]) * 255 / a;
    out[i * 4 + 3] = a;
  }
  return out;
}
module.exports = { fit, resize, mix, rgbToRgba, clear, cutOut };
