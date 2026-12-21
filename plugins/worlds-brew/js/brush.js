"use strict";
// Pixel Scape brush picker: finds the point of a model under the cursor and everything inside a round brush.
// Shared by sculpting (sculpt.js) and texture painting. Plain JavaScript, no Three.js; works in the model's own space.
//
//   const P = createPicker(mesh);                  // mesh = { v: Float32Array xyz, f: Uint32Array of triangles }, as in models.js
//   const h = P.hit([ox, oy, oz], [dx, dy, dz]);   // { t, tri, bary: [a, b, c], point, normal } or null (dir can have any length; t counts in it)
//   P.trisNear(h.point, 0.1);                      // Int32Array of every triangle that touches the ball
//   P.pointsNear(h.point, 0.1);                    // Int32Array of every used point inside the ball
//   P.nearest(point);                              // the closest place on the surface: { tri, bary, point, dist }
//   P.refit(tris);                                 // after points moved: the triangles they belong to (nothing = all)
//   falloff(distance / radius, hardness);          // 1 at the centre, 0 at the edge
//   const S = createStroke(P, { radius, spacing }, (dab) => { ... });  S.move({ origin, dir, pressure });

const LEAF = 6;

// 1 at the centre (d = 0), 0 at the edge (d = 1) with no visible rim; hardness 0 = soft all the way, 1 = a solid disc
function falloff(d, hardness) {
  if (d >= 1) return 0;
  const h = hardness == null ? 0 : hardness; if (d <= h) return 1;
  const x = (d - h) / (1 - h), k = 1 - x * x; return k * k;
}

// closest point on a triangle to p, as weights of its corners -> out[0..2] = weights, out[3] = squared distance
function closest(v, a, b, c, px, py, pz, out) {
  const ax = v[a], ay = v[a + 1], az = v[a + 2], abx = v[b] - ax, aby = v[b + 1] - ay, abz = v[b + 2] - az, acx = v[c] - ax, acy = v[c + 1] - ay, acz = v[c + 2] - az;
  const apx = px - ax, apy = py - ay, apz = pz - az, d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  let s = 0, t = 0;   // point = a + s ab + t ac
  if (!(d1 <= 0 && d2 <= 0)) {
    const bb = abx * abx + aby * aby + abz * abz, cc = acx * acx + acy * acy + acz * acz, bc = abx * acx + aby * acy + abz * acz;
    const d3 = d1 - bb, d4 = d2 - bc, d5 = d1 - bc, d6 = d2 - cc;
    if (d3 >= 0 && d4 <= d3) s = 1;
    else if (d6 >= 0 && d5 <= d6) t = 1;
    else {
      const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
      if (vc <= 0 && d1 >= 0 && d3 <= 0) s = d1 / (d1 - d3 || 1);
      else if (vb <= 0 && d2 >= 0 && d6 <= 0) t = d2 / (d2 - d6 || 1);
      else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { t = (d4 - d3) / ((d4 - d3) + (d5 - d6) || 1); s = 1 - t; }
      else { const k = 1 / (va + vb + vc || 1); s = vb * k; t = vc * k; }
    }
  }
  const x = apx - s * abx - t * acx, y = apy - s * aby - t * acy, z = apz - s * abz - t * acz;
  out[0] = 1 - s - t; out[1] = s; out[2] = t; out[3] = x * x + y * y + z * z; return out[3];
}

function createPicker(mesh) {
  const v = mesh.v, f = mesh.f, nt = f.length / 3 | 0, np = v.length / 3 | 0, order = new Int32Array(nt), leafOf = new Int32Array(nt);
  // node i: box B[6i..] (min xyz, max xyz); kid[i] = first of its two children, or -1 for a leaf holding order[from[i] .. from[i] + num[i]]
  const cap = Math.max(1, nt * 2), B = new Float32Array(cap * 6), kid = new Int32Array(cap).fill(-1), up = new Int32Array(cap).fill(-1), from = new Int32Array(cap), num = new Int32Array(cap);
  let nodes = 1;
  const C = new Float32Array(nt * 3);
  for (let t = 0; t < nt; t++) { order[t] = t; const a = f[t * 3] * 3, b = f[t * 3 + 1] * 3, c = f[t * 3 + 2] * 3; for (let k = 0; k < 3; k++) C[t * 3 + k] = (v[a + k] + v[b + k] + v[c + k]) / 3; }
  function boxLeaf(i) {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let j = from[i], e = j + num[i]; j < e; j++) for (let q = order[j] * 3, g = q + 3; q < g; q++) {
      const p = f[q] * 3, x = v[p], y = v[p + 1], z = v[p + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    const o = i * 6; B[o] = x0; B[o + 1] = y0; B[o + 2] = z0; B[o + 3] = x1; B[o + 4] = y1; B[o + 5] = z1;
  }
  function boxNode(i) { const o = i * 6, l = kid[i] * 6, r = l + 6; for (let k = 0; k < 3; k++) { B[o + k] = Math.min(B[l + k], B[r + k]); B[o + 3 + k] = Math.max(B[l + 3 + k], B[r + 3 + k]); } }
  const fit = (i) => (kid[i] < 0 ? boxLeaf(i) : boxNode(i));
  // build: split at the middle of the longest side of the centres' box
  num[0] = nt;
  for (const todo = [0]; todo.length;) {
    const i = todo.pop(), s = from[i], e = s + num[i];
    if (num[i] > LEAF) {
      const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
      for (let j = s; j < e; j++) for (let k = 0, q = order[j] * 3; k < 3; k++) { const x = C[q + k]; if (x < mn[k]) mn[k] = x; if (x > mx[k]) mx[k] = x; }
      let ax = 0; for (let k = 1; k < 3; k++) if (mx[k] - mn[k] > mx[ax] - mn[ax]) ax = k;
      const mid = (mn[ax] + mx[ax]) / 2; let a = s, b = e - 1;
      while (a <= b) { if (C[order[a] * 3 + ax] < mid) a++; else { const w = order[a]; order[a] = order[b]; order[b--] = w; } }
      if (a === s || a === e) a = (s + e) >> 1;   // all centres in one place
      const l = nodes; nodes += 2; kid[i] = l; up[l] = up[l + 1] = i; from[l] = s; num[l] = a - s; from[l + 1] = a; num[l + 1] = e - a; todo.push(l, l + 1);
    } else for (let j = s; j < e; j++) leafOf[order[j]] = i;
  }
  const stamp = new Uint32Array(nodes); let now = 0;
  function refit(tris) {   // children always come after their parent, so going backwards does them first
    if (!tris || tris.length > nt / 6) { for (let i = nodes - 1; i >= 0; i--) fit(i); return; }
    now++; const list = [];
    for (let j = 0; j < tris.length; j++) for (let i = leafOf[tris[j]]; i >= 0 && stamp[i] !== now; i = up[i]) { stamp[i] = now; list.push(i); }
    const L = Int32Array.from(list).sort(); for (let j = L.length - 1; j >= 0; j--) fit(L[j]);
  }
  if (nt) refit();

  const stack = new Int32Array(256), cw = [0, 0, 0, 0];
  const faceNormal = (t) => { const a = f[t * 3] * 3, b = f[t * 3 + 1] * 3, c = f[t * 3 + 2] * 3, ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
    const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
  const at = (t, w) => [0, 1, 2].map((k) => v[f[t * 3] * 3 + k] * w[0] + v[f[t * 3 + 1] * 3 + k] * w[1] + v[f[t * 3 + 2] * 3 + k] * w[2]);

  // the nearest triangle along a ray, seen from either side
  function hit(o, d) {
    if (!nt) return null;
    const ox = o[0], oy = o[1], oz = o[2], dx = d[0], dy = d[1], dz = d[2], ix = 1 / dx, iy = 1 / dy, iz = 1 / dz; let best = Infinity, tri = -1, bu = 0, bw = 0, n = 0;
    const enter = (i) => {   // distance at which the ray enters the box, Infinity when it misses
      const q = i * 6; let lo = 0, hi = best;
      for (let k = 0; k < 3; k++) {
        const ok = k === 0 ? ox : k === 1 ? oy : oz, dk = k === 0 ? dx : k === 1 ? dy : dz, inv = k === 0 ? ix : k === 1 ? iy : iz;
        if (dk === 0) { if (ok < B[q + k] || ok > B[q + 3 + k]) return Infinity; continue; }
        let a = (B[q + k] - ok) * inv, b = (B[q + 3 + k] - ok) * inv; if (a > b) { const w = a; a = b; b = w; }
        if (a > lo) lo = a; if (b < hi) hi = b; if (lo > hi * (1 + 1e-6) + 1e-12) return Infinity;
      }
      return lo;
    };
    if (enter(0) < Infinity) stack[n++] = 0;
    while (n) {
      const i = stack[--n];
      if (kid[i] >= 0) { const l = kid[i], a = enter(l), b = enter(l + 1); if (a <= b) { if (b < Infinity) stack[n++] = l + 1; if (a < Infinity) stack[n++] = l; } else { if (a < Infinity) stack[n++] = l; stack[n++] = l + 1; } continue; }
      for (let j = from[i], e = j + num[i]; j < e; j++) {
        const t = order[j], a = f[t * 3] * 3, b = f[t * 3 + 1] * 3, c = f[t * 3 + 2] * 3, ax = v[a], ay = v[a + 1], az = v[a + 2];
        const ex = v[b] - ax, ey = v[b + 1] - ay, ez = v[b + 2] - az, gx = v[c] - ax, gy = v[c + 1] - ay, gz = v[c + 2] - az;
        const px = dy * gz - dz * gy, py = dz * gx - dx * gz, pz = dx * gy - dy * gx, det = ex * px + ey * py + ez * pz; if (det === 0) continue;
        const k = 1 / det, sx = ox - ax, sy = oy - ay, sz = oz - az, u = (sx * px + sy * py + sz * pz) * k; if (u < -1e-7 || u > 1 + 1e-7) continue;
        const qx = sy * ez - sz * ey, qy = sz * ex - sx * ez, qz = sx * ey - sy * ex, w = (dx * qx + dy * qy + dz * qz) * k; if (w < -1e-7 || u + w > 1 + 1e-7) continue;
        const s = (gx * qx + gy * qy + gz * qz) * k; if (s >= 0 && s < best) { best = s; tri = t; bu = u; bw = w; }
      }
    }
    if (tri < 0) return null;
    return { t: best, tri, bary: [1 - bu - bw, bu, bw], point: [ox + dx * best, oy + dy * best, oz + dz * best], normal: faceNormal(tri) };
  }
  const boxD2 = (i, x, y, z) => { const q = i * 6, a = Math.max(B[q] - x, 0, x - B[q + 3]), b = Math.max(B[q + 1] - y, 0, y - B[q + 4]), c = Math.max(B[q + 2] - z, 0, z - B[q + 5]); return a * a + b * b + c * c; };
  function leaves(p, r, fn) {
    if (!nt) return;
    const r2 = r * r; let n = 0; if (boxD2(0, p[0], p[1], p[2]) <= r2) stack[n++] = 0;
    while (n) { const i = stack[--n]; if (kid[i] < 0) { fn(i); continue; } const l = kid[i]; if (boxD2(l, p[0], p[1], p[2]) <= r2) stack[n++] = l; if (boxD2(l + 1, p[0], p[1], p[2]) <= r2) stack[n++] = l + 1; }
  }
  function trisNear(p, r) {
    const out = [], r2 = r * r;
    leaves(p, r, (i) => { for (let j = from[i], e = j + num[i]; j < e; j++) { const t = order[j]; if (closest(v, f[t * 3] * 3, f[t * 3 + 1] * 3, f[t * 3 + 2] * 3, p[0], p[1], p[2], cw) <= r2) out.push(t); } });
    return Int32Array.from(out);
  }
  let seen = null, seenAt = 0;
  function pointsNear(p, r) {
    if (!seen) seen = new Uint32Array(np);
    seenAt++; const out = [], r2 = r * r, px = p[0], py = p[1], pz = p[2];
    leaves(p, r, (i) => { for (let j = from[i], e = j + num[i]; j < e; j++) for (let q = order[j] * 3, g = q + 3; q < g; q++) {
      const a = f[q]; if (seen[a] === seenAt) continue; seen[a] = seenAt; const x = v[a * 3] - px, y = v[a * 3 + 1] - py, z = v[a * 3 + 2] - pz; if (x * x + y * y + z * z <= r2) out.push(a); } });
    return Int32Array.from(out);
  }
  function nearest(p, max) {
    if (!nt) return null;
    let best = max == null ? Infinity : max * max * (1 + 1e-9), tri = -1, w = null, n = 0; const x = p[0], y = p[1], z = p[2]; if (boxD2(0, x, y, z) <= best) stack[n++] = 0;
    while (n) {
      const i = stack[--n]; if (boxD2(i, x, y, z) > best) continue;
      if (kid[i] >= 0) { const l = kid[i], a = boxD2(l, x, y, z), b = boxD2(l + 1, x, y, z); if (a <= b) { stack[n++] = l + 1; stack[n++] = l; } else { stack[n++] = l; stack[n++] = l + 1; } continue; }
      for (let j = from[i], e = j + num[i]; j < e; j++) { const t = order[j], d = closest(v, f[t * 3] * 3, f[t * 3 + 1] * 3, f[t * 3 + 2] * 3, x, y, z, cw); if (d < best || (tri < 0 && d <= best)) { best = d; tri = t; w = [cw[0], cw[1], cw[2]]; } }
    }
    return tri < 0 ? null : { tri, bary: w, point: at(tri, w), dist: Math.sqrt(best) };
  }
  return { mesh, tris: nt, hit, nearest, trisNear, pointsNear, refit, normal: faceNormal };
}

// Pointer samples -> evenly spaced dabs along the surface. The path between two samples is walked as rays, so a fast stroke still
// follows the shape, never cuts through the air between two parts, and sees the surface as the last dab left it.
//   opt: { radius, spacing } spacing = part of the radius between dabs (0.25); both can be changed between moves
//   onDab({ tri, bary, point, normal, t, pressure, ray: { origin, dir }, first })
function createStroke(picker, opt, onDab) {
  let last = null, pt = null, gone = 0, count = 0;
  const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  const press = (s) => (s.pressure == null ? 1 : Math.max(0, Math.min(1, s.pressure)));
  function dab(h, ray, p) { onDab(Object.assign(h, { ray, pressure: p, first: count === 0 })); count++; gone = 0; }
  return {
    get dabs() { return count; },
    move(s) {   // s = { origin, dir, pressure }; returns how many dabs it made
      const was = count, ray = { origin: s.origin.slice(), dir: s.dir.slice() }, p = press(s), step = Math.max(1e-6, (opt.radius || 0.1) * (opt.spacing || 0.25)), end = picker.hit(ray.origin, ray.dir);
      if (!last) { if (end) { dab(end, ray, p); pt = end.point; } last = { ray, p }; return count - was; }
      const a = pt || end && end.point; let n = 1;
      if (a && end) n = Math.ceil(Math.hypot(end.point[0] - a[0], end.point[1] - a[1], end.point[2] - a[2]) / step * 4); else n = 24;
      n = Math.max(1, Math.min(400, n));
      for (let i = 1; i <= n; i++) {
        const k = i / n, r = { origin: mix(last.ray.origin, ray.origin, k), dir: mix(last.ray.dir, ray.dir, k) }, h = picker.hit(r.origin, r.dir);
        if (!h) { pt = null; continue; }
        const d = pt ? Math.hypot(h.point[0] - pt[0], h.point[1] - pt[1], h.point[2] - pt[2]) : Infinity; pt = h.point; gone += d;
        if (gone >= step * (1 - 1e-6)) dab(h, r, last.p + (p - last.p) * k);
      }
      last = { ray, p }; return count - was;
    }
  };
}

module.exports = { createPicker, createStroke, falloff, closest };
