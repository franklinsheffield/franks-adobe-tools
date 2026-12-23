"use strict";
// Pixel Scape 3D text and logos: turns flat outlines into closed bevelled solids. No Three.js.
//
// A bevel is the outline moving inwards at an even speed while it rises. sweep() moves every edge of a shape at once and
// works out what happens when edges shrink away or meet (a straight skeleton), so thin strokes end in a clean ridge and
// corners stay sharp, where a plain inset would cross over itself. solid() stacks the sweep on a profile and adds the walls.
//
// Shape: [outer, hole, hole, ...], each a list of [x, y]; outer runs counter-clockwise, holes clockwise, nothing crossing.
const earcut = require("earcut");
const TAU = Math.PI * 2;
const area2 = (L) => { let s = 0; for (let i = 0, j = L.length - 1; i < L.length; j = i++) s += L[j][0] * L[i][1] - L[i][0] * L[j][1]; return s / 2; };
function inside(p, L) { let c = false; for (let i = 0, j = L.length - 1; i < L.length; j = i++) { const a = L[i], b = L[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }

// Pair the edges arriving at a point with the edges leaving it, so that each pair bounds one clean wedge of the inside.
// ins / outs: { dx, dy } directions of travel; the inside is on the left. -> [[in, out, wedge angle], ...]
function pairUp(ins, outs) {
  const all = [];
  for (const o of outs) for (const i of ins) { let a = Math.atan2(-i.dy, -i.dx) - Math.atan2(o.dy, o.dx); while (a < 0) a += TAU; if (a > TAU - 1e-6) a = 0; all.push([i, o, a]); }
  all.sort((p, q) => p[2] - q[2]);
  const used = new Set(), out = [];
  for (const p of all) if (!used.has(p[0]) && !used.has(p[1])) { used.add(p[0]); used.add(p[1]); out.push(p); }
  return out;
}

// Move the outline inwards, stopping at each level (distances, increasing; the last may be Infinity = until nothing is left).
// -> { nodes: [[x, y, t]], faces: [{ strip, loops }], tops: [loops at each level], end }
//   A face is the piece of roof one edge sweeps between two levels, as loops of node numbers, counter-clockwise from above.
function sweep(shape, levels) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of shape[0]) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  const size = Math.max(x1 - x0, y1 - y0) || 1, PE = size * 2e-6, TE = size * 1e-12;
  const nodes = [], faces = [], tops = [], E = new Set(), V = new Set();
  let now = 0, strip = 0, fans = 0, pieces = [];
  const node = (x, y, t) => nodes.push([x, y, t]) - 1;
  const at = (v, t) => [v.x + v.vx * (t - v.t), v.y + v.vy * (t - v.t)];
  const piece = () => { const p = { strip, segs: [], dx: 1, dy: 0 }; pieces.push(p); return p; };
  const seg = (e, a, b) => { if (a !== b) e.piece.segs.push([a, b]); };
  const mkEdge = (dx, dy, x, y) => ({ dx, dy, nx: -dy, ny: dx, c: -dy * x + dx * y, a: null, b: null, piece: null, fan: 0, fanB: 0 });   // the line n.p = c + t
  function mkVert(ein, eout, n, t, wedge) {
    const p = nodes[n], v = { x: p[0], y: p[1], t, node: n, ein, eout, vx: 0, vy: 0, hitT: Infinity, hitE: null };
    const det = ein.nx * eout.ny - ein.ny * eout.nx, dot = ein.nx * eout.nx + ein.ny * eout.ny;
    if (Math.abs(det) < 1e-7) { if (dot < 0) throw new Error("two edges fold back on each other"); v.vx = (ein.nx + eout.nx) / 2; v.vy = (ein.ny + eout.ny) / 2; }
    else { v.vx = (eout.ny - ein.ny) / det; v.vy = (ein.nx - eout.nx) / det; }
    v.reflex = wedge > Math.PI + 1e-7; ein.b = v; eout.a = v; V.add(v); return v;
  }
  const collapse = (e) => { const p = at(e.a, now), q = at(e.b, now), L = (q[0] - p[0]) * e.dx + (q[1] - p[1]) * e.dy, r = (e.b.vx - e.a.vx) * e.dx + (e.b.vy - e.a.vy) * e.dy; e.dieT = r < -1e-12 ? now + Math.max(0, -L / r) : Infinity; };
  function hit(v, e) {   // when does corner v run into edge e?
    if (e === v.ein || e === v.eout || (v.fan && (e.fan === v.fan || e.fanB === v.fan))) return Infinity;   // edges fanned out from one corner only drift apart
    const rate = e.nx * v.vx + e.ny * v.vy - 1; if (rate > -1e-9) return Infinity;
    const p = at(v, now), d = e.nx * p[0] + e.ny * p[1] - e.c - now; if (d < -PE) return Infinity;
    const t = now + Math.max(0, -d / rate); if (t >= v.hitT) return Infinity;
    const q = at(v, t), a = at(e.a, t), b = at(e.b, t), u = q[0] * e.dx + q[1] * e.dy;
    return u >= a[0] * e.dx + a[1] * e.dy - PE && u <= b[0] * e.dx + b[1] * e.dy + PE ? t : Infinity;
  }
  const look = (v) => { v.hitT = Infinity; v.hitE = null; if (v.reflex) for (const e of E) { const t = hit(v, e); if (t < v.hitT) { v.hitT = t; v.hitE = e; } } };

  for (const loop of shape) {
    const n = loop.length, es = [], ids = loop.map((p) => node(p[0], p[1], 0));
    for (let i = 0; i < n; i++) { const p = loop[i], q = loop[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < PE) throw new Error("two outline points sit on each other"); es.push(mkEdge((q[0] - p[0]) / l, (q[1] - p[1]) / l, p[0], p[1])); }
    for (let i = 0; i < n; i++) {
      const ein = es[(i + n - 1) % n], eout = es[i]; let wedge = Math.PI - Math.atan2(ein.dx * eout.dy - ein.dy * eout.dx, ein.dx * eout.dx + ein.dy * eout.dy);
      E.add(eout);
      // a needle-sharp notch would race ahead of everything else; blunt it with a few extra edges of no length
      const turn = wedge - Math.PI, k = turn > 2.6 ? 3 : 0; let last = ein, fan = 0;
      if (k) { fan = ein.fanB = eout.fan = ++fans; const a0 = Math.atan2(ein.dy, ein.dx); for (let j = 1; j <= k; j++) { const a = a0 - turn * j / (k + 1), e = mkEdge(Math.cos(a), Math.sin(a), loop[i][0], loop[i][1]); e.fan = fan; E.add(e); mkVert(last, e, ids[i], 0, Math.PI + turn / (k + 1)).fan = fan; last = e; } wedge = Math.PI + turn / (k + 1); }
      mkVert(last, eout, ids[i], 0, wedge).fan = fan;
    }
  }
  const open = () => { for (const e of E) { e.piece = piece(); e.piece.dx = e.dx; e.piece.dy = e.dy; seg(e, e.a.node, e.b.node); } };
  open(); for (const e of E) collapse(e); for (const v of V) look(v);

  // a loop that has shrunk to a crumb around a meeting point goes in one step
  function crumb(v) { const q = v.at, R = PE * 12; let w = v; do { if (Math.abs(w.px - q.x) > R || Math.abs(w.py - q.y) > R) return; w = w.eout.b; } while (w !== v); do { w.at = q; w = w.eout.b; } while (w !== v); }
  function resolve(spots) {   // everything that meets at time now
    const pts = [], pos = (v) => [v.px, v.py]; for (const v of V) { const d = now - v.t; v.px = v.x + v.vx * d; v.py = v.y + v.vy * d; v.at = null; }
    const spot = (x, y) => { if (pts.some((q) => Math.hypot(q.x - x, q.y - y) < PE)) return false; pts.push({ x, y, n: -1, ins: [], outs: [] }); return true; };
    for (const s of spots) spot(s[0], s[1]);
    let who, cut, ridges, live, pairs;
    for (let again = true; again;) {   // plan first: closing a gap like a zip can bring in more points
      again = false; who = new Map(); cut = []; ridges = []; live = []; pairs = []; for (const q of pts) { q.ins = []; q.outs = []; }
      for (const v of V) { let best = null, bd = PE * 2; for (const q of pts) { const x = Math.abs(q.x - v.px), y = Math.abs(q.y - v.py); if (x < bd && y < bd) { const d = Math.hypot(x, y); if (d < bd) { bd = d; best = q; } } } v.at = best; }
      for (const v of V) if (v.at) crumb(v);
      for (const v of V) if (v.at) who.set(v, v.at);
      for (const e of E) {
        const A = e.a.at, B = e.b.at, c = e.c + now; let on = null;
        for (const q of pts) if (q !== A && q !== B && Math.abs(e.nx * q.x + e.ny * q.y - c) < PE * 4) { const u = q.x * e.dx + q.y * e.dy; if (u > e.a.px * e.dx + e.a.py * e.dy && u < e.b.px * e.dx + e.b.py * e.dy) (on = on || []).push([u, q]); }
        if (!on && !A && !B) continue; on = on || [];
        on.sort((a, b) => a[0] - b[0]); const chain = [A, ...on.map((o) => o[1]), B]; cut.push(e);
        for (let i = 0; i + 1 < chain.length; i++) { if (chain[i] && chain[i] === chain[i + 1]) continue;
          const s = { e, dx: e.dx, dy: e.dy, A: chain[i], B: chain[i + 1], a: i ? null : e.a, b: i + 2 < chain.length ? null : e.b };
          const k = s.A && s.B ? live.findIndex((o) => o.A === s.B && o.B === s.A) : -1;   // two edges meeting head-on cancel out and leave a ridge
          if (k >= 0) ridges.push([s, live.splice(k, 1)[0]]); else live.push(s); }
      }
      for (const s of live) { if (s.A) s.A.outs.push(s); if (s.B) s.B.ins.push(s); }
      for (const q of pts) {
        if (q.ins.length !== q.outs.length) throw new Error("the outline came apart");
        for (const [i, o, w] of pairUp(q.ins, q.outs)) {
          const f = i.A ? [i.A.x, i.A.y] : pos(i.a), g = o.B ? [o.B.x, o.B.y] : pos(o.b), lf = Math.hypot(f[0] - q.x, f[1] - q.y), lg = Math.hypot(g[0] - q.x, g[1] - q.y);
          if ((i.a && i.a === o.b) || (w < 1 && Math.min(lf, lg) * Math.sin(w) < PE)) {   // a loop of two edges, or a gap too thin to matter
            const z = lf < lg ? f : g; if (!spot(z[0], z[1]) && !again) throw new Error("two edges won't close"); again = true; }
          pairs.push([i, o, w, q]);
        }
      }
    }
    for (const q of pts) q.n = node(q.x, q.y, now);
    for (const [v, q] of who) { seg(v.ein, v.node, q.n); seg(v.eout, q.n, v.node); V.delete(v); }
    for (const [s, o] of ridges) { seg(s.e, s.B.n, s.A.n); seg(o.e, o.B.n, o.A.n); }
    for (const e of cut) E.delete(e);
    const changed = [], touched = new Set(cut);
    for (const s of live) { const e = s.edge = Object.assign({}, s.e, { a: s.A ? null : s.a, b: s.B ? null : s.b }); if (e.a) e.a.eout = e; if (e.b) e.b.ein = e; E.add(e); changed.push(e); }
    const fresh = pairs.map(([i, o, w, q]) => mkVert(i.edge, o.edge, q.n, now, w));
    for (const e of changed) collapse(e);
    for (const v of V) if (touched.has(v.hitE)) look(v); else if (v.reflex) for (const e of changed) { const t = hit(v, e); if (t < v.hitT) { v.hitT = t; v.hitE = e; } }
    for (const v of fresh) look(v);
  }
  // follow the live edges round into loops of node numbers
  const loopsNow = () => { const seen = new Set(), out = []; for (const e0 of E) { if (seen.has(e0)) continue; const L = []; let e = e0; do { if (seen.has(e) || L.length > E.size) throw new Error("open loop"); seen.add(e); if (L[L.length - 1] !== e.a.node) L.push(e.a.node); e = e.b.eout; } while (e !== e0); while (L.length > 1 && L[0] === L[L.length - 1]) L.pop(); if (L.length > 2) out.push(L); } return out; };
  const close = () => { for (const p of pieces) if (p.segs.length) faces.push(p); pieces = []; };

  let guard = 3 * V.size + 200, stuck = 0;
  for (const level of levels) {
    while (E.size) {
      let t = Infinity; for (const e of E) if (e.dieT < t) t = e.dieT; for (const v of V) if (v.hitT < t) t = v.hitT;
      if (t > level + TE) break;
      if (t === Infinity) throw new Error("the outline never closes");
      if (!guard-- || (stuck = t > now + TE ? 0 : stuck + 1) > 60) throw new Error("too many steps");   // or going round in circles on the spot
      now = Math.abs(t - level) <= TE ? level : Math.max(now, t); const spots = [];
      for (const e of E) if (e.dieT <= now + TE) { const p = at(e.a, now), q = at(e.b, now); spots.push([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]); }
      for (const v of V) if (v.hitT <= now + TE) spots.push(at(v, now));
      resolve(spots);
    }
    if (!E.size) { close(); while (tops.length < levels.length) tops.push([]); break; }
    now = level;
    for (const v of V) { const p = at(v, now), n = Math.hypot(p[0] - nodes[v.node][0], p[1] - nodes[v.node][1]) < 1e-12 && v.t === now ? v.node : node(p[0], p[1], now); seg(v.ein, v.node, n); seg(v.eout, n, v.node); v.node = n; }
    for (const e of E) seg(e, e.b.node, e.a.node);
    close(); tops.push(loopsNow()); strip++; open();
  }
  return { nodes, faces: faces.map((p) => ({ strip: p.strip, dx: p.dx, dy: p.dy, loops: chainUp(p.segs, nodes) })), tops, end: now };
}
// loose directed segments -> closed loops
function chainUp(segs, nodes) {
  const outs = new Map(), next = new Map(), loops = [];
  const S = segs.map(([a, b]) => ({ a, b, dx: nodes[b][0] - nodes[a][0], dy: nodes[b][1] - nodes[a][1] })), ins = new Map();
  for (const s of S) { (outs.get(s.a) || outs.set(s.a, []).get(s.a)).push(s); (ins.get(s.b) || ins.set(s.b, []).get(s.b)).push(s); }
  for (const [n, o] of outs) { const i = ins.get(n) || []; if (i.length !== o.length) throw new Error("open face"); if (o.length === 1) next.set(i[0], o[0]); else for (const [a, b] of pairUp(i, o)) next.set(a, b); }
  const seen = new Set();
  for (const s0 of S) { if (seen.has(s0)) continue; const L = []; let s = s0; while (!seen.has(s)) { seen.add(s); L.push(s.a); s = next.get(s); } if (L.length > 2) loops.push(L); }
  return loops;
}

// Triangles over loops of point numbers (outer ones counter-clockwise, holes clockwise). Uses every point on the loops,
// also those lying along a straight side, so neighbouring pieces share all their edges.
function fill(loops, P) {
  const out = [], pts = loops.map((L) => L.map((i) => P[i])), A = pts.map(area2);
  // a loop turning clockwise with nothing around it is a sliver flattened by rounding, not a hole
  const outer = loops.map((_, i) => i).filter((i) => A[i] > 0), kids = new Map(outer.map((i) => [i, []]));
  loops.forEach((L, i) => { if (A[i] > 0) return; let best = -1; for (const o of outer) if (A[o] >= -A[i] && within(pts[i], pts[o]) && (best < 0 || A[o] < A[best])) best = o; if (best >= 0) kids.get(best).push(i); else outer.push(i); });
  for (const o of outer) {
    const ids = [], xy = [], holes = [], next = new Map(), set = [o, ...(kids.get(o) || [])];
    for (const k of set) { if (k !== o) holes.push(ids.length); const L = loops[k], base = ids.length; L.forEach((id, j) => { ids.push(id); xy.push(P[id][0], P[id][1]); next.set(base + j, base + (j + 1) % L.length); }); }
    let T;
    if (ids.length === 3) T = [0, 1, 2]; else T = earcut(xy, holes.length ? holes : null, 2);
    // earcut gives every triangle the same turn, but which one depends on the data: follow the direction of the outline
    const tris = []; let same = 0; for (let i = 0; i < T.length; i += 3) { tris.push([T[i], T[i + 1], T[i + 2]]); for (let k = 0; k < 3; k++) { const a = T[i + k], b = T[i + (k + 1) % 3]; if (next.get(a) === b) same++; else if (next.get(b) === a) same--; } }
    if (same < 0) for (const t of tris) t.reverse();
    if (ids.length > 3 && !stitch(tris, next, xy) && !holes.length) clipEars(tris, ids.length, xy);
    for (const t of tris) out.push(ids[t[0]], ids[t[1]], ids[t[2]]);
  }
  return out;
}
const within = (Q, L) => { let n = 0; const k = Math.min(Q.length, 5); for (let i = 0; i < k; i++) if (inside(Q[Math.floor(i * Q.length / k)], L)) n++; return n * 2 >= k; };
// Put back points that the triangulation skipped along a straight side: any edge without a partner is split at the points lying on it.
function stitch(tris, next, xy) {
  const n = xy.length / 2, key = (a, b) => a * n + b, size = Math.max(...xy) - Math.min(...xy) || 1;
  for (let round = 0; round < 8; round++) {
    const have = new Set(); for (const [a, b] of next) have.add(key(b, a)); for (const t of tris) for (let k = 0; k < 3; k++) have.add(key(t[k], t[(k + 1) % 3]));
    const loose = new Set(); for (const h of have) { const a = Math.floor(h / n), b = h % n; if (!have.has(key(b, a))) { loose.add(a); loose.add(b); } }
    if (!loose.size) return true;
    const eps = size * 1e-10 * Math.pow(10, round >> 1); let did = false;
    for (let i = tris.length - 1; i >= 0; i--) for (let k = 0; k < 3; k++) {
      const a = tris[i][k], b = tris[i][(k + 1) % 3], c = tris[i][(k + 2) % 3]; if (have.has(key(b, a))) continue;
      const ax = xy[a * 2], ay = xy[a * 2 + 1], dx = xy[b * 2] - ax, dy = xy[b * 2 + 1] - ay, l = Math.hypot(dx, dy) || 1, on = [];
      for (const p of loose) { if (p === a || p === b || p === c) continue; const x = xy[p * 2] - ax, y = xy[p * 2 + 1] - ay, u = (x * dx + y * dy) / l; if (u > eps && u < l - eps && Math.abs(x * dy - y * dx) / l < eps) on.push([u, p]); }
      if (!on.length) continue;
      const run = [a, ...on.sort((p, q) => p[0] - q[0]).map((p) => p[1]), b]; tris.splice(i, 1); for (let j = 0; j + 1 < run.length; j++) tris.push([run[j], run[j + 1], c]); did = true; break;
    }
    if (!did && round >= 6) return false;
  }
  return false;
}
// The sure way for one loop, also when it folds over itself by a rounding error: cut off corners one by one, best first.
function clipEars(tris, n, xy) {
  const L = Array.from({ length: n }, (_, i) => i), X = (i) => xy[i * 2], Y = (i) => xy[i * 2 + 1], ar = (a, b, c) => (X(b) - X(a)) * (Y(c) - Y(a)) - (X(c) - X(a)) * (Y(b) - Y(a)); tris.length = 0;
  const sign = L.reduce((s, i) => s + X(i) * Y((i + 1) % n) - X((i + 1) % n) * Y(i), 0) < 0 ? -1 : 1;
  while (L.length > 3) {
    let best = 0, score = -Infinity;
    for (let i = 0; i < L.length; i++) {
      const a = L[(i + L.length - 1) % L.length], b = L[i], c = L[(i + 1) % L.length], A = ar(a, b, c) * sign, side = Math.max((X(a) - X(b)) ** 2 + (Y(a) - Y(b)) ** 2, (X(c) - X(b)) ** 2 + (Y(c) - Y(b)) ** 2, (X(a) - X(c)) ** 2 + (Y(a) - Y(c)) ** 2) || 1;
      let q = A / side; if (q > 1e-6 && L.some((p) => p !== a && p !== b && p !== c && ar(a, b, p) * sign > 0 && ar(b, c, p) * sign > 0 && ar(c, a, p) * sign > 0)) q = -1 - A; else if (q <= 1e-6) q = -Math.abs(A);   // flat corners wait until only they are left
      if (q > score) { score = q; best = i; }
    }
    const k = L.length; tris.push([L[(best + k - 1) % k], L[best], L[(best + 1) % k]]); L.splice(best, 1);
  }
  tris.push([L[0], L[1], L[2]]);
}

// Bevel profiles: how the edge rises (z 0..1) as it moves in (t 0..1). Two points at one t make an upright step.
const PROFILES = {
  Flat: () => [[0, 0], [1, 1]],
  Round: (k) => arc(k, (a) => [1 - Math.cos(a), Math.sin(a)]),
  Cove: (k) => arc(k, (a) => [Math.sin(a), 1 - Math.cos(a)]),
  Soft: (k) => arc(k, (a) => { const u = a / (Math.PI / 2); return [u, u * u * (3 - 2 * u)]; }),
  Step: () => [[0, 0], [0.5, 0], [0.5, 0.5], [1, 0.5], [1, 1]],
  Rim: () => [[0, 0], [0.3, 1], [0.7, 1], [1, 0.1]],   // a raised frame round a sunken face
};
const arc = (k, f) => Array.from({ length: k + 1 }, (_, i) => f(i / k * Math.PI / 2));

const PART = { face: 0, bevel: 1, side: 2, back: 3 };
// One shape -> a closed solid. o: depth (front to back), bevel { profile, size (how far in), height (how far up), steps }, backBevel.
//   profile "Chisel" rises from the edge to a ridge along the middle; o.slope = height per unit moved in.
// -> { P: [[x, y, z]], T: [a, b, c, ...], part: one per triangle, limited: true when the bevel had to be made smaller }
function assemble(shape, o, attempt) {
  const depth = Math.max(1e-6, o.depth), b = o.bevel || {}, chisel = b.profile === "Chisel", w = Math.max(0, b.size || 0), mk = PROFILES[b.profile];
  let prof = [[0, 0]], levels = [], h = 0, sw = null;
  if (chisel && o.slope > 0) levels = [Infinity];
  else if (w > 0 && mk) { h = Math.min(Math.max(0, b.height == null ? w : b.height), depth * (o.backBevel ? 0.499 : 0.98)); prof = mk(Math.max(1, Math.round(b.steps || 6))).map(([t, z]) => [t * w, z * h]); levels = [...new Set(prof.map((p) => p[0]))].filter((t) => t > 1e-9); }
  const top0 = [];
  if (levels.length) {
    const k = attempt.k; sw = sweep(attempt.n ? nudge(shape, attempt.n) : shape, levels.map((t) => t * k)); if (k < 1) sw.nodes.forEach((n) => { n[2] /= k; });
  }
  const P = [], T = [], part = [], add = (list, p, flip) => { for (let i = 0; i < list.length; i += 3) { if (flip) T.push(list[i], list[i + 2], list[i + 1]); else T.push(list[i], list[i + 1], list[i + 2]); part.push(p); } };
  let rim, front, z0 = depth / 2, bf = [];   // rim: the outline's own points on the front edge; front: the loops of the flat face
  const N = sw ? sw.nodes : shape.flat().map((p) => [p[0], p[1], 0]);
  { let k = 0; rim = shape.map((L) => L.map(() => k++)); }
  const nv = N.length, zs = [];
  if (sw && !chisel) {
    let hi = 0; for (const p of prof) hi = Math.max(hi, p[1]); z0 = depth / 2 - hi;
    const lv = [0, ...levels], lo = [], up = [];   // height just before and just after each level
    for (const t of lv) { const q = prof.filter((p) => Math.abs(p[0] - t) < 1e-9); lo.push(q[0][1]); up.push(q[q.length - 1][1]); }
    // points copied once per side of an upright step
    const id = new Map(), pt = (n, k, side) => { const key = n + "|" + k + "|" + side; let i = id.get(key); if (i == null) { i = P.push([N[n][0], N[n][1], z0 + (side ? up[k] : lo[k])]) - 1; id.set(key, i); } return i; };
    const mid = new Map();
    const place = (n, s) => { const t = N[n][2]; if (Math.abs(t - lv[s]) < 1e-9) return pt(n, s, up[s] === lo[s] ? 0 : 1); if (Math.abs(t - lv[s + 1]) < 1e-9) return pt(n, s + 1, 0);
      let i = mid.get(n); if (i == null) { const f = (t - lv[s]) / (lv[s + 1] - lv[s]); i = P.push([N[n][0], N[n][1], z0 + up[s] + (lo[s + 1] - up[s]) * f]) - 1; mid.set(n, i); } return i; };
    for (const f of sw.faces) { const L = f.loops; if (L.length) bf.push([fillFace(f, N).map((n) => place(n, f.strip))]); }
    for (const [l] of bf) add(l, PART.bevel);
    lv.forEach((t, k) => { if (up[k] === lo[k]) return; for (const L of k ? sw.tops[k - 1] : rim) L.forEach((a, i) => { const c = L[(i + 1) % L.length]; add([pt(a, k, 0), pt(c, k, 0), pt(c, k, 1), pt(a, k, 0), pt(c, k, 1), pt(a, k, 1)], PART.bevel); }); });
    const last = lv.length - 1; front = sw.tops[last - 1].map((L) => L.map((n) => pt(n, last, up[last] === lo[last] ? 0 : 1)));
    rim = rim.map((L) => L.map((n) => pt(n, 0, 0)));
  } else {
    if (chisel && sw) z0 = depth / 2 - sw.end * o.slope;
    for (let i = 0; i < nv; i++) P.push([N[i][0], N[i][1], z0 + (chisel && sw ? N[i][2] * o.slope : 0)]);
    if (sw) { for (const f of sw.faces) add(fillFace(f, N), PART.bevel); front = []; } else front = rim;
  }
  if (front.length) add(fill(front, P), PART.face);
  if (o.backBevel && sw) {   // the back is the front turned over
    const n = P.length, m = T.length; for (let i = 0; i < n; i++) P.push([P[i][0], P[i][1], -P[i][2]]);
    for (let i = 0; i < m; i += 3) { T.push(T[i] + n, T[i + 2] + n, T[i + 1] + n); part.push(part[i / 3] === PART.face ? PART.back : part[i / 3]); }
    if (z0 > 1e-9) for (const L of rim) L.forEach((a, i) => { const c = L[(i + 1) % L.length]; add([a + n, c + n, c, a + n, c, a], PART.side); });
    else for (let i = m; i < T.length; i++) { const k = rim.flat().indexOf(T[i] - n); if (k >= 0) T[i] -= n; }
  } else {
    const back = rim.map((L) => L.map((a) => P.push([P[a][0], P[a][1], -depth / 2]) - 1));
    rim.forEach((L, j) => L.forEach((a, i) => { const k = (i + 1) % L.length; add([back[j][i], back[j][k], L[k], back[j][i], L[k], a], PART.side); }));
    add(fill(back, P), PART.back, true);
  }
  return { P, T, part };
}
// is it sealed (every edge shared by two triangles) and does its front cover the outline exactly once?
function sound(s, shape) {
  const n = s.P.length, seen = new Map(), T = s.T; let up = 0;
  for (let i = 0; i < T.length; i += 3) {
    for (let k = 0; k < 3; k++) { const h = T[i + k] * n + T[i + (k + 1) % 3]; seen.set(h, (seen.get(h) || 0) + 1); }
    if (s.part[i / 3] === PART.face || s.part[i / 3] === PART.bevel) { const a = s.P[T[i]], b = s.P[T[i + 1]], c = s.P[T[i + 2]], A = ((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2; if (A > 0) up += A; }
  }
  for (const [h, c] of seen) if (seen.get((h % n) * n + Math.floor(h / n)) !== c) return false;   // two ridges may share a line, so count both ways
  const want = shape.reduce((q, L) => q + area2(L), 0); return Math.abs(up - want) < want * 5e-4;
}
// Rounding can defeat the sweep on an awkward outline. So check the result, and if it isn't sound nudge the points by a hair
// and try again; as a last resort make the bevel smaller, or leave it out.
function solid(shape, o) {
  const none = !o.bevel || !(o.bevel.profile === "Chisel" || (o.bevel.size > 0 && PROFILES[o.bevel.profile]));
  if (!none) for (const [n, k] of shape.reduce((q, L) => q + L.length, 0) > 900 ? [[0, 1], [1, 1], [2, 1], [0, 0.5], [0, 0.2]] : [[0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1], [0, 0.5], [1, 0.5], [0, 0.2], [1, 0.2]]) {   // big outlines are slow, so fewer tries
    if (k < 1 && o.bevel.profile === "Chisel") break;
    try { const s = assemble(shape, o, { n, k }); if (sound(s, shape)) { s.limited = k < 1; return s; } } catch (e) { /* next try */ }
  }
  const s = assemble(shape, Object.assign({}, o, { bevel: null }), { n: 0, k: 1 }); s.limited = !none; return s;
}
// a roof piece leans away from its edge, so flatten it along the edge's own direction before filling: long thin pieces stay accurate
function fillFace(f, N) {
  if (f.loops.length === 1 && f.loops[0].length === 3) return f.loops[0].slice();
  const Q = {}; for (const L of f.loops) for (const n of L) Q[n] = [N[n][0] * f.dx + N[n][1] * f.dy, -N[n][0] * f.dy + N[n][1] * f.dx];
  return fill(f.loops, Q);
}
function nudge(shape, seed) { let s = seed * 7919; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647 - 0.5; }; const xs = shape[0].map((p) => p[0]), k = (Math.max(...xs) - Math.min(...xs)) * 2e-5; return shape.map((L) => L.map((p) => [p[0] + r() * k, p[1] + r() * k])); }

// how far in the deepest point of a shape is (half its widest stroke)
function deepest(shape) { for (let k = 0; k < 4; k++) try { return sweep(k ? nudge(shape, k) : shape, [Infinity]).end; } catch (e) { /* try nudged */ } return 0; }

module.exports = { sweep, solid, deepest, fill, area2, inside, PROFILES, PART };
