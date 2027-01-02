"use strict";
// Effect masks: where in the picture one effect of the stack works. No DOM.
// The mask is always read from the picture that went into the stack, so effects above it never move it.
const Tone = require("./tone.js"), Target = require("./target.js");
const KINDS = [
  ["none", "Whole picture"], ["bright", "Bright areas"], ["dark", "Dark areas"], ["mid", "Middle tones"], ["colour", "One colour"], ["vivid", "Strong colours"],
  ["detail", "Detailed areas"], ["smooth", "Smooth areas"], ["oval", "Oval"], ["box", "Box"], ["linear", "Gradient"], ["stripes", "Stripes"], ["picture", "Mask picture"], ["target", "Target object"]
];
// which dials each kind shows
const D = (k, label, min, max, def, help) => ({ k, label, min, max, def, help });
const LEVEL = D("level", "Level", 0, 100, 50, "Where the mask starts. Higher = fewer areas."), SOFT = D("soft", "Soft edge", 0, 100, 25, "How gently the mask fades out."), FEATHER = D("feather", "Feather", 0, 100, 0, "Blurs the finished mask.");
const X = D("x", "Across", 0, 100, 50, "Position from left to right."), Y = D("y", "Down", 0, 100, 50, "Position from top to bottom."), W = D("w", "Width", 1, 200, 60, "Width as a share of the picture."), H = D("h", "Height", 1, 200, 60, "Height as a share of the picture."), ANGLE = D("angle", "Angle", -180, 180, 0, "Turns the shape, in degrees.");
const DIALS = {
  none: [], target: [D("grow", "Grow", -100, 100, 0, "Moves the edge of the cut-out out or in."), FEATHER], bright: [LEVEL, SOFT, FEATHER], dark: [LEVEL, SOFT, FEATHER], mid: [LEVEL, SOFT, FEATHER],
  colour: [D("range", "Range", 1, 100, 25, "How close a colour must be to the picked one."), SOFT, FEATHER], vivid: [LEVEL, SOFT, FEATHER],
  detail: [LEVEL, SOFT, FEATHER], smooth: [LEVEL, SOFT, FEATHER], oval: [X, Y, W, H, ANGLE, SOFT], box: [X, Y, W, H, ANGLE, SOFT],
  linear: [X, Y, ANGLE, D("soft", "Length", 0, 100, 50, "How long the fade is.")], stripes: [D("count", "Stripes", 1, 60, 8, "How many stripes fit across the picture."), D("level", "Thickness", 1, 99, 50, "How much of each stripe is covered."), ANGLE, SOFT], picture: [FEATHER]
};
// what is left around a target: [value, label]
const BEHIND = [["keep", "Keep"], ["clear", "Remove (transparent)"], ["black", "Black"], ["white", "White"]];
const HEX = /^#[0-9a-f]{6}$/i;
const val = (m, d) => (Number.isFinite(m[d.k]) ? Math.max(d.min, Math.min(d.max, m[d.k])) : d.def);
function clean(m) {
  if (!m || typeof m !== "object" || !DIALS[m.kind] || m.kind === "none") return null;
  const o = { kind: m.kind }; for (const d of DIALS[m.kind]) o[d.k] = val(m, d);
  if (m.invert) o.invert = true;
  if (m.kind === "target") {
    const p = m.point; if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) o.point = { x: Math.max(0, Math.min(100, p.x)), y: Math.max(0, Math.min(100, p.y)), at: Math.max(0, Math.round(p.at) || 0) };
    o.behind = BEHIND.some((b) => b[0] === m.behind) ? m.behind : "keep";
  }
  if (m.kind === "colour") o.colour = HEX.test(m.colour) ? m.colour : "#ff3030";
  if (m.kind === "picture") { const p = m.picture; if (!p || !(p.w > 0 && p.h > 0 && p.w * p.h <= 262144) || typeof p.b64 !== "string" || Buffer.from(p.b64, "base64").length !== p.w * p.h) return null; o.picture = { w: p.w, h: p.h, b64: p.b64, name: String(p.name || "picture").slice(0, 80) }; }
  return o;
}
const c01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v), ss = (v) => { v = c01(v); return v * v * (3 - 2 * v); };
const decoded = new Map();
function pic(p) { let d = decoded.get(p.b64); if (!d) { d = Buffer.from(p.b64, "base64"); if (decoded.size > 8) decoded.clear(); decoded.set(p.b64, d); } return d; }

// src: { w, h, data RGBA } -> Float32Array 0..1, or null when the effect covers everything
function make(src, mask) {
  const m = clean(mask); if (!m) return null;
  const { w, h, data } = src, n = w * h, out = new Float32Array(n), soft = Math.max(0.004, (m.soft || 0) / 100), lv = (m.level == null ? 50 : m.level) / 100;
  if (m.kind === "target") {   // found by src/target.js before the render. Not found (yet) = the effect covers everything
    const t = src.targets && src.targets[Target.keyOf(m.point)]; if (!t || t.length !== n) return null;
    let a = t; if (m.grow) { const r = Math.max(1, Math.round(Math.max(w, h) * Math.abs(m.grow) / 100 * 0.025)), b = Tone.boxBlur(Float32Array.from(t), w, h, r), at = m.grow > 0 ? 0.12 : 0.88; a = b.map((v) => ss((v - at) / 0.12 + 0.5)); }
    out.set(a);
  }
  const ramp = (v) => ss((v - lv) / soft + 0.5);
  const lum = (i) => (data[i * 4] * 0.2126 + data[i * 4 + 1] * 0.7152 + data[i * 4 + 2] * 0.0722) / 255;
  if (m.kind === "target") { /* done above */ }
  else if (m.kind === "bright") for (let i = 0; i < n; i++) out[i] = ramp(lum(i));
  else if (m.kind === "dark") for (let i = 0; i < n; i++) out[i] = ramp(1 - lum(i));
  else if (m.kind === "mid") for (let i = 0; i < n; i++) out[i] = ramp(1 - Math.abs(lum(i) - 0.5) * 2);
  else if (m.kind === "vivid") for (let i = 0; i < n; i++) out[i] = ramp((Math.max(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) - Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2])) / 255);
  else if (m.kind === "colour") {
    // distance in a luma / chroma space where chroma counts more, so shading on the same object still matches
    const v = parseInt(m.colour.slice(1), 16), yc = (r, g, b) => { const l = 0.299 * r + 0.587 * g + 0.114 * b; return [l * 0.35, (b - l) * 0.9, (r - l) * 1.1]; }, t = yc(v >> 16, (v >> 8) & 255, v & 255), lim = m.range / 100 * 220;
    for (let i = 0; i < n; i++) { const c = yc(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]); out[i] = ss((lim - Math.hypot(c[0] - t[0], c[1] - t[1], c[2] - t[2])) / Math.max(2, lim * soft * 1.5) + 0.5); }
  } else if (m.kind === "detail" || m.kind === "smooth") {
    const L = new Float32Array(n); for (let i = 0; i < n; i++) L[i] = lum(i);
    const r = Math.max(1, Math.round(Math.max(w, h) / 160)), lo = Tone.boxBlur(L, w, h, r), dev = Tone.boxBlur(Float32Array.from(L, (v, i) => Math.abs(v - lo[i])), w, h, r * 2);
    for (let i = 0; i < n; i++) { const v = c01(dev[i] * 9); out[i] = ramp(m.kind === "detail" ? v : 1 - v); }
  } else if (m.kind === "picture") {
    const p = m.picture, d = pic(p);
    for (let y = 0, i = 0; y < h; y++) { const fy = Math.max(0, Math.min(p.h - 1, (y + 0.5) * p.h / h - 0.5)), y0 = fy | 0, y1 = Math.min(p.h - 1, y0 + 1), ty = fy - y0;
      for (let x = 0; x < w; x++, i++) { const fx = Math.max(0, Math.min(p.w - 1, (x + 0.5) * p.w / w - 0.5)), x0 = fx | 0, x1 = Math.min(p.w - 1, x0 + 1), tx = fx - x0; out[i] = ((d[y0 * p.w + x0] * (1 - tx) + d[y0 * p.w + x1] * tx) * (1 - ty) + (d[y1 * p.w + x0] * (1 - tx) + d[y1 * p.w + x1] * tx) * ty) / 255; } }
  } else {
    const a = m.angle * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a), cx = (m.x == null ? 50 : m.x) / 100 * w, cy = (m.y == null ? 50 : m.y) / 100 * h, long = Math.max(w, h);
    const rx = (m.w || 60) / 200 * w, ry = (m.h || 60) / 200 * h;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, u = dx * cs + dy * sn, v = -dx * sn + dy * cs;
      if (m.kind === "oval") out[i] = ss((1 - Math.hypot(u / rx, v / ry)) / soft + 0.5);
      else if (m.kind === "box") out[i] = ss((1 - Math.max(Math.abs(u) / rx, Math.abs(v) / ry)) / soft + 0.5);
      else if (m.kind === "linear") out[i] = ss(-v / (soft * long) + 0.5);   // angle 0 = effect at the top, fading down
      else { const p = u / w * m.count, f = p - Math.floor(p), e = Math.min(1, soft) * Math.min(lv, 1 - lv); out[i] = ss((lv / 2 - Math.abs(f - 0.5)) / Math.max(0.01, e) + 0.5); }
    }
  }
  const res = m.feather ? Tone.boxBlur(out, w, h, Math.max(1, Math.round(Math.max(w, h) * m.feather / 100 * 0.06))) : out;
  if (m.invert) for (let i = 0; i < n; i++) res[i] = 1 - res[i];
  return res;
}
// under where the mask is 0, over where it is 1 (both RGB bytes)
function lerp(under, over, M) { const out = new Uint8Array(over.length); for (let i = 0; i < M.length; i++) for (let c = 0; c < 3; c++) { const u = under[i * 3 + c]; out[i * 3 + c] = Math.round(u + (over[i * 3 + c] - u) * M[i]); } return out; }
module.exports = { KINDS, DIALS, BEHIND, clean, make, lerp };
