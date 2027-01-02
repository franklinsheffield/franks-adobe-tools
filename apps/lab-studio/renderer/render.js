"use strict";
// render(job, onStep) -> { rgb, done }: one stack at full size in a background thread. stop() gives up the job that is running.
//   job: { steps, src, full, tone, layers }. onStep(i, n, tool id) before each effect.
let worker = null, next = 1, jobs = new Map();
function end(error) { if (worker) worker.terminate(); worker = null; const open = jobs; jobs = new Map(); open.forEach((j) => j.no(error)); }
function start() {
  worker = new Worker("render-worker.js");
  worker.onmessage = (e) => {
    const m = e.data, j = jobs.get(m.id); if (!j) return;
    if (m.step) return void (j.onStep && j.onStep(...m.step));
    jobs.delete(m.id); if (m.error) j.no(new Error(m.error)); else j.ok(m);
  };
  worker.onerror = (e) => { e.preventDefault(); end(new Error(e.message || "the background renderer stopped")); };
}
function render(job, onStep) {
  if (!worker) start();
  const id = next++, { src, full } = job;
  // the full picture is only asked for its size, so its pixels are not copied
  return new Promise((ok, no) => { jobs.set(id, { ok, no, onStep }); worker.postMessage(Object.assign({}, job, { id, src: { w: src.w, h: src.h, c: 4, data: src.data, targets: src.targets, ranges: src.ranges, depth: src.depth }, full: { w: full.w, h: full.h } })); });
}
module.exports = { render, stop: () => end(new Error("stopped")), get busy() { return jobs.size > 0; } };
