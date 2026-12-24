"use strict";
// Home: everything the Labs sent to each other (Documents/Lab), with its picture, and projects that keep pieces of one job together.
// It shows and hands on; it never changes or deletes an item. Projects: src/link/lab-projects.js.
const { ipcRenderer } = require("electron");
const fs = require("fs"), path = require("path"), { pathToFileURL } = require("url");
const LINK = path.join(__dirname, "..", "src", "link"), LAB = require(path.join(LINK, "lab-link.js")), P = require(path.join(LINK, "lab-projects.js"));
const $ = (id) => document.getElementById(id), KIND = { film: "Film", picture: "Picture", character: "Character", material: "Material" };
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const button = (label, help, fn, cls) => { const b = el("button", cls, label); b.title = help; b.onclick = fn; return b; };
const row = (...b) => { const r = el("div", "row"); r.append(...b); return r; };
const card = (title, ...k) => { const c = el("div", "card"); c.append(el("h2", "", title), ...k); return c; };
const appName = (id) => (LAB.APPS[id] || { name: "another Lab" }).name;
function ago(iso) {
  const s = (Date.now() - Date.parse(iso)) / 1000; if (!(s >= 0)) return ""; if (s < 90) return "just now"; if (s < 5400) return Math.round(s / 60) + " min ago";
  return s < 129600 ? Math.round(s / 3600) + " h ago" : s < 1209600 ? Math.round(s / 86400) + " days ago" : new Date(iso).toLocaleDateString();
}

// c: { status, open(card) film or picture into Effects, start() when there is work to show at launch,
//      last() the button that goes on with the last piece or null, selfTest }
function createHome(c) {
  const { status } = c; let docs = null, lib = new Map(), projects = [], pid = null, kind = "", sel = null, on = false, timer = null, seen = "", busy = false, sure = false;
  const project = () => projects.find((p) => p.id === pid) || null;
  const shown = () => { const p = project(); return [...lib.values()].filter((x) => (!p || p.items.some((y) => y.id === x.id)) && (!kind || x.kind === kind)).sort((a, b) => String(b.changed).localeCompare(String(a.changed))); };

  // ---------- pictures: made once for each version, one after the other ----------
  const pics = new Map(); let line = Promise.resolve();
  const three = () => (window.LabThumb ? Promise.resolve() : new Promise((r) => window.addEventListener("labthumb-ready", r, { once: true })));
  const url = (f) => pathToFileURL(f).href;
  function picture(x) {
    const k = x.id + ":" + x.rev; if (pics.has(k)) return pics.get(k);
    const make = async () => {
      await three(); if (x.kind === "character") return window.LabThumb.model(new Uint8Array(await fs.promises.readFile(x.file("model"))));
      const m = {}; for (const r of ["colour", "normal", "rough", "metal"]) if (x.file(r)) m[r] = url(x.file(r)); return window.LabThumb.material(m);
    };
    const p = line = line.then(make).catch((e) => { console.warn("No picture of " + x.name + ": " + e.message); return ""; }); pics.set(k, p); return p;
  }
  function thumb(x) {
    const box = el("span", "shot");
    if (x.kind === "film" && x.file("film")) {
      const v = el("video"); v.src = url(x.file("film")) + "#t=0.1"; v.muted = v.loop = true; v.preload = "metadata"; box.append(v);   // plays while the pointer is on it
      box.play = () => v.play().catch(() => {}); box.stop = () => { v.pause(); v.currentTime = 0.1; };
    } else if (x.kind === "picture" && x.file("picture")) { const i = el("img"); i.src = url(x.file("picture")); i.alt = ""; i.loading = "lazy"; box.append(i); } else picture(x).then((src) => { if (src) { const i = el("img"); i.src = src; i.alt = ""; box.append(i); } });
    return box;
  }

  // ---------- where an item can go. The first one is what a double-click does ----------
  const guard = async (fn) => { if (busy) return; busy = true; try { await fn(); } catch (e) { console.error(e); status(e.message, "err"); } finally { busy = false; } };
  const pass = (x, app) => guard(async () => { status((await LAB.pass(docs, x, app)).text, "ok"); });
  function ways(x) {
    const mosh = ["Mosh Lab", "Open this film in Mosh Lab.", () => pass(x, "mosh-lab")], here = ["Lab Studio", "Open it here in Effects, with the effects you have now.", () => guard(() => c.open(x))], px = (t) => ["Pixel Scape", t, () => pass(x, "pixel-scape")];
    if (x.kind === "film") return [here, mosh]; if (x.kind === "picture") return [here];
    if (x.kind === "character") return [px("Put this character in the open scene. If it is there already, it updates in place.")].concat(x.file("source") ? [["Figure Lab", "Change the drawing or the moves. Send it again and it updates everywhere.", () => pass(x, "figure-lab")]] : []);
    return [px("Update this material in the open scene and in My library, Shaders.")].concat(x.file("photo") && x.settings.P ? [["Material Lab", "Change the settings with the same photo. Send it again and it updates everywhere.", () => pass(x, "material-lab")]] : []);
  }

  // ---------- the wall of work ----------
  function buildWall() {
    const box = $("home"), top = box.scrollTop, chips = el("div", "row chips"), grid = el("div", "wall"), list = shown(), p = project();
    for (const [k, n] of [["", "All"], ["film", "Films"], ["picture", "Pictures"], ["character", "Characters"], ["material", "Materials"]]) { const b = button(n, "", () => { kind = k; buildWall(); }, k === kind ? "on" : ""); b.dataset.kind = k; chips.append(b); }
    for (const x of list) {
      const b = el("button", "work" + (sel === x.id ? " on" : "")), old = P.behind(x, lib), shot = thumb(x); b.dataset.id = x.id;
      b.append(shot, el("b", "", x.name), el("span", "sub", KIND[x.kind] + " from " + appName(x.from.app) + " · " + ago(x.changed))); if (old.length) b.append(el("span", "old", "Older " + old[0].name + " inside"));
      b.onclick = () => { sel = x.id; sure = false; for (const t of grid.children) t.classList.toggle("on", t.dataset.id === sel); buildSide(); }; b.ondblclick = () => ways(x)[0][2]();
      if (shot.play) { b.onmouseenter = shot.play; b.onmouseleave = shot.stop; } grid.append(b);
    }
    if (!list.length) grid.append(el("p", "none", !lib.size ? "Nothing here yet. Press Send in any Lab, and the work shows up here." : p && !p.items.length ? "This project is empty. Go to All work, pick something, then add it to " + p.name + "." : "Nothing of this kind here."));
    box.replaceChildren(chips, grid); box.scrollTop = top;
  }

  // ---------- projects and the picked item ----------
  const newName = () => { const names = new Set(projects.map((p) => p.name)); let n = 1; while (names.has("Project " + n)) n++; return "Project " + n; };
  const pick = (id) => { pid = id; sure = false; draw(); };
  function projectsCard() {
    const list = el("div", "plist"), p = project(), entry = (id, name, n) => { const b = button("", "", () => pick(id), id === pid ? "on" : ""); b.append(el("span", "", name), el("i", "", n)); return b; };
    list.append(entry(null, "All work", lib.size), ...projects.map((q) => entry(q.id, q.name, q.items.length)));
    const k = card("Projects", list, row(button("New project", "Start an empty project.", () => guard(async () => { pid = P.create(docs, newName()).id; look(true); const f = $("projectName"); f.focus(); f.select(); })), button("Bring in", "Open a project folder saved on another computer.", () => bringIn())));
    if (!p) return [k];
    const f = el("label", "field"), i = el("input"); f.append(el("span", "", "Name"), i); i.type = "text"; i.id = "projectName"; i.maxLength = 80; i.value = p.name; i.onchange = () => guard(async () => { P.rename(docs, p.id, i.value); look(true); }); i.onkeydown = (e) => { if (e.key === "Enter") i.blur(); };
    const gone = p.items.filter((x) => !lib.has(x.id)).length, del = button(sure ? "Sure?" : "Remove project", "Removes the project from the list. Its work stays in All work.", () => { if (!sure) { sure = true; return buildSide(); } guard(async () => { P.remove(docs, p.id); pid = null; sure = false; look(true); status("Removed the project " + p.name + ". Its work is still in All work.", "ok"); }); });
    return [k, card("This project", f, row(button("Save to move", "Saves one folder with everything this project needs, also what its films were made from. Copy it to another computer and press Bring in there.", () => saveOut()), del), ...(gone ? [el("p", "old", gone + (gone > 1 ? " items are" : " item is") + " no longer in Documents/Lab.")] : []))];
  }
  function itemCard() {
    const x = lib.get(sel); if (!x) return []; const p = project(), old = P.behind(x, lib), from = x.sources.map((s) => lib.get(s.id)).filter(Boolean);
    const open = el("div", "row"); for (const [n, h, fn] of ways(x)) open.append(button(n, h, fn)); const k = card(x.name, el("p", "sub", KIND[x.kind] + " from " + appName(x.from.app) + ", version " + x.rev), el("p", "sub", "Open in"), open);
    if (old.length) k.append(el("p", "old", "Made with an older " + old.map((o) => o.name).join(", ") + ". " + (x.from.app === "pixel-scape" ? "Open its scene in Pixel Scape, update and send it again." : "Send it again from " + appName(x.from.app) + " to update it.")));
    if (from.length) { k.append(el("p", "sub", "Made from")); const l = el("div", "plist"); for (const s of from) l.append(button(s.name, KIND[s.kind], () => { if (p && !p.items.some((y) => y.id === s.id)) pid = null; kind = ""; sel = s.id; draw(); })); k.append(l); }
    const to = projects.filter((q) => !q.items.some((y) => y.id === x.id)), s = el("select"); s.id = "addTo"; s.append(new Option("Add to a project", "")); for (const q of to) s.append(new Option(q.name, q.id)); s.append(new Option("New project", "new"));
    s.onchange = () => guard(async () => { const q = s.value === "new" ? P.create(docs, x.name) : projects.find((y) => y.id === s.value); if (!q) return; P.add(docs, q.id, x); look(true); status("Added " + x.name + " to " + q.name + ".", "ok"); }); k.append(s);
    const show = button("Show files", "Show the newest version in its folder.", () => ipcRenderer.invoke("shell:show", x.files[0].path));
    k.append(p && p.items.some((y) => y.id === x.id) ? row(show, button("Take out", "Takes it out of this project. It stays in All work.", () => guard(async () => { P.drop(docs, p.id, x); look(true); }))) : row(show)); return [k];
  }
  function labsCard() {   // only a Mac can be asked to open an app by its id
    if (process.platform !== "darwin") return []; const g = el("div", "labs");
    for (const id of Object.keys(LAB.APPS)) if (id !== "lab-studio") g.append(button(LAB.APPS[id].name, "Open " + LAB.APPS[id].name + ".", () => LAB.open(id).then((ok) => { if (!ok) status(LAB.APPS[id].name + " is not installed on this Mac.", "err"); }))); return [card("Your Labs", g)];
  }
  function lastCard() { const b = c.last && c.last(); return b ? [card("Where you left off", row(button(b.textContent, b.title, () => b.click(), "long")))] : []; }
  function buildSide() { $("homePanel").replaceChildren(...lastCard(), ...itemCard(), ...projectsCard(), ...labsCard()); }
  const draw = () => { buildWall(); buildSide(); };

  const step = (what) => (i, n, name) => status(what + " " + i + " of " + n + ": " + name, "busy");
  const saveOut = (into) => guard(async () => {
    const p = project(); into = into || await ipcRenderer.invoke("dlg:dir", { title: "Save " + p.name + " as one folder in" }); if (!into) return;
    const r = await P.pack(docs, p.id, into, step("Copying")); status("Saved " + p.name + " with " + r.count + (r.count === 1 ? " item" : " items") + " to " + r.dir + (r.missing ? ". " + r.missing + " no longer in Documents/Lab, not saved" : ""), r.missing ? "err" : "ok"); ipcRenderer.invoke("shell:show", r.dir); return r;
  });
  const bringIn = (from) => guard(async () => {
    from = from || await ipcRenderer.invoke("dlg:dir", { title: "Open the project folder (it ends in Lab project)" }); if (!from) return;
    const r = await P.unpack(docs, from, step("Bringing in")), parts = [[r.added, "new"], [r.updated, "updated"], [r.kept, "already here"]].filter(([n]) => n).map(([n, t]) => n + " " + t); pid = r.project.id; kind = ""; look(true);
    status("Brought in " + r.project.name + (parts.length ? ": " + parts.join(", ") : "") + "." + (r.missing ? " " + r.missing + " missing." : ""), r.missing ? "err" : "ok");
  });

  // ---------- keep up with the folder while Home is open ----------
  function look(force) {
    lib = P.library(docs); projects = P.list(docs); if (pid && !project()) pid = null; if (sel && !lib.has(sel)) sel = null;
    const now = JSON.stringify([[...lib.values()].map((x) => [x.id, x.rev, x.name]), projects]); if (!force && now === seen) return; const typing = document.activeElement && document.activeElement.id === "projectName"; if (typing && !force) return; seen = now; if (on) draw();
  }
  function watch() { clearTimeout(timer); if (!on) return; if (docs && !busy && !document.hidden) try { look(); } catch (e) { console.error(e); } timer = setTimeout(watch, 2000); }
  const ready = ipcRenderer.invoke("app:documents").then((d) => { docs = d; if (!c.selfTest) { look(); if (lib.size) c.start(); } if (on) { look(true); } });
  return { ready, saveOut, bringIn, look: () => look(true), show(v) { on = v; if (v && docs) look(true); watch(); } };
}
module.exports = { createHome };
