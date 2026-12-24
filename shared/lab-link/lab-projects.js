// Lab projects: a named list of items from the Lab library, and one folder that carries all of it to another computer.
// Canonical copy: shared/lab-link/. Copies are made by tools/sync-lab-link.js. Format: shared/lab-link/README.md.
//   Documents/Lab/Projects/<name>-<id>/project.json   { lab: 1, id, name, items: [{ id, kind }], created, changed }
//   a project saved for another computer: <name> Lab project/project.json + Library/<Kind>/<item>/ (card and newest version)
// An item stays in the library and can be in several projects, so removing it from one, or the project itself, never deletes work.
"use strict";
const fs = require("fs"), path = require("path"), fsp = fs.promises;
const L = require("./lab-link.js"), FILE = "project.json";
const base = (docs) => path.join(L.labDir(docs), "Projects");
const has = (p, c) => p.items.some((x) => x.id === c.id);

function read(dir) {
  let p; try { p = JSON.parse(fs.readFileSync(path.join(dir, FILE), "utf8")); } catch (e) { throw new Error("There is no Lab project in that folder."); }
  if (!p || typeof p !== "object" || !L.okId(p.id) || !(p.lab >= 1) || !Array.isArray(p.items)) throw new Error("That Lab project can't be read.");
  if (p.lab > L.FORMAT) throw new Error("That project was made by a newer Lab app. Update this app to open it.");
  p.name = String(p.name || "Untitled").slice(0, 80); p.items = p.items.filter((x) => x && L.okId(x.id) && L.KINDS[x.kind]).filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i);
  return Object.defineProperty(p, "dir", { value: dir, writable: true });   // not saved
}
function list(docs) {
  let names = []; try { names = fs.readdirSync(base(docs)); } catch (e) { return []; }
  const out = []; for (const n of names) try { out.push(read(path.join(base(docs), n))); } catch (e) { /* not a project, or a newer one */ }
  return out.sort((a, b) => String(b.changed).localeCompare(String(a.changed)));
}
const find = (docs, id) => list(docs).find((p) => p.id === id) || null;
const save = (p) => { p.changed = new Date().toISOString(); L.writeJson(path.join(p.dir, FILE), p); return p; };
function create(docs, name, id) {
  id = L.okId(id) ? id : L.newId(); name = String(name || "").trim().slice(0, 80) || "Untitled"; const now = new Date().toISOString();
  return save(Object.defineProperty({ lab: L.FORMAT, id, name, items: [], created: now }, "dir", { value: path.join(base(docs), L.slug(name) + "-" + id), writable: true }));
}
// Change the project as it is on disk now, so two windows don't undo each other's work
function change(docs, id, fn) { const p = find(docs, id); if (!p) throw new Error("That project is gone."); fn(p); return save(p); }
const rename = (docs, id, name) => change(docs, id, (p) => { p.name = String(name || "").trim().slice(0, 80) || p.name; });
const add = (docs, id, card) => change(docs, id, (p) => { if (!has(p, card)) p.items.push({ id: card.id, kind: card.kind }); });
const drop = (docs, id, card) => change(docs, id, (p) => { p.items = p.items.filter((x) => x.id !== card.id); });
// the list goes, the items stay in the library. Anything else someone keeps in the folder stays too
function remove(docs, id) { const p = find(docs, id); if (!p) return; fs.unlinkSync(path.join(p.dir, FILE)); try { fs.rmdirSync(p.dir); } catch (e) { /* other files in it */ } }

// every item in the library by id
function library(docs) { const m = new Map(); for (const kind of Object.keys(L.KINDS)) for (const c of L.list(docs, kind)) m.set(c.id, c); return m; }
// the project's items and everything they were made from: { cards, missing: items of the list that are gone }
function gather(p, lib) {
  const cards = new Map(), missing = p.items.filter((x) => !lib.has(x.id)), next = p.items.map((x) => x.id);
  while (next.length) { const c = lib.get(next.pop()); if (!c || cards.has(c.id)) continue; cards.set(c.id, c); for (const s of c.sources) if (s) next.push(s.id); }
  return { cards: [...cards.values()], missing };
}
// what this was made from that has a newer version now
const behind = (c, lib) => c.sources.filter((s) => s && lib.has(s.id) && lib.get(s.id).rev > s.rev).map((s) => lib.get(s.id));

// one item, its card and newest version, into another library folder. The card is there last, so half a copy is never an item
async function copyItem(c, to) {
  const part = to + ".part"; await fsp.rm(part, { recursive: true, force: true });
  try {
    for (const f of c.files) {
      const out = path.join(part, f.file); if (!(await fsp.lstat(f.path)).isFile()) throw new Error(c.name + " has something in it that is not a file.");
      await fsp.mkdir(path.dirname(out), { recursive: true }); await fsp.copyFile(f.path, out, fs.constants.COPYFILE_FICLONE);
    }
    await fsp.copyFile(path.join(c.dir, "lab.json"), path.join(part, "lab.json")); await fsp.rename(part, to);
  } catch (e) { await fsp.rm(part, { recursive: true, force: true }); throw e; }
}
// Save the project and all it needs as one folder inside `into`. Returns { dir, count, missing }
async function pack(docs, id, into, step) {
  const p = find(docs, id); if (!p) throw new Error("That project is gone.");
  const { cards, missing } = gather(p, library(docs)), stem = L.slug(p.name) + " Lab project"; let dir = path.join(into, stem), n = 1; while (fs.existsSync(dir)) dir = path.join(into, stem + " " + ++n);
  try {
    for (const [i, c] of cards.entries()) { if (step) step(i + 1, cards.length, c.name); await fsp.mkdir(path.join(dir, "Library", L.KINDS[c.kind]), { recursive: true }); await copyItem(c, path.join(dir, "Library", L.KINDS[c.kind], path.basename(c.dir))); }
    L.writeJson(path.join(dir, FILE), p);
  } catch (e) { await fsp.rm(dir, { recursive: true, force: true }); throw e; }
  return { dir, count: cards.length, missing: missing.length };
}
// Bring such a folder in. New items are added. An item that is here already is only updated when the one in the folder was
// changed later, as its next version, so the version from here is kept. Returns { project, added, updated, kept, missing }
async function unpack(docs, from, step) {
  const p = read(from), lib = library(docs), all = []; let added = 0, updated = 0, kept = 0;
  for (const [kind, sub] of Object.entries(L.KINDS)) {
    let names = []; try { names = (await fsp.readdir(path.join(from, "Library", sub), { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name); } catch (e) { continue; }
    for (const n of names) { let c; try { c = L.readCard(path.join(from, "Library", sub, n)); } catch (e) { if (/newer/.test(e.message)) throw e; continue; } if (c.kind === kind) all.push(c); }
  }
  for (const c of all) for (const f of c.files) if (!fs.existsSync(f.path)) throw new Error("The folder is not complete: " + c.name + " has a file missing. Copy it again.");   // before anything is changed
  for (const [i, c] of all.entries()) {
    if (step) step(i + 1, all.length, c.name); const mine = lib.get(c.id);
    if (!mine) { const dir = path.join(L.labDir(docs), "Library", L.KINDS[c.kind]); await fsp.mkdir(dir, { recursive: true }); await copyItem(c, path.join(dir, L.slug(c.name) + "-" + c.id)); added++; } else if (mine.kind === c.kind && String(c.changed) > String(mine.changed)) {
      L.publish({ docs, id: c.id, rev: c.rev, changed: c.changed, kind: c.kind, name: c.name, from: c.from, files: c.files.map((f) => ({ role: f.role, name: path.basename(f.path), copy: f.path })), settings: c.settings, sources: c.sources, meta: c.meta, credits: c.credits, ai: c.ai }); updated++;
    } else kept++;
  }
  const old = find(docs, p.id), was = old || create(docs, p.name, p.id), project = change(docs, was.id, (q) => { for (const x of p.items) if (!has(q, x)) q.items.push(x); });
  return { project, added, updated, kept, missing: gather(project, library(docs)).missing.length };
}
module.exports = { read, list, find, create, rename, add, drop, remove, library, gather, behind, pack, unpack };
