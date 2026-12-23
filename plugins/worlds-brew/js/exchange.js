"use strict";
// Pixel Scape: helpers shared by the USD and FBX writers. Both take the same plain "exchange scene" (built by the app's
// renderer/studioscene.js), in metres, Y up, right-handed:
//   { name, app,
//     meshes:    [{ name, t: [x, y, z], q: [x, y, z, w], points, index, normals, uvs, mat }]  size is already in the points; normals (3) and uvs (2, v up) are per triangle corner
//     materials: [{ name, base, metal, rough, ior, coat, coatRough, opacity, emissive, glow, maps: { base, rough, metal, normal, emissive }, cut, reliefTile }]  colours are linear; maps = picture number; cut = the base picture's alpha cuts holes below this; reliefTile = how often the normal picture repeats
//     pictures:  [{ name, bytes, srgb }]
//     lights:    [{ name, kind: "Sun" | "Bulb" | "Spot" | "Area", t, q, color, power, radius, angle, soft, w, h, shadow }]  shine along local -Z
//     camera:    { name, t, q, mm, filmW, filmH, near, far, fStop, focus }  looks along local -Z
//     sky:       { picture, power } }   a round-the-world picture; its centre is +Z and its left quarter +X
//   and for films: fps, frames (how many), and on any mesh, light or camera that moves
//     anim: { t: 3 per frame, q: 4 per frame, s: 3 per frame (size, 1 = as exported), mm, focus: 1 per frame }   only what changes
// One name per thing, unique inside `used`; plain = letters, digits and _ only (what USD allows)
function unique(name, used, plain) {
  let s = String(name || "Object").replace(/[\0\x01]/g, "").trim() || "Object"; if (plain) { s = s.normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^A-Za-z0-9_]+/g, "_").replace(/^_+(?=.)|_+$/g, "") || "Object"; if (/^\d/.test(s)) s = "_" + s; }
  let out = s; for (let i = 2; used.has(out); i++) out = s + "_" + i; used.add(out); return out;
}
// corners at the same place become one point, so other apps get a joined-up surface and not loose triangles. Triangles with no area are left out.
function weld(P, N, U, I) {
  const n = I ? I.length : P.length / 3, size = 1 << Math.ceil(Math.log2(Math.max(16, n * 2))), table = new Int32Array(size).fill(-1), F = P instanceof Float32Array ? P : Float32Array.from(P);
  const pts = new Float32Array(n * 3), pb = new Int32Array(pts.buffer), a = new Float32Array(3), ab = new Int32Array(a.buffer), at = new Uint32Array(n); let m = 0;
  for (let k = 0; k < n; k++) {
    const i = (I ? I[k] : k) * 3; a[0] = F[i] + 0; a[1] = F[i + 1] + 0; a[2] = F[i + 2] + 0;   // + 0 turns -0 into 0
    let h = Math.imul(ab[0], 73856093) ^ Math.imul(ab[1], 19349663) ^ Math.imul(ab[2], 83492791); h = (h ^ (h >>> 15)) & (size - 1);
    while (table[h] >= 0 && !(pb[table[h] * 3] === ab[0] && pb[table[h] * 3 + 1] === ab[1] && pb[table[h] * 3 + 2] === ab[2])) h = (h + 1) & (size - 1);
    if (table[h] < 0) { table[h] = m; pts.set(a, m * 3); m++; } at[k] = table[h];
  }
  const index = new Uint32Array(n), normals = new Float32Array(n * 3), uvs = U ? new Float32Array(n * 2) : null; let q = 0;
  for (let t = 0; t + 2 < n; t += 3) {
    if (at[t] === at[t + 1] || at[t + 1] === at[t + 2] || at[t] === at[t + 2]) continue;
    for (let j = 0; j < 3; j++, q++) { const i = I ? I[t + j] : t + j; index[q] = at[t + j]; for (let c = 0; c < 3; c++) normals[q * 3 + c] = N[i * 3 + c]; if (uvs) { uvs[q * 2] = U[i * 2]; uvs[q * 2 + 1] = U[i * 2 + 1]; } }
  }
  return { points: pts.slice(0, m * 3), index: index.slice(0, q), normals: normals.slice(0, q * 3), uvs: uvs && uvs.slice(0, q * 2) };
}
// a value per corner -> a value per point, when every corner of a point agrees (much smaller files); else null
function perPoint(index, points, data, w) {
  const n = points.length / 3, out = new Float32Array(n * w), seen = new Uint8Array(n);
  for (let k = 0; k < index.length; k++) { const p = index[k]; if (!seen[p]) { seen[p] = 1; for (let c = 0; c < w; c++) out[p * w + c] = data[k * w + c]; } else for (let c = 0; c < w; c++) if (Math.abs(out[p * w + c] - data[k * w + c]) > 1e-5) return null; }
  return out;
}
const mulQ = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
// degrees about X, then Y, then Z (FBX's usual order)
function eulerXYZ([x, y, z, w]) {
  const D = 180 / Math.PI, s = Math.max(-1, Math.min(1, 2 * (w * y - x * z)));
  if (Math.abs(s) > 0.9999999) return [0, s * 90, -Math.sign(s) * 2 * Math.atan2(x, w) * D];   // pointing straight up or down: put the whole turn in Z
  return [Math.atan2(2 * (w * x + y * z), 1 - 2 * (x * x + y * y)) * D, Math.asin(s) * D, Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z)) * D];
}
const CRC = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; }
function crc32(u) { let c = 0xffffffff; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
module.exports = { unique, weld, perPoint, mulQ, eulerXYZ, crc32 };
