"use strict";
// Lab Studio's end of Lab Link (src/link/, format in shared/lab-link/README.md): films and pictures from Pixel Scape open here,
// the same one sent again updates in place with the effects kept, and Send to Mosh Lab passes the result on.
const { ipcRenderer } = require("electron");
const fs = require("fs"), os = require("os"), path = require("path");
const LINK = path.join(__dirname, "..", "src", "link"), LAB = require(path.join(LINK, "lab-link.js")), UI = require(path.join(LINK, "lab-link-ui.js"));
const $ = (id) => document.getElementById(id), APP = "lab-studio";

// c: { st, plus, status, whenIdle, setMode, openImage(file) }
function createLink(c) {
  const { st, plus, status } = c; let docs = null, inbox = null, sending = false, taking = false;

  // asked: the person pressed a button for it (Home), so it doesn't ask again
  async function take(card, note, asked) { taking = true; try { return await bring(card, asked); } finally { taking = false; } }
  async function bring(card, asked) {
    const film = card.kind === "film", file = card.file(film ? "film" : "picture"); if (!film && card.kind !== "picture") throw new Error("Lab Studio can't open a " + card.kind + ".");
    if (!file) throw new Error(card.name + " has no picture in it.");
    const open = st.img && st.img.lab, same = !!open && open.id === card.id, from = (LAB.APPS[card.from.app] || { name: "another Lab" }).name;
    if (!same && st.img && !asked && !(await UI.ask((film ? "Film" : "Picture") + " from " + from + ": " + card.name, { help: "Open it here with the effects you have now. It replaces the picture that is open." }))) return "later";
    await c.whenIdle(); if (st.mode !== "effects" && (film || !same || st.mode === "home")) c.setMode("effects");
    const o = st.out, was = { pos: st.pos, from: o.from, to: o.to, all: !o.from && o.to >= plus.total() };
    if (film) await plus.openClip(file); else await c.openImage(file);
    if (!st.img || st.img.file !== file) throw new Error($("status").textContent);
    if (same && film) { const n = plus.total(); st.pos = Math.min(was.pos, n - 1); if (!was.all && was.from < n) { o.from = was.from; o.to = Math.min(was.to, n); } plus.buildTime(); c.schedule(); }
    await c.whenIdle(); status(asked ? "Opened " + card.name + "." : same ? card.name + " updated from " + from + ". Your effects are kept." : "Opened " + card.name + " from " + from + ".", "ok");
  }

  // the film as it looks now, through every effect, as an item of its own that points back to where it came from
  async function sendMosh() {
    if (sending || plus.exporting) return; if (!st.img || st.mode !== "effects" || !plus.animated()) return status("Open a film in Effects, or make a dial move, then send it to Mosh Lab.", "err");
    sending = true; $("moshBtn").disabled = true; const o = st.out, format = o.format, im = st.img, tmp = path.join(os.tmpdir(), "lab-studio-" + LAB.newId() + ".mp4");
    try {
      o.format = "mp4"; const made = await plus.doExport(tmp); o.format = format; if (!made) return;   // stopped
      const from = im.lab ? im.lab.id : im.file ? "file:" + im.file : (im.made = im.made || LAB.newId()), name = im.name;
      const r = await LAB.send({ docs, id: LAB.derive(from, APP), kind: "film", name, from: { app: APP, version: await ipcRenderer.invoke("app:version") }, files: [{ role: "film", name: LAB.slug(name) + ".mp4", copy: made }], sources: im.lab ? [{ id: im.lab.id, rev: im.lab.rev }] : [] }, "mosh-lab");
      status(r.text, "ok"); return r.card;
    } catch (e) { console.error(e); status("Not sent: " + e.message, "err"); } finally { o.format = format; plus.buildTime(); sending = false; $("moshBtn").disabled = false; fs.rmSync(tmp, { force: true }); }
  }

  $("moshBtn").onclick = sendMosh;
  const ready = ipcRenderer.invoke("app:documents").then((d) => { docs = d; inbox = LAB.receive({ docs, app: APP, busy: () => sending || plus.exporting, take, fail: (m) => status(m, "err") }); });
  return { sendMosh, ready, get taking() { return taking; }, open: (card) => take(card, null, true), look: () => inbox.now() };
}
module.exports = { createLink, itemOf: (file) => { const it = LAB.itemOf(file); return it ? { id: it.id, rev: it.rev } : null; } };
