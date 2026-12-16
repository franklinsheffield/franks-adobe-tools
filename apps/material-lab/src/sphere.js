"use strict";
// Lit preview: shades a sphere (or a flat tile) with the maps on the CPU, GGX specular + Lambert, AO on the ambient.
// Returns RGBA bytes size x size. light = { x, y } in -1..1 (screen space, z worked out), tiles = repeats around.
function srgbToLin(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
function linToSrgb(c) { c = c <= 0 ? 0 : c >= 1 ? 1 : c; return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055; }
function shade(maps, size, opts) {
  const o = Object.assign({ light: { x: -0.5, y: -0.6 }, tiles: 2, shape: "sphere", relief: 1 }, opts || {});
  const { w, h } = maps, out = new Uint8ClampedArray(size * size * 4);
  let lx = o.light.x, ly = -o.light.y; const lz = Math.sqrt(Math.max(0.05, 1 - lx * lx - ly * ly)), ll = Math.hypot(lx, ly, lz); lx /= ll; ly /= ll;
  const L = [lx, ly, lz / ll];
  const sample = (f, ch, u, v, c) => { const x = ((Math.floor(u * w) % w) + w) % w, y = ((Math.floor(v * h) % h) + h) % h; return f[(y * w + x) * ch + c]; };
  for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
    const j = (py * size + px) * 4, sx = (px + 0.5) / size * 2 - 1, sy = 1 - (py + 0.5) / size * 2;
    let N, T, B, u, v;
    if (o.shape === "sphere") {
      const r2 = sx * sx + sy * sy;
      if (r2 > 1) { out[j] = out[j + 1] = out[j + 2] = 10; out[j + 3] = 255; continue; }
      const sz = Math.sqrt(1 - r2); N = [sx, sy, sz];
      u = (Math.atan2(sx, sz) / (2 * Math.PI) + 0.5) * o.tiles; v = (1 - (Math.acos(sy) / Math.PI)) * o.tiles / 2;
      v = 1 - v;
      T = [sz, 0, -sx]; const tl = Math.hypot(T[0], T[2]) || 1; T = [T[0] / tl, 0, T[2] / tl];
      B = [N[1] * T[2] - N[2] * T[1], N[2] * T[0] - N[0] * T[2], N[0] * T[1] - N[1] * T[0]];
    } else { N = [0, 0, 1]; T = [1, 0, 0]; B = [0, 1, 0]; u = (sx * 0.5 + 0.5) * o.tiles; v = (0.5 - sy * 0.5) * o.tiles; }
    // normal map (OpenGL: green = up = +B)
    const nx = (sample(maps.normal, 3, u, v, 0) * 2 - 1) * o.relief, ny = (sample(maps.normal, 3, u, v, 1) * 2 - 1) * o.relief, nz = sample(maps.normal, 3, u, v, 2) * 2 - 1;
    let n0 = T[0] * nx + B[0] * ny + N[0] * nz, n1 = T[1] * nx + B[1] * ny + N[1] * nz, n2 = T[2] * nx + B[2] * ny + N[2] * nz; const nl = Math.hypot(n0, n1, n2); n0 /= nl; n1 /= nl; n2 /= nl;
    const rough = Math.max(0.04, sample(maps.rough, 1, u, v, 0)), metal = sample(maps.metal, 1, u, v, 0), ao = sample(maps.ao, 1, u, v, 0);
    const base = [0, 1, 2].map((c) => srgbToLin(sample(maps.albedo, 3, u, v, c)));
    const NL = Math.max(0, n0 * L[0] + n1 * L[1] + n2 * L[2]);
    const H = [L[0], L[1], L[2] + 1], hl = Math.hypot(H[0], H[1], H[2]); const NH = Math.max(0, (n0 * H[0] + n1 * H[1] + n2 * H[2]) / hl), NV = Math.max(0.05, n2), VH = Math.max(0, H[2] / hl);
    const a = rough * rough, a2 = a * a, dd = NH * NH * (a2 - 1) + 1, D = a2 / (Math.PI * dd * dd), k = (rough + 1) * (rough + 1) / 8;
    const G = (NL / (NL * (1 - k) + k)) * (NV / (NV * (1 - k) + k)), spec = D * G / Math.max(0.001, 4 * NL * NV);
    const fw = Math.pow(1 - VH, 5);
    for (let c = 0; c < 3; c++) {
      const F0 = 0.04 * (1 - metal) + base[c] * metal, F = F0 + (1 - F0) * fw;
      const diff = (1 - F) * (1 - metal) * base[c] / Math.PI;
      const amb = (0.06 + 0.08 * (n1 * 0.5 + 0.5)) * ao * (base[c] * (1 - metal) + F0 * 0.7);
      out[j + c] = linToSrgb((diff + F * spec) * NL * 3.2 + amb) * 255;
    }
    out[j + 3] = 255;
  }
  return out;
}
module.exports = { shade };
