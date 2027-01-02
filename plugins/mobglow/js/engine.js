"use strict";
// Glow 4.0 engine (rework from Frank's reference images, 2026-12-04).
// One glow core plus three stackable modules, so every Style is a preset:
//   Glow      light above an absolute Threshold (Soft / Medium / Hard edge),
//             minus a Highlight Cutoff, spread through six blur sizes and added
//             as light in linear space. Highlight Fade calms the core,
//             Hot Core burns it to white (neon tubes).
//   Shine     Rays (from a centre point), Star (4/6/8 points) or Streak
//             (anamorphic), grown from the brightest lights only.
//   Chromatic colour fringes on the glow: two channels pulled apart along
//             a line or out from the centre, or a full spectrum smear.
//   Glitch    the picture itself is cut into shifted bands, pixel blocks and
//             an RGB split; the glow follows the glitched picture and gets
//             bright flare bars.
// 4.1 (2027-01): real lights outshine white paper (clipped highlights are
// re-expanded), the glow is added hue-true with a ceiling (Keep Detail) so lit
// areas keep their colour and drawing, blur sizes are fractional (no steps when
// Radius moves), stars are drawn as tapered sprites, rays are smooth, and the
// 8-bit result is dithered so dark skies do not band.
// Output: one Screen layer over the untouched original (default) or the glow
// alone on a transparent layer set to Linear Dodge (Add).
const M = require("../core/imgmath.js");
const AIR = require("./air.js");
const { clamp } = M;

// sRGB <-> linear
const TO_LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) { const c = i / 255; TO_LIN[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
function fromSrgb(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
function toSrgb(x) { x = x <= 0 ? 0 : x >= 1 ? 1 : x; return x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055; }
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a || 1e-6), 0, 1); return t * t * (3 - 2 * t); };

// average-downsample a plane by an integer factor
function down(f, w, h, d) {
  const W = Math.max(1, Math.ceil(w / d)), H = Math.max(1, Math.ceil(h / d)), o = new Float32Array(W * H), c = new Float32Array(W * H);
  for (let y = 0; y < h; y++) { const Y = (y / d) | 0; for (let x = 0; x < w; x++) { const j = Y * W + ((x / d) | 0); o[j] += f[y * w + x]; c[j]++; } }
  for (let j = 0; j < o.length; j++) o[j] /= c[j] || 1;
  return { f: o, w: W, h: H };
}
// bilinear upsample back to w x h and add k * value into acc
function upAdd(acc, s, w, h, d, k) {
  const { f, w: W, h: H } = s;
  for (let y = 0; y < h; y++) {
    const fy = clamp((y + 0.5) / d - 0.5, 0, H - 1), y0 = fy | 0, y1 = Math.min(H - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = clamp((x + 0.5) / d - 0.5, 0, W - 1), x0 = fx | 0, x1 = Math.min(W - 1, x0 + 1), tx = fx - x0;
      const a = f[y0 * W + x0] + (f[y0 * W + x1] - f[y0 * W + x0]) * tx, b = f[y1 * W + x0] + (f[y1 * W + x1] - f[y1 * W + x0]) * tx;
      acc[y * w + x] += (a + (b - a) * ty) * k;
    }
  }
}
// box blur with a fractional radius (three passes ~ gaussian), edges held
function softBox(f, w, h, r, passes) {
  const ri = Math.floor(r), fr = r - ri, k = 1 / (2 * r + 1), tmp = new Float32Array(Math.max(w, h));
  const line = (o, st, len) => {
    const at = (i) => f[o + (i < 0 ? 0 : i >= len ? len - 1 : i) * st];
    let acc = 0; for (let i = -ri; i <= ri; i++) acc += at(i);
    for (let i = 0; i < len; i++) { const a = at(i - ri - 1), b = at(i + ri + 1); tmp[i] = (acc + fr * (a + b)) * k; acc += b - at(i - ri); }
    for (let i = 0; i < len; i++) f[o + i * st] = tmp[i];
  };
  for (let p = 0; p < passes; p++) { for (let y = 0; y < h; y++) line(y * w, 1, w); for (let x = 0; x < w; x++) line(x, w, h); }
  return f;
}
// Gaussian-like blur of radius r (3 box passes), done at reduced size for big radii
function blurAdd(acc, plane, w, h, r, k) {
  const rb = r / 1.7;
  let d = 1;
  while (rb / (d * 2) >= 4 && d < 64) d *= 2;
  if (d === 1) { const b = softBox(Float32Array.from(plane), w, h, rb, 3); for (let i = 0; i < acc.length; i++) acc[i] += b[i] * k; return; }
  const s = down(plane, w, h, d);
  softBox(s.f, s.w, s.h, rb / d, 3);
  upAdd(acc, s, w, h, d, k);
}
// bilinear sample, 0 outside
function samp(f, W, H, x, y) {
  if (x < 0 || y < 0 || x > W - 1 || y > H - 1) return 0;
  const x0 = x | 0, y0 = y | 0, x1 = Math.min(W - 1, x0 + 1), y1 = Math.min(H - 1, y0 + 1), tx = x - x0, ty = y - y0;
  const a = f[y0 * W + x0] + (f[y0 * W + x1] - f[y0 * W + x0]) * tx, b = f[y1 * W + x0] + (f[y1 * W + x1] - f[y1 * W + x0]) * tx;
  return a + (b - a) * ty;
}
// streak along one direction (both ways), weights fade with distance
function dirBlur(f, W, H, ang, len, taps) {
  const o = new Float32Array(W * H), cx = Math.cos(ang), cy = Math.sin(ang);
  const wt = []; let ws = 0;
  for (let t = 1; t <= taps; t++) { const u = 1 - t / (taps + 1); wt.push(u * u); ws += 2 * u * u; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let s = 0;
    for (let t = 1; t <= taps; t++) { const dd = t / taps * len; s += wt[t - 1] * (samp(f, W, H, x + cx * dd, y + cy * dd) + samp(f, W, H, x - cx * dd, y - cy * dd)); }
    o[y * W + x] = s / ws * 2;
  }
  return o;
}
// light rays: zoom blur that pulls light outward from a centre point. Three short passes,
// each filling the gaps of the one before, act like 512 taps: no ghost copies of the light.
function zoomBlur(f, W, H, cx, cy, len) {
  const T = 8; let src = f;
  for (let pass = 0; pass < 3; pass++) {
    const o = new Float32Array(W * H), span = len * Math.pow(T, pass - 2), ks = [], us = []; let ws = 0;
    for (let t = 0; t < T; t++) { const q = t / T; ks.push(1 - span * q); const u = pass === 2 ? (1 - q) * (1 - q) : 1; us.push(u); ws += u; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let s = 0;
      for (let t = 0; t < T; t++) s += us[t] * samp(src, W, H, cx + (x - cx) * ks[t], cy + (y - cy) * ks[t]);
      o[y * W + x] = s / ws;
    }
    src = o;
  }
  return src;
}
// one star: thin needles that taper to a point, with a small round core. Adds to the planes.
function drawStar(pl, w, h, x0, y0, rgb, dirs, len, wid) {
  for (const a of dirs) {
    const cx = Math.cos(a), cy = Math.sin(a), steep = Math.abs(cy) > Math.abs(cx), major = steep ? cy : cx, slope = steep ? cx / cy : cy / cx;
    const m0 = steep ? y0 : x0, n0 = steep ? x0 : y0, mMax = steep ? h : w, nMax = steep ? w : h, reach = len * Math.abs(major), pad = (wid * 2.5 + 1) / Math.abs(major);
    for (let m = Math.max(0, Math.ceil(m0 - reach)); m <= Math.min(mMax - 1, m0 + reach); m++) {
      const q = 1 - Math.abs(m - m0) / reach, n1 = n0 + (m - m0) * slope, ww = Math.max(0.6, wid * (0.3 + 0.7 * q)), pk = q * q * q * Math.min(1, wid * (0.3 + 0.7 * q) / 0.6);
      for (let n = Math.max(0, Math.ceil(n1 - pad)); n <= Math.min(nMax - 1, n1 + pad); n++) {
        const d = (n - n1) * major / ww, v = pk * Math.exp(-d * d), i = steep ? m * w + n : n * w + m;
        pl[0][i] += rgb[0] * v; pl[1][i] += rgb[1] * v; pl[2][i] += rgb[2] * v;
      }
    }
  }
  const cr = wid * 3.2;
  for (let y = Math.max(0, Math.floor(y0 - cr * 2)); y <= Math.min(h - 1, y0 + cr * 2); y++) for (let x = Math.max(0, Math.floor(x0 - cr * 2)); x <= Math.min(w - 1, x0 + cr * 2); x++) {
    const v = 0.5 * Math.exp(-((x - x0) * (x - x0) + (y - y0) * (y - y0)) / (cr * cr)), i = y * w + x;
    pl[0][i] += rgb[0] * v; pl[1][i] += rgb[1] * v; pl[2][i] += rgb[2] * v;
  }
}
function hueOf(c) {
  const r = c[0], g = c[1], b = c[2], mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (d <= 0) return 0;
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}
// rainbow weight of hue position t in [0,1] for channel c (0 r, 1 g, 2 b)
function spectral(t, c) { const centre = [0.15, 0.5, 0.85][c]; return Math.max(0, 1 - Math.abs(t - centre) * 2.6); }

// Glitch layout in picture fractions, so the preview and the full render match
function glitchLayout(G) {
  const rnd = M.rng(1 + (G.seed | 0) * 7919), amt = clamp(G.amount == null ? 50 : G.amount, 0, 100) / 100;
  const bands = []; let y = 0;
  while (y < 1) {
    const hh = 0.004 + rnd() * rnd() * 0.09, moved = rnd() < amt * 0.55;
    bands.push({ y0: y, y1: Math.min(1, y + hh), dx: moved ? (rnd() - 0.5) * 2 * amt * 0.12 : 0 });
    y += hh;
  }
  const blocks = [], nb = Math.round(clamp(G.blocks == null ? 40 : G.blocks, 0, 100) / 100 * 14);
  for (let i = 0; i < nb; i++) {
    const bw = 0.04 + rnd() * 0.22, bh = 0.02 + rnd() * 0.12;
    blocks.push({ x0: rnd() * (1 - bw), y0: rnd() * (1 - bh), w: bw, h: bh, tile: 0.012 + rnd() * 0.03 });
  }
  const bars = [], nbar = Math.round(clamp(G.bars == null ? 40 : G.bars, 0, 100) / 100 * 5);
  for (let i = 0; i < nbar; i++) bars.push({ y: 0.1 + rnd() * 0.8, h: 0.006 + rnd() * 0.03 });
  return { bands, blocks, bars };
}
function bandDx(bands, v) { for (const b of bands) if (v >= b.y0 && v < b.y1) return b.dx; return 0; }

// Glitch the picture: shifted bands, mosaic blocks, RGB split, scan lines
function glitchImage(d, w, h, G, L, px) {
  const out = new Uint8Array(w * h * 4), split = Math.round(clamp(G.split || 0, 0, 200) * px), scan = clamp(G.scan || 0, 0, 100) / 100 * 0.35;
  const get = (x, y, c) => { x = x < 0 ? 0 : x >= w ? w - 1 : x; return d[(y * w + x) * 4 + c]; };
  for (let y = 0; y < h; y++) {
    const dx = Math.round(bandDx(L.bands, (y + 0.5) / h) * w), sl = scan && (y & 1) ? 1 - scan : 1;
    for (let x = 0; x < w; x++) {
      const sx = x - dx, i = (y * w + x) * 4;
      out[i] = get(sx + split, y, 0) * sl; out[i + 1] = get(sx, y, 1) * sl; out[i + 2] = get(sx - split, y, 2) * sl; out[i + 3] = get(sx, y, 3);
    }
  }
  for (const b of L.blocks) {
    const x0 = Math.floor(b.x0 * w), y0 = Math.floor(b.y0 * h), x1 = Math.min(w, Math.ceil((b.x0 + b.w) * w)), y1 = Math.min(h, Math.ceil((b.y0 + b.h) * h));
    const t = Math.max(2, Math.round(b.tile * Math.max(w, h)));
    for (let ty = y0; ty < y1; ty += t) for (let tx = x0; tx < x1; tx += t) {
      const cy = Math.min(h - 1, ty + (t >> 1)), cx = Math.min(w - 1, tx + (t >> 1)), j = (cy * w + cx) * 4;
      for (let yy = ty; yy < Math.min(y1, ty + t); yy++) for (let xx = tx; xx < Math.min(x1, tx + t); xx++) {
        const i = (yy * w + xx) * 4; out[i] = out[j]; out[i + 1] = out[j + 1]; out[i + 2] = out[j + 2];
      }
    }
  }
  return out;
}

async function render(src, P, hooks) {
  const yieldFn = (hooks && hooks.yield) || (async () => {});
  const w = src.w, h = src.h, n = w * h, sc = P.scale == null ? 1 : P.scale;
  const g = P.glow, col = P.color || {}, fin = P.finish || {}, SH = P.shine || {}, CH = P.chroma || {}, G = P.glitch || {};
  const px = Math.max(P.fullW || w / sc, P.fullH || h / sc) / 2048 * sc;   // 1 knob pixel on a 2048 px long side
  // 0. Glitch: cut the picture first, so the glow follows the glitched picture
  const glitchOn = !!G.on, GL = glitchOn ? glitchLayout(G) : null;
  const d = glitchOn ? glitchImage(src.data, w, h, G, GL, px) : src.data;
  await yieldFn();
  // 1. linear light and the key (what decides if a pixel glows)
  const lightKey = g.key === "light";
  const KC = P.keycol || {}, kc = KC.on && M.isHex(KC.hex) ? hueOf(M.hexToRgb(KC.hex)) : null;
  const range = Math.max(5, Math.min(180, KC.range == null ? 30 : KC.range));
  const LR = new Float32Array(n), LG = new Float32Array(n), LB = new Float32Array(n), A = new Float32Array(n);
  const BR = new Float32Array(n), BG = new Float32Array(n), BB = new Float32Array(n);
  const T = clamp(g.threshold == null ? 0.55 : g.threshold, 0, 1);
  const edge = { soft: 0.4, medium: 0.16, hard: 0.04 }[g.edge] || 0.16;
  const lo = T - edge / 2, hi = T + edge / 2;
  const cut = clamp(g.cutoff || 0, 0, 100) / 100, cutAt = 1 - cut * 0.9;
  const gam = clamp(g.gamma == null ? 1 : g.gamma, 0.1, 3), satK = clamp(g.sat == null ? 50 : g.sat, 0, 100) / 50;
  let tint = null;
  if (col.on) { const c = M.hexToRgb(M.isHex(col.hex) ? col.hex : "#FF9A1F").map((v) => TO_LIN[v]), l = Math.max(0.02, 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]); tint = c.map((v) => v / l); }
  const Y = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r8 = d[i * 4], g8 = d[i * 4 + 1], b8 = d[i * 4 + 2];
    const r = TO_LIN[r8], gg = TO_LIN[g8], b = TO_LIN[b8];
    LR[i] = r; LG[i] = gg; LB[i] = b; A[i] = d[i * 4 + 3] / 255;
    let y = (0.2126 * r8 + 0.7152 * g8 + 0.0722 * b8) / 255;
    if (lightKey) { const mx = Math.max(r8, g8, b8) / 255, mn = Math.min(r8, g8, b8) / 255; y = mx * (0.25 + 0.75 * (mx - mn) / Math.max(mx, 1e-4)) * (0.6 + 0.4 * smooth(0.6, 0.97, mx)); }   // paint and cloth are saturated too: a lamp is also near full brightness
    if (kc != null) {
      const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), s = (mx - mn) / Math.max(mx, 1e-4);
      let dh = Math.abs(hueOf([r, gg, b]) - kc); if (dh > 180) dh = 360 - dh;
      const m = clamp(1 - dh / range, 0, 1); y *= m * m * (3 - 2 * m) * clamp(s * 3, 0, 1);
    }
    Y[i] = y;
  }
  const Yr = cut > 0 ? Float32Array.from(Y) : null;      // the Cutoff judges the pixel itself, so a cut light leaves no rim
  softBox(Y, w, h, Math.max(0.5, 1.2 * px), 1);      // judge a small patch, not one pixel: clean edges, no speckle
  for (let i = 0; i < n; i++) {
    const y = Y[i], r8 = d[i * 4], g8 = d[i * 4 + 1], b8 = d[i * 4 + 2], r = LR[i], gg = LG[i], b = LB[i];
    let wgt = smooth(lo, hi, y) * A[i];
    if (cut > 0) wgt *= 1 - smooth(cutAt, cutAt + 0.08, Math.max(y, Yr[i]));
    if (wgt <= 0) continue;
    wgt *= 0.6 + 1.5 * smooth(0.72, 1, Math.max(r8, g8, b8) / 255);   // a clipped light was brighter than the photo could hold
    let rr = Math.pow(r * wgt, gam), g2 = Math.pow(gg * wgt, gam), bb = Math.pow(b * wgt, gam);
    const m = (rr + g2 + bb) / 3;
    if (tint) { rr = m * tint[0]; g2 = m * tint[1]; bb = m * tint[2]; }
    else { rr = m + (rr - m) * satK; g2 = m + (g2 - m) * satK; bb = m + (bb - m) * satK; }
    BR[i] = Math.max(0, rr); BG[i] = Math.max(0, g2); BB[i] = Math.max(0, bb);
  }
  await yieldFn();
  // 2. six blur sizes, Radius/32 .. Radius
  const R = Math.max(1, g.radius == null ? 100 : g.radius) * px;
  const k = clamp(g.strength == null ? 300 : g.strength, 0, 1000) / 100 * 0.9;
  const GR = new Float32Array(n), GG = new Float32Array(n), GB = new Float32Array(n);
  const fo = g.falloff == null ? 50 : clamp(g.falloff, 0, 100), FS = [1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 1];
  const fw = FS.map((_, i) => Math.pow(4, (i - 2.5) / 2.5 * (fo - 50) / 50)), fsum = fw.reduce((a, b) => a + b, 0);
  for (let si = 0; si < 6; si++) {
    const r = Math.max(0.5, R * FS[si]), kk = k * fw[si] / fsum;
    blurAdd(GR, BR, w, h, r, kk); blurAdd(GG, BG, w, h, r, kk); blurAdd(GB, BB, w, h, r, kk);
    await yieldFn();
  }
  // 3. Shine: rays, star or streak from the brightest lights
  if (SH.on && (SH.strength || 0) > 0) {
    let top = 0;
    for (let i = 0; i < n; i++) top = Math.max(top, BR[i] + BG[i] + BB[i]);
    const keep = clamp(SH.lights == null ? 50 : SH.lights, 0, 100) / 100, cutS = top * (0.75 - 0.7 * keep);
    const SR = new Float32Array(n), SG = new Float32Array(n), SB = new Float32Array(n);
    for (let i = 0; i < n; i++) { const v = BR[i] + BG[i] + BB[i]; if (v > cutS) { let m = (v - cutS) / Math.max(top - cutS, 1e-6); m = m * m * m; SR[i] = BR[i] * m; SG[i] = BG[i] * m; SB[i] = BB[i] * m; } }
    const dd = Math.max(1, Math.round(Math.max(w, h) / 420)), len = clamp(SH.length == null ? 50 : SH.length, 1, 100) / 100;
    const planes = [SR, SG, SB].map((pl) => down(pl, w, h, dd));
    // keep only small, sharp lights (glints, bulbs, tube edges): big flat bright areas would smear into blobs
    { const sum = new Float32Array(planes[0].f.length); planes.forEach((p) => { for (let i = 0; i < sum.length; i++) sum[i] += p.f[i]; });
      const bg = M.boxBlur(Float32Array.from(sum), planes[0].w, planes[0].h, 4, 2);
      planes.forEach((p) => { for (let i = 0; i < sum.length; i++) { const v = sum[i]; p.f[i] *= v > 0 ? clamp((v - bg[i] * 0.85) / v, 0, 1) : 0; } }); }
    // Star: only the peak of each light makes a star (non-max suppression), so a lit area gives a few clean stars, not a white blob
    if ((SH.type || "star") === "star") {
      const PW = planes[0].w, PH = planes[0].h, sum = new Float32Array(PW * PH), R2 = 4;
      planes.forEach((p) => { for (let i = 0; i < sum.length; i++) sum[i] += p.f[i]; });
      const keepPk = new Uint8Array(PW * PH);
      for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) {
        const v = sum[y * PW + x]; if (v <= 0) continue;
        let peak = true;
        for (let yy = Math.max(0, y - R2); yy <= Math.min(PH - 1, y + R2) && peak; yy++) for (let xx = Math.max(0, x - R2); xx <= Math.min(PW - 1, x + R2); xx++) if (sum[yy * PW + xx] > v) { peak = false; break; }
        keepPk[y * PW + x] = peak ? 1 : 0;
      }
      // Lights decides how many stars: the brightest 3 .. 60 peaks
      const pk = []; for (let i = 0; i < sum.length; i++) if (keepPk[i]) pk.push(i);
      pk.sort((a, b) => sum[b] - sum[a]);
      const maxN = Math.round(3 + keep * 57);
      const colour = SH.color || "own", pts = SH.points === 8 ? 4 : SH.points === 6 ? 3 : 2, dirs = [], a0 = (SH.angle || 0) * Math.PI / 180;
      for (let a = 0; a < pts; a++) dirs.push(a0 + a * Math.PI / pts);
      const best = pk.length ? sum[pk[0]] : 1, L0 = len * Math.max(w, h) * 0.2, amp = clamp(SH.strength, 0, 100) / 100 * 2.2 * k;
      const taken = [], stars = [];
      for (const i of pk) {
        if (stars.length >= maxN) break;
        const x = i % PW, y = (i / PW) | 0, rel = Math.sqrt(sum[i] / best), gap = 7 + 9 * rel;      // room around each star: no thicket of crosses
        if (taken.some((q) => Math.hypot(q[0] - x, q[1] - y) < gap)) continue;
        taken.push([x, y]);
        let sx = 0, sy = 0, sw = 0;                                                                    // centre of the light, not the nearest cell
        for (let yy = Math.max(0, y - 1); yy <= Math.min(PH - 1, y + 1); yy++) for (let xx = Math.max(0, x - 1); xx <= Math.min(PW - 1, x + 1); xx++) { const v = sum[yy * PW + xx]; sx += v * xx; sy += v * yy; sw += v; }
        stars.push([(sx / sw + 0.5) * dd - 0.5, (sy / sw + 0.5) * dd - 0.5, rel, planes.map((p) => p.f[i])]);
      }
      for (const [x, y, rel, c0] of stars) {
        let c = c0; const m = (c[0] + c[1] + c[2]) / 3 || 1e-6;
        if (colour === "blue") c = [0.45, 0.75, 1.8]; else if (colour === "tint") c = tint || [1, 1, 1]; else c = c.map((v) => v / m);
        const e = amp * (0.35 + 0.65 * rel);
        drawStar([GR, GG, GB], w, h, x, y, c.map((v) => v * e), dirs, L0 * (0.3 + 0.7 * rel), Math.max(0.55, 2.2 * px * (0.6 + 0.6 * rel)));
      }
    } else {
    // Streak: keep the crest of each light across the streak, so a lit sign gives a few fine lines and not a wide smear
    if (SH.type === "streak") {
      const PW = planes[0].w, PH = planes[0].h, sum = new Float32Array(PW * PH), a = (SH.angle || 0) * Math.PI / 180, ox = -Math.sin(a) * 2.5, oy = Math.cos(a) * 2.5;
      planes.forEach((p) => { for (let i = 0; i < sum.length; i++) sum[i] += p.f[i]; });
      const keepC = new Float32Array(sum.length);
      for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) { const i = y * PW + x, v = sum[i]; if (v > 0) keepC[i] = 1.6 * clamp((v - 0.85 * Math.max(samp(sum, PW, PH, x + ox, y + oy), samp(sum, PW, PH, x - ox, y - oy))) / v, 0, 1); }
      planes.forEach((p) => { for (let i = 0; i < sum.length; i++) p.f[i] *= keepC[i]; });
    }
    const W = planes[0].w, H = planes[0].h, gain = clamp(SH.strength, 0, 100) / 100 * 2 * k;
    const out = planes.map(() => new Float32Array(W * H));
    const type = SH.type || "star", ang0 = (SH.angle || 0) * Math.PI / 180;
    if (type === "rays") {
      const cx = (SH.cx == null ? 50 : SH.cx) / 100 * W, cy = (SH.cy == null ? 40 : SH.cy) / 100 * H;
      planes.forEach((p, c) => { const z = zoomBlur(p.f, W, H, cx, cy, len * 0.9); for (let i = 0; i < z.length; i++) out[c][i] += z[i] * 1.6; });
    } else {
      // streak: only lights that stand out from the row they sit in, a hair of softness across, then a long smooth smear
      const L2 = len * Math.max(W, H) * 0.5, taps = Math.min(96, Math.max(8, Math.round(L2 / 1.5)));
      planes.forEach((p, c) => { const z = dirBlur(softBox(p.f, W, H, 0.3, 2), W, H, ang0, L2, taps); for (let i = 0; i < z.length; i++) out[c][i] += z[i] * 4; });
    }
    await yieldFn();
    const colour = SH.color || "own";
    let sT = null;
    if (colour === "blue") sT = [0.45, 0.75, 1.8];
    else if (colour === "tint") sT = tint || [1, 1, 1];
    if (sT) for (let i = 0; i < W * H; i++) { const m = (out[0][i] + out[1][i] + out[2][i]) / 3; out[0][i] = m * sT[0]; out[1][i] = m * sT[1]; out[2][i] = m * sT[2]; }
    upAdd(GR, { f: out[0], w: W, h: H }, w, h, dd, gain); upAdd(GG, { f: out[1], w: W, h: H }, w, h, dd, gain); upAdd(GB, { f: out[2], w: W, h: H }, w, h, dd, gain);
    }
    await yieldFn();
  }
  // 4. Glitch flare bars: the glow stretched across thin horizontal bands
  if (glitchOn && GL.bars.length) {
    const dd = Math.max(1, Math.round(Math.max(w, h) / 420)), gain = 0.9;
    const planes = [GR, GG, GB].map((pl) => down(pl, w, h, dd)), W = planes[0].w, H = planes[0].h;
    for (const bar of GL.bars) {
      const yc = bar.y * H, hh = Math.max(1, bar.h * H);
      planes.forEach((p) => {
        const row = new Float32Array(W);
        for (let y = Math.max(0, Math.floor(yc - hh)); y < Math.min(H, Math.ceil(yc + hh)); y++) for (let x = 0; x < W; x++) row[x] = Math.max(row[x], p.f[y * W + x]);
        let mean = 0; for (let x = 0; x < W; x++) mean += row[x]; mean /= W;
        const peak = row.reduce((a, b) => Math.max(a, b), 0);
        for (let y = Math.max(0, Math.floor(yc - hh * 2)); y < Math.min(H, Math.ceil(yc + hh * 2)); y++) {
          const fy = 1 - Math.abs(y - yc) / (hh * 2);
          for (let x = 0; x < W; x++) p.f[y * W + x] += (mean * 0.6 + peak * 0.4) * fy * fy * gain;
        }
      });
    }
    // add back only what the bars added (upsampled difference)
    const base = [GR, GG, GB].map((pl) => down(pl, w, h, dd));
    planes.forEach((p, c) => { const dif = new Float32Array(W * H); for (let i = 0; i < dif.length; i++) dif[i] = p.f[i] - base[c].f[i]; upAdd([GR, GG, GB][c], { f: dif, w: W, h: H }, w, h, dd, 1); });
    await yieldFn();
  }
  // 5. Chromatic: pull the glow's colour channels apart
  if (CH.on && (CH.amount || 0) > 0) {
    const amt = clamp(CH.amount, 0, 200) * px, mode = CH.mode || "linear", pair = CH.pair || "rb", ang = (CH.angle || 0) * Math.PI / 180;
    const ox = Math.cos(ang), oy = Math.sin(ang), cxp = w / 2, cyp = h / 2, rad = Math.hypot(cxp, cyp);
    const srcs = [Float32Array.from(GR), Float32Array.from(GG), Float32Array.from(GB)];
    const shiftOf = { rb: [1, 0, -1], rg: [1, -1, 0], gb: [0, 1, -1] };
    const shiftAt = (x, y, s) => {
      if (mode === "radial") { const vx = x - cxp, vy = y - cyp, k2 = 1 + s * amt / rad; return [cxp + vx / k2, cyp + vy / k2]; }
      return [x - ox * s * amt, y - oy * s * amt];
    };
    if (pair === "spectrum") {
      const taps = 9;
      for (let c = 0; c < 3; c++) { const o = [GR, GG, GB][c]; o.fill(0); }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x;
        for (let c = 0; c < 3; c++) {
          let s = 0, ws = 0;
          for (let t = 0; t < taps; t++) { const tt = t / (taps - 1), wgt = spectral(tt, c), [sx, sy] = shiftAt(x, y, tt * 2 - 1); s += wgt * samp(srcs[c], w, h, sx, sy); ws += wgt; }
          [GR, GG, GB][c][i] = s / ws;
        }
      }
    } else {
      const S = shiftOf[pair] || shiftOf.rb;
      for (let c = 0; c < 3; c++) {
        if (!S[c]) continue;
        const o = [GR, GG, GB][c];
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [sx, sy] = shiftAt(x, y, S[c]); o[y * w + x] = samp(srcs[c], w, h, sx, sy); }
      }
    }
    const bl = clamp(CH.blur || 0, 0, 100) * px;
    if (bl >= 1) for (const o of [GR, GG, GB]) { const b = M.boxBlur(o, w, h, bl / 1.7, 3); if (b !== o) o.set(b); }
    await yieldFn();
  }
  // 5b. Mist, Spotlight and Keep darks (js/air.js)
  const air = AIR.apply(src, P, { glow: [GR, GG, GB], lin: [LR, LG, LB], A, d }, px), B = air.base;
  if (B) await yieldFn();
  // 6. finish: highlight fade / hot core, grain, then build the layer
  const hf = clamp(g.fade || 0, 0, 100) / 100 * 3, core = clamp(g.core || 0, 0, 100) / 100;
  const gAmt = (fin.grain || 0) / 100 * 0.12, dkA = clamp((fin.darken || 0) / 100, 0, 1);
  const keepD = clamp(g.detail == null ? 60 : g.detail, 0, 100) / 100, ceil = Math.max(1 - 0.5 * keepD, core);   // Keep Detail: how much of a pixel the glow may cover
  const alphaOut = P.out && P.out.glow === "alone";
  const glow = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    let r = GR[i], gg = GG[i], b = GB[i];
    if (hf) { r /= 1 + hf * r; gg /= 1 + hf * gg; b /= 1 + hf * b; }
    if (core) { const mx = Math.max(r, gg, b), wht = core * 0.6 * smooth(0.6, 2.4, mx) * mx; r += wht; gg += wht; b += wht; }
    if (gAmt) { const x = i % w, y = (i / w) | 0, nz = M.hashNoise(Math.round(x / sc), Math.round(y / sc), 7) * gAmt * Math.min(1, (r + gg + b) * 2); r += nz; gg += nz; b += nz; }
    // one amount for the three channels, so a red light stays red however strong it gets; only very strong light whitens
    const mx = Math.max(r, gg, b, 0);
    if (mx <= 1e-6) { if (!alphaOut) glow[i * 4 + 3] = 255; continue; }
    const t = ceil * (1 - Math.exp(-mx / ceil)), wh = 0.35 * (1 - 0.6 * keepD) * smooth(1.5, 7, mx);
    const gl = [r, gg, b].map((v) => { const u = Math.max(0, v) / mx; return t * (u + (1 - u) * wh); });
    const dn = M.hashNoise(i % w, (i / w) | 0, 11) * 0.5;      // dither: half a level either way
    if (alphaOut) {
      // glow alone: what it adds to black, as colour + alpha for Linear Dodge
      const v = gl.map((x) => toSrgb(x)), a = Math.max(v[0], v[1], v[2]);
      for (let c = 0; c < 3; c++) glow[i * 4 + c] = a > 0 ? Math.round(v[c] / a * 255) : 0;
      glow[i * 4 + 3] = clamp(Math.round(a * 255 + dn), 0, 255);
      continue;
    }
    const fd = 1 - dkA * A[i];
    for (let c = 0; c < 3; c++) {
      const S = (B ? B[i * 3 + c] : d[i * 4 + c] / 255) * fd, pl = fd === 1 && !B ? [LR, LG, LB][c][i] : fromSrgb(S);
      const O = toSrgb(pl + (1 - pl) * gl[c]), v = clamp(1 - (1 - O) / (1 - S), 0, 1) * 255;
      glow[i * 4 + c] = S >= 0.999 || v < 0.25 ? 0 : clamp(Math.round(v + dn), 0, 255);
    }
    glow[i * 4 + 3] = 255;
  }
  const layers = [];
  if (glitchOn) layers.push({ name: "Glitch", rgba: d, blend: "NORMAL" });
  layers.push(...air.under);
  if (fin.darken > 0) {
    const dk = new Uint8Array(n * 4), a = Math.round(fin.darken / 100 * 255);
    for (let i = 0; i < n; i++) dk[i * 4 + 3] = Math.round(a * A[i]);
    layers.push({ name: "Background darken", rgba: dk, blend: "NORMAL" });
  }
  layers.push({ name: "Glow", rgba: glow, blend: alphaOut ? "LINEARDODGE" : "SCREEN" });
  return { w, h, layers, notes: [], overSource: true };
}

module.exports = { render, needsDepth: AIR.needsDepth, composite: M.composite, demoImage: M.demoImage };
