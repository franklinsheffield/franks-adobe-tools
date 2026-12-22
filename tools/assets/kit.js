"use strict";
// Building blocks for the asset recipes: shapes on top of Pixel Scape's modelling core (polymesh.js, modifiers.js).
// Sizes are real sizes in metres, y is up, and a finished asset stands on y = 0.
//
//   const k = new Kit(wasm);                                   // wasm: await loadWasm()
//   k.add("body", rbox(0.2, 0.1, 0.1, 0.01));                   // a part and the material slot it wears
//   k.add("metal", lathe([[0, 0], [0.02, 0], [0.02, 0.1], [0, 0.1]]), { at: [0, 0.1, 0] });
const path = require("path"), CORE = path.resolve(__dirname, "../../plugins/worlds-brew/js");
const P = require(path.join(CORE, "polymesh.js")), X = require(path.join(CORE, "modifiers.js"));

// the material slots every recipe draws from; a look (looks.js) gives each one a finish
const SLOTS = ["body", "alt", "accent", "metal", "dark", "glass", "fill", "paper", "pad", "glow"];
const loadWasm = async () => X.loadManifold((await import("manifold-3d")).default);
const out = (m) => (P.volume(m) < 0 ? P.flip(m) : m);

/* ---------- outlines: lists of [x, y], counter-clockwise ---------- */
// round the corners of an outline or profile. r: one radius, or one for each point; open: leave the two ends alone
function fillet(pts, r, opt) {
  const o = Object.assign({ seg: 5, open: false }, opt), n = pts.length, res = [];
  pts.forEach((p, i) => {
    const want = Array.isArray(r) ? r[i] || 0 : r;
    if (!want || (o.open && (i === 0 || i === n - 1))) { res.push(p); return; }
    const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], da = [a[0] - p[0], a[1] - p[1]], db = [b[0] - p[0], b[1] - p[1]], la = Math.hypot(...da), lb = Math.hypot(...db);
    const cos = (da[0] * db[0] + da[1] * db[1]) / (la * lb), half = Math.acos(Math.max(-1, Math.min(1, cos))) / 2; if (half > 1.55) { res.push(p); return; }
    const cut = Math.min(want / Math.tan(half), la * 0.49, lb * 0.49), rad = cut * Math.tan(half);
    const A = [p[0] + da[0] / la * cut, p[1] + da[1] / la * cut], B = [p[0] + db[0] / lb * cut, p[1] + db[1] / lb * cut];
    const mid = [da[0] / la + db[0] / lb, da[1] / la + db[1] / lb], lm = Math.hypot(...mid), far = rad / Math.sin(half), C = [p[0] + mid[0] / lm * far, p[1] + mid[1] / lm * far];
    const a0 = Math.atan2(A[1] - C[1], A[0] - C[0]); let d = Math.atan2(B[1] - C[1], B[0] - C[0]) - a0; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    for (let s = 0; s <= o.seg; s++) res.push([C[0] + rad * Math.cos(a0 + d * s / o.seg), C[1] + rad * Math.sin(a0 + d * s / o.seg)]);
  });
  return res;
}
const rect = (w, h, r, seg) => { const p = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]; return r ? fillet(p, r, { seg: seg || 5 }) : p; };
const ring = (r, n, ry) => Array.from({ length: n || 40 }, (_, i) => { const a = i / (n || 40) * 2 * Math.PI; return [r * Math.cos(a), (ry || r) * Math.sin(a)]; });
// a smooth line through points of any dimension
function curve(pts, per, closed) {
  const n = pts.length, res = [], at = (i) => (closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]), spans = closed ? n : n - 1;
  for (let i = 0; i < spans; i++) for (let s = 0; s < per; s++) { const t = s / per, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    res.push(b.map((x, k) => 0.5 * (2 * x + (c[k] - a[k]) * t + (2 * a[k] - 5 * x + 4 * c[k] - d[k]) * t * t + (3 * x - a[k] - 3 * c[k] + d[k]) * t * t * t))); }
  if (!closed) res.push(pts[n - 1]); return res;
}
// move an outline inwards by d
function shrink(pts, d) {
  const n = pts.length; return pts.map((p, i) => { const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], u = [p[0] - a[0], p[1] - a[1]], w = [b[0] - p[0], b[1] - p[1]], lu = Math.hypot(...u) || 1, lw = Math.hypot(...w) || 1;
    const nx = -(u[1] / lu + w[1] / lw), ny = u[0] / lu + w[0] / lw, q = (nx * nx + ny * ny) / 2 || 1; return [p[0] + nx * d / q, p[1] + ny * d / q]; });
}

/* ---------- solids ---------- */
// rings of points (all the same length) joined into a closed skin; a ring of one point closes to a tip
function skin(rings, opt) {
  const o = Object.assign({ caps: true, loop: false }, opt), v = [], f = [], id = rings.map((r) => r.map((p) => v.push(p) - 1)), last = o.loop ? rings.length : rings.length - 1;
  for (let j = 0; j < last; j++) { const A = id[j], B = id[(j + 1) % rings.length], n = Math.max(A.length, B.length);
    for (let i = 0; i < n; i++) { const k = (i + 1) % n; if (A.length === 1 && B.length === 1) continue;
      f.push(A.length === 1 ? [A[0], B[k], B[i]] : B.length === 1 ? [A[i], A[k], B[0]] : [A[i], A[k], B[k], B[i]]); } }
  if (o.caps && !o.loop) { if (id[0].length > 1) f.push(id[0].slice().reverse()); const e = id[id.length - 1]; if (e.length > 1) f.push(e.slice()); }
  return out(P.make(v, f, o.name));
}
// a turned shape: profile = [[radius, height], ...] from the bottom to the top. loop: the profile closes on itself (a ring)
function lathe(profile, sides, opt) {
  const n = sides || 48;
  return skin(profile.map(([r, y]) => (r < 1e-7 ? [[0, y, 0]] : Array.from({ length: n }, (_, i) => { const a = -i / n * 2 * Math.PI; return [r * Math.cos(a), y, r * Math.sin(a)]; }))), opt);
}
// an outline given height, lying on the floor (outline x -> x, outline y -> -z) with rounded rims. edge: rim radius, top and bottom, or [bottom, top]
function slab(outline, h, edge, seg) {
  const [eb, et] = Array.isArray(edge) ? edge : [edge || 0, edge || 0], s = seg || 3, rings = [], put = (d, y) => rings.push(shrink(outline, d).map(([a, b]) => [a, y, -b]));
  if (eb) for (let i = 0; i < s; i++) { const a = i / s * Math.PI / 2; put(eb * (1 - Math.sin(a)), eb * (1 - Math.cos(a))); } put(0, eb);
  put(0, h - et); if (et) for (let i = 1; i <= s; i++) { const a = i / s * Math.PI / 2; put(et * (1 - Math.cos(a)), h - et + et * Math.sin(a)); }
  return skin(rings);
}
const rbox = (w, h, d, r, edge, seg) => slab(rect(w, d, r, seg), h, edge == null ? Math.min(r * 0.95, h * 0.45) : edge, 3);
const cyl = (r, h, edge, sides) => slab(ring(r, sides || 48), h, edge == null ? Math.min(r, h) * 0.12 : edge);
const ball = (r, sy, n) => { const m = n || 14; return lathe(Array.from({ length: m + 1 }, (_, i) => { const a = -Math.PI / 2 + i / m * Math.PI; return [i === 0 || i === m ? 0 : r * Math.cos(a), r * (sy || 1) * Math.sin(a)]; }), m * 2); };
const donut = (R, r, n, m) => { const k = m || 14; return lathe(Array.from({ length: k }, (_, i) => { const a = i / k * 2 * Math.PI; return [R + r * Math.cos(a), r * Math.sin(a)]; }), n || 56, { loop: true }); };
// an outline carried along a line of points. shape: radius, or an outline; closed: the line is a ring; size(t): thickness along the way
function sweep(line, shape, opt) {
  const o = Object.assign({ sides: 14, closed: false, round: true }, opt), S = Array.isArray(shape) ? shape : ring(shape, o.sides), n = line.length;
  const sub = (a, b) => a.map((x, k) => x - b[k]), unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const T = line.map((p, i) => (o.closed ? unit(sub(line[(i + 1) % n], line[(i + n - 1) % n])) : unit(sub(line[Math.min(n - 1, i + 1)], line[Math.max(0, i - 1)]))));
  let N = o.up ? o.up : Math.abs(T[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]; const frames = T.map((t) => { N = unit(sub(N, t.map((x) => x * dot(N, t)))); return [N, cross(t, N)]; });
  let twist = 0; if (o.closed) { const t = T[0], e = unit(sub(N, t.map((x) => x * dot(N, t)))); twist = Math.atan2(dot(cross(e, frames[0][0]), t), dot(e, frames[0][0])); }
  const at = (i, k, p) => { const a = twist * i / n, c = Math.cos(a), s = Math.sin(a), [U, V] = frames[i]; return S.map(([x, y]) => { const u = (x * c - y * s) * k, w = (x * s + y * c) * k; return p.map((q, j) => q + U[j] * u + V[j] * w); }); };
  const size = (i) => (o.size ? o.size(i / (n - 1)) : 1), rings = line.map((p, i) => at(i, size(i), p));
  if (!o.closed && o.round) { const r = Math.max(...S.map((q) => Math.hypot(...q))), end = (i, dir) => [0.35, 0.7, 0.94].map((a) => at(i, size(i) * Math.sqrt(1 - a * a), line[i].map((x, j) => x + T[i][j] * dir * r * size(i) * a)));
    rings.unshift(...end(0, -1).reverse()); rings.push(...end(n - 1, 1)); }
  return skin(rings, { loop: o.closed });
}
const rod = (a, b, r, opt) => sweep([a, b], r, opt);
// upholstery: a flat cushion with fat, round rims
const pad = (w, h, d, r) => slab(rect(w, d, r == null ? Math.min(w, d) * 0.18 : r, 7), h, h * 0.46, 5);
// an outline standing up and facing the front (+z), depth centred on z = 0
const plate = (outline, depth, edge, seg) => X.transform(slab(outline, depth, edge == null ? depth * 0.2 : edge, seg), [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, -depth / 2]);

/* ---------- placing ---------- */
const shift = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
function place(m, o) {
  if (!o) return m; let M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
  if (o.size) { const s = Array.isArray(o.size) ? o.size : [o.size, o.size, o.size]; M = [s[0], 0, 0, 0, 0, s[1], 0, 0, 0, 0, s[2], 0]; }
  if (o.turn) M = X.times(X.turnMatrix(o.turn), M); if (o.at) M = X.times(shift(...o.at), M); return X.transform(m, M);
}
const lift = (m, y, x, z) => X.transform(m, shift(x || 0, y || 0, z || 0));
const both = (m) => X.applyStack(m, [{ type: "mirror", axis: "x" }]).mesh;

class Kit {
  constructor(wasm) { this.wasm = wasm; this.parts = []; }
  // o: at [x, y, z], turn [degrees about x, y, z], size, smooth (edges bent more than this many degrees stay sharp), name
  add(slot, mesh, o) { if (!SLOTS.includes(slot)) throw new Error("no material slot called " + slot); this.parts.push({ slot, mesh: place(mesh, o), smooth: (o && o.smooth) || 38, name: (o && o.name) || slot }); return this; }
  cut(a, ...tools) { return tools.reduce((m, t) => X.boolean(m, t, "subtract", this.wasm), a); }
  union(a, ...more) { return more.reduce((m, t) => X.boolean(m, t, "union", this.wasm), a); }
  meet(a, b) { return X.boolean(a, b, "intersect", this.wasm); }
  // a group built apart and set down as one: k.group((g) => { ... }, { at, turn })
  group(fn, o) { const g = new Kit(this.wasm); fn(g); for (const p of g.parts) this.parts.push(Object.assign({}, p, { mesh: place(p.mesh, o) })); return this; }
}
module.exports = { P, X, Kit, SLOTS, loadWasm, fillet, rect, ring, curve, shrink, skin, lathe, slab, rbox, cyl, ball, donut, sweep, rod, pad, plate, place, lift, both };
