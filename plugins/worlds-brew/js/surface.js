"use strict";
// Frank's Worlds Brew: surface layers. Each object can carry a stack of bitmap layers over its base material,
// like Photoshop layers: how the picture wraps (box, cylinder, sphere, top-down or the model's own UVs), tiles,
// offset, rotation, opacity, blend mode, a mask (height, slope or a mask bitmap), relief (bump), shine and glow.
// A painted layer (paint.js) also carries L.pbr: height (red + alpha), roughness (green) and metal (blue) for every dot.
// A model's own surface (modelskin.js, L.nrm) keeps the lean of its relief there instead of a height: the GPU view, films and
// Cinema show it; the ray tracer takes its colour, roughness and metal.
// This file is the reference maths used by the CPU ray tracer; the app's GPU view runs the same steps in GLSL
// (apps/worlds-brew-app/renderer/surfaces.js), so the two agree.

const WRAPS = ["Box", "Cylinder", "Sphere", "Top", "UV"];
const BLENDS = ["Normal", "Multiply", "Screen", "Overlay", "Add", "Relief"];   // Relief: the picture only shapes the bump (height maps), no colour
const MASKS = ["None", "Height", "Slope", "Bitmap"];
const SM = require("./surfacemotion.js");   // layers that move by themselves
let LID = 1;

function layer(extra) {
  return Object.assign({ id: LID++, on: true, name: "Layer", img: null, wrap: "Box", tile: 1, ox: 0, oy: 0, rot: 0, opacity: 100, blend: "Normal",
    mask: "None", lo: 0, hi: 1, soft: 0.1, inv: false, mimg: null, bump: 0, shine: false, rough: 0.5, metal: 0, glow: 0 }, SM.DEFAULTS, extra || {});
}
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, x) => { if (b <= a) return x < a ? 0 : 1; const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// the object's box for the projections: centre + half-size in local metres (before rotation)
function frame(o) {
  const s = o.s || 1, ax = o.sx || 1, ay = o.sy || 1, az = o.sz || 1;
  if (o.type === "terrain") return { c: [0, (o.h || 1) / 2, 0], e: [s, Math.max(0.01, (o.h || 1) / 2), s] };
  if (o.type === "torus") return { c: [0, 0, 0], e: [s * ax, 0.28 * s * ay, s * az] };
  if (o.type === "mesh" && o.mesh) { const hy = o.mesh.hy || 1; return { c: [0, 0, 0], e: [s * ax, s * ay * hy, s * az] }; }
  return { c: [0, 0, 0], e: [s * ax, s * ay, s * az] };
}

// bilinear, repeating sample of an RGBA picture ({ w, h, d }); v = 1 is the top row. Returns [r, g, b, a] 0..1
function sample(T, u, v, out) {
  const x = (u - Math.floor(u)) * T.w - 0.5, y = (1 - (v - Math.floor(v))) * T.h - 0.5;
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, W = T.w, H = T.h, d = T.d;
  const i = (xx, yy) => ((((yy % H) + H) % H) * W + (((xx % W) + W) % W)) * 4;
  const a = i(x0, y0), b = i(x0 + 1, y0), c = i(x0, y0 + 1), e = i(x0 + 1, y0 + 1);
  for (let k = 0; k < 4; k++) out[k] = ((d[a + k] * (1 - fx) + d[b + k] * fx) * (1 - fy) + (d[c + k] * (1 - fx) + d[e + k] * fx) * fy) / 255;
  return out;
}
// tile, rotate (degrees, around the picture's centre) and offset (fraction of a tile)
const STILL = SM.at({}); let now = STILL, phase = 0; const bent = [0, 0, 0];   // how the layer being read moves at this moment
function place(L, u, v) {
  const p = spot(L, u, v); if (!now.kind) return p; if (now.kind < 2 || now.kind > 3) return [p[0] + now.ox, p[1] + now.oy];
  SM.bend(now, p[0], p[1], bent, phase); return [bent[0], bent[1]];
}
function spot(L, u, v) {
  const r = (L.rot || 0) * Math.PI / 180, cs = Math.cos(r), sn = Math.sin(r), t = L.tile || 1, x = u - 0.5, y = v - 0.5;
  return [(cs * x - sn * y) * t + 0.5 + (L.ox || 0), (sn * x + cs * y) * t + 0.5 + (L.oy || 0)];
}
// sample a picture through the layer's wrap. q = local position / half-size (-1..1), n = local normal, uv = model UVs or null
function wrapSample(L, T, q, n, uv, out) {
  if (now.kind !== 2) { phase = now.ph; return wrapAt(L, T, q, n, uv, out); }
  const [a, b, k] = SM.pair(now), two = [0, 0, 0, 0]; phase = a; wrapAt(L, T, q, n, uv, out); phase = b; wrapAt(L, T, q, n, uv, two); for (let j = 0; j < 4; j++) out[j] += (two[j] - out[j]) * k; return out;
}
function wrapAt(L, T, q, n, uv, out) {
  const w = L.wrap;
  if (w === "Box" || (w === "UV" && !uv)) {   // three planar projections blended by the normal
    let wx = n[0] ** 4, wy = n[1] ** 4, wz = n[2] ** 4; const s = wx + wy + wz || 1; wx /= s; wy /= s; wz /= s;
    const acc = [0, 0, 0, 0], tmp = [0, 0, 0, 0];
    const add = (u, v, k) => { if (k < 0.002) return; const p = place(L, u, v); sample(T, p[0], p[1], tmp); for (let j = 0; j < 4; j++) acc[j] += tmp[j] * k; };
    add(q[2] * 0.5 + 0.5, q[1] * 0.5 + 0.5, wx); add(q[0] * 0.5 + 0.5, q[2] * 0.5 + 0.5, wy); add(q[0] * 0.5 + 0.5, q[1] * 0.5 + 0.5, wz);
    for (let j = 0; j < 4; j++) out[j] = acc[j]; return out;
  }
  let u, v;
  if (w === "Cylinder") { u = Math.atan2(q[0], q[2]) / (Math.PI * 2) + 0.5; v = q[1] * 0.5 + 0.5; }
  else if (w === "Sphere") { const l = Math.hypot(q[0], q[1], q[2]) || 1; u = Math.atan2(q[0], q[2]) / (Math.PI * 2) + 0.5; v = Math.asin(clamp(q[1] / l, -1, 1)) / Math.PI + 0.5; }
  else if (w === "Top") { u = q[0] * 0.5 + 0.5; v = -q[2] * 0.5 + 0.5; }
  else { u = uv[0]; v = uv[1]; }
  const p = place(L, u, v); return sample(T, p[0], p[1], out);
}
// height of a ripple at this point: the wrap's own coordinates, box walls blended like the picture
function waveAt(L, q, n, uv) {
  const H = (u, v) => { const p = spot(L, u, v); return SM.bend(now, p[0], p[1], bent)[2]; }, w = L.wrap;
  if (w === "Box" || (w === "UV" && !uv)) { const a = n[0] ** 4, b = n[1] ** 4, c = n[2] ** 4, s = a + b + c || 1; return (H(q[2] * 0.5 + 0.5, q[1] * 0.5 + 0.5) * a + H(q[0] * 0.5 + 0.5, q[2] * 0.5 + 0.5) * b + H(q[0] * 0.5 + 0.5, q[1] * 0.5 + 0.5) * c) / s; }
  if (w === "UV") return H(uv[0], uv[1]); if (w === "Top") return H(q[0] * 0.5 + 0.5, -q[2] * 0.5 + 0.5);
  const l = w === "Sphere" ? Math.hypot(q[0], q[1], q[2]) || 1 : 1; return H(Math.atan2(q[0], q[2]) / (Math.PI * 2) + 0.5, w === "Sphere" ? Math.asin(clamp(q[1] / l, -1, 1)) / Math.PI + 0.5 : q[1] * 0.5 + 0.5);
}
const lum = (c) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
function band(L, x) {   // 1 inside lo..hi, soft edges; the ends at 0 and 1 stay open
  const s = Math.max(0.001, L.soft || 0), lo = L.lo || 0, hi = L.hi == null ? 1 : L.hi;
  let k = lo <= 0 ? 1 : smooth(lo - s, lo + s, x); if (hi < 1) k *= 1 - smooth(hi - s, hi + s, x); return k;
}
function blendCh(mode, b, t) {
  if (mode === "Multiply") return b * t;
  if (mode === "Screen") return 1 - (1 - b) * (1 - t);
  if (mode === "Overlay") return b < 0.5 ? 2 * b * t : 1 - 2 * (1 - b) * (1 - t);
  if (mode === "Add") return Math.min(1, b + t);
  if (mode === "Relief") return b;
  return t;
}

/* Shade a point. o = the scene object, lp = local position (metres, object frame), ln = local normal,
   wny = world normal's up component (for the slope mask), uv = model UVs or null.
   t, dur = the moment and the length of a looping film, for layers that move.
   base = { r, g, b, rough, metal } is changed in place; returns { glow: [r,g,b], h } (h = relief height). */
function shade(o, F, lp, ln, wny, uv, base, t, dur) {
  const q = [(lp[0] - F.c[0]) / F.e[0], (lp[1] - F.c[1]) / F.e[1], (lp[2] - F.c[2]) / F.e[2]], c = [0, 0, 0, 0], m = [0, 0, 0, 0], p4 = [0, 0, 0, 0];
  const glow = [0, 0, 0]; let h = 0;
  for (const L of o.layers) {
    if (!L.on || !L.img) continue; now = SM.at(L, t, dur); const gain = now.gain;
    wrapSample(L, L.img, q, ln, uv, c);
    let k = (L.opacity == null ? 100 : L.opacity) / 100 * gain * c[3];
    if (L.mask === "Height") k *= band(L, clamp(q[1] * 0.5 + 0.5, 0, 1));
    else if (L.mask === "Slope") k *= band(L, clamp(wny, 0, 1));
    else if (L.mask === "Bitmap" && L.mimg) { const was = now; now = STILL; k *= lum(wrapSample(L, L.mimg, q, ln, uv, m)); now = was; }   // the mask stays where it is
    if (L.inv && L.mask !== "None") k = (L.opacity == null ? 100 : L.opacity) / 100 * gain * c[3] - k;
    if (L.pbr) wrapSample(L, L.pbr, q, ln, uv, p4);
    if (L.pbr && L.bump && !L.nrm) h += ((p4[0] * 65280 + p4[3] * 255) / 32768 - 1) * L.bump * (L.opacity == null ? 100 : L.opacity) / 100 * gain;   // painted height counts where there is no colour too
    if (k <= 0.001) continue;
    base.r += (blendCh(L.blend, base.r, c[0]) - base.r) * k; base.g += (blendCh(L.blend, base.g, c[1]) - base.g) * k; base.b += (blendCh(L.blend, base.b, c[2]) - base.b) * k;
    if (L.pbr) { base.rough += (p4[1] - base.rough) * k; base.metal += (p4[2] - base.metal) * k; }
    else if (L.shine) { base.rough += (L.rough - base.rough) * k; base.metal += (L.metal - base.metal) * k; }
    if (L.glow > 0) { glow[0] += c[0] * L.glow * k; glow[1] += c[1] * L.glow * k; glow[2] += c[2] * L.glow * k; }
    if (L.bump && !L.pbr) h += lum(c) * L.bump * k;
    if (now.kind === 3 && L.bump) { const w = waveAt(L, q, ln, uv); h += w * L.bump * now.amt * 0.5 * k; }   // ripples shape the surface as well
  }
  now = STILL; return { glow, h };
}

// ---- built-in layer stacks (pictures painted from code, made once)
const { fbm, vnoise } = require("./noise.js");
const PICS = {};
const pic = (k, size, paint) => PICS[k] || (PICS[k] = makeImage(k, size, paint));
const c255 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
const PIC = {
  bricks: () => pic("Bricks", 256, (u, v) => { const row = Math.floor(v * 8), bu = ((u + (row % 2 ? 0.125 : 0)) * 4) % 1, bv = (v * 8) % 1, n = fbm(u * 24, v * 24, 3, 0.5);
    return bu < 0.05 || bv < 0.09 ? [c255(0.74 + n * 0.1), c255(0.72 + n * 0.1), c255(0.68 + n * 0.1)] : [c255(0.5 + (row * 37 % 9) / 60 + n * 0.12), c255(0.2 + n * 0.08), c255(0.14 + n * 0.06)]; }),
  snow: () => pic("Snow", 128, (u, v) => { const n = fbm(u * 10, v * 10, 3, 0.5); return [c255(0.9 + n * 0.1), c255(0.93 + n * 0.07), 255]; }),
  moss: () => pic("Moss", 128, (u, v) => { const n = fbm(u * 14, v * 14, 4, 0.55); return [c255(0.16 + n * 0.14), c255(0.3 + n * 0.22), c255(0.1 + n * 0.06)]; }),
  rust: () => pic("Rust", 256, (u, v) => { const n = fbm(u * 9, v * 9, 5, 0.6); return [c255(0.45 + n * 0.3), c255(0.2 + n * 0.14), c255(0.08 + n * 0.05)]; }),
  blotch: () => pic("Blotches", 256, (u, v) => { const n = fbm(u * 5 + 3, v * 5, 5, 0.6), k = n > 0.52 ? 255 : n > 0.47 ? c255((n - 0.47) / 0.05) : 0; return [k, k, k]; }),
  gold: () => pic("Gold", 64, (u, v) => { const n = vnoise(u * 30, v * 30); return [c255(0.95), c255(0.72 + n * 0.06), c255(0.3)]; }),
  grid: () => pic("Neon grid", 128, (u, v) => { const a = Math.min(u * 8 % 1, 1 - u * 8 % 1, v * 8 % 1, 1 - v * 8 % 1), k = Math.max(0, 1 - a * 22); return [c255(0.37 * k), c255(1 * k), c255(0.78 * k)]; }),
  bands: () => pic("Planet bands", 256, (u, v) => { const t = v * 14 + fbm(u * 6, v * 30, 4, 0.5) * 3, s = Math.sin(t) * 0.5 + 0.5; return [c255(0.75 + s * 0.2), c255(0.55 + s * 0.25), c255(0.38 + s * 0.2)]; }),
  strata: () => pic("Strata", 256, (u, v) => { const t = v * 22 + fbm(u * 4, v * 4, 3, 0.5) * 4, s = Math.sin(t) * 0.5 + 0.5; return [c255(0.7 + s * 0.25), c255(0.55 + s * 0.22), c255(0.45 + s * 0.15)]; }),
  cracks: () => pic("Cracked rock", 256, (u, v) => { const n = fbm(u * 8, v * 8, 5, 0.55), r = Math.abs(fbm(u * 6 + 9, v * 6, 4, 0.5) - 0.5), k = r < 0.02 ? 0.2 : 0.55 + n * 0.35; return [c255(k), c255(k * 0.97), c255(k * 0.93)]; })
};
// pictures that repeat without a seam, for the moving presets: noise on a grid that wraps around
const wrapNoise = (u, v, f, seed) => { const x = u * f, y = v * f, x0 = Math.floor(x), y0 = Math.floor(y), s = (t) => t * t * (3 - 2 * t), a = s(x - x0), b = s(y - y0), g = (i, j) => { const n = Math.sin((((i % f) + f) % f) * 127.1 + (((j % f) + f) % f) * 311.7 + seed * 74.7) * 43758.5453; return n - Math.floor(n); };
  return (g(x0, y0) * (1 - a) + g(x0 + 1, y0) * a) * (1 - b) + (g(x0, y0 + 1) * (1 - a) + g(x0 + 1, y0 + 1) * a) * b; };
const wrapFbm = (u, v, f, oct, seed) => { let s = 0, a = 1, n = 0; for (let i = 0; i < oct; i++) { s += a * wrapNoise(u, v, f << i, seed + i); n += a; a *= 0.5; } return s / n; };
const cracksAt = (u, v) => { const a = wrapFbm(u, v, 4, 5, 3), r = Math.abs(a - 0.5) * 2; return Math.max(0, 1 - r * 7) ** 1.6; };   // 1 in the glowing cracks
Object.assign(PIC, {
  crust: () => pic("Lava crust", 512, (u, v) => { const n = wrapFbm(u, v, 8, 5, 11), k = (0.05 + n * 0.12) * (1 - cracksAt(u, v) * 0.8); return [c255(k * 1.15), c255(k), c255(k * 0.95)]; }),
  melt: () => pic("Lava melt", 512, (u, v) => { const k = cracksAt(u, v), n = wrapFbm(u, v, 6, 3, 21) * 0.5 + 0.6; return [c255(Math.min(1, k * 1.5 * n)), c255(k * k * 0.62 * n), c255(k * k * k * k * 0.25)]; }),
  pool: () => pic("Pool water", 512, (u, v) => { const r = Math.abs(wrapFbm(u, v, 5, 3, 31) - 0.5) * 2, k = Math.max(0, 1 - r * 6) ** 2; return [c255(0.03 + k * 0.45), c255(0.32 + k * 0.5), c255(0.42 + k * 0.45)]; }),
  silk: () => pic("Silk", 256, (u, v) => { const k = 0.55 + 0.45 * Math.sin((u * 2 + v + wrapFbm(u, v, 3, 3, 41) * 0.5) * Math.PI * 2); return [c255(0.42 + k * 0.32), c255(0.03 + k * 0.1), c255(0.14 + k * 0.16)]; }),
  energy: () => pic("Energy", 512, (u, v) => { const r = Math.abs(wrapFbm(u, v, 3, 5, 51) - 0.5) * 2, k = Math.max(0, 1 - r * 5) ** 3; return [c255(k * 0.35 + k * k * 0.5), c255(k * 0.75), c255(Math.min(1, k * 1.3))]; }),
  stream: () => pic("Data stream", 256, (u, v) => { const c = Math.floor(u * 32), q = Math.floor(v * 32), h = (a, b) => { const n = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return n - Math.floor(n); }, len = 5 + Math.floor(h(c, 1) * 14), pos = (q + Math.floor(h(c, 2) * 32)) % 32, k = h(c, 3) > 0.35 && pos < len ? (1 - pos / len) * (h(c, q) > 0.25 ? 1 : 0.25) : 0, gx = u * 32 % 1, gy = v * 32 % 1, dot = gx > 0.15 && gx < 0.85 && gy > 0.12 && gy < 0.88 ? 1 : 0; return [c255(k * dot * 0.3), c255(k * dot), c255(k * dot * 0.75)]; })
});
const PRESETS = {
  "Snowy peaks": () => [layer({ name: "Snow", img: PIC.snow(), mask: "Height", lo: 0.62, soft: 0.07 }), layer({ name: "Snow on flats", img: PIC.snow(), mask: "Slope", lo: 0.88, soft: 0.04, opacity: 70 })],
  "Moss on flats": () => [layer({ name: "Moss", img: PIC.moss(), mask: "Slope", lo: 0.72, soft: 0.08, tile: 3 })],
  "Red bricks": () => [layer({ name: "Bricks", img: PIC.bricks(), bump: 1, tile: 1.5 })],
  "Rusty metal": () => [layer({ name: "Rust", img: PIC.rust(), mask: "Bitmap", mimg: PIC.blotch(), bump: 0.6, shine: true, rough: 0.85, metal: 0.2 })],
  "Gold trim": () => [layer({ name: "Gold band", img: PIC.gold(), mask: "Height", hi: 0.14, soft: 0.01, shine: true, rough: 0.22, metal: 1 })],
  "Neon grid": () => [layer({ name: "Grid", img: PIC.grid(), blend: "Add", glow: 2, tile: 1 })],
  "Gas giant": () => [layer({ name: "Bands", img: PIC.bands(), wrap: "Sphere" })],
  "Desert strata": () => [layer({ name: "Strata", img: PIC.strata(), blend: "Multiply", tile: 0.6 })],
  "Cracked rock": () => [layer({ name: "Rock", img: PIC.cracks(), bump: 1.2, tile: 2 })],
  // surfaces that move by themselves
  "Lava": () => [layer({ name: "Crust", img: PIC.crust(), bump: 1.4, shine: true, rough: 0.9, metal: 0, tile: 1.5, mv: "Churn", mvSpeed: 0.12, mvAmt: 45, mvSize: 1 }), layer({ name: "Melt", img: PIC.melt(), blend: "Add", glow: 3.2, tile: 1.5, mv: "Churn", mvSpeed: 0.12, mvAmt: 45, mvSize: 1 })],
  "Rippling water": () => [layer({ name: "Water", img: PIC.pool(), bump: 0.9, shine: true, rough: 0.05, metal: 0, tile: 1, mv: "Ripple", mvSpeed: 0.25, mvAmt: 70, mvSize: 2 })],
  "Silk": () => [layer({ name: "Silk", img: PIC.silk(), bump: 1.6, shine: true, rough: 0.32, metal: 0.25, tile: 1, mv: "Ripple", mvSpeed: 0.2, mvAmt: 100, mvSize: 1 })],
  "Energy": () => [layer({ name: "Field", img: PIC.energy(), blend: "Add", glow: 2.6, tile: 1.5, mv: "Churn", mvSpeed: 0.3, mvAmt: 80, mvSize: 2 })],
  "Data stream": () => [layer({ name: "Stream", img: PIC.stream(), blend: "Add", glow: 2.2, wrap: "Cylinder", tile: 2, mv: "Flow", mvSpeed: 0.25, mvDir: 270 })],
  "Neon pulse": () => [layer({ name: "Pulse", img: PIC.grid(), blend: "Add", glow: 3, mv: "Pulse", mvSpeed: 0.5, mvAmt: 85 })]
};
const presetNames = () => Object.keys(PRESETS);
const preset = (name) => (PRESETS[name] ? PRESETS[name]() : []);
const active = (o) => !!(o && o.layers && o.layers.some((L) => L.on && L.img));

// a picture from code (for the built-in presets and tests): paint(u, v) -> [r, g, b] or [r, g, b, a] in 0..255
function makeImage(name, size, paint) {
  const d = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const p = paint(x / size, 1 - y / size), i = (y * size + x) * 4; d[i] = p[0]; d[i + 1] = p[1]; d[i + 2] = p[2]; d[i + 3] = p.length > 3 ? p[3] : 255; }
  return { w: size, h: size, d, name };
}

module.exports = { motion: SM, WRAPS, BLENDS, MASKS, presetNames, preset, layer, frame, sample, place, wrapSample, band, blendCh, shade, active, makeImage, lum };
