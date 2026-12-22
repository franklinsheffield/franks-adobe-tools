"use strict";
// Random patterns that wrap at the edges and look the same at every size, so the preview and a 4K export match. Pure JS.
function hash(x, y, s) { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1442695041); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
const ss = (t) => t * t * (3 - 2 * t);
// smooth noise 0..1; `cells` blobs across the longer side, `octaves` layers of finer detail
function smooth(w, h, cells, octaves, seed) {
  const out = new Float32Array(w * h), long = Math.max(w, h); let amp = 1, sum = 0;
  for (let o = 0; o < octaves; o++) {
    const nx = Math.max(1, Math.round(cells * w / long)) << o, ny = Math.max(1, Math.round(cells * h / long)) << o; sum += amp;
    for (let y = 0; y < h; y++) {
      const fy = (y + 0.5) / h * ny, y0 = Math.floor(fy), ty = ss(fy - y0), y1 = (y0 + 1) % ny;
      for (let x = 0; x < w; x++) {
        const fx = (x + 0.5) / w * nx, x0 = Math.floor(fx), tx = ss(fx - x0), x1 = (x0 + 1) % nx, S = seed * 31 + o;
        const a = hash(x0, y0, S), b = hash(x1, y0, S), c = hash(x0, y1, S), d = hash(x1, y1, S);
        out[y * w + x] += amp * ((a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty);
      }
    }
    amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum;
  return out;
}
// 1 on the borders between random cells, falling to 0 `width` (share of a cell) away: a crack pattern
function cells(w, h, count, width, seed) {
  const out = new Float32Array(w * h), long = Math.max(w, h), nx = Math.max(2, Math.round(count * w / long)), ny = Math.max(2, Math.round(count * h / long)), warp = smooth(w, h, count * 2, 3, seed + 9), warp2 = smooth(w, h, count * 2, 3, seed + 19);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, px = (x + 0.5) / w * nx + (warp[i] - 0.5) * 0.9, py = (y + 0.5) / h * ny + (warp2[i] - 0.5) * 0.9, cx = Math.floor(px), cy = Math.floor(py); let a = 9, b = 9;
    for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { const gx = (((cx + k) % nx) + nx) % nx, gy = (((cy + j) % ny) + ny) % ny, dx = cx + k + hash(gx, gy, seed) - px, dy = cy + j + hash(gx, gy, seed + 77) - py, d = Math.sqrt(dx * dx + dy * dy); if (d < a) { b = a; a = d; } else if (d < b) b = d; }
    out[i] = Math.max(0, 1 - (b - a) / width);
  }
  return out;
}
// thin straight lines in random directions, wrapped
function scratches(w, h, count, length, spread, seed) {
  const out = new Float32Array(w * h), long = Math.max(w, h), thick = Math.max(0.6, long / 1100);
  for (let n = 0; n < count; n++) {
    const r = (k) => hash(n, k, seed), ang = (r(1) - 0.5) * Math.PI * spread + 0.6, L = length * long * (0.3 + 0.7 * r(2)), x0 = r(3) * w, y0 = r(4) * h, dx = Math.cos(ang), dy = Math.sin(ang), deep = 0.35 + 0.65 * r(5), steps = Math.ceil(L), bend = (r(6) - 0.5) * 0.25;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps, off = bend * L * t * t, px = x0 + dx * s - dy * off, py = y0 + dy * s + dx * off, a = deep * Math.sin(Math.PI * t), R = Math.ceil(thick);
      for (let j = -R; j <= R; j++) for (let k = -R; k <= R; k++) { const X = Math.floor(px) + k, Y = Math.floor(py) + j, d = Math.abs((X + 0.5 - px) * dy - (Y + 0.5 - py) * dx), v = a * Math.max(0, 1 - d / thick); if (v > 0) { const i = (((Y % h) + h) % h) * w + (((X % w) + w) % w); if (v > out[i]) out[i] = v; } }
    }
  }
  return out;
}
module.exports = { smooth, cells, scratches, hash };
