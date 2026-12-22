"use strict";
// Framing of the photo before anything else: corner pins (perspective), turn, rotate, lean, zoom, move and mirror. Pure JS.
// The result is a plain photo { w, h, data RGBA }, so the rest of the pipeline does not know it was straightened.
const IDENTITY = { turn: "None", rotate: 0, leanX: 0, leanY: 0, zoom: 100, moveX: 0, moveY: 0, mirror: false, corners: null };
const defaults = () => Object.assign({}, IDENTITY);
const okCorners = (c) => Array.isArray(c) && c.length === 4 && c.every((p) => Array.isArray(p) && p.length === 2 && p.every((v) => Number.isFinite(v) && v >= 0 && v <= 1)) && convex(c);
// corners in order: top left, top right, bottom right, bottom left (0..1 of the photo)
function convex(c) { let s = 0; for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4], d = c[(i + 2) % 4], z = (b[0] - a[0]) * (d[1] - b[1]) - (b[1] - a[1]) * (d[0] - b[0]); if (z > 1e-4) s++; } return s === 4; }
const active = (S) => !!S && (okCorners(S.corners) || Object.keys(IDENTITY).some((k) => k !== "corners" && S[k] !== undefined && S[k] !== IDENTITY[k]));

// homography that takes the unit square to four points (Heckbert's closed form)
function square(q) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3, dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, det = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / det, h = (dx1 * sy - sx * dy1) / det;
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1];
}
function apply(src, S, max) {
  if (!active(S)) return src;
  const s = Object.assign(defaults(), S), turn = { None: 0, "90 right": 1, "180": 2, "90 left": 3 }[s.turn] || 0;
  const q = (okCorners(s.corners) ? s.corners : [[0, 0], [1, 0], [1, 1], [0, 1]]).map(([x, y]) => [x * src.w, y * src.h]), len = (a, b) => Math.hypot(q[a][0] - q[b][0], q[a][1] - q[b][1]);
  let w = (len(0, 1) + len(3, 2)) / 2, h = (len(0, 3) + len(1, 2)) / 2; if (turn % 2) [w, h] = [h, w];
  const zoom = Math.max(1, s.zoom / 100), k = Math.min(1, (max || 8192) / Math.max(w, h)) / 1; w = Math.max(8, Math.round(w * k)); h = Math.max(8, Math.round(h * k));
  const H = square(q), out = new Uint8Array(w * h * 4), d = src.data, a = s.rotate * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a), asp = w / h;
  const fold = (v, n) => { const m = 2 * n; v = ((v % m) + m) % m; return v >= n ? m - v : v; };   // past the edge the photo is mirrored, so no empty corners
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let u = (x + 0.5) / w - 0.5, v = (y + 0.5) / h - 0.5;
    if (s.mirror) u = -u;
    const den = 1 + u * s.leanX / 100 + v * s.leanY / 100; u /= den; v /= den;
    u /= zoom; v /= zoom;
    const ru = u * asp * cs - v * sn, rv = u * asp * sn + v * cs; u = ru / asp + s.moveX / 200; v = rv + s.moveY / 200;
    if (turn === 1) [u, v] = [v, -u]; else if (turn === 2) [u, v] = [-u, -v]; else if (turn === 3) [u, v] = [-v, u];
    u = fold(u + 0.5, 1); v = fold(v + 0.5, 1);
    const z = H[6] * u + H[7] * v + 1, fx = Math.max(0, Math.min(src.w - 1, (H[0] * u + H[1] * v + H[2]) / z - 0.5)), fy = Math.max(0, Math.min(src.h - 1, (H[3] * u + H[4] * v + H[5]) / z - 0.5));
    const ax = fx | 0, ay = fy | 0, bx = Math.min(src.w - 1, ax + 1), by = Math.min(src.h - 1, ay + 1), tx = fx - ax, ty = fy - ay, o = (y * w + x) * 4;
    const p = (ay * src.w + ax) * 4, r = (ay * src.w + bx) * 4, t = (by * src.w + ax) * 4, e = (by * src.w + bx) * 4;
    for (let c = 0; c < 4; c++) out[o + c] = (d[p + c] * (1 - tx) + d[r + c] * tx) * (1 - ty) + (d[t + c] * (1 - tx) + d[e + c] * tx) * ty + 0.5;
  }
  return { w, h, data: out };
}
module.exports = { defaults, active, okCorners, apply };
