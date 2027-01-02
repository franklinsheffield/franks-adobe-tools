"use strict";
// The Electron main side: depth:run { w, h, data, quality } -> { w, h, data }, depth:has, and depth:progress while the model downloads (once).
const path = require("path"), D = require("./depth-ai.js");
// One copy of the model for all Lab apps: <app data>/Lab/models. A copy an app downloaded before that is used where it is.
function folder(app, own) {
  if (own) return own;
  const old = path.join(app.getPath("userData"), "models"); return D.hasModel(old) ? old : path.join(app.getPath("appData"), "Lab", "models");
}
// dir(): where the model is kept. offline(): true = use it only if it is already there (hidden checks)
function register({ ipcMain, utilityProcess, net }, { dir, name, offline }) {
  let host = null, next = 1, installing = null; const jobs = new Map();
  function start() {
    if (host) return host;
    const child = host = utilityProcess.fork(path.join(__dirname, "depth-host.js"), [], { serviceName: name + " AI depth" });
    child.on("message", ({ id, out, error }) => { const j = jobs.get(id); jobs.delete(id); if (j) error ? j.no(new Error(error)) : j.ok(out); });
    child.on("exit", () => { if (host === child) host = null; for (const [id, j] of jobs) if (j.child === child) { jobs.delete(id); j.no(new Error("AI depth stopped unexpectedly. Try again.")); } });
    return child;
  }
  ipcMain.handle("depth:has", () => D.hasModel(dir()));
  ipcMain.handle("depth:run", async (e, img) => {
    if (offline && offline() && !D.hasModel(dir())) throw new Error("the AI depth model is not on this computer.");
    let last = -1;
    installing = installing || D.ensureModel(dir(), (p) => { const now = Math.floor(p * 100); if (now !== last && !e.sender.isDestroyed()) { last = now; e.sender.send("depth:progress", p); } }, (url, o) => net.fetch(url, o)).finally(() => { installing = null; });
    const model = await installing;
    return new Promise((ok, no) => {
      const id = next++, child = start(), dog = setTimeout(() => child.kill(), 180000);   // a stuck model is stopped; the exit handler then reports it
      const end = (fn) => (v) => { clearTimeout(dog); fn(v); };
      jobs.set(id, { child, ok: end(ok), no: end(no) }); child.postMessage({ id, job: { model, quality: img.quality, img: { w: img.w, h: img.h, data: img.data || img.d } } });
    });
  });
}
module.exports = { register, folder };
