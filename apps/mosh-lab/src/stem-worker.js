"use strict";
// Runs the splitter in its own process (Electron utilityProcess), so the window stays smooth, Cancel is instant and the
// memory (about 1.5 GB) is given back when it is done.
// in: { mix, total, info, model, dist, threads }   mix = raw 32-bit floats, left/right interleaved, 44.1 kHz
// out: { step, n, of } ... { levels } or { error }
const fs = require("fs"), path = require("path"), url = require("url");
const Stems = require("./stems.js");
const port = process.parentPort;

async function split(o) {
  const ort = require("onnxruntime-web");
  ort.env.wasm.numThreads = o.threads;
  ort.env.wasm.wasmPaths = url.pathToFileURL(o.dist + path.sep).href;
  port.postMessage({ step: "load" });
  // graph optimisation doubles the memory while loading and goes over WebAssembly's 4 GB limit, so it stays off
  const s = await ort.InferenceSession.create(new Uint8Array(fs.readFileSync(o.model)), { executionProviders: ["wasm"], graphOptimizationLevel: "disabled", enableCpuMemArena: false, enableMemPattern: false });
  const fd = fs.openSync(o.mix, "r");
  const read = (at, n) => {
    const x = new Float32Array(2 * n), a = Math.max(0, at), b = Math.min(o.total, at + n); if (b <= a) return x;
    const raw = new Float32Array((b - a) * 2); fs.readSync(fd, new Uint8Array(raw.buffer), 0, raw.byteLength, a * 8);
    for (let i = 0; i < b - a; i++) { x[a - at + i] = raw[2 * i]; x[n + a - at + i] = raw[2 * i + 1]; }
    return x;
  };
  const run = async (mix) => (await s.run({ mix: new ort.Tensor("float32", mix, [1, 2, Stems.SEG]) })).stems.data;
  const levels = await Stems.levels(o.total, o.info, read, run, (n, of) => port.postMessage({ step: "split", n, of }));
  fs.closeSync(fd);
  return levels;
}
port.on("message", (e) => split(e.data).then((levels) => port.postMessage({ levels }), (err) => port.postMessage({ error: String((err && err.message) || err) })));
