"use strict";
// Test "photo": a brick wall with raised bricks (bright) and dark recessed mortar, plus a lighting gradient
// and noise, so the tests can check height, tiling and de-lighting against what we know is in the picture.
function bricks(w, h, opts) {
  const o = Object.assign({ light: 0.35, seed: 7 }, opts || {}), data = new Uint8Array(w * h * 4);
  let s = o.seed; const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const bw = Math.max(8, Math.round(w / 6)), bh = Math.max(4, Math.round(h / 12)), mortar = Math.max(2, Math.round(h / 100)), height = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const row = Math.floor(y / bh), xx = x + (row % 2 ? bw / 2 : 0), inX = xx % bw, inY = y % bh;
    const gap = inX < mortar || inY < mortar, n = rnd() * 0.15;
    const light = 1 - o.light * (x / w) - o.light * 0.5 * (y / h);   // bright top-left, darker bottom-right
    const base = gap ? [0.25, 0.23, 0.22] : [0.72 + n, 0.36 + n * 0.5, 0.26];
    const i = (y * w + x) * 4;
    for (let c = 0; c < 3; c++) data[i + c] = Math.max(0, Math.min(255, base[c] * light * 255));
    data[i + 3] = 255; height[y * w + x] = gap ? 0 : 1;
  }
  return { w, h, data, height };
}
module.exports = { bricks };
