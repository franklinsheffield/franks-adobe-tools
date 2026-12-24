// The puppet's geometry. A flat drawing gets a gentle 3D shape: every layer has a depth and a bulge, and a head turn
// rotates that shape in space, so near parts slide further than far parts and the far cheek squeezes. No DOM or WebGL
// here: the same numbers draw the picture and run in the tests.
const RAD = Math.PI / 180;
export const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** How much a point follows the head: 1 on the head, fading to 0 between rig.neck[0] and rig.neck[1] (top to bottom). */
export const headWeight = (rig, y) => 1 - smooth(rig.neck[0], rig.neck[1], y);
/** Half-width of the head at a height, from rig.head.r = [[y, half-width], ...]. A pointed hood narrows; a round head bulges. */
export function radius(rig, y) {
  const r = rig.head.r; if (y <= r[0][0]) return r[0][1];
  for (let i = 1; i < r.length; i++) if (y <= r[i][0]) return r[i - 1][1] + ((r[i][1] - r[i - 1][1]) * (y - r[i - 1][0])) / (r[i][0] - r[i - 1][0]);
  return r[r.length - 1][1];
}
// 1 in the middle of the face, 0 at the outline: a turning head keeps its outline while the face slides round it
const dome = (rig, x, y) => { const r = radius(rig, y), u = 1 - ((x - rig.head.x) / r) ** 2; return u > 0 ? u ** 1.5 * Math.min(1, r / radius(rig, rig.head.y)) : 0; };

// a strap or chain can join a near part to a far one: depth = { x: [left, right], z: [depth there, depth there] }
const depthAt = ({ depth: d = 0 }, x) => (typeof d === "number" ? d : d.z[0] + (d.z[1] - d.z[0]) * Math.min(1, Math.max(0, (x - d.x[0]) / (d.x[1] - d.x[0]))));

/** Bend a point round a spring's anchor. amount grows from the anchor to the loose end, so the part curves. */
export function bend(s, angle, x, y) {
  const dx = x - s.x, dy = y - s.y, along = (dx * s.dir[0] + dy * s.dir[1]) / s.len;
  if (along <= 0) return [x, y];
  const a = angle * Math.min(1, along) ** 1.4, c = Math.cos(a), n = Math.sin(a);
  return [s.x + dx * c - dy * n, s.y + dx * n + dy * c];
}

/** Drawing space -> posed drawing space. L = { depth, bulge, follow }, p = body pose (degrees and drawing units). */
export function warp(rig, L, p, x, y) {
  const w = headWeight(rig, y) * (L.follow ?? 1);
  let X = x, Y = y;
  if (w > 0) {
    const px = rig.pivot[0], py = rig.pivot[1], z = depthAt(L, x) + (L.bulge || 0) * dome(rig, x, y);
    const ya = p.yaw * w * RAD, pi = p.pitch * w * RAD, ro = p.roll * w * RAD;
    const dx = x - px, dy = y - py;
    const y0 = y - rig.head.y, x1 = dx + z * Math.sin(ya), y1 = dy - z * Math.sin(pi);
    const near = z - dx * Math.sin(ya) + y0 * Math.sin(pi); // the side turned towards us comes closer and grows
    const k = ((rig.lens - z) / (rig.lens - near)) * (1 + (p.near - 1) * 0.25 * w), sx = x1 * k, sy = y1 * k;
    X = px + sx * Math.cos(ro) - sy * Math.sin(ro) + p.x * rig.shift[0] * w;
    Y = py + sx * Math.sin(ro) + sy * Math.cos(ro) - p.y * rig.shift[1] * w;
  }
  // the whole body leans a little with the head, from the floor up
  const up = Math.max(0, (rig.floor - y) / rig.floor);
  return [X + (p.lean || 0) * up * up, Y - (p.breath || 0) * up];
}

/** A grid over a layer's box: { pts: rest positions, uv, idx }. */
export function grid(box, cell) {
  const [x, y, w, h] = box, nx = Math.max(1, Math.ceil(w / cell)), ny = Math.max(1, Math.ceil(h / cell));
  const pts = new Float32Array((nx + 1) * (ny + 1) * 2), uv = new Float32Array(pts.length), idx = new Uint16Array(nx * ny * 6);
  let i = 0, k = 0;
  for (let r = 0; r <= ny; r++) for (let c = 0; c <= nx; c++, i += 2) { uv[i] = c / nx; uv[i + 1] = r / ny; pts[i] = x + (w * c) / nx; pts[i + 1] = y + (h * r) / ny; }
  for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) { const a = r * (nx + 1) + c, b = a + nx + 1; idx.set([a, a + 1, b, a + 1, b + 1, b], k); k += 6; }
  return { pts, uv, idx };
}
