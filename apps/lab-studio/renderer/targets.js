"use strict";
// Finds the targets the effects ask for, before a render, and hands them over with the picture (src/target.js does the finding).
const { ipcRenderer } = require("electron");
const path = require("path"), SRC = path.join(__dirname, "..", "src");
const Target = require(path.join(SRC, "target.js")), Raster = require(path.join(SRC, "raster.js"));
const MODELS = ["cutout", "depth"];

function createTargets({ status }) {
  const finder = Target.create({ run: (model, inputs, first) => ipcRenderer.invoke("ai:run", { model, inputs, first }).catch((e) => { throw new Error(e.message.replace(/^Error invoking remote method '[^']*': (Error: )?/, "")); }) });
  ipcRenderer.on("ai:progress", (e, p) => status("Getting the target finder ready, only this once: " + p.name + ", " + p.percent + "% of " + p.mb + " MB...", "busy"));
  let ids = new WeakMap(), next = 1, had = false, seen = new WeakMap(), failed = null;
  const id = (o) => { if (!ids.has(o)) ids.set(o, "p" + next++); return ids.get(o); };
  // img: the picture about to be rendered, at any size. from: { clip, index } or { full: the whole picture }
  // strict: an export stops when the target can't be found; the screen shows the effect everywhere and says why
  async function add(img, steps, from, strict) {
    let want = Target.needs(steps); if (!want.length) return img;
    if (want.some((n) => !n.asked)) { had = had || await ipcRenderer.invoke("ai:has", MODELS); if (!had) want = want.filter((n) => n.asked); if (!want.length) return img; }   // a look alone never starts a download
    const clip = from.clip, source = clip ? clip.src : from.full, key = id(source), index = clip ? from.index : 0;
    const tag = key + ":" + index + JSON.stringify(want), kept = seen.get(img); if (kept && kept.tag === tag) return kept.out;
    if (!strict && failed && failed.tag === tag && performance.now() - failed.at < 30000) return img;
    try {
      const out = await finder.attach(img, want, { key, index, frames: clip ? clip.frames : 1, frame: async (i) => (clip ? clip.src.frame(i, 1024) : Raster.fit(source, 1024)), onWork: (t) => status(t, "busy") });
      seen.set(img, { tag, out }); failed = null; return out;
    } catch (e) { if (strict) throw e; console.error(e); failed = { tag, at: performance.now(), text: "Target not found: " + e.message }; return img; }
  }
  return { add, get problem() { return failed && performance.now() - failed.at < 30000 ? failed.text : ""; } };
}
module.exports = { createTargets };
