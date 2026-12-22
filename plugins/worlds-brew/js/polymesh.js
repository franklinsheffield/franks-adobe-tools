"use strict";
// Pixel Scape modelling core: an editable mesh of points, edges and many-sided faces, plus the edit tools
// (extrude, inset, bevel, loop cut, subdivide). Plain JavaScript, no Three.js. The modifier stack is in modifiers.js.
//
// Mesh:  { name, v: [[x, y, z], ...], f: [{ v: [point, ...], c: [r, g, b] | null, uv: [[u, v], ...] | null }, ...], crease: { "a_b": 0..1 } }
//   faces wind counter-clockwise seen from outside; edges are read from the faces (edges(), topology());
//   crease (points a < b) keeps an edge sharp under smooth subdivision.
// Every tool leaves its input alone and returns { mesh, faces, edges, points }: a new mesh and what to select next.
// So undo is keeping the previous mesh. Points and faces are named by index, edges by their two points [a, b].
//
//   const pm = fromModel(obj.mesh);  const r = bevel(extrude(pm, [3], { distance: 0.4 }).mesh, [[0, 1]], { width: 0.05, segments: 3 });
//   const { model, fit } = toModel(r.mesh);  Object.assign(obj, place(obj, fit), { mesh: model });
const { finishMesh } = require("./models.js");

/* ---------- small vector maths ---------- */
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], mad = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(a[0], a[1], a[2]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = len(a); return l > 1e-20 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0]; };
const lerp = (a, b, t) => a.map((x, k) => x + (b[k] - x) * t);
const mean = (list) => { const o = list[0].map(() => 0); for (const p of list) for (let k = 0; k < o.length; k++) o[k] += p[k] / list.length; return o; };
// Gaussian elimination with pivoting; null when the system has no single answer
function solve(A, b) {
  const n = b.length, M = A.map((r, i) => r.concat(b[i])), big = Math.max(...A.map((r) => Math.max(...r.map(Math.abs)))) || 1;
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < big * 1e-10) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const k = M[r][c] / M[c][c]; for (let j = c; j <= n; j++) M[r][j] -= k * M[c][j]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
// the shortest move d with d . row = target for every row (best fit when they disagree), kept under a length limit
function moveFor(rows, targets, limit) {
  const A = [[1e-7, 0, 0], [0, 1e-7, 0], [0, 0, 1e-7]], b = [0, 0, 0], used = [];
  rows.forEach((r, i) => {
    if (used.some((u) => u.t === targets[i] && dot(u.r, r) > 0.99999)) return;
    used.push({ r, t: targets[i] });
    for (let j = 0; j < 3; j++) { b[j] += r[j] * targets[i]; for (let k = 0; k < 3; k++) A[j][k] += r[j] * r[k]; }
  });
  let d = solve(A, b) || [0, 0, 0]; const rest = [0, 0, 0]; for (const u of used) { const e = u.t - dot(u.r, d); for (let j = 0; j < 3; j++) rest[j] += u.r[j] * e; }
  d = add(d, solve(A, rest) || [0, 0, 0]); const l = len(d); return l > limit ? mul(d, limit / l) : d;
}

/* ---------- making and reading meshes ---------- */
const ekey = (a, b) => (a < b ? a + "_" + b : b + "_" + a);
function make(v, faces, name) { return { name: name || "Model", v, f: faces.map((f) => (Array.isArray(f) ? { v: f, c: null, uv: null } : { v: f.v, c: f.c || null, uv: f.uv || null })), crease: {} }; }
const clone = (m) => ({ name: m.name, v: m.v.map((p) => p.slice()), f: m.f.map((f) => ({ v: f.v.slice(), c: f.c && f.c.slice(), uv: f.uv && f.uv.map((t) => t.slice()) })), crease: Object.assign({}, m.crease) });
const done = (mesh, faces, edges, points) => ({ mesh, faces: faces || [], edges: edges || [], points: points || [...new Set((faces || []).flatMap((i) => mesh.f[i].v).concat((edges || []).flat()))] });

function faceNormal(m, fi) { // Newell's method: works for bent and concave faces; length = 2 x area
  const q = m.f[fi].v, n = [0, 0, 0];
  for (let i = 0; i < q.length; i++) { const a = m.v[q[i]], b = m.v[q[(i + 1) % q.length]]; n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]); }
  return n;
}
const faceNormals = (m) => m.f.map((_, i) => unit(faceNormal(m, i)));
const faceCentre = (m, fi) => mean(m.f[fi].v.map((i) => m.v[i]));

// Who touches whom. half(a, b): the corner { f, i } whose face runs a -> b (or undefined).
// Edges with more than two faces, or two faces running the same way, are "bad"; tools treat them as open borders.
function topology(m) {
  const N = m.v.length, H = new Map(), E = new Map(), corners = Array.from({ length: N }, () => []);
  m.f.forEach((face, f) => face.v.forEach((a, i) => {
    const b = face.v[(i + 1) % face.v.length], k = a * N + b, u = a < b ? k : b * N + a;
    corners[a].push({ f, i });
    let e = E.get(u); if (!e) E.set(u, (e = { a: Math.min(a, b), b: Math.max(a, b), faces: [], bad: false }));
    e.faces.push(f); if (H.has(k) || e.faces.length > 2) e.bad = true; else H.set(k, { f, i });
  }));
  const edge = (a, b) => E.get(a < b ? a * N + b : b * N + a);
  return { corners, edges: [...E.values()], edge, half: (a, b) => { const e = edge(a, b); return e && !e.bad ? H.get(a * N + b) : undefined; } };
}
const edges = (m) => topology(m).edges.map((e) => [e.a, e.b]);
function volume(m) { let s = 0; m.f.forEach((f) => { const a = m.v[f.v[0]]; for (let i = 1; i < f.v.length - 1; i++) s += dot(a, cross(m.v[f.v[i]], m.v[f.v[i + 1]])) / 6; }); return s; }
// a health report: closed = every edge has exactly two faces, running opposite ways
function check(m) {
  const T = topology(m), open = T.edges.filter((e) => e.faces.length === 1).length, bad = T.edges.filter((e) => e.bad).length;
  return { points: m.v.length, edges: T.edges.length, faces: m.f.length, open, bad, closed: m.f.length > 0 && !open && !bad, volume: volume(m), euler: new Set(m.f.flatMap((f) => f.v)).size - T.edges.length + m.f.length };
}
function bounds(m) { const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]; for (const p of m.v) for (let k = 0; k < 3; k++) { if (p[k] < mn[k]) mn[k] = p[k]; if (p[k] > mx[k]) mx[k] = p[k]; } return { mn, mx }; }

// drop points no face uses and faces that have collapsed; keep: faces to follow through the renumbering
function tidy(m, keep) {
  const kept = new Map(), F = [];
  m.f.forEach((f, i) => {
    const at = f.v.map((_, k) => k).filter((k) => f.v[k] !== f.v[(k + 1) % f.v.length]);
    if (at.length < 3 || new Set(at.map((k) => f.v[k])).size < 3) return;
    kept.set(i, F.length); F.push(at.length === f.v.length ? f : { v: at.map((k) => f.v[k]), c: f.c, uv: f.uv && at.map((k) => f.uv[k]) });
  });
  const map = new Map(), v = [];
  const f = F.map((q) => ({ v: q.v.map((i) => { if (!map.has(i)) { map.set(i, v.length); v.push(m.v[i]); } return map.get(i); }), c: q.c, uv: q.uv }));
  const crease = {}; for (const k in m.crease) { const [a, b] = k.split("_").map(Number); if (map.has(a) && map.has(b)) crease[ekey(map.get(a), map.get(b))] = m.crease[k]; }
  return { mesh: { name: m.name, v, f, crease }, faces: (keep || []).filter((i) => kept.has(i)).map((i) => kept.get(i)), points: map };
}

// join points closer than eps; two faces left back to back (an inner wall) both go
function weld(m, eps) {
  eps = eps == null ? 1e-5 : eps;
  const D = [0.5377, 0.7231, 0.4336], key = m.v.map((p) => dot(p, D)), order = m.v.map((_, i) => i).sort((a, b) => key[a] - key[b]), to = new Int32Array(m.v.length).fill(-1);
  for (let i = 0; i < order.length; i++) { const a = order[i]; if (to[a] >= 0) continue; to[a] = a;
    for (let j = i + 1; j < order.length && key[order[j]] - key[a] <= eps; j++) { const b = order[j]; if (to[b] < 0 && len(sub(m.v[a], m.v[b])) <= eps) to[b] = a; } }
  const crease = {}; for (const k in m.crease) { const [a, b] = k.split("_").map((x) => to[+x]); if (a !== b) crease[ekey(a, b)] = Math.max(m.crease[k], crease[ekey(a, b)] || 0); }
  const t = tidy({ name: m.name, v: m.v, f: m.f.map((f) => ({ v: f.v.map((i) => to[i]), c: f.c, uv: f.uv })), crease }).mesh;
  const roll = (q) => { const s = q.indexOf(Math.min(...q)); return q.slice(s).concat(q.slice(0, s)).join(); }, seen = new Map(), drop = new Set();
  t.f.forEach((f, i) => { const back = roll(f.v.slice().reverse()), o = seen.get(back); if (o != null && !drop.has(o)) { drop.add(o); drop.add(i); } else seen.set(roll(f.v), i); });
  return drop.size ? tidy(Object.assign(t, { f: t.f.filter((_, i) => !drop.has(i)) })).mesh : t;
}
const flip = (m) => ({ name: m.name, v: m.v, f: m.f.map((f) => ({ v: f.v.slice().reverse(), c: f.c, uv: f.uv && f.uv.slice().reverse() })), crease: m.crease });

// texture coordinates of a face carried on to any point near it (an affine fit); null when the face has none
function uvField(m, fi) {
  const f = m.f[fi]; if (!f.uv) return null;
  const n = unit(faceNormal(m, fi)), x = unit(sub(m.v[f.v[1]], m.v[f.v[0]])), y = cross(n, x), o = faceCentre(m, fi);
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], bu = [0, 0, 0], bv = [0, 0, 0], at = (p) => { const d = sub(p, o); return [dot(d, x), dot(d, y), 1]; };
  f.v.forEach((i, k) => { const r = at(m.v[i]); for (let a = 0; a < 3; a++) { bu[a] += r[a] * f.uv[k][0]; bv[a] += r[a] * f.uv[k][1]; for (let b = 0; b < 3; b++) A[a][b] += r[a] * r[b]; } });
  const U = solve(A, bu), V = solve(A, bv); if (!U || !V) return () => f.uv[0].slice();
  return (p) => { const r = at(p); return [dot(r, U), dot(r, V)]; };
}

/* ---------- triangles ---------- */
// one face -> triangles as corner numbers [i, j, k]; handles concave faces and points lying along an edge
function triangulate(m, fi) {
  const q = m.f[fi].v, n = q.length; if (n === 3) return [[0, 1, 2]];
  const N = unit(faceNormal(m, fi)), P = q.map((i) => m.v[i]);
  if (n === 4) {
    const area = (a, b, c) => dot(cross(sub(P[b], P[a]), sub(P[c], P[a])), N), s = Math.min(area(0, 1, 2), area(0, 2, 3)), t = Math.min(area(1, 2, 3), area(1, 3, 0));
    const first = s > 0 && t > 0 ? len(sub(P[0], P[2])) <= len(sub(P[1], P[3])) * 1.0001 : s >= t;
    return first ? [[0, 1, 2], [0, 2, 3]] : [[1, 2, 3], [1, 3, 0]];
  }
  const ax = unit(Math.abs(N[0]) < 0.8 ? cross([1, 0, 0], N) : cross([0, 1, 0], N)), ay = cross(N, ax), X = P.map((p) => dot(p, ax)), Y = P.map((p) => dot(p, ay));
  const ar = (a, b, c) => (X[b] - X[a]) * (Y[c] - Y[a]) - (X[c] - X[a]) * (Y[b] - Y[a]), d2 = (a, b) => (X[a] - X[b]) ** 2 + (Y[a] - Y[b]) ** 2;
  const nx = q.map((_, i) => (i + 1) % n), pv = q.map((_, i) => (i + n - 1) % n), alive = new Uint8Array(n).fill(1), score = new Float64Array(n), size = Math.max(...X) - Math.min(...X) + Math.max(...Y) - Math.min(...Y), eps = size * size * 1e-12, out = [];
  const rate = (b) => { // how good an ear is (0..1), or -1 when it can't be cut
    const a = pv[b], c = nx[b], s = ar(a, b, c); if (s <= eps) return -1;
    for (let p = nx[c]; p !== a; p = nx[p]) if (ar(pv[p], p, nx[p]) <= eps && ar(a, b, p) >= -eps && ar(b, c, p) >= -eps && ar(c, a, p) >= -eps && d2(p, a) > eps && d2(p, b) > eps && d2(p, c) > eps) return -1;
    return s / Math.max(d2(a, b), d2(b, c), d2(c, a)); };
  for (let i = 0; i < n; i++) score[i] = rate(i);
  for (let left = n; left > 3; left--) {
    let best = -1; for (let i = 0; i < n; i++) if (alive[i] && (best < 0 || score[i] > score[best])) best = i;
    const a = pv[best], c = nx[best]; out.push([a, best, c]); alive[best] = 0; nx[a] = c; pv[c] = a; score[a] = rate(a); score[c] = rate(c);
  }
  const l = alive.indexOf(1); out.push([l, nx[l], nx[nx[l]]]); return out;
}

// join neighbouring triangles into four-sided faces where the pair is nearly flat (angle, degrees), convex and carries one colour / one texture
function joinQuads(m, angle) {
  const T = topology(m), N = faceNormals(m), minCos = Math.cos((angle == null ? 25 : angle) * Math.PI / 180), list = [];
  const same = (a, b) => (!a && !b) || (a && b && Math.abs(a[0] - b[0]) < 1e-4 && Math.abs(a[1] - b[1]) < 1e-4);
  for (const e of T.edges) {
    if (e.bad || e.faces.length !== 2) continue;
    const h = T.half(e.a, e.b), g = T.half(e.b, e.a); if (!h || !g) continue;
    const F = m.f[h.f], G = m.f[g.f]; if (F.v.length !== 3 || G.v.length !== 3) continue;
    const flat = dot(N[h.f], N[g.f]); if (flat < minCos || String(F.c) !== String(G.c) || !F.uv !== !G.uv) continue;
    if (F.uv && !(same(F.uv[h.i], G.uv[(g.i + 1) % 3]) && same(F.uv[(h.i + 1) % 3], G.uv[g.i]))) continue;
    const q = [F.v[h.i], G.v[(g.i + 2) % 3], F.v[(h.i + 1) % 3], F.v[(h.i + 2) % 3]], P = q.map((i) => m.v[i]), n = unit(add(N[h.f], N[g.f]));
    let bend = 0; for (let i = 0; i < 4; i++) { const u = unit(sub(P[(i + 1) % 4], P[i])), w = unit(sub(P[(i + 3) % 4], P[i])); if (dot(cross(u, w), n) < 0.05) { bend = 9; break; } bend = Math.max(bend, Math.abs(dot(u, w))); }
    if (bend > 0.97) continue;
    list.push({ cost: bend + (1 - flat) * 4, a: h.f, b: g.f, face: { v: q, c: F.c, uv: F.uv && [F.uv[h.i], G.uv[(g.i + 2) % 3], F.uv[(h.i + 1) % 3], F.uv[(h.i + 2) % 3]] } });
  }
  list.sort((x, y) => x.cost - y.cost || x.a - y.a);
  const gone = new Set(), f = [], at = new Map();
  for (const j of list) if (!gone.has(j.a) && !gone.has(j.b)) { gone.add(j.a); gone.add(j.b); at.set(Math.min(j.a, j.b), j.face); }
  m.f.forEach((q, i) => { if (at.has(i)) f.push(at.get(i)); else if (!gone.has(i)) f.push(q); });
  return { name: m.name, v: m.v, f, crease: m.crease };
}
// join faces of one group into a single many-sided face where the outline is one simple loop; groups with holes stay as they are.
// group: one value per face; faces join only inside the same group
function joinGroups(m, group) {
  const T = topology(m), seen = new Uint8Array(m.f.length), f = [], left = [];
  m.f.forEach((_, s) => {
    if (seen[s]) return; const part = [s]; seen[s] = 1; const next = new Map(); let ok = true;
    for (let k = 0; k < part.length; k++) { const q = m.f[part[k]]; q.v.forEach((a, i) => { const b = q.v[(i + 1) % q.v.length], h = T.half(b, a);
      if (h && group[h.f] === group[s]) { if (!seen[h.f]) { seen[h.f] = 1; part.push(h.f); } } else { if (next.has(a)) ok = false; next.set(a, { b, uv: q.uv && q.uv[i] }); } }); }
    if (part.length > 1 && ok) { const a0 = next.keys().next().value, v = [], uv = []; let a = a0; do { const e = next.get(a); v.push(a); uv.push(e.uv); a = e.b; } while (a !== a0 && v.length <= next.size);
      const inner = new Set(part.flatMap((i) => m.f[i].v)).size;
      if (v.length === next.size && inner === v.length) { f.push({ v, c: m.f[s].c, uv: m.f[s].uv ? uv : null }); return; } }
    for (const i of part) { if (part.length > 1) left.push(f.length); f.push(m.f[i]); }
  });
  return { mesh: { name: m.name, v: m.v, f, crease: m.crease }, left };
}

/* ---------- to and from Pixel Scape's model format (models.js) ---------- */
// opt.quads: angle for joining triangles into four-sided faces (false = keep triangles); opt.weld: joining distance
function fromModel(model, opt) {
  opt = opt || {};
  const v = [], f = []; for (let i = 0; i < model.v.length; i += 3) v.push([model.v[i], model.v[i + 1], model.v[i + 2]]);
  for (let i = 0; i < model.f.length; i += 3) f.push({ v: [model.f[i], model.f[i + 1], model.f[i + 2]], c: model.tc ? [model.tc[i], model.tc[i + 1], model.tc[i + 2]] : null,
    uv: model.uv ? [0, 1, 2].map((k) => [model.uv[(i + k) * 2], model.uv[(i + k) * 2 + 1]]) : null });
  let m = weld({ name: model.name, v, f, crease: {} }, opt.weld);
  if (opt.quads !== false) m = joinQuads(m, opt.quads);
  const c = check(m); return c.closed && c.volume < 0 ? flip(m) : m;
}
// -> { model, fit }. model: what the renderers, files and exports use. It is centred and scaled to a -1..1 box, so pass fit to place().
// opt.smooth: edges bent more than this many degrees stay hard when the object is shaded smooth (180 = never).
function toModel(m, opt) {
  const cos = Math.cos(((opt && opt.smooth != null) ? opt.smooth : 35) * Math.PI / 180), T = topology(m), N = faceNormals(m), P = [], I = [], TC = [], UV = [];
  if (!m.f.length) throw new Error("the model has no faces");
  const own = m.f.map((f) => new Array(f.v.length));   // the output point of each face corner: shared across soft edges only
  const soft = (a, b, fi) => { const h = T.half(a, b); return h && dot(N[h.f], N[fi]) >= cos ? h : null; };
  m.f.forEach((f, fi) => f.v.forEach((p, i) => {
    if (own[fi][i] != null) return; const id = P.length / 3; P.push(m.v[p][0], m.v[p][1], m.v[p][2]); const todo = [[fi, i]]; own[fi][i] = id;
    while (todo.length) { const [a, j] = todo.pop(), q = m.f[a].v, n = q.length, h = soft(p, q[(j + n - 1) % n], a), g = soft(q[(j + 1) % n], p, a);
      for (const [x, k] of [h && [h.f, h.i], g && [g.f, (g.i + 1) % m.f[g.f].v.length]].filter(Boolean)) if (own[x][k] == null) { own[x][k] = id; todo.push([x, k]); } }
  }));
  const colour = m.f.some((f) => f.c), tex = m.f.length > 0 && m.f.every((f) => f.uv);
  m.f.forEach((f, fi) => { for (const t of triangulate(m, fi)) { for (const i of t) { I.push(own[fi][i]); if (tex) UV.push(f.uv[i][0], f.uv[i][1]); } if (colour) TC.push(...(f.c || [200, 200, 200])); } });
  const { mn, mx } = bounds({ v: m.f.flatMap((f) => f.v.map((i) => m.v[i])) });
  return { model: finishMesh(m.name, P, I, colour ? TC : null, tex ? UV : null), fit: { c: [0, 1, 2].map((k) => (mn[k] + mx[k]) / 2), half: Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) / 2 || 1 } };
}
const NOFIT = { c: [0, 0, 0], half: 1 };
// a direction in an object's own space, turned the way the object is (the scene's order: front/back roll, lean, then heading)
function turned(o, d) {
  const r = (k) => (o[k] || 0) * Math.PI / 180, z = r("rz"), x = r("rx"), y = r("ry"), a = d[0] * Math.cos(z) - d[1] * Math.sin(z), b = d[0] * Math.sin(z) + d[1] * Math.cos(z);
  const e = b * Math.cos(x) - d[2] * Math.sin(x), f = b * Math.sin(x) + d[2] * Math.cos(x); return [a * Math.cos(y) + f * Math.sin(y), e, f * Math.cos(y) - a * Math.sin(y)];
}
// new x, y, z, s for a scene object so that an edited model stays where it was (before: the fit of the model it shows now)
function place(o, fit, before) {
  const b = before || NOFIT, s0 = o.s / b.half, d = sub(fit.c, b.c), t = turned(o, [d[0] * s0 * (o.sx || 1), d[1] * s0 * (o.sy || 1), d[2] * s0 * (o.sz || 1)]);
  return { x: o.x + t[0], y: o.y + t[1], z: o.z + t[2], s: s0 * fit.half };
}
const pack = (m) => JSON.stringify({ name: m.name, v: m.v, f: m.f.map((f) => (f.c || f.uv ? [f.v, f.c || 0, f.uv || 0] : [f.v])), crease: m.crease });
function unpack(s) { const j = typeof s === "string" ? JSON.parse(s) : s; return { name: j.name, v: j.v, f: j.f.map((f) => ({ v: f[0], c: f[1] || null, uv: f[2] || null })), crease: j.crease || {} }; }

/* ---------- starting shapes (four-sided faces, ready to edit) ---------- */
function box(x, y, z) { x = (x || 2) / 2; y = (y || x * 2) / 2; z = (z || x * 2) / 2;
  return make([[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z], [-x, -y, -z], [x, -y, -z], [x, y, -z], [-x, y, -z]], [[0, 1, 2, 3], [1, 5, 6, 2], [5, 4, 7, 6], [4, 0, 3, 7], [3, 2, 6, 7], [4, 5, 1, 0]], "Box"); }
function grid(nx, nz, w, d) { nx = nx || 1; nz = nz || nx; w = w || 2; d = d || w; const v = [], f = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) v.push([(i / nx - 0.5) * w, 0, (j / nz - 0.5) * d]);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; f.push([a, a + nx + 1, a + nx + 2, a + 1]); } return make(v, f, "Plane"); }
function cylinder(sides, r, h) { const n = Math.max(3, sides || 32); r = r || 1; h = (h || 2) / 2; const v = [], f = [], lo = [], hi = [];
  for (let i = 0; i < n; i++) { const a = -i / n * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r, j = (i + 1) % n; v.push([x, -h, z], [x, h, z]); f.push([i * 2, j * 2, j * 2 + 1, i * 2 + 1]); lo.unshift(i * 2); hi.push(i * 2 + 1); }
  return make(v, f.concat([lo, hi]), "Cylinder"); }
function sphere(cuts, r) { // a rounded box, so there are no pinched poles
  let m = box(2, 2, 2); for (let i = 0; i < (cuts == null ? 3 : cuts); i++) m = subdivide(m, { smooth: false }).mesh; m.v = m.v.map((p) => mul(unit(p), r || 1)); m.name = "Sphere"; return m; }

/* ---------- picking helpers ---------- */
// edges bent by more than angle degrees (between two faces)
function sharpEdges(m, angle) { const N = faceNormals(m), c = Math.cos((angle == null ? 30 : angle) * Math.PI / 180); return topology(m).edges.filter((e) => !e.bad && e.faces.length === 2 && dot(N[e.faces[0]], N[e.faces[1]]) < c - 1e-9).map((e) => [e.a, e.b]); }
// the line of edges running on from one edge, straight across four-way points
function edgeLoop(m, edge) {
  const T = topology(m), out = [edge.slice()], seen = new Set([ekey(edge[0], edge[1])]);
  for (const dir of [1, 0]) { let a = edge[1 - dir], b = edge[dir];
    for (;;) { const nb = T.edges.length && T.corners[b]; if (nb.length !== 4) break;
      const h = T.half(a, b); if (!h) break; const q = m.f[h.f].v, side = T.half(q[(h.i + 2) % q.length], b); if (!side) break;   // turn past one face, take the next edge
      const p = m.f[side.f].v, c = p[(side.i + 2) % p.length]; if (seen.has(ekey(b, c)) || !T.edge(b, c)) break; seen.add(ekey(b, c)); out.push([b, c]); a = b; b = c; } }
  return out;
}
function movePoints(m, points, fn) { const r = clone(m); for (const i of new Set(points)) r.v[i] = Array.isArray(fn) ? add(r.v[i], fn) : fn(r.v[i], i); return done(r, null, null, [...new Set(points)]); }
function deleteFaces(m, faces) { const s = new Set(faces); return done(tidy(Object.assign({}, m, { f: m.f.filter((_, i) => !s.has(i)) })).mesh); }
function setCrease(m, list, value) { const r = Object.assign({}, m, { crease: Object.assign({}, m.crease) }); for (const [a, b] of list) { if (value > 0) r.crease[ekey(a, b)] = Math.min(1, value); else delete r.crease[ekey(a, b)]; } return done(r, null, list); }

/* ---------- extrude and inset ---------- */
// Both lift the picked faces off on fresh points and wall the gap. shift(info) says how far each fresh point moves.
function lift(m, faces, each, plan) {
  const S = new Set(faces); for (const i of S) if (!m.f[i]) throw new Error("there is no face " + i);
  if (!S.size) throw new Error("pick one or more faces first");
  const T = topology(m), N = faceNormals(m), inside = (a, b) => { const h = !each && T.half(b, a); return h && S.has(h.f) ? h : null; };   // the picked face across the edge a -> b
  const part = new Map(), solid = new Set();   // connected pieces; a piece with nothing around it but open border gets a back, so a flat sheet becomes a solid
  for (const s of S) if (!part.has(s)) { const list = [s]; part.set(s, s); let border = false, joined = false;
    for (let k = 0; k < list.length; k++) { const q = m.f[list[k]].v; q.forEach((a, i) => { const b = q[(i + 1) % q.length], h = T.half(b, a); if (!h) border = true; else if (!S.has(h.f)) joined = true; if (h && S.has(h.f) && !part.has(h.f)) { part.set(h.f, s); list.push(h.f); } }); }
    if (border && !joined) solid.add(s); }
  // group the picked corners round each point: corners that meet across a picked edge share one fresh point
  const fresh = new Map(), groups = [], v = m.v.slice(), id = (f, i) => f + ":" + i;
  for (const f of S) m.f[f].v.forEach((p, i) => { if (fresh.has(id(f, i))) return;
    const g = { p, corners: [], normals: [], rims: [], own: false }, todo = [[f, i]]; fresh.set(id(f, i), g);
    while (todo.length) { const [a, j] = todo.pop(), q = m.f[a].v, n = q.length, nx = q[(j + 1) % n], pv = q[(j + n - 1) % n]; g.corners.push([a, j]); g.normals.push(N[a]);
      const h = inside(pv, p), k = inside(p, nx), more = [h && [h.f, h.i], k && [k.f, (k.i + 1) % m.f[k.f].v.length]];
      if (!h) g.rims.push(cross(N[a], unit(sub(m.v[p], m.v[pv])))); if (!k) g.rims.push(cross(N[a], unit(sub(m.v[nx], m.v[p]))));
      for (const c of more) if (c && !fresh.has(id(c[0], c[1]))) { fresh.set(id(c[0], c[1]), g); todo.push(c); } }
    g.fresh = g.rims.length > 0 || g.corners.length !== T.corners[p].length || solid.has(part.get(f)); groups.push(g); });
  const get = (f, i) => fresh.get(id(f, i)); plan(groups, S, N, get);
  for (const g of groups) { const to = add(m.v[g.p], g.move); if (g.fresh) { g.id = v.length; v.push(to); } else { g.id = g.p; v[g.p] = to; } }
  const F = [], top = [], crease = Object.assign({}, m.crease);
  m.f.forEach((f, fi) => { if (!S.has(fi)) { F.push(f); return; } const fld = f.uv && groups.inPlane ? uvField(m, fi) : null;
    top.push(F.length); F.push({ v: f.v.map((_, i) => get(fi, i).id), c: f.c, uv: f.uv && (fld ? f.v.map((p, i) => fld(add(m.v[p], get(fi, i).flat))) : f.uv) }); });
  for (const fi of S) { const f = m.f[fi], n = f.v.length, fld = uvField(m, fi);
    if (solid.has(part.get(fi))) F.push({ v: f.v.slice().reverse(), c: f.c, uv: f.uv && f.uv.slice().reverse() });
    f.v.forEach((a, i) => { const j = (i + 1) % n, b = f.v[j], A = get(fi, i), B = get(fi, j), k = m.crease[ekey(a, b)]; if (k) crease[ekey(A.id, B.id)] = k; if (inside(a, b)) return;
      let uv = null;
      if (f.uv && groups.inPlane) uv = [f.uv[i], f.uv[j], fld(add(m.v[b], B.flat)), fld(add(m.v[a], A.flat))];
      else if (f.uv) { const t = f.uv[i], w = f.uv[j], h = len(A.move) / (len(sub(m.v[a], m.v[b])) || 1), d = [(w[1] - t[1]) * h, (t[0] - w[0]) * h]; uv = [t, w, [w[0] - d[0], w[1] - d[1]], [t[0] - d[0], t[1] - d[1]]]; }   // walls keep the picture's scale
      F.push({ v: [a, b, B.id, A.id], c: f.c, uv }); }); }
  const t = tidy({ name: m.name, v, f: F, crease }, top); return done(t.mesh, t.faces);
}
// opt: distance (along the faces' normals; walls keep an even thickness), or along: [x, y, z]; each: every face on its own
function extrude(m, faces, opt) {
  opt = opt || {}; const d = opt.distance == null ? 0.25 : opt.distance;
  return lift(m, faces, !!opt.each, (groups) => { for (const g of groups) g.move = opt.along ? opt.along.slice() : mul(moveFor(g.normals, g.normals.map(() => 1), 4), d); });
}
// opt: width of the rim, depth (moves the middle in or out as well), each. The width stops before any side shrinks to nothing.
function inset(m, faces, opt) {
  opt = opt || {}; let w = opt.width == null ? 0.1 : Math.max(0, opt.width);
  return lift(m, faces, !!opt.each, (groups, S, N, get) => {
    for (const g of groups) g.in = g.rims.length ? moveFor(g.rims.concat(g.normals), g.rims.map(() => 1).concat(g.normals.map(() => 0)), 6) : [0, 0, 0];
    for (const fi of S) { const q = m.f[fi].v; q.forEach((a, i) => { const j = (i + 1) % q.length, e = sub(m.v[q[j]], m.v[a]), l = len(e), k = -dot(sub(get(fi, j).in, get(fi, i).in), e) / (l || 1); if (k > 1e-9) w = Math.min(w, l / k * 0.995); }); }
    for (const g of groups) { g.flat = mul(g.in, w); g.move = opt.depth ? mad(g.flat, moveFor(g.normals, g.normals.map(() => 1), 4), opt.depth) : g.flat; }
    groups.inPlane = true;
  });
}

/* ---------- bevel ---------- */
// points on the round that leaves leg end A heading for M and arrives at B from M; s pieces, ends left out
function arcPoints(A, B, M, s) {
  const u = sub(A, M), w = sub(B, M), lu = len(u), lw = len(w), out = [];
  const turn = lu > 1e-12 && lw > 1e-12 ? Math.PI - Math.acos(Math.max(-1, Math.min(1, dot(u, w) / lu / lw))) : 0;
  for (let i = 1; i < s; i++) { const t = i / s; let a, b;
    if (turn < 1e-3) { a = 1 - t; b = t; if (lu < 1e-12 || lw < 1e-12) { out.push(lerp(A, B, t)); continue; } }
    else if (turn > 3.1) { a = (1 - t) ** 2; b = t * t; }
    else { const p = turn * t, k = Math.tan(turn / 2); b = (1 - Math.cos(p)) / (Math.sin(turn) * k); a = 1 - Math.sin(p) / k + (1 - Math.cos(p)) * Math.cos(turn) / (Math.sin(turn) * k); }
    out.push(mad(mad(M, u, a), w, b)); }
  return out;
}
// the ball that best fits a ring of points, or null if none fits well
function ballFit(P) {
  const o = mean(P), A = [0, 1, 2, 3].map(() => [0, 0, 0, 0]), b = [0, 0, 0, 0];
  for (const p of P) { const d = sub(p, o), r = [2 * d[0], 2 * d[1], 2 * d[2], 1], s = dot(d, d); for (let i = 0; i < 4; i++) { b[i] += r[i] * s; for (let j = 0; j < 4; j++) A[i][j] += r[i] * r[j]; } }
  const x = solve(A, b); if (!x) return null; const c = add(o, x), r2 = x[3] + dot(x, x); if (!(r2 > 0)) return null;
  const r = Math.sqrt(r2), size = Math.max(...P.map((p) => len(sub(p, o)))); return P.every((p) => Math.abs(len(sub(p, c)) - r) < size * 0.12) ? c : null;
}
// opt: width (distance from the edge), segments (1 = a flat cut, more = round). The width stops before neighbouring cuts would cross.
function bevel(m, list, opt) {
  opt = opt || {}; const s = Math.max(1, Math.min(32, Math.round(opt.segments || 1))); let w = opt.width == null ? 0.1 : opt.width;
  const T = topology(m), N = faceNormals(m), B = new Set();
  for (const [a, b] of list) { const e = T.edge(a, b); if (e && !e.bad && T.half(a, b) && T.half(b, a)) B.add(ekey(a, b)); }
  if (!B.size) throw new Error("pick one or more edges that have a face on both sides");
  if (!(w > 0)) return done(m, null, list);
  for (let todo = [...B]; todo.length;) for (const p of todo.pop().split("_").map(Number)) { // a cut can't stop at a point in the middle of a line
    const c = T.corners[p]; if (c.length !== 2) continue; for (const { f, i } of c) { const q = m.f[f].v, o = q[(i + 1) % q.length], k = ekey(p, o); if (!B.has(k) && T.half(p, o) && T.half(o, p)) { B.add(k); todo.push(k); } } }
  const isB = (a, b) => B.has(ekey(a, b)), v = m.v.slice(), at = m.f.map((f) => new Array(f.v.length)), F = [], cut = [], ends = new Map(), crease = {}, slid = new Map();
  const touched = new Set([...B].flatMap((k) => k.split("_").map(Number))), fans = [];
  // walk the faces round each touched point, counter-clockwise
  for (const p of touched) { const left = new Map(T.corners[p].map((c) => [c.f + ":" + c.i, c]));
    while (left.size) { let c = left.values().next().value; const first = c, n = (x) => m.f[x.f].v.length, nxt = (x) => m.f[x.f].v[(x.i + 1) % n(x)], prv = (x) => m.f[x.f].v[(x.i + n(x) - 1) % n(x)];
      let closed = false; for (;;) { const h = T.half(nxt(c), p); if (!h) break; const g = { f: h.f, i: (h.i + 1) % m.f[h.f].v.length }; if (g.f === first.f && g.i === first.i) { closed = true; c = first; break; } c = g; }
      const ring = []; for (let g = c; g;) { left.delete(g.f + ":" + g.i); ring.push({ f: g.f, i: g.i, out: nxt(g), in: prv(g) }); const h = T.half(p, prv(g)); g = h && !(h.f === c.f && h.i === c.i) ? h : null; }
      if (ring.some((x) => isB(p, x.out) || isB(p, x.in))) fans.push({ p, ring, closed, cuts: ring.filter((x, i) => isB(p, x.out)).length + (!closed && isB(p, ring[ring.length - 1].in) ? 1 : 0) }); } }
  // how each new point moves per unit of width
  const node = (p, d) => ({ p, d, id: -1 }), dirTo = (a, b) => unit(sub(m.v[b], m.v[a]));
  for (const fan of fans) { const { p, ring, closed } = fan, stay = node(p, [0, 0, 0]), slide = new Map(), reach = new Map(); stay.id = p; fan.nodes = [];
    // between two cut edges a flat face may come in several pieces: they all share the one point the whole face would get
    const R = ring.length; ring.forEach((c, i) => { if (!isB(p, c.out) || isB(p, c.in)) return; const part = [c]; let k = i;
      while (!isB(p, ring[k].in) && part.length < R) { k++; if (k === R) { if (!closed) return; k = 0; } part.push(ring[k]); } if (ring[k].in === c.out || part.some((x) => dot(N[x.f], N[c.f]) < 0.999999)) return;
      const n = N[c.f], q = node(p, moveFor([cross(n, dirTo(p, c.out)), mul(cross(n, dirTo(p, ring[k].in)), -1), n], [1, 1, 0], 5)); fan.nodes.push(q); for (const x of part) { x.a = x.b = q; if (x !== ring[k]) slid.set(p + ">" + x.in, q); at[x.f][x.i] = { a: q, b: q, mid: [] }; } });
    for (const c of ring) { const bo = isB(p, c.out), bi = isB(p, c.in); if (c.a || bo === bi) continue; const e = bo ? c.in : c.out, sin = len(cross(dirTo(p, c.in), dirTo(p, c.out))); if (!reach.has(e)) reach.set(e, []); reach.get(e).push(1 / Math.max(0.25, sin)); }
    for (const [e, r] of reach) { const q = node(p, mul(dirTo(p, e), r.reduce((a, b) => a + b, 0) / r.length)); slide.set(e, q); fan.nodes.push(q); slid.set(p + ">" + e, q); }
    for (const c of ring) { if (c.a) continue; const bo = isB(p, c.out), bi = isB(p, c.in);
      if (bo && bi) { const n = N[c.f], q = node(p, moveFor([cross(n, dirTo(p, c.out)), mul(cross(n, dirTo(p, c.in)), -1), n], [1, 1, 0], 5)); fan.nodes.push(q); c.a = c.b = q; }
      else if (bo) c.a = c.b = slide.get(c.in); else if (bi) c.a = c.b = slide.get(c.out);
      else { c.a = slide.get(c.out) || stay; c.b = slide.get(c.in) || stay; }   // a: the new point on the outgoing side, b: on the incoming side
      at[c.f][c.i] = { a: c.a, b: c.b, mid: [] }; } }
  m.f.forEach((f, fi) => f.v.forEach((a, i) => { const j = (i + 1) % f.v.length, A = at[fi][i], C = at[fi][j]; if (!A && !C) return; const e = sub(m.v[f.v[j]], m.v[a]), l = len(e), k = -dot(sub(C ? C.b.d : [0, 0, 0], A ? A.a.d : [0, 0, 0]), e) / (l || 1); if (k > 1e-9) w = Math.min(w, l / k * 0.995); }));
  const put = (p) => { v.push(p); return v.length - 1; };
  for (const fan of fans) for (const q of fan.nodes) q.id = put(mad(m.v[q.p], q.d, w));
  // the rounds across each cut edge at each end, and the patch where three or more meet
  const patches = [];
  for (const { p, ring, closed, cuts } of fans) { const sides = [], V = m.v[p];
    const arc = (e, A, C) => { let M = V; if (cuts > 2) { const d = dirTo(p, e); M = mad(V, d, (dot(sub(v[A.id], V), d) + dot(sub(v[C.id], V), d)) / 2); } return [A.id, ...arcPoints(v[A.id], v[C.id], M, s).map(put), C.id]; };
    const cuts2 = closed && cuts === 2 && ring.every((c) => c.a === c.b) && new Set(ring.map((c) => c.a)).size === 2;
    ring.forEach((c, i) => { const before = i ? ring[i - 1] : closed ? ring[ring.length - 1] : null;
      if (before && isB(p, c.out)) { const pts = cuts2 && sides.length ? sides[0].pts.slice().reverse() : arc(c.out, before.b, c.a); sides.push({ pts, e: c.out }); ends.set(p + ">" + c.out, pts); }
      if (c.a !== c.b) sides.push({ pts: [c.a.id, c.b.id], c }); });
    if (cuts2) continue;
    const arcs = sides.filter((x) => x.e != null), flats = sides.filter((x) => x.c), src = ring[0].f;
    if (closed && cuts === 1 && flats.length === 1) { const a = arcs[0].pts; at[flats[0].c.f][flats[0].c.i].mid = a.slice(1, -1); continue; }   // the round ends in the face it runs into
    if (closed ? sides.length < 3 : sides.length < 2) { if (closed && sides.length === 2) patches.push({ v: [...sides[0].pts.slice(0, -1), ...sides[1].pts.slice(0, -1)], src }); continue; }
    if (cuts === 1) { patches.push({ v: sides.flatMap((x) => x.pts.slice(0, -1)).concat(closed ? [] : [sides[sides.length - 1].pts.slice(-1)[0]]), src }); continue; }
    if (!closed) sides.push({ pts: [sides[sides.length - 1].pts.slice(-1)[0], sides[0].pts[0]] });
    for (const x of sides) if (x.e == null && s > 1) { const a = v[x.pts[0]], b = v[x.pts[1]], mid = []; for (let i = 1; i < s; i++) mid.push(put(lerp(a, b, i / s))); x.pts = [x.pts[0], ...mid, x.pts[1]]; if (x.c) at[x.c.f][x.c.i].mid = mid.slice().reverse(); }
    // fill: a square grid grows from every corner of the ring; they meet in the middle (even) or round a centre face (odd)
    const n = sides.length, h = Math.floor(s / 2), even = s % 2 === 0, ids = new Map(), inner = new Map();
    const pt = (i, j, k) => { i = (i + n) % n; if (k === 0) return sides[i].pts[j]; if (j === 0) return sides[(i + n - 1) % n].pts[s - k];
      const key = even && j === h && k === h ? "c" : even && j === h ? (i + 1) % n + "," + k + "," + h : i + "," + j + "," + k; if (!ids.has(key)) { const q = put(V); ids.set(key, q); inner.set(q, new Set()); } return ids.get(key); };
    const quads = []; for (let i = 0; i < n; i++) { for (let j = 0; j < h; j++) for (let k = 0; k < h; k++) quads.push([pt(i, j, k), pt(i, j + 1, k), pt(i, j + 1, k + 1), pt(i, j, k + 1)]);
      if (!even) for (let k = 0; k < h; k++) quads.push([pt(i, h, k), pt(i + 1, k, h), pt(i + 1, k + 1, h), pt(i, h, k + 1)]); }
    if (!even) quads.push(sides.map((_, i) => pt(i, h, h)));
    for (const q of quads) { patches.push({ v: q, src }); q.forEach((a, i) => { const b = q[(i + 1) % q.length]; if (inner.has(a)) inner.get(a).add(b); if (inner.has(b)) inner.get(b).add(a); }); }
    if (inner.size) { const rim = [...new Set(sides.flatMap((x) => x.pts))].map((i) => v[i]), mid = mean(rim), ball = ballFit(rim), rad = new Map(); for (const i of inner.keys()) v[i] = mid;
      const R = (i) => (rad.has(i) ? rad.get(i) : len(sub(v[i], ball))); if (ball) for (const i of inner.keys()) rad.set(i, len(sub(rim[0], ball)));
      for (let pass = 0; pass < 20 + s * 8; pass++) for (const [i, nb] of inner) { const l = [...nb]; v[i] = mean(l.map((q) => v[q])); if (ball) rad.set(i, l.reduce((a, q) => a + R(q), 0) / l.length); }
      if (ball) for (const i of inner.keys()) v[i] = mad(ball, unit(sub(v[i], ball)), rad.get(i)); }
  }
  // put it together: trimmed faces, strips along the cut edges, corner patches
  const fields = new Map(), field = (fi) => { if (!fields.has(fi)) fields.set(fi, uvField(m, fi)); return fields.get(fi); };
  const push = (q, fi, isCut) => { const fl = field(fi); if (isCut) cut.push(F.length); F.push({ v: q, c: m.f[fi].c, uv: fl && q.map((i) => fl(v[i])) }); };
  m.f.forEach((f, fi) => { if (!at[fi].some(Boolean)) { F.push(f); return; } push(f.v.flatMap((p, i) => { const c = at[fi][i]; return !c ? [p] : c.a === c.b ? [c.a.id] : [c.b.id, ...c.mid, c.a.id]; }), fi); });
  for (const key of B) { const [a, b] = key.split("_").map(Number), L = T.half(a, b).f, Rf = T.half(b, a).f, A = ends.get(a + ">" + b).slice().reverse(), C = ends.get(b + ">" + a); for (let k = 0; k < s; k++) push([C[k], A[k], A[k + 1], C[k + 1]], k < s / 2 ? L : Rf, true); }
  for (const x of patches) push(x.v, x.src, true);
  for (const key in m.crease) { if (B.has(key)) continue; const [a, b] = key.split("_").map(Number), A = slid.get(a + ">" + b), C = slid.get(b + ">" + a); crease[ekey(A ? A.id : a, C ? C.id : b)] = m.crease[key]; }
  const t = tidy({ name: m.name, v, f: F, crease }, cut); return done(t.mesh, t.faces);
}

/* ---------- loop cut ---------- */
// cuts a ring of four-sided faces crosswise, starting at one edge. opt: cuts (how many), slide (-1..1, towards the edge's second point)
function loopCut(m, edge, opt) {
  opt = opt || {}; const n = Math.max(1, Math.min(64, Math.round(opt.cuts || 1))), sl = Math.max(-1, Math.min(1, opt.slide || 0)) * 0.98 / (n + 1), T = topology(m), S = new Map(), v = m.v.slice();
  const start = T.edge(edge[0], edge[1]); if (!start || !start.faces.some((f) => m.f[f].v.length === 4)) throw new Error("a loop cut needs an edge beside a four-sided face");
  const split = (a, b) => { const ids = []; for (let k = 1; k <= n; k++) { ids.push(v.length); v.push(lerp(m.v[a], m.v[b], k / (n + 1) + sl)); } S.set(ekey(a, b), { a, ids }); };
  split(edge[0], edge[1]);
  for (const f0 of start.faces) { let [p, q] = edge, f = f0;
    while (f != null && m.f[f].v.length === 4) { const c = m.f[f].v, i = c.indexOf(p), other = (k, o) => (c[(k + 1) % 4] === o ? c[(k + 3) % 4] : c[(k + 1) % 4]), p2 = other(i, q), q2 = other(c.indexOf(q), p); if (S.has(ekey(p2, q2))) break;
      split(p2, q2); p = p2; q = q2; const e = T.edge(p, q); f = e.bad ? null : e.faces.find((x) => x !== f); } }
  const ts = Array.from({ length: n }, (_, k) => (k + 1) / (n + 1) + sl), get = (a, b) => { const e = S.get(ekey(a, b)); return !e ? null : e.a === a ? { ids: e.ids, t: ts } : { ids: e.ids.slice().reverse(), t: ts.map((t) => 1 - t).reverse() }; };
  const F = [], lines = [], crease = Object.assign({}, m.crease);
  for (const f of m.f) { const q = f.v, E = q.map((a, i) => get(a, q[(i + 1) % q.length])); if (!E.some(Boolean)) { F.push(f); continue; }
    const U = q.length === 4 && E[0] && E[2] ? E[0] : null, W = q.length === 4 && E[1] && E[3] ? E[1] : null;
    if ((!U && !W) || (!U && (E[0] || E[2])) || (!W && (E[1] || E[3]))) { // the loop ends here: the face keeps the new points on its side
      F.push({ v: q.flatMap((a, i) => [a, ...(E[i] ? E[i].ids : [])]), c: f.c, uv: f.uv && q.flatMap((_, i) => [f.uv[i], ...(E[i] ? E[i].t.map((t) => lerp(f.uv[i], f.uv[(i + 1) % q.length], t)) : [])]) }); continue; }
    const lo = [q[0], ...(U ? U.ids : []), q[1]], hi = [q[3], ...(U ? get(q[3], q[2]).ids : []), q[2]], lt = [q[0], ...(W ? get(q[0], q[3]).ids : []), q[3]], rt = [q[1], ...(W ? W.ids : []), q[2]], tu = [0, ...(U ? U.t : []), 1], tw = [0, ...(W ? W.t : []), 1];
    const uvAt = (i, j) => lerp(lerp(f.uv[0], f.uv[1], tu[i]), lerp(f.uv[3], f.uv[2], tu[i]), tw[j]), nu = tu.length - 1, nw = tw.length - 1;
    const G = tw.map((_, j) => tu.map((_, i) => { if (j === 0) return lo[i]; if (j === nw) return hi[i]; if (i === 0) return lt[j]; if (i === nu) return rt[j]; v.push(lerp(v[lo[i]], v[hi[i]], tw[j])); return v.length - 1; }));
    for (let j = 0; j < nw; j++) for (let i = 0; i < nu; i++) F.push({ v: [G[j][i], G[j][i + 1], G[j + 1][i + 1], G[j + 1][i]], c: f.c, uv: f.uv && [uvAt(i, j), uvAt(i + 1, j), uvAt(i + 1, j + 1), uvAt(i, j + 1)] });
    for (let i = 1; i < nu; i++) for (let j = 0; j < nw; j++) lines.push([G[j][i], G[j + 1][i]]); for (let j = 1; j < nw; j++) for (let i = 0; i < nu; i++) lines.push([G[j][i], G[j][i + 1]]); }
  for (const [k, e] of S) if (crease[k]) { const [a, b] = k.split("_").map(Number), line = [e.a, ...e.ids, e.a === a ? b : a]; for (let i = 0; i + 1 < line.length; i++) crease[ekey(line[i], line[i + 1])] = crease[k]; delete crease[k]; }
  return done({ name: m.name, v, f: F, crease }, null, lines);
}

/* ---------- subdivide ---------- */
// opt: levels, smooth (Catmull-Clark rounding, the default; creased and open edges stay put), faces (only these; plain splitting)
function subdivide(m, opt) {
  opt = opt || {}; const levels = Math.max(0, Math.min(6, opt.levels == null ? 1 : Math.round(opt.levels))), smooth = opt.smooth !== false && !opt.faces;
  let r = done(m, opt.faces || m.f.map((_, i) => i));
  for (let l = 0; l < levels; l++) { if (r.mesh.f.reduce((a, f) => a + f.v.length, 0) > 2e6) throw new Error("too many faces; lower the subdivision level"); r = splitOnce(r.mesh, smooth, opt.faces ? new Set(r.faces) : null); }
  return r;
}
function splitOnce(m, smooth, only) {
  const T = topology(m), v = m.v.map((p) => p.slice()), mid = new Map(), crease = {}, F = [], sel = [], fp = m.f.map((_, i) => (only && !only.has(i) ? -1 : (v.push(faceCentre(m, i)), v.length - 1)));
  const hard = (e) => (e.bad || e.faces.length !== 2 ? 1 : m.crease[ekey(e.a, e.b)] || 0), round = m.v.map(() => ({ F: [0, 0, 0], R: [0, 0, 0], n: 0, hard: [], sum: 0 }));
  for (const e of T.edges) { const c = m.crease[ekey(e.a, e.b)]; if (only && !e.faces.some((f) => only.has(f))) { if (c) crease[ekey(e.a, e.b)] = c; continue; }
    const half = lerp(m.v[e.a], m.v[e.b], 0.5), k = hard(e); mid.set(ekey(e.a, e.b), v.length); if (c) { crease[ekey(e.a, v.length)] = c; crease[ekey(e.b, v.length)] = c; }
    v.push(smooth && k < 1 ? lerp(mul(add(add(m.v[e.a], m.v[e.b]), add(v[fp[e.faces[0]]], v[fp[e.faces[1]]])), 0.25), half, k) : half);
    if (smooth) for (const [a, b] of [[e.a, e.b], [e.b, e.a]]) { const q = round[a]; q.R = add(q.R, half); q.n++; if (k > 0) { q.hard.push(b); q.sum += k; } } }
  if (smooth) { m.f.forEach((f, i) => f.v.forEach((p) => { round[p].F = add(round[p].F, v[fp[i]]); }));
    m.v.forEach((p, i) => { const q = round[i], k = T.corners[i].length; if (!q.n) return;
      const soft = mul(add(add(mul(q.F, 1 / k), mul(q.R, 2 / q.n)), mul(p, q.n - 3)), 1 / q.n), h = q.hard.length; if (h < 2) { v[i] = soft; return; }
      const line = h === 2 && !(k === 1) ? add(mul(p, 0.75), mul(add(m.v[q.hard[0]], m.v[q.hard[1]]), 0.125)) : p; v[i] = lerp(soft, line, Math.min(1, q.sum / h)); }); }
  m.f.forEach((f, fi) => { const n = f.v.length, ms = f.v.map((a, i) => mid.get(ekey(a, f.v[(i + 1) % n]))), muv = f.uv && f.uv.map((t, i) => lerp(t, f.uv[(i + 1) % n], 0.5));
    if (fp[fi] < 0) { F.push(!ms.some((x) => x != null) ? f : { v: f.v.flatMap((a, i) => (ms[i] != null ? [a, ms[i]] : [a])), c: f.c, uv: f.uv && f.uv.flatMap((t, i) => (ms[i] != null ? [t, muv[i]] : [t])) }); return; }
    const cuv = f.uv && mean(f.uv); f.v.forEach((a, i) => { const p = (i + n - 1) % n; sel.push(F.length); F.push({ v: [a, ms[i], fp[fi], ms[p]], c: f.c, uv: f.uv && [f.uv[i], muv[i], cuv, muv[p]] }); }); });
  return done({ name: m.name, v, f: F, crease }, sel);
}

module.exports = { make, clone, box, grid, cylinder, sphere, topology, edges, check, volume, bounds, faceNormal, faceNormals, faceCentre, uvField, triangulate, tidy, weld, flip, joinQuads, joinGroups,
  fromModel, toModel, place, turned, pack, unpack, sharpEdges, edgeLoop, movePoints, deleteFaces, setCrease, extrude, inset, bevel, loopCut, subdivide, ekey };
