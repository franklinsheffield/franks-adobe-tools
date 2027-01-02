"use strict";
// Pixel Scape games: somebody to fight and somewhere to do it. Original, built in code: brute() is a horned four-legged beast with its
// bones already in place, ring() a small round arena. Used by the Play step (renderer/game-app.js).
const { finishMesh } = require("./models.js");
const mix = (a, b, f) => a + (b - a) * f, clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// a smooth skin round a field: one point in every cell the surface passes through (surface nets). field(x, y, z) < 0 is inside
function skin(field, lo, hi, cell) {
  const N = [0, 1, 2].map((k) => Math.ceil((hi[k] - lo[k]) / cell) + 1), at = (i, j, k) => (k * N[1] + j) * N[0] + i, F = new Float32Array(N[0] * N[1] * N[2]), id = new Int32Array(F.length).fill(-1), P = [], I = [];
  for (let k = 0; k < N[2]; k++) for (let j = 0; j < N[1]; j++) for (let i = 0; i < N[0]; i++) F[at(i, j, k)] = field(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
  for (let k = 0; k < N[2] - 1; k++) for (let j = 0; j < N[1] - 1; j++) for (let i = 0; i < N[0] - 1; i++) {
    let n = 0, x = 0, y = 0, z = 0; const v = (c) => F[at(i + (c & 1), j + (c >> 1 & 1), k + (c >> 2))];
    for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) { if (a & b) continue; const p = v(a), q = v(a | b); if (p < 0 === q < 0) continue; const u = p / (p - q); n++; x += (a & 1) + (b === 1 ? u : 0); y += (a >> 1 & 1) + (b === 2 ? u : 0); z += (a >> 2) + (b === 4 ? u : 0); }
    if (n) { id[at(i, j, k)] = P.length / 3; P.push(lo[0] + (i + x / n) * cell, lo[1] + (j + y / n) * cell, lo[2] + (k + z / n) * cell); }
  }
  const quad = (a, b, c, d, turn) => { if (turn) I.push(a, c, b, a, d, c); else I.push(a, b, c, a, c, d); };
  for (let k = 1; k < N[2] - 1; k++) for (let j = 1; j < N[1] - 1; j++) for (let i = 1; i < N[0] - 1; i++) {
    const a = F[at(i, j, k)] < 0; if (a !== F[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !a);
    if (a !== F[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !a); if (a !== F[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !a);
  }
  return { P, I };
}
// a beast: thick shoulders, a low horned head, plates along the back. -> { mesh, rig }
function brute() {
  const leg = (s, z) => (z > 0 ? [[0.2 * s, 0, 0.36], [0.31 * s, -0.34, 0.3], [0.29 * s, -0.66, 0.36], [0.29 * s, -0.76, 0.46]] : [[0.16 * s, -0.02, -0.46], [0.26 * s, -0.3, -0.34], [0.25 * s, -0.58, -0.54], [0.25 * s, -0.76, -0.42]]);
  const spine = [[0, 0.02, -0.56], [0, 0.07, -0.2], [0, 0.14, 0.14], [0, 0.12, 0.42]], neck = [[0, 0.14, 0.5], [0, 0.17, 0.74], [0, 0.07, 1.06]], jaw = [[0, 0.02, 0.8], [0, -0.07, 1.04]], tail = [[0, 0.04, -0.6], [0, 0.1, -0.88], [0, 0.04, -1.16], [0, -0.08, -1.42]];
  const soft = [], hard = [], chain = (pts, r, to) => { for (let i = 0; i < pts.length - 1; i++) to.push([pts[i], pts[i + 1], r[i], r[i + 1]]); };
  chain(spine, [0.19, 0.24, 0.3, 0.26], soft); chain(neck, [0.22, 0.19, 0.1], soft); chain(jaw, [0.09, 0.055], soft); chain(tail, [0.13, 0.09, 0.055, 0.02], soft);
  for (const s of [-1, 1]) { chain(leg(s, 1), [0.17, 0.115, 0.08, 0.085], soft); chain(leg(s, -1), [0.18, 0.12, 0.065, 0.08], soft); chain([[0.1 * s, 0.26, 0.78], [0.25 * s, 0.37, 0.8], [0.29 * s, 0.5, 0.94]], [0.062, 0.045, 0.012], hard); }
  for (let i = 0; i < 6; i++) { const u = i / 5, z = mix(-0.5, 0.44, u), y = mix(0.18, 0.36, Math.sin(u * 2)), h = 0.1 + 0.13 * Math.sin(Math.PI * (0.15 + 0.75 * u)); hard.push([[0, y, z], [0, y + h, z - 0.1], 0.07, 0.014]); }
  const cone = ([a, b, r, q], x, y, z) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], t = clamp(((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2), 0, 1); return Math.hypot(x - a[0] - d[0] * t, y - a[1] - d[1] * t, z - a[2] - d[2] * t) - mix(r, q, t); };
  const flesh = (x, y, z) => { let s = 0; for (const c of soft) s += Math.exp(-cone(c, x, y, z) * 26); return -Math.log(Math.max(1e-30, s)) / 26; }, bone = (x, y, z) => Math.min(...hard.map((c) => cone(c, x, y, z)));
  const { P, I } = skin((x, y, z) => Math.min(flesh(x, y, z), bone(x, y, z)), [-0.6, -0.95, -1.56], [0.6, 0.72, 1.3], 0.034), tc = [];
  for (let i = 0; i < I.length; i += 3) { const c = [0, 1, 2].map((k) => (P[I[i] * 3 + k] + P[I[i + 1] * 3 + k] + P[I[i + 2] * 3 + k]) / 3), horn = bone(...c) < flesh(...c), up = clamp(c[1] * 1.6 + 0.55, 0, 1); tc.push(...(horn ? [214, 196, 160] : [mix(122, 58, up), mix(84, 34, up), mix(70, 40, up)].map(Math.round))); }
  const mesh = finishMesh("Brute", P, I, tc), mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; P.forEach((v, i) => { mn[i % 3] = Math.min(mn[i % 3], v); mx[i % 3] = Math.max(mx[i % 3], v); }); const half = Math.max(...mn.map((v, k) => mx[k] - v)) / 2, fit = (pts) => pts.map((p) => p.map((v, k) => (v - (mn[k] + mx[k]) / 2) / half));
  const limbs = [{ role: "neck", name: "Neck", pts: fit(neck) }, { role: "jaw", name: "Jaw", on: 0, pts: fit(jaw) }, { role: "tail", name: "Tail", pts: fit(tail) }]; for (const z of [1, -1]) for (const s of [-1, 1]) limbs.push({ role: "leg", name: (z > 0 ? "Front " : "Back ") + (s > 0 ? "left" : "right"), pts: fit(leg(s, z)), foot: true });
  return { mesh, rig: { face: 0, body: fit(spine), limbs }, tall: (mx[1] - mn[1]) / half };
}
// the ring itself, as plain objects round (x, y, z): a floor, a low wall with a pillar at every corner, a brazier on every other one
function ring(S, PT, x, y, z, paint) {
  const out = [], n = 12, R = 8.5, put = (type, px, py, pz, s, name, look, more) => { const o = S.obj(type, +px.toFixed(3), +py.toFixed(3), +pz.toFixed(3), s, "Custom"); Object.assign(o, paint(look.c, look), { name }, more); delete o.c; out.push(o); return o; };
  const sand = { c: "#B99A6B", prough: 0.95 }, stone = { c: "#8C8578", prough: 0.9 }, iron = { c: "#2A2623", pmet: 0.8, prough: 0.5 };
  put("cylinder", x, y + 0.03, z, R + 1.4, "Arena floor", sand, { sy: 0.03 / (R + 1.4) });
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2, b = (i + 0.5) / n * Math.PI * 2, r = R * Math.cos(Math.PI / n), px = x + Math.sin(a) * R, pz = z + Math.cos(a) * R; put("cylinder", px, y + 1.5, pz, 0.38, "Arena pillar", stone, { sy: 1.5 / 0.38 }); put("cube", px, y + 3.08, pz, 0.5, "Arena pillar top", stone, { sy: 0.2 });
    put("cube", x + Math.sin(b) * r, y + 0.55, z + Math.cos(b) * r, 1, "Arena wall", stone, { sx: R * Math.sin(Math.PI / n), sy: 0.55, sz: 0.18, ry: +(b * 180 / Math.PI).toFixed(2) });
    if (i % 3 === 1) { put("cylinder", px, y + 3.28, pz, 0.32, "Brazier", iron, { sy: 0.35, emit: PT.make("Campfire", { size: 0.5 }) }); const l = S.light(+px.toFixed(3), y + 4.1, +pz.toFixed(3), "#FF9A4A", 90, 9); l.name = "Brazier light"; out.push(l); }
  }
  return out;
}
module.exports = { brute, ring, skin };
