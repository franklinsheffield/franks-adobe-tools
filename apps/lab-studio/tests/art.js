"use strict";
// Colourful test artwork (poster-style: sky gradient, sun, hills, colour bars) for print screenshots and tests.
function art(w, h) {
  const d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = x / w, v = y / h, o = (y * w + x) * 4;
    let r = 255 * (1 - v * 0.6), g = 120 + 120 * v, b = 255 * v;                                 // sky: warm -> cool
    const dx = u - 0.62, dy = v - 0.38, sun = Math.hypot(dx, dy * w / h);
    if (sun < 0.17) { const t = sun / 0.17; r = 255; g = 230 - 120 * t; b = 60 * t; }                // sun
    const hill = 0.62 + 0.08 * Math.sin(u * 9) + 0.04 * Math.sin(u * 23 + 1);
    if (v > hill) { const t = (v - hill) / (1 - hill); r = 20 + 40 * t; g = 110 - 60 * t; b = 90 + 40 * t; }   // hills
    if (v > 0.9) { const k = Math.floor(u * 8); const bars = [[0, 0, 0], [255, 72, 176], [255, 232, 0], [0, 120, 191], [0, 169, 92], [241, 80, 96], [118, 91, 167], [255, 255, 255]]; [r, g, b] = bars[k]; }
    d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255;
  }
  return { w, h, c: 4, data: d };
}
module.exports = { art };
if (require.main === module) {
  const PR = require("../src/print.js"), a = art(1200, 900), rgb = new Uint8Array(1200 * 900 * 3);
  for (let i = 0; i < 1200 * 900; i++) for (let c = 0; c < 3; c++) rgb[i * 3 + c] = a.data[i * 4 + c];
  require("fs").writeFileSync(process.argv[2] || "art.png", PR.png(rgb, 1200, 900, 3, 300));
}
