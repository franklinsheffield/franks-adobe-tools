"use strict";
// Pixel Scape: automatic unwrapping. Lays a model's surface out flat on one square picture, so that every spot on the model has
// its own place in the picture and can be painted. Plain JavaScript, no Three.js, no other library.
//   const u = unwrap(mesh, { size: 2048 });   mesh.uv = u.uv;      // u, v per triangle corner, like models.js
//   checkUV(mesh, 1024)                        // can this model's own texture coordinates be painted on?
//   texelMap(mesh, size, pad)                  // which picture dots belong to which triangle (what paint.js draws with)
// How: join points that sit on top of each other -> grow patches of faces that look roughly the same way -> join small patches ->
// flatten each patch along its own direction -> cut patches that would fold over themselves -> turn and pack them, with a gap.
const D2R = Math.PI / 180;

/* ---- who touches whom */
// points closer than eps share one number (STL files and hard edges repeat their points)
function weldIds(v, eps) {
  const n = v.length / 3, id = new Uint32Array(n), cell = eps || 1e-5, map = new Map(); let k = 0;
  for (let i = 0; i < n; i++) {
    const key = Math.round(v[i * 3] / cell) + "," + Math.round(v[i * 3 + 1] / cell) + "," + Math.round(v[i * 3 + 2] / cell);
    let q = map.get(key); if (q === undefined) { q = k++; map.set(key, q); } id[i] = q;
  }
  return { id, count: k };
}
// adj[t * 3 + e] = the triangle across edge e (corner e to e + 1), or -1 at a border or where more than two faces meet
function adjacency(mesh) {
  const f = mesh.f, nt = f.length / 3, { id, count } = weldIds(mesh.v), adj = new Int32Array(nt * 3).fill(-1), seen = new Map();
  for (let t = 0; t < nt; t++) for (let e = 0; e < 3; e++) {
    const a = id[f[t * 3 + e]], b = id[f[t * 3 + (e + 1) % 3]]; if (a === b) continue;
    const key = a < b ? a * count + b : b * count + a, o = seen.get(key);
    if (o === undefined) seen.set(key, t * 3 + e);
    else if (o >= 0) { if (adj[o] < 0) { adj[o] = t; adj[t * 3 + e] = Math.floor(o / 3); } else { const q = adj[o]; for (let j = 0; j < 3; j++) if (adj[q * 3 + j] === Math.floor(o / 3)) adj[q * 3 + j] = -1; adj[o] = -1; seen.set(key, -1); } }
  }
  return adj;
}
function faceNormals(mesh) {   // unit normals (3 per face) and areas
  const { v, f } = mesh, nt = f.length / 3, n = new Float32Array(nt * 3), area = new Float32Array(nt);
  for (let t = 0; t < nt; t++) {
    const a = f[t * 3] * 3, b = f[t * 3 + 1] * 3, c = f[t * 3 + 2] * 3, ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
    const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, l = Math.hypot(x, y, z); area[t] = l / 2; if (l > 1e-20) { n[t * 3] = x / l; n[t * 3 + 1] = y / l; n[t * 3 + 2] = z / l; }
  }
  return { n, area };
}
// faces reached from one face. angle: stop at edges bent more than this many degrees (180 = the whole connected part)
function flood(mesh, start, angle, info) {
  const adj = (info && info.adj) || adjacency(mesh), n = (info && info.n) || faceNormals(mesh).n, c = Math.cos((angle == null ? 180 : angle) * D2R) - 1e-6, seen = new Uint8Array(adj.length / 3), out = [start]; seen[start] = 1;
  for (let i = 0; i < out.length; i++) for (let e = 0; e < 3; e++) { const t = out[i], q = adj[t * 3 + e]; if (q < 0 || seen[q]) continue;
    if (angle != null && angle < 180 && n[t * 3] * n[q * 3] + n[t * 3 + 1] * n[q * 3 + 1] + n[t * 3 + 2] * n[q * 3 + 2] < c) continue; seen[q] = 1; out.push(q); }
  return out;
}

/* ---- patches */
class Heap { constructor() { this.k = []; this.v = []; } get size() { return this.k.length; }
  push(k, v) { const K = this.k, V = this.v; let i = K.length; K.push(k); V.push(v); while (i > 0) { const p = (i - 1) >> 1; if (K[p] <= k) break; K[i] = K[p]; V[i] = V[p]; i = p; } K[i] = k; V[i] = v; }
  pop() { const K = this.k, V = this.v, r = V[0], k = K.pop(), v = V.pop(), n = K.length; if (n) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= k) break; K[i] = K[c]; V[i] = V[c]; i = c; } K[i] = k; V[i] = v; } return r; } }
function patches(mesh, adj, n, area, angle) {
  const nt = area.length, own = new Int32Array(nt).fill(-1), dir = [], lim = Math.cos(angle * D2R), order = Array.from({ length: nt }, (_, i) => i).sort((a, b) => area[b] - area[a]);
  const dot = (t, d) => n[t * 3] * d[0] + n[t * 3 + 1] * d[1] + n[t * 3 + 2] * d[2];
  // grow from the biggest free face, always taking the best-aligned neighbour next; the direction follows the faces taken
  for (const s of order) {
    if (own[s] >= 0) continue; const c = dir.length, sum = [n[s * 3] * area[s], n[s * 3 + 1] * area[s], n[s * 3 + 2] * area[s]]; let d = [n[s * 3], n[s * 3 + 1], n[s * 3 + 2]]; const seed = d, h = new Heap(); own[s] = c;
    const push = (t) => { for (let e = 0; e < 3; e++) { const q = adj[t * 3 + e]; if (q >= 0 && own[q] < 0) h.push(1 - dot(q, d), q); } };
    push(s);
    while (h.size) { const t = h.pop(); if (own[t] >= 0) continue; if (area[t] > 0 && (dot(t, d) < lim || dot(t, seed) < lim)) continue; own[t] = c;
      for (let k = 0; k < 3; k++) sum[k] += n[t * 3 + k] * area[t]; const l = Math.hypot(sum[0], sum[1], sum[2]); if (l > 1e-20) d = [sum[0] / l, sum[1] / l, sum[2] / l]; push(t); }
    dir.push(d);
  }
  // hand faces over to the neighbouring patch that suits them better: straightens the borders (3 rounds)
  const sums = () => { const S = dir.map(() => [0, 0, 0]); for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) S[own[t]][k] += n[t * 3 + k] * area[t]; S.forEach((s, c) => { const l = Math.hypot(s[0], s[1], s[2]); if (l > 1e-12) dir[c] = [s[0] / l, s[1] / l, s[2] / l]; }); };
  for (let r = 0; r < 3; r++) { sums(); for (let t = 0; t < nt; t++) { let b = own[t], bd = dot(t, dir[b]) + 0.02; for (let e = 0; e < 3; e++) { const q = adj[t * 3 + e]; if (q >= 0 && own[q] !== b) { const v = dot(t, dir[own[q]]); if (v > bd) { bd = v; b = own[q]; } } } own[t] = b; } }
  // join neighbours, smallest patch first, while the joined patch still lies within a wider angle of one direction
  const list = dir.map(() => []); const split = () => { const lab = new Int32Array(nt).fill(-1); list.length = 0; for (let s = 0; s < nt; s++) { if (lab[s] >= 0) continue; const c = list.length, L = [s]; lab[s] = c; for (let i = 0; i < L.length; i++) for (let e = 0; e < 3; e++) { const q = adj[L[i] * 3 + e]; if (q >= 0 && lab[q] < 0 && own[q] === own[s]) { lab[q] = c; L.push(q); } } list.push(L); } own.set(lab); };
  split(); const wide = Math.cos(Math.min(72, angle * 1.35) * D2R), A = list.map((L) => L.reduce((s, t) => s + area[t], 0)), S = list.map((L) => { const s = [0, 0, 0]; for (const t of L) for (let k = 0; k < 3; k++) s[k] += n[t * 3 + k] * area[t]; return s; });
  const h = new Heap(); A.forEach((a, c) => h.push(a, c)); const dead = new Uint8Array(list.length), stamp = A.slice();
  while (h.size) {
    const c = h.pop(); if (dead[c]) continue; if (stamp[c] !== A[c]) { stamp[c] = A[c]; h.push(A[c], c); continue; }
    const near = new Map(); for (const t of list[c]) for (let e = 0; e < 3; e++) { const q = adj[t * 3 + e]; if (q >= 0 && own[q] !== c && n[t * 3] * n[q * 3] + n[t * 3 + 1] * n[q * 3 + 1] + n[t * 3 + 2] * n[q * 3 + 2] > 0.6) near.set(own[q], (near.get(own[q]) || 0) + 1); }   // never across a sharp edge
    let best = -1, bs = -1;
    for (const [q, edges] of near) { const s = [S[c][0] + S[q][0], S[c][1] + S[q][1], S[c][2] + S[q][2]], l = Math.hypot(s[0], s[1], s[2]); if (l < 1e-20) { if (A[c] < 1e-12 && best < 0) best = q; continue; }
      const d = [s[0] / l, s[1] / l, s[2] / l], cheap = l / (A[c] + A[q]) - 1e-9 * edges; if (cheap <= bs) continue; let ok = true;   // cheap: 1 = both perfectly flat together
      for (const L of [list[c], list[q]]) { for (const t of L) if (area[t] > 1e-14 && dot(t, d) < wide) { ok = false; break; } if (!ok) break; }
      if (ok) { best = q; bs = cheap; } }
    if (best < 0) continue; const [to, from] = list[best].length >= list[c].length ? [best, c] : [c, best];
    for (const t of list[from]) { own[t] = to; list[to].push(t); } A[to] += A[from]; stamp[to] = A[to]; for (let k = 0; k < 3; k++) S[to][k] += S[from][k]; dead[from] = 1; list[from] = []; h.push(A[to], to);
  }
  return list.filter((L) => L.length);
}

/* ---- one patch, flat: { t: faces, p: x, y per corner (scene units), w, h } */
function flatten(mesh, faces, n, area) {
  const { v, f } = mesh, s = [0, 0, 0]; let A = 0; for (const t of faces) { A += area[t]; for (let k = 0; k < 3; k++) s[k] += n[t * 3 + k] * area[t]; }
  const l = Math.hypot(s[0], s[1], s[2]), d = l > 1e-20 ? [s[0] / l, s[1] / l, s[2] / l] : [0, 1, 0], up = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [0, 0, -1];
  let x = [up[1] * d[2] - up[2] * d[1], up[2] * d[0] - up[0] * d[2], up[0] * d[1] - up[1] * d[0]]; const xl = Math.hypot(x[0], x[1], x[2]); x = x.map((q) => q / xl);
  const y = [d[1] * x[2] - d[2] * x[1], d[2] * x[0] - d[0] * x[2], d[0] * x[1] - d[1] * x[0]], p = new Float64Array(faces.length * 6); let flat = 0;
  faces.forEach((t, i) => { for (let j = 0; j < 3; j++) { const q = f[t * 3 + j] * 3; p[i * 6 + j * 2] = v[q] * x[0] + v[q + 1] * x[1] + v[q + 2] * x[2]; p[i * 6 + j * 2 + 1] = v[q] * y[0] + v[q + 1] * y[1] + v[q + 2] * y[2]; } const o = i * 6; flat += Math.abs((p[o + 2] - p[o]) * (p[o + 5] - p[o + 1]) - (p[o + 4] - p[o]) * (p[o + 3] - p[o + 1])) / 2; });
  // the turn with the smallest box; upright wins ties, so walls and faces stay the right way up in the picture
  const box = (a) => { const c = Math.cos(a), q = Math.sin(a); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (let i = 0; i < p.length; i += 2) { const X = p[i] * c - p[i + 1] * q, Y = p[i] * q + p[i + 1] * c; if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; } return [x0, y0, x1 - x0, y1 - y0]; };
  let ba = 0, bb = box(0), bz = bb[2] * bb[3] * 0.93; for (let k = 1; k < 18; k++) { const a = k * 5 * D2R, b = box(a); if (b[2] * b[3] < bz) { bz = b[2] * b[3]; ba = a; bb = b; } }
  const g = flat > 1e-20 ? Math.min(1.6, Math.sqrt(A / flat)) : 1, c = Math.cos(ba) * g, q = Math.sin(ba) * g;   // g: tilted faces look smaller from the front; give their share of dots back
  for (let i = 0; i < p.length; i += 2) { const X = p[i] * c - p[i + 1] * q - bb[0] * g, Y = p[i] * q + p[i + 1] * c - bb[1] * g; p[i] = X; p[i + 1] = Y; }
  return { t: faces, p, w: bb[2] * g, h: bb[3] * g };
}
// dots whose centre lies inside a triangle: fn(x, y). p: corner positions in dots
function rasterTri(ax, ay, bx, by, cx, cy, W, H, fn) {
  const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), y1 = Math.min(H - 1, Math.floor(Math.max(ay, by, cy) - 0.5)); if (Math.abs((bx - ax) * (cy - ay) - (cx - ax) * (by - ay)) < 1e-12) return;
  for (let y = y0; y <= y1; y++) { const Y = y + 0.5; let lo = Infinity, hi = -Infinity;
    const edge = (px, py, qx, qy) => { if (py > qy || (py === qy && px > qx)) { let s = px; px = qx; qx = s; s = py; py = qy; qy = s; }   // the same way round for both neighbours, so a shared edge never leaves or doubles a dot
      if ((py <= Y && qy > Y) || (qy <= Y && py > Y)) { const X = px + (Y - py) / (qy - py) * (qx - px); if (X < lo) lo = X; if (X > hi) hi = X; } };
    edge(ax, ay, bx, by); edge(bx, by, cx, cy); edge(cx, cy, ax, ay);
    const x0 = Math.max(0, Math.ceil(lo - 0.5)), x1 = Math.min(W - 1, Math.ceil(hi - 0.5) - 1); for (let x = x0; x <= x1; x++) fn(x, y); }
}
// a patch seen from its own direction can still pass over itself (a spiral stair): faces landing on taken dots become their own patches
function unfold(mesh, ch, k, adj, n, area, out, depth) {
  const W = Math.ceil(ch.w * k) + 2, H = Math.ceil(ch.h * k) + 2, own = new Int32Array(W * H).fill(-1), bad = new Set(), p = ch.p;
  ch.t.forEach((t, i) => { const o = i * 6; let hit = 0, all = 0; const dots = []; rasterTri(p[o] * k, p[o + 1] * k, p[o + 2] * k, p[o + 3] * k, p[o + 4] * k, p[o + 5] * k, W, H, (x, y) => { const q = y * W + x; all++; if (own[q] >= 0) hit++; else dots.push(q); });
    if (hit > 1 || (hit && all < 40)) bad.add(t); else for (const q of dots) own[q] = i; });
  if (!bad.size || depth > 8) { out.push(ch); return; }
  const keep = ch.t.filter((t) => !bad.has(t)); if (keep.length) out.push(flatten(mesh, keep, n, area));
  const left = new Set(bad); while (left.size) { const s = left.values().next().value, L = [s]; left.delete(s); for (let i = 0; i < L.length; i++) for (let e = 0; e < 3; e++) { const q = adj[L[i] * 3 + e]; if (q >= 0 && left.delete(q)) L.push(q); } unfold(mesh, flatten(mesh, L, n, area), k, adj, n, area, out, depth + 1); }
}

/* ---- packing: patches drop into the square like blocks, resting on each other's outline (not on their boxes) */
function pack(ch, size, gap) {
  const COL = Math.min(512, size >> 1), cell = size / COL, order = ch.map((_, i) => i).sort((a, b) => Math.max(ch[b].w, ch[b].h) - Math.max(ch[a].w, ch[a].h)); let area = 0; for (const c of ch) area += c.w * c.h;
  // outline per column, in cells: how far down / up the patch (with half the gap around it) reaches
  const outline = (c, k) => { const m = gap / 2, wc = Math.max(1, Math.ceil((c.w * k + gap) / cell)), lo = new Int32Array(wc).fill(1 << 28), hi = new Int32Array(wc), p = c.p;
    for (let i = 0; i < p.length; i += 6) for (let e = 0; e < 3; e++) { const a = i + e * 2, b = i + (e + 1) % 3 * 2; let ax = p[a] * k + m, ay = p[a + 1] * k + m, bx = p[b] * k + m, by = p[b + 1] * k + m; if (ax > bx) { let s = ax; ax = bx; bx = s; s = ay; ay = by; by = s; }
      const c0 = Math.max(0, Math.floor((ax - m) / cell)), c1 = Math.min(wc - 1, Math.floor((bx + m) / cell)), g = bx - ax > 1e-9 ? (by - ay) / (bx - ax) : 0;
      for (let x = c0; x <= c1; x++) { const xa = Math.min(bx, Math.max(ax, x * cell - m)), xb = Math.max(ax, Math.min(bx, (x + 1) * cell + m)), y1 = ay + (xa - ax) * g, y2 = g ? ay + (xb - ax) * g : by, l = Math.floor((Math.min(y1, y2) - m) / cell), u = Math.ceil((Math.max(y1, y2) + m) / cell); if (l < lo[x]) lo[x] = l; if (u > hi[x]) hi[x] = u; } }
    let l0 = 1 << 28; for (let x = 0; x < wc; x++) if (lo[x] < l0) l0 = lo[x]; for (let x = 0; x < wc; x++) if (lo[x] > hi[x]) { lo[x] = l0; hi[x] = l0; } return { wc, lo, hi }; };
  const attempt = (k) => { const top = new Int32Array(COL), pos = new Float64Array(ch.length * 2);
    for (const i of order) { const { wc, lo, hi } = outline(ch[i], k); if (wc > COL) return null; let bx = -1, by = 1 << 28, bw = 0;
      for (let x = 0; x + wc <= COL; x++) { let y = 0; for (let j = 0; j < wc; j++) { const q = top[x + j] - lo[j]; if (q > y) { y = q; if (y > by) break; } } if (y > by) continue;
        let waste = 0; for (let j = 0; j < wc; j++) waste += y + lo[j] - top[x + j]; if (y < by || waste < bw) { by = y; bx = x; bw = waste; } }
      for (let j = 0; j < wc; j++) { const u = by + hi[j]; if (u > COL) return null; if (u > top[bx + j]) top[bx + j] = u; } pos[i * 2] = bx * cell + gap / 2; pos[i * 2 + 1] = by * cell + gap / 2; }
    return pos; };
  let hi = size / Math.sqrt(area || 1) * 1.6, lo = 0, best = null, bk = 0; let k = hi * 0.5;
  for (let i = 0; i < 40 && (i < 9 || !best); i++) { const r = attempt(k); if (r) { best = r; bk = k; lo = k; } else hi = k; if (best && hi / lo < 1.012) break; k = best ? (lo + hi) / 2 : k * 0.75; }
  return best && { k: bk, pos: best };
}

/* opt: size (the picture's width and height), pad (dots kept free around each patch), angle (how far faces may turn away inside a patch; smaller = more, less stretched patches) */
function unwrap(mesh, opt) {
  opt = opt || {}; const size = opt.size || 2048, nt = mesh.f.length / 3, adj = adjacency(mesh), { n, area } = faceNormals(mesh); let total = 0; for (const a of area) total += a;
  if (!(total > 0)) throw new Error("this model has no surface to unwrap");
  const list = patches(mesh, adj, n, area, opt.angle || 56), k0 = size * 0.7 / Math.sqrt(total), ch = []; for (const L of list) unfold(mesh, flatten(mesh, L, n, area), k0, adj, n, area, ch, 0);
  // very many tiny patches (leaves, loose triangles) leave no room for full gaps
  const pad = Math.max(2, Math.min(opt.pad == null ? size / 256 : opt.pad, size * 0.18 / Math.sqrt(ch.length))), P = pack(ch, size, pad * 2); if (!P) throw new Error("this model has too many loose pieces for a " + size + " picture; try a larger one");
  const uv = new Float32Array(nt * 6), patch = new Uint32Array(nt); let used = 0;
  ch.forEach((c, i) => c.t.forEach((t, j) => { patch[t] = i; for (let e = 0; e < 3; e++) { uv[t * 6 + e * 2] = (c.p[j * 6 + e * 2] * P.k + P.pos[i * 2]) / size; uv[t * 6 + e * 2 + 1] = 1 - (size - c.p[j * 6 + e * 2 + 1] * P.k - P.pos[i * 2 + 1]) / size; } const o = j * 6, p = c.p; used += Math.abs((p[o + 2] - p[o]) * (p[o + 5] - p[o + 1]) - (p[o + 4] - p[o]) * (p[o + 3] - p[o + 1])) / 2 * P.k * P.k; }));
  return { uv, patch, patches: ch.length, size, pad: Math.floor(pad), used: used / size / size, dots: P.k };   // dots: picture dots per scene unit
}

/* Which triangle each picture dot belongs to, with a border of pad dots around every patch (so no background shows at the seams).
   Kept as one list sorted by triangle: the dots of triangle t are dots[start[t] .. start[t + 1]]. */
function texelMap(mesh, size, pad) {
  const uv = mesh.uv, nt = mesh.f.length / 3, own = new Int32Array(size * size).fill(-1); let clash = 0, inside = 0, outside = 0;
  for (let t = 0; t < nt; t++) { const o = t * 6; for (let j = 0; j < 6; j++) if (uv[o + j] < -1e-4 || uv[o + j] > 1.0001) { outside++; break; }
    rasterTri(uv[o] * size, (1 - uv[o + 1]) * size, uv[o + 2] * size, (1 - uv[o + 3]) * size, uv[o + 4] * size, (1 - uv[o + 5]) * size, size, size, (x, y) => { const q = y * size + x; inside++; if (own[q] >= 0) clash++; else own[q] = t; }); }
  for (let t = 0; t < nt; t++) { const o = t * 6; for (let j = 0; j < 3; j++) { const x = Math.floor(uv[o + j * 2] * size), y = Math.floor((1 - uv[o + j * 2 + 1]) * size); if (x >= 0 && y >= 0 && x < size && y < size && own[y * size + x] < 0) own[y * size + x] = t; } }   // slivers thinner than a dot
  let edge = []; const N = size * size; for (let i = 0; i < N; i++) if (own[i] >= 0) { const x = i % size; if ((x > 0 && own[i - 1] < 0) || (x < size - 1 && own[i + 1] < 0) || (i >= size && own[i - size] < 0) || (i < N - size && own[i + size] < 0)) edge.push(i); }
  for (let r = 0; r < (pad || 0) && edge.length; r++) { const next = []; for (const i of edge) { const x = i % size, t = own[i]; const put = (q) => { if (own[q] < 0) { own[q] = t; next.push(q); } }; if (x > 0) put(i - 1); if (x < size - 1) put(i + 1); if (i >= size) put(i - size); if (i < N - size) put(i + size); } edge = next; }
  const start = new Uint32Array(nt + 1); for (let i = 0; i < N; i++) if (own[i] >= 0) start[own[i] + 1]++; for (let t = 0; t < nt; t++) start[t + 1] += start[t];
  const at = start.slice(0, nt), dots = new Uint32Array(start[nt]); for (let i = 0; i < N; i++) if (own[i] >= 0) dots[at[own[i]]++] = i;
  return { size, start, dots, inside, clash, outside };
}
// a model's own texture coordinates can be painted on when no two faces share a spot and nothing lies outside the picture
function checkUV(mesh, size) { if (!mesh.uv || mesh.uv.length !== mesh.f.length * 2) return { ok: false, why: "no texture coordinates" }; const m = texelMap(mesh, size || 512, 0), over = m.inside ? m.clash / m.inside : 1;
  return { ok: !m.outside && over < 0.01 && m.inside > 0.02 * m.size * m.size, overlap: over, outside: m.outside, why: m.outside ? "it repeats past the picture's edge" : over >= 0.01 ? "faces share the same spot" : m.inside <= 0.02 * m.size * m.size ? "it uses too little of the picture" : "" }; }

module.exports = { unwrap, checkUV, texelMap, adjacency, faceNormals, flood, weldIds, rasterTri };
