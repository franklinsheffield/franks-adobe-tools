"use strict";
// Mosh Lab's end of Lab Link (src/link/, format in shared/lab-link/README.md): films from Pixel Scape and Lab Studio open here,
// and the same film sent again takes the old one's place with every layer kept.
const { ipcRenderer } = require("electron");
const path = require("path"), LINK = path.join(__dirname, "..", "src", "link"), LAB = require(path.join(LINK, "lab-link.js")), UI = require(path.join(LINK, "lab-link-ui.js"));
const $ = (id) => document.getElementById(id);

// c: { st, status, frames(), busy(), openFile(file, project), openSwap(file), seek(i) }
function createLink(c) {
  const { st, status } = c; let inbox = null;
  // the preview reports when it is ready, so say it again after that
  function say(file, text) {
    status(text, "ok"); const t0 = Date.now();
    const again = () => { if (st.file !== file || Date.now() - t0 > 60000) return; if (st.out.length >= c.frames() && st.out.every(Boolean)) setTimeout(() => status(text, "ok"), 100); else setTimeout(again, 200); }; again();
  }
  async function take(card) {
    const file = card.kind === "film" && card.file("film"); if (!file) throw new Error("Mosh Lab opens films. " + card.name + " is a " + card.kind + ".");
    const open = st.proxy && LAB.itemOf(st.file), same = !!open && open.id === card.id, from = (LAB.APPS[card.from.app] || { name: "another Lab" }).name;
    if (!same && st.proxy && !(await UI.ask("Film from " + from + ": " + card.name, { help: "Open it here. It replaces the film that is open, with its layers." }))) return "later";
    if (!same) { if (!(await c.openFile(file))) throw new Error($("status").textContent); say(file, "Opened " + card.name + " from " + from + "."); return true; }
    // layers and range that ran to the end of the old film run to the end of the new one
    const n = c.frames(), end = (v) => (v >= n ? 1e9 : v), was = { frame: st.frame, project: st.projectFile };
    const p = { look: st.look, len: st.len, seed: st.seed, range: st.range && [st.range[0], end(st.range[1])], layers: JSON.parse(JSON.stringify(st.layers)).map((l) => Object.assign(l, { out: end(l.out) })) };
    if (!(await c.openFile(file, p))) throw new Error($("status").textContent);
    st.projectFile = was.project; c.seek(was.frame); if (st.swapFile && c.frames() !== n) await c.openSwap(st.swapFile);
    say(file, card.name + " updated from " + from + ". Your " + (st.layers.length === 1 ? "layer is" : st.layers.length + " layers are") + " kept.");
  }
  const docs = ipcRenderer.invoke("app:documents"), ready = docs.then((docs) => { inbox = LAB.receive({ docs, app: "mosh-lab", busy: c.busy, take, fail: (m) => status(m, "err") }); });
  return { ready, docs, look: () => inbox.now() };
}
module.exports = { createLink, current: LAB.current };
