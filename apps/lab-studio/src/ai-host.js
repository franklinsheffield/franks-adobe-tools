"use strict";
// Runs the cut-out and depth models in their own process (Electron utilityProcess), so the window never freezes.
// Uses onnxruntime-node (all processor cores). Computers it has no build for, such as Intel Macs, use the slower onnxruntime-web.
const fs = require("fs");
let ort = null; const sessions = new Map();
function runtime() {
  if (ort) return ort;
  try { ort = require("onnxruntime-node"); } catch (e) { ort = require("onnxruntime-web"); ort.env.wasm.numThreads = 1; }   // more threads can hang at start-up inside Electron
  return ort;
}
// job: { file, inputs: { name: { type?, dims, data } } } -> { output name: { dims, data } }. The name "*" means the model's first input; first: n = only the first n outputs.
// Electron ends a process that asks for one very large block of memory, which onnxruntime's arena does for the click model: so no arena
const OPTIONS = { logSeverityLevel: 3, enableCpuMemArena: false, enableMemPattern: false };
async function run({ file, inputs, first }) {
  const o = runtime();
  if (!sessions.has(file)) sessions.set(file, o.InferenceSession.create(fs.readFileSync(file), OPTIONS).catch((e) => { sessions.delete(file); throw e; }));
  const s = await sessions.get(file), feed = {};
  for (const [k, v] of Object.entries(inputs)) feed[k === "*" ? s.inputNames[0] : k] = new o.Tensor(v.type || "float32", v.data, v.dims);
  const out = await s.run(feed, first ? s.outputNames.slice(0, first) : s.outputNames), res = {};
  for (const k of Object.keys(out)) res[k] = { dims: Array.from(out[k].dims), data: Float32Array.from(out[k].data) };
  return res;
}
if (process.parentPort) process.parentPort.on("message", async (e) => {
  const { id, job } = e.data;
  try { process.parentPort.postMessage({ id, out: await run(job) }); } catch (err) { process.parentPort.postMessage({ id, error: err.message }); }
});
module.exports = { run };
