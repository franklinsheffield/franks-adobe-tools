// Figure Lab texture re-projection: paint the flat-colour turnaround drawings back onto any mesh
// (a cleaned AI result, a remeshed hull). Each triangle takes its colour from the drawn view it faces most,
// so colours stay crisp and on-model instead of the noisy bakes AI models make.
// Atlas layout (same as Turnaround): [front | back] over [side | top], each view a W x H page.
//   front: page x = figure x (frame), back: drawn from behind, so page x is mirrored,
//   side: the figure seen from its right (page x = depth, + = front), top: seen from above (optional).
import { normals } from "./inflate.js";

const pow2 = (n) => 2 ** Math.ceil(Math.log2(n));

// mesh: { pos, idx } in the figure frame (metres, feet at y = 0, facing +z)
// frame: { s, cx, ground, w, h }; boxes: { front: bbox, side: bbox|null, top: bbox|null } of each view's drawing
// anchors (optional): [{ center: [x,y,z], radius }]: vertices inside take the drawing's colour at the anchor
// (seen from the front), e.g. new hands, whose fingers reach past what was drawn.
export function projectViews(mesh, frame, boxes = {}, anchors = []) {
  const { s, cx, ground, w: W, h: H } = frame, texW = pow2(W * 2), texH = pow2(H * 2);
  const P = mesh.pos, n = P.length / 3;
  let z0 = Infinity, z1 = -Infinity, y1 = -Infinity, x0 = Infinity, x1 = -Infinity;
  for (let i = 0; i < P.length; i += 3) { z0 = Math.min(z0, P[i + 2]); z1 = Math.max(z1, P[i + 2]); y1 = Math.max(y1, P[i + 1]); x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); }
  const fb = boxes.front || { x0: cx + x0 / s, x1: cx + x1 / s, y0: ground - y1 / s, y1: ground - 1 };
  const fH = ground - fb.y0, sb = boxes.side, tb = boxes.top;
  const page = (p) => [p[0] / s + cx, ground - p[1] / s];
  const depth01 = (z) => (z - z0) / ((z1 - z0) || 1); // 0 = back, 1 = front
  const uvOf = (p, view) => {
    const [px, py] = page(p);
    if (view === 0) return [px / texW, py / texH];
    if (view === 1) return [(W + (W - px)) / texW, py / texH];
    if (view === 2) {
      if (!sb) return [px / texW, py / texH];
      const sh = sb.y1 + 1 - sb.y0, sx = sb.x0 + depth01(p[2]) * (sb.x1 + 1 - sb.x0), sy = sb.y0 + ((py - fb.y0) / fH) * sh;
      return [sx / texW, (H + sy) / texH];
    }
    if (!tb) return [px / texW, py / texH];
    const tx = tb.x0 + ((px - fb.x0) / ((fb.x1 + 1 - fb.x0) || 1)) * (tb.x1 + 1 - tb.x0), ty = tb.y0 + (1 - depth01(p[2])) * (tb.y1 + 1 - tb.y0);
    return [(W + tx) / texW, (H + ty) / texH];
  };
  const smoothN = normals(P, mesh.idx), keyMap = new Map(), pos = [], uv = [], nrm = [], idx = [], src = [];
  for (let t = 0; t < mesh.idx.length; t += 3) {
    const v = [mesh.idx[t], mesh.idx[t + 1], mesh.idx[t + 2]];
    const A = v.map((i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
    const u = [A[1][0] - A[0][0], A[1][1] - A[0][1], A[1][2] - A[0][2]], w = [A[2][0] - A[0][0], A[2][1] - A[0][1], A[2][2] - A[0][2]];
    const nx = u[1] * w[2] - u[2] * w[1], ny = u[2] * w[0] - u[0] * w[2], nz = u[0] * w[1] - u[1] * w[0];
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
    // the side drawing is the figure's right (-x); its left (+x) uses the same drawing (mirror symmetry)
    let view = az >= ax * 0.8 && az >= ay ? (nz > 0 ? 0 : 1) : ax >= ay ? (sb ? 2 : nz >= 0 ? 0 : 1) : tb && ny > 0 ? 3 : nz >= 0 ? 0 : 1;
    const cen = [(A[0][0] + A[1][0] + A[2][0]) / 3, (A[0][1] + A[1][1] + A[2][1]) / 3, (A[0][2] + A[1][2] + A[2][2]) / 3];
    const an = anchors.findIndex((q) => Math.hypot(cen[0] - q.center[0], cen[1] - q.center[1], cen[2] - q.center[2]) < q.radius);
    if (an >= 0) {
      const auv = uvOf(anchors[an].center, 0);
      for (let k = 0; k < 3; k++) { const key = -1 - (v[k] * 64 + an); let id = keyMap.get(key); if (id === undefined) { id = pos.length / 3; keyMap.set(key, id); pos.push(...A[k]); uv.push(...auv); nrm.push(smoothN[v[k] * 3], smoothN[v[k] * 3 + 1], smoothN[v[k] * 3 + 2]); src.push(v[k]); } idx.push(id); }
      continue;
    }
    for (let k = 0; k < 3; k++) {
      const key = v[k] * 4 + view; let id = keyMap.get(key);
      if (id === undefined) { id = pos.length / 3; keyMap.set(key, id); pos.push(...A[k]); uv.push(...uvOf(A[k], view)); nrm.push(smoothN[v[k] * 3], smoothN[v[k] * 3 + 1], smoothN[v[k] * 3 + 2]); src.push(v[k]); }
      idx.push(id);
    }
  }
  return {
    frame: { ...frame, texW, texH, layout: "turnaround" },
    pos: new Float32Array(pos), uv: new Float32Array(uv), nrm: new Float32Array(nrm), idx: new Uint32Array(idx), src: Uint32Array.from(src), verts: n
  };
}
