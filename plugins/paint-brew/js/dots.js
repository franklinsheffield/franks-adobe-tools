"use strict";
// Dot painting (divisionism, Frank 2027-01-02: Signac and Seurat references). Separate dabs of clean colour laid side by side
// on a cream ground. Colours are divided: each dab leans to a neighbouring hue, shadows go blue and violet instead of black,
// and the eye mixes them back. Dabs follow the shapes, get smaller where the picture is busy, and the ground shows between them.
const M = require("../core/imgmath.js");
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lum = (r, g, b) => (0.299 * r + 0.587 * g + 0.114 * b) / 255;

function hue(r, g, b) {
  const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
  if (d < 1e-3) return [0, 0];
  const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, d / Math.max(mx, 1)];
}
// a pigment of this hue and strength at this brightness
function pigment(h, c, L) {
  const f = (o) => { const k = (((h / 60 + o) % 6) + 6) % 6; return clamp(Math.abs(k - 3) - 1, 0, 1); };
  let r = f(0), g = f(4), b = f(2);
  const l0 = 0.299 * r + 0.587 * g + 0.114 * b;
  // room left for colour at this brightness
  // oil colours, not screen colours: greens and cyans are duller than orange or red
  const gh = ((h % 360) + 360) % 360, duller = 1 - 0.42 * Math.max(0, 1 - Math.abs(gh - 145) / 75) - 0.2 * Math.max(0, 1 - Math.abs(gh - 255) / 55) - 0.42 * Math.max(0, 1 - Math.abs(gh - 312) / 50);
  let m = Math.min(c, 0.66) * duller;
  for (const v of [r, g, b]) { const d = v - l0; if (d > 0) m = Math.min(m, (1 - L) / d); else if (d < 0) m = Math.min(m, L / -d); }
  return [(L + (r - l0) * m) * 255, (L + (g - l0) * m) * 255, (L + (b - l0) * m) * 255];
}
// shortest way round the colour wheel
const turn = (from, to) => ((to - from + 540) % 360) - 180;

function divide(r, g, b, amt, rnd) {
  const l = lum(r, g, b), hs = hue(r, g, b);
  let h = hs[0];
  const chroma = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
  const L = clamp(0.235 + 0.68 * Math.pow(l, 0.8) + (rnd() - 0.5) * 0.15 * amt, 0.14, 0.93);       // no black on the palette
  const dark = clamp((0.42 - l) / 0.42, 0, 1), grey = 1 - clamp(chroma / 0.22, 0, 1);
  const q = rnd(), j = (rnd() + rnd() - 1);
  let c = chroma * 1.25 + 0.1 * amt;
  // greys have no hue of their own: they are built from warm and cool dabs side by side
  const warm = 18 + 40 * rnd(), cool = 165 + 110 * rnd();
  if (rnd() < grey) { h = q < 0.5 ? warm : cool; c = Math.max(c, (0.12 + 0.17 * rnd()) * amt); }
  else if (q < 0.62) h += j * 34 * amt;                                                          // the colour itself, a little either side
  else if (q < 0.8) { h += turn(h, 42) * 0.55 * amt; c *= 1.05; }                                 // sunlight
  else if (q < 0.94) { h += turn(h, 235) * 0.5 * amt; c *= 0.95; }                                // sky light
  else { h += 180; c = Math.min(c, 0.45) * amt; }                                                  // the opposite colour, to make it ring
  // shadows are blue, violet and deep green
  if (dark > 0 && rnd() < dark * 1.1) {
    const s = rnd(), to = s < 0.5 ? 205 + 30 * rnd() : s < 0.74 ? 262 + 30 * rnd() : s < 0.9 ? 150 + 25 * rnd() : 335 + 30 * rnd();
    h += turn(h, to) * (0.6 + 0.4 * dark) * amt; c = Math.max(c, (0.26 + 0.2 * rnd()) * amt);
  }
  return pigment(h, clamp(c, 0, 1), L);
}

// o: { R, G, B (smoothed photo), TX, TY, busy, focus, w, h, k, rad, passes, length, random, follow, amt, gap, sat, seed, outside }
function paint(o) {
  const { w, h, R, G, B, busy } = o, n = w * h, H = new Float32Array(n), groups = [];
  const names = ["Large dabs", "Medium dabs", "Fine detail"];
  const from = [-1, 0.3, 0.6], scale = [1, 0.68, 0.45];
  for (let p = 0; p < Math.min(3, o.passes); p++) {
    const a = Math.max(0.9, o.rad * 0.44 * scale[p]), buf = new Uint8Array(n * 4);
    const len = 1 + 1.9 * clamp(o.length, 0, 2), pitchY = a * 2 * (0.86 + 0.5 * o.gap), pitchX = pitchY * Math.sqrt(len) * 0.94, pitch = Math.sqrt(pitchX * pitchY) * 0.93;
    const nx = Math.ceil(w / pitch) + 2, ny = Math.ceil(h / pitch) + 2, order = [];
    const rnd = M.rng(o.seed * 7919 + p * 131 + 17);
    for (let gy = 0; gy < ny; gy++) for (let gx = 0; gx < nx; gx++) order.push((gx - 0.5 + (gy & 1) * 0.5 + (rnd() - 0.5) * 0.6) * pitch, (gy - 0.5 + (rnd() - 0.5) * 0.6) * pitch);
    for (let i = order.length / 2 - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); for (let c = 0; c < 2; c++) { const t = order[i * 2 + c]; order[i * 2 + c] = order[j * 2 + c]; order[j * 2 + c] = t; } }
    for (let q = 0; q < order.length; q += 2) {
      const cx = order[q], cy = order[q + 1], xi = clamp(Math.round(cx), 0, w - 1), yi = clamp(Math.round(cy), 0, h - 1), i0 = yi * w + xi;
      const r1 = rnd(), r2 = rnd(), r3 = rnd(), r4 = rnd();
      const out = o.focus ? (1 - o.focus[i0] / 255) * (1 - o.outside) : 0;
      if (p > 0 && busy[i0] - out < from[p] + (r1 - 0.5) * 0.25) continue;
      const rgb = divide(R[i0], G[i0], B[i0], o.amt, rnd);
      const ang = Math.atan2(o.TY[i0], o.TX[i0]) * 1, mix = o.follow, turnBy = (r2 - 0.5) * (0.25 + 1.5 * o.random);
      // little direction to follow: dabs lie loosely flat
      let ca = Math.cos(ang), sa = Math.sin(ang); if (ca < 0) { ca = -ca; sa = -sa; }
      const base = Math.atan2(sa * mix, ca * mix + (1 - mix)) + turnBy, ux = Math.cos(base), uy = Math.sin(base);
      const hb = a * (0.82 + 0.36 * r3), ha = hb * len * (0.8 + 0.45 * r4), ext = Math.ceil(ha + hb + 1);
      const phase = rnd() * 9, c0 = [R[i0], G[i0], B[i0]];
      for (let y = Math.max(0, Math.floor(cy - ext)); y <= Math.min(h - 1, cy + ext); y++) for (let x = Math.max(0, Math.floor(cx - ext)); x <= Math.min(w - 1, cx + ext); x++) {
        const dx = x - cx, dy = y - cy, u = (dx * ux + dy * uy) / ha, v = (-dx * uy + dy * ux) / hb;
        // a loaded flat brush: squarish with round corners, edges a little uneven
        const e = Math.pow(Math.abs(u), 2.8) + Math.pow(Math.abs(v), 2.5) + 0.16 * (M.hashNoise(Math.round(x / o.k / 5), Math.round(y / o.k / 5), o.seed + 3) - 0.5);
        if (e >= 1.25) continue;
        const i = y * w + x;
        // stay inside the shape the dab started on
        const d = Math.abs(R[i] - c0[0]) + Math.abs(G[i] - c0[1]) + Math.abs(B[i] - c0[2]);
        const cov = clamp((1 - e) * hb * 0.9 + 0.5, 0, 1) * (d > 170 ? clamp(1 - (d - 170) / 70, 0, 1) : 1);
        if (cov <= 0) continue;
        const hair = 0.6 * Math.sin(v * 6.1 + phase + u * 0.7) + 0.6 * Math.sin(v * 13.7 + phase * 2.3 - u * 1.3) + 0.5 * (M.hashNoise(Math.round(v * 5 + phase * 7), Math.round(u * 1.2), o.seed + 9) * 2 - 1);
        const st = 1 + o.bristle * 0.1 * hair, at = i * 4, ba = buf[at + 3] / 255, oa = cov + ba * (1 - cov);
        for (let c = 0; c < 3; c++) buf[at + c] = clamp((rgb[c] * st * cov + buf[at + c] * ba * (1 - cov)) / oa, 0, 255);
        buf[at + 3] = Math.round(oa * 255);
        // paint stands up, with a ridge at the edge where the brush lifted
        const hgt = clamp(1.25 - e, 0, 1) * (0.85 + 0.15 * hair) + 0.35 * clamp(1 - Math.abs(e - 0.75) * 4, 0, 1);
        H[i] = H[i] * (1 - cov) + hgt * cov;
      }
    }
    groups.push({ name: names[p], rgba: buf, blend: "NORMAL" });
  }
  return { groups, H };
}
// cream ground, a breath of the picture in it so dark areas do not sparkle
function ground(R, G, B, n, hex) {
  const out = new Uint8Array(n * 4), c = hex || [236, 222, 192];
  for (let i = 0; i < n; i++) {
    const l = lum(R[i], G[i], B[i]), t = 0.1 + 0.62 * Math.pow(1 - l, 1.6), cool = [70 + R[i] * 0.45, 72 + G[i] * 0.45, 118 + B[i] * 0.42];
    for (let k = 0; k < 3; k++) out[i * 4 + k] = clamp(c[k] + (cool[k] - c[k]) * t, 0, 255);
    out[i * 4 + 3] = 255;
  }
  return out;
}
module.exports = { paint, ground, divide, pigment };
