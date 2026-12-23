"use strict";
// Pixel Scape physics: cloth and other soft things (flags, drapes, sheets, cushions, balloons).
// Many small steps per frame with position-based springs (the published XPBD method, written from scratch): it stays
// steady at any stiffness, and the same settings always give the same result.
const H = require("./simshape.js"), M = require("./models.js");
const { clamp, qrot, qinv, qmul } = H;
const { vnoise } = require("./noise.js");

const PINS = ["Nothing", "Top edge", "Top corners", "Four corners", "Left edge", "Centre"];
// a flat sheet to use as cloth: w x h metres, n squares along the longer side. It stands upright; tip it (rx = 90) to lay it flat
function sheet(w, h, n) {
  const k = Math.max(w, h) / n, nx = Math.max(1, Math.round(w / k)), ny = Math.max(1, Math.round(h / k)), P = [], I = [], UV = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) P.push((i / nx - 0.5) * w, (j / ny - 0.5) * h, 0);
  const add = (...q) => q.forEach(([i, j]) => { I.push(j * (nx + 1) + i); UV.push(i / nx, j / ny); });
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = [i, j], b = [i + 1, j], c = [i + 1, j + 1], d = [i, j + 1]; if ((i + j) & 1) add(a, b, d, b, c, d); else add(a, b, c, a, c, d); }   // diagonals alternate, so folds have no favourite side
  const m = M.finishMesh("Cloth", P, I, null, UV); m.sheet = true; return m;
}
/* o = the object, s = its settings, solids = things to bump into ([{ body: simshape.solid, at(t) -> [pos, quat] or null }]), env = { fps, gravity, floor, poseOf(t) }
   Returns { n, frame() -> positions, step(), tri: corner -> point, uv, muv, col } */
function cloth(o, s, solids, env) {
  // points, from the object's surface; corners in the same place become one point
  const src = H.soup(o, 1.6), ids = new Map(), L = [], tri = [], uv = [], muv = [], col = src.some((t) => t.c) ? [] : null, size = Math.max(...src.map(({ p }) => Math.max(...p.map((a) => Math.hypot(a[0], a[1], a[2]))))) || 1;
  for (const { p, c } of src) { const id = p.map((a) => { const k = Math.round(a[0] / size * 1e5) + "," + Math.round(a[1] / size * 1e5) + "," + Math.round(a[2] / size * 1e5); let i = ids.get(k); if (i == null) { i = L.length / 3; ids.set(k, i); L.push(a[0], a[1], a[2]); } return i; }); if (id[0] === id[1] || id[1] === id[2] || id[0] === id[2]) continue;
    tri.push(...id); p.forEach((a) => { uv.push(a[6], a[7]); muv.push(a[8], a[9]); }); if (col) col.push(...(c || [200, 200, 200])); }
  const n = L.length / 3, F = Uint32Array.from(tri), nt = F.length / 3; if (n > 40000) throw new Error("This model has " + n.toLocaleString() + " points; cloth works up to 40,000. Use a simpler model.");
  const X = new Float64Array(n * 3), V = new Float64Array(n * 3), P0 = new Float64Array(n * 3), w = new Float64Array(n), home = placeAt(H.place(o)), g = env.gravity;
  function placeAt(P) { const out = new Float64Array(n * 3), v = [0, 0, 0], pp = P.pos || [P.x, P.y, P.z]; for (let i = 0; i < n; i++) { qrot(P.q, L[i * 3], L[i * 3 + 1], L[i * 3 + 2], v); for (let k = 0; k < 3; k++) out[i * 3 + k] = v[k] + pp[k]; } return out; }
  X.set(home);
  // weight, edges and folds
  const mass = new Float64Array(n), E = new Map(); let area = 0;
  for (let t = 0; t < nt; t++) { const id = [F[t * 3], F[t * 3 + 1], F[t * 3 + 2]], [a, b, c] = id.map((i) => i * 3), ux = X[b] - X[a], uy = X[b + 1] - X[a + 1], uz = X[b + 2] - X[a + 2], vx = X[c] - X[a], vy = X[c + 1] - X[a + 1], vz = X[c + 2] - X[a + 2], A = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2; area += A;
    for (let k = 0; k < 3; k++) { mass[id[k]] += A / 3; const p = id[k], q = id[(k + 1) % 3], r = id[(k + 2) % 3], key = p < q ? p * n + q : q * n + p, e = E.get(key); if (e) e.push(r); else E.set(key, [r]); } }
  const dens = s.weight / 1000, dst = (a, b) => Math.hypot(X[a * 3] - X[b * 3], X[a * 3 + 1] - X[b * 3 + 1], X[a * 3 + 2] - X[b * 3 + 2]);
  const ed = [], bd = []; let len = 0; for (const [key, op] of E) { const a = Math.floor(key / n), b = key % n, l = dst(a, b); ed.push(a, b, l * (1 + (s.slack || 0) / 100)); len += l; if (op.length === 2) bd.push(op[0], op[1], dst(op[0], op[1])); }
  len /= E.size; const ea = Uint32Array.from(ed.filter((_, i) => i % 3 !== 2)), el = Float64Array.from(ed.filter((_, i) => i % 3 === 2)), ba = Uint32Array.from(bd.filter((_, i) => i % 3 !== 2)), bl = Float64Array.from(bd.filter((_, i) => i % 3 === 2));
  for (let i = 0; i < n; i++) w[i] = 1 / Math.max(1e-6, mass[i] * dens);
  // pins: chosen in the object's own directions, so a turned sheet keeps its top edge
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < n * 3; i++) { mn[i % 3] = Math.min(mn[i % 3], L[i]); mx[i % 3] = Math.max(mx[i % 3], L[i]); }
  const ext = [0, 1, 2].map((k) => mx[k] - mn[k]), tol = len * 0.6, u = (i, k) => L[i * 3 + k], hi = (i, k) => u(i, k) > mx[k] - tol, lo = (i, k) => u(i, k) < mn[k] + tol, pins = [];
  const flat = ext[1] < Math.max(ext[0], ext[2]) * 0.02, up = flat ? 2 : 1;   // a model lying flat: "top" is its far edge
  for (let i = 0; i < n; i++) { const p = s.pin; if (p === "Top edge" ? (up === 2 ? lo(i, 2) : hi(i, 1)) : p === "Top corners" ? (up === 2 ? lo(i, 2) : hi(i, 1)) && (lo(i, 0) || hi(i, 0)) : p === "Four corners" ? (lo(i, up) || hi(i, up)) && (lo(i, 0) || hi(i, 0)) : p === "Left edge" ? lo(i, 0) : p === "Centre" ? Math.hypot(u(i, 0), u(i, 1), u(i, 2)) < Math.max(tol * 1.5, Math.max(...ext) * 0.04) : false) pins.push(i); }
  let held = pins.length > 0; const free = w.slice(); pins.forEach((i) => { w[i] = 0; });
  // a flat sheet can never hang further from its pin than the cloth is long: this keeps flags from stretching like rubber
  const leash = []; if (held && Math.min(...ext) < Math.max(...ext) * 0.02) for (let i = 0; i < n; i++) if (w[i]) { let b = -1, d = 1e9; for (const p of pins) { const l = dst(i, p); if (l < d) { d = l; b = p; } } leash.push(i, b, d * (1.01 + (s.slack || 0) / 100 + (100 - s.stretch) / 400)); }
  let vol0 = 0; const volume = () => { let v = 0; for (let t = 0; t < nt; t++) { const a = F[t * 3] * 3, b = F[t * 3 + 1] * 3, c = F[t * 3 + 2] * 3; v += X[a] * (X[b + 1] * X[c + 2] - X[b + 2] * X[c + 1]) + X[a + 1] * (X[b + 2] * X[c] - X[b] * X[c + 2]) + X[a + 2] * (X[b] * X[c + 1] - X[b + 1] * X[c]); } return v / 6; };
  const closed = [...E.values()].every((e) => e.length === 2); if (closed) { const cx = [0, 1, 2].map((k) => H.place(o)["xyz"[k]]); for (let i = 0; i < n * 3; i++) X[i] -= cx[i % 3]; vol0 = Math.abs(volume()); for (let i = 0; i < n * 3; i++) X[i] += cx[i % 3]; }
  const SUB = clamp(Math.round(s.quality || 20), 6, 60), dt = 1 / env.fps / SUB, thick = Math.max(s.thick / 1000, 1e-4), gap = Math.max(thick, Math.min(len * 0.35, 0.03)), mu = s.grip / 100;
  const aS = Math.pow(10, -8 + (100 - s.stretch) * 0.05) / (dt * dt), aB = Math.pow(10, 1 - s.stiff * 0.07) * Math.pow(len / 0.05, 2) * 0.02 / (dt * dt) / Math.max(0.05, dens / 0.2), keep = Math.exp(-(s.damp / 100) * 4 * dt);
  const wa = s.windDir * H.D2R, wind = [Math.sin(wa) * s.wind, 0, Math.cos(wa) * s.wind], air = 0.6 * 1.2, grad = new Float64Array(n * 3);
  // --- cloth against itself: points sorted into cells
  const cell = Math.max(gap, thick * 2), TS = 1 << Math.ceil(Math.log2(n * 2 + 1)), start = new Int32Array(TS + 1), item = new Int32Array(n), hash = new Int32Array(n), hh = (x, y, z) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (TS - 1);
  function selfHit() {
    start.fill(0); for (let i = 0; i < n; i++) { hash[i] = hh(Math.floor(X[i * 3] / cell), Math.floor(X[i * 3 + 1] / cell), Math.floor(X[i * 3 + 2] / cell)); start[hash[i]]++; } let c = 0; for (let i = 0; i <= TS; i++) { c += start[i]; start[i] = c; } for (let i = 0; i < n; i++) item[--start[hash[i]]] = i;
    for (let i = 0; i < n; i++) { const p = i * 3, x = Math.floor(X[p] / cell), y = Math.floor(X[p + 1] / cell), z = Math.floor(X[p + 2] / cell);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let e = -1; e <= 1; e++) { const k = hh(x + a, y + b, z + e); for (let m = start[k]; m < start[k + 1]; m++) { const j = item[m]; if (j <= i) continue; const q = j * 3, dx = X[q] - X[p], dy = X[q + 1] - X[p + 1], dz = X[q + 2] - X[p + 2], d2 = dx * dx + dy * dy + dz * dz; if (d2 >= cell * cell || d2 < 1e-16) continue;
        const rx = L[q] - L[p], ry = L[q + 1] - L[p + 1], rz = L[q + 2] - L[p + 2], r2 = rx * rx + ry * ry + rz * rz, want = r2 < cell * cell ? Math.sqrt(r2) : cell, d = Math.sqrt(d2); if (d >= want) continue; const W = w[i] + w[j]; if (!W) continue;
        const k2 = (want - d) / d / W, wi = w[i] * k2, wj = w[j] * k2; X[p] -= dx * wi; X[p + 1] -= dy * wi; X[p + 2] -= dz * wi; X[q] += dx * wj; X[q + 1] += dy * wj; X[q + 2] += dz * wj;
        // rubbing: layers that touch slow each other down
        for (let c2 = 0; c2 < 3; c2++) { const vi = X[p + c2] - P0[p + c2], vj = X[q + c2] - P0[q + c2], av = (vi + vj) / 2; if (w[i]) X[p + c2] += (av - vi) * 0.2 * mu; if (w[j]) X[q + c2] += (av - vj) * 0.2 * mu; } } } }
  }
  const out = [0, 0, 0], loc = [0, 0, 0], old = [0, 0, 0]; let now = 0;
  function step() {
    const f0 = now / env.fps; now++;
    if (now / env.fps <= s.start + 1e-6) { const P = env.poseOf && env.poseOf(now / env.fps); if (P) X.set(placeAt(P)); return; }
    const rel = s.release > 0 && f0 >= s.release; if (rel && held) { held = false; pins.forEach((i) => { w[i] = free[i]; }); leash.length = 0; }
    const pA = held && env.poseOf ? placeAt(env.poseOf(f0)) : null, pB = pA && placeAt(env.poseOf(now / env.fps));
    const near = solids.map((q) => { const a = q.at && q.at(f0), b = q.at && q.at(now / env.fps); if (q.at && (!a || !b)) return null; return { b: q.body, a, z: b, moved: !!a }; }).filter(Boolean);
    const poseIn = (q, k) => [[0, 1, 2].map((c) => q.a[0][c] + (q.z[0][c] - q.a[0][c]) * k), H.nlerp(q.a[1], 0, q.z[1], 0, k, [0, 0, 0, 1])];
    for (let sub = 0; sub < SUB; sub++) {
      const t = f0 + sub * dt, k1 = (sub + 1) / SUB; P0.set(X);
      // wind pushes each patch along the way it faces
      grad.fill(0); const gust = s.gust / 100;
      for (let q = 0; q < nt; q++) { const a = F[q * 3] * 3, b = F[q * 3 + 1] * 3, c = F[q * 3 + 2] * 3, ux = X[b] - X[a], uy = X[b + 1] - X[a + 1], uz = X[b + 2] - X[a + 2], vx = X[c] - X[a], vy = X[c + 1] - X[a + 1], vz = X[c + 2] - X[a + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz); if (l < 1e-14) continue;
        let W = 1, side = 0, lift = 0; if (gust && s.wind) { const px = X[a] * wind[0] / s.wind + X[a + 2] * wind[2] / s.wind, pz = X[a] * wind[2] / s.wind - X[a + 2] * wind[0] / s.wind, r = px * 0.8 / size - t * s.wind * 0.35; W = 1 + gust * (vnoise(r + 40, pz * 0.8 + 9) * 2 - 1); side = gust * (vnoise(r * 1.7 + 11, X[a + 1] * 1.1 + 70) * 2 - 1) * s.wind * 0.6; lift = gust * (vnoise(r * 1.4 + 90, pz + X[a + 1] + 30) * 2 - 1) * s.wind * 0.4; }
        const rx = wind[0] * W + (s.wind ? wind[2] / s.wind * side : 0) - (V[a] + V[b] + V[c]) / 3, ry = lift - (V[a + 1] + V[b + 1] + V[c + 1]) / 3, rz = wind[2] * W - (s.wind ? wind[0] / s.wind * side : 0) - (V[a + 2] + V[b + 2] + V[c + 2]) / 3;
        const vn = (rx * nx + ry * ny + rz * nz) / l, fo = air * Math.abs(vn) * vn / 2 / 3, fx = nx * fo, fy = ny * fo, fz = nz * fo; grad[a] += fx; grad[a + 1] += fy; grad[a + 2] += fz; grad[b] += fx; grad[b + 1] += fy; grad[b + 2] += fz; grad[c] += fx; grad[c + 1] += fy; grad[c + 2] += fz; }
      for (let i = 0, p = 0; i < n; i++, p += 3) {
        if (!w[i]) { if (pA) for (let k = 0; k < 3; k++) X[p + k] = pA[p + k] + (pB[p + k] - pA[p + k]) * k1; continue; }
        const lim = 60 / Math.max(1e-9, w[i] * Math.hypot(grad[p], grad[p + 1], grad[p + 2]) * dt), c = Math.min(1, lim);
        V[p] = (V[p] + grad[p] * w[i] * c * dt) * keep; V[p + 1] = (V[p + 1] + (grad[p + 1] * w[i] * c - g) * dt) * keep; V[p + 2] = (V[p + 2] + grad[p + 2] * w[i] * c * dt) * keep; X[p] += V[p] * dt; X[p + 1] += V[p + 1] * dt; X[p + 2] += V[p + 2] * dt;
      }
      link(ea, el, aS); link(ba, bl, aB);
      for (let k = 0; k < leash.length; k += 3) { const p = leash[k] * 3, q = leash[k + 1] * 3, dx = X[p] - X[q], dy = X[p + 1] - X[q + 1], dz = X[p + 2] - X[q + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d > leash[k + 2]) { const m = leash[k + 2] / d; X[p] = X[q] + dx * m; X[p + 1] = X[q + 1] + dy * m; X[p + 2] = X[q + 2] + dz * m; } }
      if (closed && s.air > 0) inflate();
      if (s.self && (sub & 1)) selfHit();
      // things in the way
      if (env.floor != null) for (let i = 0, p = 0; i < n; i++, p += 3) if (w[i] && X[p + 1] < env.floor + gap * 0.5) { const d = env.floor + gap * 0.5 - X[p + 1]; X[p + 1] += d; rub(p, 0, 1, 0, 0, 0, 0, d); }
      for (const q of near) {
        let po = null, pn = null, iq = null; if (q.moved) { po = poseIn(q, sub / SUB); pn = poseIn(q, k1); q.b.setPose(pn[0], pn[1]); iq = qinv(pn[1]); }
        for (let i = 0, p = 0; i < n; i++, p += 3) { if (!w[i]) continue; const d = q.b.hit(X[p], X[p + 1], X[p + 2], out, gap); if (d >= gap) continue; const e = Math.min(gap - d, len * 2 + gap); let mx1 = 0, my1 = 0, mz1 = 0;
          if (po) { qrot(iq, X[p] - pn[0][0], X[p + 1] - pn[0][1], X[p + 2] - pn[0][2], loc); qrot(po[1], loc[0], loc[1], loc[2], old); mx1 = X[p] - old[0] - po[0][0]; my1 = X[p + 1] - old[1] - po[0][1]; mz1 = X[p + 2] - old[2] - po[0][2]; }
          X[p] += out[0] * e; X[p + 1] += out[1] * e; X[p + 2] += out[2] * e; rub(p, out[0], out[1], out[2], mx1, my1, mz1, e); }
      }
      for (let i = 0; i < n * 3; i++) V[i] = (X[i] - P0[i]) / dt;
    }
  }
  function link(A, R, al) { for (let k = 0, m = 0; k < R.length; k++, m += 2) { const i = A[m], j = A[m + 1], W = w[i] + w[j]; if (!W) continue; const p = i * 3, q = j * 3, dx = X[p] - X[q], dy = X[p + 1] - X[q + 1], dz = X[p + 2] - X[q + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d < 1e-12) continue; const c = (d - R[k]) / d / (W + al), a = c * w[i], b = c * w[j]; X[p] -= dx * a; X[p + 1] -= dy * a; X[p + 2] -= dz * a; X[q] += dx * b; X[q + 1] += dy * b; X[q + 2] += dz * b; } }
  // friction: the sideways slip against the surface is held back, up to a share of how hard it was pressed
  function rub(p, nx, ny, nz, mx1, my1, mz1, press) { const dx = X[p] - P0[p] - mx1, dy = X[p + 1] - P0[p + 1] - my1, dz = X[p + 2] - P0[p + 2] - mz1, dn = dx * nx + dy * ny + dz * nz, tx = dx - dn * nx, ty = dy - dn * ny, tz = dz - dn * nz, l = Math.hypot(tx, ty, tz); if (l < 1e-12) return; const k = Math.min(1, mu * (press + g * dt * dt) * 1.5 / l); X[p] -= tx * k; X[p + 1] -= ty * k; X[p + 2] -= tz * k; }
  function inflate() { // keep (air %) of the first volume inside
    grad.fill(0); let v = 0, ox = X[0], oy = X[1], oz = X[2];
    for (let t = 0; t < nt; t++) { const a = F[t * 3] * 3, b = F[t * 3 + 1] * 3, c = F[t * 3 + 2] * 3, ax = X[a] - ox, ay = X[a + 1] - oy, az = X[a + 2] - oz, bx = X[b] - ox, by = X[b + 1] - oy, bz = X[b + 2] - oz, cx = X[c] - ox, cy = X[c + 1] - oy, cz = X[c + 2] - oz, x1 = by * cz - bz * cy, y1 = bz * cx - bx * cz, z1 = bx * cy - by * cx; v += ax * x1 + ay * y1 + az * z1;
      grad[a] += x1; grad[a + 1] += y1; grad[a + 2] += z1; grad[b] += cy * az - cz * ay; grad[b + 1] += cz * ax - cx * az; grad[b + 2] += cx * ay - cy * ax; grad[c] += ay * bz - az * by; grad[c + 1] += az * bx - ax * bz; grad[c + 2] += ax * by - ay * bx; }
    let G = 0; for (let i = 0; i < n; i++) { const p = i * 3; G += w[i] * (grad[p] * grad[p] + grad[p + 1] * grad[p + 1] + grad[p + 2] * grad[p + 2]); } if (G < 1e-20) return;
    const C = v - 6 * vol0 * s.air / 100, l = -C / (G * 1.0) * 0.5; for (let i = 0; i < n; i++) { const p = i * 3, k = l * w[i]; X[p] += grad[p] * k; X[p + 1] += grad[p + 1] * k; X[p + 2] += grad[p + 2] * k; }
  }
  return { n, tri: F, uv: Float32Array.from(uv), muv: Float32Array.from(muv), col: col ? Uint8Array.from(col) : null, closed, pins: pins.length, len, step, frame: () => Float32Array.from(X) };
}
/* finer triangles for showing: the well-known Loop scheme rounds off the simulation's own triangles, up to twice.
   Gives { tri, uv, muv, col, spread(X) -> positions }: spread() turns simulated points into the finer ones */
function finer(c, most) {
  let { tri, uv, muv, col, n } = c; const levels = [];
  while (levels.length < 2 && tri.length / 3 * 4 <= (most || 130000)) {
    const m = tri.length, E = new Map(), ea = [], eb = [], ec = [], ed = [], side = new Uint32Array(m), key = (a, b) => (a < b ? a * n + b : b * n + a);
    for (let t = 0; t < m; t += 3) for (let k = 0; k < 3; k++) { const a = tri[t + k], b = tri[t + (k + 1) % 3], o = tri[t + (k + 2) % 3], q = key(a, b); let e = E.get(q); if (e === undefined) { E.set(q, e = ea.length); ea.push(a); eb.push(b); ec.push(o); ed.push(-1); } else ed[e] = o; side[t + k] = e; }
    const near = Array.from({ length: n }, () => []), rim = Array.from({ length: n }, () => []), faces = new Uint8Array(n), ne = ea.length; for (let i = 0; i < m; i++) if (faces[tri[i]] < 9) faces[tri[i]]++; for (let e = 0; e < ne; e++) { near[ea[e]].push(eb[e]); near[eb[e]].push(ea[e]); if (ed[e] < 0) { rim[ea[e]].push(eb[e]); rim[eb[e]].push(ea[e]); } }
    const start = new Uint32Array(n + 1), to = [], own = new Float32Array(n), w = new Float32Array(n); for (let i = 0; i < n; i++) { const r = rim[i], l = r.length ? (r.length === 2 && faces[i] > 2 ? r : []) : near[i], k = l.length; if (!k) { own[i] = 1; } else if (r.length) { own[i] = 0.75; w[i] = 0.125; } else { w[i] = k === 3 ? 3 / 16 : 3 / (8 * k); own[i] = 1 - k * w[i]; } to.push(...l); start[i + 1] = to.length; }   // corners stay where they are
    levels.push({ n, ne, ea: Uint32Array.from(ea), eb: Uint32Array.from(eb), ec: Uint32Array.from(ec), ed: Int32Array.from(ed), start, to: Uint32Array.from(to), own, w });
    const T = new Uint32Array(m * 4), pairs = (A) => { if (!A) return null; const B = new Float32Array(A.length * 4); for (let t = 0; t < m; t += 3) for (let d = 0; d < 2; d++) { const [a, b, g] = [0, 1, 2].map((k) => A[(t + k) * 2 + d]), x = (a + b) / 2, y = (b + g) / 2, z = (g + a) / 2; [a, x, z, x, b, y, z, y, g, x, y, z].forEach((v, k) => { B[(t * 4 + k) * 2 + d] = v; }); } return B; };
    for (let t = 0; t < m; t += 3) { const [a, b, g] = [tri[t], tri[t + 1], tri[t + 2]], [x, y, z] = [n + side[t], n + side[t + 1], n + side[t + 2]]; T.set([a, x, z, x, b, y, z, y, g, x, y, z], t * 4); }
    uv = pairs(uv); muv = pairs(muv); if (col) { const C = new Uint8Array(col.length * 4); for (let t = 0; t < m / 3; t++) for (let k = 0; k < 4; k++) C.set(col.subarray(t * 3, t * 3 + 3), (t * 4 + k) * 3); col = C; } tri = T; n += ne;
  }
  return { tri, uv, muv, col, n, spread(X) { for (const { n, ne, ea, eb, ec, ed, start, to, own, w } of levels) { const Y = new Float32Array((n + ne) * 3);
    for (let i = 0; i < n; i++) { let x = 0, y = 0, z = 0; for (let k = start[i]; k < start[i + 1]; k++) { const q = to[k] * 3; x += X[q]; y += X[q + 1]; z += X[q + 2]; } const a = own[i], b = w[i]; Y[i * 3] = X[i * 3] * a + x * b; Y[i * 3 + 1] = X[i * 3 + 1] * a + y * b; Y[i * 3 + 2] = X[i * 3 + 2] * a + z * b; }
    for (let e = 0; e < ne; e++) { const a = ea[e] * 3, b = eb[e] * 3, c = ec[e] * 3, d = ed[e] * 3, o = (n + e) * 3; for (let k = 0; k < 3; k++) Y[o + k] = d < 0 ? (X[a + k] + X[b + k]) / 2 : (X[a + k] + X[b + k]) * 0.375 + (X[c + k] + X[d + k]) * 0.125; } X = Y; } return X; } };
}
module.exports = { cloth, sheet, finer, PINS };
