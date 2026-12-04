// Figure Lab engine A, "Sketch Inflate": each drawn part outline is puffed into a rounded 3D shell.
// Height over a point d px inside the outline is the height of a sphere of radius R (the part's widest
// half-width) at that depth: h = puff * sqrt(2Rd - d^2). Front and back shells share the outline, so
// each part is closed. Your drawing is the texture: front of the atlas = the drawing, back half = the back view.
import { distanceField, bbox, makeMask } from "./mask.js";

export const HEIGHT_M = 1.6; // characters come out 1.6 m tall (GLB units are metres)

// 2D canvas px <-> 3D metres for a whole character
export function frameFor(masks, w, h) {
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (const m of masks) { const b = bbox(m); if (!b) continue; x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1 + 1); y1 = Math.max(y1, b.y1 + 1); }
  if (x1 <= x0) { x0 = 0; y0 = 0; x1 = w; y1 = h; }
  const s = HEIGHT_M / Math.max(1, y1 - y0), cx = (x0 + x1) / 2, ground = y1;
  // texture atlas: front drawing | mirrored back, padded to power-of-two size
  const pow2 = (n) => 2 ** Math.ceil(Math.log2(n));
  const texW = pow2(w * 2), texH = pow2(h);
  return { s, cx, ground, w, h, texW, texH, to3: (x, y, z = 0) => [(x - cx) * s, (ground - y) * s, z] };
}

function sample(d, w, h, x, y) {
  x = Math.max(0, Math.min(w - 1.001, x)); y = Math.max(0, Math.min(h - 1.001, y));
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, i = yi * w + xi;
  return d[i] * (1 - fx) * (1 - fy) + d[i + 1] * fx * (1 - fy) + d[i + w] * (1 - fx) * fy + d[i + w + 1] * fx * fy;
}

// One part -> { pos, uv, nrm, idx } in metres. opts: frame, puff (0.3..1.6), back (0..1.2 back depth), z0 (m), smooth (passes)
export function inflatePart(mask, opts) {
  const { w, h } = mask, F = opts.frame, d = distanceField(mask);
  let R = 0; for (let i = 0; i < d.length; i++) if (d[i] > R) R = d[i];
  const b = bbox(mask);
  if (!b || R < 1) return null;
  const puff = opts.puff ?? 1, back = opts.back ?? 1, z0 = opts.z0 ?? 0;
  const step = opts.step ?? Math.max(1.5, Math.min(5, R / 5));
  const gx0 = b.x0 - step, gy0 = b.y0 - step, nx = Math.ceil((b.x1 - b.x0 + 2 * step) / step) + 2, ny = Math.ceil((b.y1 - b.y0 + 2 * step) / step) + 2;
  const at = (i, j) => [gx0 + i * step + 0.5, gy0 + j * step + 0.5];
  const inside = new Uint8Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const [x, y] = at(i, j); inside[j * nx + i] = sample(d, w, h, x - 0.5, y - 0.5) > 0.5 ? 1 : 0; }
  const isIn = (i, j) => i >= 0 && j >= 0 && i < nx && j < ny && inside[j * nx + i];
  // grid vertex -> 2D position + depth below surface (0 on the outline)
  const vx = new Map(); const P2 = [], D = [], BND = [];
  const vid = (i, j) => {
    const k = j * nx + i; if (vx.has(k)) return vx.get(k);
    let [x, y] = at(i, j); let dd = sample(d, w, h, x - 0.5, y - 0.5);
    const edge = !(isIn(i - 1, j) && isIn(i + 1, j) && isIn(i, j - 1) && isIn(i, j + 1));
    if (edge) {
      // slide onto the outline along the distance gradient
      const gxv = sample(d, w, h, x + 0.5, y - 0.5) - sample(d, w, h, x - 1.5, y - 0.5);
      const gyv = sample(d, w, h, x - 0.5, y + 0.5) - sample(d, w, h, x - 0.5, y - 1.5);
      const gl = Math.hypot(gxv, gyv) || 1; const move = Math.max(0, dd - 0.5);
      x -= (gxv / gl) * move; y -= (gyv / gl) * move; dd = 0;
    }
    const id = P2.length; P2.push([x, y]); D.push(dd); BND.push(edge ? 1 : 0); vx.set(k, id); return id;
  };
  const tris = [];
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = isIn(i, j), bq = isIn(i + 1, j), c = isIn(i + 1, j + 1), e = isIn(i, j + 1), n = a + bq + c + e;
    if (n === 4) { tris.push([vid(i, j), vid(i, j + 1), vid(i + 1, j)], [vid(i + 1, j), vid(i, j + 1), vid(i + 1, j + 1)]); }
    else if (n === 3) {
      if (!a) tris.push([vid(i + 1, j), vid(i, j + 1), vid(i + 1, j + 1)]);
      else if (!bq) tris.push([vid(i, j), vid(i, j + 1), vid(i + 1, j + 1)]);
      else if (!c) tris.push([vid(i, j), vid(i, j + 1), vid(i + 1, j)]);
      else tris.push([vid(i, j), vid(i + 1, j + 1), vid(i + 1, j)]);
    }
  }
  if (!tris.length) return null;
  // vertices only used by triangles that have every corner on the outline would make flat fins: keep them, h=0 there is fine
  const n = P2.length, H = new Float32Array(n);
  for (let k = 0; k < n; k++) { const dd = Math.min(D[k], R); H[k] = BND[k] ? 0 : puff * Math.sqrt(Math.max(0, 2 * R * dd - dd * dd)); }
  // Laplacian smoothing of heights (outline stays at 0)
  const nb = Array.from({ length: n }, () => new Set());
  for (const t of tris) for (let a = 0; a < 3; a++) { nb[t[a]].add(t[(a + 1) % 3]); nb[t[a]].add(t[(a + 2) % 3]); }
  for (let pass = 0; pass < (opts.smooth ?? 2); pass++) {
    const H2 = H.slice();
    for (let k = 0; k < n; k++) { if (BND[k] || !nb[k].size) continue; let s = 0; for (const q of nb[k]) s += H[q]; H2[k] = H[k] * 0.5 + (s / nb[k].size) * 0.5; }
    H.set(H2);
  }
  // build front + back shells (back gets its own copy of the outline so it can use the back half of the texture)
  const pos = [], uv = [], idx = [];
  const sc = F.s;
  for (let k = 0; k < n; k++) { const p = F.to3(P2[k][0], P2[k][1], z0 + H[k] * sc); pos.push(...p); uv.push(P2[k][0] / F.texW, P2[k][1] / F.texH); }
  for (let k = 0; k < n; k++) { const p = F.to3(P2[k][0], P2[k][1], z0 - H[k] * sc * back); pos.push(...p); uv.push((w + (w - P2[k][0])) / F.texW, P2[k][1] / F.texH); }
  // winding: image y points down, 3D y up, so (a,b,c) in image order faces +Z after the flip
  for (const [a, bb, c] of tris) { idx.push(a, bb, c); idx.push(n + a, n + c, n + bb); }
  const out = { pos: new Float32Array(pos), uv: new Float32Array(uv), idx: new Uint32Array(idx), outline: BND, front: n };
  fixWinding(out);
  out.nrm = normals(out.pos, out.idx);
  // outline vertices: point the normal outward so silhouettes shade round, and weld front/back normals
  for (let k = 0; k < n; k++) if (BND[k]) {
    const ax = out.nrm[k * 3] + out.nrm[(n + k) * 3], ay = out.nrm[k * 3 + 1] + out.nrm[(n + k) * 3 + 1], l = Math.hypot(ax, ay);
    if (l < 1e-4) continue; // a fin with no clear outward side keeps its face normals
    for (const v of [k, n + k]) { out.nrm[v * 3] = ax / l; out.nrm[v * 3 + 1] = ay / l; out.nrm[v * 3 + 2] = 0; }
  }
  out.R = R; out.maxH = Math.max(...H) * sc;
  return out;
}

// make sure front-shell triangles face +Z (the viewer); flip everything if not
function fixWinding(m) {
  let s = 0;
  for (let t = 0; t < m.idx.length / 2; t += 3) {
    const a = m.idx[t] * 3, b = m.idx[t + 1] * 3, c = m.idx[t + 2] * 3, p = m.pos;
    s += (p[b] - p[a]) * (p[c + 1] - p[a + 1]) - (p[b + 1] - p[a + 1]) * (p[c] - p[a]);
  }
  if (s < 0) for (let t = 0; t < m.idx.length; t += 3) { const q = m.idx[t + 1]; m.idx[t + 1] = m.idx[t + 2]; m.idx[t + 2] = q; }
}

export function normals(pos, idx) {
  const n = new Float32Array(pos.length);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const i of [a, b, c]) { n[i] += nx; n[i + 1] += ny; n[i + 2] += nz; }
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]); if (l < 1e-9) { n[i] = 0; n[i + 1] = 0; n[i + 2] = 1; } else { n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; } }
  return n;
}

// Whole character: parts [{mask, puff, layer}] -> one merged mesh with a part id per vertex.
export function inflateCharacter(parts, opts = {}) {
  const masks = parts.map((p) => p.mask);
  const w = masks[0].w, h = masks[0].h, frame = frameFor(masks, w, h);
  const gap = opts.layerGap ?? 0.06; // metres between drawing layers
  const pos = [], uv = [], nrm = [], idx = [], part = [], info = [];
  parts.forEach((p, pi) => {
    const m = inflatePart(p.mask, { frame, puff: (opts.puff ?? 1) * (p.puff ?? 1), back: opts.back ?? 1, z0: (p.layer ?? 0) * gap, smooth: opts.smooth });
    if (!m) { info.push(null); return; }
    const base = pos.length / 3;
    pos.push(...m.pos); uv.push(...m.uv); nrm.push(...m.nrm);
    for (const i of m.idx) idx.push(base + i);
    for (let k = 0; k < m.pos.length / 3; k++) part.push(pi);
    info.push({ start: base, count: m.pos.length / 3, R: m.R, maxH: m.maxH, z0: (p.layer ?? 0) * gap });
  });
  return { frame, pos: new Float32Array(pos), uv: new Float32Array(uv), nrm: new Float32Array(nrm), idx: new Uint32Array(idx), part: new Uint16Array(part), info };
}

export { makeMask };
