// Pixel Scape: settled snow as real shapes, for files that other programs open. They cannot run the shader in lying.js, so the same
// patches are cut out of an object's own triangles, lifted a little and rounded off at the rim: a thin layer of snow lying on top.
//   snowShape(mesh, k, { cut, flip, least, track }) -> BufferGeometry in the world, or null when nothing lies there. cut = leaf cards: snow on
//     their upper side. flip = cloth: the same, in patches. least = for each corner, the least it ever faces up (characters that move).
//     track = also say where each point came from: "share" (vec3, its place in the triangle) and "from" (which triangle)
//   snowGround(k, picture)      -> the same patches in a picture of the ground that repeats every 40 m
import * as THREE from "three";

export const WHITE = [0.86, 0.89, 0.93], ROUGH = 0.85, TILE = 40;   // as in lying.js
const MOST = 60000, THICK = 0.025, fr = (v) => v - Math.floor(v);
const hash = (x, y) => { let a = fr(x * 0.1031), b = fr(y * 0.1031), c = a; const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += d; b += d; c += d; return fr((a + b) * c); };
// wrap = after how many cells the pattern starts again (0 = never)
function noise(x, y, wrap, off) { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const m = (n) => (wrap ? ((n - off) % wrap + wrap) % wrap + off : n), a = m(i), b = m(i + 1), c = m(j), d = m(j + 1), p = hash(a, c), q = hash(b, c), r = hash(a, d), s = hash(b, d); return (p + (q - p) * u) * (1 - v) + (r + (s - r) * u) * v; }
// above 0 = snow. The shader's own sum, before its soft edge
export function lies(x, y, z, up, k, wrap) { const a = x + y * 0.37, b = z + y * 0.37, W = wrap || 0, w = (f) => Math.round(W * f); return up + (noise(a * 0.7, b * 0.7, w(0.7), 0) * 0.5 + noise(a * 2.3 + 7, b * 2.3 + 7, w(2.3), 7) * 0.3 + noise(a * 9 + 3, b * 9 + 3, w(9), 3) * 0.2 - 0.5) * 0.55 - (1.28 + (0.4 - 1.28) * k); }
export const closed = (k) => 1 - 0.275 - (1.28 - 0.88 * k) >= 0.07;   // no gaps left on flat ground

const S = 16;   // numbers for each corner: place, direction, picture place, place when the snow fell, the least it faced up, share of the triangle, which triangle
export function snowShape(mesh, k, opt) {
  const { cut, flip, least: low, track } = opt || {}, g = mesh.geometry, P = g.getAttribute("position"), N = g.getAttribute("normal"), U = g.getAttribute("uv"), I = g.index, count = I ? I.count : P.count, M = mesh.matrixWorld, NM = new THREE.Matrix3().getNormalMatrix(M), v = new THREE.Vector3(), RP = g.getAttribute("wbRestP"), RN = g.getAttribute("wbRestN"), H = (RP && mesh.userData.wbHome) || new THREE.Matrix4(), HN = new THREE.Matrix3().getNormalMatrix(H), least = 1.28 - 0.88 * k - 0.275; if (!N) return null;
  const read = (i) => { const c = new Float64Array(S); v.fromBufferAttribute(P, i).applyMatrix4(M).toArray(c, 0); v.fromBufferAttribute(N, i).applyMatrix3(NM).normalize().toArray(c, 3); if (U) { c[6] = U.getX(i); c[7] = U.getY(i); } if (RP) v.fromBufferAttribute(RP, i).applyMatrix4(H).toArray(c, 8); else c.copyWithin(8, 0, 3); c[11] = low ? low[i] : RN ? v.fromBufferAttribute(RN, i).applyMatrix3(HN).normalize().y : c[4]; return c; };
  let tris = [], area = 0; const A = new THREE.Vector3(), B = new THREE.Vector3();
  for (let i = 0; i + 2 < count; i += 3) {
    const t = [0, 1, 2].map((j) => { const c = read(I ? I.getX(i + j) : i + j); c[12 + j] = 1; c[15] = i / 3; return c; }); if ((cut || flip) && t[0][4] + t[1][4] + t[2][4] < 0) { for (const c of t) { c[3] = -c[3]; c[4] = -c[4]; c[5] = -c[5]; c[11] = -c[11]; } t.reverse(); }
    if (Math.max(...t.map((c) => Math.min(c[4], c[11]))) < least - (t[0][4] === t[1][4] && t[1][4] === t[2][4] ? 0 : 0.3)) continue;   // faces that never carry any
    A.set(t[1][0] - t[0][0], t[1][1] - t[0][1], t[1][2] - t[0][2]); B.set(t[2][0] - t[0][0], t[2][1] - t[0][1], t[2][2] - t[0][2]); const a = A.cross(B).length() / 2; if (!(a > 0)) continue; area += a; tris.push(t);
  }
  if (!tris.length) return null;
  // small enough triangles for the patches to have a shape. Every edge is halved by its own length alone, so neighbours still meet
  const long2 = Math.max(0.05, Math.sqrt(area * 3 / Math.max(1000, MOST - tris.length))) ** 2, d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2, mix = (a, b, t) => { const c = new Float64Array(S); for (let i = 0; i < S; i++) c[i] = a[i] + (b[i] - a[i]) * t; const l = Math.hypot(c[3], c[4], c[5]) || 1; c[3] /= l; c[4] /= l; c[5] /= l; return c; };
  if (!cut) { const todo = tris; tris = []; while (todo.length) { const t = todo.pop(), L = [d2(t[0], t[1]), d2(t[1], t[2]), d2(t[2], t[0])], e = L[0] >= L[1] && L[0] >= L[2] ? 0 : L[1] >= L[2] ? 1 : 2; if (L[e] <= long2) { tris.push(t); continue; } const a = t[e], b = t[(e + 1) % 3], c = t[(e + 2) % 3], m = mix(a, b, 0.5); todo.push([a, m, c], [m, b, c]); } }
  const key = (c) => Math.round(c[0] * 5e3) + "," + Math.round(c[1] * 5e3) + "," + Math.round(c[2] * 5e3), size = Math.sqrt(area), thick = cut ? 0.002 : Math.min(THICK, size * 0.03) * (0.5 + k), out = [], uv = [], nor = [], edges = new Map(), sum = new Map();
  const lift = (c, h) => { v.set(c[3], c[4] + 0.6, c[5]).normalize(); return [c[0] + v.x * h, c[1] + v.y * h, c[2] + v.z * h]; }, high = (s) => { const t = Math.max(0, Math.min(1, s / 0.16)); return thick * (0.08 + 0.92 * Math.sqrt(t * (2 - t))); };
  const corner = (c, s) => { const id = key(c); return { c, id, p: lift(c, high(s)) }; };
  const face = (a, b, c) => {
    A.set(b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]); B.set(c.p[0] - a.p[0], c.p[1] - a.p[1], c.p[2] - a.p[2]); A.cross(B); if (!(A.lengthSq() > 0)) return;
    for (const q of [a, b, c]) { let n = sum.get(q.id); if (!n) sum.set(q.id, n = [0, 0, 0]); n[0] += A.x; n[1] += A.y; n[2] += A.z; out.push(q); }
    for (const [p, q] of [[a, b], [b, c], [c, a]]) { const back = q.id + "|" + p.id; if (edges.has(back)) edges.delete(back); else edges.set(p.id + "|" + q.id, [p, q]); }
  };
  for (const t of tris) {
    const s = t.map((c) => lies(c[8], c[9], c[10], Math.min(c[4], c[11]), k)), on = s.map((x) => x > 0), n = on[0] + on[1] + on[2]; if (!n) continue;
    if (cut) { if (n > 1) face(...t.map((c) => corner(c, 1))); continue; }   // leaf cards stay whole: their picture gives the outline
    if (n === 3) { face(...t.map((c, i) => corner(c, s[i]))); continue; }
    const i = n === 1 ? on.indexOf(true) : on.indexOf(false), a = t[i], b = t[(i + 1) % 3], c = t[(i + 2) % 3], sa = s[i], sb = s[(i + 1) % 3], sc = s[(i + 2) % 3];
    const way = (p, q, x, y) => (key(p) < key(q) ? mix(p, q, x / (x - y)) : mix(q, p, y / (y - x))), ab = corner(way(a, b, sa, sb), 0), ac = corner(way(a, c, sa, sc), 0);   // the same point from both sides
    if (n === 1) face(corner(a, sa), ab, ac); else { const B2 = corner(b, sb), C2 = corner(c, sc); face(ab, B2, C2); face(ab, C2, ac); }
  }
  if (!out.length) return null;
  const pos = [], share = [], from = [], mark = (c) => { if (track) { share.push(c[12], c[13], c[14]); from.push(c[15]); } }; for (const q of out) { mark(q.c); const n = sum.get(q.id), l = Math.hypot(...n) || 1; pos.push(...q.p); nor.push(n[0] / l, n[1] / l, n[2] / l); uv.push(q.c[6], q.c[7]); }
  if (!cut) for (const [p, q] of edges.values()) {   // where the snow ends in the open, a wall closes it down to the thing it lies on
    const a = p.p, b = q.p, c = [p.c[0], p.c[1], p.c[2]], d = [q.c[0], q.c[1], q.c[2]]; A.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]); B.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); A.cross(B); const l = A.length(); if (!(l > 1e-12)) continue; A.divideScalar(l);
    for (const q2 of [p, p, q, q, p, q]) mark(q2.c); for (const w of [a, c, b, b, c, d]) { pos.push(...w); nor.push(A.x, A.y, A.z); uv.push(0, 0); }
  }
  const r = new THREE.BufferGeometry(); r.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(pos), 3)); r.setAttribute("normal", new THREE.BufferAttribute(Float32Array.from(nor), 3)); r.setAttribute("uv", new THREE.BufferAttribute(Float32Array.from(uv), 2)); if (track) { r.setAttribute("share", new THREE.BufferAttribute(Float32Array.from(share), 3)); r.setAttribute("from", new THREE.BufferAttribute(Float32Array.from(from), 1)); } return r;
}

// p = { w, h, d }: the ground picture as sRGB bytes, top row first, that repeats `times` times over 40 m
export function snowGround(k, p, times, W) {
  const d = new Uint8Array(W * W * 4), enc = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055), C = WHITE.map((v) => 255 * enc(v));
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const s = lies((x + 0.5) / W * TILE, 0, (y + 0.5) / W * TILE, 1, k, TILE), t = Math.max(0, Math.min(1, (s + 0.07) / 0.14)), m = t * t * (3 - 2 * t), q = (Math.floor(y * times * p.h / W) % p.h * p.w + Math.floor(x * times * p.w / W) % p.w) * 4, o = (y * W + x) * 4;
    for (let c = 0; c < 3; c++) d[o + c] = Math.round(p.d[q + c] + (C[c] - p.d[q + c]) * m); d[o + 3] = 255;
  }
  return { w: W, h: W, d };
}
