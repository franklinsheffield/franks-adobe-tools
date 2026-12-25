"use strict";
// Main-process side of the song splitter: asks before the one-time download, runs the worker, remembers results.
const { app, ipcMain, dialog, net, utilityProcess } = require("electron");
const fs = require("fs"), os = require("os"), path = require("path");
const Stems = require("./stems.js");

function mount(getWindow) {
  if (!Stems.SPLITTER) return;
  const dir = () => path.join(app.getPath("userData"), "song-splitter");
  const tell = (e, m) => { if (!e.sender.isDestroyed()) e.sender.send("stems:progress", m); };
  let stop = null;   // cancels whatever is running

  // true = ready, false = the user said no
  ipcMain.handle("stems:ready", async (e) => {
    if (Stems.hasModel(dir())) return true;
    if (!process.env.ML_SELFTEST) {
      const r = await dialog.showMessageBox(getWindow(), { type: "question", buttons: ["Download", "Not now"], defaultId: 0, cancelId: 1, message: "Download the free song splitter?",
        detail: "One download of " + Math.round(Stems.MODEL.bytes / 1e6) + " MB from huggingface.co. After that it works offline. Your song is split on this computer and is never uploaded." });
      if (r.response !== 0) return false;
    }
    const ac = new AbortController(); stop = () => ac.abort();
    try { await Stems.download(dir(), (u, o) => net.fetch(u, o), (p) => tell(e, { step: "download", p }), ac.signal); return true; }
    catch (err) { throw new Error(ac.signal.aborted ? "cancelled" : err.message); }
    finally { stop = null; }
  });

  // o: { id, mix, total, info }. id names the clip, so opening it again does not split it again
  const saved = (id) => path.join(dir(), "clips", id + ".json");
  ipcMain.handle("stems:saved", (e, id) => { try { return JSON.parse(fs.readFileSync(saved(id), "utf8")); } catch (err) { return null; } });
  ipcMain.handle("stems:split", (e, o) => new Promise((ok, no) => {
    const w = utilityProcess.fork(path.join(__dirname, "stem-worker.js"), [], { serviceName: "Mosh Lab song splitter" });
    let over = false;
    const end = (err, levels) => { if (over) return; over = true; stop = null; w.kill(); err ? no(new Error(err)) : ok(levels); };
    stop = () => end("cancelled");
    w.on("exit", () => end("the splitter stopped early. It needs about 2 GB of free memory"));
    w.on("message", (m) => {
      if (m.error) return end(m.error);
      if (!m.levels) return tell(e, m);
      const lv = {}; for (const k of Stems.PARTS) lv[k] = m.levels[k] && Array.from(m.levels[k], (v) => Math.round(v * 1000) / 1000);
      try { fs.mkdirSync(path.dirname(saved(o.id)), { recursive: true }); fs.writeFileSync(saved(o.id), JSON.stringify(lv)); } catch (err) { /* splits again next time */ }
      end(null, lv);
    });
    const dist = path.dirname(require.resolve("onnxruntime-web")).replace("app.asar" + path.sep, "app.asar.unpacked" + path.sep);
    w.postMessage({ mix: o.mix, total: o.total, info: o.info, model: Stems.modelPath(dir()), dist, threads: Math.max(1, Math.min(8, os.cpus().length - 1)) });
  }));
  ipcMain.handle("stems:cancel", () => { if (stop) stop(); });
}
module.exports = { mount };
