"use strict";
// Watches one folder for new or changed files.
// fs.watch alone can miss a save made just after it starts (seen on macOS), so the folder is also listed every
// second and compared with the listing taken at the start. A file is reported once per change, whichever
// of the two sees it, and only after it has stopped changing for `settle` ms (large files are written in parts).
const fs = require("fs"), path = require("path");

function watchFolder(dir, { accept, onFile, settle = 900, every = 1000, watch = fs.watch }) {
  const sigOf = (name) => { try { const s = fs.statSync(path.join(dir, name)); return s.isFile() || s.isDirectory() ? s.mtimeMs + ":" + s.size : null; } catch (e) { return null; } };
  const list = () => { try { return fs.readdirSync(dir).filter(accept); } catch (e) { return []; } };
  const seen = new Map(list().map((n) => [n, sigOf(n)])), pending = new Map();
  let closed = false;

  function check(name) {
    if (closed) return;
    const sig = sigOf(name), p = pending.get(name);
    if (p) { if (p.sig === sig) return; clearTimeout(p.timer); pending.delete(name); }
    if (sig === null) { seen.delete(name); return; }
    if (seen.get(name) === sig) return;
    pending.set(name, { sig, timer: setTimeout(() => {
      if (sigOf(name) !== sig) { check(name); return; }   // still being written
      pending.delete(name); seen.set(name, sig); onFile(path.join(dir, name));
    }, settle) });
  }

  const w = watch(dir, (ev, name) => { if (name && accept(name)) check(name); });
  if (w && w.on) w.on("error", () => {});                 // folder removed or drive unplugged: the listing carries on
  const poll = setInterval(() => list().forEach(check), every);
  return { close() { closed = true; clearInterval(poll); pending.forEach((p) => clearTimeout(p.timer)); pending.clear(); if (w) w.close(); } };
}
module.exports = { watchFolder };
