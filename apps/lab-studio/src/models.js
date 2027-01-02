"use strict";
// The AI models Lab Studio uses. Each is downloaded once, when first needed, and checked before use. Licences: THIRD-PARTY.md.
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const HF = "https://huggingface.co/";
const MODELS = {
  // IS-Net "general use", the DIS authors' own weights (github.com/xuebinqin/DIS, Apache-2.0).
  // SETTLE BEFORE SELLING: the authors' training pictures (DIS5K) are for research only, and the weights have no licence line of their own.
  // The file at onnx-community/ISNet-ONNX is a different one, labelled AGPL-3.0: don't swap it in.
  cutout: { name: "IS-Net", licence: "Apache-2.0", file: "isnet-general-use.onnx", url: "https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx", bytes: 178648008, sha256: "60920e99c45464f2ba57bee2ad08c919a52bbf852739e96947fbb4358c0d964a" },
  pickEncoder: { name: "SlimSAM 77", licence: "Apache-2.0", file: "slimsam-77-encoder.onnx", url: HF + "Xenova/slimsam-77-uniform/resolve/5850ab45f587c112167512ffef949107115e26a0/onnx/vision_encoder.onnx", bytes: 23276014, sha256: "9f8433273a6750b587779baa0cf5508111001bf7e7acfcf585d370139fd366d0" },
  pickDecoder: { name: "SlimSAM 77", licence: "Apache-2.0", file: "slimsam-77-decoder.onnx", url: HF + "Xenova/slimsam-77-uniform/resolve/5850ab45f587c112167512ffef949107115e26a0/onnx/prompt_encoder_mask_decoder.onnx", bytes: 16557892, sha256: "f4514391764fbd56e08e119060d874ecd7d52994bfb1968af159e12d4943b5bb" },
  depth: { name: "Depth Anything V2 Small", licence: "Apache-2.0", file: "depth-anything-v2-small-fp16.onnx", url: HF + "onnx-community/depth-anything-v2-small/resolve/4472b7362082ad9968fee890ca0f1e5aca36b93d/onnx/model_fp16.onnx", bytes: 49642442, sha256: "2df6223f206b5164e21f664ace61dabeb9bb6a49b8b5a3e00510b4807d0f5b04" }
};
const has = (dir, id) => { try { return fs.statSync(path.join(dir, MODELS[id].file)).size === MODELS[id].bytes; } catch (e) { return false; } };
// returns the file on disk. Only a complete, unchanged download is ever put in place.
async function ensure(dir, id, onProgress = () => {}, fetchImpl = fetch, stallMs = 20000) {
  const m = MODELS[id], file = path.join(dir, m.file);
  if (has(dir, id)) return file;
  fs.mkdirSync(dir, { recursive: true });
  const part = file + ".part", fd = fs.openSync(part, "w"), hash = crypto.createHash("sha256"), ctl = new AbortController();
  let got = 0, timer = null, giveUp; const stalled = new Promise((_, no) => { giveUp = no; }); stalled.catch(() => {});
  const alive = () => { clearTimeout(timer); timer = setTimeout(() => { giveUp(new Error("no answer from the download server")); ctl.abort(); }, stallMs); };
  let error = null;
  try {
    alive(); const res = await Promise.race([fetchImpl(m.url, { signal: ctl.signal }), stalled]); if (!res.ok) throw new Error("the download server answered " + res.status);
    const it = res.body[Symbol.asyncIterator]();
    for (;;) { alive(); const { done, value } = await Promise.race([it.next(), stalled]); if (done) break; fs.writeSync(fd, value); hash.update(value); got += value.length; onProgress(got / m.bytes, m); }
    if (got !== m.bytes || hash.digest("hex") !== m.sha256) error = new Error("The download of " + m.name + " was incomplete or changed. Try again.");
  } catch (e) { error = new Error("Could not download " + m.name + " (" + e.message + "). It needs the internet once."); }
  clearTimeout(timer); fs.closeSync(fd);
  if (error) { fs.rmSync(part, { force: true }); throw error; }
  fs.renameSync(part, file); return file;
}
module.exports = { MODELS, has, ensure };
