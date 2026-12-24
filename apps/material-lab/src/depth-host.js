"use strict";
// Runs the AI depth model in its own process (Electron utilityProcess), so the app never freezes while it thinks.
const fs = require("fs");
let session = null, loaded = "";
async function run({ model, w, h, data }) {
  const ort = require("onnxruntime-web");
  if (!session || loaded !== model) {
    ort.env.wasm.numThreads = 1;   // keep at 1: with more, start-up deadlocks about 1 time in 3 inside Electron (fine in plain Node)
    session = await ort.InferenceSession.create(fs.readFileSync(model), { executionProviders: ["wasm"] }); loaded = model;
  }
  const out = await session.run({ [session.inputNames[0]]: new ort.Tensor("float32", data, [1, 3, h, w]) }), t = out[session.outputNames[0]];
  return { h: t.dims[t.dims.length - 2], w: t.dims[t.dims.length - 1], data: Float32Array.from(t.data) };
}
if (process.parentPort) process.parentPort.on("message", async (e) => {
  const { id, job } = e.data;
  try { process.parentPort.postMessage({ id, out: await run(job) }); } catch (err) { process.parentPort.postMessage({ id, error: err.message }); }
});
module.exports = { run };
