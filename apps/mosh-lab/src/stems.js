"use strict";
// Song splitter for "Follow": splits a clip's sound into drums, bass, other instruments and vocals on this computer
// and keeps only how loud each part is in every video frame. No DOM.
// Model: HT-Demucs v4 (Meta; code MIT, weights for research only) as one ONNX file from StemSplitio/htdemucs-onnx (MIT). It is not shipped with the
// app: it is downloaded once, when the user agrees, and checked against its SHA-256.
const fs = require("fs"), path = require("path"), crypto = require("crypto");

const MODEL = {
  file: "htdemucs-fp16weights.onnx", bytes: 165612636, sha256: "d05c269d0178d2a72ad484b10b11dd370193fc923201c3b27a99f848745db70a",
  url: "https://huggingface.co/StemSplitio/htdemucs-onnx/resolve/d54ed9eb60e258ea82131c6ee14578628816456a/htdemucs_fp16weights.onnx"
};
// The model's author says its weights are "provided only for scientific purposes" (facebookresearch/demucs issue 327), whatever the
// ONNX copy's page says. So copies for sale turn the splitter off: tools/build-store.js --apps sets this to false.
const SPLITTER = true;
const PARTS = ["drums", "bass", "other", "vocals"];   // the model's output order
const RATE = 44100, SEG = 343980, EDGE = 42998;       // 7.8 s pieces; the ends of a piece (about 1 s) are less exact, so neighbours cover them
const QUIET = 0.03;                                   // a part under 3% of the loudest part is leftover noise, not music

const modelPath = (dir) => path.join(dir, MODEL.file);
const hasModel = (dir) => { try { return fs.statSync(modelPath(dir)).size === MODEL.bytes; } catch (e) { return false; } };

// fetchFn: fetch, or Electron's net.fetch. Writes to a .part file, so a stopped download never looks finished.
async function download(dir, fetchFn, onProgress, signal, model) {
  model = model || MODEL;
  fs.mkdirSync(dir, { recursive: true });
  const part = path.join(dir, model.file + ".part"), r = await fetchFn(model.url, { signal });
  if (!r.ok) throw new Error("the download server answered " + r.status);
  const hash = crypto.createHash("sha256"), out = fs.openSync(part, "w"); let n = 0;
  try {
    const reader = r.body.getReader();
    for (;;) {
      if (signal && signal.aborted) throw new Error("cancelled");
      const { done, value } = await reader.read(); if (done) break;
      fs.writeSync(out, value); hash.update(value); n += value.length;
      if (onProgress) onProgress(Math.min(1, n / model.bytes));
    }
  } catch (e) { fs.closeSync(out); fs.rmSync(part, { force: true }); throw e; }
  fs.closeSync(out);
  if (n !== model.bytes || hash.digest("hex") !== model.sha256) { fs.rmSync(part, { force: true }); throw new Error("the downloaded file is damaged. Try again"); }
  fs.renameSync(part, path.join(dir, model.file));
}

// pieces of the song: read SEG samples from `at` (may start before 0 or run past the end), keep from..to
function pieces(total) {
  const out = [], step = SEG - 2 * EDGE;
  for (let from = 0; from < total; from += step) out.push({ at: from - EDGE, from, to: Math.min(total, from + step) });
  return out;
}
// read(at, n) -> Float32Array(2 * n), left then right; run(mix) -> Float32Array(4 * 2 * SEG), part by part
async function levels(total, info, read, run, onProgress) {
  const sum = PARTS.map(() => new Float64Array(info.frames)), cnt = new Float64Array(info.frames), list = pieces(total);
  for (let k = 0; k < list.length; k++) {
    const p = list[k], o = await run(read(p.at, SEG));
    for (let s = p.from; s < p.to; s++) {
      const f = Math.floor(s / RATE * info.fps); if (f >= info.frames) break;
      const i = s - p.at; cnt[f]++;
      for (let q = 0; q < 4; q++) { const l = o[q * 2 * SEG + i], r = o[(q * 2 + 1) * SEG + i]; sum[q][f] += (l * l + r * r) / 2; }
    }
    if (onProgress) onProgress(k + 1, list.length);
  }
  return normalise(sum.map((a) => Float32Array.from(a, (v, f) => (cnt[f] ? Math.sqrt(v / cnt[f]) : 0))));
}
// each part 0..1 against its own loudest frame; a part that is only leftover noise becomes null
function normalise(raw) {
  const top = raw.map((a) => a.reduce((m, v) => Math.max(m, v), 0)), loud = Math.max(1e-6, ...top), out = {};
  PARTS.forEach((name, q) => { out[name] = top[q] < loud * QUIET || top[q] < 1e-4 ? null : raw[q].map((v) => v / top[q]); });
  return out;
}
module.exports = { SPLITTER, MODEL, PARTS, RATE, SEG, modelPath, hasModel, download, pieces, levels, normalise };
