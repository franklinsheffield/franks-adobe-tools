"use strict";
// Pixel Scape physics: liquid that splashes, pours and breaks into drops. Thousands of points carry the liquid; a grid of
// small cells keeps it from being squeezed together (the published FLIP method, with walls that may cut through a cell).
// Every frame the points get a skin, and points that have flown off on their own become drops.
const H = require("./simshape.js");
const { clamp, rng } = H;
const MODES = ["Pour", "Block", "Pool"];

/* o = the object the liquid comes from, s = its settings, solids = things in the way ([{ body, at(t) }]), env = { fps,
   gravity, floor, poseOf(t) }. step() moves on by one frame, frame() gives the skin as it is now, for skin() below. */
function liquid(o, s, solids, env) {
  const A = H.place(o), src = H.solid(o), R = src ? src.r : o.s, nx = clamp(Math.round(s.detail), 16, 160), h = s.area / nx, nz = nx, ny = clamp(Math.round(s.tall / h), 8, 200);
  const x0 = A.x - s.area / 2, z0 = A.z - s.area / 2, y0 = env.floor != null ? env.floor : A.y - R - s.pool - h, shut = (s.walls || s.mode === "Pool"), fps = env.fps, g = env.gravity == null ? 9.81 : env.gravity;
  const Y = nx + 1, Z = Y * (ny + 1), n = Z * (nz + 1), F32 = () => new Float32Array(n), rnd = rng(s.seed * 31 + 11), out = [0, 0, 0];
  let u = F32(), v = F32(), w = F32(), a = F32(), b = F32(), c = F32(); const mu = F32(), mv = F32(), mw = F32(), wu = F32(), wv = F32(), ww = F32(), su = F32(), sv = F32(), sw = F32(), sd = F32(), still = F32(), dens = F32(), kind = new Uint8Array(n), idx = new Int32Array(n).fill(-1);
  // the points: place in cells, speed in metres a second
  let N = 0, cap = 1 << 15, X = new Float32Array(cap * 3), V = new Float32Array(cap * 3), id = new Uint32Array(cap), born = 0, rest = 0, now = 0, owed = 0, thrown = false; const MAX = 1.6e6;
  function add(x, y, z, vx, vy, vz) { if (N >= MAX) return; if (N === cap) { cap *= 2; const x2 = new Float32Array(cap * 3), v2 = new Float32Array(cap * 3), i2 = new Uint32Array(cap); x2.set(X); v2.set(V); i2.set(id); X = x2; V = v2; id = i2; } const q = N * 3; X[q] = x; X[q + 1] = y; X[q + 2] = z; V[q] = vx; V[q + 1] = vy; V[q + 2] = vz; id[N++] = born++; }
  const drop = (p) => { N--; const q = p * 3, l = N * 3; for (let k = 0; k < 3; k++) { X[q + k] = X[l + k]; V[q + k] = V[l + k]; } id[p] = id[N]; };
  // ---- solid things: the distance to them at every corner, and how fast they move
  function measure(q, field, t, dt) {
    const p0 = q.at && q.at(t); if (q.at) { if (!p0) return; q.body.setPose(p0[0], p0[1]); } const B = q.body, C = B.pos || [0, 0, 0], r = B.r + h * 3, lim = (m, o0, k) => (B.terrain ? [0, k] : [clamp(Math.floor((m - r - o0) / h), 0, k), clamp(Math.ceil((m + r - o0) / h), 0, k)]), [i0, i1] = lim(C[0], x0, nx), [j0, j1] = lim(C[1], y0, ny), [k0, k1] = lim(C[2], z0, nz);
    let vel = null, spin = null; const e = dt || 1 / fps, p1 = q.at && (q.at(t + e) || p0); if (p1) { vel = [0, 1, 2].map((k) => (p1[0][k] - p0[0][k]) / e); const d = H.qmul(p1[1], H.qinv(p0[1])), m = (d[3] < 0 ? -2 : 2) / e; spin = [d[0] * m, d[1] * m, d[2] * m]; }
    for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let i = i0, m = k * Z + j * Y + i0; i <= i1; i++, m++) { const x = x0 + i * h, y = y0 + j * h, z = z0 + k * h, d = B.hit(x, y, z, out, h * 3) / h; if (d >= field[m]) continue; field[m] = d;
      if (vel) { const X1 = x - C[0], Y1 = y - C[1], Z1 = z - C[2]; su[m] = vel[0] + spin[1] * Z1 - spin[2] * Y1; sv[m] = vel[1] + spin[2] * X1 - spin[0] * Z1; sw[m] = vel[2] + spin[0] * Y1 - spin[1] * X1; } else if (field === sd) su[m] = sv[m] = sw[m] = 0; }
  }
  const moving = solids.filter((q) => q.at); still.fill(9); for (const q of solids) if (!q.at) measure(q, still, 0, 0);
  const part = (a1, b1, c1, d1) => { let f = 0; const e = (p, q) => (p < 0 && q < 0 ? 0 : p >= 0 && q >= 0 ? 1 : p >= 0 ? p / (p - q) : q / (q - p)); f = (e(a1, b1) + e(c1, d1) + e(a1, c1) + e(b1, d1)) / 4; return f < 0.06 ? 0 : f; };   // how much of a cell's side is open
  let ready = false;
  function walls(t, dt) {
    if (ready && !moving.length) return; sd.set(still); su.fill(0); sv.fill(0); sw.fill(0); for (const q of moving) measure(q, sd, t, dt); ready = true;
    for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const m = k * Z + j * Y + i;
      wu[m] = j < ny && k < nz ? ((i === 0 || i === nx) ? (shut ? 0 : 1) : part(sd[m], sd[m + Y], sd[m + Z], sd[m + Y + Z])) : 0;
      wv[m] = i < nx && k < nz ? (j === 0 ? (env.floor != null || shut ? 0 : 1) : j === ny ? 1 : part(sd[m], sd[m + 1], sd[m + Z], sd[m + Z + 1])) : 0;
      ww[m] = i < nx && j < ny ? ((k === 0 || k === nz) ? (shut ? 0 : 1) : part(sd[m], sd[m + 1], sd[m + Y], sd[m + Y + 1])) : 0; }
  }
  const at8 = (f, x, y, z) => { x = x < 0 ? 0 : x > nx - 0.001 ? nx - 0.001 : x; y = y < 0 ? 0 : y > ny - 0.001 ? ny - 0.001 : y; z = z < 0 ? 0 : z > nz - 0.001 ? nz - 0.001 : z; const i = x | 0, j = y | 0, k = z | 0, m = k * Z + j * Y + i, p = x - i, q = y - j, r = z - k, p1 = 1 - p; return ((f[m] * p1 + f[m + 1] * p) * (1 - q) + (f[m + Y] * p1 + f[m + Y + 1] * p) * q) * (1 - r) + ((f[m + Z] * p1 + f[m + Z + 1] * p) * (1 - q) + (f[m + Z + Y] * p1 + f[m + Z + Y + 1] * p) * q) * r; };
  const inside = (x, y, z) => x > 0.02 && x < nx - 0.02 && y > 0.02 && y < ny - 0.02 && z > 0.02 && z < nz - 0.02;
  // ---- where the liquid comes from
  const free = (x, y, z) => at8(sd, x, y, z) > 0.1;
  function fill(test, vel) { for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) for (let e = 0; e < 8; e++) { const x = i + 0.25 + 0.5 * (e & 1) + (rnd() - 0.5) * 0.3, y = j + 0.25 + 0.5 * (e >> 1 & 1) + (rnd() - 0.5) * 0.3, z = k + 0.25 + 0.5 * (e >> 2) + (rnd() - 0.5) * 0.3; if (test(x, y, z) && free(x, y, z)) add(x, y, z, ...vel); } }
  function sources(t, dt) {
    if (!thrown && t >= s.start) { thrown = true; if (s.mode === "Block" && src) { const p = env.poseOf && env.poseOf(t); if (p) src.setPose(p.pos, p.q); const d = s.dir * H.D2R; fill((x, y, z) => src.hit(x0 + x * h, y0 + y * h, z0 + z * h, out, 0) < 0, [Math.sin(d) * s.push, 0, Math.cos(d) * s.push]); } }
    if (s.mode !== "Pour" || t < s.start || (s.stop > 0 && t >= s.stop)) return;
    // a round stream: as wide as the object, as fast as the amount needs
    const p = env.poseOf && env.poseOf(t), pos = p ? p.pos : [A.x, A.y, A.z], r = Math.max(h * 1.2, Math.min(A.sx, A.sz)), d = s.dir * H.D2R, e = s.tilt * H.D2R, D = [Math.sin(d) * Math.sin(e), -Math.cos(e), Math.cos(d) * Math.sin(e)], sp = Math.max(0.3, s.rate / 1000 / (Math.PI * r * r)), U0 = Math.abs(D[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], P = [U0[1] * D[2] - U0[2] * D[1], U0[2] * D[0] - U0[0] * D[2], U0[0] * D[1] - U0[1] * D[0]], l = Math.hypot(...P); for (let k = 0; k < 3; k++) P[k] /= l; const Q = [D[1] * P[2] - D[2] * P[1], D[2] * P[0] - D[0] * P[2], D[0] * P[1] - D[1] * P[0]];
    owed += s.rate / 1000 * dt / (h * h * h) * 8; const m = Math.floor(owed); owed -= m;
    for (let i = 0; i < m; i++) { const q = Math.sqrt((i + rnd()) / m) * r * 0.95, f = i * 2.39996 + rnd() * 0.5, back = rnd() * sp * dt, c1 = Math.cos(f) * q, s1 = Math.sin(f) * q, x = (pos[0] + P[0] * c1 + Q[0] * s1 + D[0] * back - x0) / h, y = (pos[1] + P[1] * c1 + Q[1] * s1 + D[1] * back - y0) / h, z = (pos[2] + P[2] * c1 + Q[2] * s1 + D[2] * back - z0) / h, j = 0.02 * sp; if (inside(x, y, z)) add(x, y, z, D[0] * sp + (rnd() - 0.5) * j, D[1] * sp + (rnd() - 0.5) * j, D[2] * sp + (rnd() - 0.5) * j); }
  }
  // ---- between points and grid
  function gather(f, m, ax, ay, az, e) { // spread one part of the speed over the sides of the cells
    f.fill(0); m.fill(0); for (let p = 0, q = 0; p < N; p++, q += 3) { let x = X[q] - ax, y = X[q + 1] - ay, z = X[q + 2] - az; if (x < 0) x = 0; if (y < 0) y = 0; if (z < 0) z = 0; const i = x | 0, j = y | 0, k = z | 0, r = k * Z + j * Y + i, d = V[q + e], fx = x - i, fy = y - j, fz = z - k, gx = 1 - fx, gy = 1 - fy, gz = 1 - fz;
      let t = gx * gy * gz; f[r] += t * d; m[r] += t; t = fx * gy * gz; f[r + 1] += t * d; m[r + 1] += t; t = gx * fy * gz; f[r + Y] += t * d; m[r + Y] += t; t = fx * fy * gz; f[r + Y + 1] += t * d; m[r + Y + 1] += t;
      t = gx * gy * fz; f[r + Z] += t * d; m[r + Z] += t; t = fx * gy * fz; f[r + Z + 1] += t * d; m[r + Z + 1] += t; t = gx * fy * fz; f[r + Z + Y] += t * d; m[r + Z + Y] += t; t = fx * fy * fz; f[r + Z + Y + 1] += t * d; m[r + Z + Y + 1] += t; }
    for (let i = 0; i < n; i++) if (m[i] > 1e-6) f[i] /= m[i]; else { f[i] = 0; m[i] = 0; }
  }
  function cells() { // which cells hold liquid, and how full they are
    kind.fill(0); dens.fill(0); for (let p = 0, q = 0; p < N; p++, q += 3) { kind[(X[q + 2] | 0) * Z + (X[q + 1] | 0) * Y + (X[q] | 0)] = 1; let x = X[q] - 0.5, y = X[q + 1] - 0.5, z = X[q + 2] - 0.5; if (x < 0) x = 0; if (y < 0) y = 0; if (z < 0) z = 0; const i = x | 0, j = y | 0, k = z | 0, r = k * Z + j * Y + i, fx = x - i, fy = y - j, fz = z - k, gx = 1 - fx, gy = 1 - fy, gz = 1 - fz;
      dens[r] += gx * gy * gz; dens[r + 1] += fx * gy * gz; dens[r + Y] += gx * fy * gz; dens[r + Y + 1] += fx * fy * gz; dens[r + Z] += gx * gy * fz; dens[r + Z + 1] += fx * gy * fz; dens[r + Z + Y] += gx * fy * fz; dens[r + Z + Y + 1] += fx * fy * fz; }
  }
  // ---- the pressure that keeps the liquid from being squeezed (conjugate gradients with an incomplete factorisation)
  let cell = new Int32Array(0), dg, px, py, pz, pre, P, r1, z1, s1, q1; const NB = [-1, 1, -Y, Y, -Z, Z];
  function press(dt) {
    let m = 0; for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = k * Z + j * Y + i; if (kind[q]) m++; } if (!m) return;
    if (cell.length < m) { const z = Math.ceil(m * 1.4); cell = new Int32Array(z); [dg, px, py, pz, pre, P, r1, z1, s1, q1] = Array.from({ length: 10 }, () => new Float64Array(z)); } idx.fill(-1); m = 0;
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = k * Z + j * Y + i; if (kind[q]) { idx[q] = m; cell[m++] = q; } }
    const S = (f, q, e1, e2) => (f[q] + f[q + e1] + f[q + e2] + f[q + e1 + e2]) / 4, over = 0.5 / Math.max(rest, 4);
    let big = 0; for (let e = 0; e < m; e++) { const q = cell[e], a0 = wu[q], a1 = wu[q + 1], b0 = wv[q], b1 = wv[q + Y], c0 = ww[q], c1 = ww[q + Z]; dg[e] = a0 + a1 + b0 + b1 + c0 + c1;
      const i = q % Y, k = (q / Z) | 0, j = ((q - k * Z) / Y) | 0; px[e] = i + 1 < nx && idx[q + 1] >= 0 ? -a1 : 0; py[e] = j + 1 < ny && idx[q + Y] >= 0 ? -b1 : 0; pz[e] = k + 1 < nz && idx[q + Z] >= 0 ? -c1 : 0;
      let d = a1 * u[q + 1] - a0 * u[q] + b1 * v[q + Y] - b0 * v[q] + c1 * w[q + Z] - c0 * w[q]; if (moving.length && dg[e] < 5.999) d += (1 - a1) * S(su, q + 1, Y, Z) - (1 - a0) * S(su, q, Y, Z) + (1 - b1) * S(sv, q + Y, 1, Z) - (1 - b0) * S(sv, q, 1, Z) + (1 - c1) * S(sw, q + Z, 1, Y) - (1 - c0) * S(sw, q, 1, Y);
      const crowd = dens[q] - rest; if (rest > 0 && crowd > 0) d -= Math.min(crowd * over, 0.5) * h / dt * 0.25;   // crowded cells push outwards, so no liquid gets lost
      // cells sealed in between solid things have no single answer; a hair of give keeps the pressure there from running off
      r1[e] = dg[e] > 1e-6 ? -d : 0; if (dg[e] < 1e-6) dg[e] = 1; else if (dg[e] < 5.999) dg[e] *= 1.001; P[e] = 0; big = Math.max(big, Math.abs(r1[e])); }
    if (big < 1e-9) return;
    for (let e = 0; e < m; e++) { const q = cell[e]; let d = dg[e]; const i = q % Y ? idx[q - 1] : -1, j = q >= Y ? idx[q - Y] : -1, k = q >= Z ? idx[q - Z] : -1; if (i >= 0) d -= (px[i] * pre[i]) ** 2 + 0.97 * px[i] * (py[i] + pz[i]) * pre[i] ** 2; if (j >= 0) d -= (py[j] * pre[j]) ** 2 + 0.97 * py[j] * (px[j] + pz[j]) * pre[j] ** 2; if (k >= 0) d -= (pz[k] * pre[k]) ** 2 + 0.97 * pz[k] * (px[k] + py[k]) * pre[k] ** 2; if (d < 0.25 * dg[e]) d = dg[e]; pre[e] = 1 / Math.sqrt(d); }
    const solve = () => { for (let e = 0; e < m; e++) { const q = cell[e], i = q % Y ? idx[q - 1] : -1, j = q >= Y ? idx[q - Y] : -1, k = q >= Z ? idx[q - Z] : -1; let t = r1[e]; if (i >= 0) t -= px[i] * pre[i] * q1[i]; if (j >= 0) t -= py[j] * pre[j] * q1[j]; if (k >= 0) t -= pz[k] * pre[k] * q1[k]; q1[e] = t * pre[e]; }
      for (let e = m - 1; e >= 0; e--) { const q = cell[e]; let t = q1[e]; if (px[e]) t -= px[e] * pre[e] * z1[idx[q + 1]]; if (py[e]) t -= py[e] * pre[e] * z1[idx[q + Y]]; if (pz[e]) t -= pz[e] * pre[e] * z1[idx[q + Z]]; z1[e] = t * pre[e]; } };
    solve(); let rho = 0; for (let e = 0; e < m; e++) { s1[e] = z1[e]; rho += z1[e] * r1[e]; }
    for (let it = 0; it < 90 && rho > 1e-300; it++) {
      for (let e = 0; e < m; e++) q1[e] = dg[e] * s1[e]; for (let e = 0; e < m; e++) { const q = cell[e]; let f; if (px[e]) { f = idx[q + 1]; q1[e] += px[e] * s1[f]; q1[f] += px[e] * s1[e]; } if (py[e]) { f = idx[q + Y]; q1[e] += py[e] * s1[f]; q1[f] += py[e] * s1[e]; } if (pz[e]) { f = idx[q + Z]; q1[e] += pz[e] * s1[f]; q1[f] += pz[e] * s1[e]; } }
      let t = 0; for (let e = 0; e < m; e++) t += q1[e] * s1[e]; if (!(t > 1e-300)) break; const al = rho / t; let top = 0; for (let e = 0; e < m; e++) { P[e] += al * s1[e]; r1[e] -= al * q1[e]; const x = Math.abs(r1[e]); if (x > top) top = x; } if (top < big * 1e-3) break;
      solve(); let nr = 0; for (let e = 0; e < m; e++) nr += z1[e] * r1[e]; const be = nr / rho; rho = nr; for (let e = 0; e < m; e++) s1[e] = z1[e] + be * s1[e]; }
    for (let e = 0; e < m; e++) { const q = cell[e], p = P[e]; u[q] -= p; u[q + 1] += p; v[q] -= p; v[q + Y] += p; w[q] -= p; w[q + Z] += p; }
  }
  const pass = new Uint8Array(n);
  function spread(f, m, open, layers) { // give the air next to the liquid the liquid's speed; sides inside solid things too
    for (let i = 0; i < n; i++) { pass[i] = m[i] > 0 && open[i] > 0 ? 1 : 0; if (!pass[i]) f[i] = 0; }
    for (let l = 0; l < layers; l++) { const v0 = l + 1; for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) for (let i = 0, q = k * Z + j * Y; i <= nx; i++, q++) { if (pass[q]) continue; let t = 0, e = 0, z; if (i > 0 && (z = pass[q - 1]) && z <= v0) { t += f[q - 1]; e++; } if (i < nx && (z = pass[q + 1]) && z <= v0) { t += f[q + 1]; e++; } if (j > 0 && (z = pass[q - Y]) && z <= v0) { t += f[q - Y]; e++; } if (j < ny && (z = pass[q + Y]) && z <= v0) { t += f[q + Y]; e++; } if (k > 0 && (z = pass[q - Z]) && z <= v0) { t += f[q - Z]; e++; } if (k < nz && (z = pass[q + Z]) && z <= v0) { t += f[q + Z]; e++; } if (e) { f[q] = t / e; pass[q] = v0 + 1; } } }
  }
  function thicken(dt) { // honey and paint: neighbours drag each other along, and solid things hold on
    const nu = Math.pow(s.thick / 100, 3) * 1.6 * dt / (h * h); if (nu < 1e-4) return;
    for (const [f, m, sol] of [[u, mu, su], [v, mv, sv], [w, mw, sw]]) { a.set(f); for (let it = 0; it < 24; it++) for (let col = 0; col < 2; col++) for (let k = 1; k < nz; k++) for (let j = 1; j < ny; j++) for (let i = 1 + ((j + k + col) & 1), q = k * Z + j * Y + i; i < nx; i += 2, q += 2) { if (!m[q]) continue; let t = a[q], e = 1; for (let d = 0; d < 6; d++) { const r = q + NB[d]; if (sd[r] < 0) { t += nu * sol[r]; e += nu; } else if (m[r]) { t += nu * f[r]; e += nu; } } if (j === 1 && env.floor != null) e += nu * 2; f[q] = t / e; } }
  }
  function sub(t, dt) {
    sources(t, dt); if (!N) return; walls(t, dt); gather(u, mu, 0, 0.5, 0.5, 0); gather(v, mv, 0.5, 0, 0.5, 1); gather(w, mw, 0.5, 0.5, 0, 2); cells();
    if (!rest) { let t1 = 0, e = 0; for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const q = k * Z + j * Y + i; if (kind[q] && kind[q - 1] && kind[q + 1] && kind[q - Y] && kind[q + Y] && kind[q - Z] && kind[q + Z]) { t1 += dens[q]; e++; } } rest = s.mode === "Pour" && !s.pool ? 8 : e > 20 ? t1 / e : 8; }
    a.set(u); b.set(v); c.set(w); const a0 = a, b0 = b, c0 = c; for (let i = 0; i < n; i++) if (mv[i] > 0) v[i] -= g * dt;
    if (s.thick > 0) { const ka = a0.slice(); thicken(dt); a.set(ka); } press(dt);
    // sides next to a moving thing take its speed where nothing is open
    if (moving.length) for (let q = 0; q < n; q++) { if (!wu[q] && sd[q] < 0) { u[q] = su[q]; } if (!wv[q] && sd[q] < 0) v[q] = sv[q]; if (!ww[q] && sd[q] < 0) w[q] = sw[q]; }
    const du = mu, dv = mv, dw = mw, keep = 0.985 * Math.pow(1 - s.thick / 100, 0.5); spread(u, mu, wu, 3); spread(v, mv, wv, 3); spread(w, mw, ww, 3);
    for (let i = 0; i < n; i++) { du[i] = du[i] > 0 && wu[i] > 0 ? u[i] - a0[i] : 0; dv[i] = dv[i] > 0 && wv[i] > 0 ? v[i] - b0[i] : 0; dw[i] = dw[i] > 0 && ww[i] > 0 ? w[i] - c0[i] : 0; }
    const k0 = dt / h;
    for (let p = N - 1; p >= 0; p--) { const q = p * 3; let x = X[q], y = X[q + 1], z = X[q + 2]; const U1 = at8(u, x, y - 0.5, z - 0.5), V1 = at8(v, x - 0.5, y, z - 0.5), W1 = at8(w, x - 0.5, y - 0.5, z), alone = kind[(z | 0) * Z + (y | 0) * Y + (x | 0)] && dens[(z | 0) * Z + (y | 0) * Y + (x | 0)] < rest * 0.12;
      if (alone) { V[q + 1] -= g * dt; } else { V[q] = U1 + keep * (V[q] + at8(du, x, y - 0.5, z - 0.5) - U1); V[q + 1] = V1 + keep * (V[q + 1] + at8(dv, x - 0.5, y, z - 0.5) - V1); V[q + 2] = W1 + keep * (V[q + 2] + at8(dw, x - 0.5, y - 0.5, z) - W1); }
      if (alone) { x += V[q] * k0; y += V[q + 1] * k0; z += V[q + 2] * k0; } else { const xm = x + U1 * k0 / 2, ym = y + V1 * k0 / 2, zm = z + W1 * k0 / 2; x += at8(u, xm, ym - 0.5, zm - 0.5) * k0; y += at8(v, xm - 0.5, ym, zm - 0.5) * k0; z += at8(w, xm - 0.5, ym - 0.5, zm) * k0; }
      const d = at8(sd, x, y, z); if (d < 0.12) { const e = 0.3; let gx = at8(sd, x + e, y, z) - at8(sd, x - e, y, z), gy = at8(sd, x, y + e, z) - at8(sd, x, y - e, z), gz = at8(sd, x, y, z + e) - at8(sd, x, y, z - e); const l = Math.hypot(gx, gy, gz); if (l > 1e-6) { gx /= l; gy /= l; gz /= l; x += gx * (0.12 - d); y += gy * (0.12 - d); z += gz * (0.12 - d); const vn = (V[q] - at8(su, x, y, z)) * gx + (V[q + 1] - at8(sv, x, y, z)) * gy + (V[q + 2] - at8(sw, x, y, z)) * gz; if (vn < 0) { V[q] -= vn * gx; V[q + 1] -= vn * gy; V[q + 2] -= vn * gz; } } }
      if (shut) { if (x < 0.03) { x = 0.03; if (V[q] < 0) V[q] = 0; } else if (x > nx - 0.03) { x = nx - 0.03; if (V[q] > 0) V[q] = 0; } if (z < 0.03) { z = 0.03; if (V[q + 2] < 0) V[q + 2] = 0; } else if (z > nz - 0.03) { z = nz - 0.03; if (V[q + 2] > 0) V[q + 2] = 0; } }
      if ((shut || env.floor != null) && y < 0.03) { y = 0.03; if (V[q + 1] < 0) V[q + 1] = 0; }
      if (y > ny - 0.03 && y < ny + 40 && shut) y = ny - 0.03; if (!(inside(x, y, z) || (shut || env.floor != null ? y <= 0.03 && x > 0 && x < nx && z > 0 && z < nz : false) || shut)) { drop(p); continue; } X[q] = x; X[q + 1] = y; X[q + 2] = z; }
  }
  // points that sit on top of each other are moved apart, once a frame
  function apart() {
    const M = 1.0, D = 0.42, cx = nx, cy = ny, cz = nz, size = cx * cy * cz, first = new Int32Array(size + 1), list = new Int32Array(N), ce = new Int32Array(N); for (let p = 0, q = 0; p < N; p++, q += 3) { const e = Math.min(cz - 1, X[q + 2] | 0) * cx * cy + Math.min(cy - 1, X[q + 1] | 0) * cx + Math.min(cx - 1, X[q] | 0); ce[p] = e; first[e + 1]++; } for (let e = 0; e < size; e++) first[e + 1] += first[e]; const fillAt = first.slice(); for (let p = 0; p < N; p++) list[fillAt[ce[p]]++] = p;
    for (let p = 0; p < N; p++) { const q = p * 3, i = ce[p] % cx, j = ((ce[p] / cx) | 0) % cy, k = (ce[p] / (cx * cy)) | 0, x = X[q], y = X[q + 1], z = X[q + 2], i0 = x - i < D ? -1 : 0, i1 = i + M - x < D ? 1 : 0, j0 = y - j < D ? -1 : 0, j1 = j + M - y < D ? 1 : 0, k0 = z - k < D ? -1 : 0, k1 = k + M - z < D ? 1 : 0;
      for (let c1 = Math.max(0, k + k0); c1 <= Math.min(cz - 1, k + k1); c1++) for (let b1 = Math.max(0, j + j0); b1 <= Math.min(cy - 1, j + j1); b1++) for (let a1 = Math.max(0, i + i0); a1 <= Math.min(cx - 1, i + i1); a1++) { const e = c1 * cx * cy + b1 * cx + a1; for (let f = first[e]; f < first[e + 1]; f++) { const r = list[f]; if (r <= p) continue; const m = r * 3, dx = X[m] - X[q], dy = X[m + 1] - X[q + 1], dz = X[m + 2] - X[q + 2], d2 = dx * dx + dy * dy + dz * dz; if (d2 >= D * D || d2 < 1e-10) continue; const d = Math.sqrt(d2), t = 0.35 * (D - d) / d; X[q] -= dx * t; X[q + 1] -= dy * t; X[q + 2] -= dz * t; X[m] += dx * t; X[m + 1] += dy * t; X[m + 2] += dz * t; } } }
    for (let p = 0, q = 0; p < N; p++, q += 3) { X[q] = clamp(X[q], 0.03, nx - 0.03); X[q + 1] = clamp(X[q + 1], 0.03, ny - 0.03); X[q + 2] = clamp(X[q + 2], 0.03, nz - 0.03); }
  }
  walls(0, 1 / fps); if (s.pool > 0) fill((x, y) => y * h < s.pool, [0, 0, 0]); sources(0, 1e-6);
  function step() {
    const T = 1 / fps; let sp = 0; for (let q = 0; q < N * 3; q++) { const x = Math.abs(V[q]); if (x > sp) sp = x; } if (s.mode === "Pour") sp = Math.max(sp, s.rate / 1000 / (Math.PI * Math.max(h * 1.2, Math.min(A.sx, A.sz)) ** 2)); sp += g * T; const k = clamp(Math.ceil(sp * T / h / 2.2), 1, 8); for (let i = 0; i < k; i++) sub(now + i * T / k, T / k); if (N) apart(); now += T;
  }
  const S = skinner(nx, ny, nz, s);
  return { step, frame: () => S(X, id, N, (x, y, z) => [at8(u, x, y - 0.5, z - 0.5), at8(v, x - 0.5, y, z - 0.5), at8(w, x - 0.5, y - 0.5, z)], V), get count() { return N; }, get litres() { return N / 8 * h * h * h * 1000; }, h, nx, ny, nz, min: [x0, y0, z0], points: () => X.subarray(0, N * 3) };
}

// ---- the skin. A frame = { n, m, P, N, V, I }: n points (place 0..65535 across the box with a margin of 2 cells, direction
// in 127ths, speed in cm/s) and m corners of triangles
const PAD = 2, BALL = (() => { const t = (1 + Math.sqrt(5)) / 2, p = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((v) => v.map((x) => x / Math.hypot(1, t))); let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const mid = new Map(), m = (a, b) => { const k = Math.min(a, b) + "," + Math.max(a, b); if (!mid.has(k)) { const v = [0, 1, 2].map((e) => p[a][e] + p[b][e]), l = Math.hypot(...v); mid.set(k, p.push(v.map((x) => x / l)) - 1); } return mid.get(k); }; f = f.flatMap(([a, b, c]) => { const x = m(a, b), y = m(b, c), z = m(c, a); return [[a, x, z], [b, y, x], [c, z, y], [x, y, z]]; }); return { p, f }; })();
function skinner(nx, ny, nz, s) {
  const Q = 2, W = (nx + PAD * 2) * Q + 1, Hh = (ny + PAD * 2) * Q + 1, D = (nz + PAD * 2) * Q + 1, WH = W * Hh, n = WH * D, wt = new Float32Array(n), sx = new Float32Array(n), sy = new Float32Array(n), sz = new Float32Array(n), ph = new Float32Array(n), tag = new Int32Array(n), cnt = new Uint8Array((nx + 2) * (ny + 2) * (nz + 2)), RR = 1.15 * Q, r2 = RR * RR, rad = 0.52 * Q, FAR = 0.7 * Q;
  let hot = new Int32Array(1 << 16); const mark = new Uint8Array(n);
  return (X, id, N, speed, V) => {
    let m = 0; const cy = nx + 2, cz = cy * (ny + 2); cnt.fill(0); for (let p = 0, q = 0; p < N; p++, q += 3) { const e = ((X[q + 2] | 0) + 1) * cz + ((X[q + 1] | 0) + 1) * cy + (X[q] | 0) + 1; if (cnt[e] < 250) cnt[e]++; }
    const lone = []; for (let p = 0, q = 0; p < N; p++, q += 3) {
      const e = ((X[q + 2] | 0) + 1) * cz + ((X[q + 1] | 0) + 1) * cy + (X[q] | 0) + 1; let near = 0; for (let k = -cz; k <= cz; k += cz) for (let j = -cy; j <= cy; j += cy) for (let i = -1; i < 2; i++) near += cnt[e + i + j + k] || 0; if (near < 6) { lone.push(p); continue; }
      const x = (X[q] + PAD) * Q, y = (X[q + 1] + PAD) * Q, z = (X[q + 2] + PAD) * Q; for (let k = Math.ceil(z - RR); k <= z + RR; k++) for (let j = Math.ceil(y - RR); j <= y + RR; j++) { const yz = (z - k) * (z - k) + (y - j) * (y - j); if (yz >= r2) continue; for (let i = Math.ceil(x - RR), f = k * WH + j * W + i; i <= x + RR; i++, f++) { const d = yz + (x - i) * (x - i); if (d >= r2) continue; let t = 1 - d / r2; t = t * t * t; if (!mark[f]) { mark[f] = 1; if (m === hot.length) { const h2 = new Int32Array(m * 2); h2.set(hot); hot = h2; } hot[m++] = f; } wt[f] += t; sx[f] += t * x; sy[f] += t * y; sz[f] += t * z; } } }
    ph.fill(FAR); for (let e = 0; e < m; e++) { const f = hot[e], i = f % W, k = (f / WH) | 0, j = ((f - k * WH) / W) | 0, a = wt[f]; ph[f] = Math.min(FAR, Math.hypot(i - sx[f] / a, j - sy[f] / a, k - sz[f] / a) - rad); wt[f] = sx[f] = sy[f] = sz[f] = 0; mark[f] = 0; }
    // a light blur takes the grain of the points out
    for (let e = 0; e < m; e++) { const f = hot[e]; sx[f] = ph[f] * 0.4 + (ph[f - 1] + ph[f + 1] + ph[f - W] + ph[f + W] + ph[f - WH] + ph[f + WH]) * 0.1; } for (let e = 0; e < m; e++) { const f = hot[e]; ph[f] = sx[f]; sx[f] = 0; }
    // surface nets: one point in every little cube the skin passes through
    const P = [], I = [], cube = new Set(); let c = 0; tag.fill(-1);
    for (let e = 0; e < m; e++) { const f0 = hot[e]; for (let d = 0; d < 8; d++) { const f = f0 - (d & 1) - (d & 2 ? W : 0) - (d & 4 ? WH : 0); if (tag[f] !== -1) continue; tag[f] = -2; let neg = 0; for (let v = 0; v < 8; v++) if (ph[f + (v & 1) + (v & 2 ? W : 0) + (v & 4 ? WH : 0)] < 0) neg |= 1 << v; if (!neg || neg === 255) continue;
      let ax = 0, ay = 0, az = 0, k = 0; for (let v = 0; v < 8; v++) for (let q = 0; q < 3; q++) { const o = 1 << q; if (v & o) continue; const r = v | o; if (((neg >> v) & 1) === ((neg >> r) & 1)) continue; const A = ph[f + (v & 1) + (v & 2 ? W : 0) + (v & 4 ? WH : 0)], B = ph[f + (r & 1) + (r & 2 ? W : 0) + (r & 4 ? WH : 0)], t = A / (A - B); ax += (v & 1) + (q === 0 ? t : 0); ay += (v >> 1 & 1) + (q === 1 ? t : 0); az += (v >> 2) + (q === 2 ? t : 0); k++; }
      const K = (f / WH) | 0, J = ((f - K * WH) / W) | 0; tag[f] = c++; P.push(f % W + ax / k, J + ay / k, K + az / k); } }
    for (let e = 0; e < m; e++) for (let q = 0; q < 3; q++) { const f = hot[e], st = q === 0 ? 1 : q === 1 ? W : WH, a1 = q === 0 ? W : q === 1 ? WH : 1, b1 = q === 0 ? WH : q === 1 ? 1 : W; for (const g0 of [f, f - st]) { const A = ph[g0] < 0, B = ph[g0 + st] < 0; if (A === B) continue; const key = g0 * 3 + q; if (cube.has(key)) continue; cube.add(key); const i0 = tag[g0], i1 = tag[g0 - a1], i2 = tag[g0 - a1 - b1], i3 = tag[g0 - b1]; if (i0 < 0 || i1 < 0 || i2 < 0 || i3 < 0) continue; if (A) I.push(i0, i1, i2, i0, i2, i3); else I.push(i0, i2, i1, i0, i3, i2); } }
    // smooth the points without shrinking (a step in, a step out)
    const G = new Float32Array(c * 3), k = new Uint16Array(c); for (const l of [0.55, -0.57, 0.55, -0.57, 0.5]) { G.fill(0); k.fill(0); for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = I[t + e], b = I[t + (e + 1) % 3]; G[a * 3] += P[b * 3]; G[a * 3 + 1] += P[b * 3 + 1]; G[a * 3 + 2] += P[b * 3 + 2]; k[a]++; } for (let a = 0; a < c; a++) if (k[a]) for (let e = 0; e < 3; e++) P[a * 3 + e] += l * (G[a * 3 + e] / k[a] - P[a * 3 + e]); }
    const total = c + lone.length * BALL.p.length * 2, oP = new Uint16Array(total * 3), oN = new Int8Array(total * 3), oV = new Int16Array(total * 3), oI = new Uint32Array(I.length + lone.length * BALL.f.length * 6), scale = [65535 / (W - 1), 65535 / (Hh - 1), 65535 / (D - 1)], cm = (v) => clamp(Math.round(v * 100), -32767, 32767); G.fill(0); oI.set(I);
    for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, d = I[t + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[d] - P[a], vy = P[d + 1] - P[a + 1], vz = P[d + 2] - P[a + 2], X1 = uy * vz - uz * vy, Y1 = uz * vx - ux * vz, Z1 = ux * vy - uy * vx; for (const e of [a, b, d]) { G[e] += X1; G[e + 1] += Y1; G[e + 2] += Z1; } }
    for (let a = 0; a < c; a++) { const q = a * 3, l = Math.hypot(G[q], G[q + 1], G[q + 2]) || 1, vel = speed(P[q] / Q - PAD, P[q + 1] / Q - PAD, P[q + 2] / Q - PAD); for (let e = 0; e < 3; e++) { oP[q + e] = clamp(P[q + e] * scale[e], 0, 65535); oN[q + e] = G[q + e] / l * 127; oV[q + e] = cm(vel[e]); } }
    // drops: every lone point is a big one with a small one beside it
    let o = c, i = I.length; for (const p of lone) for (let e = 0; e < 2; e++) { const q = p * 3, r = rng(id[p] * 7 + e + 1), size = (e ? 0.1 : 0.2) * (0.5 + r()) * Q, dx = e ? (r() - 0.5) * 1.6 : 0, dy = e ? (r() - 0.5) * 1.6 : 0, dz = e ? (r() - 0.5) * 1.6 : 0, C = [(X[q] + dx + PAD) * Q, (X[q + 1] + dy + PAD) * Q, (X[q + 2] + dz + PAD) * Q]; if (C[1] - size < PAD * Q) C[1] = PAD * Q + size * 0.4; for (const f of BALL.f) for (const v of f) oI[i++] = o + v; for (const v of BALL.p) { for (let d = 0; d < 3; d++) { oP[o * 3 + d] = clamp((C[d] + v[d] * size) * scale[d], 0, 65535); oN[o * 3 + d] = v[d] * 127; oV[o * 3 + d] = cm(V[q + d]); } o++; } }
    return { n: o, m: i, P: oP, N: oN, V: oV, I: oI };
  };
}
/* the skin of frame F, dt seconds later: { P, N, I, n, m } in world space. R = { min, h, nx, ny, nz }; reuse keeps the arrays */
function skin(R, F, dt, reuse) {
  const size = [(R.nx + PAD * 2) * R.h / 65535, (R.ny + PAD * 2) * R.h / 65535, (R.nz + PAD * 2) * R.h / 65535], at = [R.min[0] - PAD * R.h, R.min[1] - PAD * R.h, R.min[2] - PAD * R.h], k = (dt || 0) / 100, big = (a, C, n) => (a && a.length >= n ? a : new C(Math.ceil(n * 0.44) * 3)), P = big(reuse && reuse.P, Float32Array, F.n * 3), N = big(reuse && reuse.N, Float32Array, F.n * 3), I = big(reuse && reuse.I, Uint32Array, F.m);
  for (let i = 0; i < F.n * 3; i++) { const e = i % 3; P[i] = at[e] + F.P[i] * size[e] + F.V[i] * k; N[i] = F.N[i] / 127; }
  if (R.floor) for (let i = 1; i < F.n * 3; i += 3) { const u = (P[i] - R.min[1]) / R.h / 1.6; if (u < 1) { const e = u < 0 ? 0 : u; P[i] -= R.h * 0.55 * (1 - e * e * (3 - 2 * e)); } }   // what lies on the ground sits a hair into it: a gap of air under water would show as a dark mirror
  I.set(F.I.subarray(0, F.m)); return { P, N, I, n: F.n, m: F.m };
}
module.exports = { liquid, skin, MODES };
