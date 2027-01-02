"use strict";
// Runs the depth model in its own process (Electron utilityProcess), so the app never freezes while it thinks.
// onnxruntime-node (native, about 7 times faster) where there is a build for this computer, else onnxruntime-web (Intel Macs).
const fs = require("fs"), D = require("./depth-ai.js");
let ort = null, native = false, session = null, loaded = "";
function runtime() {
  if (ort) return ort;
  if (!process.env.LAB_DEPTH_WEB) try { ort = require("onnxruntime-node"); native = true; return ort; } catch (e) { /* no build for this computer */ }
  ort = require("onnxruntime-web"); ort.env.wasm.numThreads = 1;   // keep at 1: with more, start-up deadlocks about 1 time in 3 inside Electron
  return ort;
}
async function run({ w, h, data }) {
  const out = await session.run({ [session.inputNames[0]]: new ort.Tensor("float32", data, [1, 3, h, w]) }), t = out[session.outputNames[0]], n = t.dims.length;
  return { h: t.dims[n - 2], w: t.dims[n - 1], data: Float32Array.from(t.data) };
}
async function read({ model, img, quality }) {
  runtime();
  // no memory arena: it asks for more than 2 GB in one piece for a fine reading, and Electron stops a process that does that
  if (!session || loaded !== model) { session = await ort.InferenceSession.create(native ? model : fs.readFileSync(model), native ? { executionProviders: ["cpu"], enableCpuMemArena: false, enableMemPattern: false } : { executionProviders: ["wasm"] }); loaded = model; }
  return D.read(img, run, { quality: native ? quality : "fast" });   // without the native runtime a fine reading takes half a minute
}
// one at a time: two readings at once would only need twice the memory
let line = Promise.resolve();
if (process.parentPort) process.parentPort.on("message", (e) => {
  const { id, job } = e.data;
  line = line.then(() => read(job)).then((out) => process.parentPort.postMessage({ id, out }), (err) => process.parentPort.postMessage({ id, error: err.message }));
});
module.exports = { read, isNative: () => { runtime(); return native; } };
