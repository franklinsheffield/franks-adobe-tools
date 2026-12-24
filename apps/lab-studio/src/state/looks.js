// "My looks" list for the standalone Labs: saved on this computer, shared as a JSON file. No DOM.
// A look is { name, p, ... }: the same [{ name, p }] list the Photoshop panels export, plus what the app adds (tool, steps).
// Canonical copy: shared/lab-state/. Copies are made by tools/sync-lab-state.js.
"use strict";
const fs = require("fs"), path = require("path"), Shared = require("./looks-shared.js");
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
// The same list, kept in the folder every Lab app and Adobe panel shares: dir/<tool>.json (see looks-shared.js).
// o: { dir, own: the app's private file, app: its name, files: { file name: tool name }, fileOf(entry) -> file name, check(entry) -> entry or null }
// The private file is read once, joined into the shared ones, and stays where it is. When the folder can't be used the app goes on with it.
function createShared(o) {
  let list = [], seen = "", alone = null; const names = Object.keys(o.files), marker = o.own + ".shared", at = (n) => path.join(o.dir, n + ".json");
  const stamp = () => names.map((n) => { try { const s = fs.statSync(at(n)); return s.mtimeMs + ":" + s.size; } catch (e) { return ""; } }).join("|");
  const read = (n) => { let s; try { s = fs.readFileSync(at(n), "utf8"); } catch (e) { if (e.code === "ENOENT") return []; throw e; } try { return Shared.parse(s, o.files[n]); } catch (e) { throw new Error(n + ".json in Documents/Lab/Looks can't be read. Fix it or move it away."); } };
  function write(n, l) { fs.mkdirSync(o.dir, { recursive: true }); const tmp = at(n) + "." + process.pid + ".part"; fs.writeFileSync(tmp, Shared.write(l)); fs.renameSync(tmp, at(n)); }
  function readAll() {   // a file that can't be read is left alone; the others still work
    const out = []; let bad = ""; seen = stamp();
    for (const n of names) try { for (const e of read(n)) { const c = o.check ? o.check(e) : e; if (c) out.push(c); } } catch (e) { bad = e.message; }
    list = out; return bad;
  }
  const split = (entries) => { const m = new Map(); for (const e of entries) { const n = o.fileOf(e); if (!m.has(n)) m.set(n, []); m.get(n).push(e); } return m; };
  return {
    get list() { return alone ? alone.list : list; },
    get shared() { return !alone; },
    load() {
      const mine = createStore(o.own); let note = mine.load();
      try {
        if (!fs.existsSync(marker) || !fs.existsSync(o.dir)) {
          let n = 0; for (const [f, l] of split(mine.list)) { const r = Shared.join(read(f), l, o.app); if (r.added) write(f, r.list); n += r.added; }
          fs.mkdirSync(o.dir, { recursive: true }); fs.mkdirSync(path.dirname(marker), { recursive: true }); fs.writeFileSync(marker, "");
          if (n && !note) note = n + (n === 1 ? " saved look is" : " saved looks are") + " now in Documents/Lab/Looks, shared with your other Labs.";
        }
        return readAll() || note;
      } catch (e) { alone = mine; return "Your looks stay in this app for now: " + e.message; }
    },
    // looks another app saved or deleted: true when the list changed
    poll() { if (alone || stamp() === seen) return false; const was = JSON.stringify(list); readAll(); return JSON.stringify(list) !== was; },
    put(entries) {
      if (alone) return alone.put(entries);
      let n = 0; for (const [f, l] of split(entries)) { const now = read(f); n += l.filter((e) => now.some((x) => same(x, e))).length; write(f, Shared.change(now, [], l)); }
      const keep = new Map(entries.map((e) => [JSON.stringify(e), e])); readAll(); list = list.map((e) => keep.get(JSON.stringify(e)) || e);
      return n;
    },
    remove(entry) { if (alone) return alone.remove(entry); const f = o.fileOf(entry); write(f, read(f).filter((x) => !same(x, entry))); readAll(); }
  };
}
module.exports = { createStore, createShared, parse, fit, same };
