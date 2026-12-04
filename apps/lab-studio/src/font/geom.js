"use strict";
// Font Remix geometry: glyph outlines as command lists (opentype.js shape: {type:"M"|"L"|"Q"|"C"|"Z", x, y, x1, y1, x2, y2}),
// flattening to polygons, Clipper boolean / offset ops (non-zero fill), and fitting polygons back to cubic curves.
const ClipperLib = require("clipper-lib");
const SCALE = 16;   // Clipper works in integers: font units x 16

// ---------- commands ----------
function mapCommands(cmds, f) {   // f(x, y) -> [x, y]
  return cmds.map((c) => {
    const o = { type: c.type };
    if (c.x !== undefined) { const p = f(c.x, c.y); o.x = p[0]; o.y = p[1]; }
    if (c.x1 !== undefined) { const p = f(c.x1, c.y1); o.x1 = p[0]; o.y1 = p[1]; }
    if (c.x2 !== undefined) { const p = f(c.x2, c.y2); o.x2 = p[0]; o.y2 = p[1]; }
    return o;
  });
}
function bbox(cmds) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of cmds) for (const k of [["x", "y"], ["x1", "y1"], ["x2", "y2"]]) if (c[k[0]] !== undefined) {
    x0 = Math.min(x0, c[k[0]]); x1 = Math.max(x1, c[k[0]]); y0 = Math.min(y0, c[k[1]]); y1 = Math.max(y1, c[k[1]]);
  }
  return x0 === Infinity ? null : { x0, y0, x1, y1 };
}

// bounding box of the drawn curves (control points can sit outside the shape)
function curveBox(cmds) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of flatten(cmds, 0.5)) for (const q of p) { x0 = Math.min(x0, q.X); x1 = Math.max(x1, q.X); y0 = Math.min(y0, q.Y); y1 = Math.max(y1, q.Y); }
  return x0 === Infinity ? bbox(cmds) : { x0: x0 / SCALE, y0: y0 / SCALE, x1: x1 / SCALE, y1: y1 / SCALE };
}

// flatten to polygons of {X, Y} in Clipper units. tol in font units.
function flatten(cmds, tol) {
  tol = tol || 0.5;
  const polys = []; let cur = null, sx = 0, sy = 0, px = 0, py = 0;
  const push = (x, y) => cur.push({ X: Math.round(x * SCALE), Y: Math.round(y * SCALE) });
  const steps = (len) => Math.max(1, Math.min(64, Math.ceil(Math.sqrt(len / tol) * 0.9)));
  for (const c of cmds) {
    if (c.type === "M") { if (cur && cur.length > 2) polys.push(cur); cur = []; sx = px = c.x; sy = py = c.y; push(px, py); }
    else if (c.type === "L") { push(c.x, c.y); px = c.x; py = c.y; }
    else if (c.type === "Q") {
      const n = steps(Math.hypot(c.x1 - px, c.y1 - py) + Math.hypot(c.x - c.x1, c.y - c.y1));
      for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t; push(u * u * px + 2 * u * t * c.x1 + t * t * c.x, u * u * py + 2 * u * t * c.y1 + t * t * c.y); }
      px = c.x; py = c.y;
    } else if (c.type === "C") {
      const n = steps(Math.hypot(c.x1 - px, c.y1 - py) + Math.hypot(c.x2 - c.x1, c.y2 - c.y1) + Math.hypot(c.x - c.x2, c.y - c.y2));
      for (let i = 1; i <= n; i++) {
        const t = i / n, u = 1 - t, a = u * u * u, b = 3 * u * u * t, d = 3 * u * t * t, e = t * t * t;
        push(a * px + b * c.x1 + d * c.x2 + e * c.x, a * py + b * c.y1 + d * c.y2 + e * c.y);
      }
      px = c.x; py = c.y;
    } else if (c.type === "Z") { if (cur && cur.length > 2) polys.push(cur); cur = null; px = sx; py = sy; }
  }
  if (cur && cur.length > 2) polys.push(cur);
  // drop a duplicated closing point
  for (const p of polys) { const a = p[0], b = p[p.length - 1]; if (a.X === b.X && a.Y === b.Y) p.pop(); }
  return polys;
}

// ---------- Clipper ----------
const NZ = ClipperLib.PolyFillType.pftNonZero;
function clip(type, subj, clipPolys) {
  const c = new ClipperLib.Clipper();
  c.AddPaths(subj, ClipperLib.PolyType.ptSubject, true);
  if (clipPolys && clipPolys.length) c.AddPaths(clipPolys, ClipperLib.PolyType.ptClip, true);
  const out = new ClipperLib.Paths();
  c.Execute(type, out, NZ, NZ);
  return out;
}
const union = (a, b) => clip(ClipperLib.ClipType.ctUnion, a, b || []);
const diff = (a, b) => (b && b.length ? clip(ClipperLib.ClipType.ctDifference, a, b) : union(a));
const inter = (a, b) => clip(ClipperLib.ClipType.ctIntersection, a, b);
const JOIN = { round: ClipperLib.JoinType.jtRound, miter: ClipperLib.JoinType.jtMiter, square: ClipperLib.JoinType.jtSquare };
// delta in font units (+ grows the ink, - shrinks it)
function offset(polys, delta, join) {
  if (!delta) return polys;
  const co = new ClipperLib.ClipperOffset(2, 0.4 * SCALE);
  co.AddPaths(union(polys), JOIN[join || "round"], ClipperLib.EndType.etClosedPolygon);
  const out = new ClipperLib.Paths();
  co.Execute(out, delta * SCALE);
  return out;
}
function translate(polys, dx, dy) { return polys.map((p) => p.map((q) => ({ X: q.X + Math.round(dx * SCALE), Y: q.Y + Math.round(dy * SCALE) }))); }
function rect(x0, y0, x1, y1) {
  const s = SCALE; return [{ X: Math.round(x0 * s), Y: Math.round(y0 * s) }, { X: Math.round(x1 * s), Y: Math.round(y0 * s) }, { X: Math.round(x1 * s), Y: Math.round(y1 * s) }, { X: Math.round(x0 * s), Y: Math.round(y1 * s) }];
}
function area(p) { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += (p[j].X + p[i].X) * (p[j].Y - p[i].Y); return a / 2 / SCALE / SCALE; }
function clean(polys, dist) { return ClipperLib.Clipper.CleanPolygons(polys, (dist || 0.3) * SCALE).filter((p) => p.length > 2 && Math.abs(area(p)) > 1); }

// ---------- polygons -> cubic commands ----------
// Schneider curve fitting on runs between corners. tol in font units.
function toCommands(polys, opts) {
  opts = opts || {};
  const tol = opts.tol || 0.75, cornerDeg = opts.cornerDeg || 38, straight = !!opts.straight;
  const cmds = [];
  for (const poly of clean(polys, 0.2)) {
    const pts = poly.map((q) => [q.X / SCALE, q.Y / SCALE]);
    const n = pts.length;
    if (straight) {
      cmds.push({ type: "M", x: rnd(pts[0][0]), y: rnd(pts[0][1]) });
      for (let i = 1; i < n; i++) cmds.push({ type: "L", x: rnd(pts[i][0]), y: rnd(pts[i][1]) });
      cmds.push({ type: "Z" }); continue;
    }
    const corner = cornersOf(pts, cornerDeg);
    let start = corner.indexOf(true);
    const ring = [];   // runs of points between corners (inclusive)
    if (start < 0) {   // smooth closed loop: start at the point furthest left, fit as one run
      start = 0; for (let i = 1; i < n; i++) if (pts[i][0] < pts[start][0]) start = i;
      const run = []; for (let k = 0; k <= n; k++) run.push(pts[(start + k) % n]);
      ring.push({ run, smooth: true });
    } else {
      let run = [pts[start]];
      for (let k = 1; k <= n; k++) {
        const i = (start + k) % n; run.push(pts[i]);
        if (corner[i]) { ring.push({ run }); run = [pts[i]]; }
      }
    }
    cmds.push({ type: "M", x: rnd(ring[0].run[0][0]), y: rnd(ring[0].run[0][1]) });
    for (const r of ring) {
      const segs = fitRun(r.run, tol, r.smooth);
      for (const s of segs) {
        if (s.length === 2) cmds.push({ type: "L", x: rnd(s[1][0]), y: rnd(s[1][1]) });
        else cmds.push({ type: "C", x1: rnd(s[1][0]), y1: rnd(s[1][1]), x2: rnd(s[2][0]), y2: rnd(s[2][1]), x: rnd(s[3][0]), y: rnd(s[3][1]) });
      }
    }
    cmds.push({ type: "Z" });
  }
  return cmds;
}
const rnd = (v) => Math.round(v);

function cornersOf(pts, deg) {
  const n = pts.length, out = new Array(n).fill(false), lim = Math.cos(deg * Math.PI / 180);
  const reach = 6;   // compare directions over a short distance so dense flattening doesn't hide corners
  const dirTo = (i, step) => {
    let j = i, d = 0, dx = 0, dy = 0;
    for (let k = 0; k < n && d < reach; k++) { const a = pts[j], b = pts[(j + step + n) % n]; dx += b[0] - a[0]; dy += b[1] - a[1]; d += Math.hypot(b[0] - a[0], b[1] - a[1]); j = (j + step + n) % n; if (d >= reach) break; }
    const l = Math.hypot(dx, dy) || 1; return [dx / l, dy / l];
  };
  for (let i = 0; i < n; i++) {
    const a = dirTo(i, -1), b = dirTo(i, 1);
    const cos = -(a[0] * b[0] + a[1] * b[1]);    // a points backwards
    const prev = pts[(i - 1 + n) % n], next = pts[(i + 1) % n], p = pts[i];
    const l1 = Math.hypot(p[0] - prev[0], p[1] - prev[1]), l2 = Math.hypot(next[0] - p[0], next[1] - p[1]);
    const local = l1 && l2 ? ((p[0] - prev[0]) * (next[0] - p[0]) + (p[1] - prev[1]) * (next[1] - p[1])) / l1 / l2 : 1;
    if (cos < lim || (local < lim && (l1 > 3 || l2 > 3))) out[i] = true;
  }
  // keep one corner per cluster: the sharpest wins is overkill here; drop neighbours of a corner on tiny steps
  for (let i = 0; i < n; i++) if (out[i] && out[(i + 1) % n]) {
    const a = pts[i], b = pts[(i + 1) % n];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1.5) out[(i + 1) % n] = false;
  }
  return out;
}

// --- Schneider (Graphics Gems 1990) ---
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], add = (a, b) => [a[0] + b[0], a[1] + b[1]], mul = (a, s) => [a[0] * s, a[1] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1], len = (a) => Math.hypot(a[0], a[1]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };
function bez(c, t) { const u = 1 - t; return add(add(mul(c[0], u * u * u), mul(c[1], 3 * u * u * t)), add(mul(c[2], 3 * u * t * t), mul(c[3], t * t * t))); }
function bezD(c, t) { const u = 1 - t; return add(add(mul(sub(c[1], c[0]), 3 * u * u), mul(sub(c[2], c[1]), 6 * u * t)), mul(sub(c[3], c[2]), 3 * t * t)); }
function bezDD(c, t) { return add(mul(add(sub(c[2], mul(c[1], 2)), c[0]), 6 * (1 - t)), mul(add(sub(c[3], mul(c[2], 2)), c[1]), 6 * t)); }

function fitRun(pts, tol, smooth) {
  // dedupe
  const p = [pts[0]];
  for (let i = 1; i < pts.length; i++) if (len(sub(pts[i], p[p.length - 1])) > 0.05) p.push(pts[i]);
  if (p.length < 2) return [];
  if (p.length === 2 || isStraight(p, tol)) return [[p[0], p[p.length - 1]]];
  let t1 = norm(sub(p[Math.min(2, p.length - 1)], p[0])), t2 = norm(sub(p[Math.max(p.length - 3, 0)], p[p.length - 1]));
  if (smooth) { const t = norm(sub(p[1], p[p.length - 2])); t1 = t; t2 = mul(t, -1); }
  const out = [];
  fitCubic(p, 0, p.length - 1, t1, t2, tol * tol, out, 0);
  return out;
}
function isStraight(p, tol) {
  const a = p[0], b = p[p.length - 1], d = sub(b, a), l = len(d);
  if (l < 1e-6) return false;
  for (const q of p) if (Math.abs((q[0] - a[0]) * d[1] - (q[1] - a[1]) * d[0]) / l > tol * 0.6) return false;
  return true;
}
function fitCubic(p, first, last, t1, t2, err2, out, depth) {
  if (last - first === 1) {
    const d = len(sub(p[last], p[first])) / 3;
    out.push([p[first], add(p[first], mul(t1, d)), add(p[last], mul(t2, d)), p[last]]); return;
  }
  let u = chord(p, first, last), c = generate(p, first, last, u, t1, t2);
  let [maxE, split] = maxError(p, first, last, c, u);
  if (maxE < err2) { out.push(simplifyLine(c, Math.sqrt(err2))); return; }
  if (maxE < err2 * 16) {
    for (let i = 0; i < 6; i++) {
      u = reparam(p, first, last, u, c); c = generate(p, first, last, u, t1, t2);
      [maxE, split] = maxError(p, first, last, c, u);
      if (maxE < err2) { out.push(simplifyLine(c, Math.sqrt(err2))); return; }
    }
  }
  if (depth > 24) { out.push(c); return; }
  const tc = norm(sub(p[split - 1], p[split + 1]));
  fitCubic(p, first, split, t1, tc, err2, out, depth + 1);
  fitCubic(p, split, last, mul(tc, -1), t2, err2, out, depth + 1);
}
function simplifyLine(c, tol) {   // a cubic whose handles sit on the chord is just a line
  const d = sub(c[3], c[0]), l = len(d);
  if (l < 1e-6) return c;
  const off = (q) => Math.abs((q[0] - c[0][0]) * d[1] - (q[1] - c[0][1]) * d[0]) / l;
  return off(c[1]) < tol * 0.3 && off(c[2]) < tol * 0.3 ? [c[0], c[3]] : c;
}
function chord(p, first, last) {
  const u = [0];
  for (let i = first + 1; i <= last; i++) u.push(u[u.length - 1] + len(sub(p[i], p[i - 1])));
  const tot = u[u.length - 1] || 1; return u.map((v) => v / tot);
}
function generate(p, first, last, u, t1, t2) {
  const A = u.map((t) => [mul(t1, 3 * t * (1 - t) * (1 - t)), mul(t2, 3 * t * t * (1 - t))]);
  let C00 = 0, C01 = 0, C11 = 0, X0 = 0, X1 = 0;
  const p0 = p[first], p3 = p[last];
  for (let i = 0; i < u.length; i++) {
    const t = u[i], u1 = 1 - t;
    C00 += dot(A[i][0], A[i][0]); C01 += dot(A[i][0], A[i][1]); C11 += dot(A[i][1], A[i][1]);
    const tmp = sub(p[first + i], add(mul(p0, u1 * u1 * u1 + 3 * t * u1 * u1), mul(p3, 3 * t * t * u1 + t * t * t)));
    X0 += dot(A[i][0], tmp); X1 += dot(A[i][1], tmp);
  }
  const det = C00 * C11 - C01 * C01;
  let a1 = det ? (X0 * C11 - X1 * C01) / det : 0, a2 = det ? (C00 * X1 - C01 * X0) / det : 0;
  const seg = len(sub(p3, p0)), eps = 1e-6 * seg;
  if (a1 < eps || a2 < eps || a1 > seg * 3 || a2 > seg * 3) { a1 = a2 = seg / 3; }
  return [p0, add(p0, mul(t1, a1)), add(p3, mul(t2, a2)), p3];
}
function reparam(p, first, last, u, c) {
  return u.map((t, i) => {
    const q = bez(c, t), d1 = bezD(c, t), d2 = bezDD(c, t), diffv = sub(q, p[first + i]);
    const num = dot(diffv, d1), den = dot(d1, d1) + dot(diffv, d2);
    const nt = den ? t - num / den : t; return Math.min(1, Math.max(0, nt));
  });
}
function maxError(p, first, last, c, u) {
  let maxE = 0, split = Math.floor((first + last) / 2);
  for (let i = 1; i < u.length - 1; i++) {
    const d = sub(bez(c, u[i]), p[first + i]), e = dot(d, d);
    if (e >= maxE) { maxE = e; split = first + i; }
  }
  return [maxE, Math.min(Math.max(split, first + 1), last - 1)];
}

// ---------- cubic -> quadratic (for TrueType glyf) ----------
function toQuadratic(cmds, tol) {
  tol = tol || 0.5;
  const out = []; let px = 0, py = 0, sx = 0, sy = 0;
  for (const c of cmds) {
    if (c.type === "C") {
      const p0 = [px, py], c1 = [c.x1, c.y1], c2 = [c.x2, c.y2], p3 = [c.x, c.y];
      const dd = len(add(sub(p3, mul(c2, 3)), sub(mul(c1, 3), p0)));   // |p3 - 3c2 + 3c1 - p0|
      const k = Math.max(1, Math.min(16, Math.ceil(Math.cbrt(dd * Math.sqrt(3) / 36 / tol))));
      for (let i = 0; i < k; i++) {
        const s = splitCubic([p0, c1, c2, p3], i / k, (i + 1) / k);
        const q = mul(sub(add(mul(add(s[1], s[2]), 3), [0, 0]), add(s[0], s[3])), 0.25);
        out.push({ type: "Q", x1: q[0], y1: q[1], x: s[3][0], y: s[3][1] });
      }
      px = c.x; py = c.y;
    } else {
      out.push(c);
      if (c.type === "M") { sx = px = c.x; sy = py = c.y; } else if (c.type === "Z") { px = sx; py = sy; } else { px = c.x; py = c.y; }
    }
  }
  return out;
}
function splitCubic(c, t0, t1) {   // sub-curve between t0 and t1
  const a = bez(c, t0), d = bez(c, t1), s = t1 - t0;
  const da = mul(bezD(c, t0), s / 3), dd = mul(bezD(c, t1), s / 3);
  return [a, add(a, da), sub(d, dd), d];
}

module.exports = { SCALE, mapCommands, bbox, curveBox, flatten, union, diff, inter, offset, translate, rect, area, clean, toCommands, toQuadratic };
