"use strict";
// AI depth for pictures (Shaded depth > AI): one photo -> how near every point is, worked out on this computer.
// Model: Depth Anything V2 Small. Code and weights are Apache-2.0, so a paid app may use them; the Base, Large and Giant sizes may NOT be used.
// Same model file and download rules as Material Lab (apps/material-lab/src/depth.js). It is fetched once, only when somebody picks AI depth.
const fs = require("fs"), path = require("path"), crypto = require("crypto");

const MODEL = {
  name: "Depth Anything V2 Small", licence: "Apache-2.0", file: "depth-anything-v2-small-fp16.onnx",
  url: "https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/4472b7362082ad9968fee890ca0f1e5aca36b93d/onnx/model_fp16.onnx",
  bytes: 49642442, sha256: "2df6223f206b5164e21f664ace61dabeb9bb6a49b8b5a3e00510b4807d0f5b04"
};
const SIDE = 518, STEP = 14, MAX_LONG = 1036;   // the model's own size; both sides must be multiples of 14
const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];

// picture { w, h, d: RGBA } -> the model's input (1 x 3 x h x w). See-through parts count as light grey
function prepareInput(img) {
  const r = img.w / img.h, snap = (v) => Math.min(MAX_LONG, Math.max(SIDE, Math.round(v / STEP) * STEP)), w = snap(r >= 1 ? SIDE * r : SIDE), h = snap(r >= 1 ? SIDE : SIDE / r), n = w * h, data = new Float32Array(n * 3), { d } = img, kx = img.w / w, ky = img.h / h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {   // the average of the pixels under each point, or between them when the picture is small
    const s = [0, 0, 0]; let t = 0; const X = (x + 0.5) * kx - 0.5, Y = (y + 0.5) * ky - 0.5, rx = Math.max(1, kx), ry = Math.max(1, ky);
    for (let v = Math.ceil(Y - ry); v <= Y + ry; v++) for (let u = Math.ceil(X - rx); u <= X + rx; u++) { const g = Math.max(0, 1 - Math.abs(u - X) / rx) * Math.max(0, 1 - Math.abs(v - Y) / ry); if (!g) continue; const i = (Math.max(0, Math.min(img.h - 1, v)) * img.w + Math.max(0, Math.min(img.w - 1, u))) * 4, a = d[i + 3] / 255; for (let c = 0; c < 3; c++) s[c] += g * (d[i + c] / 255 * a + 0.9 * (1 - a)); t += g; }
    for (let c = 0; c < 3; c++) data[c * n + y * w + x] = (s[c] / t - MEAN[c]) / STD[c];
  }
  return { w, h, data };
}

const modelPath = (dir) => path.join(dir, MODEL.file);
const hasModel = (dir) => { try { return fs.statSync(modelPath(dir)).size === MODEL.bytes; } catch (err) { return false; } };
// Downloads the weights once, checks them, and only then puts them in place, so a broken download never counts as installed
async function ensureModel(dir, onProgress = () => {}, fetchImpl = fetch, stallMs = 20000) {
  const file = modelPath(dir); if (hasModel(dir)) return file; fs.mkdirSync(dir, { recursive: true });
  const part = file + ".part", fd = fs.openSync(part, "w"), hash = crypto.createHash("sha256"), ctl = new AbortController(); let got = 0, timer = null, giveUp;
  const stalled = new Promise((_, reject) => { giveUp = reject; }); stalled.catch(() => {});
  const alive = () => { clearTimeout(timer); timer = setTimeout(() => { giveUp(new Error("no answer from the download server")); ctl.abort(); }, stallMs); };   // never hang on a dead connection
  try {
    alive(); const res = await Promise.race([fetchImpl(MODEL.url, { signal: ctl.signal }), stalled]); if (!res.ok) throw new Error("the download server answered " + res.status);
    const it = res.body[Symbol.asyncIterator]();
    for (;;) { alive(); const { done, value } = await Promise.race([it.next(), stalled]); if (done) break; fs.writeSync(fd, value); hash.update(value); got += value.length; onProgress(got / MODEL.bytes); }
  } catch (err) { fs.closeSync(fd); fs.rmSync(part, { force: true }); throw new Error("Could not download the depth model (" + err.message + "). It needs the internet once."); } finally { clearTimeout(timer); }
  fs.closeSync(fd); if (got !== MODEL.bytes || hash.digest("hex") !== MODEL.sha256) { fs.rmSync(part, { force: true }); throw new Error("The depth model download was incomplete or changed. Try again."); }
  fs.renameSync(part, file); return file;
}
module.exports = { MODEL, prepareInput, ensureModel, hasModel, modelPath };
