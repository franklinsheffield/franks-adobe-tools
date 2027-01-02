"use strict";
// Glow 4.1: light that knows the scene (Frank 2027-01-02: depth-aware mist, a real spotlight, haze that respects the dark).
//   Mist       fog that is thin up close and thick far away. It takes the colour of the lights around it.
//   Spotlight  a pool of light on the subject with a visible beam; everything outside the pool goes dark.
//   Keep darks (glow.darks) holds the glow back where the picture itself is dark.
// Depth comes from shared/depth.js (Smart depth or a Depth layer). With neither, a plain
// guess is used: the top of the picture is far and the bottom is near.
// Runs inside engine.render(), just before the finish step, and edits the glow planes in place.
const M = require("../core/imgmath.js");
const DS = require("../core/depth.js");
const { clamp } = M;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a || 1e-6), 0, 1); return t * t * (3 - 2 * t); };
const pct = (v, d) => clamp(v == null ? d : v, 0, 100) / 100;

const wants = (P) => !!((P.mist || {}).on || (P.spot || {}).on);
// true when a real depth field would change the picture; a host with the depth AI (Lab Studio) then fills src.depth (0 far .. 1 near)
const needsDepth = (P) => ((P.depth || {}).source !== "brightness") && !!(((P.mist || {}).on && P.mist.amount > 0) || ((P.spot || {}).on && P.spot.depth > 0));

// 0 = near, 1 = far
function farField(src, P) {
  const w = src.w, h = src.h, n = w * h, d = P.depth || {};
  const has = d.source === "brightness" || src.depth || (d.source === "layer" ? src.depthMap : src.subject);
  const F = new Float32Array(n);
  if (!has) { for (let y = 0; y < h; y++) F.fill(1 - smooth(0.3, 1, y / Math.max(1, h - 1)), y * w, (y + 1) * w); return F; }
  const D = DS.build(src, { scale: P.scale, depth: Object.assign({}, d, { auto: true, smooth: 1.5 }) }).D;
  for (let i = 0; i < n; i++) F[i] = 1 - D[i];
  return F;
}

// how much glow a pixel may take: 1 in lit areas, down to 1 - amount in the dark ones
function darksMask(L, w, h, amount, px) {
  amount = 1 - (1 - amount) * (1 - amount);      // light adds up in linear terms, so the last bit counts most
  const near = M.boxBlur(Float32Array.from(L), w, h, Math.max(1, 6 * px), 2), out = new Float32Array(L.length);
  for (let i = 0; i < L.length; i++) out[i] = 1 - amount * (1 - smooth(0.03, 0.42, 0.4 * L[i] + 0.6 * near[i]));
  return out;
}

// Where the pool sits: on the subject when Photoshop found one, else at Centre X / Y
function aim(src, S) {
  const w = src.w, h = src.h, c = { x: pct(S.cx, 50), y: pct(S.cy, 50) };
  if (S.follow === false || !src.subject) return c;
  const m = src.subject, get = m instanceof Float32Array ? (i) => m[i] : (i) => m.data[i * (m.c || 4)] / 255;
  let s = 0, sx = 0, sy = 0;
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const v = get(y * w + x); s += v; sx += v * x; sy += v * y; }
  return s > w * h * 0.25 * 0.01 ? { x: sx / s / w, y: sy / s / h } : c;
}

// planes: { lin: [LR, LG, LB] linear picture, glow: [GR, GG, GB] linear glow, A alpha, d 8-bit picture }
// returns { base: the darkened/misted picture (3 floats per pixel, sRGB 0..1) or null, under: layers below the glow }
function apply(src, P, planes, px) {
  const w = src.w, h = src.h, n = w * h, { glow, lin, A, d } = planes;
  const mi = P.mist || {}, sp = P.spot || {}, keep = pct((P.glow || {}).darks, 0);
  const res = { base: null, under: [] };
  if (!wants(P) && !keep) return res;
  const L = new Float32Array(n);
  for (let i = 0; i < n; i++) L[i] = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255;
  if (keep) { const k = darksMask(L, w, h, keep, px); for (const g of glow) for (let i = 0; i < n; i++) g[i] *= k[i]; }
  if (!wants(P)) return res;

  const F = farField(src, P), base = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) base[i] = d[((i / 3) | 0) * 4 + i % 3] / 255;
  const put = (name, alpha, col) => {   // normal-blend layer; also carried into `base` so the glow sits on top of it
    const o = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) {
      const a = Math.round(clamp(alpha[i], 0, 1) * A[i] * 255); o[i * 4 + 3] = a;
      for (let c = 0; c < 3; c++) { const v = col ? Math.round(clamp(col[c][i], 0, 1) * 255) : 0; o[i * 4 + c] = v; base[i * 3 + c] += (v / 255 - base[i * 3 + c]) * a / 255; }
    }
    res.under.push({ name, rgba: o, blend: "NORMAL" });
  };

  if (mi.on) {
    const amt = pct(mi.amount, 60), from = pct(mi.start, 25), f = new Float32Array(n), top = Math.min(1, from + 0.75);
    for (let i = 0; i < n; i++) f[i] = smooth(from, top, F[i]);
    // the mist takes the colour of the light around it: a wide blur of the picture, lifted
    const R = Math.max(2, Math.max(w, h) * 0.09);
    const tint = M.isHex(mi.hex) && mi.tint ? M.hexToRgb(mi.hex).map((v) => v / 255) : null, lift = pct(mi.bright, 50);
    const col = [0, 1, 2].map((c) => { const p = new Float32Array(n); for (let i = 0; i < n; i++) p[i] = d[i * 4 + c] / 255; return M.boxBlur(p, w, h, R, 3); });
    for (let i = 0; i < n; i++) {
      const l = 0.2126 * col[0][i] + 0.7152 * col[1][i] + 0.0722 * col[2][i], to = l + (1 - l) * lift * 0.55;
      for (let c = 0; c < 3; c++) { const own = to + (col[c][i] - l) * 0.9; col[c][i] = tint ? to * (0.25 + 0.75 * tint[c]) / Math.max(0.3, 0.25 + 0.75 * (tint[0] + tint[1] + tint[2]) / 3) : own; }
    }
    const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = f[i] * amt * 0.9;
    put("Mist", a, col);
    for (const g of glow) for (let i = 0; i < n; i++) g[i] *= 0.25 + 0.75 * f[i];   // lights bloom in the mist, near things stay crisp
  }

  if (sp.on) {
    const c = aim(src, sp), m = Math.max(w, h), cx = c.x * w, cy = c.y * h, size = pct(sp.size, 45), rx = Math.max(4, size * 0.62 * m), ry = rx * 0.92;
    const soft = 0.08 + 0.85 * pct(sp.soft, 45), dark = pct(sp.dark, 80), lit = pct(sp.light, 50), beam = pct(sp.beam, 35);
    const ang = (sp.angle == null ? -25 : clamp(sp.angle, -80, 80)) * Math.PI / 180;
    // the light hits things at the depth it is aimed at; what stands further back gets less of it
    const x0 = Math.max(0, Math.round(cx - rx * 0.25)), x1 = Math.min(w, Math.round(cx + rx * 0.25) + 1), y0 = Math.max(0, Math.round(cy - ry * 0.25)), y1 = Math.min(h, Math.round(cy + ry * 0.25) + 1);
    const near = []; for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) near.push(F[y * w + x]);
    near.sort((a, b) => a - b); const at = near.length ? near[(near.length * 0.35) | 0] : 0.5, useDepth = pct(sp.depth, 70) * (src.subject || src.depthMap || src.depth ? 1 : 0);
    // the lamp: above the picture, leaning by Angle
    const dist = cy + h * 0.25, lx = cx + Math.tan(ang) * dist, ly = cy - dist, ax = cx - lx, ay = cy - ly, al = Math.hypot(ax, ay) || 1;
    const col = sp.hex && M.isHex(sp.hex) ? M.hexToRgb(sp.hex).map((v) => Math.pow(v / 255, 2.2)) : [1, 0.9, 0.74];
    const sh = new Float32Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, q = Math.hypot((x - cx) / rx, (y - cy) / ry);
      let pool = 1 - smooth(1 - soft, 1 + soft * 0.35, q);
      if (useDepth) pool *= 1 - useDepth * smooth(0.1, 0.4, F[i] - at);
      sh[i] = dark * (1 - pool) * 0.97;
      // beam: a cone from the lamp to the pool, brightest near the lamp, seen in front of the dark
      const t = ((x - lx) * ax + (y - ly) * ay) / (al * al), off = Math.abs((x - lx) * ay - (y - ly) * ax) / al, half = rx * clamp(t, 0.02, 1) * 0.95;
      const cone = t > 0 ? Math.pow(1 - smooth(0.1, 1, off / half), 1.3) * (1 - smooth(0.25, 1.2, t)) : 0;
      for (let k = 0; k < 3; k++) glow[k][i] = glow[k][i] * (1 - dark * (1 - pool) * 0.92) + lin[k][i] * col[k] * pool * lit * 2.4 + col[k] * cone * beam * 0.3;
    }
    put("Spotlight shadow", sh, null);
  }
  res.base = base;
  return res;
}

module.exports = { apply, wants, needsDepth, farField, darksMask, aim };
