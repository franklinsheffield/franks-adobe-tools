// Lab Link: how the Lab apps hand work to each other. Plain files in Documents/Lab, no server, no account.
// Canonical copy: shared/lab-link/. Copies are made by tools/sync-lab-link.js. Format: shared/lab-link/README.md.
//   Library/<Kind>/<name>-<id>/lab.json   the item's card: { lab: 1, id, rev, kind, name, from, files: [{ role, file }], settings, sources, meta }
//   Library/<Kind>/<name>-<id>/r<rev>/... the files of that revision (the last KEEP revisions stay)
//   Inbox/<app>/<id>.json                 "this item is for you": { id, rev, kind, path, name, from, time }
// Files are written first and the card is renamed into place last, so a reader never sees half an item.
"use strict";
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const FORMAT = 1, KEEP = 5;
const KINDS = { character: "Characters", material: "Materials", film: "Films", picture: "Pictures" };
const APPS = {
  "pixel-scape": { name: "Pixel Scape", bundle: "com.franks.worldsbrew.app" }, "lab-studio": { name: "Lab Studio", bundle: "com.franks.labstudio.app" },
  "mosh-lab": { name: "Mosh Lab", bundle: "com.franks.moshlab.app" }, "figure-lab": { name: "Figure Lab", bundle: "com.franks.figurelab.app" }, "material-lab": { name: "Material Lab", bundle: "com.franks.materiallab.app" }
};
const okId = (id) => typeof id === "string" && /^[a-z0-9]{8,32}$/.test(id);
const newId = () => crypto.randomBytes(8).toString("hex");
// the id of something made from another item, always the same one, so making it again updates it
const derive = (from, what) => crypto.createHash("sha256").update(from + "|" + what).digest("hex").slice(0, 16);
const slug = (s) => String(s || "").normalize("NFKD").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").slice(0, 40).replace(/^-+|-+$/g, "") || "Untitled";
const labDir = (docs) => path.join(docs, "Lab");
const inside = (dir, file) => { const r = path.relative(dir, path.resolve(dir, file)); return !!r && !r.startsWith("..") && !path.isAbsolute(r); };
const real = (docs) => { if (typeof docs !== "string" || !path.isAbsolute(docs)) throw new Error("No Documents folder."); return docs; };

function writeJson(file, o) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const part = file + "." + process.pid + ".part"; fs.writeFileSync(part, JSON.stringify(o, null, 1)); fs.renameSync(part, file);
}
// The card of the item in dir, checked. files[].path is the full path. Throws a plain sentence when it can't be used.
function readCard(dir) {
  let c; try { c = JSON.parse(fs.readFileSync(path.join(dir, "lab.json"), "utf8")); } catch (e) { throw new Error("That Lab item can't be read."); }
  if (!c || typeof c !== "object" || !okId(c.id) || !(c.lab >= 1)) throw new Error("That Lab item can't be read.");
  if (c.lab > FORMAT) throw new Error((typeof c.name === "string" ? c.name : "That item") + " was made by a newer Lab app. Update this app to open it.");
  if (!Array.isArray(c.files) || !(Number.isInteger(c.rev) && c.rev > 0)) throw new Error("That Lab item can't be read.");
  for (const f of c.files) if (!f || typeof f.role !== "string" || typeof f.file !== "string" || !inside(dir, f.file)) throw new Error("That Lab item can't be read.");
  c.name = String(c.name || "Untitled").slice(0, 80); c.dir = dir; c.files = c.files.map((f) => Object.assign({}, f, { path: path.join(dir, f.file) }));
  c.file = (role) => { const f = c.files.find((x) => x.role === role); return f ? f.path : null; };
  c.settings = c.settings || {}; c.meta = c.meta || {}; c.from = c.from || {}; c.sources = Array.isArray(c.sources) ? c.sources : [];
  return c;
}
function list(docs, kind) {
  const base = path.join(labDir(real(docs)), "Library", KINDS[kind]); let names = [];
  try { names = fs.readdirSync(base, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch (e) { return []; }
  const out = []; for (const n of names) try { out.push(readCard(path.join(base, n))); } catch (e) { /* not an item, or a newer one */ }
  return out.sort((a, b) => String(b.changed).localeCompare(String(a.changed)));
}
// the item's folder ends in its id, so a rename never loses it and nothing else has to be opened to find it
function find(docs, kind, id) {
  if (!okId(id) || !KINDS[kind]) return null;
  const base = path.join(labDir(real(docs)), "Library", KINDS[kind]);
  try { const n = fs.readdirSync(base).find((d) => d.endsWith("-" + id)); return n ? readCard(path.join(base, n)) : null; } catch (e) { if (/newer/.test(e.message)) throw e; return null; }
}
// The item a file belongs to, from its place alone: { id, rev, card }, or null for any other file. Works after the file itself is gone.
function itemOf(file) {
  const m = /^(.*)[\\/]r(\d+)[\\/][^\\/]+$/.exec(file || ""); if (!m) return null;
  try { const card = readCard(m[1]); return { id: card.id, rev: +m[2], card }; } catch (e) { return null; }
}
// The newest version of a file in the library, for projects that remember a path. With docs, also when the path is from
// another computer: the item is found by the id its folder ends in.
function away(file, docs) {
  const m = /[\\/]Library[\\/](\w+)[\\/][^\\/]*-([a-z0-9]{8,32})[\\/]r\d+[\\/][^\\/]+$/.exec(file || ""), kind = m && Object.keys(KINDS).find((k) => KINDS[k] === m[1]);
  const card = kind && docs ? find(docs, kind, m[2]) : null; return card ? { card } : null;
}
function current(file, docs) { const it = itemOf(file) || away(file, docs), name = String(file).split(/[\\/]/).pop(); return it ? (it.card.files.find((f) => path.basename(f.path) === name) || it.card.files[0]).path : null; }
// Save an item, new or changed. o: { docs, id?, kind, name, from: { app, version }, files: [{ role, name, data | copy }], settings, sources, meta, credits, ai, rev, changed }
// rev and changed: only when an item comes from another computer (lab-projects.js); rev is then the lowest number it may get.
// Same id = the next revision of the same item. Returns its card.
function publish(o) {
  real(o.docs); if (!KINDS[o.kind]) throw new Error("Unknown kind " + o.kind); if (!o.files || !o.files.length) throw new Error("Nothing to send.");
  const id = okId(o.id) ? o.id : newId(), old = find(o.docs, o.kind, id), base = path.join(labDir(o.docs), "Library", KINDS[o.kind]);
  const dir = old ? old.dir : path.join(base, slug(o.name) + "-" + id);
  // never reuse a folder that is already there, also not one a broken or half-finished send left behind
  let rev = Math.max(old ? old.rev + 1 : 1, o.rev || 1); while (fs.existsSync(path.join(dir, "r" + rev))) rev++;
  const files = [], rdir = path.join(dir, "r" + rev);
  try {
    fs.mkdirSync(rdir, { recursive: true });
    for (const f of o.files) {
      const name = path.basename(String(f.name)); if (!name || name.startsWith(".")) throw new Error("Bad file name " + f.name);
      const to = path.join(rdir, name); if (f.copy) fs.copyFileSync(f.copy, to, fs.constants.COPYFILE_FICLONE); else fs.writeFileSync(to, f.data);
      files.push(Object.assign({ role: f.role, file: "r" + rev + "/" + name }, f.info || null));
    }
    const now = new Date().toISOString(), was = old ? JSON.parse(fs.readFileSync(path.join(dir, "lab.json"), "utf8")) : {};
    const set = { lab: FORMAT, id, rev, kind: o.kind, name: String(o.name || "Untitled").slice(0, 80), from: o.from, files, created: was.created || now, changed: o.changed || now };
    for (const k of ["settings", "sources", "meta", "credits", "ai"]) if (o[k] !== undefined) set[k] = o[k];
    writeJson(path.join(dir, "lab.json"), Object.assign(was, set));   // fields this version doesn't know are kept
  } catch (e) { fs.rmSync(rdir, { recursive: true, force: true }); throw e; }
  for (const n of fs.readdirSync(dir)) { const m = /^r(\d+)$/.exec(n); if (m && +m[1] <= rev - KEEP) try { fs.rmSync(path.join(dir, n), { recursive: true, force: true }); } catch (e) { /* in use: next time */ } }
  return readCard(dir);
}

const inbox = (docs, app) => path.join(labDir(real(docs)), "Inbox", app);
// tell an app about an item; sending again before it looked replaces the note
function notify(docs, app, card) {
  if (!APPS[app]) throw new Error("Unknown app " + app);
  writeJson(path.join(inbox(docs, app), card.id + ".json"), { id: card.id, rev: card.rev, kind: card.kind, name: card.name, path: path.relative(labDir(docs), card.dir).split(path.sep).join("/"), from: card.from.app, time: Date.now() });
}
function notes(docs, app) {
  const dir = inbox(docs, app), out = []; let names = []; try { names = fs.readdirSync(dir); } catch (e) { return out; }
  for (const n of names) if (n.endsWith(".json")) try { const x = JSON.parse(fs.readFileSync(path.join(dir, n), "utf8")); if (okId(x.id) && n === x.id + ".json" && typeof x.path === "string" && inside(labDir(docs), x.path)) { x.file = path.join(dir, n); out.push(x); } } catch (e) { /* being written */ }
  return out.sort((a, b) => a.time - b.time);
}
const key = (n) => n.rev + ":" + n.time;
// done with a note, unless the item was sent again in the meantime
function clear(note) { try { if (key(JSON.parse(fs.readFileSync(note.file, "utf8"))) === key(note)) fs.unlinkSync(note.file); } catch (e) { /* already gone */ } }

// Look for sent items about once a second, also ones sent while this app was closed. (fs.watch misses first saves on macOS.)
// o: { docs, app, busy(), take(card, note) -> false: try again in a moment, "later": keep the note but ask again only after a restart or a new send, fail(message, note), every }
// A self-test must not pick up someone's real work: it only listens when it was given a folder of its own (LAB_DOCS).
const selfTest = (env) => Object.keys(env).some((k) => /_SELFTEST(_DIR)?$/.test(k));
function receive(o) {
  if (selfTest(process.env) && !process.env.LAB_DOCS) return { now: async () => {}, stop() {} };
  let on = true, timer = null, running = null; const skip = new Map();   // a note that failed isn't tried again until it is sent again
  const look = async () => {
    for (const n of notes(o.docs, o.app)) {
      if (!on) return; if (o.busy && o.busy()) return; if (skip.get(n.id) === key(n)) continue;
      try {
        const r = await o.take(readCard(path.join(labDir(o.docs), n.path)), n);
        if (r === "later") skip.set(n.id, key(n)); else if (r !== false) clear(n);
      } catch (e) { skip.set(n.id, key(n)); if (o.fail) o.fail(e.message, n); }
    }
  };
  const now = () => running || (running = look().finally(() => { running = null; }));
  const loop = async () => { try { await now(); } catch (e) { /* the folder went away: keep looking */ } if (on) timer = setTimeout(loop, o.every || 1000); };
  loop();
  return { now, stop() { on = false; clearTimeout(timer); } };
}

// Bring the app that got the item to the front. Returns true when the system took the request. Never in tests.
function open(app, env) {
  env = env || process.env;
  if (process.platform !== "darwin" || env.LAB_NO_LAUNCH || env.LAB_DOCS || selfTest(env)) return Promise.resolve(false);
  return new Promise((done) => require("child_process").execFile("/usr/bin/open", ["-b", APPS[app].bundle], (e) => done(!e)));
}
// hand an item that is in the library already to an app: the note, and the app in front
async function pass(docs, card, to) { notify(docs, to, card); const opened = await open(to); return { opened, text: card.name + (opened ? " opens in " + APPS[to].name + "." : " is ready for " + APPS[to].name + ". Open " + APPS[to].name + " to see it.") }; }
// publish + note + bring to front. to = one app
async function send(o, to) {
  const card = publish(o); notify(o.docs, to, card); const opened = await open(to);
  return { card, opened, text: (card.rev > 1 ? "Updated " + card.name + " in " : "Sent " + card.name + " to ") + APPS[to].name + (opened ? "." : ". Open " + APPS[to].name + " to see it.") };
}
module.exports = { FORMAT, KEEP, KINDS, APPS, okId, newId, derive, slug, labDir, readCard, list, find, itemOf, current, publish, notify, notes, clear, receive, open, pass, send, writeJson };
