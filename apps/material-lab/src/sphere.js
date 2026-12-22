"use strict";
// Lit preview on the CPU: a sphere, cube, cylinder or plane that can be turned, or a flat tile. GGX specular + Lambert,
// AO on the ambient, glow added, cut-out parts left empty, and real depth from the height map (parallax).
// Returns RGBA bytes size x size. light = { x, y } in -1..1 (screen space, z worked out), tiles = repeats around.
function srgbToLin(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
function linToSrgb(c) { c = c <= 0 ? 0 : c >= 1 ? 1 : c; return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055; }
const LIN = Float32Array.from({ length: 1025 }, (_, i) => srgbToLin(i / 1024));
const FACES = [[[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]], [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// what the ray p + t * d (object space) meets first -> [N, T, B, u, v] with u, v for one repeat, or null
function hit(shape, p, d, tiles) {
  if (shape === "sphere") {
    const b = dot(p, d), c = dot(p, p) - 1, q = b * b - c; if (q < 0) return null;
    const t = -b - Math.sqrt(q), N = [p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t], l = Math.hypot(N[0], N[2]) || 1, T = [N[2] / l, 0, -N[0] / l];
    return [N, T, [N[1] * T[2], N[2] * T[0] - N[0] * T[2], -N[1] * T[0]], (Math.atan2(N[0], N[2]) / (2 * Math.PI) + 0.5) * tiles * 2, Math.acos(Math.max(-1, Math.min(1, N[1]))) / Math.PI * tiles];
  }
  if (shape === "plane") { if (d[1] >= -1e-4) return null; const R = 0.95, t = -p[1] / d[1], x = p[0] + d[0] * t, z = p[2] + d[2] * t; return Math.abs(x) > R || Math.abs(z) > R ? null : [[0, 1, 0], [1, 0, 0], [0, 0, -1], (x / R + 1) / 2 * tiles, (z / R + 1) / 2 * tiles]; }
  const R = shape === "cube" ? 0.62 : 0.66;
  if (shape === "cube") {
    let best = null, near = 1e9;
    for (const [n, r, u] of FACES) { const nd = dot(n, d); if (nd >= -1e-6) continue; const t = (R - dot(n, p)) / nd; if (t >= near) continue; const x = dot(r, p) + dot(r, d) * t, y = dot(u, p) + dot(u, d) * t; if (Math.abs(x) <= R && Math.abs(y) <= R) { near = t; best = [n, r, u, (x / R + 1) / 2 * tiles, (1 - y / R) / 2 * tiles]; } }
    return best;
  }
  const H = 0.72, a = d[0] * d[0] + d[2] * d[2], b = p[0] * d[0] + p[2] * d[2], q = b * b - a * (p[0] * p[0] + p[2] * p[2] - R * R); let best = null, near = 1e9;
  if (q >= 0 && a > 1e-9) { const t = (-b - Math.sqrt(q)) / a, x = p[0] + d[0] * t, y = p[1] + d[1] * t, z = p[2] + d[2] * t; if (Math.abs(y) <= H) { near = t; const N = [x / R, 0, z / R]; best = [N, [N[2], 0, -N[0]], [0, 1, 0], (Math.atan2(x, z) / (2 * Math.PI) + 0.5) * tiles * 3, (1 - y / H) / 2 * tiles]; } }
  if (Math.abs(d[1]) > 1e-4) { const s = d[1] < 0 ? 1 : -1, t = (s * H - p[1]) / d[1], x = p[0] + d[0] * t, z = p[2] + d[2] * t; if (t < near && x * x + z * z <= R * R) best = [[0, s, 0], [1, 0, 0], [0, 0, -s], (x / R + 1) / 2 * tiles, (z * s / R + 1) / 2 * tiles]; }
  return best;
}
function shade(maps, size, opts) {
  const o = Object.assign({ light: { x: -0.5, y: -0.6 }, tiles: 1, shape: "sphere", relief: 1, yaw: 0, pitch: 0, power: 100, depth: 0 }, opts || {});
  const { w, h } = maps, out = new Uint8ClampedArray(size * size * 4);
  let lx = o.light.x, ly = -o.light.y; const lz = Math.sqrt(Math.max(0.05, 1 - lx * lx - ly * ly)), ll = Math.hypot(lx, ly, lz); lx /= ll; ly /= ll;
  const L = [lx, ly, lz / ll], cy = Math.cos(o.yaw), sy = Math.sin(o.yaw), cp = Math.cos(o.pitch), sp = Math.sin(o.pitch), power = 3.2 * o.power / 100;
  const toObj = (x, y, z) => { const Y = y * cp + z * sp, Z = -y * sp + z * cp; return [x * cy - Z * sy, Y, x * sy + Z * cy]; };   // screen -> object: undo the tilt, then the turn
  const toScr = (v) => { const X = v[0] * cy + v[2] * sy, Z = -v[0] * sy + v[2] * cy; return [X, v[1] * cp - Z * sp, v[1] * sp + Z * cp]; };
  const wrapAt = (u, v) => { const x = Math.floor((u - Math.floor(u)) * w), y = Math.floor((v - Math.floor(v)) * h); return (y >= h ? h - 1 : y) * w + (x >= w ? w - 1 : x); };
  const flat = o.shape === "flat", ray = toObj(0, 0, -1), sq = h / w, A = maps.albedo, Nm = maps.normal, deep = o.depth / 100 * 0.12, grey = 10;
  for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
    const j = (py * size + px) * 4, sx = (px + 0.5) / size * 2 - 1, syy = 1 - (py + 0.5) / size * 2; let N, T, B, u, v; out[j + 3] = 255;
    if (flat) { N = [0, 0, 1]; T = [1, 0, 0]; B = [0, 1, 0]; u = (sx * 0.5 + 0.5) * o.tiles; v = (0.5 - syy * 0.5) * o.tiles; }
    else {
      const q = hit(o.shape, toObj(sx * 1.02, syy * 1.02, 3), ray, o.tiles); if (!q) { out[j] = out[j + 1] = out[j + 2] = grey; continue; }
      N = toScr(q[0]); T = toScr(q[1]); B = toScr(q[2]); u = q[3]; v = q[4];
    }
    v /= sq;
    if (deep && N[2] > 0.08) {   // walk down into the height map until the surface is met
      const du = -T[2] / N[2] * deep / 14, dv = B[2] / N[2] * deep / 14; let level = 1;
      for (let s = 0; s < 14 && maps.height[wrapAt(u, v)] < level; s++) { u += du; v += dv; level -= 1 / 14; }
    }
    const i = wrapAt(u, v);
    if (maps.cut && maps.cut[i] < 0.5) { out[j] = out[j + 1] = out[j + 2] = grey; continue; }
    // normal map (OpenGL: green = up = +B)
    const nx = (Nm[i * 3] * 2 - 1) * o.relief, ny = (Nm[i * 3 + 1] * 2 - 1) * o.relief, nz = Nm[i * 3 + 2] * 2 - 1;
    let n0 = T[0] * nx + B[0] * ny + N[0] * nz, n1 = T[1] * nx + B[1] * ny + N[1] * nz, n2 = T[2] * nx + B[2] * ny + N[2] * nz; const nl = Math.hypot(n0, n1, n2); n0 /= nl; n1 /= nl; n2 /= nl;
    const rough = Math.max(0.04, maps.rough[i]), metal = maps.metal[i], ao = maps.ao[i], NL = Math.max(0, n0 * L[0] + n1 * L[1] + n2 * L[2]);
    const hz = L[2] + 1, hl = Math.hypot(L[0], L[1], hz), NH = Math.max(0, (n0 * L[0] + n1 * L[1] + n2 * hz) / hl), NV = Math.max(0.05, n2), VH = hz / hl;
    const a = rough * rough, a2 = a * a, dd = NH * NH * (a2 - 1) + 1, D = a2 / (Math.PI * dd * dd), k = (rough + 1) * (rough + 1) / 8;
    const G = (NL / (NL * (1 - k) + k)) * (NV / (NV * (1 - k) + k)), spec = D * G / Math.max(0.001, 4 * NL * NV), fw = Math.pow(1 - VH, 5), sky = 0.06 + 0.08 * (n1 * 0.5 + 0.5);
    // a soft window of light in the reflection, so smooth surfaces such as water and metal read as shiny
    const ry = 2 * n2 * n1, shine = (1 - rough) * (1 - rough) * Math.max(0, Math.min(1, ry * 2.2)) * 0.55, fr = Math.pow(1 - NV, 5) * (1 - rough);
    for (let c = 0; c < 3; c++) {
      const base = LIN[(A[i * 3 + c] * 1024) | 0], F0 = 0.04 * (1 - metal) + base * metal, F = F0 + (1 - F0) * fw, diff = (1 - F) * (1 - metal) * base / Math.PI;
      const glow = maps.emit ? LIN[(maps.emit[i * 3 + c] * 1024) | 0] : 0;
      out[j + c] = linToSrgb((diff + F * spec) * NL * power + (sky * (base * (1 - metal) + F0 * 0.7) + (F0 + (1 - F0) * fr) * shine) * ao + glow) * 255;
    }
  }
  return out;
}
module.exports = { shade };
