"use strict";
// AI depth for Material Lab: one photo -> relative depth (near = high), on this computer.
// Model: Depth Anything V2 Small (code and weights Apache-2.0, commercial use allowed; the Base / Large sizes are NOT).
// This file is plain Node: sizes and pixels in (prepareInput), depth clean-up (finish), and the one-time model download.
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const M = require("./material.js");

const MODEL = {
  name: "Depth Anything V2 Small", licence: "Apache-2.0", file: "depth-anything-v2-small-fp16.onnx",
  url: "https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/4472b7362082ad9968fee890ca0f1e5aca36b93d/onnx/model_fp16.onnx",
  bytes: 49642442, sha256: "2df6223f206b5164e21f664ace61dabeb9bb6a49b8b5a3e00510b4807d0f5b04"
};
const SIDE = 518, STEP = 14, MAX_LONG = 1036;   // the model's own size; both sides must be multiples of 14
const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];

function sample(f, w, h, ch, W, H) {   // bilinear resize of a float image
  if (w === W && h === H) return f;
  const out = new Float32Array(W * H * ch);
  for (let y = 0; y < H; y++) {
    const fy = Math.min(h - 1, Math.max(0, (y + 0.5) * h / H - 0.5)), ay = Math.floor(fy), by = Math.min(h - 1, ay + 1), ty = fy - ay;
    for (let x = 0; x < W; x++) {
      const fx = Math.min(w - 1, Math.max(0, (x + 0.5) * w / W - 0.5)), ax = Math.floor(fx), bx = Math.min(w - 1, ax + 1), tx = fx - ax;
      for (let c = 0; c < ch; c++) out[(y * W + x) * ch + c] = (f[(ay * w + ax) * ch + c] * (1 - tx) + f[(ay * w + bx) * ch + c] * tx) * (1 - ty) + (f[(by * w + ax) * ch + c] * (1 - tx) + f[(by * w + bx) * ch + c] * tx) * ty;
    }
  }
  return out;
}
// photo -> the model's input tensor (1 x 3 x h x w), using the same centre crop as the maps
function prepareInput(src, square) {
  const r = square ? 1 : src.w / src.h, snap = (v) => Math.min(MAX_LONG, Math.max(SIDE, Math.round(v / STEP) * STEP));
  const w = snap(r >= 1 ? SIDE * r : SIDE), h = snap(r >= 1 ? SIDE : SIDE / r);
  const p = M.prepare(src, w, square), rgb = sample(p.rgb, p.w, p.h, 3, w, h), n = w * h, data = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) data[c * n + i] = (rgb[i * 3 + c] - MEAN[c]) / STD[c];
  return { w, h, data };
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

const modelPath = (dir) => path.join(dir, MODEL.file);
const hasModel = (dir) => { try { return fs.statSync(modelPath(dir)).size === MODEL.bytes; } catch { return false; } };
// Downloads the weights once, checks them, and only then puts them in place (a broken download never counts as installed)
async function ensureModel(dir, onProgress = () => {}, fetchImpl = fetch, stallMs = 20000) {
  const file = modelPath(dir);
  if (hasModel(dir)) return file;
  fs.mkdirSync(dir, { recursive: true });
  const part = file + ".part", fd = fs.openSync(part, "w"), hash = crypto.createHash("sha256");
  let got = 0, timer = null, giveUp;
  const stalled = new Promise((_, reject) => { giveUp = reject; }), ctl = new AbortController(); stalled.catch(() => {});
  const alive = () => { clearTimeout(timer); timer = setTimeout(() => { giveUp(new Error("no answer from the download server")); ctl.abort(); }, stallMs); };   // never hang on a dead connection
  try {
    alive();
    const res = await Promise.race([fetchImpl(MODEL.url, { signal: ctl.signal }), stalled]);
    if (!res.ok) throw new Error("the download server answered " + res.status);
    const it = res.body[Symbol.asyncIterator]();
    for (;;) {
      alive(); const { done, value } = await Promise.race([it.next(), stalled]); if (done) break;
      fs.writeSync(fd, value); hash.update(value); got += value.length; onProgress(got / MODEL.bytes);
    }
    clearTimeout(timer);
  } catch (e) { clearTimeout(timer); fs.closeSync(fd); fs.rmSync(part, { force: true }); throw new Error("Could not download the AI depth model (" + e.message + "). It needs the internet once."); }
  fs.closeSync(fd);
  if (got !== MODEL.bytes || hash.digest("hex") !== MODEL.sha256) { fs.rmSync(part, { force: true }); throw new Error("The AI depth model download was incomplete or changed. Try again."); }
  fs.renameSync(part, file);
  return file;
}
module.exports = { MODEL, prepareInput, finish, sample, ensureModel, hasModel, modelPath };
