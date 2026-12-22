"use strict";
// Pixel Scape physics: smoke, steam, dust and fire. A box of air is split into small cells; every step the smoke is carried
// along by the wind inside the box, heat makes it rise, and the air is kept from piling up anywhere (published "stable
// fluids" method, with sharper transport and added swirl). Things in the scene stand in its way.
const H = require("./simshape.js");
const { clamp, rng } = H;

/* o = the object that smokes, s = its settings, solids = things in the way ([{ body, at(t) }]), env = { fps, floor, poseOf(t) }
   Returns { nx, ny, nz, h, min: [x, y, z], step() -> Uint8Array: smoke and fire (2 bytes) per cell, x first, then y, then z } */
function smoke(o, s, solids, env) {
  const P = H.place(o), R = Math.max(P.sx, P.sy, P.sz) * (o.type === "mesh" ? 0.8 : 1), tall = s.tall, wide = Math.max(s.wide, R * 2.6), ny = Math.round(s.detail), h = tall / ny, nx = clamp(Math.round(wide / h / 4) * 4, 16, 160), nz = nx;
  const lean = (dir) => (s.wind ? dir * Math.min(0.32, s.wind * 0.09) * nx * h : 0), wa = s.windDir * H.D2R, wx = Math.sin(wa) * s.wind, wz = Math.cos(wa) * s.wind;   // with wind, the box sits down-wind of the source
  let y0 = P.y - R - h * 3; if (env.floor != null) y0 = Math.max(y0, env.floor); const x0 = P.x - nx * h / 2 + lean(Math.sin(wa)), z0 = P.z - nz * h / 2 + lean(Math.cos(wa));
  const A = nx * ny, n = A * nz, ux = nx + 1, UA = ux * ny, VA = nx * (ny + 1);
  let u = new Float32Array(ux * ny * nz), v = new Float32Array(nx * (ny + 1) * nz), w = new Float32Array(A * (nz + 1)), u2 = new Float32Array(u.length), v2 = new Float32Array(v.length), w2 = new Float32Array(w.length);
  let D = new Float32Array(n), T = new Float32Array(n), F = new Float32Array(n), t1 = new Float32Array(n), t2 = new Float32Array(n), t3 = new Float32Array(n); const p = new Float32Array(n), dv = new Float32Array(n), wall = new Uint8Array(n), wv = new Float32Array(n * 3), cx = new Float32Array(n), cy = new Float32Array(n), cz = new Float32Array(n), cm = new Float32Array(n);
  const emit = H.solid(o), out = [0, 0, 0], rnd = rng(s.seed * 19 + 3), dt = 1 / env.fps, rise = s.rise / 100 * 5; let now = 0, moved = solids.length > 0, puff = 0;
  // --- reading between cells
  function read(f, sx, sy, sz, row, slab, x, y, z) { x = x < 0 ? 0 : x > sx - 1.001 ? sx - 1.001 : x; y = y < 0 ? 0 : y > sy - 1.001 ? sy - 1.001 : y; z = z < 0 ? 0 : z > sz - 1.001 ? sz - 1.001 : z; const i = x | 0, j = y | 0, k = z | 0, a = x - i, b = y - j, c = z - k, q = k * slab + j * row + i, a1 = 1 - a, b1 = 1 - b;
    return ((f[q] * a1 + f[q + 1] * a) * b1 + (f[q + row] * a1 + f[q + row + 1] * a) * b) * (1 - c) + ((f[q + slab] * a1 + f[q + slab + 1] * a) * b1 + (f[q + slab + row] * a1 + f[q + slab + row + 1] * a) * b) * c; }
  const U = (x, y, z) => read(u, ux, ny, nz, ux, UA, x, y - 0.5, z - 0.5), V = (x, y, z) => read(v, nx, ny + 1, nz, nx, VA, x - 0.5, y, z - 0.5), Wv = (x, y, z) => read(w, nx, ny, nz + 1, nx, A, x - 0.5, y - 0.5, z);   // positions in cells
  // only the part of the box that holds smoke is worked on: bx = its corners in cells, with room to grow
  let bx = [0, -1, 0, -1, 0, -1]; const bq = new Float32Array(n * 3), fq = new Float32Array(n * 3);
  function bounds() { let a = nx, b = -1, c = ny, d = -1, e = nz, f = -1; for (let k = 0, q = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, q++) if (D[q] > 5e-4 || T[q] > 5e-4 || F[q] > 5e-4) { if (i < a) a = i; if (i > b) b = i; if (j < c) c = j; if (j > d) d = j; if (k < e) e = k; if (k > f) f = k; } else D[q] = T[q] = F[q] = 0;
    let sp = 0; for (let q = 0; q < v.length; q++) sp = Math.max(sp, Math.abs(v[q])); for (let q = 0; q < u.length; q++) sp = Math.max(sp, Math.abs(u[q])); for (let q = 0; q < w.length; q++) sp = Math.max(sp, Math.abs(w[q])); const g = Math.ceil(sp * dt / h) + 2; bx = b < 0 ? [0, -1, 0, -1, 0, -1] : [Math.max(0, a - g), Math.min(nx - 1, b + g), Math.max(0, c - g), Math.min(ny - 1, d + g), Math.max(0, e - g), Math.min(nz - 1, f + g)]; }
  function trace(to, dir) { // where each cell's air was a step ago (dir 1) or will be (dir -1)
    const k0 = dt / h * dir; for (let k = bx[4]; k <= bx[5]; k++) for (let j = bx[2]; j <= bx[3]; j++) for (let i = bx[0], q = k * A + j * nx + i; i <= bx[1]; i++, q++) { const x = i + 0.5, y = j + 0.5, z = k + 0.5, a = x - 0.25 * k0 * (u[k * UA + j * ux + i] + u[k * UA + j * ux + i + 1]), b = y - 0.25 * k0 * (v[k * VA + j * nx + i] + v[k * VA + (j + 1) * nx + i]), c = z - 0.25 * k0 * (w[q] + w[q + A]);
      to[q * 3] = i - k0 * U(a, b, c); to[q * 3 + 1] = j - k0 * V(a, b, c); to[q * 3 + 2] = k - k0 * Wv(a, b, c); }
  }
  function carry(f, to, at) { for (let k = bx[4]; k <= bx[5]; k++) for (let j = bx[2]; j <= bx[3]; j++) for (let i = bx[0], q = k * A + j * nx + i; i <= bx[1]; i++, q++) to[q] = read(f, nx, ny, nz, nx, A, at[q * 3], at[q * 3 + 1], at[q * 3 + 2]); }
  function carrySharp(f) { // there and back again shows the blur; take it off, without making new highs or lows
    t1.fill(0); carry(f, t1, bq); carry(t1, t2, fq);
    for (let k = bx[4]; k <= bx[5]; k++) for (let j = bx[2]; j <= bx[3]; j++) for (let i = bx[0], q = k * A + j * nx + i; i <= bx[1]; i++, q++) { let r = t1[q] + 0.5 * (f[q] - t2[q]); if (r !== t1[q]) { const e = (clamp(bq[q * 3 + 2], 0, nz - 1.001) | 0) * A + (clamp(bq[q * 3 + 1], 0, ny - 1.001) | 0) * nx + (clamp(bq[q * 3], 0, nx - 1.001) | 0);
      let lo = 1e9, hi = -1e9; for (let m = 0; m < 8; m++) { const g = f[e + (m & 1) + (m & 2 ? nx : 0) + (m & 4 ? A : 0)]; if (g < lo) lo = g; if (g > hi) hi = g; } r = r < lo ? lo : r > hi ? hi : r; } t3[q] = r; }
    for (let k = bx[4]; k <= bx[5]; k++) for (let j = bx[2]; j <= bx[3]; j++) for (let i = bx[0], q = k * A + j * nx + i; i <= bx[1]; i++, q++) f[q] = t3[q];
  }
  function carryAir() { const k0 = dt / h, g = (to, sx, sy, sz, ox, oy, oz, get) => { let q = 0; for (let k = 0; k < sz; k++) for (let j = 0; j < sy; j++) for (let i = 0; i < sx; i++, q++) { const x = i + ox, y = j + oy, z = k + oz, a = U(x, y, z), b = V(x, y, z), c = Wv(x, y, z); if (a * a + b * b + c * c < 1e-8) { to[q] = get(x, y, z); continue; } to[q] = get(x - k0 * a, y - k0 * b, z - k0 * c); } };
    g(u2, ux, ny, nz, 0, 0.5, 0.5, U); g(v2, nx, ny + 1, nz, 0.5, 0, 0.5, V); g(w2, nx, ny, nz + 1, 0.5, 0.5, 0, Wv); let q = u; u = u2; u2 = q; q = v; v = v2; v2 = q; q = w; w = w2; w2 = q; }
  // which cells are inside something solid, and how fast that thing moves
  function walls(t) {
    if (!moved) return; wall.fill(0); wv.fill(0); let live = false;
    for (const q of solids) { const a = q.at && q.at(t), b = q.at && q.at(t + dt); if (q.at) { if (!a || !b) { live = true; continue; } q.body.setPose(a[0], a[1]); live = true; }
      const c = q.body.pos, r = q.body.r + h, lim = q.body.terrain ? [0, nx - 1, 0, ny - 1, 0, nz - 1] : [clamp(Math.floor((c[0] - r - x0) / h), 0, nx), clamp(Math.ceil((c[0] + r - x0) / h), -1, nx - 1), clamp(Math.floor((c[1] - r - y0) / h), 0, ny), clamp(Math.ceil((c[1] + r - y0) / h), -1, ny - 1), clamp(Math.floor((c[2] - r - z0) / h), 0, nz), clamp(Math.ceil((c[2] + r - z0) / h), -1, nz - 1)];
      const vel = a ? [0, 1, 2].map((k) => (b[0][k] - a[0][k]) / dt) : null;
      for (let k = lim[4]; k <= lim[5]; k++) for (let j = lim[2]; j <= lim[3]; j++) for (let i = lim[0]; i <= lim[1]; i++) { const e = k * A + j * nx + i; if (wall[e]) continue; if (q.body.hit(x0 + (i + 0.5) * h, y0 + (j + 0.5) * h, z0 + (k + 0.5) * h, out, 0) < 0) { wall[e] = 1; D[e] = T[e] = F[e] = 0; if (vel) wv.set(vel, e * 3); } } }
    moved = live;
  }
  function shut() { // no air through solid things or the floor; wind and open air at the other sides
    for (let k = 0, q = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, q++) if (wall[q]) { const a = k * UA + j * ux + i, b = k * VA + j * nx + i; u[a] = u[a + 1] = wv[q * 3]; v[b] = v[b + nx] = wv[q * 3 + 1]; w[q] = w[q + A] = wv[q * 3 + 2]; }
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) v[k * VA + i] = 0;
  }
  function settle() { // push the air apart where it piles up, so what flows in also flows out
    for (let k = 0, q = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, q++) dv[q] = wall[q] ? 0 : u[k * UA + j * ux + i + 1] - u[k * UA + j * ux + i] + v[k * VA + (j + 1) * nx + i] - v[k * VA + j * nx + i] + w[q + A] - w[q];
    const om = 1.75, its = 26;
    for (let it = 0; it < its; it++) for (let c = 0; c < 2; c++) for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) { let q = k * A + j * nx + ((j + k + c) & 1); for (let i = (j + k + c) & 1; i < nx; i += 2, q += 2) { if (wall[q]) continue; let m = 0, r = 0;   // outside the box the pressure is 0, except under the floor
      if (i > 0) { if (!wall[q - 1]) { m++; r += p[q - 1]; } } else m++; if (i < nx - 1) { if (!wall[q + 1]) { m++; r += p[q + 1]; } } else m++; if (j > 0) { if (!wall[q - nx]) { m++; r += p[q - nx]; } } if (j < ny - 1) { if (!wall[q + nx]) { m++; r += p[q + nx]; } } else m++; if (k > 0) { if (!wall[q - A]) { m++; r += p[q - A]; } } else m++; if (k < nz - 1) { if (!wall[q + A]) { m++; r += p[q + A]; } } else m++;
      if (m) p[q] += om * ((r - dv[q]) / m - p[q]); } }
    for (let k = 0, q = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, q++) { if (wall[q]) continue; const a = k * UA + j * ux + i, b = k * VA + j * nx + i, c = p[q];
      if (i === 0) u[a] -= c; else if (!wall[q - 1]) u[a] -= c - p[q - 1]; if (i === nx - 1) u[a + 1] += c; if (j > 0 && !wall[q - nx]) v[b] -= c - p[q - nx]; if (j === ny - 1) v[b + nx] += c; if (k === 0) w[q] -= c; else if (!wall[q - A]) w[q] -= c - p[q - A]; if (k === nz - 1) w[q + A] += c; }
  }
  function forces() {
    // spin of the air at each cell; small whirls that the grid blurs away are fed back in
    const cu = (i, j, k) => (u[k * UA + j * ux + i] + u[k * UA + j * ux + i + 1]) / 2, cvv = (i, j, k) => (v[k * VA + j * nx + i] + v[k * VA + (j + 1) * nx + i]) / 2, cw = (q) => (w[q] + w[q + A]) / 2;
    for (let k = 0, q = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, q++) { t1[q] = cu(i, j, k); t2[q] = cvv(i, j, k); t3[q] = cw(q); }
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1, q = k * A + j * nx + 1; i < nx - 1; i++, q++) { const a = (t3[q + nx] - t3[q - nx] - t2[q + A] + t2[q - A]) / 2, b = (t1[q + A] - t1[q - A] - t3[q + 1] + t3[q - 1]) / 2, c = (t2[q + 1] - t2[q - 1] - t1[q + nx] + t1[q - nx]) / 2; cx[q] = a; cy[q] = b; cz[q] = c; cm[q] = Math.sqrt(a * a + b * b + c * c); }
    const sw = s.swirl / 100 * 0.55;
    for (let k = 2; k < nz - 2; k++) for (let j = 1; j < ny - 2; j++) for (let i = 2, q = k * A + j * nx + 2; i < nx - 2; i++, q++) { if (D[q] < 0.002 && T[q] < 0.002) continue; let a = cm[q + 1] - cm[q - 1], b = cm[q + nx] - cm[q - nx], c = cm[q + A] - cm[q - A]; const l = Math.sqrt(a * a + b * b + c * c) + 1e-6, m = sw * dt * 14; a /= l; b /= l; c /= l;
      const fx = (b * cz[q] - c * cy[q]) * m, fy = (c * cx[q] - a * cz[q]) * m, fz = (a * cy[q] - b * cx[q]) * m, up = (T[q] * rise - D[q] * s.heavy / 100 * 3) * dt, e = k * UA + j * ux + i, g = k * VA + j * nx + i; u[e] += fx / 2; u[e + 1] += fx / 2; v[g] += (fy + up) / 2; v[g + nx] += (fy + up) / 2; w[q] += fz / 2; w[q + A] += fz / 2; }
    if (s.wind) { const m = 1 - Math.exp(-dt * 1.6); for (let q = 0; q < u.length; q++) u[q] += (wx - u[q]) * m * 0.5; for (let q = 0; q < w.length; q++) w[q] += (wz - w[q]) * m * 0.5; }
  }
  function source(t) {
    if (t < s.start || (s.stop > 0 && t >= s.stop)) return; const ps = env.poseOf && env.poseOf(t); if (ps) emit.setPose(ps.pos || [ps.x, ps.y, ps.z], ps.q);
    const c = emit.pos, r = emit.r + h, a = clamp(1 - Math.exp(-dt * 12), 0, 1), i0 = clamp(Math.floor((c[0] - r - x0) / h), 0, nx), i1 = Math.min(nx - 1, Math.ceil((c[0] + r - x0) / h)), j0 = clamp(Math.floor((c[1] - r - y0) / h), 0, ny), j1 = Math.min(ny - 1, Math.ceil((c[1] + r - y0) / h)), k0 = clamp(Math.floor((c[2] - r - z0) / h), 0, nz), k1 = Math.min(nz - 1, Math.ceil((c[2] + r - z0) / h));
    puff += dt; const wob = [rnd() - 0.5, rnd() - 0.5];
    for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const q = k * A + j * nx + i, d = emit.hit(x0 + (i + 0.5) * h, y0 + (j + 0.5) * h, z0 + (k + 0.5) * h, out, h); if (d > h * 0.5) continue; const part = env.only ? env.only(x0 + (i + 0.5) * h, y0 + (j + 0.5) * h, z0 + (k + 0.5) * h) : 1; if (!part) continue; const m = clamp(0.5 - d / h, 0, 1) * a * part, f = 0.55 + 0.9 * rnd();
      D[q] += (s.thick / 100 * f - D[q]) * m; T[q] += (s.heat / 100 * f - T[q]) * m; if (s.fire) F[q] += (f * s.fire / 100 - F[q]) * m; const g = k * VA + j * nx + i, e = k * UA + j * ux + i; v[g] += s.jet * m * 0.5; v[g + nx] += s.jet * m * 0.5; u[e] += wob[0] * m * (1 + rise * 0.3) * 0.8; w[q] += wob[1] * m * (1 + rise * 0.3) * 0.8; }
  }
  function burstOut() { // "Blast": one hard push outwards from the source
    const c = emit.pos, r = emit.r * 2.2; for (let k = 0, q = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, q++) { const a = x0 + (i + 0.5) * h - c[0], b = y0 + (j + 0.5) * h - c[1], e = z0 + (k + 0.5) * h - c[2], d = Math.hypot(a, b, e); if (d > r) continue; const m = s.blast * (0.6 + rnd() * 0.8) * (1 - d / r) / (d + h) * emit.r; u[k * UA + j * ux + i] += a * m; v[k * VA + j * nx + i] += Math.abs(b) * m + s.blast * 0.2; w[q] += e * m; }
  }
  if (s.wind) { u.fill(wx * 0.6); w.fill(wz * 0.6); }
  return { nx, ny, nz, h, min: [x0, y0, z0], step() {
    const t = now / env.fps; now++; const busy = t >= s.start; if (busy) {
      walls(t); source(t); if (s.blast > 0 && t - dt < s.start) burstOut(); forces(); shut(); settle(); bounds(); trace(bq, 1); trace(fq, -1); carrySharp(D); carrySharp(T); if (s.fire) carrySharp(F); carryAir(); shut();
      const fd = s.fade > 0 ? Math.exp(-dt * 1.8 / s.fade) : 1, ft = Math.exp(-dt * 0.9), ff = Math.exp(-dt * 2.6); for (let q = 0; q < n; q++) { D[q] *= fd; T[q] *= ft; if (F[q]) F[q] = Math.max(0, F[q] * ff - dt * 0.12); }
      for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const e = Math.min(i, nx - 1 - i, ny - 1 - j, k, nz - 1 - k); if (e < 5) D[k * A + j * nx + i] *= 0.7 + e * 0.06; }   // thins out before the edge of the box, so the box never shows
    }
    const B = new Uint8Array(n * 2); let sum = 0; for (let q = 0; q < n; q++) { B[q * 2] = clamp(D[q], 0, 1) * 255; B[q * 2 + 1] = clamp(F[q], 0, 1) * 255; sum += D[q]; } B.sum = sum; return B;
  }, wall, vel: () => { let m = 0; for (let q = 0; q < dv.length; q++) if (!wall[q]) { const i = q % nx, j = Math.floor(q / nx) % ny, k = Math.floor(q / A); m = Math.max(m, Math.abs(u[k * UA + j * ux + i + 1] - u[k * UA + j * ux + i] + v[k * VA + (j + 1) * nx + i] - v[k * VA + j * nx + i] + w[q + A] - w[q])); } return m; } };
}
module.exports = { smoke };
