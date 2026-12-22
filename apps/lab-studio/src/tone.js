"use strict";
// Tone and colour for the whole picture, before the effects ("Prepare") and after them ("Finish"). No DOM.
// Every dial is 0 in the middle or 0 = off, so settings that are all 0 return the picture untouched.
const DIALS = [
  { k: "exposure", label: "Exposure", min: -100, help: "Brighter or darker, like a camera's exposure. 100 = two stops." },
  { k: "contrast", label: "Contrast", min: -100, help: "Pushes darks and lights apart, or closer together." },
  { k: "highlights", label: "Highlights", min: -100, help: "Only the bright parts: lift or pull back." },
  { k: "shadows", label: "Shadows", min: -100, help: "Only the dark parts: open up or deepen." },
  { k: "whites", label: "White point", min: -100, help: "Where pure white starts. Up = more pixels reach white." },
  { k: "blacks", label: "Black point", min: -100, help: "Where pure black starts. Down = more pixels reach black, up = faded blacks." },
  { k: "warmth", label: "Warmth", min: -100, help: "Cool blue to warm orange." },
  { k: "tint", label: "Tint", min: -100, help: "Green to magenta." },
  { k: "saturation", label: "Saturation", min: -100, help: "All colours. -100 is black and white." },
  { k: "vibrance", label: "Vibrance", min: -100, help: "Boosts dull colours first and leaves strong ones alone." },
  { k: "hue", label: "Hue shift", min: -180, max: 180, help: "Turns every colour around the colour wheel, in degrees." },
  { k: "sharpen", label: "Sharpen", min: 0, help: "Crisper edges." },
  { k: "clarity", label: "Clarity", min: -100, help: "Local contrast. Up = gritty, down = dreamy." },
  { k: "blur", label: "Blur", min: 0, help: "Softens the whole picture. Before the effects it gives cleaner shapes." },
  { k: "fade", label: "Fade", min: 0, help: "Washes the picture out like an old print." },
  { k: "vignette", label: "Vignette", min: -100, help: "Down darkens the corners, up lightens them." },
  { k: "grain", label: "Grain", min: 0, help: "Film grain. Size follows the full-size picture, so the preview matches the export." },
  { k: "posterize", label: "Posterize", min: 0, help: "Fewer steps between dark and light. 0 = off, 100 = two steps." }
];
const SWITCHES = [{ k: "invert", label: "Invert", help: "Swaps dark and light, like a negative." }];
const DEFAULTS = Object.assign(Object.fromEntries(DIALS.map((d) => [d.k, 0])), Object.fromEntries(SWITCHES.map((s) => [s.k, false])));
const defaults = () => Object.assign({}, DEFAULTS);
const active = (T) => !!T && Object.keys(DEFAULTS).some((k) => T[k]);
const range = (d) => ({ min: d.min, max: d.max == null ? 100 : d.max });
// any file's values -> safe values
function clean(T) {
  const o = defaults(); if (!T || typeof T !== "object") return o;
  for (const d of DIALS) if (Number.isFinite(T[d.k])) { const r = range(d); o[d.k] = Math.max(r.min, Math.min(r.max, T[d.k])); }
  for (const s of SWITCHES) o[s.k] = !!T[s.k];
  return o;
}

const c01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
// one curve for exposure, points, contrast, shadows, highlights, posterize, fade and invert (0..1 -> 0..1)
function curve(T) {
  const lut = new Float32Array(1025), gain = Math.pow(2, T.exposure / 50), lo = -T.blacks / 100 * 0.25, hi = 1 - T.whites / 100 * 0.25, k = Math.pow(2, T.contrast / 50);
  for (let i = 0; i <= 1024; i++) {
    let v = i / 1024;
    if (T.exposure) v = gain > 1 ? 1 - Math.pow(1 - v, gain) : v * gain;   // brighter rolls off instead of clipping
    v = c01((v - lo) / (hi - lo));
    if (T.contrast) v = v < 0.5 ? 0.5 * Math.pow(2 * v, k) : 1 - 0.5 * Math.pow(2 - 2 * v, k);
    if (T.shadows) v = c01(v + T.shadows / 100 * 0.9 * v * Math.pow(1 - v, 3) * 2);
    if (T.highlights) v = c01(v + T.highlights / 100 * 0.9 * (1 - v) * Math.pow(v, 3) * 2);
    if (T.posterize) { const n = Math.max(2, Math.round(2 + Math.pow(1 - T.posterize / 100, 2) * 30)); v = Math.round(v * (n - 1)) / (n - 1); }
    if (T.fade) v = v * (1 - 0.4 * T.fade / 100) + 0.22 * T.fade / 100;
    lut[i] = T.invert ? 1 - v : v;
  }
  return lut;
}
function boxBlur(ch, w, h, r) {   // two passes of a running mean per direction
  if (r < 1) return ch;
  let a = ch, b = new Float32Array(ch.length);
  const line = (src, dst, n, stride, off) => {
    const at = (i) => src[off + (i < 0 ? 0 : i >= n ? n - 1 : i) * stride], k = 1 / (2 * r + 1); let s = 0;
    for (let i = -r; i <= r; i++) s += at(i);
    for (let i = 0; i < n; i++) { dst[off + i * stride] = s * k; s += at(i + r + 1) - at(i - r); }
  };
  for (let p = 0; p < 2; p++) {
    for (let y = 0; y < h; y++) line(a, b, w, 1, y * w);
    if (a === ch) a = new Float32Array(ch.length);
    for (let x = 0; x < w; x++) line(b, a, h, w, x);
  }
  return a;
}
// the picture's pixels in the full-size file decide the grain, so preview and export show the same pattern
function noise(x, y) { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 - 0.5; }

// img: { w, h, c: 4, data } -> a new image of the same shape. full: size of the full picture.
function apply(img, T, full) {
  if (!active(T)) return img;
  const { w, h, data } = img, n = w * h, out = new Uint8Array(n * 4), lut = curve(T), F = full || img, scale = F.w / w;
  const R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n), longest = Math.max(w, h);
  const warm = T.warmth / 100 * 0.18, tint = T.tint / 100 * 0.14, sat = 1 + T.saturation / 100, vib = T.vibrance / 100;
  const a = T.hue * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a);
  // hue rotation around the grey axis, keeping luma
  const M = [0.213 + cs * 0.787 - sn * 0.213, 0.715 - cs * 0.715 - sn * 0.715, 0.072 - cs * 0.072 + sn * 0.928, 0.213 - cs * 0.213 + sn * 0.143, 0.715 + cs * 0.285 + sn * 0.140, 0.072 - cs * 0.072 - sn * 0.283, 0.213 - cs * 0.213 - sn * 0.787, 0.715 - cs * 0.715 + sn * 0.715, 0.072 + cs * 0.928 + sn * 0.072];
  for (let i = 0; i < n; i++) {
    let r = lut[Math.round(data[i * 4] / 255 * 1024)], g = lut[Math.round(data[i * 4 + 1] / 255 * 1024)], b = lut[Math.round(data[i * 4 + 2] / 255 * 1024)];
    r = c01(r * (1 + warm + tint * 0.5)); g = c01(g * (1 - tint)); b = c01(b * (1 - warm + tint * 0.5));
    if (T.hue) { const x = r, y = g, z = b; r = c01(M[0] * x + M[1] * y + M[2] * z); g = c01(M[3] * x + M[4] * y + M[5] * z); b = c01(M[6] * x + M[7] * y + M[8] * z); }
    if (sat !== 1 || vib) {
      const l = 0.2126 * r + 0.7152 * g + 0.0722 * b, mx = Math.max(r, g, b), mn = Math.min(r, g, b), s = sat * (1 + vib * (1 - (mx - mn)) * (mx - mn > 0.004 ? 1 : 0));
      r = c01(l + (r - l) * s); g = c01(l + (g - l) * s); b = c01(l + (b - l) * s);
    }
    R[i] = r; G[i] = g; B[i] = b;
  }
  const chans = [R, G, B].map((ch) => {
    if (T.blur) ch = boxBlur(ch, w, h, Math.max(1, Math.round(longest * T.blur / 100 * 0.02)));
    if (T.clarity) { const lo = boxBlur(ch, w, h, Math.max(1, Math.round(longest * 0.02))), k = T.clarity / 100 * 0.8, src = ch; ch = Float32Array.from(src, (v, i) => c01(v + (v - lo[i]) * k)); }
    if (T.sharpen) { const lo = boxBlur(ch, w, h, Math.max(1, Math.round(longest / 1200))), k = T.sharpen / 100 * 2, src = ch; ch = Float32Array.from(src, (v, i) => c01(v + (v - lo[i]) * k)); }
    return ch;
  });
  const vg = T.vignette / 100, gr = T.grain / 100 * 0.45, cell = Math.max(1, Math.max(F.w, F.h) / 1600);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    let add = 0, mul = 1;
    if (vg) { const dx = (x + 0.5) / w * 2 - 1, dy = (y + 0.5) / h * 2 - 1, d = c01(((dx * dx + dy * dy) / 2 - 0.15) / 0.85), s = d * d * (3 - 2 * d); if (vg < 0) mul = 1 + vg * s; else add = vg * s; }
    const gn = gr ? noise(Math.floor(x * scale / cell), Math.floor(y * scale / cell)) * gr : 0;
    for (let c = 0; c < 3; c++) { let v = chans[c][i]; v = v * mul + (1 - v) * add; if (gn) v += gn * (0.4 + 1.2 * Math.min(v, 1 - v)); out[i * 4 + c] = Math.round(c01(v) * 255); }
    out[i * 4 + 3] = data[i * 4 + 3];
  }
  return { w, h, c: 4, data: out };
}
module.exports = { DIALS, SWITCHES, DEFAULTS, defaults, active, clean, range, apply, boxBlur };
