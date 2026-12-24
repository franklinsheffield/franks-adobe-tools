"use strict";
// Print Lab: colour artwork -> one screened plate per ink (Riso drums or screen-print screens).
//  1. separate(): per pixel, find how much of each ink (0..1) best rebuilds the colour when the inks multiply
//     on the paper (subtractive overprint, solved in linear light through a 33^3 lookup table).
//  2. screen(): each ink's coverage goes through the Dithers Lab engine (mono mode) with its own screen angle.
//  3. proof(): the screened plates overprinted on the paper colour, as it should look printed.
//  4. sheet(): one greyscale sheet per ink (black = ink) with margin, registration marks and the ink name.
const path = require("path");
const PNG = require(path.join(__dirname, "..", "engines", "core", "png.js"));
const FONT = require(path.join(__dirname, "..", "engines", "core", "pixfont.js"));
const T = require("./tools.js");

const ANGLES = { 1: [45], 2: [15, 75], 3: [15, 75, 45], 4: [15, 75, 0, 45] };
const DOT_SCREENS = ["round", "ellipse", "diamond", "square", "line", "cross", "hex"];

function hex(h) { const n = parseInt(String(h).replace("#", ""), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
const LIN = new Float32Array(256); for (let i = 0; i < 256; i++) { const c = i / 255; LIN[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
function toLin(v) { return LIN[Math.max(0, Math.min(255, Math.round(v)))]; }
function toSrgb(l) { l = Math.max(0, Math.min(1, l)); return Math.round(255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - 0.055)); }

// absorption of each ink per channel relative to the paper (linear light): 0 = no effect, 1 = blocks all light
function absorb(inks, paper) {
  const P = paper.map(toLin);
  return inks.map((ink) => ink.map((v, c) => Math.max(0, Math.min(1, 1 - toLin(v) / Math.max(1e-4, P[c])))));
}
// best ink amounts for one linear target colour (coordinate descent on a 0..1 grid, then refine)
function solve(target, P, A, k) {
  const n = A.length;
  const err = () => { let e = 0; for (let c = 0; c < 3; c++) { let o = P[c]; for (let i = 0; i < n; i++) o *= 1 - k[i] * A[i][c]; const d = Math.sqrt(o) - Math.sqrt(target[c]); e += d * d; } return e; };
  for (let sweep = 0; sweep < 4; sweep++) {
    for (let i = 0; i < n; i++) {
      let best = k[i], be = Infinity;
      const step = sweep < 2 ? 1 / 16 : 1 / 64, lo = sweep < 2 ? 0 : Math.max(0, k[i] - 1 / 16), hi = sweep < 2 ? 1 : Math.min(1, k[i] + 1 / 16);
      for (let v = lo; v <= hi + 1e-9; v += step) { k[i] = v; const e = err(); if (e < be) { be = e; best = v; } }
      k[i] = best;
    }
  }
  return k;
}
const G = 33;
let lastLUT = { key: "", lut: null };   // the same inks and paper are asked for again and again (previews, batch, shirts)
function buildLUT(inks, paper) {
  const key = inks.join("|") + "/" + paper; if (lastLUT.key === key) return lastLUT.lut;
  const A = absorb(inks, paper), P = paper.map(toLin), n = inks.length, lut = new Float32Array(G * G * G * n);
  const k = new Array(n).fill(0);
  for (let r = 0; r < G; r++) for (let g = 0; g < G; g++) for (let b = 0; b < G; b++) {
    const t = [toLin(r * 255 / (G - 1)), toLin(g * 255 / (G - 1)), toLin(b * 255 / (G - 1))];
    solve(t, P, A, k);   // warm start from the neighbour
    const o = ((r * G + g) * G + b) * n; for (let i = 0; i < n; i++) lut[o + i] = k[i];
  }
  lastLUT = { key, lut }; return lut;
}
// src RGBA -> coverage planes (Uint8, 255 = full ink). density[i] scales ink i (100 = as solved)
function separate(src, inkHex, paperHex, density) {
  const inks = inkHex.map(hex), paper = hex(paperHex), n = inks.length, lut = buildLUT(inks, paper);
  const N = src.w * src.h, planes = inks.map(() => new Uint8Array(N)), s = (G - 1) / 255, acc = new Float32Array(n);
  for (let p = 0; p < N; p++) {
    const a = src.data[p * 4 + 3] / 255;
    const rgb = [0, 1, 2].map((c) => src.data[p * 4 + c] * a + paper[c] * (1 - a));   // transparent = bare paper
    const fr = rgb[0] * s, fg = rgb[1] * s, fb = rgb[2] * s;
    const r0 = Math.min(G - 2, fr | 0), g0 = Math.min(G - 2, fg | 0), b0 = Math.min(G - 2, fb | 0), tr = fr - r0, tg = fg - g0, tb = fb - b0;
    acc.fill(0);
    for (let dr = 0; dr < 2; dr++) for (let dg = 0; dg < 2; dg++) for (let db = 0; db < 2; db++) {
      const w = (dr ? tr : 1 - tr) * (dg ? tg : 1 - tg) * (db ? tb : 1 - tb); if (!w) continue;
      const o = (((r0 + dr) * G + g0 + dg) * G + b0 + db) * n;
      for (let i = 0; i < n; i++) acc[i] += lut[o + i] * w;
    }
    for (let i = 0; i < n; i++) planes[i][p] = Math.max(0, Math.min(255, Math.round(acc[i] * 255 * ((density && density[i] != null ? density[i] : 100) / 100))));
  }
  return planes;
}
// coverage plane -> screened ink mask through the Dithers engine. opts: { screen, lpi, angle, dpi, pixel }
async function screen(plane, w, h, opts) {
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) { const v = 255 - plane[i]; data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v; data[i * 4 + 3] = 255; }
  const dot = DOT_SCREENS.includes(opts.screen);
  const P = T.merge("dithers-brew", T.defaults("dithers-brew"), {
    engine: dot ? "halftone" : "dither", algo: dot ? { halftone: opts.screen } : { dither: opts.screen },
    mode: "mono", lpi: opts.lpi, angle: opts.angle, pixel: opts.pixel || 1, aa: !!opts.aa, mono: { ink: "#000000", paper: "" }
  });
  P.ppi = opts.dpi || 300; P.scale = opts.scale || 1;
  const res = await T.load("dithers-brew").engine.render({ w, h, c: 4, data }, P, {});
  return res.layers[0].mask;
}
// plates overprinted on paper (linear-light multiply) -> RGB bytes
function proof(masks, inkHex, paperHex, w, h) {
  const inks = inkHex.map(hex), paper = hex(paperHex), A = absorb(inks, paper), P = paper.map(toLin), out = new Uint8Array(w * h * 3);
  for (let p = 0; p < w * h; p++) for (let c = 0; c < 3; c++) {
    let o = P[c]; for (let i = 0; i < masks.length; i++) o *= 1 - (masks[i][p] / 255) * A[i][c];
    out[p * 3 + c] = toSrgb(o);
  }
  return out;
}
// warnings for a set of plates. inks: [{ name, angle }], screen, lpi, dpi
function check(o) {
  const warn = [], dot = DOT_SCREENS.includes(o.screen);
  if (dot && o.inks.length > 1) {
    const period = o.screen === "line" ? 180 : 90;
    for (let i = 0; i < o.inks.length; i++) for (let j = i + 1; j < o.inks.length; j++) {
      let d = Math.abs(o.inks[i].angle - o.inks[j].angle) % period; d = Math.min(d, period - d);
      if (d < 15) warn.push(o.inks[i].name + " and " + o.inks[j].name + " screens are " + Math.round(d) + "° apart: moiré risk (keep 30° apart; 15° minimum).");
    }
  }
  if (dot) {
    const cell = o.dpi / o.lpi;
    if (cell < 4) warn.push("LPI " + o.lpi + " at " + o.dpi + " DPI leaves " + cell.toFixed(1) + " pixels per dot: too few to hold tones. Raise DPI or lower LPI.");
    if (o.lpi > 85 && !o.shirt) warn.push("Screens finer than about 85 LPI often fill in on Riso drums. Test-print first.");
  }
  if (o.inks.length > 4 && !o.shirt) warn.push("More than 4 inks: most Riso machines print 1-2 drums per pass.");
  return warn;
}
// one greyscale sheet per plate: margin, corner registration marks, ink name + angle along the bottom
function sheet(mask, w, h, opts) {
  const m = opts.margin == null ? Math.round((opts.dpi || 300) * 0.25) : opts.margin, W = w + m * 2, H = h + m * 2;
  const g = new Uint8Array(W * H).fill(255);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[(y + m) * W + x + m] = 255 - mask[y * w + x];
  if (opts.marks !== false && m >= 12) {
    const r = Math.max(4, Math.round(m * 0.28)), t = Math.max(1, Math.round(r / 8));
    const put = (x, y) => { if (x >= 0 && y >= 0 && x < W && y < H) g[y * W + x] = 0; };
    for (const [cx, cy] of [[m / 2, m / 2], [W - m / 2, m / 2], [m / 2, H - m / 2], [W - m / 2, H - m / 2]].map((p) => p.map(Math.round))) {
      for (let d = -r - t * 2; d <= r + t * 2; d++) for (let k = -Math.floor(t / 2); k <= Math.floor(t / 2); k++) { put(cx + d, cy + k); put(cx + k, cy + d); }
      for (let a = 0; a < 720; a++) { const ang = a / 720 * Math.PI * 2; for (let k = 0; k < t; k++) put(Math.round(cx + Math.cos(ang) * (r * 0.6 + k)), Math.round(cy + Math.sin(ang) * (r * 0.6 + k))); }
    }
  }
  if (opts.label && m >= 12) {
    const f = FONT.maskFor(String(opts.label).toUpperCase(), "label"), sc = Math.max(1, Math.floor(m * 0.3 / f.H));
    const ox = m, oy = H - m + Math.round((m - f.H * sc) / 2);
    for (let y = 0; y < f.H * sc; y++) for (let x = 0; x < f.W * sc && ox + x < W - m; x++) if (f.m[((y / sc) | 0) * f.W + ((x / sc) | 0)]) g[(oy + y) * W + ox + x] = 0;
  }
  return { w: W, h: H, grey: g };
}
// PNG (8-bit grey, RGB or RGBA) with a pHYs chunk so print apps open it at the right size.
// Uses zlib (compressed; plates shrink ~20x) and falls back to the suite's stored-deflate encoder without it.
let zlib = null; try { zlib = require("zlib"); } catch (e) { zlib = null; }
function chunk(type, body) {
  const c = new Uint8Array(12 + body.length), dv = new DataView(c.buffer);
  dv.setUint32(0, body.length); for (let i = 0; i < 4; i++) c[4 + i] = type.charCodeAt(i); c.set(body, 8);
  dv.setUint32(8 + body.length, PNG.crc32(c, 4, 8 + body.length)); return c;
}
function png(data, w, h, channels, dpi) {
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])];
  if (!zlib) {
    let rgb = data;
    if (channels === 1) { rgb = new Uint8Array(w * h * 3); for (let i = 0; i < w * h; i++) rgb[i * 3] = rgb[i * 3 + 1] = rgb[i * 3 + 2] = data[i]; channels = 3; }
    const base = PNG.encodePNG(rgb, w, h, channels);
    if (!dpi) return base;
    const ppm = Math.round(dpi / 0.0254), b = new Uint8Array(9), dv = new DataView(b.buffer); dv.setUint32(0, ppm); dv.setUint32(4, ppm); b[8] = 1;
    const ph = chunk("pHYs", b), out = new Uint8Array(base.length + ph.length); out.set(base.subarray(0, 33), 0); out.set(ph, 33); out.set(base.subarray(33), 33 + ph.length);
    return out;
  }
  const ih = new Uint8Array(13), iv = new DataView(ih.buffer);
  iv.setUint32(0, w); iv.setUint32(4, h); ih[8] = 8; ih[9] = channels === 1 ? 0 : channels === 4 ? 6 : 2;
  parts.push(chunk("IHDR", ih));
  if (dpi) { const ppm = Math.round(dpi / 0.0254), b = new Uint8Array(9), dv = new DataView(b.buffer); dv.setUint32(0, ppm); dv.setUint32(4, ppm); b[8] = 1; parts.push(chunk("pHYs", b)); }
  // filter: Sub for every row (cheap and good for flat plates and photos)
  const row = w * channels, raw = new Uint8Array(h * (row + 1));
  for (let y = 0; y < h; y++) {
    const o = y * (row + 1), s0 = y * row; raw[o] = 1;
    for (let x = 0; x < row; x++) raw[o + 1 + x] = (data[s0 + x] - (x >= channels ? data[s0 + x - channels] : 0)) & 255;
  }
  parts.push(chunk("IDAT", new Uint8Array(zlib.deflateSync(raw, { level: 6 }))), chunk("IEND", new Uint8Array(0)));
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let p = 0; for (const c of parts) { out.set(c, p); p += c.length; }
  return out;
}
function notes(o) {
  const L = ["Lab Studio - Print Lab separation", "Made: " + new Date().toISOString().slice(0, 10), "",
    "Size: " + o.w + " x " + o.h + " px at " + o.dpi + " DPI (" + (o.w / o.dpi).toFixed(2) + " x " + (o.h / o.dpi).toFixed(2) + " in, plus margins)",
    "Paper: " + o.paper.name + " " + o.paper.hex, "Screen: " + o.screen + (DOT_SCREENS.includes(o.screen) ? " at " + o.lpi + " LPI" : " (dither, no angle)"), "",
    "Print order (light to dark is usual for Riso):"];
  o.inks.forEach((k, i) => L.push("  " + (i + 1) + ". " + k.name + " " + k.hex + "  angle " + k.angle + "°  density " + k.density + "%  -> " + k.file));
  if (o.warnings.length) { L.push("", "Checks:"); o.warnings.forEach((w) => L.push("  ! " + w)); }
  L.push("", "Ink colours are approximate screen colours. Check a printed swatch.");
  return L.join("\n") + "\n";
}
function lightness(h) { const [r, g, b] = hex(h); return 0.299 * r + 0.587 * g + 0.114 * b; }
// full job: returns { masks, proofRGB, warnings }. job: { inks:[{name,hex,angle,density}], paper:{name,hex}, screen, lpi, dpi, pixel, scale }
// scale < 1 = a preview of the full-size job (screens drawn at the same physical size, just with fewer pixels)
async function run(src, job, progress) {
  const inkHex = job.inks.map((k) => k.hex), planes = separate(src, inkHex, job.paper.hex, job.inks.map((k) => k.density));
  const masks = [];
  for (let i = 0; i < planes.length; i++) {
    if (progress) progress(i, planes.length, job.inks[i].name);
    masks.push(await screen(planes[i], src.w, src.h, { screen: job.screen, lpi: job.lpi, angle: job.inks[i].angle, dpi: job.dpi, pixel: job.pixel, scale: job.scale }));
  }
  return { planes, masks, proofRGB: proof(masks, inkHex, job.paper.hex, src.w, src.h), warnings: check(job) };
}
module.exports = { ANGLES, DOT_SCREENS, separate, screen, proof, check, sheet, png, notes, run, lightness, hex, _internal: { solve, absorb, buildLUT } };
