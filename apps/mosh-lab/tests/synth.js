"use strict";
// Synthetic test clips: two shots with a hard cut, real motion inside each shot.
function frame(w, h, fn) {
  const d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, g, b] = fn(x, y), i = (y * w + x) * 4; d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255; }
  return { w, h, data: d };
}
// shot A (frames < cut): orange disc sliding right over a blue gradient with stripes
// shot B (frames >= cut): green/pink checker drifting left and down, white square falling
function clip(n, cut, w, h) {
  w = w || 160; h = h || 96; cut = cut == null ? Math.floor(n / 2) : cut;
  const out = [];
  for (let i = 0; i < n; i++) {
    if (i < cut) {
      const cx = 20 + i * 3, cy = h / 2;
      out.push(frame(w, h, (x, y) => {
        const dx = x - cx, dy = y - cy;
        if (dx * dx + dy * dy < 18 * 18) return [255, 140, 30];
        const s = ((x + i * 2) >> 3) & 1 ? 20 : 0;
        return [10 + s, 30 + y, 120 + (x >> 1) + s];
      }));
    } else {
      const t = i - cut;
      out.push(frame(w, h, (x, y) => {
        const sx = x + t * 2, sy = y - t;
        if (x > 60 && x < 84 && y > 10 + t * 3 && y < 34 + t * 3) return [250, 250, 250];
        return ((sx >> 4) + (sy >> 4)) & 1 ? [40, 200, 90] : [230, 60, 160];
      }));
    }
  }
  return out;
}
module.exports = { clip, frame };
