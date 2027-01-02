"use strict";
// AI depth for Material Lab: one photo -> relative depth (near = high), on this computer. The reading itself is shared with the other
// Lab apps (src/depth-ai/, a copy of shared/depth-ai/). Here: the part of the photo the maps use (crop) and the clean-up for a surface (finish).
const M = require("./material.js"), AI = require("./depth-ai/depth-ai.js");
const SIDE = 1400;   // longest side sent to the model; it reads at about 890 points a side

// photo -> the picture the model reads, with the same centre crop as the maps
function crop(src, square) {
  const r = square ? 1 : src.w / src.h, long = Math.min(SIDE, square ? Math.min(src.w, src.h) : Math.max(src.w, src.h));
  const p = M.prepare(src, Math.max(1, Math.round(r >= 1 ? long : long * r)), square);
  return { w: p.w, h: p.h, data: new Uint8Array(M.toRGBA(p.rgb, 3, p.w * p.h).buffer) };
}
// raw model output -> 0..1 relief. A surface photo is meant to be flat, so the overall tilt (camera not quite straight on) is a plane to take out.
function finish(raw, w, h) {
  let m = 0, sx = 0, sy = 0, xx = 0, yy = 0; const cx = (w - 1) / 2, cy = (h - 1) / 2, n = w * h, out = new Float32Array(n);
  for (let i = 0; i < n; i++) m += raw[i]; m /= n;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = raw[y * w + x] - m, a = x - cx, b = y - cy; sx += v * a; sy += v * b; xx += a * a; yy += b * b; }
  sx /= xx || 1; sy /= yy || 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = raw[y * w + x] - m - sx * (x - cx) - sy * (y - cy);
  return { w, h, data: M.normalise(out) };
}
module.exports = { crop, finish, ensureModel: AI.ensureModel };
