"use strict";
// Paint Lab: the mess a real can makes (Frank 2027-01-02: "more graffiti realistic. Particle splatters, drips").
// Used by the Spray Paint style when spray.splatter is above 0; it then replaces the plain Speckle and Drips layers.
//   Spray dust   thousands of fine droplets round each coat, thinning out with distance
//   Splatter     the can spits: flung drops with tails, in clusters and one main direction
//   Drips        paint collects on the lower edge of a heavy coat, runs down in a thin line and ends in a wet bead
const M = require("../core/imgmath.js");
const { clamp } = M;

// one soft-edged ellipse, long axis along (ux, uy); shade lightens the top left and darkens the lower edge (wet paint)
function blob(out, w, h, cx, cy, ra, rb, ux, uy, col, alpha, shade) {
  const R = Math.ceil(Math.max(ra, rb) + 1.5);
  for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(h - 1, Math.ceil(cy + R)); y++) for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(w - 1, Math.ceil(cx + R)); x++) {
    const dx = x + 0.5 - cx, dy = y + 0.5 - cy, u = (dx * ux + dy * uy) / ra, v = (-dx * uy + dy * ux) / rb, q = Math.hypot(u, v);
    const cov = clamp((1 - q) * Math.min(ra, rb) + 0.5, 0, 1) * Math.min(1, ra * rb * 3.14);
    if (cov <= 0.01) continue;
    const p = (y * w + x) * 4, a = cov * alpha, a0 = out[p + 3] / 255, na = a + a0 * (1 - a);
    let l = 0;
    if (shade) l = shade * (q > 0.62 && dy > 0 ? -18 : Math.hypot(dx + rb * 0.32, dy + ra * 0.3) < rb * 0.28 ? 30 : 0);
    for (let c = 0; c < 3; c++) out[p + c] = Math.round((clamp(col[c] + l, 0, 255) * a + out[p + c] * a0 * (1 - a)) / na);
    out[p + 3] = Math.round(na * 255);
  }
}

// o: { w, h, k (pixels per unit), lab (coat number per pixel), pal, seed, size (brush size), blur, vnoise, Q }
function splatter(o) {
  const { w, h, k, lab, pal, seed, Q } = o, n = w * h, out = new Uint8Array(n * 4), amt = Q.splatter / 100, half = Math.floor(pal.length / 2);
  const rnd = M.rng(seed * 613 + 5), area = n / Math.max(0.01, k * k), sz = 0.6 + o.size / 80;
  // where there is paint to spit: outside the edge of a coat that is darker than what is there
  const heavy = new Float32Array(n); for (let i = 0; i < n; i++) heavy[i] = lab[i] >= half ? 1 : 0;
  const reach = Math.max(2, (16 + 30 * amt) * k * sz), near = M.boxBlur(Float32Array.from(heavy), w, h, reach, 3);
  const pickCol = (x, y) => {   // colour of the closest heavy coat: a few looks around the point
    for (let r = 0; r < 14; r++) { const a = rnd() * 6.283, d = reach * (0.2 + r * 0.16), xx = Math.round(x + Math.cos(a) * d), yy = Math.round(y + Math.sin(a) * d); if (xx >= 0 && yy >= 0 && xx < w && yy < h && lab[yy * w + xx] >= half) return pal[lab[yy * w + xx]]; }
    return null;
  };
  // 1. spray dust: many tiny drops, a few bigger ones
  const dust = Math.min(60000, Math.round(amt * area * 0.011));
  for (let s = 0; s < dust; s++) {
    const x = rnd() * w, y = rnd() * h, i = Math.min(n - 1, (y | 0) * w + (x | 0));
    if (heavy[i] ? rnd() > 0.1 : rnd() > near[i] * 2.4) continue;
    const c = heavy[i] ? pal[Math.max(0, lab[i] - 1)] : pickCol(x, y); if (!c) continue;
    const r = Math.max(0.35, (0.55 + Math.pow(rnd(), 5) * 4) * k * sz);
    blob(out, w, h, x, y, r, r, 1, 0, c, 0.55 + 0.4 * rnd(), 0);
  }
  // 2. spits: start on an edge, throw drops away from it in one direction
  const spits = Math.round(amt * (5 + area / 70000));
  for (let s = 0, tries = 0; s < spits && tries < spits * 400; tries++) {
    const x = rnd() * w, y = rnd() * h, i = Math.min(n - 1, (y | 0) * w + (x | 0));
    if (!heavy[i] || near[i] > 0.72) continue;
    s++;
    const col = pal[lab[i]], big = Math.pow(rnd(), 2), dir = rnd() * 6.283, wide = 0.25 + rnd() * 1.5, throwLen = (30 + 190 * big) * k * sz, cnt = 10 + Math.floor((8 + 40 * rnd()) * (0.5 + amt));
    for (let d = 0; d < cnt; d++) {
      const a = dir + (rnd() + rnd() + rnd() - 1.5) * wide, t = Math.pow(rnd(), 1.5), dist = throwLen * (0.12 + t), ux = Math.cos(a), uy = Math.sin(a);
      const r = Math.max(0.5, (0.5 + Math.pow(rnd(), 6) * (6 + 12 * big) * (1 - 0.4 * t) + rnd() * 1.1) * k * sz), stretch = rnd() < 0.3 ? 1 + rnd() * 1.4 * t : 1 + rnd() * 0.15;
      const px = x + ux * dist, py = y + uy * dist + dist * dist * 0.0008 / Math.max(0.2, k);
      blob(out, w, h, px, py, r * stretch, r, ux, uy, col, 0.97, r > 3 * k ? 1 : 0);
      if (r > 2.2 * k && stretch > 1.2) for (let j = 1; j < 5; j++) blob(out, w, h, px - ux * r * (stretch + j * 0.55), py - uy * r * (stretch + j * 0.55), r * 0.45, Math.max(0.4, r * 0.34 * (1 - j / 5.5)), ux, uy, col, 0.95, 0);   // the tail points back at the can
    }
  }
  return out;
}

function drips(o) {
  const { w, h, k, lab, pal, seed, Q } = o, n = w * h, out = new Uint8Array(n * 4), amt = Q.drips / 100, half = Math.floor(pal.length / 2);
  const rnd = M.rng(seed * 1999 + 11), sz = 0.6 + o.size / 80, U = w / k, want = Math.round(amt * (4 + U / 38));
  // a drip needs a load of paint above it: look at how much heavy coat sits straight over the edge
  const load = (x, y, c) => { let s = 0; const st = Math.max(1, Math.round(3 * k)); for (let j = 1; j <= 14; j++) { const yy = y - j * st; if (yy < 0) break; if (lab[yy * w + x] >= c) s++; else break; } return s / 14; };
  const taken = [];
  for (let made = 0, tries = 0; made < want && tries < want * 3000; tries++) {
    const x = Math.floor(rnd() * w), y = Math.floor(rnd() * (h * 0.93)), c = lab[y * w + x];
    if (c < half || lab[Math.min(n - 1, (y + 1) * w + x)] >= c) continue;
    const ld = load(x, y, c); if (rnd() > ld) continue;
    if (taken.some((t) => Math.abs(t[0] - x) < 7 * k * sz && Math.abs(t[1] - y) < 60 * k)) continue;
    taken.push([x, y]); made++;
    const col = pal[c].map((v) => v * 0.94), wd = (1.9 + Math.pow(rnd(), 1.6) * 4.6) * k * sz * (0.7 + 0.5 * ld);
    const len = (0.2 + 0.8 * Math.pow(rnd(), 1.7)) * (Q.dripLength / 100) * 330 * k * (0.45 + 0.55 * ld) * sz, sd = seed * 3 + made, step = Math.max(0.5, wd * 0.35);
    const at = (t) => x + wd * 0.55 * o.vnoise(t / Math.max(1, 46 * k), sd, sd);
    // paint gathers where the run starts
    for (let j = -4; j <= 4; j++) blob(out, w, h, x + j * wd * 0.55, y - wd * 0.3, wd * (1.25 - Math.abs(j) * 0.16), wd * 1.1, 1, 0, col, 0.97, 0);
    for (let t = 0; t <= len; t += step) {
      const u = t / len, neck = u < 0.12 ? 1.5 - u * 5 : 0.9 - 0.28 * Math.sin(Math.min(1, u * 1.15) * 3.14159);   // wide, thin in the middle, filling up again at the end
      blob(out, w, h, at(t), y + t, Math.max(0.5, wd * neck), Math.max(0.5, wd * neck), 1, 0, col, 0.95, 0);
    }
    blob(out, w, h, at(len), y + len, wd * 1.95, wd * 1.25, 0, 1, col, 0.99, 1);   // the wet bead
    // a thin light line down the left side of a thick run
    if (wd > 1.6) { const li = col.map((v) => clamp(v + 46, 0, 255)); for (let t = len * 0.1; t < len * 0.95; t += step) blob(out, w, h, at(t) - wd * 0.28, y + t, wd * 0.16, wd * 0.16, 1, 0, li, 0.5, 0); }
  }
  return out;
}
module.exports = { splatter, drips, blob };
