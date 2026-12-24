"use strict";
// The piece you were working on: which file and every setting, saved a moment after each change to session.json in the app's
// data folder. The next launch offers it as "Continue" on the empty screen; nothing is opened without asking.
// o: { button, status, get() -> what to keep (with .file) or null, set(kept) }
const { ipcRenderer } = require("electron"), fs = require("fs"), path = require("path");
const WAIT = 800;

function createSession(o) {
  let file = null, timer = 0, last = null, busy = false;
  const read = () => { try { const s = JSON.parse(fs.readFileSync(file, "utf8")); return s && s.file && s.state && fs.existsSync(s.file) ? s : null; } catch (e) { return null; } };
  function save() {
    clearTimeout(timer); timer = 0; if (!file || busy) return;
    const s = o.get(); if (!s || !s.file) return;
    try { const tmp = file + ".new"; fs.writeFileSync(tmp, JSON.stringify(s)); fs.renameSync(tmp, file); } catch (e) { console.warn("session: " + e.message); }
  }
  async function resume() {
    if (!last) return; busy = true;
    try { await o.set(last); } catch (e) { console.error(e); o.status("Could not bring everything back: " + e.message, "err"); } finally { busy = false; }
  }
  const ready = ipcRenderer.invoke("app:userData").then((dir) => {
    file = path.join(dir, "session.json"); last = read();
    if (last) { o.button.hidden = false; o.button.textContent = "Continue " + path.basename(last.file); o.button.title = "Opens " + last.file + " with the settings you had."; o.button.onclick = resume; }
  });
  addEventListener("beforeunload", () => { if (timer) save(); });
  return {
    ready, save, resume, touch() { clearTimeout(timer); timer = setTimeout(save, WAIT); },
    opened(f) { if (f && f !== path.join(__dirname, "sample.jpg")) ipcRenderer.invoke("app:recent", f); }
  };
}
module.exports = { createSession };
