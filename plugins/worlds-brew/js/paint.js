"use strict";
// Pixel Scape: painting on models. The paint lives in an ordinary surface layer (surface.js, wrap "UV"), so the live view, the GPU
// render, the Cinema render and saved scenes all show it. Plain JavaScript, no Three.js; used with unwrap.js and brush.js.
//
//   prepare(o, { size: 2048 });                         // shape -> model, unwraps it when needed, moves pictures already on it
//   const L = addLayer(o, { size: 2048 });              // an empty paint layer on top of o.layers
//   const P = createPainter(o, L);                      // rebuild it when P.stale() says the object changed shape
//   P.begin({ colour: [230, 60, 40], radius: 0.2 });    // radius in metres, before the object is turned and moved
//   P.dab({ point, normal, pressure });                 // from brush.js createStroke(P.picker, ...)
//   P.end();                                            // one undo step. L.rev names the state: after undo / redo call restore(L)
//
// A dab is a ball in space, not a spot on the picture: every picture dot knows its place on the model, so paint runs across the
// patches' borders with no seam. A layer keeps two pictures: L.img = colour + how much paint, L.pbr = height (red, fine part in
// alpha; middle = level), roughness (green), metal (blue).
const { turned } = require("./polymesh.js");
const SF = require("./surface.js"), M = require("./models.js"), U = require("./unwrap.js"), { createPicker, falloff } = require("./brush.js");
const TILE = 64, MID = 32768, clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const MODES = ["paint", "erase", "soften", "raise", "lower"];

/* ---- the model */
const lathe = (rows, seg) => { const P = [], I = []; for (const [r, y] of rows) for (let k = 0; k < seg; k++) { const a = k / seg * Math.PI * 2; P.push(Math.cos(a) * r, y, Math.sin(a) * r); }
  for (let j = 0; j < rows.length - 1; j++) { if (rows[j][2]) continue; for (let k = 0; k < seg; k++) { const a = j * seg + k, b = j * seg + (k + 1) % seg, c = a + seg, d = b + seg; if (rows[j][0] > 0) I.push(a, c, b); if (rows[j + 1][0] > 0) I.push(b, c, d); } } return { P, I }; };
// the built-in shapes as models of the same size. A row marked true ends a surface: the next row starts a new one, so the edge stays crisp
function shapeMesh(type) {
  const arc = (n, fn) => Array.from({ length: n + 1 }, (_, i) => fn(i / n)); let g;
  if (type === "sphere") g = lathe(arc(48, (t) => (t === 0 ? [0, -1] : t === 1 ? [0, 1] : [Math.sin(t * Math.PI), -Math.cos(t * Math.PI)])), 96);
  else if (type === "cylinder") g = lathe([[0, -1], [1, -1, true], [1, -1], [1, 1, true], [1, 1], [0, 1]], 96);
  else if (type === "cone") g = lathe([[0, -1], [1, -1, true]].concat(arc(12, (t) => [1 - t, -1 + 2 * t])), 96);
  else if (type === "torus") g = lathe(arc(48, (t) => [0.72 + 0.28 * Math.cos(t * Math.PI * 2), 0.28 * Math.sin(t * Math.PI * 2)]), 128);
  else if (type === "cube") { const P = [], I = []; for (let a = 0; a < 3; a++) for (const s of [-1, 1]) { const b = P.length / 3, u = (a + 1) % 3, w = (a + 2) % 3; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = [0, 0, 0]; p[a] = s; p[u] = i; p[w] = j; P.push(...p); } if (s > 0) I.push(b, b + 1, b + 2, b, b + 2, b + 3); else I.push(b, b + 2, b + 1, b, b + 3, b + 2); } g = { P, I }; }
  else return null;
  return M.finishMesh(type[0].toUpperCase() + type.slice(1), g.P, g.I);
}
const canPaint = (o) => !!o && (o.type === "mesh" ? !!o.mesh : ["sphere", "cube", "cylinder", "cone", "torus"].includes(o.type));
// the object's surface in metres, before it is turned and moved
const sizeOf = (o) => [(o.s || 1) * (o.sx || 1), (o.s || 1) * (o.sy || 1), (o.s || 1) * (o.sz || 1)];
function space(o) { const v = M.meshVerts(o).v, s = sizeOf(o), out = new Float32Array(v.length); for (let i = 0; i < v.length; i++) out[i] = v[i] * s[i % 3]; return { v: out, f: o.mesh.f, uv: o.mesh.uv }; }
const spaceKey = (o) => [o.mesh.id, o.disp || 0].concat(sizeOf(o)).join("|");
let UID = 1;
const withUV = (m, uv) => Object.assign({}, m, { id: m.id + "u" + UID++, uv });   // a new id, so the view rebuilds the model

/* Make an object ready for paint. Pictures on the model's old texture coordinates are redrawn for the new ones, so its look stays.
   opt: size, angle (see unwrap.js), force (unwrap again). Returns { shape, unwrapped, why, patches, pad } */
function prepare(o, opt) {
  opt = opt || {}; const r = { shape: false, unwrapped: false, why: "", patches: 0 }; if (!canPaint(o)) throw new Error("this object can't be painted");
  if (o.type !== "mesh") { const smooth = o.type !== "cube", m = shapeMesh(o.type); o.type = "mesh"; o.mesh = m; o.smooth = smooth; o.disp = o.disp || 0; r.shape = true; }
  const c = opt.force ? { ok: false, why: "asked for" } : U.checkUV(o.mesh, 512); if (c.ok) return r;
  const size = opt.size || 2048, u = U.unwrap(space(o), { size, angle: opt.angle }), old = o.mesh.uv, m = withUV(o.mesh, u.uv);
  if (old && old.length === u.uv.length && o.layers) { const map = U.texelMap(m, size, u.pad); o.layers = o.layers.map((L) => (L.wrap === "UV" && L.img ? moveLayer(L, m, old, map) : L)); }
  o.mesh = m; delete o._mk; delete o._mv; return Object.assign(r, { unwrapped: true, why: c.why, patches: u.patches, pad: u.pad });
}
// redraw a layer's pictures from one set of texture coordinates to another on the same triangles
function moveLayer(L, mesh, old, map) {
  // relief kept as a lean (modelskin.js) points along the texture: turn it by as much as each triangle's texture turned
  const nw = mesh.uv; let was = -1, J = null; const turn = (t, c) => {
    if (t !== was) { was = t; const o = t * 6, a = old[o + 2] - old[o], b = old[o + 3] - old[o + 1], e = old[o + 4] - old[o], f = old[o + 5] - old[o + 1], A = nw[o + 2] - nw[o], B = nw[o + 3] - nw[o + 1], E = nw[o + 4] - nw[o], F = nw[o + 5] - nw[o + 1], D = a * f - b * e; J = Math.abs(D) > 1e-14 ? [(A * f - E * b) / D, (E * a - A * e) / D, (B * f - F * b) / D, (F * a - B * e) / D] : null; }
    const x = (c[0] * 255 - 128) / 127, y = (c[3] * 255 - 128) / 127, l = Math.hypot(x, y); if (!J || l < 0.004) return; const X = J[0] * x + J[1] * y, Y = J[2] * x + J[3] * y, k = l / (Math.hypot(X, Y) || 1); c[0] = Math.max(0, Math.min(1, (X * k * 127 + 128) / 255)); c[3] = Math.max(0, Math.min(1, (Y * k * 127 + 128) / 255)); };
  const N = map.size, t4 = [0, 0, 0, 0], out = Object.assign({}, L, { tile: 1, ox: 0, oy: 0, rot: 0 });
  for (const k of ["img", "mimg", "pbr"]) { if (!L[k]) continue; const d = new Uint8Array(N * N * 4); eachDot(mesh, map, (q, t, b0, b1, b2) => { const o = t * 6, p = SF.place(L, old[o] * b0 + old[o + 2] * b1 + old[o + 4] * b2, old[o + 1] * b0 + old[o + 3] * b1 + old[o + 5] * b2); SF.sample(L[k], p[0], p[1], t4); if (k === "pbr" && L.nrm) turn(t, t4); for (let j = 0; j < 4; j++) d[q * 4 + j] = Math.round(t4[j] * 255); }); out[k] = { w: N, h: N, d, name: L[k].name }; }
  if (L.paint) out.rev = 0; return out;
}
// every dot of a texel map with its place on its triangle: fn(dot, triangle, weights of the three corners)
function eachDot(mesh, map, fn, tris) {
  const { size, start, dots } = map, uv = mesh.uv, n = tris ? tris.length : start.length - 1;
  for (let i = 0; i < n; i++) { const t = tris ? tris[i] : i, s = start[t], e = start[t + 1]; if (s === e) continue;
    const o = t * 6, ax = uv[o] * size, ay = (1 - uv[o + 1]) * size, ux = uv[o + 2] * size - ax, uy = (1 - uv[o + 3]) * size - ay, wx = uv[o + 4] * size - ax, wy = (1 - uv[o + 5]) * size - ay, det = ux * wy - wx * uy, k = Math.abs(det) > 1e-9 ? 1 / det : 0;
    for (let j = s; j < e; j++) { const q = dots[j], x = q % size + 0.5 - ax, y = Math.floor(q / size) + 0.5 - ay; let b1 = (x * wy - wx * y) * k, b2 = (ux * y - x * uy) * k;
      if (b1 < 0 || b2 < 0 || b1 + b2 > 1) { let b0 = Math.max(0, 1 - b1 - b2); b1 = Math.max(0, b1); b2 = Math.max(0, b2); const l = b0 + b1 + b2 || 1; b1 /= l; b2 /= l; }   // border dots: the nearest edge of their triangle
      fn(q, t, 1 - b1 - b2, b1, b2); } }
}
function blank(size, name) { const img = { w: size, h: size, d: new Uint8Array(size * size * 4), name: name || "Paint" }, pbr = { w: size, h: size, d: new Uint8Array(size * size * 4), name: (name || "Paint") + " surface" }; for (let i = 0, d = pbr.d; i < d.length; i += 4) { d[i] = MID >> 8; d[i + 1] = 128; } return { img, pbr }; }
function addLayer(o, opt) { opt = opt || {}; const n = opt.name || "Paint " + ((o.layers || []).filter((L) => L.paint).length + 1), L = SF.layer(Object.assign({ name: n, wrap: "UV", paint: true, rev: 0, bump: 1 }, blank(opt.size || 2048, n))); o.layers = (o.layers || []).concat(L); return L; }
// a duplicated object or layer shares its pictures with the first one: give this layer its own before painting on it
function ownPictures(L) { const c = (p) => p && Object.assign({}, p, { d: p.d.slice(), __k: undefined }), h = HIST.get(L.img); L.img = c(L.img); L.pbr = c(L.pbr); if (h) L.rev = 0; }

/* ---- undo. Pictures are changed in place; each step keeps the squares it changed. A step's squares are swapped with the picture's
   on the way back and again on the way forward, so one copy serves both. restore(L) brings the picture to the state L.rev names. */
const HIST = new WeakMap(); let REV = 1, LIMIT = 400e6;
const hist = (L) => { let h = HIST.get(L.img); if (!h) { h = { now: L.rev || 0, back: [], fwd: [], bytes: 0 }; HIST.set(L.img, h); } return h; };
function swap(L, step) { const S = L.img.w, T = Math.ceil(S / TILE), tmp = new Uint8Array(TILE * 4);
  for (const [t, tile] of step.tiles) { const x = t % T * TILE, y = Math.floor(t / T) * TILE, w = Math.min(TILE, S - x) * 4; [[L.img.d, tile.a], [L.pbr.d, tile.b]].forEach(([d, s]) => { for (let r = 0; r < TILE && y + r < S; r++) { const o = ((y + r) * S + x) * 4, q = r * TILE * 4; const row = tmp.subarray(0, w); row.set(d.subarray(o, o + w)); d.set(s.subarray(q, q + w), o); s.set(row, q); } }); } }
function restore(L) {   // -> true when the picture changed
  const h = HIST.get(L.img); if (!h || h.now === (L.rev || 0)) return false; const want = L.rev || 0;
  if (h.back.some((s) => s.from === want)) while (h.now !== want) { const s = h.back.pop(); swap(L, s); h.fwd.push(s); h.now = s.from; }
  else if (h.fwd.some((s) => s.to === want)) while (h.now !== want) { const s = h.fwd.pop(); swap(L, s); h.back.push(s); h.now = s.to; }
  else { L.rev = h.now; return false; }   // older than the undo memory reaches
  return true;
}

/* ---- materials: Material Lab folders, library pictures. maps: { colour, height, rough, metal } as { w, h, d: RGBA }; numbers are allowed for rough and metal */
function material(name, maps) {
  const c = maps.colour || maps.height || { w: 1, h: 1, d: [200, 200, 200, 255] }, w = c.w, h = c.h, lv = new Float32Array(w * h * 6);
  const at = (p, x, y) => p.d[(Math.min(p.h - 1, Math.floor((y + 0.5) / h * p.h)) * p.w + Math.min(p.w - 1, Math.floor((x + 0.5) / w * p.w))) * 4], num = (p, d) => (typeof p === "number" ? p * 255 : d);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, o = i * 6; for (let k = 0; k < 3; k++) lv[o + k] = c.d[i * 4 + k]; lv[o + 3] = maps.height ? at(maps.height, x, y) : 127.5; lv[o + 4] = maps.rough && maps.rough.d ? at(maps.rough, x, y) : num(maps.rough, 153); lv[o + 5] = maps.metal && maps.metal.d ? at(maps.metal, x, y) : num(maps.metal, 0); }
  const mips = [{ w, h, d: lv }];   // smaller and smaller copies, so a finely tiled material doesn't sparkle
  for (let p = mips[0]; p.w > 1 && p.h > 1; p = mips[mips.length - 1]) { const W = p.w >> 1, H = p.h >> 1, d = new Float32Array(W * H * 6); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let k = 0; k < 6; k++) d[(y * W + x) * 6 + k] = (p.d[(y * 2 * p.w + x * 2) * 6 + k] + p.d[(y * 2 * p.w + x * 2 + 1) * 6 + k] + p.d[((y * 2 + 1) * p.w + x * 2) * 6 + k] + p.d[((y * 2 + 1) * p.w + x * 2 + 1) * 6 + k]) / 4; mips.push({ w: W, h: H, d }); }
  return { name, w, h, mips };
}
function matAt(m, u, v, k, out) { const x = (u - Math.floor(u)) * m.w - 0.5, y = (1 - (v - Math.floor(v))) * m.h - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, X = (q) => ((q % m.w) + m.w) % m.w, Y = (q) => ((q % m.h) + m.h) % m.h;
  const a = (Y(y0) * m.w + X(x0)) * 6, b = (Y(y0) * m.w + X(x0 + 1)) * 6, c = (Y(y0 + 1) * m.w + X(x0)) * 6, e = (Y(y0 + 1) * m.w + X(x0 + 1)) * 6, d = m.d; for (let j = 0; j < 6; j++) out[j] += k * ((d[a + j] * (1 - fx) + d[b + j] * fx) * (1 - fy) + (d[c + j] * (1 - fx) + d[e + j] * fx) * fy); }

// soft 3D noise 0..1, for the dry brush
const h3 = (x, y, z) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
function noise3(x, y, z) { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), s = (t) => t * t * (3 - 2 * t), u = s(x - X), v = s(y - Y), w = s(z - Z), l = (a, b, t) => a + (b - a) * t; return l(l(l(h3(X, Y, Z), h3(X + 1, Y, Z), u), l(h3(X, Y + 1, Z), h3(X + 1, Y + 1, Z), u), v), l(l(h3(X, Y, Z + 1), h3(X + 1, Y, Z + 1), u), l(h3(X, Y + 1, Z + 1), h3(X + 1, Y + 1, Z + 1), u), v), w); }

const BRUSH = { mode: "paint", radius: 0.2, hardness: 0.5, opacity: 1, flow: 1, colour: [220, 70, 50], rough: 0.5, metal: 0, material: null, tile: 1, grain: 0, grainSize: 0.05, amount: 0.3, useColour: true, useShine: true, useRelief: true, sizeByPressure: true };
/* brush: mode; radius (m); hardness, opacity (of the whole stroke), flow (of one dab), grain (dry brush) 0..1; grainSize (m); colour 0..255; rough, metal 0..1;
   material (from material()) with tile = the size of one repeat in metres; amount: how far raise / lower goes; useColour, useShine, useRelief: what the brush touches */

const MAPS = new WeakMap();   // texel maps, per model and size
function mapFor(mesh, size) { let per = MAPS.get(mesh); if (!per) { per = {}; MAPS.set(mesh, per); } return per[size] || (per[size] = U.texelMap(mesh, size, Math.max(2, size >> 8))); }

function createPainter(o, L) {
  if (!L.img || !L.pbr || L.img.w !== L.img.h || L.pbr.w !== L.img.w) throw new Error("not a paint layer"); if (!o.mesh || !o.mesh.uv) throw new Error("unwrap the model first");
  const key = spaceKey(o), G = space(o), { v, f } = G, S = L.img.w, T = Math.ceil(S / TILE), map = mapFor(o.mesh, S), picker = createPicker(G), nt = f.length / 3, { n: FN, area } = U.faceNormals(G);
  let total = 0; for (const a of area) total += a; const dot = Math.sqrt(total / Math.max(1, map.inside));   // one picture dot in metres (average)
  let B = null, tiles = null, cov = null, near = null, adj = null, CN = null; const dirty = { x0: S, y0: S, x1: -1, y1: -1 };
  const topo = () => adj || (adj = U.adjacency(G));

  // corner normals for wrapping materials: round over soft bends, split at edges sharper than 40 degrees
  function cornerNormals() {
    if (CN) return CN; const { id, count } = U.weldIds(v), head = new Uint32Array(count + 1); for (let i = 0; i < f.length; i++) head[id[f[i]] + 1]++; for (let i = 0; i < count; i++) head[i + 1] += head[i]; const at = head.slice(0, count), list = new Uint32Array(f.length); for (let i = 0; i < f.length; i++) list[at[id[f[i]]]++] = Math.floor(i / 3);
    CN = new Float32Array(f.length * 3); for (let i = 0; i < f.length; i++) { const t = Math.floor(i / 3) * 3, w = id[f[i]]; let x = 0, y = 0, z = 0; for (let j = head[w]; j < head[w + 1]; j++) { const q = list[j] * 3; if (FN[t] * FN[q] + FN[t + 1] * FN[q + 1] + FN[t + 2] * FN[q + 2] > 0.766) { const a = area[list[j]]; x += FN[q] * a; y += FN[q + 1] * a; z += FN[q + 2] * a; } } const l = Math.hypot(x, y, z) || 1; CN[i * 3] = x / l; CN[i * 3 + 1] = y / l; CN[i * 3 + 2] = z / l; } return CN;
  }
  const save = (q) => { const x = q % S >> 6, y = Math.floor(q / S) >> 6, t = y * T + x; let s = tiles.get(t); if (s) return s; const a = new Uint8Array(TILE * TILE * 4), b = new Uint8Array(TILE * TILE * 4), w = Math.min(TILE, S - x * TILE) * 4;
    for (let r = 0; r < TILE && y * TILE + r < S; r++) { const p = ((y * TILE + r) * S + x * TILE) * 4; a.set(L.img.d.subarray(p, p + w), r * TILE * 4); b.set(L.pbr.d.subarray(p, p + w), r * TILE * 4); } s = { a, b }; tiles.set(t, s); return s; };
  const src = [0, 0, 0, 0, 0, 0];   // the paint at this spot: r, g, b, height (0..255, 127.5 = level), roughness, metal
  function source(t, b0, b1, b2, x, y, z) {
    const m = B.material; if (!m) return; const cn = cornerNormals(), o9 = t * 9; let nx = cn[o9] * b0 + cn[o9 + 3] * b1 + cn[o9 + 6] * b2, ny = cn[o9 + 1] * b0 + cn[o9 + 4] * b1 + cn[o9 + 7] * b2, nz = cn[o9 + 2] * b0 + cn[o9 + 5] * b1 + cn[o9 + 8] * b2;
    let wx = nx ** 4, wy = ny ** 4, wz = nz ** 4; wx *= wx; wy *= wy; wz *= wz; const s = wx + wy + wz || 1, k = 1 / B.tile, lod = B.lod; wx /= s; wy /= s; wz /= s; for (let j = 0; j < 6; j++) src[j] = 0; if (s === 1 && wx + wy + wz === 0) wy = 1;
    if (wx > 0.004) matAt(lod, z * (nx > 0 ? -k : k), y * k, wx, src); if (wy > 0.004) matAt(lod, x * k, z * -k, wy, src); if (wz > 0.004) matAt(lod, x * (nz > 0 ? k : -k), y * k, wz, src); const l = (wx > 0.004 ? wx : 0) + (wy > 0.004 ? wy : 0) + (wz > 0.004 ? wz : 0); for (let j = 0; j < 6; j++) src[j] /= l;
  }
  // lay the paint at one dot: k = how much of this stroke is here (0..1), over the picture as it was before the stroke
  function lay(q, k, tl) {
    const x = q % S, y = Math.floor(q / S), i = ((y & 63) * TILE + (x & 63)) * 4, o4 = q * 4, D = L.img.d, E = L.pbr.d, a = tl.a, b = tl.b; k *= B.opacity;
    if (x < dirty.x0) dirty.x0 = x; if (x > dirty.x1) dirty.x1 = x; if (y < dirty.y0) dirty.y0 = y; if (y > dirty.y1) dirty.y1 = y;
    const a0 = a[i + 3] / 255, h0 = b[i] * 256 + b[i + 3]; let h = h0;
    if (B.mode === "erase") { if (B.useColour) D[o4 + 3] = Math.round(a0 * (1 - k) * 255); if (B.useRelief) h = h0 + (MID - h0) * k; }
    else if (B.mode === "raise" || B.mode === "lower") h = h0 + (B.mode === "raise" ? 1 : -1) * B.amount * k * MID;
    else {
      const a1 = B.useColour ? k + a0 * (1 - k) : a0, w = B.useColour ? (a1 > 0 ? k / a1 : 1) : k;
      if (B.useColour) { for (let j = 0; j < 3; j++) D[o4 + j] = Math.round(a[i + j] + (src[j] - a[i + j]) * w); D[o4 + 3] = Math.round(a1 * 255); }
      if (B.useShine) { E[o4 + 1] = Math.round(b[i + 1] + (src[4] - b[i + 1]) * w); E[o4 + 2] = Math.round(b[i + 2] + (src[5] - b[i + 2]) * w); }
      if (B.useRelief && B.material) h = h0 + (src[3] / 255 * 65535 - h0) * k;
    }
    h = h < 0 ? 0 : h > 65535 ? 65535 : Math.round(h); E[o4] = h >> 8; E[o4 + 3] = h & 255;
  }
  function begin(brush) {
    if (B) end(); restore(L); B = Object.assign({}, BRUSH, brush); if (!MODES.includes(B.mode)) throw new Error("no such brush: " + B.mode);
    if (!cov) cov = new Float32Array(S * S); tiles = new Map(); const c = B.colour; src[0] = c[0]; src[1] = c[1]; src[2] = c[2]; src[3] = 127.5; src[4] = B.rough * 255; src[5] = B.metal * 255;
    if (B.material) { const want = Math.log2(Math.max(1, B.material.w * dot / B.tile)), ms = B.material.mips; B.lod = ms[Math.min(ms.length - 1, Math.round(want))]; }
  }
  // d: { point, normal, pressure 0..1 }
  function dab(d) {
    if (!B) return; const pr = d.pressure == null ? 1 : d.pressure, r = B.radius * (B.sizeByPressure ? 0.35 + 0.65 * pr : 1), hard = Math.max(0, Math.min(B.hardness, 1 - 1.5 * dot / r)), [px, py, pz] = d.point, N = d.normal, list = picker.trisNear(d.point, r);
    // faces turned right away from the brush (the far side of a thin wall) stay clean; round an edge the paint carries on
    const side = new Map(), tris = []; for (const t of list) { const c = N ? FN[t * 3] * N[0] + FN[t * 3 + 1] * N[1] + FN[t * 3 + 2] * N[2] : 1, s = clamp01((c + 0.6) / 0.35); if (s > 0) { side.set(t, s); tris.push(t); } }
    const flow = B.flow * (B.sizeByPressure ? 1 : pr), g = B.grain, gs = 1 / (B.grainSize || 0.05);
    const weight = (t, b0, b1, b2) => { const a = f[t * 3] * 3, b = f[t * 3 + 1] * 3, c = f[t * 3 + 2] * 3; X = v[a] * b0 + v[b] * b1 + v[c] * b2; Y = v[a + 1] * b0 + v[b + 1] * b1 + v[c + 1] * b2; Z = v[a + 2] * b0 + v[b + 2] * b1 + v[c + 2] * b2; const q = Math.sqrt((X - px) ** 2 + (Y - py) ** 2 + (Z - pz) ** 2) / r; if (q >= 1) return 0;
      let w = falloff(q, hard) * side.get(t) * flow; if (g > 0) { const e = noise3(X * gs, Y * gs, Z * gs) * 0.65 + noise3(X * gs * 2.7 + 9, Y * gs * 2.7, Z * gs * 2.7) * 0.35; w *= clamp01((e - 0.25 - g * 0.42) / 0.09 + 1 - g); } return w; };
    let X = 0, Y = 0, Z = 0;
    if (B.mode === "soften") { soften(tris, weight); return; }
    eachDot(o.mesh, map, (q, t, b0, b1, b2) => { const w = weight(t, b0, b1, b2); if (w <= 0) return; const c = cov[q] + (1 - cov[q]) * w; if (c - cov[q] < 1e-4) return; const tl = save(q); cov[q] = c; source(t, b0, b1, b2, X, Y, Z); lay(q, c, tl); }, tris);
  }
  // mixes the paint under the brush towards its own average, a little per dab; works across seams because it gathers on the model
  function soften(tris, weight) {
    const D = L.img.d, E = L.pbr.d, W = [], Q = []; const s = [0, 0, 0, 0, 0, 0, 0]; let sum = 0, pa = 0;
    eachDot(o.mesh, map, (q, t, b0, b1, b2) => { const w = weight(t, b0, b1, b2); if (w <= 0.004) return; Q.push(q); W.push(w); const a = D[q * 4 + 3] * w; for (let j = 0; j < 3; j++) s[j] += D[q * 4 + j] * a; pa += a; sum += w; s[3] += (E[q * 4] * 256 + E[q * 4 + 3]) * w; s[4] += E[q * 4 + 1] * a; s[5] += E[q * 4 + 2] * a; }, tris); if (!sum) return;
    const A = pa / sum; for (let j = 0; j < 3; j++) s[j] = pa ? s[j] / pa : 0; s[3] /= sum; s[4] = pa ? s[4] / pa : 128; s[5] = pa ? s[5] / pa : 0;
    for (let i = 0; i < Q.length; i++) { const q = Q[i], p = q * 4, k = W[i] * B.opacity * 0.25; save(q); const a0 = D[p + 3], a1 = a0 + (A - a0) * k, w = a1 > 0 ? A * k / a1 : 1, x = q % S, y = Math.floor(q / S); if (x < dirty.x0) dirty.x0 = x; if (x > dirty.x1) dirty.x1 = x; if (y < dirty.y0) dirty.y0 = y; if (y > dirty.y1) dirty.y1 = y;
      if (B.useColour && pa) { for (let j = 0; j < 3; j++) D[p + j] = Math.round(D[p + j] + (s[j] - D[p + j]) * w); D[p + 3] = Math.round(a1); } if (B.useShine && pa) { E[p + 1] = Math.round(E[p + 1] + (s[4] - E[p + 1]) * w); E[p + 2] = Math.round(E[p + 2] + (s[5] - E[p + 2]) * w); }
      if (B.useRelief) { const h0 = E[p] * 256 + E[p + 3], h = Math.round(h0 + (s[3] - h0) * k); E[p] = h >> 8; E[p + 3] = h & 255; } }
  }
  function end() {   // -> the new state's name, or null when nothing was touched
    if (!B) return null; B = null; const done = tiles; tiles = null; if (!done.size) return null;
    for (const t of done.keys()) { const x = t % T * TILE, y = Math.floor(t / T) * TILE; for (let r = 0; r < TILE && y + r < S; r++) cov.fill(0, (y + r) * S + x, (y + r) * S + Math.min(S, x + TILE)); }
    const h = hist(L), step = { from: h.now, to: REV++, tiles: done, bytes: done.size * TILE * TILE * 8 }; h.back.push(step); for (const s of h.fwd) h.bytes -= s.bytes; h.fwd = []; h.bytes += step.bytes; h.now = L.rev = step.to; while (h.bytes > LIMIT && h.back.length > 1) h.bytes -= h.back.shift().bytes; return step.to;
  }
  // the whole model ("all"), the connected part ("part") or the flat-ish side ("side") around a triangle
  function region(kind, tri) { if (kind === "all" || tri == null) return Int32Array.from({ length: nt }, (_, i) => i); return Int32Array.from(U.flood(G, tri, kind === "side" ? 30 : 180, { adj: topo(), n: FN })); }
  function fill(brush, tris) {
    begin(Object.assign({}, brush, brush && brush.mode === "soften" ? { mode: "paint" } : null)); eachDot(o.mesh, map, (q, t, b0, b1, b2) => { const tl = save(q); if (B.material) { const a = f[t * 3] * 3, b = f[t * 3 + 1] * 3, c = f[t * 3 + 2] * 3; source(t, b0, b1, b2, v[a] * b0 + v[b] * b1 + v[c] * b2, v[a + 1] * b0 + v[b + 1] * b1 + v[c + 1] * b2, v[a + 2] * b0 + v[b + 2] * b1 + v[c + 2] * b2); } lay(q, 1, tl); }, tris || region("all")); return end();
  }
  /* Press a picture (a logo, a decal) onto the model as seen from the camera. s: pic; clip = 16 numbers, column by column, from the
     model's metres to the camera's -1..1 view; eye = the camera in the model's metres; W, H = the view in pixels;
     x, y = the picture's centre, w = its width in pixels, turn in degrees; ink = true: dark parts print, white stays clear.
     Only what the camera can see is printed. The brush gives opacity, shine and what is touched; amount raises (+) or sinks (-) the picture. */
  function stamp(s, brush) {
    const p = s.pic, c = s.clip, W = Math.min(2048, Math.round(s.W)), sc = W / s.W, H = Math.round(s.H * sc), near = new Float32Array(W * H), np = v.length / 3, P = new Float32Array(np * 3), h = s.w * p.h / p.w, tr = (s.turn || 0) * Math.PI / 180, cs = Math.cos(tr), sn = Math.sin(tr);
    const view = (x, y, z, out) => { const w = c[3] * x + c[7] * y + c[11] * z + c[15]; out[0] = ((c[0] * x + c[4] * y + c[8] * z + c[12]) / w + 1) / 2 * W; out[1] = (1 - (c[1] * x + c[5] * y + c[9] * z + c[13]) / w) / 2 * H; out[2] = w > 1e-6 ? 1 / w : -1; return out; }, q3 = [0, 0, 0];
    for (let i = 0; i < np; i++) { view(v[i * 3], v[i * 3 + 1], v[i * 3 + 2], q3); P.set(q3, i * 3); }
    for (let t = 0; t < nt; t++) { const a = f[t * 3] * 3, b = f[t * 3 + 1] * 3, d = f[t * 3 + 2] * 3; if (P[a + 2] < 0 || P[b + 2] < 0 || P[d + 2] < 0) continue; const x0 = P[a], y0 = P[a + 1], ux = P[b] - x0, uy = P[b + 1] - y0, wx = P[d] - x0, wy = P[d + 1] - y0, k = 1 / (ux * wy - wx * uy);
      U.rasterTri(x0, y0, P[b], P[b + 1], P[d], P[d + 1], W, H, (x, y) => { const X = x + 0.5 - x0, Y = y + 0.5 - y0, b1 = (X * wy - wx * Y) * k, b2 = (ux * Y - X * uy) * k, z = P[a + 2] * (1 - b1 - b2) + P[b + 2] * b1 + P[d + 2] * b2, i = y * W + x; if (z > near[i]) near[i] = z; }); }
    const seen = (x, y, z) => { const X = Math.floor(x), Y = Math.floor(y); let far = Infinity; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const a = X + i, b = Y + j; if (a >= 0 && b >= 0 && a < W && b < H) far = Math.min(far, near[b * W + a]); } return z >= far * 0.997; };   // 0.3% of slack against speckles
    const pics = [p]; for (let m = p; m.w > 4 && m.h > 4; m = pics[pics.length - 1]) { const mw = m.w >> 1, mh = m.h >> 1, d = new Uint8Array(mw * mh * 4); for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) { const i = [0, 4, m.w * 4, m.w * 4 + 4].map((e) => (y * 2 * m.w + x * 2) * 4 + e), a = i.reduce((r, e) => r + m.d[e + 3], 0); for (let k = 0; k < 3; k++) d[(y * mw + x) * 4 + k] = a ? i.reduce((r, e) => r + m.d[e + k] * m.d[e + 3], 0) / a : 0; d[(y * mw + x) * 4 + 3] = a / 4; } pics.push({ w: mw, h: mh, d }); }
    const pick = (m, u, w, out) => { const x = u * m.w - 0.5, y = w * m.h - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0; let A = 0; out[0] = out[1] = out[2] = 0; for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const a = x0 + i, b = y0 + j; if (a < 0 || b < 0 || a >= m.w || b >= m.h) continue; const e = (b * m.w + a) * 4, k = (i ? fx : 1 - fx) * (j ? fy : 1 - fy) * m.d[e + 3] / 255; A += k; for (let n = 0; n < 3; n++) out[n] += m.d[e + n] * k; } if (A > 0) for (let n = 0; n < 3; n++) out[n] /= A; return A; };
    const col = [0, 0, 0], uvAt = (x, y, out) => { const dx = x / sc - s.x, dy = y / sc - s.y; out[0] = (cs * dx + sn * dy) / s.w + 0.5; out[1] = (-sn * dx + cs * dy) / h + 0.5; }, uw = [0, 0], amt = (brush && brush.amount) || 0; begin(Object.assign({}, brush, { mode: "paint", material: null })); const base = [src[0], src[1], src[2]];
    // finer dots than the picture's: how many picture pixels one dot covers decides which copy to read
    const lod = Math.min(pics.length - 1, Math.max(0, Math.round(Math.log2(Math.max(1, dot * pxPerMetre(s, view) / sc * p.w / s.w))))), m = pics[lod];
    eachDot(o.mesh, map, (q, t, b0, b1, b2) => { const a = f[t * 3] * 3, b = f[t * 3 + 1] * 3, d = f[t * 3 + 2] * 3, x = v[a] * b0 + v[b] * b1 + v[d] * b2, y = v[a + 1] * b0 + v[b + 1] * b1 + v[d + 1] * b2, z = v[a + 2] * b0 + v[b + 2] * b1 + v[d + 2] * b2; view(x, y, z, q3); if (q3[2] < 0 || q3[0] < 0 || q3[1] < 0 || q3[0] >= W || q3[1] >= H) return;
      uvAt(q3[0], q3[1], uw); if (uw[0] < -0.02 || uw[1] < -0.02 || uw[0] > 1.02 || uw[1] > 1.02) return; const ex = s.eye[0] - x, ey = s.eye[1] - y, ez = s.eye[2] - z, face = (FN[t * 3] * ex + FN[t * 3 + 1] * ey + FN[t * 3 + 2] * ez) / Math.hypot(ex, ey, ez); if (face < 0.05 || !seen(q3[0], q3[1], q3[2])) return;
      let A = pick(m, uw[0], uw[1], col); if (s.ink) { A *= 1 - SF.lum(col) / 255; for (let j = 0; j < 3; j++) src[j] = base[j]; } else for (let j = 0; j < 3; j++) src[j] = col[j]; if (A <= 0.002) return; A *= clamp01((face - 0.05) / 0.12); const tl = save(q); lay(q, A, tl);
      if (amt && B.useRelief) { const e = q * 4, h1 = Math.max(0, Math.min(65535, Math.round(L.pbr.d[e] * 256 + L.pbr.d[e + 3] + amt * A * B.opacity * MID))); L.pbr.d[e] = h1 >> 8; L.pbr.d[e + 3] = h1 & 255; } });
    return end();
  }
  function pxPerMetre(s, view) { const h = Math.hypot(s.eye[0], s.eye[1], s.eye[2]) || 1, a = view(0, 0, 0, [0, 0, 0]), d = [s.eye[0] / h, s.eye[1] / h, s.eye[2] / h], e = Math.abs(d[1]) < 0.9 ? [d[2], 0, -d[0]] : [1, 0, 0], l = Math.hypot(e[0], e[1], e[2]) || 1, b = view(e[0] / l * 0.01, e[1] / l * 0.01, e[2] / l * 0.01, [0, 0, 0]); return Math.hypot(a[0] - b[0], a[1] - b[1]) * 100; }
  // the paint under the cursor (hit from the picker): { colour, amount, rough, metal, height -1..1 }
  function pick(hit) { const w = hit.bary, i = hit.tri * 6, uv = o.mesh.uv, x = Math.min(S - 1, Math.max(0, Math.floor((uv[i] * w[0] + uv[i + 2] * w[1] + uv[i + 4] * w[2]) * S))), y = Math.min(S - 1, Math.max(0, Math.floor((1 - uv[i + 1] * w[0] - uv[i + 3] * w[1] - uv[i + 5] * w[2]) * S))), q = (y * S + x) * 4, D = L.img.d, E = L.pbr.d; return { colour: [D[q], D[q + 1], D[q + 2]], amount: D[q + 3] / 255, rough: E[q + 1] / 255, metal: E[q + 2] / 255, height: (E[q] * 256 + E[q + 3] - MID) / MID }; }
  function takeDirty() { if (dirty.x1 < 0) return null; const r = { x: dirty.x0, y: dirty.y0, w: dirty.x1 - dirty.x0 + 1, h: dirty.y1 - dirty.y0 + 1 }; dirty.x0 = dirty.y0 = S; dirty.x1 = dirty.y1 = -1; return r; }
  // undo, redo and copies make a new layer object around the same pictures: carry on with that one. False = other pictures, make a new painter
  function relink(N) { if (B || N.img !== L.img || N.pbr !== L.pbr) return false; L = N; return true; }
  return { o, get layer() { return L; }, relink, picker, map, dot, size: S, begin, dab, end, fill, region, stamp, pick, takeDirty, busy: () => !!B, stale: () => key !== spaceKey(o) };
}

/* The model changed (cut, bevelled, rebuilt): carry the paint over by nearest place. from / to: the object before and after (to is prepared and
   turned the same way). Returns the painted layer for the new model. */
function carry(from, L, to, size) {
  const A = space(from), B2 = space(to), N = size || L.img.w, map = mapFor(to.mesh, N), pk = createPicker(A), out = Object.assign({}, L, blank(N, L.name), { rev: 0 }), t4 = [0, 0, 0, 0], dx = (to.x || 0) - (from.x || 0), dy = (to.y || 0) - (from.y || 0), dz = (to.z || 0) - (from.z || 0), off = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((d) => { const w = turned(to, d); return w[0] * dx + w[1] * dy + w[2] * dz; }), v = B2.v, f = B2.f, uv = A.uv, D = out.img.d, E = out.pbr.d;
  eachDot(to.mesh, map, (q, t, b0, b1, b2) => { const i = f[t * 3] * 3, j = f[t * 3 + 1] * 3, k = f[t * 3 + 2] * 3, h = pk.nearest([v[i] * b0 + v[j] * b1 + v[k] * b2 + off[0], v[i + 1] * b0 + v[j + 1] * b1 + v[k + 1] * b2 + off[1], v[i + 2] * b0 + v[j + 2] * b1 + v[k + 2] * b2 + off[2]]); if (!h) return;
    const w = h.bary, p = h.tri * 6, u = uv[p] * w[0] + uv[p + 2] * w[1] + uv[p + 4] * w[2], y = uv[p + 1] * w[0] + uv[p + 3] * w[1] + uv[p + 5] * w[2]; SF.sample(L.img, u, y, t4); for (let e = 0; e < 4; e++) D[q * 4 + e] = Math.round(t4[e] * 255);
    SF.sample(L.pbr, u, y, t4); const hh = Math.max(0, Math.min(65535, Math.round(t4[0] * 65280 + t4[3] * 255))); E[q * 4] = hh >> 8; E[q * 4 + 1] = Math.round(t4[1] * 255); E[q * 4 + 2] = Math.round(t4[2] * 255); E[q * 4 + 3] = hh & 255; });
  return out;
}
// the layer as separate pictures for other apps: colour (with its alpha), height (16-bit grey values), roughness, metal
function exportMaps(L) { const n = L.img.w * L.img.h, E = L.pbr.d, height = new Uint16Array(n), rough = new Uint8Array(n), metal = new Uint8Array(n); for (let i = 0; i < n; i++) { height[i] = E[i * 4] * 256 + E[i * 4 + 3]; rough[i] = E[i * 4 + 1]; metal[i] = E[i * 4 + 2]; } return { w: L.img.w, h: L.img.h, colour: L.img.d, height, rough, metal }; }

module.exports = { MODES, BRUSH, canPaint, shapeMesh, prepare, addLayer, blank, ownPictures, material, createPainter, restore, carry, exportMaps, space, spaceKey, setUndoLimit: (b) => { LIMIT = b; } };
