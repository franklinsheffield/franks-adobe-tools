// Figure Lab engine B, "Turnaround": front + side (+ optional top) drawings carved into one 3D shape.
// Each view's silhouette is pushed straight through a block of voxels; what survives every view is the figure
// (a visual hull). The voxels are softened and meshed with Surface Nets, then coloured by projecting each view
// back onto the faces that look toward it.
//   front: x across, y down (the usual drawing)
//   side:  the figure seen from its right, facing right: page x = depth (+ = front of the figure), y down
//   top:   seen from above, front of the figure toward the bottom of the page: page x = x, page y = depth (+ = front)
import { bbox } from "./mask.js";
import { normals, HEIGHT_M } from "./inflate.js";

const pow2 = (n) => 2 ** Math.ceil(Math.log2(n));

export function carve(views, opts = {}) {
  const { front, side, top } = views;
  if (!front || !side) throw new Error("Turnaround needs at least a front and a side view");
  const fb = bbox(front), sb = bbox(side), tb = top ? bbox(top) : null;
  if (!fb || !sb) throw new Error("Front and side views need a filled shape");
  const Hpx = fb.y1 - fb.y0 + 1, Wpx = fb.x1 - fb.x0 + 1;
  // side view is scaled so its height matches the front; its width becomes the depth
  const ss = Hpx / (sb.y1 - sb.y0 + 1), Dpx = (sb.x1 - sb.x0 + 1) * ss;
  const N = opts.res ?? 96, vs = Hpx / N; // voxel size in front-view px
  const nx = Math.ceil(Wpx / vs) + 4, ny = N + 4, nz = Math.ceil(Dpx / vs) + 4;
  const occ = new Float32Array(nx * ny * nz), I = (x, y, z) => (z * ny + y) * nx + x;
  const inMask = (m, x, y) => { x = Math.round(x); y = Math.round(y); return x >= 0 && y >= 0 && x < m.w && y < m.h && m.data[y * m.w + x]; };
  // voxel centre -> page coordinates in each view
  const fx = (i) => fb.x0 + (i - 2 + 0.5) * vs, fy = (j) => fb.y0 + (j - 2 + 0.5) * vs;
  const depth = (k) => (k - 2 + 0.5) * vs; // 0 = back of the figure, Dpx = front
  const sx = (k) => sb.x0 + depth(k) / ss, sy = (j) => sb.y0 + (fy(j) - fb.y0) / ss;
  const ts = tb ? Wpx / (tb.x1 - tb.x0 + 1) : 1;
  const tx = (i) => tb.x0 + (fx(i) - fb.x0) / ts, ty = (k) => tb.y0 + (depth(k) / Dpx) * (tb.y1 - tb.y0 + 1);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) {
    if (!inMask(side, sx(k), sy(j))) continue;
    for (let i = 0; i < nx; i++) if (inMask(front, fx(i), fy(j)) && (!tb || inMask(top, tx(i), ty(k)))) occ[I(i, j, k)] = 1;
  }
  // soften (separable box blur) so the hull's flat faces round off
  let f = occ;
  for (let pass = 0; pass < (opts.soften ?? 2); pass++) {
    for (const [dx, dy, dz] of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
      const g = new Float32Array(f.length);
      for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
        const c = I(i, j, k), o = dx + dy * nx + dz * nx * ny; g[c] = (f[c - o] + f[c] + f[c + o]) / 3;
      }
      f = g;
    }
  }
  // Surface Nets at iso 0.5
  const iso = 0.5, vid = new Int32Array(nx * ny * nz).fill(-1), P = [];
  const corner = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const v = corner.map(([a, b, c]) => f[I(i + a, j + b, k + c)] - iso);
    let pos = 0, neg = 0; for (const x of v) x > 0 ? pos++ : neg++;
    if (!pos || !neg) continue;
    let sx2 = 0, sy2 = 0, sz2 = 0, n = 0;
    for (const [a, b] of edges) {
      if ((v[a] > 0) === (v[b] > 0)) continue;
      const t = v[a] / (v[a] - v[b]), A = corner[a], B = corner[b];
      sx2 += A[0] + (B[0] - A[0]) * t; sy2 += A[1] + (B[1] - A[1]) * t; sz2 += A[2] + (B[2] - A[2]) * t; n++;
    }
    vid[I(i, j, k)] = P.length; P.push([i + sx2 / n, j + sy2 / n, k + sz2 / n]);
  }
  const quads = [];
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = f[I(i, j, k)] > iso;
    // edge along +x from (i,j,k): cells sharing it are (i, j-1..j, k-1..k)
    for (const [ax, c] of [[0, [[0, -1, -1], [0, 0, -1], [0, 0, 0], [0, -1, 0]]], [1, [[-1, 0, -1], [0, 0, -1], [0, 0, 0], [-1, 0, 0]]], [2, [[-1, -1, 0], [0, -1, 0], [0, 0, 0], [-1, 0, 0]]]]) {
      const n2 = ax === 0 ? I(i + 1, j, k) : ax === 1 ? I(i, j + 1, k) : I(i, j, k + 1);
      if (n2 >= f.length) continue;
      const b = f[n2] > iso; if (a === b) continue;
      const q = c.map(([di, dj, dk]) => vid[I(i + di, j + dj, k + dk)]);
      if (q.some((x) => x < 0)) continue;
      quads.push(a ? q : q.slice().reverse(), ax);
    }
  }
  // voxel -> metres (same frame as inflate: 1.6 m tall, feet at 0, centred on x and depth)
  const s = HEIGHT_M / Hpx, cx = fb.x0 + Wpx / 2;
  const to3 = (p) => [(fb.x0 + (p[0] - 2 + 0.5) * vs - cx) * s, (fb.y1 + 1 - (fb.y0 + (p[1] - 2 + 0.5) * vs)) * s, ((p[2] - 2 + 0.5) * vs - Dpx / 2) * s];
  const pos3 = P.map(to3);
  // triangles, each oriented so its normal points out of the solid (against the density gradient).
  // Voxel y runs down the page and 3D Y runs up, so the gradient's y flips on the way.
  const tris = [];
  const F3 = (x, y, z) => f[I(Math.max(0, Math.min(nx - 1, x)), Math.max(0, Math.min(ny - 1, y)), Math.max(0, Math.min(nz - 1, z)))];
  for (let q = 0; q < quads.length; q += 2) {
    const [a, b, c, d] = quads[q];
    for (const t of [[a, b, c], [a, c, d]]) {
      const A = pos3[t[0]], B = pos3[t[1]], C = pos3[t[2]];
      const n = [(B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]), (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]), (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])];
      const pc = [0, 1, 2].map((k) => (P[t[0]][k] + P[t[1]][k] + P[t[2]][k]) / 3), x = Math.round(pc[0]), y = Math.round(pc[1]), z = Math.round(pc[2]);
      const g = [F3(x + 1, y, z) - F3(x - 1, y, z), -(F3(x, y + 1, z) - F3(x, y - 1, z)), F3(x, y, z + 1) - F3(x, y, z - 1)];
      tris.push(n[0] * g[0] + n[1] * g[1] + n[2] * g[2] > 0 ? [t[0], t[2], t[1]] : t);
    }
  }
  // per-face projection: each triangle takes its colour from the view it faces most; vertices are split per view
  const W2 = front.w, H2 = front.h, texW = pow2(W2 * 2), texH = pow2(H2 * 2);
  const flatN = normals(new Float32Array(pos3.flat()), new Uint32Array(tris.flat()));
  const views2 = { front: 0, back: 1, side: 2, top: 3 };
  const keyMap = new Map(), pos = [], uv = [], idx = [], src = [];
  const uvOf = (p3, view) => {
    // page coordinates for this view; atlas: [front | back] over [side | top]
    const px = p3[0] / s + cx, py = fb.y1 + 1 - p3[1] / s, dz = p3[2] / s + Dpx / 2;
    if (view === 0) return [px / texW, py / texH];
    if (view === 1) return [(W2 + (W2 - px)) / texW, py / texH];
    if (view === 2) return [(sb.x0 + dz / ss) / texW, (H2 + sb.y0 + (py - fb.y0) / ss) / texH];
    return [(W2 + (tb ? tx(0) - fx(0) / ts + px / ts : px)) / texW, (H2 + (tb ? tb.y0 + (dz / Dpx) * (tb.y1 - tb.y0 + 1) : 0)) / texH];
  };
  for (const t of tris) {
    // face normal
    let nx2 = 0, ny2 = 0, nz2 = 0; for (const v of t) { nx2 += flatN[v * 3]; ny2 += flatN[v * 3 + 1]; nz2 += flatN[v * 3 + 2]; }
    const ax = Math.abs(nx2), ay = Math.abs(ny2), az = Math.abs(nz2);
    const view = az >= ax && az >= ay ? (nz2 > 0 ? 0 : 1) : ax >= ay ? 2 : (tb && ny2 > 0 ? 3 : nz2 >= 0 ? 0 : 1);
    for (const v of t) {
      const key = v * 4 + view; let id = keyMap.get(key);
      if (id === undefined) { id = pos.length / 3; keyMap.set(key, id); pos.push(...pos3[v]); uv.push(...uvOf(pos3[v], view)); src.push(v); }
      idx.push(id);
    }
  }
  const P32 = new Float32Array(pos), IDX = new Uint32Array(idx);
  // smooth normals across the split seams: average by source vertex
  const nAll = normals(new Float32Array(pos3.flat()), new Uint32Array(tris.flat())), nrm = new Float32Array(pos.length);
  src.forEach((v, i) => nrm.set([nAll[v * 3], nAll[v * 3 + 1], nAll[v * 3 + 2]], i * 3));
  const frame = { s, cx, ground: fb.y1 + 1, w: W2, h: H2, texW, texH, layout: "turnaround", to3: (x, y, z = 0) => [(x - cx) * s, (fb.y1 + 1 - y) * s, z] };
  return { frame, pos: P32, uv: new Float32Array(uv), nrm, idx: IDX, voxels: [nx, ny, nz] };
}

// Give every vertex of a mesh that was not built part by part (turnaround, AI) the drawn part it sits in,
// seen from the front. Lets the same rig and skinning work on any mesh.
export function assignParts(mesh, parts) {
  const F = mesh.frame, n = mesh.pos.length / 3, part = new Uint16Array(n);
  const order = parts.map((p, i) => i).sort((a, b) => (parts[b].layer ?? 0) - (parts[a].layer ?? 0));
  for (let v = 0; v < n; v++) {
    const x = Math.round(mesh.pos[v * 3] / F.s + F.cx), y = Math.round(F.ground - mesh.pos[v * 3 + 1] / F.s);
    let hit = -1;
    for (const pi of order) { const m = parts[pi].mask; if (x >= 0 && y >= 0 && x < m.w && y < m.h && m.data[y * m.w + x]) { hit = pi; break; } }
    if (hit < 0) { // nearest part centre
      let bd = Infinity; parts.forEach((p, pi) => { const b = bbox(p.mask); if (!b) return; const d = Math.hypot((b.x0 + b.x1) / 2 - x, (b.y0 + b.y1) / 2 - y); if (d < bd) { bd = d; hit = pi; } });
    }
    part[v] = Math.max(0, hit);
  }
  mesh.part = part;
  mesh.info = parts.map(() => ({ z0: 0 }));
  return mesh;
}
