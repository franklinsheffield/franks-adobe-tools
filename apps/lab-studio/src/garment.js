"use strict";
// Print Lab on shirts: separations for coloured and dark garments (screen print) and DTF film.
//  Screen print: white underbase plate + one plate per ink. The base goes only where the shirt is too dark for the
//    artwork; the inks are then separated against that base (Print.separate) and overprint it.
//  Choke pulls the white in from the edge of the print, but only where ink sits on top of it: plain white keeps its shape.
//  Trap spreads the lighter ink under a darker neighbour, so a small misregistration shows no white gap.
//  DTF: one full-colour PNG with hard transparency + the matching white plate (no spot inks).
const Print = require("./print.js");
const { hex } = Print;

const GARMENTS = [["Black", "#1A1A1A"], ["Charcoal", "#3C3D40"], ["Navy", "#1B2440"], ["Forest", "#1F3B2C"], ["Maroon", "#4F1A26"],
  ["Royal", "#1F4DA1"], ["Red", "#B3202C"], ["Brown", "#4A342A"], ["Heather Grey", "#A9ABAE"], ["Sand", "#D8C9AC"], ["White", "#FFFFFF"]]
  .map(([name, h]) => ({ name, hex: h }));
// starter ink sets for shirts (names from the ink library). "White only" prints the underbase plate as the design.
const SETS = [
  { name: "Red + Yellow + Blue", inks: ["Bright Red", "Yellow", "Medium Blue"] },
  { name: "Pink + Yellow + Aqua", inks: ["Fluorescent Pink", "Yellow", "Aqua"] },
  { name: "Orange + Teal", inks: ["Orange", "Teal"] },
  { name: "Red only", inks: ["Bright Red"] },
  { name: "White only", inks: [] }
];
const BASE = { name: "White underbase", hex: "#FFFFFF" };
// angle that stays at least 15 degrees from every ink angle in Print.ANGLES
const BASE_ANGLE = [45, 75, 45, 0, 30];
const MIN_DETAIL_MM = 0.5;   // DTF: finer lines and dots may not hold enough adhesive powder

const LIN = new Float32Array(256); for (let i = 0; i < 256; i++) { const c = i / 255; LIN[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
const SRGB = new Uint8Array(4097); for (let i = 0; i <= 4096; i++) { const l = i / 4096; SRGB[i] = Math.round(255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - 0.055)); }
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const srgb = (l) => SRGB[Math.round(clamp01(l) * 4096)];
const smooth = (a, b, v) => { const t = clamp01((v - a) / Math.max(1e-6, b - a)); return t * t * (3 - 2 * t); };
const ptToPx = (pt, dpi, scale) => (pt || 0) / 72 * dpi * (scale || 1);

// Pixel p of the artwork as it should look on the shirt (linear light, into out). Transparent = shirt.
// Colours only a little darker than the shirt (knock = 0..100, in 8-bit steps) become the shirt itself: no ink on them.
function target(src, p, g8, G, knock, out) {
  const o = p * 4, a = src.data[o + 3] / 255;
  let darker = 0, lighter = 0, diff = 0;
  for (let c = 0; c < 3; c++) {
    const v = src.data[o + c] * a + g8[c] * (1 - a);
    out[c] = LIN[Math.round(v)]; if (g8[c] - v > darker) darker = g8[c] - v; if (v - g8[c] > lighter) lighter = v - g8[c];
  }
  const keep = darker <= 0 ? 1 : Math.max(smooth(knock, knock * 2, darker), smooth(0, knock, lighter));   // lighter in some channel = a real colour
  for (let c = 0; c < 3; c++) {
    if (out[c] < G[c]) out[c] = G[c] + (out[c] - G[c]) * keep;
    const d = Math.abs(out[c] - G[c]); if (d > diff) diff = d;
  }
  return diff < 0.012 ? 0 : diff;   // 0 = leave the shirt bare (also drops JPEG noise in flat backgrounds)
}

// Table: artwork colour (33 steps per channel) -> [white, ink 1, ink 2, ...] amounts 0..255.
// Start with the least white that is bright enough in every channel, let Print.separate find the inks on top of it, then reset
// the white to the amount that best rebuilds the colour under those inks (least squares). Repeating this settles on a recipe
// that changes smoothly from one colour to the next, so gradients do not band. On strong shirt colours that can miss (grey on
// red needs cool ink on white), so a second pass starts from solid white and wins only where it is clearly closer.
const GRID = 33, ROUNDS = 10;
// squared error (square-root light) of amounts amt[o..] (white, inks; 0..255) for the linear colour t
function miss(amt, o, t, G, A) {
  let e = 0;
  for (let c = 0; c < 3; c++) { let v = G[c] + (1 - G[c]) * amt[o] / 255; for (let i = 0; i < A.length; i++) v *= 1 - amt[o + 1 + i] / 255 * A[i][c]; const d = Math.sqrt(v) - Math.sqrt(t[c]); e += d * d; }
  return e;
}
let cached = { key: "", lut: null };
function table(inkHex, garmentHex) {
  const key = inkHex.join() + garmentHex; if (cached.key === key) return cached.lut;
  const n = inkHex.length, G = hex(garmentHex).map((v) => LIN[v]), A = Print._internal.absorb(inkHex.map(hex), [255, 255, 255]), m = n + 1;
  const cells = GRID * GRID * GRID, at = (i) => LIN[Math.round(i * 255 / (GRID - 1))], rel = new Uint8Array(cells * 4).fill(255), start = new Float32Array(cells);
  const T = (q) => [at((q / (GRID * GRID)) | 0), at(((q / GRID) | 0) % GRID), at(q % GRID)];
  for (let q = 0; q < cells; q++) { const t = T(q); for (let c = 0; c < 3; c++) start[q] = Math.max(start[q], clamp01((t[c] - G[c]) / Math.max(1e-4, 1 - G[c]))); }
  const settle = (white) => {
    let k;
    for (let round = 0; round <= ROUNDS; round++) {
      for (let q = 0; q < cells; q++) { const t = T(q); for (let c = 0; c < 3; c++) rel[q * 4 + c] = srgb(t[c] / Math.max(1e-4, G[c] + (1 - G[c]) * white[q])); }
      k = Print.separate({ w: GRID, h: cells / GRID, c: 4, data: rel }, inkHex, "#FFFFFF");
      if (round === ROUNDS) break;
      for (let q = 0; q < cells; q++) {
        if (!white[q]) continue;
        const t = T(q); let num = 0, den = 0;
        for (let c = 0; c < 3; c++) {
          let I = 1; for (let i = 0; i < n; i++) I *= 1 - k[i][q] / 255 * A[i][c];
          const a = (1 - G[c]) * I; num += a * (t[c] - G[c] * I); den += a * a;
        }
        if (den > 1e-6) white[q] = clamp01(num / den);
      }
    }
    const lut = new Uint8Array(cells * m);
    for (let q = 0; q < cells; q++) { lut[q * m] = Math.round(white[q] * 255); for (let i = 0; i < n; i++) lut[q * m + 1 + i] = k[i][q]; }
    return lut;
  };
  const full = settle(start.map(() => 1)), lut = settle(start);   // the first white guess: solid / just enough
  for (let q = 0; q < cells; q++) { const t = T(q), e = miss(lut, q * m, t, G, A); if (e > 0.008 && miss(full, q * m, t, G, A) < e * 0.35) for (let i = 0; i < m; i++) lut[q * m + i] = full[q * m + i]; }
  cached = { key, lut }; return lut;
}
const solid = (v) => (v > 245 ? 255 : v < 6 ? 0 : v);   // a 97% screen only makes pinholes, a 2% one only specks
const dense = (v, pct) => Math.min(255, Math.round(solid(v) * (pct == null ? 100 : pct) / 100));

// src RGBA -> { base, planes }: coverage planes, 255 = full ink
function separate(src, job) {
  const g8 = hex(job.garment.hex), G = g8.map((v) => LIN[v]), N = src.w * src.h, n = job.inks.length, m = n + 1, T = [0, 0, 0];
  const base = new Uint8Array(N), planes = job.inks.map(() => new Uint8Array(N)), acc = new Float32Array(m), only = new Float32Array(m);
  const lut = n ? table(job.inks.map((k) => k.hex), job.garment.hex) : null, Y = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], yG = Y(G);
  const f = [0, 0, 0], i0 = [0, 0, 0], A = Print._internal.absorb(job.inks.map((k) => hex(k.hex)), [255, 255, 255]);
  for (let p = 0; p < N; p++) {
    if (!target(src, p, g8, G, job.knock, T)) continue;
    if (!n) { base[p] = dense(255 * clamp01((Y(T) - yG) / Math.max(1e-4, 1 - yG)), job.base.density); continue; }   // white only: follow the brightness
    for (let c = 0; c < 3; c++) { const v = srgb(T[c]) * (GRID - 1) / 255; i0[c] = Math.min(GRID - 2, v | 0); f[c] = v - i0[c]; }
    acc.fill(0);
    for (let q = 0; q < 8; q++) {
      const r = q >> 2, g = (q >> 1) & 1, b = q & 1, wt = (r ? f[0] : 1 - f[0]) * (g ? f[1] : 1 - f[1]) * (b ? f[2] : 1 - f[2]); if (!wt) continue;
      const o = (((i0[0] + r) * GRID + i0[1] + g) * GRID + i0[2] + b) * m; for (let i = 0; i < m; i++) acc[i] += lut[o + i] * wt;
    }
    // where neighbouring cells use different recipes their average is wrong, so take the closest one
    const e = miss(acc, 0, T, G, A);
    if (e > 0.008) {
      let pick = -1, pe = e * 0.35;
      for (let q = 0; q < 8; q++) { const o = (((i0[0] + (q >> 2)) * GRID + i0[1] + ((q >> 1) & 1)) * GRID + i0[2] + (q & 1)) * m, x = miss(lut, o, T, G, A); if (x < pe) { pe = x; pick = o; } }
      if (pick >= 0) for (let i = 0; i < m; i++) acc[i] = lut[pick + i];
    }
    // leave out faint ink nobody would see: it only makes stray dots around white and grey shapes
    let most = 0; for (let i = 1; i < m; i++) if (acc[i] > most) most = acc[i];
    if (most && most < 64) {   // white alone may do, set to the brightness that fits best
      let num = 0, den = 0; for (let c = 0; c < 3; c++) { num += (1 - G[c]) * (T[c] - G[c]); den += (1 - G[c]) * (1 - G[c]); }
      only[0] = 255 * clamp01(num / Math.max(1e-6, den)); if (miss(only, 0, T, G, A) < miss(acc, 0, T, G, A) + 0.0004) acc.set(only);
    }
    let now = -1;
    for (let i = 1; i < m; i++) {
      const keep = acc[i]; if (keep < 6 || keep > 20) continue;
      if (now < 0) now = miss(acc, 0, T, G, A);
      acc[i] = 0; const x = miss(acc, 0, T, G, A); if (x > now + 0.0002) acc[i] = keep; else now = x;
    }
    base[p] = dense(acc[0], job.base.density); for (let i = 0; i < n; i++) planes[i][p] = dense(acc[i + 1], job.inks[i].density);
  }
  return { base, planes };
}

// Two-pass chamfer distance (5 = one pixel, 7 = one diagonal) from every pixel to the nearest seed, capped.
// seed(p) -> true for seed pixels. edge = true: everything outside the picture is a seed too.
// carry (Uint8Array, optional) also spreads the value of the nearest seed.
function distance(w, h, seed, capPx, edge, carry) {
  const cap = Math.min(65000, Math.ceil(capPx * 5) + 7), d = new Uint16Array(w * h);
  for (let p = 0; p < d.length; p++) d[p] = seed(p) ? 0 : cap;
  const pull = (p, q, k) => { const v = d[q] + k; if (v < d[p]) { d[p] = v; if (carry) carry[p] = carry[q]; } };
  const rim = (p, x, y) => { if (edge && (x === 0 || y === 0 || x === w - 1 || y === h - 1) && d[p] > 5) d[p] = 5; };
  for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p++) {
    if (!d[p]) continue; rim(p, x, y);
    if (x) pull(p, p - 1, 5);
    if (y) { pull(p, p - w, 5); if (x) pull(p, p - w - 1, 7); if (x < w - 1) pull(p, p - w + 1, 7); }
  }
  for (let y = h - 1, p = w * h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--, p--) {
    if (!d[p]) continue;
    if (x < w - 1) pull(p, p + 1, 5);
    if (y < h - 1) { pull(p, p + w, 5); if (x < w - 1) pull(p, p + w + 1, 7); if (x) pull(p, p + w - 1, 7); }
  }
  return d;
}

// Pull the base in by r pixels from bare shirt, where inked(p) (0..1) says ink sits on top. Returns the share of white removed.
function choke(base, w, h, r, printed, inked) {
  if (!(r > 0)) return 0;
  const d = distance(w, h, (p) => !printed(p), r + 2, true);
  let before = 0, after = 0;
  for (let p = 0; p < base.length; p++) {
    if (!base[p]) continue;
    before += base[p];
    const cut = clamp01(r + 1 - d[p] / 5);   // whole pixels inside r go, a fractional r fades the last one
    if (cut > 0) base[p] = Math.round(base[p] * (1 - cut * inked(p)));
    after += base[p];
  }
  return before ? 1 - after / before : 0;
}

// Spread each solid ink by r pixels under any darker solid ink next to it.
function trap(planes, inks, w, h, r) {
  if (!(r > 0) || planes.length < 2) return planes;
  const light = inks.map((k) => Print.lightness(k.hex));
  return planes.map((pl, i) => {
    const darker = planes.filter((x, j) => light[j] < light[i]);
    if (!darker.length) return pl;
    const near = Uint8Array.from(pl), d = distance(w, h, (p) => pl[p] >= 160, r + 1, false, near), out = Uint8Array.from(pl);
    for (let p = 0; p < pl.length; p++) {
      if (!d[p] || d[p] > r * 5 + 2 || pl[p] >= 96) continue;   // already inked, or too far
      if (darker.some((x) => x[p] >= 160)) out[p] = near[p];
    }
    return out;
  });
}

// plates on the shirt: base covers the garment, inks multiply whatever is under them
function proof(baseMask, masks, inkHex, garmentHex, w, h) {
  const G = hex(garmentHex).map((v) => LIN[v]), A = Print._internal.absorb(inkHex.map(hex), [255, 255, 255]), out = new Uint8Array(w * h * 3);
  for (let p = 0; p < w * h; p++) {
    const u = baseMask ? baseMask[p] / 255 : 0;
    for (let c = 0; c < 3; c++) {
      let o = G[c] + (1 - G[c]) * u; for (let i = 0; i < masks.length; i++) o *= 1 - (masks[i][p] / 255) * A[i][c];
      out[p * 3 + c] = srgb(o);
    }
  }
  return out;
}

function baseAngle(job) { return job.base.angle == null ? BASE_ANGLE[Math.min(4, job.inks.length)] : job.base.angle; }

function check(job, info) {
  const warn = [], dot = Print.DOT_SCREENS.includes(job.screen), needsBase = Math.min(...hex(job.garment.hex)) < 250;
  if (job.on === "dtf") {
    if (job.dpi < 300) warn.push("DTF printers expect at least 300 DPI at print size.");
    if (dot) {
      const cell = 25.4 / job.lpi, pct = Math.round(100 * Math.PI * MIN_DETAIL_MM * MIN_DETAIL_MM / 4 / (cell * cell));
      if (pct > 50) warn.push("At " + job.lpi + " LPI, dots lighter than about " + Math.min(100, pct) + "% are under " + MIN_DETAIL_MM + " mm and may not hold adhesive. Lower LPI or use Solid.");
    } else if (job.screen !== "solid") warn.push("Dither pixels are far under " + MIN_DETAIL_MM + " mm and may not hold adhesive. Use Solid or a coarse halftone.");
  } else {
    const plates = job.inks.slice(); if (needsBase && job.base.density > 0) plates.unshift({ name: BASE.name, angle: baseAngle(job) });
    warn.push(...Print.check({ inks: plates, screen: job.screen, lpi: job.lpi, dpi: job.dpi, shirt: true }));
    if (dot && job.lpi > 65) warn.push("Screens finer than about 65 LPI need very fine mesh and are hard to hold on fabric. 35-55 LPI is safer.");
    if (!needsBase && !job.inks.length) warn.push("White ink will not show on a white shirt. Pick an ink or a darker shirt.");
    if (needsBase && !(job.base.density > 0)) warn.push("Underbase is off: these inks will look dark on this shirt.");
  }
  const px = ptToPx(job.choke, job.dpi);
  if (needsBase && !(job.choke > 0) && (job.inks.length || job.on === "dtf")) warn.push("No choke: white can show around the edges if the layers shift.");
  else if (job.choke > 0 && px < 1) warn.push("Choke is under one pixel at this DPI, so it barely changes the plate.");
  if (info && info.lost > 0.25) warn.push("Choke removes " + Math.round(info.lost * 100) + "% of the white: thin lines may lose their base. Lower the choke or print larger.");
  if (info && info.empty) warn.push("Nothing to print: the artwork matches the shirt colour. Lower Knock out or change the shirt.");
  return warn;
}

// Screen-print job: { on: "shirt", garment, inks, base: { density, angle }, choke, trap (points), knock, screen, lpi, dpi, scale }
// -> { plates: [{ name, hex, angle, density, mask, white }], proofRGB, warnings } in print order. scale as in Print.run.
async function runShirt(src, job, progress) {
  const { w, h } = src, sep = separate(src, job), base = sep.base, px = (pt) => ptToPx(pt, job.dpi, job.scale);
  const planes = trap(sep.planes, job.inks, w, h, px(job.trap));
  const top = new Uint8Array(w * h); for (const pl of sep.planes) for (let p = 0; p < top.length; p++) if (pl[p] > top[p]) top[p] = pl[p];
  const lost = choke(base, w, h, px(job.choke), (p) => base[p] > 10 || top[p] > 10, (p) => smooth(0.05, 0.25, top[p] / 255));
  const todo = job.inks.map((k, i) => ({ name: k.name, hex: k.hex, angle: k.angle, density: k.density, plane: planes[i] }));
  if (base.some((v) => v > 0)) todo.unshift({ name: BASE.name, hex: BASE.hex, angle: baseAngle(job), density: job.base.density, plane: base, white: true });
  const plates = [];
  for (let i = 0; i < todo.length; i++) {
    const k = todo[i]; if (progress) progress(i, todo.length, k.name);
    const mask = await Print.screen(k.plane, w, h, { screen: job.screen, lpi: job.lpi, angle: k.angle, dpi: job.dpi, pixel: job.pixel, scale: job.scale });
    plates.push({ name: k.name, hex: k.hex, angle: k.angle, density: k.density, white: !!k.white, mask });
  }
  const white = plates.find((k) => k.white), inks = plates.filter((k) => !k.white);
  return { plates, proofRGB: proof(white && white.mask, inks.map((k) => k.mask), inks.map((k) => k.hex), job.garment.hex, w, h),
    warnings: check(job, { lost, empty: !white && !top.some((v) => v > 10) }) };
}

// DTF job -> { colour: RGBA with alpha 0 or 255, plates: [white plate], proofRGB, warnings }
// "solid": everything that differs from the shirt prints opaque. Any other screen turns shading towards the shirt colour into
// open dots, so the shirt shows through instead of a sheet of white and black ink.
async function runDtf(src, job, progress) {
  const { w, h } = src, N = w * h, g8 = hex(job.garment.hex), G = g8.map((v) => LIN[v]), T = [0, 0, 0], solid = job.screen === "solid";
  const alpha = new Uint8Array(N), colour = new Uint8Array(N * 4);
  for (let p = 0; p < N; p++) {
    const a = src.data[p * 4 + 3];
    if (solid && a < 128) continue;
    if (!target(src, p, g8, G, job.knock, T)) continue;
    let u = 0;
    if (solid) {
      u = 1;   // opaque art colour (not blended with the shirt)
      for (let c = 0; c < 3; c++) colour[p * 4 + c] = a === 255 ? srgb(T[c]) : src.data[p * 4 + c];
    } else {
      for (let c = 0; c < 3; c++) u = Math.max(u, T[c] > G[c] ? (T[c] - G[c]) / Math.max(1e-4, 1 - G[c]) : (G[c] - T[c]) / Math.max(1e-4, G[c]));
      u = clamp01(u);
      for (let c = 0; c < 3; c++) colour[p * 4 + c] = srgb(G[c] + (T[c] - G[c]) / Math.max(1e-4, u));
    }
    alpha[p] = Math.round(u * 255);
  }
  if (progress) progress(0, 1, "film");
  const dots = solid ? alpha : await Print.screen(alpha, w, h, { screen: job.screen, lpi: job.lpi, angle: 45, dpi: job.dpi, pixel: job.pixel, scale: job.scale });
  const white = new Uint8Array(N), proofRGB = new Uint8Array(N * 3);
  let any = false;
  for (let p = 0; p < N; p++) {
    const on = dots[p] >= 128; if (on) { any = true; white[p] = 255; colour[p * 4 + 3] = 255; } else colour.fill(0, p * 4, p * 4 + 4);
    for (let c = 0; c < 3; c++) proofRGB[p * 3 + c] = on ? colour[p * 4 + c] : g8[c];
  }
  const inked = (p) => smooth(0.05, 0.25, 1 - Math.min(LIN[colour[p * 4]], LIN[colour[p * 4 + 1]], LIN[colour[p * 4 + 2]]));
  const lost = choke(white, w, h, ptToPx(job.choke, job.dpi, job.scale), (p) => alpha[p] > 10, inked);
  if (job.scale == null || job.scale >= 1) for (let p = 0; p < N; p++) white[p] = white[p] >= 128 ? 255 : 0;   // film has no greys
  return { colour, plates: [{ name: "White", hex: "#FFFFFF", white: true, mask: white }], proofRGB, warnings: check(job, { lost, empty: !any }) };
}
// the shirt / film part of a saved look, with anything missing or odd replaced by the default
function clean(p) {
  p = p || {}; const num = (v, lo, hi, def) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : def), g = p.garment || {}, b = p.base || {}, on = p.on === "shirt" || p.on === "dtf" ? p.on : "paper";
  const garment = /^#[0-9a-f]{6}$/i.test(g.hex) ? { name: String(g.name || "Own colour").slice(0, 40), hex: g.hex } : GARMENTS[0];
  return { on, garment, base: { density: num(b.density, 0, 150, 100), angle: num(b.angle, 0, 180, null) }, choke: num(p.choke, 0, 3, on === "dtf" ? 0.3 : 0.5), trap: num(p.trap, 0, 3, 0.3), knock: num(p.knock, 0, 100, 28) };
}
function run(src, job, progress) { return job.on === "dtf" ? runDtf(src, job, progress) : runShirt(src, job, progress); }

function notes(o) {
  const dtf = o.job.on === "dtf", J = o.job, dot = Print.DOT_SCREENS.includes(J.screen);
  const L = ["Lab Studio - Print Lab, " + (dtf ? "DTF film" : "shirt screen print"), "Made: " + new Date().toISOString().slice(0, 10), "",
    "Size: " + o.w + " x " + o.h + " px at " + J.dpi + " DPI (" + (o.w / J.dpi).toFixed(2) + " x " + (o.h / J.dpi).toFixed(2) + " in" + (dtf ? "" : ", plus margins") + ")",
    "Shirt: " + J.garment.name + " " + J.garment.hex, "Screen: " + (J.screen === "solid" ? "solid, no halftone" : J.screen + (dot ? " at " + J.lpi + " LPI" : " (dither, no angle)")),
    "Choke: " + J.choke + " pt" + (dtf ? "" : "   Trap: " + J.trap + " pt") + "   Knock out: " + J.knock, ""];
  if (dtf) {
    L.push("Files:", "  dtf-artwork.png  full colour, transparent background, no half-transparent pixels. Upload this to a DTF print service.",
      "  dtf-white.png    white ink plate (black = white ink), choked. Only for a RIP that takes its own white layer.", "",
      "Both files read the right way round. The RIP or print service mirrors them for film.");
  } else {
    L.push("Print order:");
    o.plates.forEach((k, i) => L.push("  " + (i + 1) + ". " + k.name + " " + k.hex + "  angle " + k.angle + "°  density " + k.density + "%  -> " + k.file + (k.white && o.plates.length > 1 ? "  (flash before the next ink)" : "")));
    L.push("", "Films are positives: black = ink. Print at 100% size, with no scaling or printer halftoning.");
    if (dot) L.push("Mesh guide: about 4 to 5 times the LPI, so " + Math.round(J.lpi * 4) + "-" + Math.round(J.lpi * 5) + " threads per inch.");
  }
  if (o.warnings.length) { L.push("", "Checks:"); o.warnings.forEach((w) => L.push("  ! " + w)); }
  L.push("", "Ink and shirt colours are approximate screen colours. Not yet tested on real film or fabric: print a test piece first.");
  return L.join("\n") + "\n";
}
module.exports = { GARMENTS, SETS, BASE, BASE_ANGLE, separate, run, clean, check, notes, proof, ptToPx, _internal: { distance, choke, trap, target } };
