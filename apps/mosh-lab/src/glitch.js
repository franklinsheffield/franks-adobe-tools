"use strict";
// Mosh Lab 2.3 effects that work on the finished picture, and layer blending. Pure JS, no DOM.
// Each effect changes frame f ({ w, h, data RGBA }) in place. x = { r: seeded random, t: frames since the layer began,
// i: frame number, mem: this layer's own memory (emptied on a seek), sc: render size / full size }.
// Sizes are shares of the frame, so the small preview and the full export look the same.
const lumAt = (d, i) => d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
const cl = (v) => (v < 0 ? 0 : v > 255 ? 255 : v), lim = (v, a, b) => (v < a ? a : v > b ? b : v);

function hueMatrix(deg) {
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), L = [0.213, 0.715, 0.072];
  return [L[0] + c * (1 - L[0]) - s * L[0], L[1] - c * L[1] - s * L[1], L[2] - c * L[2] + s * (1 - L[2]),
    L[0] - c * L[0] + s * 0.143, L[1] + c * (1 - L[1]) + s * 0.14, L[2] - c * L[2] - s * 0.283,
    L[0] - c * L[0] - s * (1 - L[0]), L[1] - c * L[1] + s * L[1], L[2] + c * (1 - L[2]) + s * L[2]];
}
const FX = {
  // earlier pictures stay on screen and fade
  echo(f, P, x) {
    const d = f.data, n = d.length, dark = P.trails === "dark", mix = P.trails === "mix", k = P.decay; let m = x.mem.buf;
    if (!m) { m = x.mem.buf = new Uint16Array(n); for (let i = 0; i < n; i++) m[i] = d[i] * 256; }
    for (let i = 0; i < n; i++) {
      if ((i & 3) === 3) continue;
      const v = d[i] * 256, o = mix ? m[i] * k + v * (1 - k) : dark ? 65280 - Math.max(65280 - v, (65280 - m[i]) * k) : Math.max(v, m[i] * k);
      m[i] = o; d[i] += (o / 256 - d[i]) * P.amount;
    }
  },
  // the picture sticks for a few frames, then jumps on
  stutter(f, P, x) {
    const hold = Math.max(2, Math.round(P.hold)), m = x.mem;
    if (m.left > 0) { m.left--; f.data.set(m.pic); return; }
    if (x.r() < P.amount) { m.pic = new Uint8Array(f.data); m.left = hold - 1; }
  },
  split(f, P) {
    const { w, h, data: d } = f, s = new Uint8Array(d), a = P.angle * Math.PI / 180, dx = Math.round(Math.cos(a) * P.amount * w * 0.08), dy = Math.round(Math.sin(a) * P.amount * w * 0.08);
    for (let y = 0; y < h; y++) for (let q = 0; q < w; q++) {
      const i = (y * w + q) * 4;
      d[i] = s[(lim(y - dy, 0, h - 1) * w + lim(q - dx, 0, w - 1)) * 4]; d[i + 2] = s[(lim(y + dy, 0, h - 1) * w + lim(q + dx, 0, w - 1)) * 4 + 2];
    }
  },
  // the last result is zoomed and turned behind the new picture, over and over
  tunnel(f, P, x) {
    const { w, h, data: d } = f, p = x.mem.last;
    if (p) {
      const z = 1 / (1 + P.zoom), a = P.turn * Math.PI / 180, c = Math.cos(a) * z, s = Math.sin(a) * z, cx = (w - 1) / 2, cy = (h - 1) / 2, k = P.amount, H = P.hue ? hueMatrix(P.hue) : null;
      for (let y = 0; y < h; y++) for (let q = 0; q < w; q++) {
        const sx = cx + (q - cx) * c + (y - cy) * s, sy = cy - (q - cx) * s + (y - cy) * c; if (sx < 0 || sy < 0 || sx > w - 1 || sy > h - 1) continue;
        const x0 = sx | 0, y0 = sy | 0, tx = sx - x0, ty = sy - y0, A = (y0 * w + x0) * 4, B = x0 < w - 1 ? A + 4 : A, C = y0 < h - 1 ? A + w * 4 : A, D = C + B - A, i = (y * w + q) * 4;
        let R = (p[A] * (1 - tx) + p[B] * tx) * (1 - ty) + (p[C] * (1 - tx) + p[D] * tx) * ty, G = (p[A + 1] * (1 - tx) + p[B + 1] * tx) * (1 - ty) + (p[C + 1] * (1 - tx) + p[D + 1] * tx) * ty, U = (p[A + 2] * (1 - tx) + p[B + 2] * tx) * (1 - ty) + (p[C + 2] * (1 - tx) + p[D + 2] * tx) * ty;
        if (H) { const r = R, g = G, b = U; R = cl(H[0] * r + H[1] * g + H[2] * b); G = cl(H[3] * r + H[4] * g + H[5] * b); U = cl(H[6] * r + H[7] * g + H[8] * b); }
        d[i] += (R - d[i]) * k; d[i + 1] += (G - d[i + 1]) * k; d[i + 2] += (U - d[i + 2]) * k;
      }
    }
    x.mem.last = new Uint8Array(d);
  },
  mirror(f, P) {
    const { w, h, data: d } = f, s = new Uint8Array(d), m = P.shape, cx = (w - 1) / 2, cy = (h - 1) / 2, wedge = Math.PI / Math.round(P.sides), turn = P.angle * Math.PI / 180;
    for (let y = 0; y < h; y++) for (let q = 0; q < w; q++) {
      let sx = q, sy = y;
      if (m === "left" || m === "four") sx = Math.min(q, w - 1 - q); else if (m === "right") sx = Math.max(q, w - 1 - q);
      if (m === "top" || m === "four") sy = Math.min(y, h - 1 - y); else if (m === "bottom") sy = Math.max(y, h - 1 - y);
      if (m === "kaleido") {
        const dx = q - cx, dy = y - cy, r = Math.hypot(dx, dy); let a = Math.atan2(dy, dx) + Math.PI * 2; a %= wedge * 2; if (a > wedge) a = wedge * 2 - a; a += turn;
        sx = Math.abs(Math.round(cx + Math.cos(a) * r)); sy = Math.abs(Math.round(cy + Math.sin(a) * r)); sx = sx >= w ? 2 * w - 2 - sx : sx; sy = sy >= h ? 2 * h - 2 - sy : sy; sx = lim(sx, 0, w - 1); sy = lim(sy, 0, h - 1);
      }
      const i = (y * w + q) * 4, j = (sy * w + sx) * 4; d[i] = s[j]; d[i + 1] = s[j + 1]; d[i + 2] = s[j + 2];
    }
  },
  // rows (or columns) slide along a moving wave
  bend(f, P, x) {
    const { w, h, data: d } = f, s = new Uint8Array(d), down = P.dir === "down", N = down ? w : h, L = down ? h : w, cell = Math.max(1, Math.round(N / 120));
    let jit = 0;
    for (let l = 0; l < N; l++) {
      if (l % cell === 0) jit = (x.r() - 0.5) * 2;
      const off = Math.round(L * 0.18 * P.amount * (Math.sin(l / N * Math.PI * 2 * P.waves + x.t * 0.12 * P.speed) * (1 - P.rough) + jit * P.rough));
      if (off) for (let p = 0; p < L; p++) { const q = ((p + off) % L + L) % L, i = (down ? p * w + l : l * w + p) * 4, j = (down ? q * w + l : l * w + q) * 4; d[i] = s[j]; d[i + 1] = s[j + 1]; d[i + 2] = s[j + 2]; }
    }
  },
  // big pixels and few colours
  crush(f, P) {
    const { w, h, data: d } = f, B = P.block, n = Math.round(P.levels) - 1, BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    for (let by = 0; by * B < h; by++) for (let bx = 0; bx * B < w; bx++) {
      const x0 = bx * B, y0 = by * B, x1 = Math.min(w, x0 + B), y1 = Math.min(h, y0 + B), c = [0, 0, 0], k = (x1 - x0) * (y1 - y0), dz = P.dither ? (BAYER[(by & 3) * 4 + (bx & 3)] + 0.5) / 16 - 0.5 : 0;
      for (let y = y0; y < y1; y++) for (let q = x0; q < x1; q++) { const i = (y * w + q) * 4; c[0] += d[i]; c[1] += d[i + 1]; c[2] += d[i + 2]; }
      for (let j = 0; j < 3; j++) c[j] = Math.round(lim(Math.round(c[j] / k / 255 * n + dz), 0, n) / n * 255);
      for (let y = y0; y < y1; y++) for (let q = x0; q < x1; q++) { const i = (y * w + q) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; }
    }
  },
  // every strip of the picture is a little older than the one before. Only the strips still needed are kept in memory
  slit(f, P, x) {
    const { w, h, data: d } = f, n = Math.round(P.depth), across = P.dir !== "down", L = across ? w : h, m = x.mem; if (m.n !== n || m.across !== across) { m.n = n; m.across = across; m.q = Array.from({ length: n }, () => []); }
    for (let k = 1; k < n; k++) {
      const a = Math.floor(k * L / n), b = Math.floor((k + 1) * L / n), q = m.q[k]; let s;
      if (across) { s = new Uint8Array((b - a) * h * 4); for (let y = 0; y < h; y++) s.set(d.subarray((y * w + a) * 4, (y * w + b) * 4), y * (b - a) * 4); } else s = new Uint8Array(d.subarray(a * w * 4, b * w * 4));
      q.push(s); if (q.length > k + 1) q.shift(); const old = q[0];
      if (across) for (let y = 0; y < h; y++) d.set(old.subarray(y * (b - a) * 4, (y + 1) * (b - a) * 4), (y * w + a) * 4); else d.set(old, a * w * 4);
    }
  },
  // bright pixels drag a fading streak behind them
  smear(f, P) {
    const { w, h, data: d } = f, way = P.way, down = way === "down" || way === "up", back = way === "left" || way === "up", N = down ? w : h, L = down ? h : w, k = Math.exp(-1 / Math.max(0.5, P.amount * L * 0.35)), lo = P.lo * 255;
    for (let l = 0; l < N; l++) {
      let R = 0, G = 0, B = 0;
      for (let s = 0; s < L; s++) {
        const p = back ? L - 1 - s : s, i = (down ? p * w + l : l * w + p) * 4, v = lumAt(d, i); R *= k; G *= k; B *= k;
        if (v >= lo && v > R * 0.299 + G * 0.587 + B * 0.114) { R = d[i]; G = d[i + 1]; B = d[i + 2]; }
        if (R > d[i]) d[i] = R; if (G > d[i + 1]) d[i + 1] = G; if (B > d[i + 2]) d[i + 2] = B;
      }
    }
  },
  // colours turn around the wheel; solarise flips the bright ones
  acid(f, P, x) {
    const d = f.data, H = hueMatrix(P.hue + x.t * P.cycle), s = P.solar, k = P.amount, T = Float32Array.from({ length: 256 }, (_, v) => v + ((v > 127 ? 255 - v : v) * 2 - v) * s);
    for (let i = 0; i < d.length; i += 4) { const r = T[d[i]], g = T[d[i + 1]], b = T[d[i + 2]]; d[i] = cl(d[i] + (H[0] * r + H[1] * g + H[2] * b - d[i]) * k); d[i + 1] = cl(d[i + 1] + (H[3] * r + H[4] * g + H[5] * b - d[i + 1]) * k); d[i + 2] = cl(d[i + 2] + (H[6] * r + H[7] * g + H[8] * b - d[i + 2]) * k); }
  },
  // TV snow, scan lines and a rolling bright bar
  snow(f, P, x) {
    const { w, h, data: d } = f, c = Math.max(1, Math.round(w / 480)), cols = Math.ceil(w / c), row = new Float32Array(cols), bar = (x.t * 0.011 * P.speed) % 1.3 - 0.15;
    for (let y = 0; y < h; y++) {
      if (y % c === 0) for (let q = 0; q < cols; q++) row[q] = (x.r() - 0.5) * 255 * P.amount;
      const line = 1 - P.lines * 0.65 * (Math.floor(y / h * 120) % 2 === 0 && h >= 120 ? 1 : 0), dy = (y / h - bar) / 0.07, roll = Math.exp(-dy * dy) * P.amount * 60;
      for (let q = 0; q < w; q++) { const i = (y * w + q) * 4, v = row[(q / c) | 0] + roll; d[i] = cl((d[i] + v) * line); d[i + 1] = cl((d[i + 1] + v) * line); d[i + 2] = cl((d[i + 2] + v) * line); }
    }
  }
};

// ---------- layer blending ----------
const BLENDS = {
  normal: { name: "Normal" }, lighten: { name: "Lighten", f: (a, b) => (a > b ? a : b) }, darken: { name: "Darken", f: (a, b) => (a < b ? a : b) },
  screen: { name: "Screen", f: (a, b) => 255 - (255 - a) * (255 - b) / 255 }, add: { name: "Add", f: (a, b) => Math.min(255, a + b) }, multiply: { name: "Multiply", f: (a, b) => a * b / 255 },
  overlay: { name: "Overlay", f: (a, b) => (a < 128 ? 2 * a * b / 255 : 255 - 2 * (255 - a) * (255 - b) / 255) }, difference: { name: "Difference", f: (a, b) => Math.abs(a - b) }, exclusion: { name: "Exclusion", f: (a, b) => a + b - 2 * a * b / 255 },
  subtract: { name: "Subtract", f: (a, b) => Math.max(0, a - b) }
};
// top (changed in place) = under with top blended on it; m = mask 0..1 per pixel or null
function blendLayer(top, under, mode, opacity, m) {
  const o = top.data, u = under.data, f = (BLENDS[mode] || BLENDS.normal).f;
  for (let i = 0, p = 0; p < o.length; i++, p += 4) { const t = (m ? m[i] : 1) * opacity; for (let c = p; c < p + 3; c++) { const a = u[c]; o[c] = a + ((f ? f(a, o[c]) : o[c]) - a) * t; } }
  return top;
}
module.exports = { FX, BLENDS, blendLayer };
