"use strict";
// Pixel Scape sculpting: brushes that push, carve and smooth a model by hand. Plain JavaScript, no Three.js.
// The window (cursor rays, live drawing) is renderer/sculptlive.js in the app; the brush picker is brush.js.
//
//   const S = createSculpt(fromObject(obj));            // any scene object: shapes become models, stretch and displacement are baked in
//   S.set({ brush: "clay", size: 0.25, strength: 0.5, mirror: { x: true } });
//   S.begin({ origin, dir, pressure }, viewDir);  S.move({ origin, dir, pressure });  S.end();      // rays in the model's space
//   S.undo();  S.redo();  S.addDetail();  S.remesh(128);
//   const { model, fit } = S.toModel();  Object.assign(obj, place(obj, fit), { mesh: model });
const { createPicker, createStroke, falloff, closest } = require("./brush.js");
const { finishMesh, meshVerts } = require("./models.js");
const { hash2 } = require("./noise.js");

// id, label, what it does (also the hover help); Invert turns the brush round where that makes sense
const BRUSHES = [
  ["draw", "Draw", "Pushes the surface out. Inverted, it presses it in."],
  ["clay", "Clay", "Builds the surface up in flat strips, like adding clay. Inverted, it scrapes hollows."],
  ["inflate", "Inflate", "Swells the shape in every direction. Inverted, it thins it."],
  ["grab", "Grab", "Takes hold of the area under the brush and drags it with the cursor."],
  ["hook", "Hook", "Pulls out horns, roots and limbs that follow the cursor. Remesh afterwards to even out the stretched triangles."],
  ["carve", "Carve", "Cuts a sharp groove. Inverted, it raises a sharp ridge."],
  ["pinch", "Pinch", "Draws the surface together to sharpen an edge. Inverted, it spreads it."],
  ["flatten", "Flatten", "Levels bumps and hollows to an even plane."],
  ["chip", "Chip", "Slices a flat facet off, as if struck with a chisel. Made for rocks. Each stroke cuts at a new angle."],
  ["rough", "Roughen", "Adds uneven stone grain. Smaller brushes give finer grain."],
  ["smooth", "Smooth", "Softens the surface."],
  ["mask", "Mask", "Protects the painted area from every other brush. Inverted, it wipes the mask away."]
];
const MAX_TRIS = 600000, START_EDGE = 0.07, UNDO_STEPS = 60;
const SPACING = { grab: 1, hook: 1, clay: 0.18, chip: 0.2, carve: 0.1, mask: 0.15, smooth: 0.2 };

/* ---------- starting shapes ---------- */
// a cube of n x n squares a side, points shared at the edges, every point sent through fn
function boxGrid(n, fn) {
  const at = new Map(), P = [], I = [], id = (i, j, k) => { const key = (i * (n + 1) + j) * (n + 1) + k; let q = at.get(key); if (q == null) { at.set(key, (q = P.length / 3)); P.push(...fn(i / n * 2 - 1, j / n * 2 - 1, k / n * 2 - 1)); } return q; };
  for (let ax = 0; ax < 3; ax++) for (const s of [0, n]) for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
    const g = (x, y) => { const c = [0, 0, 0]; c[ax] = s; c[(ax + 1) % 3] = x; c[(ax + 2) % 3] = y; return id(c[0], c[1], c[2]); }, q = [g(a, b), g(a + 1, b), g(a + 1, b + 1), g(a, b + 1)]; if (!s) q.reverse();
    // cut each square along the diagonal that points at the middle of the side, so the shape stays the same in a mirror
    if ((a < n / 2) === (b < n / 2)) I.push(q[0], q[1], q[2], q[0], q[2], q[3]); else I.push(q[1], q[2], q[3], q[1], q[3], q[0]);
  }
  return { P, I };
}
function shape(type) {
  const T = (x) => Math.tan(x * Math.PI / 4), disc = (x, z) => { const m = Math.max(Math.abs(x), Math.abs(z)), l = Math.hypot(x, z) || 1; return [x * m / l, z * m / l]; };
  let g;
  if (type === "cube") g = boxGrid(48, (x, y, z) => [x, y, z]);
  else if (type === "cylinder") g = boxGrid(48, (x, y, z) => { const d = disc(T(x), T(z)); return [d[0], y, d[1]]; });
  else if (type === "cone") g = boxGrid(48, (x, y, z) => { const d = disc(T(x), T(z)), r = (1 - y) / 2; return [d[0] * r, y, d[1] * r]; });
  else if (type === "torus") {
    const P = [], I = [], N = 144, K = 52;
    for (let i = 0; i < N; i++) for (let j = 0; j < K; j++) { const a = i / N * 2 * Math.PI, b = j / K * 2 * Math.PI, r = 0.72 + 0.28 * Math.cos(b); P.push(Math.cos(a) * r, 0.28 * Math.sin(b), Math.sin(a) * r); const q = i * K + j, w = i * K + (j + 1) % K, e = (i + 1) % N * K + j, u = (i + 1) % N * K + (j + 1) % K; I.push(q, w, u, q, u, e); }
    g = { P, I };
  } else g = boxGrid(48, (x, y, z) => { const a = T(x), b = T(y), c = T(z), l = Math.hypot(a, b, c); return [a / l, b / l, c / l]; });
  return { name: type[0].toUpperCase() + type.slice(1), v: Float32Array.from(g.P), f: Uint32Array.from(g.I) };
}
const canSculpt = (o) => !!o && (o.type === "mesh" ? !!o.mesh : ["sphere", "cube", "cylinder", "cone", "torus"].includes(o.type));
// a scene object -> a mesh with its Width / Height / Depth stretch and Displace baked in (the object then needs sx = sy = sz = 1, disp = 0)
function fromObject(o) {
  const b = o.type === "mesh" ? { name: o.mesh.name, v: Float32Array.from(o.disp > 0 ? meshVerts(o).v : o.mesh.v), f: o.mesh.f, tc: o.mesh.tc, uv: o.mesh.uv } : shape(o.type), s = [o.sx || 1, o.sy || 1, o.sz || 1];
  for (let i = 0; i < b.v.length; i++) b.v[i] *= s[i % 3];
  return b;
}
// where the object goes so the sculpted model stays put (fit from toModel); the stretch is already in the points
function place(o, fit) {
  const a = (o.ry || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), x = fit.c[0] * o.s, y = fit.c[1] * o.s, z = fit.c[2] * o.s;
  return { x: o.x + c * x + s * z, y: o.y + y, z: o.z - s * x + c * z, s: o.s * fit.half, sx: 1, sy: 1, sz: 1, disp: 0 };
}

/* ---------- triangles ---------- */
// share points that sit in the same place (files often repeat them, and a brush would tear the seams open); drop collapsed triangles
function weld(m) {
  const at = new Map(), to = new Uint32Array(m.v.length / 3), P = [];
  for (let i = 0; i < to.length; i++) { const x = m.v[i * 3], y = m.v[i * 3 + 1], z = m.v[i * 3 + 2], key = Math.round(x * 1e5) + "," + Math.round(y * 1e5) + "," + Math.round(z * 1e5); let q = at.get(key); if (q == null) { at.set(key, (q = P.length / 3)); P.push(x, y, z); } to[i] = q; }
  const keep = []; for (let t = 0; t < m.f.length; t += 3) { const a = to[m.f[t]], b = to[m.f[t + 1]], c = to[m.f[t + 2]]; if (a !== b && b !== c && a !== c) keep.push(t / 3); }
  const F = new Uint32Array(keep.length * 3), nt = m.f.length / 3, tc = m.tc && m.tc.length === nt * 3 ? new Uint8Array(F.length) : null, uv = m.uv && m.uv.length === nt * 6 ? new Float32Array(F.length * 2) : null;
  keep.forEach((t, i) => { for (let k = 0; k < 3; k++) { F[i * 3 + k] = to[m.f[t * 3 + k]]; if (tc) tc[i * 3 + k] = m.tc[t * 3 + k]; } if (uv) for (let k = 0; k < 6; k++) uv[i * 6 + k] = m.uv[t * 6 + k]; });
  return { name: m.name || "Sculpt", v: Float32Array.from(P), f: F, tc, uv, mask: null };
}
const edgeLen2 = (v, a, b) => { const x = v[a * 3] - v[b * 3], y = v[a * 3 + 1] - v[b * 3 + 1], z = v[a * 3 + 2] - v[b * 3 + 2]; return x * x + y * y + z * z; };

// split edges in the middle: all of them (max = 0) or those longer than max. The shape stays exactly the same unless `round`
// (all edges only) moves the points onto a smooth surface (Loop's rule). Colours, texture coordinates and the mask follow.
function split(m, max, round) {
  const N = m.v.length / 3, f = m.f, nt = f.length / 3, L2 = max * max, mid = new Map(), ends = [], opp = [], cnt = [];
  const key = (a, b) => (a < b ? a * N + b : b * N + a);
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) {
    const a = f[t * 3 + k], b = f[t * 3 + (k + 1) % 3]; if (max && edgeLen2(m.v, a, b) <= L2) continue;
    const q = key(a, b); let i = mid.get(q); if (i == null) { mid.set(q, (i = cnt.length)); ends.push(a, b); opp.push(0, 0, 0); cnt.push(0); }
    const c = f[t * 3 + (k + 2) % 3] * 3; opp[i * 3] += m.v[c]; opp[i * 3 + 1] += m.v[c + 1]; opp[i * 3 + 2] += m.v[c + 2]; cnt[i]++;
  }
  const E = cnt.length; if (!E) return null;
  const v = new Float32Array((N + E) * 3), mask = m.mask ? new Float32Array(N + E) : null; v.set(m.v); if (mask) mask.set(m.mask);
  if (round && !max) {   // old points first: 1 - n beta of themselves + beta of each neighbour; open borders 3/4 + 1/8 + 1/8
    const sum = new Float64Array(N * 3), n = new Uint16Array(N), bs = new Float64Array(N * 3), bn = new Uint8Array(N);
    for (let i = 0; i < E; i++) for (const [a, b] of [[ends[i * 2], ends[i * 2 + 1]], [ends[i * 2 + 1], ends[i * 2]]]) { n[a]++; for (let k = 0; k < 3; k++) sum[a * 3 + k] += m.v[b * 3 + k]; if (cnt[i] !== 2) { bn[a]++; for (let k = 0; k < 3; k++) bs[a * 3 + k] += m.v[b * 3 + k]; } }
    for (let i = 0; i < N; i++) { if (!n[i]) continue; const c = 3 / 8 + Math.cos(2 * Math.PI / n[i]) / 4, be = (5 / 8 - c * c) / n[i];
      for (let k = 0; k < 3; k++) { const p = m.v[i * 3 + k]; v[i * 3 + k] = bn[i] === 2 ? p * 0.75 + bs[i * 3 + k] / 8 : bn[i] ? p : p * (1 - n[i] * be) + sum[i * 3 + k] * be; } }
  }
  for (let i = 0; i < E; i++) { const a = ends[i * 2], b = ends[i * 2 + 1]; for (let k = 0; k < 3; k++) { const s = m.v[a * 3 + k] + m.v[b * 3 + k]; v[(N + i) * 3 + k] = round && !max && cnt[i] === 2 ? s * 3 / 8 + opp[i * 3 + k] / 8 : s / 2; } if (mask) mask[N + i] = (m.mask[a] + m.mask[b]) / 2; }
  const F = [], src = [], W = m.uv ? [] : null;   // corners are named 0..2 (old) and 3..5 (middle of edge k)
  for (let t = 0; t < nt; t++) {
    const p = [f[t * 3], f[t * 3 + 1], f[t * 3 + 2]], e = [0, 1, 2].map((k) => mid.get(key(p[k], p[(k + 1) % 3]))), id = (c) => (c < 3 ? p[c] : N + e[c - 3]), on = e.map((x) => x != null), many = on[0] + on[1] + on[2];
    let out;
    if (!many) out = [0, 1, 2];
    else if (many === 3) out = [0, 3, 5, 1, 4, 3, 2, 5, 4, 3, 4, 5];
    else if (many === 1) { const k = on.indexOf(true); out = [k, 3 + k, (k + 2) % 3, 3 + k, (k + 1) % 3, (k + 2) % 3]; }
    else { const k = on.indexOf(false), a = k, b = (k + 1) % 3, c = (k + 2) % 3, x = 3 + b, y = 3 + c;   // edge a-b stays whole: cut off corner c, then the shorter diagonal of the rest
      out = edgeLen2(v, p[a], id(x)) <= edgeLen2(v, p[b], id(y)) ? [x, c, y, a, b, x, a, x, y] : [x, c, y, a, b, y, b, x, y]; }
    for (let j = 0; j < out.length; j++) { F.push(id(out[j])); if (W) { const c = out[j], u = t * 6; if (c < 3) W.push(m.uv[u + c * 2], m.uv[u + c * 2 + 1]); else { const a = c - 3, b = (a + 1) % 3; W.push((m.uv[u + a * 2] + m.uv[u + b * 2]) / 2, (m.uv[u + a * 2 + 1] + m.uv[u + b * 2 + 1]) / 2); } } }
    for (let j = 0; j < out.length; j += 3) src.push(t);
  }
  let tc = null; if (m.tc) { tc = new Uint8Array(F.length); src.forEach((t, i) => { for (let k = 0; k < 3; k++) tc[i * 3 + k] = m.tc[t * 3 + k]; }); }
  return { name: m.name, v, f: Uint32Array.from(F), tc, uv: W ? Float32Array.from(W) : null, mask };
}
function refine(m, max, limit) { for (let i = 0; i < 14; i++) { const n = split(m, max); if (!n || n.f.length / 3 > limit) break; m = n; } return m; }

// close every hole with a fan to its middle, so the shape has an inside
function capHoles(m) {
  const N = m.v.length / 3, seen = new Map(), f = m.f;
  for (let t = 0; t < f.length; t += 3) for (let k = 0; k < 3; k++) { const a = f[t + k], b = f[t + (k + 1) % 3], back = b * N + a, n = seen.get(back); if (n) { if (n === 1) seen.delete(back); else seen.set(back, n - 1); } else seen.set(a * N + b, (seen.get(a * N + b) || 0) + 1); }
  if (!seen.size) return m;
  const next = new Map(); for (const q of seen.keys()) { const a = Math.floor(q / N), b = q % N; if (!next.has(b)) next.set(b, []); next.get(b).push(a); }   // walk against the border, so caps face outwards
  const P = Array.from(m.v), I = Array.from(f);
  for (const start of next.keys()) for (;;) {
    const loop = []; let a = start; while (next.get(a) && next.get(a).length) { loop.push(a); a = next.get(a).pop(); if (a === start) break; }
    if (!loop.length) break; if (a !== start || loop.length < 3) continue;
    const c = P.length / 3, s = [0, 0, 0]; for (const i of loop) for (let k = 0; k < 3; k++) s[k] += P[i * 3 + k] / loop.length; P.push(...s); loop.forEach((i, j) => I.push(i, loop[(j + 1) % loop.length], c));
  }
  return { name: m.name, v: Float32Array.from(P), f: Uint32Array.from(I) };
}

// a cell of the remesh grid: corner c sits at (c & 1, c >> 1 & 1, c >> 2); edge ax * 4 + a + 2 b runs along ax at offsets a, b on the other two axes
const EDGES = []; for (let ax = 0; ax < 3; ax++) for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) { const o = [0, 1, 2].filter((k) => k !== ax), c = (a << o[0]) | (b << o[1]); EDGES.push([c, c | (1 << ax)]); }
// which edges the skin crosses in a cell with these inside corners, numbered by sheet (-1 = not crossed). Two sheets that only pass each
// other in one cell get a point each, so they stay apart.
const SHEETS = new Array(256);
function sheets(bits) {
  if (SHEETS[bits]) return SHEETS[bits];
  const inside = (c) => bits >> c & 1, on = EDGES.map(([a, b]) => inside(a) !== inside(b)), root = EDGES.map((_, i) => i), find = (i) => (root[i] === i ? i : find(root[i]));
  for (let ax = 0; ax < 3; ax++) for (let s = 0; s < 2; s++) {
    const face = EDGES.map((_, i) => i).filter((i) => on[i] && EDGES[i].every((c) => (c >> ax & 1) === s));
    if (face.length === 2) root[find(face[0])] = find(face[1]);
    else if (face.length === 4) for (let c = 0; c < 8; c++) if ((c >> ax & 1) === s && inside(c)) { const two = face.filter((i) => EDGES[i].includes(c)); root[find(two[0])] = find(two[1]); }   // opposite corners inside: keep them apart
  }
  const names = []; return (SHEETS[bits] = EDGES.map((_, i) => { if (!on[i]) return -1; const q = find(i); if (!names.includes(q)) names.push(q); return names.indexOf(q); }));
}

// even triangles over the outer skin: overlapping parts join into one. res = cells along the longest side.
function voxelRemesh(m, res) {
  const solid = capHoles(m), v0 = solid.v, mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const i of solid.f) for (let k = 0; k < 3; k++) { const x = v0[i * 3 + k]; if (x < mn[k]) mn[k] = x; if (x > mx[k]) mx[k] = x; }
  const h = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) / res, D = [0, 1, 2].map((k) => Math.ceil((mx[k] - mn[k]) / h) + 5), O = [0, 1, 2].map((k) => (mn[k] + mx[k]) / 2 - (D[k] - 1) * h / 2);   // the grid is centred, so mirrored shapes stay mirrored
  const X = D[0], Y = D[1], XY = X * Y, dist = new Float32Array(XY * D[2]).fill(1e9), w = [0, 0, 0, 0];
  const fine = refine(solid, h * 6, 4e6), v = fine.v, f = fine.f;
  // distance to the surface, close to it only
  for (let t = 0; t < f.length; t += 3) {
    const a = f[t] * 3, b = f[t + 1] * 3, c = f[t + 2] * 3, lo = [0, 0, 0], hi = [0, 0, 0];
    for (let k = 0; k < 3; k++) { lo[k] = Math.max(0, Math.floor((Math.min(v[a + k], v[b + k], v[c + k]) - O[k]) / h - 0.01)); hi[k] = Math.min(D[k] - 1, Math.ceil((Math.max(v[a + k], v[b + k], v[c + k]) - O[k]) / h + 0.01)); }
    for (let z = lo[2]; z <= hi[2]; z++) for (let y = lo[1]; y <= hi[1]; y++) for (let x = lo[0]; x <= hi[0]; x++) { const q = z * XY + y * X + x, d = closest(v, a, b, c, O[0] + x * h, O[1] + y * h, O[2] + z * h, w); if (d < dist[q]) dist[q] = d; }
  }
  // inside or outside: walk every line of cells along x and count the skins crossed (in +1, out -1)
  // Heights and depths are rounded to whole steps (and lines run half a step off them), so the sums below are exact and no line leaks through a seam.
  const Q = 65536, head = new Int32Array(Y * D[2]).fill(-1), nx = [], cx = [], cs = [];
  for (let t = 0; t < f.length; t += 3) {
    const p = [f[t], f[t + 1], f[t + 2]], py = p.map((i) => Math.round((v[i * 3 + 1] - O[1]) / h * Q)), pz = p.map((i) => Math.round((v[i * 3 + 2] - O[2]) / h * Q)), area = (py[1] - py[0]) * (pz[2] - pz[0]) - (pz[1] - pz[0]) * (py[2] - py[0]); if (area === 0) continue;
    const sg = area > 0 ? 1 : -1;
    // which side of an edge: worked out from the lower-numbered point, so both triangles on an edge agree and no line slips between them
    const side = (i, j, y, z) => { const r = p[i] < p[j], a = r ? i : j, b = r ? j : i, e = (py[b] - py[a]) * (z - pz[a]) - (pz[b] - pz[a]) * (y - py[a]); return r ? [e, e > 0 || e === 0] : [-e, e < 0]; };
    for (let z = Math.ceil(Math.min(...pz) / Q - 1e-4), z1 = Math.floor(Math.max(...pz) / Q); z <= z1; z++) for (let y = Math.ceil(Math.min(...py) / Q - 1e-4), y1 = Math.floor(Math.max(...py) / Q); y <= y1; y++) {
      const gy = y * Q + 0.5, gz = z * Q + 0.5, A = side(1, 2, gy, gz), B = side(2, 0, gy, gz), C = side(0, 1, gy, gz), up = sg > 0; if (A[1] !== up || B[1] !== up || C[1] !== up) continue;
      const k = A[0] + B[0] + C[0]; if (!k) continue; const q = z * Y + y; cx.push(((A[0] * v[p[0] * 3] + B[0] * v[p[1] * 3] + C[0] * v[p[2] * 3]) / k - O[0]) / h); cs.push(-sg); nx.push(head[q]); head[q] = cx.length - 1;
    }
  }
  for (let q = 0; q < head.length; q++) {
    const L = []; for (let i = head[q]; i >= 0; i = nx[i]) L.push(i); L.sort((a, b) => cx[a] - cx[b]);
    let j = 0, wind = 0; for (let x = 0, g = q * X; x < X; x++, g++) { while (j < L.length && cx[L[j]] <= x) wind += cs[L[j++]]; const d = Math.sqrt(dist[g]); dist[g] = wind !== 0 && L.length ? -d : d; }
  }
  // surface nets: one point per sheet of skin in a cell, one square per grid edge the skin crosses
  const id = new Map(), P = [], I = [], cell = (x, y, z, ax, a, b) => {   // the cell's point for its edge along ax at offsets a, b
    const g = z * XY + y * X + x; let bits = 0; for (let c = 0; c < 8; c++) if (dist[g + (c & 1) + (c >> 1 & 1) * X + (c >> 2) * XY] < 0) bits |= 1 << c;
    const sheet = sheets(bits), me = sheet[ax * 4 + a + b * 2], key = g * 4 + me; let q = id.get(key); if (q != null) return q;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (let e = 0; e < 12; e++) { if (sheet[e] !== me) continue; const [c0, c1] = EDGES[e], at = (c) => dist[g + (c & 1) + (c >> 1 & 1) * X + (c >> 2) * XY], d0 = at(c0), t = d0 / (d0 - at(c1) || 1), k = e >> 2; sx += k === 0 ? t : c0 & 1; sy += k === 1 ? t : c0 >> 1 & 1; sz += k === 2 ? t : c0 >> 2; n++; }
    id.set(key, (q = P.length / 3)); P.push(O[0] + (x + sx / n) * h, O[1] + (y + sy / n) * h, O[2] + (z + sz / n) * h); return q;
  };
  for (let z = 1; z < D[2] - 1; z++) for (let y = 1; y < Y - 1; y++) for (let x = 1, g = z * XY + y * X + 1; x < X - 1; x++, g++) {
    const s = dist[g] < 0; let q;
    for (let ax = 0; ax < 3; ax++) { const s1 = dist[g + (ax === 0 ? 1 : ax === 1 ? X : XY)] < 0; if (s === s1) continue;
      const c = (a, b) => (ax === 0 ? cell(x, y - a, z - b, 0, a, b) : ax === 1 ? cell(x - a, y, z - b, 1, a, b) : cell(x - a, y - b, z, 2, a, b));
      q = ax === 1 ? [c(1, 1), c(1, 0), c(0, 0), c(0, 1)] : [c(1, 1), c(0, 1), c(0, 0), c(1, 0)];
      if (!s) q.reverse(); const d = (a, b) => (P[a * 3] - P[b * 3]) ** 2 + (P[a * 3 + 1] - P[b * 3 + 1]) ** 2 + (P[a * 3 + 2] - P[b * 3 + 2]) ** 2;
      if (d(q[0], q[2]) <= d(q[1], q[3])) I.push(q[0], q[1], q[2], q[0], q[2], q[3]); else I.push(q[1], q[2], q[3], q[1], q[3], q[0]); }
  }
  if (!I.length) throw new Error("this model has no inside to rebuild (it is a flat sheet)");
  // relax a little for even triangles, then back onto the old surface so no detail is lost
  const out = { name: m.name, v: Float32Array.from(P), f: Uint32Array.from(I), tc: null, uv: null, mask: null }, old = createPicker(m), nb = neighbours(out), V = out.v, n = V.length / 3;
  for (let pass = 0; pass < 2; pass++) {
    const T = Float32Array.from(V); for (let i = 0; i < n; i++) { const s = nb.at[i], e = nb.at[i + 1]; if (e === s) continue; for (let k = 0; k < 3; k++) { let q = 0; for (let j = s; j < e; j++) q += T[nb.to[j] * 3 + k]; V[i * 3 + k] = (T[i * 3 + k] + q / (e - s)) / 2; } }
    for (let i = 0; i < n; i++) { const q = old.nearest([V[i * 3], V[i * 3 + 1], V[i * 3 + 2]], h * 1.2); if (q) for (let k = 0; k < 3; k++) V[i * 3 + k] = q.point[k]; }
  }
  if (m.tc) { out.tc = new Uint8Array(I.length); for (let t = 0; t < I.length; t += 3) { const q = old.nearest([0, 1, 2].map((k) => (V[I[t] * 3 + k] + V[I[t + 1] * 3 + k] + V[I[t + 2] * 3 + k]) / 3)); for (let k = 0; k < 3; k++) out.tc[t + k] = m.tc[q.tri * 3 + k]; } }
  if (m.mask) { out.mask = new Float32Array(n); for (let i = 0; i < n; i++) { const q = old.nearest([V[i * 3], V[i * 3 + 1], V[i * 3 + 2]]); out.mask[i] = [0, 1, 2].reduce((s, k) => s + m.mask[m.f[q.tri * 3 + k]] * q.bary[k], 0); } }
  return out;
}

// for every point, the points one edge away: to[at[i] .. at[i + 1]]. Points on an open border list only their border neighbours.
function neighbours(m) {
  const N = m.v.length / 3, f = m.f, at = new Uint32Array(N + 1); for (let i = 0; i < f.length; i++) at[f[i] + 1] += 2; for (let i = 0; i < N; i++) at[i + 1] += at[i];
  const raw = new Uint32Array(at[N]), pos = at.slice(0, N); for (let t = 0; t < f.length; t += 3) for (let k = 0; k < 3; k++) { const a = f[t + k]; raw[pos[a]++] = f[t + (k + 1) % 3]; raw[pos[a]++] = f[t + (k + 2) % 3]; }
  const out = new Uint32Array(N + 1), to = new Uint32Array(raw.length), border = new Uint8Array(N); let n = 0;
  for (let i = 0; i < N; i++) {
    const s = raw.subarray(at[i], at[i + 1]).sort(); let open = false; for (let j = 0; j < s.length; j++) if (s[j] !== s[j - 1] && s[j] !== s[j + 1]) open = true;
    for (let j = 0; j < s.length; j++) if (s[j] !== s[j - 1] && (!open || s[j] !== s[j + 1])) to[n++] = s[j];
    border[i] = open ? 1 : 0; out[i + 1] = n;
  }
  return { at: out, to: to.slice(0, n), border };
}

/* ---------- stone grain ---------- */
function noise3(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), s = (t) => t * t * (3 - 2 * t), u = s(x - i), v = s(y - j), w = s(z - k), h = (a, b, c) => hash2(i + a + (k + c) * 7919, j + b), mix = (a, b, t) => a + (b - a) * t;
  return mix(mix(mix(h(0, 0, 0), h(1, 0, 0), u), mix(h(0, 1, 0), h(1, 1, 0), u), v), mix(mix(h(0, 0, 1), h(1, 0, 1), u), mix(h(0, 1, 1), h(1, 1, 1), u), v), w) * 2 - 1;
}
const grain = (x, y, z) => noise3(x, y, z) * 0.6 + noise3(x * 2.1 + 5, y * 2.1, z * 2.1) * 0.3 + noise3(x * 4.3, y * 4.3 + 9, z * 4.3) * 0.15;

/* ---------- a sculpting session ---------- */
function createSculpt(mesh, opt) {
  opt = opt || {};
  const limit = opt.maxTris || MAX_TRIS, set = { brush: "draw", size: 0.25, strength: 0.5, hardness: 0.1, invert: false, mirror: { x: false, y: false, z: false } };
  let m, n, at, vt, nb, pick, stamp, now = 0, acc, sum, top, used = [], base = null, big = 1, seed = 1, changedPts = null, rebuilt = true;
  const undo = [], redo = [];
  let S = null;   // the stroke in progress

  function adopt(next) {   // take on a new set of triangles
    m = next; const N = m.v.length / 3, f = m.f; if (!f.length) throw new Error("this model has no triangles");
    at = new Uint32Array(N + 1); for (let i = 0; i < f.length; i++) at[f[i] + 1]++; for (let i = 0; i < N; i++) at[i + 1] += at[i];
    vt = new Uint32Array(f.length); const pos = at.slice(0, N); for (let i = 0; i < f.length; i++) vt[pos[f[i]]++] = i / 3 | 0;
    nb = neighbours(m); pick = createPicker(m); stamp = new Uint32Array(Math.max(N, f.length / 3)); now = 0; acc = new Float32Array(N * 3); sum = new Float32Array(N); top = new Float32Array(N);
    n = new Float32Array(N * 3); for (let i = 0; i < N; i++) normalAt(i);
    changedPts = null; rebuilt = true;
  }
  function normalAt(i) {
    const v = m.v, f = m.f; let x = 0, y = 0, z = 0;
    for (let j = at[i]; j < at[i + 1]; j++) { const t = vt[j] * 3, a = f[t] * 3, b = f[t + 1] * 3, c = f[t + 2] * 3, ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2]; x += uy * wz - uz * wy; y += uz * wx - ux * wz; z += ux * wy - uy * wx; }
    const l = Math.hypot(x, y, z) || 1; n[i * 3] = x / l; n[i * 3 + 1] = y / l; n[i * 3 + 2] = z / l;
  }
  const touch = (i) => { if (!changedPts) changedPts = { from: i, to: i }; else { if (i < changedPts.from) changedPts.from = i; if (i > changedPts.to) changedPts.to = i; } };
  // after points moved: their triangles, the normals around them, the picker
  function settle(pts) {
    const f = m.f, tris = [], around = []; now++;
    for (let j = 0; j < pts.length; j++) for (let q = at[pts[j]]; q < at[pts[j] + 1]; q++) { const t = vt[q]; if (stamp[t] !== now) { stamp[t] = now; tris.push(t); } }
    now++; for (const t of tris) for (let k = 0; k < 3; k++) { const i = f[t * 3 + k]; if (stamp[i] !== now) { stamp[i] = now; around.push(i); } }
    for (const i of around) { normalAt(i); touch(i); }
    pick.refit(tris);
  }

  /* ----- strokes ----- */
  // the mirrored copies of a brush: every combination of the switched-on sides, as signs
  function sides() { let L = [[1, 1, 1]]; ["x", "y", "z"].forEach((a, k) => { if (set.mirror && set.mirror[a]) L = L.concat(L.map((s) => s.map((q, j) => (j === k ? -q : q)))); }); return L; }
  const flip = (p, s) => [p[0] * s[0], p[1] * s[1], p[2] * s[2]], free = (i) => (m.mask ? 1 - m.mask[i] : 1);
  function add(i, x, y, z, w) { if (stamp[i] !== now) { stamp[i] = now; used.push(i); acc[i * 3] = acc[i * 3 + 1] = acc[i * 3 + 2] = sum[i] = top[i] = 0; } acc[i * 3] += x; acc[i * 3 + 1] += y; acc[i * 3 + 2] += z; sum[i] += w; if (w > top[i]) top[i] = w; }
  function remember(i) { if (!S.before.has(i)) S.before.set(i, S.kind === "mask" ? m.mask[i] : [m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]]); }
  // apply what add() gathered; where mirrored brushes overlap they share the push instead of doubling it
  function apply(from) {
    const moved = used, v = m.v; used = [];
    for (const i of moved) { remember(i); const k = sum[i] > 0 ? top[i] / sum[i] : 0; for (let a = 0; a < 3; a++) v[i * 3 + a] = (from ? from.get(i)[a] : v[i * 3 + a]) + acc[i * 3 + a] * k; }
    if (moved.length) settle(moved);
  }
  // the average point and direction under the brush, from points facing the same way as N0
  function area(c, r, N0, pts) {
    const v = m.v, C = [0, 0, 0], N = [0, 0, 0]; let s = 0;
    for (const i of pts) { const q = i * 3, d = Math.hypot(v[q] - c[0], v[q + 1] - c[1], v[q + 2] - c[2]) / r; if (n[q] * N0[0] + n[q + 1] * N0[1] + n[q + 2] * N0[2] <= 0.1) continue; const w = falloff(d, 0) + 1e-6; s += w; for (let k = 0; k < 3; k++) { C[k] += v[q + k] * w; N[k] += n[q + k] * w; } }
    const l = Math.hypot(...N); if (!s || l < 1e-9) return { C: c, N: N0 }; return { C: C.map((x) => x / s), N: N.map((x) => x / l) };
  }
  function dab(c, N0, press) {
    const r = set.size * (S.brush === "smooth" ? 1 : 0.6 + 0.4 * press), b = S.brush, k = set.strength * press, dir = S.invert ? -1 : 1, v = m.v, hard = b === "chip" ? Math.max(0.6, set.hardness) : set.hardness;
    const passes = b === "smooth" ? 1 + Math.round(3 * k) : 1;
    for (let pass = 0; pass < passes; pass++) {
      now++; used = [];
      const list = S.sides.map((s) => { const cs = flip(c, s), Ns = flip(N0, s), pts = pick.pointsNear(cs, r); return { cs, Ns, pts, s }; });
      now++;
      for (const { cs, Ns, pts, s } of list) {
        const A = b === "smooth" || b === "mask" || b === "inflate" || b === "rough" ? { C: cs, N: Ns } : area(cs, r, Ns, pts), N = A.N, chip = b === "chip" ? { P: flip(S.plane.P, s), N: flip(S.plane.N, s) } : null;
        for (const i of pts) {
          const q = i * 3, x = v[q], y = v[q + 1], z = v[q + 2], face = n[q] * N[0] + n[q + 1] * N[1] + n[q + 2] * N[2];
          let w = falloff(Math.hypot(x - cs[0], y - cs[1], z - cs[2]) / r, hard);
          if (b === "mask") { if (w > 0) add(i, w * k, 0, 0, w); continue; }
          w *= free(i); if (b !== "chip" && b !== "smooth") w *= Math.max(0, Math.min(1, (face + 0.2) / 0.5));   // leave the far side of thin parts alone
          if (w <= 0) continue;
          const px = x - A.C[0], py = y - A.C[1], pz = z - A.C[2], up = px * N[0] + py * N[1] + pz * N[2];
          if (b === "smooth") {
            const e0 = nb.at[i], e1 = nb.at[i + 1]; if (e1 === e0) continue; let ax = 0, ay = 0, az = 0; for (let e = e0; e < e1; e++) { const g = nb.to[e] * 3; ax += v[g]; ay += v[g + 1]; az += v[g + 2]; }
            const g = 1 / (e1 - e0), u = w * Math.min(1, 0.25 + k); add(i, (ax * g - x) * u, (ay * g - y) * u, (az * g - z) * u, w);
          } else if (b === "draw") { const u = w * r * 0.07 * k * dir; add(i, N[0] * u, N[1] * u, N[2] * u, w); }
          else if (b === "inflate") { const u = w * r * 0.06 * k * dir; add(i, n[q] * u, n[q + 1] * u, n[q + 2] * u, w); }
          else if (b === "clay") { const gap = (r * 0.16 * k * dir - up) * dir; if (gap > 0) { const u = Math.min(gap, r * 0.2) * w * 0.55 * dir; add(i, N[0] * u, N[1] * u, N[2] * u, w); } }
          else if (b === "flatten") { const u = -up * w * Math.min(1, k * 0.7); add(i, N[0] * u, N[1] * u, N[2] * u, w); }
          else if (b === "chip") { const d = (x - chip.P[0]) * chip.N[0] + (y - chip.P[1]) * chip.N[1] + (z - chip.P[2]) * chip.N[2]; if (d > 0) add(i, -chip.N[0] * d * w, -chip.N[1] * d * w, -chip.N[2] * d * w, w); }
          else if (b === "pinch") { const u = -w * 0.14 * k * dir; add(i, (px - up * N[0]) * u, (py - up * N[1]) * u, (pz - up * N[2]) * u, w); }
          else if (b === "carve") { const u = -w * w * r * 0.07 * k * dir, g = -w * 0.09 * k; add(i, N[0] * u + (px - up * N[0]) * g, N[1] * u + (py - up * N[1]) * g, N[2] * u + (pz - up * N[2]) * g, w); }
          else if (b === "rough") {   // the grain is fixed to where the point was, and the way it faced, when the stroke began, so it deepens instead of streaking
            const o = S.before.get(i) || [x, y, z], g = 3.2 / set.size, a = [o[0] * s[0], o[1] * s[1], o[2] * s[2]], u = grain(a[0] * g + S.seed * 3.7, a[1] * g, a[2] * g) * w * r * 0.09 * k, F = S.facing; add(i, F[q] * u, F[q + 1] * u, F[q + 2] * u, w); }
        }
      }
      if (b === "mask") { const moved = used; used = []; for (const i of moved) { remember(i); m.mask[i] = Math.max(0, Math.min(1, m.mask[i] + acc[i * 3] * (top[i] / (sum[i] || 1)) * dir)); touch(i); } } else apply();
    }
  }
  // where a ray meets the plane through P facing the viewer
  function onPlane(ray, P, V) { const k = ray.dir[0] * V[0] + ray.dir[1] * V[1] + ray.dir[2] * V[2]; if (Math.abs(k) < 1e-9) return null; const t = ((P[0] - ray.origin[0]) * V[0] + (P[1] - ray.origin[1]) * V[1] + (P[2] - ray.origin[2]) * V[2]) / k; return t > 0 ? [0, 1, 2].map((a) => ray.origin[a] + ray.dir[a] * t) : null; }
  function hold(c) {   // grab / hook: the points held around c, per mirrored side
    return S.sides.map((s) => { const cs = flip(c, s), L = []; for (const i of pick.pointsNear(cs, set.size)) { const q = i * 3, w = falloff(Math.hypot(m.v[q] - cs[0], m.v[q + 1] - cs[1], m.v[q + 2] - cs[2]) / set.size, set.hardness) * free(i); if (w > 0) L.push([i, w]); } return { s, L }; });
  }
  function drag(held, d, from) { now++; used = []; for (const { s, L } of held) for (const [i, w] of L) add(i, d[0] * s[0] * w, d[1] * s[1] * w, d[2] * s[2] * w, w); apply(from); }
  const push = (rec) => { undo.push(rec); if (undo.length > UNDO_STEPS) undo.shift(); redo.length = 0; };

  const api = {
    set(o) { for (const k in o) if (k === "mirror") Object.assign(set.mirror, o.mirror); else if (k in set && o[k] != null) set[k] = o[k]; return api; },
    get settings() { return set; }, get v() { return m.v; }, get n() { return n; }, get f() { return m.f; }, get mask() { return m.mask; }, get tris() { return m.f.length / 3; }, get points() { return m.v.length / 3; },
    get picker() { return pick; }, get stroking() { return !!S; }, get canUndo() { return undo.length > 0; }, get canRedo() { return redo.length > 0; }, get edited() { return undo.length > 0; }, limit,
    // the surface under the cursor, with the smooth direction for the brush ring
    hover(ray) { const h = pick.hit(ray.origin, ray.dir); if (!h) return null; const N = [0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + n[m.f[h.tri * 3 + c] * 3 + k] * h.bary[c], 0)), l = Math.hypot(...N) || 1; h.normal = N.map((x) => x / l); return h; },
    // use: { brush, invert } for this stroke only (Shift = smooth, Ctrl = the other way round). Returns false when the ray misses the model.
    begin(ray, viewDir, use) {
      if (S) api.end();
      const h = api.hover(ray); if (!h) return false;
      const brush = (use && use.brush) || set.brush, V = (viewDir || ray.dir).slice();
      S = { brush, kind: brush === "mask" ? "mask" : "move", invert: use && use.invert != null ? !!use.invert : set.invert, sides: sides(), before: new Map(), V, last: h.point, seed: seed++ };
      if (S.kind === "mask" && !m.mask) m.mask = new Float32Array(m.v.length / 3);
      if (brush === "grab") { S.start = h.point; S.held = hold(h.point); S.from = new Map(); for (const { L } of S.held) for (const [i] of L) if (!S.from.has(i)) S.from.set(i, [m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]]); return true; }
      if (brush === "hook") return true;
      if (brush === "rough") S.facing = n.slice();
      if (brush === "chip") {   // one flat cut for the whole stroke, tilted a little so no two facets match
        const A = area(h.point, set.size, h.normal, pick.pointsNear(h.point, set.size)), j = [0, 1, 2].map((k) => (hash2(S.seed, 31 + k) - 0.5) * 0.45), N = A.N.map((x, k) => x + j[k]), l = Math.hypot(...N), U = N.map((x) => x / l), eps = set.size * 1e-3;
        const back = pick.hit(h.point.map((x, k) => x - U[k] * eps), U.map((x) => -x)), c = Math.min(set.size * (0.02 + 0.22 * set.strength), back ? back.t * 0.3 : Infinity);   // never through a thin part
        S.plane = { N: U, P: h.point.map((x, k) => x - U[k] * c) };
      }
      S.stroke = createStroke(pick, { get radius() { return set.size; }, spacing: SPACING[brush] || 0.15 }, (d) => { const N = api.hover(d.ray); dab(d.point, N ? N.normal : d.normal, d.pressure); });
      S.stroke.move(ray); return true;
    },
    move(ray) {
      if (!S) return false;
      if (S.brush === "grab") { const p = onPlane(ray, S.start, S.V); if (p) drag(S.held, p.map((x, k) => x - S.start[k]), S.from); return !!p; }
      if (S.brush === "hook") {
        const p = onPlane(ray, S.last, S.V); if (!p) return false; const d = p.map((x, k) => x - S.last[k]), steps = Math.max(1, Math.min(60, Math.ceil(Math.hypot(...d) / (set.size * 0.2)))), one = d.map((x) => x / steps), k = 0.4 + 0.6 * set.strength;
        for (let i = 0; i < steps; i++) { drag(hold(S.last), one.map((x) => x * k)); S.last = S.last.map((x, a) => x + one[a] * k); } return true;
      }
      return S.stroke.move(ray) > 0;
    },
    end() {
      if (!S) return false; const s = S; S = null; if (!s.before.size) return false;
      const idx = Uint32Array.from(s.before.keys()), w = s.kind === "mask" ? 1 : 3, a = new Float32Array(idx.length * w), b = new Float32Array(idx.length * w), src = w === 1 ? m.mask : m.v; let j = 0;
      for (const [i, p] of s.before) { for (let k = 0; k < w; k++) { a[j * w + k] = w === 1 ? p : p[k]; b[j * w + k] = src[i * w + k]; } j++; }
      push({ kind: s.kind, idx, before: a, after: b }); return true;
    },
    undo() { if (S) api.end(); const r = undo.pop(); if (!r) return false; redo.push(r); swap(r, "before"); return true; },
    redo() { if (S) api.end(); const r = redo.pop(); if (!r) return false; undo.push(r); swap(r, "after"); return true; },

    /* ----- detail ----- */
    // four triangles for every one; round also softens the facets of a coarse model
    addDetail(round) { if (m.f.length / 3 * 4 > limit) throw new Error("that would be more than " + limit.toLocaleString("en-US") + " triangles"); retopo(split(m, 0, !!round)); return api.tris; },
    // even triangles everywhere, overlapping parts joined. Texture coordinates can't follow; colours and the mask do.
    remesh(res) { const next = voxelRemesh(m, Math.max(16, Math.min(320, Math.round(res || 128)))); if (next.f.length / 3 > limit) throw new Error("that would be more than " + limit.toLocaleString("en-US") + " triangles"); retopo(next); return api.tris; },
    get hasUV() { return !!m.uv; },
    // the whole model at once, respecting the mask
    smoothAll(amount) { S = { kind: "move", before: new Map(), sides: [[1, 1, 1]] }; const N = m.v.length / 3; for (let p = 0; p < Math.max(1, Math.round((amount == null ? 0.5 : amount) * 10)); p++) { now++; used = []; for (let i = 0; i < N; i++) { const e0 = nb.at[i], e1 = nb.at[i + 1], w = free(i); if (e1 === e0 || w <= 0) continue; const d = [0, 0, 0]; for (let e = e0; e < e1; e++) for (let k = 0; k < 3; k++) d[k] += m.v[nb.to[e] * 3 + k]; add(i, ...d.map((x, k) => (x / (e1 - e0) - m.v[i * 3 + k]) * w * 0.5), w); } apply(); } return api.end(); },
    clearMask() { return maskAll(() => 0); }, invertMask() { return maskAll((x) => 1 - x); },
    softenMask() { const o = m.mask && m.mask.slice(); return o ? maskAll((x, i) => { let s = x, c = 1; for (let e = nb.at[i]; e < nb.at[i + 1]; e++) { s += o[nb.to[e]]; c++; } return s / c; }) : false; },

    // what the window has to redraw since it last asked: { rebuilt, from, to } (points), or null
    takeChanges() { const c = rebuilt ? { rebuilt: true, from: 0, to: m.v.length / 3 - 1 } : changedPts && { rebuilt: false, from: changedPts.from, to: changedPts.to }; rebuilt = false; changedPts = null; return c || null; },
    // { model, fit }: the model as models.js keeps it (-1..1), and where its box was: see place()
    toModel(name) {
      const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < m.v.length; i++) { const k = i % 3, x = m.v[i]; if (x < mn[k]) mn[k] = x; if (x > mx[k]) mx[k] = x; }
      return { model: finishMesh(name || m.name, m.v, m.f, m.tc, m.uv), fit: { c: [0, 1, 2].map((k) => (mn[k] + mx[k]) / 2), half: Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) / 2 || 1 } };
    }
  };
  function maskAll(fn) { const N = m.v.length / 3, a = m.mask || new Float32Array(N), b = new Float32Array(N); let diff = false; for (let i = 0; i < N; i++) { b[i] = fn(a[i], i); if (b[i] !== a[i]) diff = true; } if (!diff) return false; const idx = new Uint32Array(N); for (let i = 0; i < N; i++) idx[i] = i; const r = { kind: "mask", idx, before: a, after: b }; push(r); swap(r, "after"); return true; }
  function retopo(next) { if (S) api.end(); const r = { kind: "topo", before: m, after: next }; push(r); adopt(next); }
  function swap(r, side) {
    const p = r[side]; if (r.kind === "topo") { adopt(p); return; }
    if (r.kind === "mask") { if (!m.mask) m.mask = new Float32Array(m.v.length / 3); for (let j = 0; j < r.idx.length; j++) { m.mask[r.idx[j]] = p[j]; touch(r.idx[j]); } return; }
    for (let j = 0; j < r.idx.length; j++) for (let k = 0; k < 3; k++) m.v[r.idx[j] * 3 + k] = p[j * 3 + k]; settle(r.idx);
  }
  base = weld(mesh); for (let i = 0; i < base.v.length; i++) big = Math.max(big, Math.abs(base.v[i]));
  adopt(opt.keep ? base : refine(base, (opt.edge || START_EDGE) * big, Math.min(limit, 120000)));   // coarse models get enough triangles to push around; the shape is unchanged
  return api;
}

module.exports = { BRUSHES, MAX_TRIS, createSculpt, fromObject, canSculpt, place, shape, weld, split, refine, voxelRemesh };
