// Figure Lab "Clean" tools: turn a dense, messy mesh (AI result, carved hull, overlapping inflated parts)
// into a tidy one. Every tool takes and returns { pos: Float32Array, idx: Uint32Array } in metres.
//   weld        merge vertices closer than eps, drop degenerate triangles
//   floaters    remove small disconnected bits
//   fillHoles   close open boundaries with a fan
//   smooth      Taubin smoothing (no shrinking)
//   remesh      voxel remesh: rebuild the surface as one clean, even, closed shell (like Blender's voxel remesh)
//   decimate    quadric edge-collapse down to a target triangle count
//   symmetrize  make the left and right halves match (mirror across x = 0)
// All plain JS, no native code, so it runs the same on Mac and Windows.

const key3 = (x, y, z) => x + "," + y + "," + z;

export function stats(m) {
  const n = m.pos.length / 3, tris = m.idx.length / 3, edges = new Map();
  for (let t = 0; t < m.idx.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = m.idx[t + k], b = m.idx[t + (k + 1) % 3], e = a < b ? a * n + b : b * n + a;
    edges.set(e, (edges.get(e) || 0) + 1);
  }
  let open = 0, nonManifold = 0; for (const c of edges.values()) { if (c === 1) open++; else if (c > 2) nonManifold++; }
  return { verts: n, tris, openEdges: open, nonManifoldEdges: nonManifold, closed: open === 0 && nonManifold === 0 };
}

export function weld(m, eps = 1e-5) {
  const n = m.pos.length / 3, map = new Int32Array(n), grid = new Map(), out = [];
  for (let v = 0; v < n; v++) {
    const x = m.pos[v * 3], y = m.pos[v * 3 + 1], z = m.pos[v * 3 + 2], k = key3(Math.round(x / eps), Math.round(y / eps), Math.round(z / eps));
    let id = grid.get(k); if (id === undefined) { id = out.length / 3; grid.set(k, id); out.push(x, y, z); }
    map[v] = id;
  }
  const idx = [];
  for (let t = 0; t < m.idx.length; t += 3) {
    const a = map[m.idx[t]], b = map[m.idx[t + 1]], c = map[m.idx[t + 2]];
    if (a !== b && b !== c && a !== c) idx.push(a, b, c);
  }
  return compact({ pos: new Float32Array(out), idx: new Uint32Array(idx) });
}

// drop unused vertices and renumber
export function compact(m) {
  const n = m.pos.length / 3, map = new Int32Array(n).fill(-1), pos = [], idx = new Uint32Array(m.idx.length);
  for (let i = 0; i < m.idx.length; i++) {
    const v = m.idx[i]; if (map[v] < 0) { map[v] = pos.length / 3; pos.push(m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2]); }
    idx[i] = map[v];
  }
  return { pos: new Float32Array(pos), idx };
}

// keep connected pieces with at least `minShare` of the biggest piece's triangles
export function floaters(m, minShare = 0.05) {
  const n = m.pos.length / 3, par = new Int32Array(n).map((_, i) => i);
  const find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  for (let t = 0; t < m.idx.length; t += 3) { const a = find(m.idx[t]), b = find(m.idx[t + 1]), c = find(m.idx[t + 2]); par[b] = a; par[find(c)] = a; }
  const size = new Map();
  for (let t = 0; t < m.idx.length; t += 3) { const r = find(m.idx[t]); size.set(r, (size.get(r) || 0) + 1); }
  const big = Math.max(...size.values()), idx = [];
  for (let t = 0; t < m.idx.length; t += 3) if (size.get(find(m.idx[t])) >= big * minShare) idx.push(m.idx[t], m.idx[t + 1], m.idx[t + 2]);
  return compact({ pos: m.pos, idx: new Uint32Array(idx) });
}

// close every open boundary loop with a fan around its centre
export function fillHoles(m, maxEdges = 5000) {
  const n = m.pos.length / 3, half = new Set();
  for (let t = 0; t < m.idx.length; t += 3) for (let k = 0; k < 3; k++) half.add(m.idx[t + k] * n + m.idx[t + (k + 1) % 3]);
  const next = new Map(); // boundary: a->b with no b->a; the hole runs b->a
  for (const h of half) { const a = Math.floor(h / n), b = h % n; if (!half.has(b * n + a)) next.set(b, a); }
  const pos = Array.from(m.pos), idx = Array.from(m.idx), seen = new Set(); let filled = 0;
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    const loop = []; let v = start;
    while (v !== undefined && !seen.has(v) && loop.length <= maxEdges) { seen.add(v); loop.push(v); v = next.get(v); }
    if (v !== start || loop.length < 3) continue;
    let cx = 0, cy = 0, cz = 0; for (const u of loop) { cx += m.pos[u * 3]; cy += m.pos[u * 3 + 1]; cz += m.pos[u * 3 + 2]; }
    const c = pos.length / 3; pos.push(cx / loop.length, cy / loop.length, cz / loop.length);
    for (let i = 0; i < loop.length; i++) idx.push(loop[i], loop[(i + 1) % loop.length], c);
    filled++;
  }
  return { pos: new Float32Array(pos), idx: new Uint32Array(idx), filled };
}

function neighbours(m) {
  const n = m.pos.length / 3, nb = Array.from({ length: n }, () => new Set());
  for (let t = 0; t < m.idx.length; t += 3) for (let k = 0; k < 3; k++) { const a = m.idx[t + k], b = m.idx[t + (k + 1) % 3]; nb[a].add(b); nb[b].add(a); }
  return nb.map((s) => Int32Array.from(s));
}

// Taubin lambda|mu smoothing: smooths bumps without shrinking the figure. mask (optional): per-vertex 0..1 strength
export function smooth(m, iterations = 4, mask = null) {
  const nb = neighbours(m), n = nb.length; let p = Float32Array.from(m.pos);
  const step = (f) => {
    const q = Float32Array.from(p);
    for (let v = 0; v < n; v++) {
      const N = nb[v]; if (!N.length) continue; const w = f * (mask ? mask[v] : 1); if (!w) continue;
      let x = 0, y = 0, z = 0; for (const u of N) { x += p[u * 3]; y += p[u * 3 + 1]; z += p[u * 3 + 2]; }
      q[v * 3] += w * (x / N.length - p[v * 3]); q[v * 3 + 1] += w * (y / N.length - p[v * 3 + 1]); q[v * 3 + 2] += w * (z / N.length - p[v * 3 + 2]);
    }
    p = q;
  };
  for (let i = 0; i < iterations; i++) { step(0.5); step(-0.53); }
  return { pos: p, idx: m.idx };
}

// Voxel remesh. cells = voxels along the figure's height. Inside/outside comes from the winding number along
// z rays, so overlapping closed shells (inflated parts) merge into one solid; open meshes fall back to parity.
export function remesh(m, cells = 128, opts = {}) {
  const P = m.pos; let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < P.length; i += 3) { x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); y0 = Math.min(y0, P[i + 1]); y1 = Math.max(y1, P[i + 1]); z0 = Math.min(z0, P[i + 2]); z1 = Math.max(z1, P[i + 2]); }
  const h = Math.max(y1 - y0, x1 - x0, z1 - z0) / cells, pad = 3;
  const ox = x0 - pad * h, oy = y0 - pad * h, oz = z0 - pad * h;
  const nx = Math.ceil((x1 - x0) / h) + 2 * pad + 1, ny = Math.ceil((y1 - y0) / h) + 2 * pad + 1, nz = Math.ceil((z1 - z0) / h) + 2 * pad + 1;
  const I = (i, j, k) => (k * ny + j) * nx + i, occ = new Float32Array(nx * ny * nz);
  const cols = new Map(); // column i,j -> [[z, delta]]
  for (let t = 0; t < m.idx.length; t += 3) {
    const a = m.idx[t] * 3, b = m.idx[t + 1] * 3, c = m.idx[t + 2] * 3;
    const ax = P[a], ay = P[a + 1], bx = P[b], by = P[b + 1], cx = P[c], cy = P[c + 1];
    const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay); // = normal z (x2)
    if (Math.abs(det) < 1e-14) continue;
    const delta = det < 0 ? 1 : -1; // walking +z: entering through a back face (normal -z) adds one
    const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - ox) / h)), i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - ox) / h));
    const j0 = Math.max(0, Math.ceil((Math.min(ay, by, cy) - oy) / h)), j1 = Math.min(ny - 1, Math.floor((Math.max(ay, by, cy) - oy) / h));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = ox + i * h, py = oy + j * h;
      const w1 = ((bx - px) * (cy - py) - (cx - px) * (by - py)) / det, w2 = ((cx - px) * (ay - py) - (ax - px) * (cy - py)) / det, w3 = 1 - w1 - w2;
      // half-open rule so a ray through a shared edge counts once
      if (w1 < 0 || w2 < 0 || w3 < 0 || (w1 === 0 && w2 === 0)) continue;
      const z = w1 * P[a + 2] + w2 * P[b + 2] + w3 * P[c + 2];
      const key = j * nx + i; let L = cols.get(key); if (!L) cols.set(key, (L = [])); L.push([z, delta]);
    }
  }
  for (const [key, L] of cols) {
    const i = key % nx, j = (key / nx) | 0; L.sort((p, q) => p[0] - q[0]);
    let total = 0; for (const [, d] of L) total += d;
    let w = 0, li = 0, parity = 0;
    for (let k = 0; k < nz; k++) {
      const z = oz + k * h;
      while (li < L.length && L[li][0] <= z) { w += L[li][1]; parity ^= 1; li++; }
      if (total === 0 ? w !== 0 : parity) occ[I(i, j, k)] = 1;
    }
  }
  // close pinholes, then soften one step so the surface comes out round, not stepped
  let f = occ;
  for (let pass = 0; pass < (opts.soften ?? 1); pass++) {
    for (const o of [1, nx, nx * ny]) {
      const g = new Float32Array(f.length);
      for (let i = o; i < f.length - o; i++) g[i] = (f[i - o] + f[i] + f[i + o]) / 3;
      f = g;
    }
  }
  const out = surfaceNets(f, nx, ny, nz, 0.5, (p) => [ox + p[0] * h, oy + p[1] * h, oz + p[2] * h]);
  return manifold(floaters(out, opts.keep ?? 0.02));
}

// Surface Nets on a density grid (inside > iso). toWorld maps grid coords to metres.
// Triangles face out of the solid.
export function surfaceNets(f, nx, ny, nz, iso, toWorld) {
  const I = (i, j, k) => (k * ny + j) * nx + i, vid = new Int32Array(nx * ny * nz).fill(-1), P = [];
  const corner = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const v = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let pos = 0; for (let c = 0; c < 8; c++) { v[c] = f[I(i + corner[c][0], j + corner[c][1], k + corner[c][2])] - iso; if (v[c] > 0) pos++; }
    if (!pos || pos === 8) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of edges) {
      if ((v[a] > 0) === (v[b] > 0)) continue;
      const t = v[a] / (v[a] - v[b]), A = corner[a], B = corner[b];
      sx += A[0] + (B[0] - A[0]) * t; sy += A[1] + (B[1] - A[1]) * t; sz += A[2] + (B[2] - A[2]) * t; n++;
    }
    vid[I(i, j, k)] = P.length / 3; P.push(...toWorld([i + sx / n, j + sy / n, k + sz / n]));
  }
  const idx = [];
  const quad = (q, flip) => { if (q.some((x) => x < 0)) return; const [a, b, c, d] = flip ? [q[3], q[2], q[1], q[0]] : q; idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const inside = f[I(i, j, k)] > iso;
    // the edge from (i,j,k) along each axis crosses the surface: join the 4 cells around it
    if ((f[I(i + 1, j, k)] > iso) !== inside) quad([vid[I(i, j - 1, k - 1)], vid[I(i, j, k - 1)], vid[I(i, j, k)], vid[I(i, j - 1, k)]], !inside);
    if ((f[I(i, j + 1, k)] > iso) !== inside) quad([vid[I(i - 1, j, k - 1)], vid[I(i - 1, j, k)], vid[I(i, j, k)], vid[I(i, j, k - 1)]], !inside);
    if ((f[I(i, j, k + 1)] > iso) !== inside) quad([vid[I(i - 1, j - 1, k)], vid[I(i, j - 1, k)], vid[I(i, j, k)], vid[I(i - 1, j, k)]], !inside);
  }
  return { pos: new Float32Array(P), idx: new Uint32Array(idx) };
}

// Surface Nets can join two sheets of surface along one edge where the voxels only touch corner to corner.
// Cut the triangles around such edges out, close the holes, and repeat until every edge has two triangles.
export function manifold(m, rounds = 6) {
  for (let r = 0; r < rounds; r++) {
    const n = m.pos.length / 3, cnt = new Map(), ek = (a, b) => (a < b ? a * n + b : b * n + a);
    for (let t = 0; t < m.idx.length; t += 3) for (let k = 0; k < 3; k++) { const e = ek(m.idx[t + k], m.idx[t + (k + 1) % 3]); cnt.set(e, (cnt.get(e) || 0) + 1); }
    const badV = new Set(); for (const [e, c] of cnt) if (c > 2) { badV.add(Math.floor(e / n)); badV.add(e % n); }
    if (!badV.size) return m;
    const idx = [];
    for (let t = 0; t < m.idx.length; t += 3) if (!badV.has(m.idx[t]) && !badV.has(m.idx[t + 1]) && !badV.has(m.idx[t + 2])) idx.push(m.idx[t], m.idx[t + 1], m.idx[t + 2]);
    m = fillHoles(compact({ pos: m.pos, idx: new Uint32Array(idx) }));
  }
  return m;
}

// signed volume (> 0 when triangles face outward)
export function volume(m) {
  let s = 0; const p = m.pos;
  for (let t = 0; t < m.idx.length; t += 3) {
    const a = m.idx[t] * 3, b = m.idx[t + 1] * 3, c = m.idx[t + 2] * 3;
    s += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return s / 6;
}

// Quadric edge-collapse decimation (Garland-Heckbert) to about `target` triangles.
export function decimate(m, target) {
  const pos = Float32Array.from(m.pos), n = pos.length / 3, F = Uint32Array.from(m.idx), nf = F.length / 3;
  if (nf <= target) return { pos, idx: F };
  const Q = new Float64Array(n * 10), dead = new Uint8Array(nf), vf = Array.from({ length: n }, () => []);
  const plane = (f) => {
    const a = F[f * 3] * 3, b = F[f * 3 + 1] * 3, c = F[f * 3 + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz);
    if (l < 1e-20) return null; nx /= l; ny /= l; nz /= l; return [nx, ny, nz, -(nx * pos[a] + ny * pos[a + 1] + nz * pos[a + 2]), l];
  };
  for (let f = 0; f < nf; f++) {
    for (let k = 0; k < 3; k++) vf[F[f * 3 + k]].push(f);
    const p = plane(f); if (!p) continue; const [a, b, c, d] = p, w = p[4];
    const q = [a * a, a * b, a * c, a * d, b * b, b * c, b * d, c * c, c * d, d * d];
    for (let k = 0; k < 3; k++) { const o = F[f * 3 + k] * 10; for (let i = 0; i < 10; i++) Q[o + i] += q[i] * w; }
  }
  // boundary edges get a strong perpendicular plane so open edges keep their shape
  const err = (q, x, y, z) => q[0] * x * x + 2 * q[1] * x * y + 2 * q[2] * x * z + 2 * q[3] * x + q[4] * y * y + 2 * q[5] * y * z + 2 * q[6] * y + q[7] * z * z + 2 * q[8] * z + q[9];
  const stamp = new Int32Array(n);
  const heap = []; // binary min-heap of [cost, a, b, stampA, stampB, x, y, z]
  const push = (e) => { heap.push(e); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let s = i; if (l < heap.length && heap[l][0] < heap[s][0]) s = l; if (r < heap.length && heap[r][0] < heap[s][0]) s = r; if (s === i) break; [heap[s], heap[i]] = [heap[i], heap[s]]; i = s; } } return top; };
  const qsum = new Float64Array(10);
  const consider = (a, b) => {
    for (let i = 0; i < 10; i++) qsum[i] = Q[a * 10 + i] + Q[b * 10 + i];
    const cands = [[pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2]], [pos[b * 3], pos[b * 3 + 1], pos[b * 3 + 2]], [(pos[a * 3] + pos[b * 3]) / 2, (pos[a * 3 + 1] + pos[b * 3 + 1]) / 2, (pos[a * 3 + 2] + pos[b * 3 + 2]) / 2]];
    let best = null; for (const c of cands) { const e = err(qsum, c[0], c[1], c[2]); if (!best || e < best[0]) best = [e, ...c]; }
    push([Math.max(0, best[0]), a, b, stamp[a], stamp[b], best[1], best[2], best[3]]);
  };
  const seenE = new Set();
  for (let f = 0; f < nf; f++) for (let k = 0; k < 3; k++) {
    const a = F[f * 3 + k], b = F[f * 3 + (k + 1) % 3], key = a < b ? a * n + b : b * n + a;
    if (!seenE.has(key)) { seenE.add(key); consider(a, b); }
  }
  let live = nf;
  const ring = (v) => { const s = new Set(); for (const f of vf[v]) if (!dead[f]) for (let k = 0; k < 3; k++) s.add(F[f * 3 + k]); s.delete(v); return s; };
  const fnorm = (f, sub, x, y, z) => {
    const P3 = (k) => { const v = F[f * 3 + k]; return v === sub ? [x, y, z] : [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]]; };
    const A = P3(0), B = P3(1), C = P3(2), u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    return [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  };
  while (live > target && heap.length) {
    const [, a, b, sa, sb, x, y, z] = pop();
    if (stamp[a] !== sa || stamp[b] !== sb || a === b) continue;
    const ra = ring(a); if (!ra.has(b)) continue;
    const rb = ring(b); let common = 0; for (const v of ra) if (rb.has(v)) common++;
    if (common !== 2) continue; // keeps the surface manifold
    // reject collapses that flip a triangle
    let ok = true;
    for (const v of [a, b]) for (const f of vf[v]) {
      if (dead[f]) continue; const ids = [F[f * 3], F[f * 3 + 1], F[f * 3 + 2]]; if (ids.includes(a) && ids.includes(b)) continue;
      const n0 = fnorm(f, -1, 0, 0, 0), n1 = fnorm(f, v, x, y, z);
      const l0 = Math.hypot(...n0), l1 = Math.hypot(...n1);
      if (l1 < 1e-14 || (n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2]) / (l0 * l1 || 1) < 0.2) { ok = false; break; }
    }
    if (!ok) continue;
    // collapse b into a
    pos[a * 3] = x; pos[a * 3 + 1] = y; pos[a * 3 + 2] = z;
    for (let i = 0; i < 10; i++) Q[a * 10 + i] += Q[b * 10 + i];
    for (const f of vf[b]) {
      if (dead[f]) continue; const ids = [F[f * 3], F[f * 3 + 1], F[f * 3 + 2]];
      if (ids.includes(a)) { dead[f] = 1; live--; continue; }
      for (let k = 0; k < 3; k++) if (F[f * 3 + k] === b) F[f * 3 + k] = a;
      vf[a].push(f);
    }
    vf[b] = []; stamp[a]++; stamp[b] = -1;
    vf[a] = vf[a].filter((f) => !dead[f]);
    for (const v of ring(a)) consider(a, v);
  }
  const idx = []; for (let f = 0; f < nf; f++) if (!dead[f]) idx.push(F[f * 3], F[f * 3 + 1], F[f * 3 + 2]);
  return compact({ pos, idx: new Uint32Array(idx) });
}

// Mirror symmetry across x = 0: each vertex moves halfway toward the mirror image of its nearest
// opposite-side partner. side: "both" (average), "left" (figure's left, +x, wins) or "right".
export function symmetrize(m, side = "both", iterations = 5) {
  let p = Float32Array.from(m.pos); const n = p.length / 3;
  let ext = 0; for (let i = 0; i < p.length; i += 3) ext = Math.max(ext, Math.abs(p[i]), Math.abs(p[i + 1]), Math.abs(p[i + 2]));
  const cell = ext / 64 || 1;
  for (let it = 0; it < iterations; it++) {
    const grid = new Map(), K = (x, y, z) => key3(Math.floor(x / cell), Math.floor(y / cell), Math.floor(z / cell));
    for (let v = 0; v < n; v++) { const k = K(p[v * 3], p[v * 3 + 1], p[v * 3 + 2]); let L = grid.get(k); if (!L) grid.set(k, (L = [])); L.push(v); }
    const nearest = (x, y, z) => {
      const cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell); let best = -1, bd = Infinity;
      for (let r = 1; r <= 12 && best < 0; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) for (let dz = -r; dz <= r; dz++) {
        if (r > 1 && Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) < r) continue; // shell only
        const L = grid.get(key3(cx + dx, cy + dy, cz + dz)); if (!L) continue;
        for (const u of L) { const d = (p[u * 3] - x) ** 2 + (p[u * 3 + 1] - y) ** 2 + (p[u * 3 + 2] - z) ** 2; if (d < bd) { bd = d; best = u; } }
      }
      return best;
    };
    const q = Float32Array.from(p);
    for (let v = 0; v < n; v++) {
      const x = p[v * 3]; if ((side === "left" && x > 0) || (side === "right" && x < 0)) continue;
      const u = nearest(-x, p[v * 3 + 1], p[v * 3 + 2]); if (u < 0) continue;
      const mx = -p[u * 3], my = p[u * 3 + 1], mz = p[u * 3 + 2], t = side === "both" ? 0.5 : 1;
      q[v * 3] = x + (mx - x) * t; q[v * 3 + 1] += (my - p[v * 3 + 1]) * t; q[v * 3 + 2] += (mz - p[v * 3 + 2]) * t;
    }
    p = q;
  }
  return { pos: p, idx: m.idx };
}

// One-click "Clean up" recipe: weld -> remove bits -> fill holes -> voxel remesh -> smooth -> decimate (-> mirror)
export function cleanUp(m, opts = {}) {
  let r = weld(m, opts.eps ?? 1e-5);
  r = floaters(r, opts.keep ?? 0.02);
  r = fillHoles(r);
  r = remesh(r, opts.cells ?? 128);
  if (opts.symmetry) r = symmetrize(r, opts.symmetry === true ? "both" : opts.symmetry);
  r = smooth(r, opts.smooth ?? 3);
  if (opts.target) r = decimate(r, opts.target);
  return r;
}
