"use strict";
// Shared looks: one folder, one file per tool, read and written by every Lab app and Adobe panel.
//   Documents/Lab/Looks/<tool>.json = [{ name, tool, p }], the same file the panels export (Lab Studio stacks have steps instead of p)
// This part is the list work alone: no files and no DOM, so UXP, CEP, Electron and Node all use it.
// Canonical copy: shared/. tools/sync-core.js copies it into the Photoshop panels, tools/sync-lab-state.js into the apps and the AE / Premiere console.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.LabLooks = api;
})(typeof self !== "undefined" ? self : this, function () {
  const FOLDER = ["Lab", "Looks"], isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const text = (e) => JSON.stringify(e.steps ? [e.steps, e.tone, e.motion] : e.p);
  const at = (list, e) => list.findIndex((x) => x.name === e.name && (x.tool || "") === (e.tool || "") && !x.steps === !e.steps);

  // file text -> its looks. Entries of one tool's file that carry no tool name (older exports) get it. Throws when it is not a looks file.
  function parse(s, tool) {
    const j = JSON.parse(s), list = Array.isArray(j) ? j : isObj(j) && Array.isArray(j.looks) ? j.looks : null;
    if (!list) throw new Error("this is not a looks file");
    return list.filter((e) => isObj(e) && typeof e.name === "string" && e.name.trim() && (isObj(e.p) || Array.isArray(e.steps)))
      .map((e) => Object.assign({}, e, { name: e.name.trim().slice(0, 80) }, tool && !e.tool && !e.steps ? { tool } : null));
  }
  const write = (list) => JSON.stringify(list, null, 1);
  // Brings looks an app kept to itself into the shared list. A different look of the same name stays beside it as "name (app)".
  function join(shared, own, app) {
    const out = shared.slice(); let added = 0;
    for (const e of own) {
      const i = at(out, e); if (i >= 0 && text(out[i]) === text(e)) continue;
      const n = i < 0 ? e : Object.assign({}, e, { name: e.name.slice(0, 80 - app.length - 3) + " (" + app + ")" }), k = at(out, n);
      if (k >= 0) { if (text(out[k]) === text(n)) continue; out[k] = n; } else out.push(n);
      added++;
    }
    return { list: out, added };
  }
  // Does to the shared list what was done to an app's list since it was read, so looks saved by others meanwhile stay
  function change(shared, before, after) {
    let out = shared.filter((e) => at(before, e) < 0 || at(after, e) >= 0);
    for (const e of after) {
      const b = at(before, e); if (b >= 0 && JSON.stringify(before[b]) === JSON.stringify(e)) continue;
      const i = at(out, e); if (i >= 0) out[i] = e; else out.push(e);
    }
    return out;
  }
  return { FOLDER, parse, write, join, change };
});
