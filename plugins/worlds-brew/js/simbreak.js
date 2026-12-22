"use strict";
// Pixel Scape physics: solid objects. fracture() cuts an object into closed pieces; solids() drops, throws, breaks and
// floats objects in one shared world, so everything can hit everything. Collisions are worked out by Rapier (Apache 2.0,
// @dimforge/rapier3d-compat), handed in as ctx.rapier, already started; everything else here is our own.
const H = require("./simshape.js");
const { clamp, qrot, rng } = H;

// ---- cutting a surface. Polygons stay convex all the way; corners made by a cut are worked out the same way from both
// sides of an edge, so the pieces close exactly.
const W = 10, less = (a, b) => (a[0] !== b[0] ? a[0] < b[0] : a[1] !== b[1] ? a[1] < b[1] : a[2] < b[2]);
function mid(a, b, da, db) { if (less(b, a)) { const t = a; a = b; b = t; const d = da; da = db; db = d; } const k = da / (da - db), o = new Array(W); for (let i = 0; i < W; i++) o[i] = a[i] + (b[i] - a[i]) * k; const l = Math.hypot(o[3], o[4], o[5]) || 1; o[3] /= l; o[4] /= l; o[5] /= l; return o; }
const keyOf = (a) => a[0] + "," + a[1] + "," + a[2];
// keep the part of a closed surface where n.p <= d; tag marks the new inside faces
function clip(polys, n, d, tag, uvk) {
  for (const { p } of polys) for (const a of p) if (Math.abs(n[0] * a[0] + n[1] * a[1] + n[2] * a[2] - d) < 1e-9) { d += 3.1e-8; break; }
  const out = [], seg = []; let cut = false;
  for (const P of polys) {
    const p = P.p, m = p.length, D = new Array(m); let ins = 0; for (let i = 0; i < m; i++) { D[i] = n[0] * p[i][0] + n[1] * p[i][1] + n[2] * p[i][2] - d; if (D[i] <= 0) ins++; }
    if (ins === m) { out.push(P); continue; } cut = true; if (!ins) continue;
    const q = []; let a = null, b = null;   // a = where the outline leaves the kept side, b = where it comes back
    for (let i = 0; i < m; i++) { const j = (i + 1) % m; if (D[i] <= 0) q.push(p[i]); if ((D[i] <= 0) !== (D[j] <= 0)) { const x = mid(p[i], p[j], D[i], D[j]); q.push(x); if (D[i] <= 0) a = x; else b = x; } }
    out.push({ c: P.c, tag: P.tag, p: q }); if (a && b) seg.push([b, a]);   // the new face runs the other way along the cut
  }
  if (cut && seg.length > 2) for (const p of capFaces(seg, n, uvk)) out.push({ c: null, tag, p });
  return { polys: out, cut };
}
function capFaces(seg, n, uvk) {
  const from = new Map(); for (const s of seg) { const k = keyOf(s[0]); const l = from.get(k); if (l) l.push(s); else from.set(k, [s]); }
  // the face's own 2D axes
  const ax = Math.abs(n[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]; let ux = n[1] * ax[2] - n[2] * ax[1], uy = n[2] * ax[0] - n[0] * ax[2], uz = n[0] * ax[1] - n[1] * ax[0]; const l = Math.hypot(ux, uy, uz); ux /= l; uy /= l; uz /= l;
  const vx = n[1] * uz - n[2] * uy, vy = n[2] * ux - n[0] * uz, vz = n[0] * uy - n[1] * ux;
  const loops = [];
  for (const s of seg) { if (s.used) continue; const pts = []; let c = s; while (c && !c.used) { c.used = true; pts.push(c[0]); const nx = from.get(keyOf(c[1])); c = nx && nx.find((q) => !q.used); } if (pts.length > 2) loops.push(pts); }
  const L = loops.map((pts) => { const q = pts.map((a) => { const u = a[0] * ux + a[1] * uy + a[2] * uz, v = a[0] * vx + a[1] * vy + a[2] * vz; return { u, v, a: [a[0], a[1], a[2], n[0], n[1], n[2], u * uvk, v * uvk, 0, 0] }; }); let A = 0; q.forEach((p, i) => { const r = q[(i + 1) % q.length]; A += p.u * r.v - p.v * r.u; }); return { q, A: A / 2 }; }).filter((x) => Math.abs(x.A) > 1e-12);
  const out = [], holes = L.filter((x) => x.A < 0);
  for (const o of L) { if (o.A <= 0) continue; const mine = holes.filter((h) => inside(h.q[0], o.q)); if (!mine.length && convex(o.q)) out.push(o.q.map((p) => p.a)); else out.push(...ears(o.q, mine.map((h) => h.q))); }
  return out;
}
const cr = (a, b, c) => (b.u - a.u) * (c.v - a.v) - (b.v - a.v) * (c.u - a.u);
function convex(q) { for (let i = 0; i < q.length; i++) if (cr(q[i], q[(i + 1) % q.length], q[(i + 2) % q.length]) < -1e-12) return false; return true; }
function inside(p, q) { let c = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i].v > p.v) !== (q[j].v > p.v) && p.u < (q[j].u - q[i].u) * (p.v - q[i].v) / (q[j].v - q[i].v) + q[i].u) c = !c; return c; }
// ear clipping; holes are first joined to the outline by a thin bridge
function ears(outer, holes) {
  let P = outer.slice();
  for (const h of holes.slice().sort((a, b) => Math.max(...b.map((p) => p.u)) - Math.max(...a.map((p) => p.u)))) {
    let hi = 0; h.forEach((p, i) => { if (p.u > h[hi].u) hi = i; }); const m = h[hi];
    const crosses = (a, b) => P.some((p, i) => { const q = P[(i + 1) % P.length]; if (p === a || q === a || p === b || q === b) return false; return cr(a, b, p) * cr(a, b, q) < 0 && cr(p, q, a) * cr(p, q, b) < 0; });
    const order = P.map((p, i) => [Math.hypot(p.u - m.u, p.v - m.v), i]).sort((a, b) => a[0] - b[0]), hit = order.find(([, i]) => !crosses(m, P[i])) || order[0], bi = hit[1];
    P = P.slice(0, bi + 1).concat(h.slice(hi), h.slice(0, hi + 1), P.slice(bi));
  }
  // points that only touch the ear's edges don't block it; flat ears are kept too, so the new face still meets its neighbours point by point
  let A = 0; P.forEach((p, i) => { const q = P[(i + 1) % P.length]; A += p.u * q.v - p.v * q.u; }); const eps = Math.abs(A) * 1e-9, out = []; let i = 0, stuck = 0;
  while (P.length > 3) {
    const n = P.length, a = P[(i + n - 1) % n], b = P[i % n], c = P[(i + 1) % n], area = cr(a, b, c);
    const ear = area > eps && !P.some((p) => p !== a && p !== b && p !== c && cr(a, b, p) > eps && cr(b, c, p) > eps && cr(c, a, p) > eps);
    if (ear || (stuck > n && Math.abs(area) <= eps) || stuck > 2 * n) { out.push([a.a, b.a, c.a]); P.splice(i % n, 1); stuck = 0; i = P.length ? i % P.length : 0; } else { i = (i + 1) % n; stuck++; }
  }
  out.push(P.map((p) => p.a)); return out;
}
function measure(polys) { // volume, middle and reach of a closed piece
  let V = 0, x = 0, y = 0, z = 0; for (const { p } of polys) for (let i = 1; i + 1 < p.length; i++) { const a = p[0], b = p[i], c = p[i + 1], v = a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]); V += v; x += v * (a[0] + b[0] + c[0]); y += v * (a[1] + b[1] + c[1]); z += v * (a[2] + b[2] + c[2]); }
  if (Math.abs(V) < 1e-15) { let n = 0; x = y = z = 0; for (const { p } of polys) for (const a of p) { x += a[0]; y += a[1]; z += a[2]; n++; } return { vol: 0, c: [x / n, y / n, z / n] }; }
  return { vol: V / 6, c: [x / V / 4, y / V / 4, z / V / 4] };
}
function apart(polys) { // a cut can leave two separate lumps in one cell: split them
  const id = new Map(), up = []; const find = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const of = polys.map(({ p }) => { let f = -1; for (const a of p) { const k = keyOf(a); let i = id.get(k); if (i == null) { i = up.length; up.push(i); id.set(k, i); } if (f < 0) f = find(i); else up[find(i)] = f = find(f); } return f; });
  const g = new Map(); polys.forEach((P, i) => { const r = find(of[i]); if (g.has(r)) g.get(r).push(P); else g.set(r, [P]); }); return [...g.values()];
}

const PATTERNS = ["Chunks", "Impact", "Splinters", "Slabs", "Glass"];
/* Cut object o into about n pieces. at = where it is hit, in metres from its centre. Returns pieces:
   { polys, c: middle, vol, r: reach, near: touching pieces }; polys keep the outside's texture; tag >= 0 = a broken face */
function fracture(o, n, opt) {
  opt = opt || {}; const src = H.soup(o), rnd = rng((opt.seed || 1) * 131 + 7), P = H.place(o), F = H.shapeDist(o), at = opt.at || [0, 0, 0], pat = opt.pattern || "Chunks";
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const { p } of src) for (const a of p) for (let k = 0; k < 3; k++) { if (a[k] < lo[k]) lo[k] = a[k]; if (a[k] > hi[k]) hi[k] = a[k]; }
  const ext = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]], size = Math.max(...ext), thin = ext.indexOf(Math.min(...ext));
  // measuring distances with a stretched ruler gives long or flat pieces
  const w = pat === "Splinters" ? [1, 1, 1].map((v, k) => (k === ext.indexOf(size) ? 0.18 : 1)) : pat === "Slabs" ? [1, 3.5, 1] : pat === "Glass" ? [0, 1, 2].map((k) => (k === thin ? 0 : 1)) : [1, 1, 1];
  const dist = (a, b) => Math.hypot((a[0] - b[0]) * w[0], (a[1] - b[1]) * w[1], (a[2] - b[2]) * w[2]), seeds = [], pick = () => [0, 1, 2].map((k) => lo[k] + rnd() * ext[k]);
  n = clamp(Math.round(n), 1, 400);
  if (pat === "Glass") { const u = (thin + 1) % 3, v = (thin + 2) % 3, spokes = Math.max(5, Math.round(Math.sqrt(n * 2.2))); let ring = 0;   // rings and spokes around the hit
    while (seeds.length < n && ring < 200) { const r = size * 0.035 * Math.pow(1.55, ring) * (0.8 + rnd() * 0.4), tw = rnd(); for (let k = 0; k < spokes && seeds.length < n; k++) { const a = (k + tw + (rnd() - 0.5) * 0.5) / spokes * Math.PI * 2, s = [0, 0, 0]; s[thin] = (lo[thin] + hi[thin]) / 2; s[u] = at[u] + Math.cos(a) * r; s[v] = at[v] + Math.sin(a) * r; if (s[u] > lo[u] && s[u] < hi[u] && s[v] > lo[v] && s[v] < hi[v]) seeds.push(s); } ring++; if (size * 0.035 * Math.pow(1.55, ring) > size * 2) break; }
    while (seeds.length < n) { const s = pick(); s[thin] = (lo[thin] + hi[thin]) / 2; seeds.push(s); } }
  else for (let i = 0; i < n; i++) {
    let best = null, bd = -1;
    for (let k = 0, tries = 0; k < 6 && tries < 80; tries++) {
      let s; if (pat === "Impact" && rnd() < 0.75) { const r = size * 0.55 * Math.pow(rnd(), 1.6), a = rnd() * Math.PI * 2, y = rnd() * 2 - 1, q = Math.sqrt(1 - y * y); s = [at[0] + r * q * Math.cos(a), at[1] + r * y, at[2] + r * q * Math.sin(a)]; } else s = pick();
      if (F && F(s[0], s[1], s[2]) > 0) continue; k++; let d = 1e9; for (const t of seeds) d = Math.min(d, dist(s, t)); if (pat === "Impact") d *= 0.25 + 1.5 * dist(s, at) / size * 0 + rnd(); if (d > bd) { bd = d; best = s; }
    }
    if (best) seeds.push(best);
  }
  const uvk = 0.5 / o.s, pieces = [];
  seeds.forEach((s, i) => {
    let cur = src; const order = seeds.map((t, j) => [dist(s, t), j]).filter((e) => e[1] !== i && e[0] > 1e-9).sort((a, b) => a[0] - b[0]);
    for (const [d, j] of order) {
      let R = 0; for (const { p } of cur) for (const a of p) R = Math.max(R, dist(a, s)); if (d / 2 > R) break;   // further cuts can't reach this piece
      const t = seeds[j], m = [0, 1, 2].map((k) => (t[k] - s[k]) * w[k] * w[k]), l = Math.hypot(...m), nn = m.map((v) => v / l), dd = [0, 1, 2].reduce((q, k) => q + nn[k] * (s[k] + t[k]) / 2, 0);
      cur = clip(cur, nn, dd, j, uvk).polys; if (!cur.length) break;
    }
    if (cur.length) for (const polys of apart(cur)) { const q = measure(polys); if (polys.length > 2 && (q.vol > size * size * size * 1e-9 || !F)) pieces.push({ polys, c: q.c, vol: q.vol, cell: i, r: Math.max(...polys.map(({ p }) => Math.max(...p.map((a) => Math.hypot(a[0] - q.c[0], a[1] - q.c[1], a[2] - q.c[2]))))) }); }
  });
  const byCell = new Map(); pieces.forEach((p, i) => { if (!byCell.has(p.cell)) byCell.set(p.cell, []); byCell.get(p.cell).push(i); });
  for (const p of pieces) { const s = new Set(); for (const { tag } of p.polys) if (tag >= 0) for (const j of byCell.get(tag) || []) if (Math.hypot(p.c[0] - pieces[j].c[0], p.c[1] - pieces[j].c[1], p.c[2] - pieces[j].c[2]) < p.r + pieces[j].r) s.add(j); p.near = [...s]; }
  return pieces;
}
// pieces as flat triangle corners, for drawing: { C: 10 numbers per corner, piece: which piece each triangle belongs to, col, inner }
function flatten(pieces) {
  let n = 0, any = false; for (const q of pieces) for (const { p, c } of q.polys) { n += p.length - 2; if (c) any = true; }
  const C = new Float32Array(n * 3 * W), piece = new Uint16Array(n), inner = new Uint8Array(n), col = any ? new Uint8Array(n * 3) : null; let t = 0;
  pieces.forEach((q, k) => { let r = 0, g = 0, b = 0, m = 0; if (any) for (const { c } of q.polys) if (c) { r += c[0]; g += c[1]; b += c[2]; m++; }
    for (const { p, c, tag } of q.polys) for (let i = 1; i + 1 < p.length; i++) { C.set(p[0], t * 3 * W); C.set(p[i], (t * 3 + 1) * W); C.set(p[i + 1], (t * 3 + 2) * W); piece[t] = k; inner[t] = tag >= 0 ? 1 : 0; if (col) col.set(c || (m ? [r / m, g / m, b / m] : [200, 200, 200]), t * 3); t++; } });
  return { C, piece, inner, col };
}

// ---- broken faces. A real break is uneven, along its edges too: the pieces are cut finer and every point is moved by the
// same noise, whichever piece it belongs to, so neighbours still fit exactly and nothing opens up. Points on the outside
// only slide along it, so the object keeps its shape.
const hash = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295 * 2 - 1; };
function noise(x, y, z) { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = (t) => t * t * t * (t * (t * 6 - 15) + 10), a = f(x - i), b = f(y - j), c = f(z - k), l = (p, q, t) => p + (q - p) * t, row = (e, g) => l(hash(i, e, g), hash(i + 1, e, g), a); return l(l(row(j, k), row(j + 1, k), b), l(row(j, k + 1), row(j + 1, k + 1), b), c); }
const crag = (x, y, z, k) => { let v = 0, a = 0.6; for (let o = 0; o < 4; o++) { v += noise(x * k + o * 17.3, y * k - o * 9.1, z * k + o * 4.7) * a; k *= 2.13; a *= 0.52; } return v; };
const apartBy = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
// o = the object the pieces came from, rough 0..100, most = about how many triangles the result may have
function roughen(o, pieces, rough, most) {
  if (!(rough > 0)) return pieces; let area = 0, vol = 0, all = 0; const span = (p) => { let a = 0; for (let i = 1; i + 1 < p.length; i++) { const u = [0, 1, 2].map((k) => p[i][k] - p[0][k]), v = [0, 1, 2].map((k) => p[i + 1][k] - p[0][k]); a += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; } return a; };
  most = most || 160000; for (const q of pieces) { vol += Math.abs(q.vol); for (const { p } of q.polys) { area += span(p); all += p.length - 2; } }
  const size = Math.cbrt(vol / pieces.length), high = size * 0.42 * rough / 100, freq = 1.25 / size; let long = Math.max(size / 14, Math.sqrt(area * 4.6 / most));
  // slivers take more triangles than their area says, so count first and settle for coarser faces when there would be too many
  const cost = (a, b, c) => { let x = a > long, y = b > long, z = c > long; if (!x && !y && !z) return 1; if (x && y && z) return 4 * cost(a / 2, b / 2, c / 2); if (b > a || c > a) return b > c ? cost(b, c, a) : cost(c, a, b); const m = Math.sqrt(Math.max(0, (2 * b * b + 2 * c * c - a * a) / 4)); return cost(a / 2, m, c) + cost(a / 2, b, m); };
  for (let i = 0; i < 6; i++) { let n = 0; for (const q of pieces) for (const { p } of q.polys) for (let k = 1; k + 1 < p.length; k++) n += cost(apartBy(p[0], p[k]), apartBy(p[k], p[k + 1]), apartBy(p[k + 1], p[0])); if (n < Math.max(most, all) * 1.1) break; long *= clamp(Math.sqrt(n / most), 1.15, 3); }
  // an edge is halved when it is too long, whichever triangle asks, so no gaps open
  const far = (a, b) => apartBy(a, b) > long, half = (a, b) => { if (less(b, a)) { const t = a; a = b; b = t; } const m = a.map((v, i) => (v + b[i]) / 2), l = Math.hypot(m[3], m[4], m[5]) || 1; m[3] /= l; m[4] /= l; m[5] /= l; return m; };
  const split = (a, b, c, out) => { const x = far(a, b), y = far(b, c), z = far(c, a); if (!x && !y && !z) { out.push([a, b, c]); return; }
    if (x && y && z) { const ab = half(a, b), bc = half(b, c), ca = half(c, a); split(a, ab, ca, out); split(ab, b, bc, out); split(ca, bc, c, out); split(ab, bc, ca, out); return; }
    if (x && !(y && apartBy(b, c) > apartBy(a, b)) && !(z && apartBy(c, a) > apartBy(a, b))) { const m = half(a, b); split(a, m, c, out); split(m, b, c, out); return; } split(b, c, a, out); };
  const fine = pieces.map((q) => q.polys.map(({ p, c, tag }) => { const t = []; for (let i = 1; i + 1 < p.length; i++) split(p[0], p[i], p[i + 1], t); return { t, c, tag }; }));
  // which way the outside faces at each point on it; a point on an edge or corner of the object has several
  const skin = new Map(); for (const q of fine) for (const { t, tag } of q) if (tag < 0) for (const tri of t) for (const a of tri) { const k = keyOf(a), n = [a[3], a[4], a[5]], l = skin.get(k); if (!l) skin.set(k, [n]); else if (l.length < 4 && l.every((m) => m[0] * n[0] + m[1] * n[1] + m[2] * n[2] < 0.9)) l.push(n); }
  const body = o.type === "mesh" ? null : H.solid(o), out = [0, 0, 0], done = new Map(); if (body) body.setPose([0, 0, 0], [0, 0, 0, 1]);
  const move = (a) => { const k = keyOf(a); let r = done.get(k); if (r) return r; const [x, y, z] = a, w = [crag(x, y, z, freq) * high, crag(x + 31.7, y - 12.9, z + 5.3, freq) * high, crag(x - 7.1, y + 44.4, z - 23.8, freq) * high], on = skin.get(k), less1 = (n, m) => { const d = (w[0] * n[0] + w[1] * n[1] + w[2] * n[2]) * m; w[0] -= n[0] * d; w[1] -= n[1] * d; w[2] -= n[2] * d; };
    if (on) { if (on.length > 2) w.fill(0); else { less1(on[0], 1); if (on[1]) { const [p, q] = on, e = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], l = Math.hypot(...e) || 1, d = (w[0] * e[0] + w[1] * e[1] + w[2] * e[2]) / l / l; for (let i = 0; i < 3; i++) w[i] = e[i] * d; } } }
    else if (body) { const d = -body.hit(x, y, z, out, high * 2); if (d < high * 2) less1(out, 1 - clamp(d / (high * 2), 0, 1)); }
    r = [x + w[0], y + w[1], z + w[2]]; if (body && (!on || on.length < 3)) { const d = body.hit(r[0], r[1], r[2], out, high); if (d > 1e-6) for (let i = 0; i < 3; i++) r[i] -= out[i] * d; }   // nothing sticks out of the old shape
    done.set(k, r); return r; };
  return pieces.map((q, i) => {
    const polys = [], turn = new Map(), at = (tag, a) => { const k = tag + "|" + keyOf(a); let n = turn.get(k); if (!n) turn.set(k, n = [0, 0, 0]); return n; };
    for (const { t, tag } of fine[i]) if (tag >= 0) for (const tri of t) { const [a, b, c] = tri.map(move), u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; for (const e of tri) { const m = at(tag, e); m[0] += n[0]; m[1] += n[1]; m[2] += n[2]; } }
    for (const { t, c, tag } of fine[i]) for (const tri of t) polys.push({ p: tri.map((a) => { const b = a.slice(), m = move(a); b[0] = m[0]; b[1] = m[1]; b[2] = m[2]; if (tag >= 0) { const n = at(tag, a), l = Math.hypot(...n); if (l > 0) { b[3] = n[0] / l; b[4] = n[1] / l; b[5] = n[2] / l; } } return b; }), c, tag });
    return Object.assign({}, q, { polys });
  });
}
/* small bits that fly off the broken faces. u = a unit of solids(), F = its frames, env = { fps, gravity, floor, solids }.
   Adds their triangles to the end of u.flat and gives { n, F: per frame 7 numbers per bit, NaN before it has come off } */
function chips(u, F, env) {
  const loose = u.loose.map((f, i) => [f, i]).filter(([f]) => f >= 0), count = Math.round(u.s.chips); if (!loose.length || !count) return null;
  const rnd = rng(u.s.seed * 31 + 11), size = Math.cbrt(u.pieces.reduce((a, p) => a + Math.abs(p.vol), 0) / u.pieces.length), dt = 1 / env.fps / 2, bits = [], C = new Float32Array(count * 8 * 3 * W), col = u.flat.col ? new Uint8Array(count * 24) : null, v = [0, 0, 0], out = [0, 0, 0];
  const inside = u.pieces.map((p) => p.polys.filter((q) => q.tag >= 0));
  for (let i = 0; i < count; i++) {
    const [f, k] = loose[Math.floor(rnd() * loose.length)], list = inside[k].length ? inside[k] : u.pieces[k].polys, P = list[Math.floor(rnd() * list.length)], a = P.p[0], j = 1 + Math.floor(rnd() * (P.p.length - 2)), b = P.p[j], c = P.p[j + 1]; let s = rnd(), t = rnd(); if (s + t > 1) { s = 1 - s; t = 1 - t; } const at = a.map((x, q) => x + (b[q] - x) * s + (c[q] - x) * t);
    const r = size * (0.02 + 0.12 * Math.pow(rnd(), 5)), A = (u.first + k) * 7, G = F[f], N = F[Math.min(F.length - 1, f + 1)], q = [G[A + 3], G[A + 4], G[A + 5], G[A + 6]], o = u.pieces[k].c; qrot(q, at[0] - o[0], at[1] - o[1], at[2] - o[2], v);
    const pos = [G[A] + v[0], G[A + 1] + v[1], G[A + 2] + v[2]], kick = (0.3 + 2.2 * rnd() * rnd()) * Math.sqrt(size * 4) + (u.s.blast || 0) * 0.35 * rnd(), y = rnd() * 2 - 1, w = rnd() * 6.2832, h = Math.sqrt(1 - y * y), spin = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5].map((x) => x * 30);
    bits.push({ from: f + Math.floor(rnd() * rnd() * env.fps * 0.25), r, pos, q: [0, 0, 0, 1], spin, still: false, vel: [(N[A] - G[A]) * env.fps + h * Math.cos(w) * kick, (N[A + 1] - G[A + 1]) * env.fps + y * kick + kick * 0.3, (N[A + 2] - G[A + 2]) * env.fps + h * Math.sin(w) * kick] });
    const d = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [0, -1, 0], [0, 0, -1]].map((e) => { const l = r * (0.3 + 0.8 * rnd()); return e.map((x) => (x * l) + (rnd() - 0.5) * r * 0.9); });
    [[0, 1, 2], [1, 3, 2], [3, 4, 2], [4, 0, 2], [1, 0, 5], [3, 1, 5], [4, 3, 5], [0, 4, 5]].forEach((tri, m) => { const [x, y2, z] = tri.map((e) => d[e]), e1 = [y2[0] - x[0], y2[1] - x[1], y2[2] - x[2]], e2 = [z[0] - x[0], z[1] - x[1], z[2] - x[2]], nn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], l = Math.hypot(...nn) || 1; [x, y2, z].forEach((g, e) => C.set([...g, nn[0] / l, nn[1] / l, nn[2] / l, at[6], at[7], at[8], at[9]], ((i * 8 + m) * 3 + e) * W)); if (col) col.set(P.c || [200, 200, 200], (i * 8 + m) * 3); });
  }
  const X = u.flat, m = X.piece.length, n = count * 8, C2 = new Float32Array(X.C.length + C.length), piece = new Uint16Array(m + n), inner = new Uint8Array(m + n).fill(1); C2.set(X.C); C2.set(C, X.C.length); piece.set(X.piece); inner.set(X.inner); for (let i = 0; i < n; i++) piece[m + i] = u.pieces.length + (i >> 3); let c2 = null; if (col) { c2 = new Uint8Array((m + n) * 3); c2.set(X.col); c2.set(col, m * 3); } u.flat = { C: C2, piece, inner, col: c2 };
  const all = []; for (let f = 0; f < F.length; f++) {
    const B = new Float32Array(count * 7), t = f / env.fps; for (const w of env.solids) if (w.at) { const s = w.at(t); w.gone = !s; if (s) w.body.setPose(s[0], s[1]); }
    bits.forEach((b, i) => { if (f < b.from) { B[i * 7] = NaN; return; }
      if (f > b.from && !b.still) for (let k = 0; k < 2; k++) { const { pos: p, vel: V, spin: S, r } = b, hold = (nx, ny, nz, deep) => { p[0] += nx * deep; p[1] += ny * deep; p[2] += nz * deep; const d = V[0] * nx + V[1] * ny + V[2] * nz; if (d < 0) { for (let e = 0; e < 3; e++) { const g = [nx, ny, nz][e]; V[e] = (V[e] - g * d) * 0.72 - g * d * 0.28; S[e] *= 0.7; } if (ny > 0.6 && Math.hypot(...V) < 0.25) b.still = !b.held; } };
        V[1] -= env.gravity * dt; for (let e = 0; e < 3; e++) { V[e] *= 1 - 0.25 * dt; p[e] += V[e] * dt; } b.held = false;
        for (const w of env.solids) { if (w.gone) continue; const c = w.body.pos; if (!w.body.terrain && Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) > w.body.r + r) continue; const d = w.body.hit(p[0], p[1], p[2], out, r); if (d < r * 0.5) { b.held = !!w.at; hold(out[0], out[1], out[2], Math.min(r * 0.5 - d, r * 2)); } }
        if (env.floor != null && p[1] < env.floor + r * 0.5) { b.held = false; hold(0, 1, 0, env.floor + r * 0.5 - p[1]); }
        const g = b.q, sx = S[0] * dt / 2, sy = S[1] * dt / 2, sz = S[2] * dt / 2, x = g[0] + sx * g[3] + sy * g[2] - sz * g[1], y = g[1] + sy * g[3] + sz * g[0] - sx * g[2], z = g[2] + sz * g[3] + sx * g[1] - sy * g[0], w2 = g[3] - sx * g[0] - sy * g[1] - sz * g[2], l = Math.hypot(x, y, z, w2); b.q = [x / l, y / l, z / l, w2 / l]; if (b.still) break; }
      B.set([...b.pos, ...b.q], i * 7); });
    all.push(B);
  }
  return { n: count, F: all };
}

// ---- the world
const WEIGHT = { Foam: 60, Wood: 600, Ice: 917, Plastic: 1050, Glass: 2500, Stone: 2600, Metal: 7800 };
const SUB = 4;   // steps per frame
function points(polys) { const m = new Map(); for (const { p } of polys) for (const a of p) m.set(keyOf(a), a); const out = new Float32Array(m.size * 3); let i = 0; for (const a of m.values()) { out[i++] = a[0]; out[i++] = a[1]; out[i++] = a[2]; } return out; }
/* bodies = objects whose o.sim.kind is "solid" or "break". ctx: { rapier, sceneAt(t), seaAt(x, z, t) -> [water height, how fast it rises], or null }.
   Returns { units: [{ id, pieces, flat, brokeAt }], step(), frame(), count, done() }: step() moves one frame on and
   frame() gives [x, y, z, qx, qy, qz, qw] per body, whole objects first. */
function solids(scene, list, ctx, opt) {
  const R = ctx.rapier; if (!R) throw new Error("the collision engine has not loaded");
  const g = opt.gravity, dt = 1 / opt.fps / SUB, world = new R.World({ x: 0, y: -g, z: 0 }), Q = new R.EventQueue(true), warn = []; world.timestep = dt; world.numSolverIterations = 8;
  const V3 = (a) => ({ x: a[0], y: a[1], z: a[2] }), QT = (q) => ({ x: q[0], y: q[1], z: q[2], w: q[3] });
  // --- things that stay put or follow the timeline
  const still = [], fl = H.floorAt(scene), rough = (c) => c.setFriction(0.7).setRestitution(0.1);
  const bed = fl == null ? (scene.waterLvl || 0) - 40 : fl; world.createCollider(rough(R.ColliderDesc.cuboid(500, 5, 500)).setTranslation(0, bed - 5, 0));
  for (const o of scene.objs) {
    if (list.includes(o) || o.type === "light" || (o.sim && ["cloth", "smoke", "flow", "liquid"].includes(o.sim.kind) && o.sim.on !== false)) continue;
    let ds = null; const P = H.place(o);
    if (o.type === "terrain") { const n = 128, v = new Float32Array(n * n * 3), f = new Uint32Array((n - 1) * (n - 1) * 6), S = require("./scene.js"); let k = 0;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const u = i / (n - 1), w = j / (n - 1); v[k++] = (u * 2 - 1) * o.s; v[k++] = S.groundAt(o, u, w) * o.h; v[k++] = (w * 2 - 1) * o.s; } k = 0;
      for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const p = j * n + i; f[k++] = p; f[k++] = p + n; f[k++] = p + 1; f[k++] = p + 1; f[k++] = p + n; f[k++] = p + n + 1; } ds = [R.ColliderDesc.trimesh(v, f)]; }
    else ds = hulls(R, o, true); if (!ds) continue;
    const rb = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(P.x, P.y, P.z).setRotation(QT(P.q))); for (const d of ds) if (d) world.createCollider(rough(d), rb); still.push([o.id, rb]);
  }
  // --- bodies. A clump is one rigid lump of pieces; breaking turns one clump into several
  const units = [], clumps = new Set(), owner = new Map(); let count = list.length, now = 0;
  const cfg = (o) => Object.assign({}, opt.defaults[o.sim.kind], o.sim);
  function addClump(u, ids, pos, q, vel, spin, fixed) {
    const s = u.s, rb = world.createRigidBody((fixed ? R.RigidBodyDesc.fixed() : R.RigidBodyDesc.dynamic()).setTranslation(...pos).setRotation(QT(q)).setCcdEnabled(!fixed));
    const c = { u, ids, rb, fixed, float: [], mass: 0, prev: null };
    const add = (d, i) => { if (!d) return; d.setDensity(s.dens).setFriction(s.grip / 100).setRestitution(s.bounce / 100); if (u.pieces) d.setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(u.limit); const k = world.createCollider(d, rb); owner.set(k.handle, [c, i]); return k; };
    if (u.pieces) for (const i of ids) { const p = u.pieces[i], k = add(p.hull(), i); if (!k) continue; const v = Math.abs(p.vol) || k.volume(); c.mass += v * s.dens; c.float.push([p.c, v, p.r * 0.7]); }
    else for (const d of hulls(R, u.o, false)) { const k = add(d, -1); if (k) c.mass += k.volume() * s.dens; }
    if (!u.pieces || ids.length < 4) { // a lone lump floats on eight points, so waves can tip it
      const e = u.ext, vol = c.mass / s.dens / 8; if (!u.pieces) { c.float = []; for (let k = 0; k < 8; k++) c.float.push([[(k & 1 ? 1 : -1) * e[0] * 0.58, (k & 2 ? 1 : -1) * e[1] * 0.58, (k & 4 ? 1 : -1) * e[2] * 0.58], vol, Math.cbrt(e[0] * e[1] * e[2]) * 0.42]); } }
    if (!fixed) { if (vel) { const m = rb.worldCom(), w = spin || [0, 0, 0], r = [m.x - vel.at[0], m.y - vel.at[1], m.z - vel.at[2]]; rb.setLinvel({ x: vel.v[0] + w[1] * r[2] - w[2] * r[1], y: vel.v[1] + w[2] * r[0] - w[0] * r[2], z: vel.v[2] + w[0] * r[1] - w[1] * r[0] }, true); } if (spin) rb.setAngvel(V3(spin), true); }
    clumps.add(c); return c;
  }
  list.forEach((o, k) => {
    const s = cfg(o), P = H.place(o), u = { o, id: o.id, s, k, first: count, pieces: null, flat: null, brokeAt: -1, held: s.start > 0, ext: o.type === "torus" ? [P.sx, P.sy * 0.28, P.sz] : [P.sx, P.sy * (o.type === "mesh" ? o.mesh.hy : 1), P.sz] };
    if (s.kind === "break") {
      const hitAt = [(s.hx || 0) / 100 * u.ext[0], (s.hy || 0) / 100 * u.ext[1], (s.hz || 0) / 100 * u.ext[2]]; u.hitAt = hitAt;
      u.pieces = fracture(o, s.pieces, { pattern: s.pattern, seed: s.seed, at: hitAt }); if (!u.pieces.length) { warn.push("One object could not be cut into pieces, so it stays whole."); u.pieces = null; }
    }
    if (u.pieces) {
      let lo = 1e9; for (const p of u.pieces) { const pts = points(p.polys); p.pts = pts; for (let i = 1; i < pts.length; i += 3) lo = Math.min(lo, pts[i]);
        const sh = pts.slice(); for (let i = 0; i < sh.length; i += 3) for (let a = 0; a < 3; a++) sh[i + a] = p.c[a] + (sh[i + a] - p.c[a]) * 0.985;   // a hair smaller, so touching pieces don't push each other apart
        p.hull = () => R.ColliderDesc.convexHull(sh) || R.ColliderDesc.ball(p.r * 0.5).setTranslation(...p.c); }
      if (s.anchor) for (const p of u.pieces) { let m = 1e9; for (let i = 1; i < p.pts.length; i += 3) m = Math.min(m, p.pts[i]); p.foot = m < lo + u.ext[1] * 0.02 + 1e-4; }
      const vol = u.pieces.reduce((a, p) => a + Math.abs(p.vol), 0); u.limit = 4 * vol * s.dens / u.pieces.length * Math.max(1, g) * 3 * Math.pow(1.06, s.strength); u.flat = flatten(roughen(o, u.pieces, s.rough, 160000)); u.loose = u.pieces.map(() => -1); count += u.pieces.length;
    }
    units.push(u); u.pose = [P.x, P.y, P.z, ...P.q]; u.where = u.pieces ? u.pieces.map(() => null) : null;
    if (!u.held) launch(u);
  });
  function launch(u) {
    const s = u.s, a = s.dir * H.D2R, e = s.lift * H.D2R, v = [Math.sin(a) * Math.cos(e) * s.push, Math.sin(e) * s.push, Math.cos(a) * Math.cos(e) * s.push], w = [Math.cos(a) * s.spin * 6.2832, 0, -Math.sin(a) * s.spin * 6.2832];
    u.held = false; const all = u.pieces ? u.pieces.map((_, i) => i) : [], c = addClump(u, all, u.pose.slice(0, 3), u.pose.slice(3), { v, at: u.pose.slice(0, 3) }, w, !!(u.pieces && s.anchor)); u.whole = c; all.forEach((i) => { u.where[i] = c; });
  }
  const holder = new Map();   // an object waiting for its start still blocks others: a fixed copy
  for (const u of units) if (u.held) { const rb = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(...u.pose.slice(0, 3)).setRotation(QT(u.pose.slice(3)))); for (const d of hulls(R, u.o, true)) if (d) world.createCollider(rough(d), rb); holder.set(u, rb); }
  // loosen the pieces of a clump within reach of a point; what still holds together stays in lumps
  function shatter(c, at, reach, blast) {
    const u = c.u, tr = c.rb.translation(), r = c.rb.rotation(), q = [r.x, r.y, r.z, r.w], pos = [tr.x, tr.y, tr.z], lv = c.prev ? c.prev[0] : c.rb.linvel(), av = c.prev ? c.prev[1] : c.rb.angvel(), cm = c.rb.worldCom(), vel = { v: [lv.x, lv.y, lv.z], at: [cm.x, cm.y, cm.z] }, spin = [av.x, av.y, av.z];
    const loose = new Set(c.ids.filter((i) => { const p = u.pieces[i].c; return Math.hypot(p[0] - at[0], p[1] - at[1], p[2] - at[2]) <= reach; })), left = new Set(c.ids.filter((i) => !loose.has(i)));
    if (!loose.size) { let b = c.ids[0], bd = 1e9; for (const i of c.ids) { const p = u.pieces[i].c, d = Math.hypot(p[0] - at[0], p[1] - at[1], p[2] - at[2]); if (d < bd) { bd = d; b = i; } } loose.add(b); left.delete(b); }
    if (c.ids.length < 2 && !c.fixed) return;
    if (u.brokeAt < 0) { u.brokeAt = now; u.burst = { pose: [...pos, ...q], at: at.slice(), reach }; } clumps.delete(c); for (let i = 0; i < c.rb.numColliders(); i++) owner.delete(c.rb.collider(i).handle); world.removeRigidBody(c.rb);
    const put = (ids, fixed) => { const n = addClump(u, ids, pos, q, vel, spin, fixed); ids.forEach((i) => { u.where[i] = n; }); return n; };
    for (const i of loose) { if (u.loose[i] < 0) u.loose[i] = now; const n = put([i], false); if (blast) { const p = u.pieces[i].c, d = [p[0] - at[0], p[1] - at[1], p[2] - at[2]], l = Math.hypot(...d) || 1, k = blast / (0.5 + l / (Math.max(...u.ext) || 1)), v = n.rb.linvel(), w = qrot(q, d[0] / l * k, d[1] / l * k + blast * 0.25, d[2] / l * k); n.rb.setLinvel({ x: v.x + w[0], y: v.y + w[1], z: v.z + w[2] }, true); const sp = rng(i * 7 + u.s.seed); n.rb.setAngvel({ x: spin[0] + (sp() - 0.5) * blast * 2, y: spin[1] + (sp() - 0.5) * blast * 2, z: spin[2] + (sp() - 0.5) * blast * 2 }, true); } }
    while (left.size) { const [a] = left, grp = [a], st = [a]; left.delete(a); while (st.length) for (const j of u.pieces[st.pop()].near) if (left.has(j)) { left.delete(j); grp.push(j); st.push(j); } put(grp, u.s.anchor && grp.some((i) => u.pieces[i].foot)); }
  }
  const step = () => {
    const t0 = now / opt.fps; now++;
    for (const u of units) if (u.held && t0 + 1e-6 >= u.s.start) { world.removeRigidBody(holder.get(u)); launch(u); }
    for (const u of units) if (u.pieces && u.brokeAt < 0 && !u.held && u.s.when !== "Hit" && t0 + 1e-6 >= (u.s.when === "Time" ? u.s.time : u.s.start)) shatter(u.whole, u.hitAt, 1e9, u.s.blast);
    const pose = ctx.sceneAt ? new Map(ctx.sceneAt(now / opt.fps).objs.map((o) => [o.id, o])) : null, from = pose ? new Map(still.map(([id, rb]) => [id, rb.translation()])) : null;
    for (let k = 0; k < SUB; k++) {
      if (pose) for (const [id, rb] of still) { const o = pose.get(id); if (!o) continue; const P = H.place(o), f = from.get(id), a = (k + 1) / SUB, r = rb.rotation(), q = H.nlerp([r.x, r.y, r.z, r.w], 0, P.q, 0, 1 / (SUB - k), [0, 0, 0, 0]); rb.setNextKinematicTranslation({ x: f.x + (P.x - f.x) * a, y: f.y + (P.y - f.y) * a, z: f.z + (P.z - f.z) * a }); rb.setNextKinematicRotation(QT(q)); }
      const t = t0 + k * dt;
      for (const c of clumps) { if (c.fixed) continue; if (ctx.seaAt) buoy(c, t); c.prev = [c.rb.linvel(), c.rb.angvel()]; }
      world.step(Q); const hits = []; Q.drainContactForceEvents((e) => hits.push([e.collider1(), e.collider2(), e.totalForceMagnitude()]));
      hits.sort((a, b) => b[2] - a[2]); const broken = new Set();
      for (const [h1, h2, f] of hits) for (const [a, b] of [[h1, h2], [h2, h1]]) {
        const w = owner.get(a); if (!w) continue; const [c, i] = w, u = c.u; if (!u.pieces || i < 0 || broken.has(c) || f < u.limit || (u.s.when !== "Hit" && u.brokeAt < 0) || c.ids.length < 2 && !c.fixed) continue; broken.add(c);
        const o2 = owner.get(b); if (o2 && !o2[0].fixed && o2[0].prev && clumps.has(o2[0])) { const [p] = o2[0].prev, v = o2[0].rb.linvel(); o2[0].rb.setLinvel({ x: v.x * 0.25 + p.x * 0.75, y: v.y * 0.25 + p.y * 0.75, z: v.z * 0.25 + p.z * 0.75 }, true); }   // the hitter spends its force on breaking, not on bouncing back
        const big = Math.max(...u.ext) * 2, over = clamp(Math.sqrt(f / u.limit), 1, 3); shatter(c, u.pieces[i].c, big * u.s.spread / 100 * over * (u.s.spread >= 100 ? 10 : 1), u.s.blast);
      }
    }
  };
  function buoy(c, t) {
    const rb = c.rb; rb.resetForces(false); rb.resetTorques(false); const tr = rb.translation(), r = rb.rotation(), q = [r.x, r.y, r.z, r.w], v = rb.linvel(), w = rb.angvel(), m = rb.worldCom(), p = [0, 0, 0]; let wet = 0, all = 0;
    if (tr.y - Math.max(...c.u.ext) * 2 > (scene.waterLvl || 0) + 8) return;
    for (const [a, vol, rad] of c.float) { all += vol; qrot(q, a[0], a[1], a[2], p); const x = tr.x + p[0], y = tr.y + p[1], z = tr.z + p[2], [lvl, wy] = ctx.seaAt(x, z, t), k = clamp((lvl - y + rad) / (2 * rad), 0, 1); if (!k) continue; wet += k * vol;
      const rx = x - m.x, ry = y - m.y, rz = z - m.z, vx = v.x + w.y * rz - w.z * ry, vy = v.y + w.z * rx - w.x * rz, vz = v.z + w.x * ry - w.y * rx;
      const F = 1000 * vol * k, drag = Math.min(2.2, 0.2 / dt), fl = Math.hypot(vx, vy - wy, vz) * 0.6; rb.addForceAtPoint({ x: -F * (drag * 0.4 + fl) * vx, y: F * (g - (drag + fl) * clamp(vy - wy, -4, 4)), z: -F * (drag * 0.4 + fl) * vz }, { x, y, z }, true); }
    if (wet) { const k = 1 - clamp(wet / all, 0, 1) * 1.5 * dt; rb.setAngvel({ x: w.x * k, y: w.y * k, z: w.z * k }, true); }
  }
  const frame = () => { const F = new Float32Array(count * 7), p = [0, 0, 0];
    units.forEach((u) => { const put = (i, c, a) => { if (!c) { F.set(u.pose, i * 7); if (a) { qrot(u.pose.slice(3), a[0], a[1], a[2], p); for (let k = 0; k < 3; k++) F[i * 7 + k] += p[k]; } return; } const t = c.rb.translation(), r = c.rb.rotation(), q = [r.x, r.y, r.z, r.w]; qrot(q, a ? a[0] : 0, a ? a[1] : 0, a ? a[2] : 0, p); F.set([t.x + p[0], t.y + p[1], t.z + p[2], ...q], i * 7); };
      if (u.brokeAt < 0) put(u.k, u.held ? null : u.whole, null); else F.set([NaN, 0, 0, 0, 0, 0, 1], u.k * 7);
      if (u.pieces) u.pieces.forEach((q, i) => put(u.first + i, u.where[i], q.c)); }); return F; };
  return { units, step, frame, count, warn, done() { Q.free(); world.free(); } };
}
// an object's collision shape: exact for simple ones, else a few outward-curved lumps
const lumps = new Map();
function hulls(R, o, still) {
  const P = H.place(o), { sx, sy, sz } = P, even = Math.abs(sx - sz) < 1e-6;
  if (o.type === "cube") return [R.ColliderDesc.cuboid(sx, sy, sz)];
  if (o.type === "sphere" && even && Math.abs(sx - sy) < 1e-6) return [R.ColliderDesc.ball(sx)];
  if (o.type === "cylinder" && even) return [R.ColliderDesc.cylinder(sy, sx)];
  if (o.type === "cone" && even) return [R.ColliderDesc.cone(sy, sx)];
  if (!H.canSim(o)) return null;
  const src = H.soup(o); if (still && o.type === "mesh") { const v = new Float32Array(src.length * 9), f = new Uint32Array(src.length * 3); src.forEach(({ p }, t) => p.forEach((a, j) => { v.set(a.slice(0, 3), t * 9 + j * 3); f[t * 3 + j] = t * 3 + j; })); return [R.ColliderDesc.trimesh(v, f)]; }
  if (o.type === "sphere" || o.type === "cylinder" || o.type === "cone") return [R.ColliderDesc.convexHull(points(src))];
  // rings, handles and hollows: cut into lumps and take each one's hull
  const key = o.type + (o.mesh ? o.mesh.id + "|" + o.disp : "") + [sx, sy, sz]; let L = lumps.get(key); if (!L) { L = fracture(o, o.type === "torus" ? 20 : 24, { seed: 3 }).map((p) => points(p.polys)); if (!L.length) L = [points(src)]; if (lumps.size > 40) lumps.clear(); lumps.set(key, L); }
  return L.map((p) => R.ColliderDesc.convexHull(p)).filter(Boolean);
}
module.exports = { fracture, flatten, roughen, chips, noise, solids, clip, ears, measure, PATTERNS, WEIGHT };
