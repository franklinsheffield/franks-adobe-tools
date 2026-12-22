// "My looks" list for the standalone Labs: saved on this computer, shared as a JSON file. No DOM.
// A look is { name, p, ... }: the same [{ name, p }] list the Photoshop panels export, plus what the app adds (tool, steps).
// Canonical copy: shared/lab-state/. Copies are made by tools/sync-lab-state.js.
"use strict";
const fs = require("fs"), path = require("path");
const BAD = new Set(["__proto__", "constructor", "prototype"]);
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v) && !ArrayBuffer.isView(v);

// keeps the parts of a saved or imported setting that fit the app's own defaults: right type, finite numbers
function fit(defaults, p) {
  const out = {};
  if (!isObj(p)) return out;
  for (const k of Object.keys(p)) {
    if (BAD.has(k)) continue;
    const d = defaults ? defaults[k] : undefined, v = p[k];
    if (v == null || (typeof v === "number" && !Number.isFinite(v))) continue;
    if (d == null) { out[k] = v; continue; }
    if (Array.isArray(d) !== Array.isArray(v) || typeof d !== typeof v) continue;
    out[k] = isObj(d) ? fit(d, v) : v;
  }
  return out;
}
// file text -> list of entries that have a name and something to apply
function parse(text) {
  const j = JSON.parse(text), list = Array.isArray(j) ? j : j && Array.isArray(j.looks) ? j.looks : null;
  if (!list) throw new Error("this is not a looks file");
  return list.filter((e) => isObj(e) && typeof e.name === "string" && e.name.trim() && (isObj(e.p) || Array.isArray(e.steps)))
    .map((e) => Object.assign({}, e, { name: e.name.trim().slice(0, 80) }));
}
const same = (a, b) => a.name === b.name && (a.tool || "") === (b.tool || "") && !a.steps === !b.steps;

function createStore(file) {
  let list = [];
  function write() {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file + ".tmp", JSON.stringify(list));   // write beside, then swap in, so a crash can't leave half a file
    fs.renameSync(file + ".tmp", file);
  }
  return {
    get list() { return list; },
    // returns a message when the file was damaged (it is kept as .damaged, never overwritten)
    load() {
      if (!fs.existsSync(file)) return "";
      try { list = parse(fs.readFileSync(file, "utf8")); return ""; }
      catch (e) { const keep = file + "." + Date.now() + ".damaged"; fs.renameSync(file, keep); return "Your saved looks file was damaged. It was kept as " + path.basename(keep) + "."; }
    },
    // adds or replaces; returns how many replaced a look of the same name
    put(entries) {
      let n = 0; const before = list;
      list = list.slice();
      for (const e of entries) { const i = list.findIndex((x) => same(x, e)); if (i >= 0) { list[i] = e; n++; } else list.push(e); }
      try { write(); } catch (err) { list = before; throw err; }
      return n;
    },
    remove(entry) { const before = list; list = list.filter((x) => x !== entry); try { write(); } catch (err) { list = before; throw err; } }
  };
}
module.exports = { createStore, parse, fit, same };
