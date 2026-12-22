"use strict";
// Pixel Scape physics: the shapes that simulations work on (host-free, no Three.js).
//   place(o)          an object's position, turn and size as plain numbers, matching the live view (turn order Y, X, Z)
//   soup(o)           its surface as polygons in metres around its own centre, with normals and texture coordinates
//   solid(o)          how far any world point is from its surface and which way is out: what cloth, smoke and water bump into
//   toMesh(corners)   triangles back to an ordinary scene model, for Make permanent and for exports
const S = require("./scene.js"), M = require("./models.js");
const { clamp, hash2 } = require("./noise.js");

// ---- small maths
function rng(seed) { let s = (Math.imul(seed | 0, 2654435761) ^ 0x9E3779B9) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const D2R = Math.PI / 180;
function quatOf(o) { // turn order Y, X, Z, as the live view's nodes use
  const a = (o.rx || 0) * D2R / 2, b = (o.ry || 0) * D2R / 2, c = (o.rz || 0) * D2R / 2, c1 = Math.cos(a), c2 = Math.cos(b), c3 = Math.cos(c), s1 = Math.sin(a), s2 = Math.sin(b), s3 = Math.sin(c);
  return [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 - s1 * s2 * c3, c1 * c2 * c3 + s1 * s2 * s3];
}
function qrot(q, x, y, z, out) { // turn a vector by a quaternion
  const [a, b, c, w] = q, tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x); out = out || [0, 0, 0];
  out[0] = x + w * tx + b * tz - c * ty; out[1] = y + w * ty + c * tx - a * tz; out[2] = z + w * tz + a * ty - b * tx; return out;
}
function quatTurn(q) { // back to degrees, for the same turn order
  const [x, y, z, w] = q, m = clamp(2 * (y * z - w * x), -1, 1), rx = Math.asin(-m); let ry, rz;
  if (Math.abs(m) < 0.999999) { ry = Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y)); rz = Math.atan2(2 * (x * y + w * z), 1 - 2 * (x * x + z * z)); } else { ry = Math.atan2(-2 * (x * z - w * y), 1 - 2 * (y * y + z * z)); rz = 0; }
  return { rx: rx / D2R, ry: ry / D2R, rz: rz / D2R };
}
const qinv = (q) => [-q[0], -q[1], -q[2], q[3]];
const qmul = (p, q) => [p[3] * q[0] + p[0] * q[3] + p[1] * q[2] - p[2] * q[1], p[3] * q[1] - p[0] * q[2] + p[1] * q[3] + p[2] * q[0], p[3] * q[2] + p[0] * q[1] - p[1] * q[0] + p[2] * q[3], p[3] * q[3] - p[0] * q[0] - p[1] * q[1] - p[2] * q[2]];
function nlerp(a, ai, b, bi, k, out) { let d = 0; for (let i = 0; i < 4; i++) d += a[ai + i] * b[bi + i]; const s = d < 0 ? -1 : 1; let l = 0; for (let i = 0; i < 4; i++) { out[i] = a[ai + i] * (1 - k) + b[bi + i] * k * s; l += out[i] * out[i]; } l = Math.sqrt(l) || 1; for (let i = 0; i < 4; i++) out[i] /= l; return out; }
function place(o) { return { x: o.x, y: o.y, z: o.z, q: quatOf(o), sx: o.s * (o.sx || 1), sy: o.s * (o.sy || 1), sz: o.s * (o.sz || 1) }; }
// everything about an object that changes the way things bump into it
function shapeKey(o) {
  const a = [o.type, o.x, o.y, o.z, o.s, o.sx, o.sy, o.sz, o.rx || 0, o.ry, o.rz || 0];
  if (o.type === "mesh") a.push(o.mesh.id, o.disp); if (o.type === "terrain") a.push(o.h, S.heightmap(o).key, o.sculptV, o.detail, o.weather); return a.join(",");
}

// ---- surfaces. A polygon is { p: [corner...], c: colour or null, tag }; a corner is [x y z, nx ny nz, u v, model u v]
function grid(nu, nv, at, flip) { // a sheet of quads from at(u, v) -> [pos, normal]
  const out = [], C = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const [p, n] = at(i / nu, j / nv); C.push([p[0], p[1], p[2], n[0], n[1], n[2], i / nu, 1 - j / nv, 0, 0]); }
  const id = (i, j) => C[j * (nu + 1) + i];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = id(i, j), b = id(i, j + 1), c = id(i + 1, j + 1), d = id(i + 1, j); for (const t of [[a, b, c], [a, c, d]]) { if (flip) t.reverse(); if (!thin(t)) out.push(t); } }
  return out;
}
function thin(t) { const [a, b, c] = t, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) < 1e-12; }
const TAU = Math.PI * 2, snap = (v) => (Math.abs(v) < 1e-12 ? 0 : v);
// the seam of a round shape must meet itself exactly, so the last column reuses the first one's angle
const ang = (u) => { const a = (u === 1 ? 0 : u) * TAU; return [snap(Math.cos(a)), snap(Math.sin(a))]; };
function unitPolys(type, fine) {
  const k = fine || 1, seg = Math.round(48 * k);
  if (type === "sphere") return grid(Math.round(40 * k), Math.round(24 * k), (u, v) => { const [c, s] = ang(u), r = v === 0 || v === 1 ? 0 : Math.sin(v * Math.PI), y = v === 0 ? 1 : v === 1 ? -1 : Math.cos(v * Math.PI), p = [-c * r, y, s * r]; return [p, p]; });
  if (type === "torus") return grid(Math.round(64 * k), Math.round(24 * k), (u, v) => { const [c, s] = ang(u), [d, t] = ang(v), r = 0.72 + 0.28 * d; return [[c * r, 0.28 * t, s * r], [c * d, t, s * d]]; });
  if (type === "cylinder" || type === "cone") {
    const top = type === "cone" ? 0 : 1, l = Math.hypot(2, 1 - top), ny = (1 - top) / l, nr = 2 / l;
    const out = grid(seg, Math.max(1, Math.round(k > 1 ? 8 * k : 1)), (u, v) => { const [c, s] = ang(u), r = top + (1 - top) * v; return [[s * r, 1 - 2 * v, c * r], [s * nr, ny, c * nr]]; });
    const rings = k > 1 ? Math.round(5 * k) : 1;
    for (const side of top ? [1, -1] : [-1]) out.push(...grid(seg, rings, (u, v) => { const [c, s] = ang(u); return [[s * v, side, c * v], [0, side, 0]]; }, side < 0));
    return out;
  }
  const n = k > 1 ? Math.round(10 * k) : 1, out = [];   // cube: six flat faces
  for (const [ax, sg] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) out.push(...grid(n, n, (u, v) => { const a = 2 * u - 1, b = 1 - 2 * v; return ax === 0 ? [[sg, b, -a * sg], [sg, 0, 0]] : ax === 1 ? [[a, sg, -b * sg], [0, sg, 0]] : [[a * sg, b, sg], [0, 0, sg]]; }));
  return out;
}
function meshPolys(o) {
  const mv = M.meshVerts(o), m = o.mesh, v = mv.v, f = m.f, tc = o.vc !== false ? m.tc : null, out = [];
  let vol = 0; for (let t = 0; t < f.length; t += 3) { const a = f[t] * 3, b = f[t + 1] * 3, c = f[t + 2] * 3; vol += v[a] * (v[b + 1] * v[c + 2] - v[b + 2] * v[c + 1]) + v[a + 1] * (v[b + 2] * v[c] - v[b] * v[c + 2]) + v[a + 2] * (v[b] * v[c + 1] - v[b + 1] * v[c]); }
  for (let t = 0; t < f.length; t += 3) {
    const id = [f[t] * 3, f[t + 1] * 3, f[t + 2] * 3], [a, b, c] = id, ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
    let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const l = Math.hypot(nx, ny, nz); if (l < 1e-14) continue; nx /= l; ny /= l; nz /= l;
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz), sg = vol < 0 ? -1 : 1;
    const t3 = id.map((i, j) => { const x = v[i], y = v[i + 1], z = v[i + 2], uv = ax >= ay && ax >= az ? [z, y] : ay >= az ? [x, z] : [x, y], q = (t + j) * 2;   // the live view's box-projected coordinates
      return [x, y, z, sg * (o.smooth ? mv.n[i] : nx), sg * (o.smooth ? mv.n[i + 1] : ny), sg * (o.smooth ? mv.n[i + 2] : nz), uv[0] * 0.5, uv[1] * 0.5, m.uv ? m.uv[q] : 0, m.uv ? m.uv[q + 1] : 0]; });
    if (vol < 0) t3.reverse();   // inside-out models are turned the right way round
    t3.c = tc ? [tc[t], tc[t + 1], tc[t + 2]] : null; out.push(t3);
  }
  return out;
}
// an object's surface in metres, not yet turned or moved. fine > 1 splits the built-in shapes further (soft bodies need it)
function soup(o, fine) {
  const P = place(o), raw = o.type === "mesh" ? meshPolys(o) : unitPolys(o.type, fine), kx = 1 / P.sx, ky = 1 / P.sy, kz = 1 / P.sz;
  return raw.map((t) => ({ c: t.c || null, tag: -1, p: t.map((a) => { const nx = a[3] * kx, ny = a[4] * ky, nz = a[5] * kz, l = Math.hypot(nx, ny, nz) || 1; return [a[0] * P.sx, a[1] * P.sy, a[2] * P.sz, nx / l, ny / l, nz / l, a[6], a[7], a[8], a[9]]; }) }));
}
const canSim = (o) => o && ["sphere", "cube", "cylinder", "cone", "torus", "mesh"].includes(o.type);

// ---- how far a point is from a model: a grid of signed distances, worked out once per model (in its own -1..1 box)
const fields = new WeakMap(), FN = 44, FS = 1.12;
function triDist2(px, py, pz, a, b, c, v) { // squared distance from a point to a triangle
  const ax = v[a], ay = v[a + 1], az = v[a + 2], abx = v[b] - ax, aby = v[b + 1] - ay, abz = v[b + 2] - az, acx = v[c] - ax, acy = v[c + 1] - ay, acz = v[c + 2] - az, apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz, bb = abx * abx + aby * aby + abz * abz, cc = acx * acx + acy * acy + acz * acz, bc = abx * acx + aby * acy + abz * acz, det = bb * cc - bc * bc;
  const at = (s, t) => { const x = apx - s * abx - t * acx, y = apy - s * aby - t * acy, z = apz - s * abz - t * acz; return x * x + y * y + z * z; };
  if (det > 1e-20) { const s = (d1 * cc - d2 * bc) / det, t = (d2 * bb - d1 * bc) / det; if (s >= 0 && t >= 0 && s + t <= 1) return at(s, t); }
  const s0 = bb > 0 ? clamp(d1 / bb, 0, 1) : 0, t0 = cc > 0 ? clamp(d2 / cc, 0, 1) : 0, ee = bb + cc - 2 * bc, w = ee > 0 ? clamp((d2 - d1 + bb - bc) / ee, 0, 1) : 0;
  return Math.min(at(s0, 0), at(0, t0), at(1 - w, w));
}
function meshField(o) {
  const mv = M.meshVerts(o), v = mv.v; if (fields.has(mv)) return fields.get(mv);
  const f = o.mesh.f, N = FN, h = 2 * FS / (N - 1), D = new Float32Array(N * N * N).fill(1e9), T = new Int32Array(N * N * N).fill(-1), at = (i) => -FS + i * h, cell = (x) => (x + FS) / h, cl = (i) => clamp(i, 0, N - 1);
  for (let t = 0; t < f.length; t += 3) {
    const a = f[t] * 3, b = f[t + 1] * 3, c = f[t + 2] * 3, lo = [0, 0, 0], hi = [0, 0, 0];
    for (let k = 0; k < 3; k++) { lo[k] = cl(Math.floor(cell(Math.min(v[a + k], v[b + k], v[c + k]))) - 1); hi[k] = cl(Math.ceil(cell(Math.max(v[a + k], v[b + k], v[c + k]))) + 1); }
    for (let z = lo[2]; z <= hi[2]; z++) for (let y = lo[1]; y <= hi[1]; y++) for (let x = lo[0]; x <= hi[0]; x++) { const q = (z * N + y) * N + x, d = triDist2(at(x), at(y), at(z), a, b, c, v); if (d < D[q]) { D[q] = d; T[q] = t; } }
  }
  // hand the nearest triangle on to the neighbours, sweeping both ways, until the whole box is filled
  for (let r = 0; r < 4; r++) { const up = r % 2 === 0;
    for (let e = 0; e < N * N * N; e++) { const q = up ? e : N * N * N - 1 - e, x = q % N, y = Math.floor(q / N) % N, z = Math.floor(q / N / N), s = up ? -1 : 1;
      for (let k = 1; k < 8; k++) { const i = x + (k & 1 ? s : 0), j = y + (k & 2 ? s : 0), l = z + (k & 4 ? s : 0); if (i < 0 || j < 0 || l < 0 || i >= N || j >= N || l >= N) continue; const t = T[(l * N + j) * N + i]; if (t < 0 || t === T[q]) continue;
        const d = triDist2(at(x), at(y), at(z), f[t] * 3, f[t + 1] * 3, f[t + 2] * 3, v); if (d < D[q]) { D[q] = d; T[q] = t; } } } }
  // inside or outside: count surface crossings along x, y and z, and go with the majority (small holes then do no harm)
  const vote = new Uint8Array(N * N * N), eps = [1.7e-5, 2.3e-5];
  for (let ax = 0; ax < 3; ax++) {
    const u = (ax + 1) % 3, w = (ax + 2) % 3, flip = new Uint8Array(N * N * (N + 1)), st = [1, N, N * N];
    for (let t = 0; t < f.length; t += 3) {
      const a = f[t] * 3, b = f[t + 1] * 3, c = f[t + 2] * 3, u0 = v[a + u], w0 = v[a + w], e1 = v[b + u] - u0, e2 = v[b + w] - w0, g1 = v[c + u] - u0, g2 = v[c + w] - w0, det = e1 * g2 - e2 * g1; if (Math.abs(det) < 1e-16) continue;
      const i0 = Math.max(0, Math.floor(cell(Math.min(u0, v[b + u], v[c + u])))), i1 = Math.min(N - 1, Math.ceil(cell(Math.max(u0, v[b + u], v[c + u])))), j0 = Math.max(0, Math.floor(cell(Math.min(w0, v[b + w], v[c + w])))), j1 = Math.min(N - 1, Math.ceil(cell(Math.max(w0, v[b + w], v[c + w]))));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const pu = at(i) + eps[0] - u0, pw = at(j) + eps[1] - w0, s = (pu * g2 - pw * g1) / det, r = (e1 * pw - e2 * pu) / det; if (s < 0 || r < 0 || s + r > 1) continue;
        const x = v[a + ax] + s * (v[b + ax] - v[a + ax]) + r * (v[c + ax] - v[a + ax]); flip[(j * N + i) * (N + 1) + clamp(Math.ceil(cell(x)), 0, N)] ^= 1; }
    }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let s = 0; for (let x = 0; x < N; x++) { s ^= flip[(j * N + i) * (N + 1) + x]; if (s) vote[x * st[ax] + i * st[u] + j * st[w]]++; } }
  }
  for (let q = 0; q < D.length; q++) D[q] = Math.sqrt(D[q]) * (vote[q] >= 2 ? -1 : 1);
  const F = (x, y, z) => { const ox = Math.max(0, Math.abs(x) - FS), oy = Math.max(0, Math.abs(y) - FS), oz = Math.max(0, Math.abs(z) - FS), X = clamp(cell(x), 0, N - 1.001), Y = clamp(cell(y), 0, N - 1.001), Z = clamp(cell(z), 0, N - 1.001);
    const i = X | 0, j = Y | 0, k = Z | 0, a = X - i, b = Y - j, c = Z - k, q = (k * N + j) * N + i, N2 = N * N, m = (p) => (D[p] * (1 - a) + D[p + 1] * a) * (1 - b) + (D[p + N] * (1 - a) + D[p + N + 1] * a) * b;
    return m(q) * (1 - c) + m(q + N2) * c + Math.hypot(ox, oy, oz); };
  fields.set(mv, F); return F;
}

// signed distance of a built-in shape in metres (p = point relative to the centre, not turned)
function shapeDist(o) {
  const P = place(o), { sx, sy, sz } = P, mn = Math.min(sx, sy, sz);
  if (o.type === "cube") return (x, y, z) => { const a = Math.abs(x) - sx, b = Math.abs(y) - sy, c = Math.abs(z) - sz; return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0); };
  if (o.type === "sphere") return sx === sy && sy === sz ? (x, y, z) => Math.hypot(x, y, z) - sx : (x, y, z) => { const a = x / sx, b = y / sy, c = z / sz, k0 = Math.hypot(a, b, c), k1 = Math.hypot(a / sx, b / sy, c / sz); return k1 > 1e-9 ? k0 * (k0 - 1) / k1 : -mn; };
  let u;   // the rest are measured on the unit shape and scaled by the smallest side: never too far, at worst a little early
  if (o.type === "cylinder") { const r = Math.min(sx, sz); return (x, y, z) => { const a = (Math.hypot(x / sx, z / sz) - 1) * r, b = Math.abs(y) - sy; return Math.min(Math.max(a, b), 0) + Math.hypot(Math.max(a, 0), Math.max(b, 0)); }; }
  if (o.type === "torus") u = (x, y, z) => Math.hypot(Math.hypot(x, z) - 0.72, y) - 0.28;
  else if (o.type === "cone") u = (x, y, z) => { const r = Math.hypot(x, z), a = (2 * r + y - 1) / Math.sqrt(5), b = -1 - y; if (a <= 0 && b <= 0) return Math.max(a, b);
    const t = clamp((r + 2 * (1 - y)) / 5, 0, 1), side = Math.hypot(r - t, y - 1 + 2 * t), base = Math.hypot(Math.max(0, r - 1), y + 1); return Math.min(side, b > 0 || r < 1 ? base : side); };
  else if (o.type === "mesh") u = meshField(o); else return null;
  return (x, y, z) => u(x / sx, y / sy, z / sz) * mn;
}
/* a thing to bump into. hit(x, y, z, out, near) -> distance to the surface (minus = inside); when it is closer than near,
   out = the direction out of the surface. pose can be moved between frames with setPose. */
function solid(o) {
  if (o.type === "terrain") {
    const c = Math.cos((o.ry || 0) * D2R), s = Math.sin((o.ry || 0) * D2R), e = 1 / (S.HM_N - 1);
    const H = (lx, lz) => S.groundAt(o, lx / o.s * 0.5 + 0.5, lz / o.s * 0.5 + 0.5) * o.h;
    return { o, terrain: true, r: o.s * 1.5, vel: [0, 0, 0], top: (x, z) => { const X = x - o.x, Z = z - o.z, lx = c * X - s * Z, lz = s * X + c * Z; return Math.abs(lx) > o.s || Math.abs(lz) > o.s ? -Infinity : o.y + H(lx, lz); },
      hit(x, y, z, out, near) {
        const X = x - o.x, Z = z - o.z, lx = c * X - s * Z, lz = s * X + c * Z; if (Math.abs(lx) > o.s || Math.abs(lz) > o.s) return 1e9;
        const h = H(lx, lz), dy = y - o.y - h; if (dy > near * 6 || dy < -o.s) return dy < 0 ? 1e9 : dy * 0.3;
        const d = 2 * o.s * e, gx = (H(lx + d, lz) - H(lx - d, lz)) / (2 * d), gz = (H(lx, lz + d) - H(lx, lz - d)) / (2 * d), l = Math.hypot(gx, 1, gz), nx = -gx / l, nz = -gz / l;
        out[0] = c * nx + s * nz; out[1] = 1 / l; out[2] = -s * nx + c * nz; return dy / l;
      }, setPose() {} };
  }
  const F = shapeDist(o); if (!F) return null;
  const P = place(o), g = [0, 0, 0], l = [0, 0, 0]; let q = P.q, iq = qinv(q), px = P.x, py = P.y, pz = P.z; const R = Math.hypot(P.sx, P.sy, P.sz) * (o.type === "sphere" ? 1 : 1.01);
  return { o, r: R, vel: [0, 0, 0], get pos() { return [px, py, pz]; }, get q() { return q; },
    setPose(p, nq) { px = p[0]; py = p[1]; pz = p[2]; q = nq; iq = qinv(nq); },
    hit(x, y, z, out, near) {
      x -= px; y -= py; z -= pz; const far = Math.sqrt(x * x + y * y + z * z) - R; if (far > near) return far;
      qrot(iq, x, y, z, l); const [a, b, c] = l, d = F(a, b, c); if (d > near) return d;
      const e = R * 0.004 + 1e-5, f1 = F(a + e, b - e, c - e), f2 = F(a - e, b - e, c + e), f3 = F(a - e, b + e, c - e), f4 = F(a + e, b + e, c + e);
      g[0] = f1 - f2 - f3 + f4; g[1] = -f1 - f2 + f3 + f4; g[2] = -f1 + f2 - f3 + f4; const m = Math.hypot(g[0], g[1], g[2]) || 1; qrot(q, g[0] / m, g[1] / m, g[2] / m, out); return d;
    } };
}
const floorAt = (scene) => (scene.ground || !scene.water ? 0 : null);   // the ground plane; with only water below there is no floor

// ---- back to an ordinary scene object: world-space corners -> a normalised model + the object that shows it where it was
// C = flat corners [x y z nx ny nz u v mu mv] * 3 per triangle, col = colour per triangle or null
function toMesh(name, C, col, src) {
  const n = C.length / 10, mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const q = C[i * 10 + k]; if (q < mn[k]) mn[k] = q; if (q > mx[k]) mx[k] = q; }
  const c = [0, 1, 2].map((k) => (mn[k] + mx[k]) / 2), half = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) / 2 || 1;
  // corners with the same place and nearly the same direction share a point, so smooth sides stay smooth and broken edges stay sharp
  const ids = new Map(), P = [], f = new Uint32Array(n), buv = new Float32Array(n * 2), uv = src.mesh && src.mesh.uv ? new Float32Array(n * 2) : null, k = src.s / half;
  for (let i = 0; i < n; i++) { const q = i * 10, r = (v) => Math.round(v / half * 2e5), key = r(C[q]) + "," + r(C[q + 1]) + "," + r(C[q + 2]) + "," + Math.round(C[q + 3] * 3) + "," + Math.round(C[q + 4] * 3) + "," + Math.round(C[q + 5] * 3);
    let id = ids.get(key); if (id == null) { id = P.length / 3; ids.set(key, id); P.push(C[q], C[q + 1], C[q + 2]); } f[i] = id; buv[i * 2] = C[q + 6] * k; buv[i * 2 + 1] = C[q + 7] * k; if (uv) { uv[i * 2] = C[q + 8]; uv[i * 2 + 1] = C[q + 9]; } }
  const m = M.finishMesh(name, P, f, col, uv); m.buv = buv;   // buv: the live view's own texture coordinates, so patterns stay put
  const o = {}; for (const key in src) if (key[0] !== "_" && key !== "sim") o[key] = src[key];
  return Object.assign(o, { type: "mesh", mesh: m, smooth: true, disp: 0, vc: src.vc !== false && !!m.tc, x: c[0], y: c[1], z: c[2], s: half, sx: 1, sy: 1, sz: 1, rx: 0, ry: 0, rz: 0 });
}
module.exports = { rng, D2R, quatOf, quatTurn, qrot, qinv, qmul, nlerp, place, shapeKey, soup, unitPolys, canSim, meshField, shapeDist, solid, floorAt, toMesh, clamp, hash2 };
