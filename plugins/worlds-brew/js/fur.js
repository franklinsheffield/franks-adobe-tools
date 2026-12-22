"use strict";
// Pixel Scape: fur, hair, wool and grass. Grows real strands from any shape or model, as plain triangles, so every engine and
// the shadows can draw them. No Three.js here: renderer/furview.js puts the result on screen.
//
// The dials sit on the object itself, so undo, copies, files and keyframes treat them like any other:
//   fur        on / off
//   furLen     length, % of the object's half size             furN      thousands of strands
//   furW       thickness of a strand, 0..100                   furCurl   0 straight .. 100 tight curls
//   furClump   how much strands gather into locks              furLie    how flat they lie, 0 stands up .. 100 flat
//   furVary    how uneven the lengths are                      furSway   how much they move by themselves
//   furSurf    true: take the colour from the surface under each strand (its layers, paint and picture)
//   furCol, furTip   colour at the skin (when furSurf is off) and at the tip      furTipK  how much of the tip colour shows
//   furMap     what the brush did: a grid of cells around the object, each with a direction to lie in and a length.
//              { n, lo, hi, d }  d = Int8Array(n^3 * 4): dx, dy, dz (127 = fully combed), length (-127 shaved, 0 as is, 127 twice as long)
//              Replace it, never edit it in place (undo shares it). It needs no unwrapping, and stays put when the object is stretched
const { falloff } = require("./brush.js");

const DEFAULTS = { fur: false, furLen: 18, furN: 30, furW: 30, furCurl: 10, furClump: 35, furLie: 45, furVary: 30, furSway: 0, furSurf: true, furCol: "#6B4428", furTip: "#D9B78A", furTipK: 50, furMap: null };
const LOOKS = {
  "Short coat": { furLen: 8, furN: 45, furW: 28, furCurl: 0, furClump: 15, furLie: 72, furVary: 25 },
  "Soft fur": { furLen: 18, furN: 45, furW: 24, furCurl: 8, furClump: 35, furLie: 45, furVary: 35 },
  Teddy: { furLen: 12, furN: 45, furW: 32, furCurl: 70, furClump: 55, furLie: 20, furVary: 25 },
  Shaggy: { furLen: 45, furN: 35, furW: 34, furCurl: 18, furClump: 70, furLie: 70, furVary: 45 },
  Wool: { furLen: 16, furN: 45, furW: 42, furCurl: 100, furClump: 80, furLie: 15, furVary: 20 },
  Velour: { furLen: 3.5, furN: 60, furW: 30, furCurl: 0, furClump: 0, furLie: 35, furVary: 15 },
  Grass: { furLen: 14, furN: 25, furW: 70, furCurl: 0, furClump: 20, furLie: 15, furVary: 55, furSurf: false, furCol: "#1E3A12", furTip: "#8DB548", furTipK: 80, furSway: 30 },
  Quills: { furLen: 40, furN: 3, furW: 100, furCurl: 0, furClump: 0, furLie: 35, furVary: 20 }
};
const look = (o, name) => { const L = LOOKS[name]; if (L) Object.assign(o, { furSurf: true, furSway: 0, furTipK: 50 }, L, { fur: true }); return o; };
const canGrow = (o) => !!o && (o.type === "mesh" ? !!o.mesh : ["sphere", "cube", "cylinder", "cone", "torus"].includes(o.type));
const val = (o, k) => (o[k] == null ? DEFAULTS[k] : o[k]);

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), TAU = Math.PI * 2;
const rnd = (i, k) => { let n = Math.imul(i + 1, 374761393) ^ Math.imul(k + 7, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); n = Math.imul(n ^ (n >>> 15), 1911520717); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const hex = (h, d) => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ""), n = parseInt(m ? m[1] : d, 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };

// ---- the brush map
const MAP_N = 48;
function blankMap(v) {   // v = the model's own corners, before size
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < v.length; i++) { const k = i % 3; if (v[i] < lo[k]) lo[k] = v[i]; if (v[i] > hi[k]) hi[k] = v[i]; }
  const m = 0.04 * Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 1e-6); return { n: MAP_N, lo: lo.map((x) => x - m), hi: hi.map((x) => x + m), d: new Int8Array(MAP_N ** 3 * 4) };
}
function readMap(m, x, y, z, out) {   // -> [dx, dy, dz, length times]
  const n = m.n, p = [x, y, z], c = [0, 0, 0], f = [0, 0, 0]; for (let k = 0; k < 3; k++) { const q = clamp((p[k] - m.lo[k]) / (m.hi[k] - m.lo[k]) * (n - 1), 0, n - 1.0001); c[k] = Math.floor(q); f[k] = q - c[k]; }
  out[0] = out[1] = out[2] = out[3] = 0;
  for (let i = 0; i < 8; i++) { const a = i & 1, b = (i >> 1) & 1, e = i >> 2, w = (a ? f[0] : 1 - f[0]) * (b ? f[1] : 1 - f[1]) * (e ? f[2] : 1 - f[2]), q = (((c[2] + e) * n + c[1] + b) * n + c[0] + a) * 4; for (let k = 0; k < 4; k++) out[k] += m.d[q + k] / 127 * w; }
  out[3] = 1 + out[3]; return out;
}
/* one dab: mode "comb" (dir = which way the brush moved), "longer", "shorter", "shave" or "reset". point, dir and radius are in the
   model's own space; size = the object's size per axis, so the brush stays round on a stretched object. Changes m in place */
function dab(m, mode, point, radius, size, opt) {
  opt = opt || {}; const n = m.n, k = opt.flow == null ? 0.5 : opt.flow, step = [0, 1, 2].map((a) => (m.hi[a] - m.lo[a]) / (n - 1)), R = [0, 1, 2].map((a) => Math.max(radius / size[a], step[a] * 1.01));
  const from = [0, 1, 2].map((a) => clamp(Math.ceil((point[a] - R[a] - m.lo[a]) / step[a]), 0, n - 1)), to = [0, 1, 2].map((a) => clamp(Math.floor((point[a] + R[a] - m.lo[a]) / step[a]), 0, n - 1)); let d = null;
  if (mode === "comb") { const v = opt.dir || [0, 0, 0], l = Math.hypot(v[0], v[1], v[2]); if (!l) return; d = v.map((q) => q / l * 127); }
  for (let z = from[2]; z <= to[2]; z++) for (let y = from[1]; y <= to[1]; y++) for (let x = from[0]; x <= to[0]; x++) {
    const r = Math.hypot((m.lo[0] + x * step[0] - point[0]) / R[0], (m.lo[1] + y * step[1] - point[1]) / R[1], (m.lo[2] + z * step[2] - point[2]) / R[2]); if (r >= 1) continue;
    const w = falloff(r, opt.hardness == null ? 0.4 : opt.hardness) * k, q = ((z * n + y) * n + x) * 4, to8 = (a, b) => { const c = a + (b - a) * w, i = Math.round(c); return clamp(i === a && Math.abs(b - a) > 1 && w > 0.02 ? a + Math.sign(b - a) : i, -127, 127); };
    if (d) for (let a = 0; a < 3; a++) m.d[q + a] = to8(m.d[q + a], d[a]); else if (mode === "reset") for (let a = 0; a < 4; a++) m.d[q + a] = to8(m.d[q + a], 0);
    else m.d[q + 3] = to8(m.d[q + 3], mode === "longer" ? 127 : mode === "shave" ? -127 : -110);
  }
}
const copyMap = (m) => (m ? Object.assign({}, m, { d: m.d.slice() }) : m);
const used = (m) => !!m && m.d.some((x) => x !== 0);
// in a file: only the cells the brush touched, as runs: how many empty cells to skip, how many follow, then their 4 bytes each
function packMap(m, b64) {
  const out = [], N = m.n ** 3, on = (i) => m.d[i * 4] || m.d[i * 4 + 1] || m.d[i * 4 + 2] || m.d[i * 4 + 3], n16 = (x) => out.push(x & 255, x >> 8);
  for (let i = 0; i < N;) { let s = 0, c = 0; while (i + s < N && s < 65535 && !on(i + s)) s++; while (i + s + c < N && c < 65535 && on(i + s + c)) c++; if (i + s >= N && !c) break; n16(s); n16(c); for (let j = (i + s) * 4; j < (i + s + c) * 4; j++) out.push(m.d[j] & 255); i += s + c; }
  return { n: m.n, lo: m.lo, hi: m.hi, r: b64(Uint8Array.from(out)) };
}
function unpackMap(p, unb64) {
  const n = p && p.n, three = (a) => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite); if (!(n >= 2 && n <= 128 && Number.isInteger(n)) || !three(p.lo) || !three(p.hi) || typeof p.r !== "string") return null;
  const b = unb64(p.r), d = new Int8Array(n ** 3 * 4); let i = 0; for (let q = 0; q + 4 <= b.length;) { i += b[q] | (b[q + 1] << 8); const c = b[q + 2] | (b[q + 3] << 8); q += 4; for (let j = 0; j < c * 4 && q < b.length && i * 4 + j < d.length; j++) d[i * 4 + j] = b[q++]; i += c; }
  return { n, lo: p.lo, hi: p.hi, d };
}

// ---- growing
/* mesh = { v, f, n (smooth corner normals) } in the model's own space, size = [x, y, z] in metres.
   opt: count (strands; default the furN dial), seg (pieces per strand), colourAt(place in metres, normal, triangle, weights) -> [r, g, b] 0..1 or null
   returns { pos, nor, col, sway, idx, count } in metres. sway = 0 at the skin to 1 at the tip, and the strand's own timing */
function grow(o, mesh, size, opt) {
  opt = opt || {}; const V = mesh.v, F = mesh.f, NV = mesh.n, nt = F.length / 3 | 0, seg = Math.max(2, opt.seg || (val(o, "furCurl") > 35 ? 8 : 5)), want = Math.max(1, Math.round(opt.count || val(o, "furN") * 1000));
  const half = Math.max(1e-6, reach(mesh, size)), len = half * val(o, "furLen") / 100, curl = val(o, "furCurl") / 100, clump = val(o, "furClump") / 100, lie = val(o, "furLie") / 100, vary = val(o, "furVary") / 100, map = o.furMap;
  // metres, face areas
  const P = new Float32Array(V.length); for (let i = 0; i < V.length; i++) P[i] = V[i] * size[i % 3];
  const sum = new Float64Array(nt + 1); for (let t = 0; t < nt; t++) { const a = F[t * 3] * 3, b = F[t * 3 + 1] * 3, c = F[t * 3 + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2]; sum[t + 1] = sum[t] + Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) / 2; }
  const area = sum[nt], empty = { pos: new Float32Array(0), nor: new Float32Array(0), col: new Float32Array(0), sway: new Float32Array(0), idx: new Uint32Array(0), count: 0 }; if (!(area > 0) || !(len > 0)) return empty;
  // where a strand stands: evenly spread by area, always the same places for the same model
  const m4 = [0, 0, 0, 1], root = (i, n, salt) => {
    const at = (i + rnd(i, salt)) / n * area; let lo = 0, hi = nt; while (hi - lo > 1) { const q = (lo + hi) >> 1; if (sum[q] <= at) lo = q; else hi = q; }
    let u = rnd(i, salt + 1), w = rnd(i, salt + 2); if (u + w > 1) { u = 1 - u; w = 1 - w; } const k = 1 - u - w, a = F[lo * 3] * 3, b = F[lo * 3 + 1] * 3, c = F[lo * 3 + 2] * 3;
    const l = [0, 1, 2].map((j) => V[a + j] * k + V[b + j] * u + V[c + j] * w), p = [l[0] * size[0], l[1] * size[1], l[2] * size[2]]; let n3 = [0, 1, 2].map((j) => (NV[a + j] * k + NV[b + j] * u + NV[c + j] * w) / size[j]); const q = Math.hypot(n3[0], n3[1], n3[2]) || 1; n3 = n3.map((x) => x / q);
    // which way it lies: combed, or else down and a little with its neighbours
    let d = [0, -1, 0], times = 1, held = lie; const s = 3 / half, fx = Math.sin(p[1] * s + 1.3) + Math.sin(p[2] * s * 1.7), fz = Math.sin(p[0] * s * 1.3 + 4) + Math.sin(p[1] * s * 0.8 + 2); d[0] += fx * 0.22; d[2] += fz * 0.22;
    if (map) { readMap(map, l[0], l[1], l[2], m4); const g = Math.hypot(m4[0], m4[1], m4[2]); times = Math.max(0, m4[3]); if (g > 0.01) { const e = Math.min(1, g * 1.4); d = d.map((x, j) => x * (1 - e) + m4[j] / g * e); held = lie + (Math.max(lie, 0.8) - lie) * e; } }
    const dn = d[0] * n3[0] + d[1] * n3[1] + d[2] * n3[2]; d = d.map((x, j) => x - n3[j] * dn); const dl = Math.hypot(d[0], d[1], d[2]); if (dl > 1e-4) d = d.map((x) => x / Math.max(dl, 0.35)); else d = [0, 0, 0];
    return { p, n: n3, d, times, held, tri: lo, w: [k, u, w] };
  };
  // the line of a strand from its root: starts upright, bends over into the way it lies
  const line = (r, L, wild, out) => {
    let x = 0, y = 0, z = 0; out[0] = out[1] = out[2] = 0;
    for (let k = 1; k <= seg; k++) { const t = (k - 0.5) / seg, b = Math.min(0.97, r.held * (0.35 + 0.95 * t)), up = Math.sqrt(1 - b * b) + 0.03; let a = r.n[0] * up + r.d[0] * b + wild[0] * t, c = r.n[1] * up + r.d[1] * b + wild[1] * t, e = r.n[2] * up + r.d[2] * b + wild[2] * t; const l = L / seg / (Math.hypot(a, c, e) || 1); x += a * l; y += c * l; z += e * l; out[k * 3] = x; out[k * 3 + 1] = y; out[k * 3 + 2] = z; }
  };
  // locks: a few leading strands that their neighbours lean towards, found on a grid
  const lead = [], cells = new Map(), nl = clump > 0 ? Math.max(1, Math.min(6000, Math.round(want / 28))) : 0, cell = Math.sqrt(area / Math.max(1, nl)) * 1.15, key = (a, b, c) => (a + 512) * 1048576 + (b + 512) * 1024 + (c + 512);
  for (let i = 0; i < nl; i++) { const r = root(i, nl, 90), wild = [rnd(i, 95) - 0.5, rnd(i, 96) - 0.5, rnd(i, 97) - 0.5].map((x) => x * 0.45), L = len * r.times * (1 - vary * 0.5 * rnd(i, 98)), pts = new Float32Array(seg * 3 + 3); line(r, L, wild, pts); const e = { p: r.p, n: r.n, pts, L }; lead.push(e); const k = key(...r.p.map((x) => Math.floor(x / cell))); if (cells.has(k)) cells.get(k).push(e); else cells.set(k, [e]); }
  const leader = (r) => { const c = r.p.map((x) => Math.floor(x / cell)); let best = null, bd = Infinity; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let e = -1; e <= 1; e++) for (const q of cells.get(key(c[0] + a, c[1] + b, c[2] + e)) || []) { if (q.n[0] * r.n[0] + q.n[1] * r.n[1] + q.n[2] * r.n[2] < 0.3) continue; const d = (q.p[0] - r.p[0]) ** 2 + (q.p[1] - r.p[1]) ** 2 + (q.p[2] - r.p[2]) ** 2; if (d < bd) { bd = d; best = q; } } return best; };

  const vs = seg * 2 + 1, pos = new Float32Array(want * vs * 3), nor = new Float32Array(want * vs * 3), col = new Float32Array(want * vs * 3), sway = new Float32Array(want * vs * 2), idx = new Uint32Array(want * (seg * 2 - 1) * 3), pts = new Float32Array(seg * 3 + 3), tw = new Float32Array(3);
  const skin = hex(val(o, "furCol"), "6B4428"), tip = hex(val(o, "furTip"), "D9B78A"), tipK = val(o, "furTipK") / 100, surf = val(o, "furSurf") !== false && opt.colourAt, wide = half * 0.0022 * (0.25 + val(o, "furW") / 100 * 2.6) * Math.min(1.8, Math.sqrt(30000 / want) ** 0.5), turns = 1 + curl * 3.2;
  let made = 0, vi = 0, ii = 0;
  for (let i = 0; i < want; i++) {
    const r = root(i, want, 1), L = len * r.times * (1 - vary * rnd(i, 5) ** 1.5 * 0.9); if (L < half * 0.002) continue;
    const wild = [rnd(i, 6) - 0.5, rnd(i, 7) - 0.5, rnd(i, 8) - 0.5].map((x) => x * (0.35 + vary * 0.5)); line(r, L, wild, pts);
    const g = nl ? leader(r) : null; if (g) for (let k = 1; k <= seg; k++) { const t = k / seg, c = clump * 0.92 * t ** 0.8 * Math.min(1, g.L / L); for (let a = 0; a < 3; a++) { const to = g.p[a] - r.p[a] + g.pts[k * 3 + a] * Math.min(1, L / Math.max(g.L, 1e-6)); pts[k * 3 + a] += (to - pts[k * 3 + a]) * c; } }
    // two directions across the strand
    let sx = r.n[1] * 0.31 - r.n[2] * 0.87, sy = r.n[2] * 0.39 - r.n[0] * 0.31, sz = r.n[0] * 0.87 - r.n[1] * 0.39; { const l = Math.hypot(sx, sy, sz) || 1; sx /= l; sy /= l; sz /= l; } const bx = r.n[1] * sz - r.n[2] * sy, by = r.n[2] * sx - r.n[0] * sz, bz = r.n[0] * sy - r.n[1] * sx;
    if (curl > 0) { const a0 = g && clump > 0.4 ? rnd(g.p[0] * 1e4 | 0, 9) * TAU + rnd(i, 9) * 1.2 : rnd(i, 9) * TAU, rad = Math.min(L * 0.16, half * 0.05) * curl, c0 = Math.cos(a0), s0 = Math.sin(a0); for (let k = 1; k <= seg; k++) { const t = k / seg, a = a0 + t * turns * TAU, e = rad * Math.min(1, t * 3), c = (Math.cos(a) - c0) * e, s = (Math.sin(a) - s0) * e; pts[k * 3] += sx * c + bx * s; pts[k * 3 + 1] += sy * c + by * s; pts[k * 3 + 2] += sz * c + bz * s; } }
    // never into the skin
    for (let k = 1; k <= seg; k++) { const h = pts[k * 3] * r.n[0] + pts[k * 3 + 1] * r.n[1] + pts[k * 3 + 2] * r.n[2], lo = L * 0.06 * k / seg; if (h < lo) for (let a = 0; a < 3; a++) pts[k * 3 + a] += r.n[a] * (lo - h); }
    const at = surf ? opt.colourAt(r.p, r.n, r.tri, r.w) : null, base = at || skin, bright = 0.82 + rnd(i, 10) * 0.36, turn = rnd(i, 11) * Math.PI, ct = Math.cos(turn), st = Math.sin(turn), w0 = Math.min(wide, L * 0.12) * (0.75 + rnd(i, 12) * 0.5), beat = rnd(i, 13), first = vi;
    for (let k = 0; k <= seg; k++) {
      const t = k / seg, a = Math.max(0, k - 1) * 3, b = Math.min(seg, k + 1) * 3; let tx = pts[b] - pts[a], ty = pts[b + 1] - pts[a + 1], tz = pts[b + 2] - pts[a + 2]; { const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l; }
      let ax = sx * ct + bx * st, ay = sy * ct + by * st, az = sz * ct + bz * st; const q = ax * tx + ay * ty + az * tz; ax -= tx * q; ay -= ty * q; az -= tz * q; { const l = Math.hypot(ax, ay, az) || 1; ax /= l; ay /= l; az /= l; }
      let fx = ty * az - tz * ay, fy = tz * ax - tx * az, fz = tx * ay - ty * ax; const f = fx * r.n[0] + fy * r.n[1] + fz * r.n[2]; if (f < 0) { fx = -fx; fy = -fy; fz = -fz; ax = -ax; ay = -ay; az = -az; }   // the front of a blade is the side that faces out
      const w = w0 * (1 - t ** 1.6 * 0.9), deep = 0.32 + 0.68 * Math.min(1, t * 1.5), mix = tipK * t * t, sides = k === seg ? [0] : [-1, 1];
      for (const e of sides) {   // a flat blade that is lit like a round one: its two edges face a little apart, and lean to the skin's direction
        const o3 = vi * 3; for (let j = 0; j < 3; j++) { const A = j === 0 ? ax : j === 1 ? ay : az; pos[o3 + j] = r.p[j] + pts[k * 3 + j] + A * w * e; tw[j] = (j === 0 ? fx : j === 1 ? fy : fz) * 0.55 + A * e * 0.6 + r.n[j] * 0.75; col[o3 + j] = clamp((base[j] + (tip[j] - base[j]) * mix) * bright * deep, 0, 1); }
        const l = Math.hypot(tw[0], tw[1], tw[2]) || 1; nor[o3] = tw[0] / l; nor[o3 + 1] = tw[1] / l; nor[o3 + 2] = tw[2] / l; sway[vi * 2] = t; sway[vi * 2 + 1] = beat; vi++;
      }
      if (k > 0) { const a0 = first + (k - 1) * 2, b0 = first + k * 2; if (k < seg) { idx[ii++] = a0; idx[ii++] = b0; idx[ii++] = a0 + 1; idx[ii++] = b0; idx[ii++] = b0 + 1; idx[ii++] = a0 + 1; } else { idx[ii++] = a0; idx[ii++] = b0; idx[ii++] = a0 + 1; } }
    }
    made++;
  }
  return { pos: pos.subarray(0, vi * 3), nor: nor.subarray(0, vi * 3), col: col.subarray(0, vi * 3), sway: sway.subarray(0, vi * 2), idx: idx.subarray(0, ii), count: made };
}
// half of the longest side, in metres
const REACH = new WeakMap();
function reach(mesh, size) { let d = REACH.get(mesh.v); if (!d) { const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < mesh.v.length; i++) { const a = i % 3; if (mesh.v[i] < lo[a]) lo[a] = mesh.v[i]; if (mesh.v[i] > hi[a]) hi[a] = mesh.v[i]; } d = hi.map((h, a) => (h - lo[a]) / 2); REACH.set(mesh.v, d); } return Math.max(d[0] * size[0], d[1] * size[1], d[2] * size[2]); }

// ---- moving by itself: a breeze that runs over the fur. Same maths in the shader (GLSL) and here (Cinema). Whole rounds per loop
const swayAt = (o, t, dur) => { const v = 0.45, n = dur > 0 ? Math.max(1, Math.round(v * dur)) / dur : v; return { k: val(o, "furSway") / 100, ph: (n * (t || 0)) % 1 }; };
const swayMove = (x, z, len, s, beat, out) => { const a = s.ph * TAU, w = x * 2.1 / len + z * 1.3 / len, g = Math.sin(a - w * 0.12) * 0.65 + Math.sin(a * 2 + beat * TAU) * 0.35; out[0] = g; out[1] = Math.cos(a - w * 0.1 + beat) * 0.6; return out; };
const SWAY_GLSL = `vec3 furSway(vec3 p, vec2 s, vec4 K) { float a = K.y * 6.2831853, w = p.x * 2.1 / K.z + p.z * 1.3 / K.z, g = sin(a - w * 0.12) * 0.65 + sin(a * 2.0 + s.y * 6.2831853) * 0.35; return vec3(g, -0.15 * abs(g), cos(a - w * 0.1 + s.y) * 0.6) * K.x * K.z * 0.38 * s.x * s.x; }`;
function swayed(g, len, s) { const p = g.pos.slice(), q = [0, 0]; for (let i = 0, n = p.length / 3; i < n; i++) { const t = g.sway[i * 2], k = s.k * len * 0.38 * t * t; if (!k) continue; swayMove(g.pos[i * 3], g.pos[i * 3 + 2], len, s, g.sway[i * 2 + 1], q); p[i * 3] += q[0] * k; p[i * 3 + 1] -= 0.15 * Math.abs(q[0]) * k; p[i * 3 + 2] += q[1] * k; } return p; }

module.exports = { DEFAULTS, LOOKS, look, canGrow, blankMap, readMap, dab, copyMap, used, packMap, unpackMap, grow, reach, swayAt, swayed, SWAY_GLSL };
