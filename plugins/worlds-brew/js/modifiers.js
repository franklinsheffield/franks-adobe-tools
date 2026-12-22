"use strict";
// Pixel Scape modifier stack: mirror, array, subdivide, bevel and boolean, applied in order to an editable mesh (polymesh.js).
// The base mesh is never changed: keep it and the list, and run the stack again when either changes.
//
//   const { mesh, errors } = applyStack(base, [{ type: "mirror", axis: "x" }, { type: "bevel", width: 0.05, segments: 3 }], ctx);
//   ctx = { manifold, mesh: (id) => polymesh }   only the boolean needs it
// A modifier that can't run is skipped and reported in errors: [{ index, type, message }]. on: false switches one off.
//
// The boolean runs on manifold-3d (Apache 2.0, npm "manifold-3d"). It is handed in so this file needs no bundler or path:
//   const manifold = await loadManifold((await import("manifold-3d")).default);
const PM = require("./polymesh.js");
const { ekey } = PM;

const DEFAULTS = {
  mirror: { axis: "x", offset: 0, side: 1, cut: false, merge: 0.001 },            // side: the half that is kept when cut is on (1 or -1)
  array: { count: 3, step: [1, 0, 0], unit: "size", turn: [0, 0, 0], merge: 0 },   // unit "size": steps in widths of the model; "units": plain distances. turn: degrees per copy, about the origin
  subdivide: { levels: 1, smooth: true },
  bevel: { width: 0.05, segments: 2, angle: 30 },                                 // rounds every edge bent more than angle degrees
  boolean: { op: "subtract", with: null, at: null },                              // op: subtract, union, intersect; with: a mesh, or an id for ctx.mesh; at: matrix from placeIn()
};
const MAX_FACES = 2e6;

/* ---------- 3 x 4 matrices, row by row: [xx, xy, xz, x, yx, yy, yz, y, zx, zy, zz, z] ---------- */
const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
const apply = (M, p) => [M[0] * p[0] + M[1] * p[1] + M[2] * p[2] + M[3], M[4] * p[0] + M[5] * p[1] + M[6] * p[2] + M[7], M[8] * p[0] + M[9] * p[1] + M[10] * p[2] + M[11]];
const times = (A, B) => { const o = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) o.push(A[r * 4] * B[c] + A[r * 4 + 1] * B[4 + c] + A[r * 4 + 2] * B[8 + c] + (c === 3 ? A[r * 4 + 3] : 0)); return o; };
const det = (M) => M[0] * (M[5] * M[10] - M[6] * M[9]) - M[1] * (M[4] * M[10] - M[6] * M[8]) + M[2] * (M[4] * M[9] - M[5] * M[8]);
function inverse(M) { const d = det(M); if (Math.abs(d) < 1e-18) throw new Error("the object is squashed flat");
  const [a, b, c, x, e, f, g, y, i, j, k, z] = M, R = [(f * k - g * j) / d, (c * j - b * k) / d, (b * g - c * f) / d, (g * i - e * k) / d, (a * k - c * i) / d, (c * e - a * g) / d, (e * j - f * i) / d, (b * i - a * j) / d, (a * f - b * e) / d];
  return [R[0], R[1], R[2], -(R[0] * x + R[1] * y + R[2] * z), R[3], R[4], R[5], -(R[3] * x + R[4] * y + R[5] * z), R[6], R[7], R[8], -(R[6] * x + R[7] * y + R[8] * z)]; }
function turnMatrix(deg) { const [x, y, z] = deg.map((d) => d * Math.PI / 180), X = [1, 0, 0, 0, 0, Math.cos(x), -Math.sin(x), 0, 0, Math.sin(x), Math.cos(x), 0], Y = [Math.cos(y), 0, Math.sin(y), 0, 0, 1, 0, 0, -Math.sin(y), 0, Math.cos(y), 0], Z = [Math.cos(z), -Math.sin(z), 0, 0, Math.sin(z), Math.cos(z), 0, 0, 0, 0, 1, 0]; return times(Z, times(Y, X)); }
function transform(m, M) { const r = { name: m.name, v: m.v.map((p) => apply(M, p)), f: m.f, crease: m.crease }; return det(M) < 0 ? PM.flip(r) : r; }
// a scene object's placement; fit: what toModel() returned for the model it shows
function objMatrix(o, fit) { const h = fit ? fit.half : 1, c = fit ? fit.c : [0, 0, 0], s = o.s / h, sx = s * (o.sx || 1), sy = s * (o.sy || 1), sz = s * (o.sz || 1);
  const [X, Y, Z] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((d) => PM.turned(o, d)), T = [X[0], Y[0], Z[0], o.x, X[1], Y[1], Z[1], o.y, X[2], Y[2], Z[2], o.z];
  return times(T, [sx, 0, 0, -sx * c[0], 0, sy, 0, -sy * c[1], 0, 0, sz, -sz * c[2]]); }
// matrix that brings object b's mesh into object a's own space: the boolean's "at"
const placeIn = (a, b, fitA, fitB) => times(inverse(objMatrix(a, fitA)), objMatrix(b, fitB));

function join(list, name) { const v = [], f = [], crease = {}; for (const m of list) { const b = v.length; for (const p of m.v) v.push(p); for (const q of m.f) f.push({ v: q.v.map((i) => i + b), c: q.c, uv: q.uv }); for (const k in m.crease) { const [x, y] = k.split("_"); crease[ekey(+x + b, +y + b)] = m.crease[k]; } } return { name: name || list[0].name, v, f, crease }; }

/* ---------- mirror ---------- */
// keep the part of the mesh on one side of the plane axis = at
function cutPlane(m, ax, at, side) {
  const d = m.v.map((p) => (p[ax] - at) * side), v = m.v.slice(), made = new Map(), F = [], crease = Object.assign({}, m.crease), near = 1e-9;
  const cross = (a, b) => { const k = ekey(a, b); if (!made.has(k)) { const t = d[a] / (d[a] - d[b]), p = m.v[a].map((x, i) => x + (m.v[b][i] - x) * t); p[ax] = at; made.set(k, v.length); v.push(p); if (m.crease[k]) crease[ekey(d[a] > 0 ? a : b, v.length - 1)] = m.crease[k]; } return made.get(k); };
  m.f.forEach((f, fi) => {
    const inn = f.v.filter((i) => d[i] > near).length, out = f.v.filter((i) => d[i] < -near).length; if (!out) { F.push(f); return; } if (!inn) return;
    let swaps = 0; f.v.forEach((a, i) => { if (d[a] >= -near !== d[f.v[(i + 1) % f.v.length]] >= -near) swaps++; });
    const parts = swaps > 2 ? PM.triangulate(m, fi) : [f.v.map((_, i) => i)];   // a face crossing more than once is cut as triangles
    for (const idx of parts) { const q = [], uv = f.uv && []; idx.forEach((c, k) => { const e = idx[(k + 1) % idx.length], a = f.v[c], b = f.v[e];
      if (d[a] >= -near) { q.push(a); if (uv) uv.push(f.uv[c]); }
      if ((d[a] > near && d[b] < -near) || (d[a] < -near && d[b] > near)) { q.push(cross(a, b)); if (uv) { const t = d[a] / (d[a] - d[b]); uv.push(f.uv[c].map((x, i) => x + (f.uv[e][i] - x) * t)); } } });
      if (q.length > 2 && q.some((i) => (i < d.length ? d[i] : 0) > near)) F.push({ v: q, c: f.c, uv }); }
  });
  return PM.tidy({ name: m.name, v, f: F, crease }).mesh;
}
function mirror(m, o) {
  const ax = "xyz".indexOf(o.axis), at = o.offset; if (ax < 0) throw new Error("the mirror axis is x, y or z");
  const h = o.cut ? cutPlane(m, ax, at, o.side < 0 ? -1 : 1) : m, on = h.v.map((p) => Math.abs(p[ax] - at) <= o.merge), v = h.v.map((p, i) => (on[i] ? p.map((x, k) => (k === ax ? at : x)) : p)), twin = [];
  h.v.forEach((p, i) => { if (on[i]) twin.push(i); else { twin.push(v.length); v.push(p.map((x, k) => (k === ax ? 2 * at - x : x))); } });
  const f = h.f.filter((q) => !q.v.every((i) => on[i])), crease = {}; for (const k in h.crease) { const [a, b] = k.split("_"); crease[k] = h.crease[k]; crease[ekey(twin[a], twin[b])] = h.crease[k]; }   // faces lying in the mirror would become an inner wall
  if (!f.length) throw new Error("nothing is left on this side of the mirror");
  return PM.tidy({ name: m.name, v, f: f.concat(f.map((q) => ({ v: q.v.map((i) => twin[i]).reverse(), c: q.c, uv: q.uv && q.uv.slice().reverse() }))), crease }).mesh;
}

/* ---------- array ---------- */
function array(m, o) {
  const n = Math.max(1, Math.min(1000, Math.round(o.count))); if (n * m.f.length > MAX_FACES) throw new Error("too many copies for a model this detailed");
  const { mn, mx } = PM.bounds(m), step = o.step.map((s, k) => (o.unit === "size" ? s * (mx[k] - mn[k]) : s)), R = turnMatrix(o.turn), list = []; R[3] = step[0]; R[7] = step[1]; R[11] = step[2];
  for (let i = 0, M = IDENT; i < n; i++, M = times(M, R)) list.push(transform(m, M));
  const all = join(list, m.name); return o.merge > 0 ? PM.weld(all, o.merge) : all;
}

/* ---------- boolean ---------- */
async function loadManifold(factory, options) { const w = await factory(options); w.setup(); return w; }
const OPS = { subtract: "subtract", union: "add", intersect: "intersect" };
function boolean(a, b, op, wasm) {
  if (!OPS[op]) throw new Error("the boolean is subtract, union or intersect"); if (!wasm) throw new Error("the boolean engine is not loaded");
  const made = [], src = [];   // src: which face of which mesh each output triangle came from
  const solid = (m, who) => {
    const c = PM.check(m); if (!c.faces || c.open) throw new Error((who ? "the second shape" : "the model") + " has to be closed: it has " + c.open + " open edges");
    if (c.volume < 0) m = PM.flip(m);
    const N = PM.faceNormals(m), tri = [], id = [];
    m.f.forEach((f, fi) => { const o = m.v[f.v[0]], flat = f.v.every((i) => Math.abs((m.v[i][0] - o[0]) * N[fi][0] + (m.v[i][1] - o[1]) * N[fi][1] + (m.v[i][2] - o[2]) * N[fi][2]) < 1e-7);
      if (flat) src.push({ m, fi }); for (const t of PM.triangulate(m, fi)) { if (!flat) src.push({ m, fi }); tri.push(f.v[t[0]], f.v[t[1]], f.v[t[2]]); id.push(src.length - 1); } });   // a bent face keeps each triangle to itself
    let s; try { s = new wasm.Manifold(new wasm.Mesh64({ numProp: 3, vertProperties: Float64Array.from(m.v.flat()), triVerts: Uint32Array.from(tri), faceID: Uint32Array.from(id) })); } catch (e) { throw new Error((who ? "the second shape" : "the model") + " is not a clean solid, so it can't be cut or joined"); }
    made.push(s); return s;
  };
  try {
    const A = solid(a, 0), B = solid(b, 1), R = A[OPS[op]](B); made.push(R);
    const g = R.getMesh64(), v = [], to = []; for (let i = 0; i < g.vertProperties.length; i += g.numProp) { to.push(v.length); v.push([g.vertProperties[i], g.vertProperties[i + 1], g.vertProperties[i + 2]]); }
    for (let i = 0; i < g.mergeFromVert.length; i++) to[g.mergeFromVert[i]] = to[g.mergeToVert[i]];
    if (!g.triVerts.length) throw new Error(op === "intersect" ? "the two shapes don't overlap" : "nothing is left of the model");
    const f = [], group = [], fields = new Map();
    for (let t = 0; t < g.triVerts.length; t += 3) { const k = g.faceID[t / 3], s = src[k], q = [0, 1, 2].map((j) => to[g.triVerts[t + j]]); if (!fields.has(k)) fields.set(k, PM.uvField(s.m, s.fi)); const fl = fields.get(k);
      f.push({ v: q, c: s.m.f[s.fi].c, uv: fl && q.map((i) => fl(v[i])) }); group.push(k); }
    // faces come back whole where they can (one simple outline); a face with a hole through it stays in pieces, joined in pairs
    const j = PM.joinGroups({ name: a.name, v, f, crease: {} }, group), rest = new Set(j.left), whole = j.mesh.f.filter((_, i) => !rest.has(i));
    const pairs = PM.joinQuads(Object.assign({}, j.mesh, { f: j.mesh.f.filter((_, i) => rest.has(i)) }), 0.5);
    const mesh = PM.tidy(Object.assign({}, j.mesh, { f: whole.concat(pairs.f) })).mesh;
    keepCreases(mesh, [a, b]); return mesh;
  } finally { for (const s of made) s.delete(); }
}
// creased edges that came through the boolean untouched keep their crease
function keepCreases(mesh, from) {
  if (!from.some((m) => Object.keys(m.crease).length)) return; const key = (p) => p.map((x) => Math.round(x * 1e6)).join(), at = new Map(mesh.v.map((p, i) => [key(p), i]));
  const real = new Set(PM.edges(mesh).map(([a, b]) => ekey(a, b)));
  for (const m of from) for (const k in m.crease) { const [a, b] = k.split("_").map((i) => at.get(key(m.v[i]))); if (a != null && b != null && real.has(ekey(a, b))) mesh.crease[ekey(a, b)] = m.crease[k]; }
}

/* ---------- the stack ---------- */
const RUN = {
  mirror, array,
  subdivide: (m, o) => PM.subdivide(m, { levels: o.levels, smooth: o.smooth }).mesh,
  bevel: (m, o) => { const e = PM.sharpEdges(m, o.angle); return e.length ? PM.bevel(m, e, { width: o.width, segments: o.segments }).mesh : m; },
  boolean: (m, o, ctx) => { let w = o.with; if (w == null) throw new Error("pick a second shape for the boolean"); if (typeof w !== "object") w = ctx.mesh && ctx.mesh(w); if (!w) throw new Error("the second shape is no longer in the scene"); return boolean(m, o.at ? transform(w, o.at) : w, o.op, ctx.manifold); },
};
const modifier = (type, extra) => { if (!DEFAULTS[type]) throw new Error("there is no modifier called " + type); return Object.assign({ type, on: true }, JSON.parse(JSON.stringify(DEFAULTS[type])), extra || {}); };
function applyStack(base, list, ctx) {
  let mesh = base; const errors = [];
  (list || []).forEach((q, index) => { if (q.on === false) return;
    try { const r = RUN[q.type] && RUN[q.type](mesh, modifier(q.type, q), ctx || {}); if (!r) throw new Error("there is no modifier called " + q.type); if (r.f.length > MAX_FACES) throw new Error("the result has too many faces"); mesh = r; }
    catch (e) { errors.push({ index, type: q.type, message: (e && e.message) || String(e) }); } });
  return { mesh, errors };
}
module.exports = { DEFAULTS, modifier, applyStack, loadManifold, boolean, cutPlane, transform, join, apply, times, inverse, turnMatrix, objMatrix, placeIn };
