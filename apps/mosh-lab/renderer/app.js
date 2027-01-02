"use strict";
// Mosh Lab renderer: open a clip, pick a look, edit mosh layers on the timeline, preview live, export.
const { ipcRenderer } = require("electron");
const path = require("path");
const SRC = path.join(__dirname, "..", "src");
const Mosh = require(path.join(SRC, "mosh.js"));
const Video = require(path.join(SRC, "video.js"));
const Project = require(path.join(SRC, "project.js"));
const Ctl = require(path.join(SRC, "controls.js")), Vary = require(path.join(SRC, "vary.js"));
const Stems = require(path.join(SRC, "stems.js"));
const StateUI = require(path.join(SRC, "state", "state-ui.js"));
const Link = require(path.join(__dirname, "link.js"));
const fs = require("fs");

const $ = (id) => document.getElementById(id);
const PROXY_MAX = 480, PROXY_CAP = 1800;
const FX_COLOURS = { melt: "#ff2a55", bloom: "#ff9f1c", drift: "#8fd8ff", swap: "#b14cff", rot: "#39ff14", tear: "#f5ff3b", sort: "#ff2fd6",
  echo: "#7fffd4", stutter: "#ff6b3d", tunnel: "#6f8cff", smear: "#ffd23f", slit: "#4de1ff", mirror: "#c9ff5e", bend: "#ff8fb3", split: "#ff5e5e", crush: "#9dff9d", acid: "#e85cff", snow: "#c8c8c8" };

const st = {
  file: null, name: "", bytes: null, info: null, proxy: null, analysed: null, cuts: [],
  swap: null, swapName: "", swapFile: null, projectFile: null, look: "classic-melt", len: 100, seed: 1, layers: [], sel: -1,
  out: [], gen: 0, frame: 0, playing: false, original: false, range: null   // range: [first, last + 1] of the part to export, or null
};

let splitting = null;             // the song split that is running, if any
let hist = null, looks = null;   // undo history and My looks, made at the end of this file

// ---------- status + LED ----------
function status(msg, kind) {
  $("status").textContent = msg;
  $("led").className = "led" + (kind ? " " + kind : "");
  $("ledtxt").textContent = kind === "busy" ? "BUSY" : kind === "err" ? "ERROR" : "READY";
}
function meter(t) { $("meterFill").style.width = Math.round(Math.max(0, Math.min(1, t)) * 100) + "%"; }
const tick = () => new Promise((r) => setTimeout(r, 0));

// ---------- hover help (short hint at 0.6 s, full help at 5 s; Assistance switch turns it off) ----------
(function help() {
  let t1 = 0, t2 = 0, el = null;
  const box = $("help");
  const hide = () => { clearTimeout(t1); clearTimeout(t2); box.hidden = true; el = null; };
  function show(target, full, x, y) {
    const txt = target.dataset.help;
    box.textContent = full ? txt : txt.split(/(?<=\.)\s/)[0];
    box.className = "help" + (full ? "" : " short"); box.hidden = false;
    box.style.left = Math.min(innerWidth - 300, x + 12) + "px"; box.style.top = Math.min(innerHeight - 80, y + 16) + "px";
  }
  document.addEventListener("mouseover", (e) => {
    const t = e.target.closest("[data-help]");
    if (t === el) return;
    hide();
    if (!t || !$("assist").checked) return;
    el = t; const x = e.clientX, y = e.clientY;
    t1 = setTimeout(() => show(t, false, x, y), 600);
    t2 = setTimeout(() => show(t, true, x, y), 5000);
  });
  document.addEventListener("mousedown", hide);
  $("assist").addEventListener("change", hide);
})();

// ---------- opening ----------
const openAny = (file) => (/\.moshlab$/i.test(file) ? openProject(file) : openFile(file));
// `project`: a loaded project whose layers go on the clip instead of the current look. Returns true when the clip opened.
async function openFile(file, project) {
  st.levels = st.parts = null; if (splitting) ipcRenderer.invoke("stems:cancel");
  stop();
  status("Opening " + path.basename(file) + "...", "busy");
  try {
    const bytes = new Uint8Array(await ipcRenderer.invoke("fs:read", file));
    const info = await Video.probe(bytes);
    st.file = file; st.name = path.basename(file).replace(/\.[^.]+$/, ""); st.bytes = bytes; st.info = info;
    $("drop").classList.add("hidden");
    const t0 = performance.now();
    st.proxy = await Video.proxy(bytes, info, PROXY_MAX, PROXY_CAP, (n, total) => {
      meter(n / total);
      if (n % 30 === 0) status("Decoding preview " + n + " / " + total + "...", "busy");
    });
    st.analysed = st.proxy.frames.map(Mosh.analyse);
    st.cuts = Mosh.findCuts(st.analysed);
    st.frame = 0; st.projectFile = null; st.range = null; closeTiles();
    if (project) {
      st.look = project.look; st.len = project.len; st.seed = project.seed; st.range = project.range && project.range[0] < frames() ? [project.range[0], Math.min(frames(), project.range[1])] : null; st.layers = Project.readLayers(project.layers, frames(), (v) => v); st.sel = st.layers.length ? 0 : -1;
      syncPanel(); rerender();
    } else applyLook();
    if (hist) hist.reset();   // layers belong to one clip, so undo starts fresh
    status(path.basename(file) + ": " + info.w + " x " + info.h + ", " + info.fps + " fps, " + info.frames + " frames, " +
      st.cuts.length + " cut(s) found" + (info.frames > PROXY_CAP ? " (preview shows the first " + PROXY_CAP + " frames)" : "") +
      " in " + Math.round(performance.now() - t0) + " ms", "ok");
    return true;
  } catch (e) { console.error(e); status("Could not open " + path.basename(file) + ": " + e.message, "err"); return false; }
}
// ---------- projects ----------
async function saveProject(as) {
  if (!st.proxy) return status("Open a video first.", "err");
  const file = (!as && st.projectFile) || await ipcRenderer.invoke("dlg:save", { title: "Save project", name: st.name + ".moshlab", filters: [{ name: "Mosh Lab project", extensions: ["moshlab"] }] });
  if (file) await writeProject(file);
}
async function writeProject(file) {
  try {
    const exports = { format: $("format").value, size: $("size").value, gifFps: +$("gifFps").value, audio: $("audio").checked, quality: $("quality").value, loop: $("loop").value };
    await ipcRenderer.invoke("fs:write", file, Project.saveProject({ file: st.file, swapFile: st.swapFile, look: st.look, len: st.len, seed: st.seed, range: st.range, layers: st.layers, exports }, file));
    st.projectFile = file; status("Saved project " + path.basename(file), "ok");
  } catch (e) { status("Could not save the project: " + e.message, "err"); }
}
async function openProject(file) {
  try {
    const p = Project.loadProject(new TextDecoder().decode(await ipcRenderer.invoke("fs:read", file)));
    const find = async (c, what) => Link.current(c.path) || Project.findClip(c, file, fs.existsSync) || (status(what + " has moved: " + path.basename(c.path) + ". Show me where it is.", "err"), ipcRenderer.invoke("dlg:open", { title: "Find " + path.basename(c.path) }));
    const clip = await find(p.clip, "The video"); if (!clip) return status("Project not opened: its video was not found.", "err");
    st.swap = st.swapBytes = st.swapFile = null; st.swapName = "";
    if (!(await openFile(clip, p))) return;
    if (p.second) { const s2 = await find(p.second, "The second clip"); if (s2) await openSwap(s2); }
    const x = p.exports; for (const id of ["format", "size", "quality"]) if ([...$(id).options].some((o) => o.value === String(x[id]))) $(id).value = x[id];
    if (x.gifFps) { $("gifFps").value = x.gifFps; $("gifFpsOut").textContent = $("gifFps").value; } if (typeof x.audio === "boolean") $("audio").checked = x.audio; $("loop").value = [...$("loop").options].some((o) => o.value === x.loop) ? x.loop : "0";
    st.projectFile = file; if (hist) hist.reset();
    status("Opened project " + path.basename(file) + ": " + st.layers.length + " layer(s)" + (p.second && !st.swap ? ", second clip missing" : ""), p.second && !st.swap ? "err" : "ok");
  } catch (e) { console.error(e); status("Could not open " + path.basename(file) + ": " + e.message, "err"); }
}
async function openSwap(file) {
  if (!st.proxy) { status("Open the main clip first.", "err"); return; }
  status("Reading motion from " + path.basename(file) + "...", "busy");
  try {
    st.swap = await Video.swapSource(new Uint8Array(await ipcRenderer.invoke("fs:read", file)), st.proxy.frames.length);
    st.swapBytes = new Uint8Array(await ipcRenderer.invoke("fs:read", file));
    st.swapName = path.basename(file); st.swapFile = file;
    if (!st.layers.some((l) => l.fx === "swap")) { st.look = "swap-dream"; $("look").value = st.look; applyLook(); } else rerender();
    status("Vector swap: motion from " + st.swapName, "ok");
  } catch (e) { console.error(e); status("Could not read " + path.basename(file) + ": " + e.message, "err"); }
}

// ---------- looks + layers ----------
function frames() { return st.proxy ? st.proxy.frames.length : 0; }
function applyLook() {
  const look = Mosh.LOOKS.find((l) => l.id === st.look);
  if (!look) return;   // a saved look has its own layers; Mosh length only shapes the built-in ones
  st.layers = Mosh.lookLayers(look, frames(), st.cuts, { length: st.len / 100 });
  st.sel = st.layers.length ? 0 : -1;
  buildLayers(); rerender();
}
let rows = [];   // the dials of the open card, so moving the playhead can show their keyframed values
const now = (L, key) => {   // a dial's value at the playhead
  if (L.dials && L.dials[key] && L.dials[key].length) return Mosh.valueAt(L.dials[key], st.frame, L.curve);
  if (key === "opacity") return L.opacity == null ? 1 : L.opacity;
  if (key.startsWith("mask.")) { const k = key.slice(5), v = (L.mask || {})[k]; return v == null ? Ctl.MASK_CONTROLS[k].def : v; }
  return L.params && L.params[key] != null ? L.params[key] : Mosh.EFFECTS[L.fx].defaults[key];
};
const rest = (L, key) => (key === "opacity" ? 1 : key.startsWith("mask.") ? Ctl.MASK_CONTROLS[key.slice(5)].def : Mosh.EFFECTS[L.fx].defaults[key]);
function putBase(L, key, v) { if (key === "opacity") L.opacity = v; else if (key.startsWith("mask.")) L.mask = { ...L.mask, [key.slice(5)]: v }; else L.params = { ...L.params, [key]: v }; }
// a dial with keyframes gets a key at the playhead; a dial without them just changes
function putDial(L, key, v) {
  const keys = L.dials && L.dials[key];
  if (keys && keys.length) L.dials = { ...L.dials, [key]: keys.filter((q) => q[0] !== st.frame).concat([[st.frame, v]]).sort((a, b) => a[0] - b[0]) }; else putBase(L, key, v);
}
function toggleKey(L, key) {
  const keys = (L.dials && L.dials[key]) || [], v = now(L, key), left = keys.filter((q) => q[0] !== st.frame), d = { ...L.dials };
  if (left.length === keys.length) d[key] = keys.concat([[st.frame, v]]).sort((a, b) => a[0] - b[0]); else if (left.length) d[key] = left; else { delete d[key]; putBase(L, key, v); }
  L.dials = d; rerender(); syncRows();
}
function dialRow(L, key, given) {
  const c = Ctl.controlFor(key), k = c.unit === "%" ? 100 : 1, dec = String(c.step * k).includes(".") ? 1 : 0, show = (v) => (v * k).toFixed(dec) + c.unit, home = rest(L, key);
  const f = document.createElement("div"); f.className = "field dial"; f.dataset.help = ((given && given.help) || c.help) + " Type an exact value, or double-click the name to go back to " + show(home) + ".";
  f.innerHTML = "<span></span><input type=range><input type=text class=exact inputmode=decimal>" + (c.still ? "" : "<button class=key data-help='Keyframe: sets this dial\'s value at the playhead. Move the playhead, change the dial, and it moves between the two. Press again to remove the key.'>&#9670;</button>");
  const [name, r, x, b] = f.children, label = (given && given.label) || c.label; name.textContent = label; r.setAttribute("aria-label", label); x.setAttribute("aria-label", label + ", exact value");
  r.min = c.min; r.max = c.max; r.step = c.step;
  const sync = () => { const v = now(L, key), keys = (L.dials && L.dials[key]) || []; r.value = v; if (document.activeElement !== x) x.value = show(v); if (b) b.className = "key" + (keys.some((q) => q[0] === st.frame) ? " on" : keys.length ? " has" : ""); };
  const set = (v) => { putDial(L, key, Math.round(Ctl.fit(c, v) * 1000) / 1000); sync(); rerender(); };
  r.oninput = () => { x.value = show(+r.value); }; r.onchange = () => set(+r.value);
  x.onfocus = () => x.select(); x.onkeydown = (e) => { if (e.key === "Enter") x.blur(); };
  x.onchange = () => { const v = parseFloat(x.value) / k; if (Number.isFinite(v)) set(v); x.value = show(now(L, key)); };
  name.ondblclick = () => { if (L.dials && L.dials[key]) { L.dials = { ...L.dials }; delete L.dials[key]; } putBase(L, key, home); sync(); rerender(); };
  if (b) b.onclick = () => toggleKey(L, key);
  sync(); rows.push(sync); return f;
}
const syncRows = () => rows.forEach((f) => f());
function pickRow(label, helpTxt, options, value, cb) {
  const f = document.createElement("label"); f.className = "field"; f.dataset.help = helpTxt; const n = document.createElement("span"), s = document.createElement("select"); n.textContent = label;
  for (const [id, t] of Object.entries(options)) s.add(new Option(t, id, false, id === value)); s.onchange = () => cb(s.value); f.append(n, s); return f;
}
function select(k) { if (st.sel === k) return; st.sel = k; buildLayers(); drawTimeline(); }
// one card per layer; the picked one is open, the others show their name and buttons
function buildLayers() {
  const box = $("layers"); box.textContent = ""; rows = [];
  const change = () => { buildLayers(); rerender(); }, heard = new Set(Mosh.audible(st.layers));
  st.layers.forEach((L, k) => {
    const fx = Mosh.EFFECTS[L.fx], P = { ...fx.defaults, ...L.params }, open = k === st.sel;
    const card = document.createElement("div");
    card.className = "card layer" + (open ? " sel" : "") + (heard.has(L) ? "" : " off"); card.style.setProperty("--lc", FX_COLOURS[L.fx]);
    const head = document.createElement("h2"); head.innerHTML = "<span></span><i></i>"; head.dataset.help = "Click to open this layer."; head.firstChild.textContent = (k + 1) + "  " + fx.name; head.lastChild.textContent = L.mute ? "muted" : L.solo ? "solo" : ""; head.onclick = () => select(k); card.appendChild(head);
    const bar = document.createElement("div"); bar.className = "row six"; card.appendChild(bar);
    const act = (t, helpTxt, on, f, off) => { const b = document.createElement("button"); b.textContent = t; b.dataset.help = helpTxt; b.className = on ? "on" : ""; b.disabled = !!off; b.onclick = f; bar.appendChild(b); return b; };
    const move = (d) => { const a = st.layers, t = a[k]; a[k] = a[k + d]; a[k + d] = t; st.sel = k + d; change(); };
    act("Mute", "Switch this layer off without removing it.", L.mute, () => { if (L.mute) delete L.mute; else L.mute = true; change(); });
    act("Solo", "Show only this layer (and other solo layers). Exports follow this too.", L.solo, () => { if (L.solo) delete L.solo; else L.solo = true; change(); });
    act("Copy", "Make a second layer with the same settings.", false, () => { const c = structuredClone(L); c.seed = (L.seed || 0) + 1; st.layers.splice(k + 1, 0, c); st.sel = k + 1; change(); });
    act("Up", "Run this layer earlier. Layers run from top to bottom.", false, () => move(-1), k === 0);
    act("Down", "Run this layer later. Layers run from top to bottom.", false, () => move(1), k === st.layers.length - 1);
    act("Delete", "Remove this layer.", false, () => { st.layers.splice(k, 1); st.sel = Math.min(st.sel, st.layers.length - 1); change(); }).dataset.act = "remove";
    box.appendChild(card); if (!open) return;
    const sel = document.createElement("select");
    sel.dataset.help = "Effect for this layer. " + Object.values(Mosh.EFFECTS).map((e) => e.name + ": " + e.help).join(" ");
    for (const [title, want] of [["Mosh (moves the pixels)", true], ["On top", false]]) { const g = document.createElement("optgroup"); g.label = title; for (const [id, e] of Object.entries(Mosh.EFFECTS)) if (Mosh.MOTION_FX.has(id) === want) g.append(new Option(e.name, id, false, id === L.fx)); sel.append(g); }
    sel.onchange = () => { L.fx = sel.value; L.params = {}; delete L.feeds; delete L.drive; if (L.dials) L.dials = Object.fromEntries(Object.entries(L.dials).filter(([q]) => q === "opacity" || q.startsWith("mask."))); change(); };
    card.appendChild(sel);
    const says = document.createElement("div"); says.className = "says"; says.textContent = fx.help; card.appendChild(says);
    const io = document.createElement("div"); io.className = "inout";
    io.innerHTML = "<label data-help='First frame of this layer.'>In <input type=number min=0></label><label data-help='Last frame of this layer (not included).'>Out <input type=number min=1></label>";
    const [iIn, iOut] = io.querySelectorAll("input");
    iIn.value = L.in; iOut.value = L.out; iIn.max = iOut.max = frames();
    iIn.onchange = () => { L.in = clampInt(iIn.value, 0, L.out - 1); iIn.value = L.in; rerender(); };
    iOut.onchange = () => { L.out = clampInt(iOut.value, L.in + 1, frames()); iOut.value = L.out; rerender(); };
    card.appendChild(io);
    for (const key of Object.keys(fx.defaults)) {
      const c = Ctl.CONTROLS[key], put = (v) => { L.params = { ...L.params, [key]: v }; rerender(); };
      if (c.kind === "num") card.appendChild(dialRow(L, key, { label: fx.labels && fx.labels[key] }));
      else card.appendChild(c.kind === "on" ? toggle(c.label, P[key], c.help, put) : pickRow(c.label, c.help, c.options, P[key], put));
    }
    const mix = document.createElement("div"); mix.className = "sub"; mix.innerHTML = "<div class=subhead data-help='How this layer is laid over what is below it.'>Blend</div>";
    mix.append(pickRow("Mode", "How this layer mixes with the picture below it. A blended Mosh layer keeps moving its own pixels underneath.", Object.fromEntries(Object.entries(Mosh.BLENDS).map(([id, b]) => [id, b.name])), L.blend || "normal", (v) => { L.blend = v; rerender(); }), dialRow(L, "opacity"));
    if (!Mosh.MOTION_FX.has(L.fx)) mix.append(toggle("Feed into the mosh", L.feeds == null ? fx.feeds : L.feeds, "On: Melt, Bloom, Drift and Vector swap pick this effect up and drag it along, so it builds up. Off: it lies on top.", (v) => { L.feeds = v; rerender(); }));
    card.append(mix, strengthBox(L), maskBox(L));
  });
}
// ---------- 2.0: strength over time (keyframes) ----------
function strengthBox(L) {
  const box = document.createElement("div"); box.className = "sub";
  const n = (L.keys || []).length;
  box.innerHTML = "<div class=subhead data-help='Strength over time: keyframes multiply this layer\'s Amount. The white line on the timeline shows them.'>Strength over time <output>" + (n ? n + " key" + (n > 1 ? "s" : "") : "steady") + "</output></div>" +
    "<label class=field data-help='Strength for the next key you add at the playhead.'><span>Key value</span><input type=range min=0 max=1 step=0.01><output></output></label>" +
    "<div class=row><button data-k=add data-help='Add a key at the playhead with the Key value.'>Key here</button><button data-k=fin data-help='Ramp up from nothing over the first second of the layer.'>Fade in</button><button data-k=fout data-help='Ramp down to nothing over the last second of the layer.'>Fade out</button></div>" +
    "<label class=field data-help='What drives this layer. Whole sound works at once. Drums, bass, vocals and other instruments split the song on this computer first; that takes a while the first time for each clip.'><span>Listen to</span><select data-k=part></select></label>" +
    "<label class=field data-help='What the sound moves: the strength of the whole layer, or one of its dials.'><span>Moves</span><select data-k=drive></select></label>" +
    "<div class=row><button data-k=beat data-help='Drive this layer from the sound picked in Listen to. Drums and Whole sound jump on every hit; bass, vocals and other instruments rise and fall with their loudness.'>Follow the beat</button><button data-k=clear data-help='Remove all keys: full strength for the whole layer.'>Clear keys</button></div>";
  const r = box.querySelector("input"), o = box.querySelector("label output");
  r.value = L.keyValue == null ? 1 : L.keyValue; o.textContent = Math.round(r.value * 100) + "%";
  r.oninput = () => { L.keyValue = +r.value; o.textContent = Math.round(r.value * 100) + "%"; };
  const set = (keys) => { L.keys = keys; buildLayers(); rerender(); };
  const others = (keep) => (L.keys || []).filter(keep);
  const sec = Math.max(2, Math.round(st.info ? st.info.fps : 24));
  box.querySelector("[data-k=add]").onclick = () => set(others((q) => q[0] !== st.frame).concat([[st.frame, L.keyValue == null ? 1 : L.keyValue]]));
  box.querySelector("[data-k=fin]").onclick = () => set(others((q) => q[0] < L.in || q[0] > L.in + sec).concat([[L.in, 0], [Math.min(L.out, L.in + sec), 1]]));
  box.querySelector("[data-k=fout]").onclick = () => set(others((q) => q[0] < L.out - sec || q[0] > L.out).concat([[Math.max(L.in, L.out - sec), 1], [L.out, 0]]));
  box.querySelector("[data-k=clear]").onclick = () => set([]);
  const part = box.querySelector("[data-k=part]");
  for (const [id, f] of Object.entries(Mosh.FOLLOW)) part.add(new Option(f.name, id, false, id === (L.follow || "all")));
  const drive = box.querySelector("[data-k=drive]"), fx = Mosh.EFFECTS[L.fx]; drive.add(new Option("Strength", "strength"));
  for (const k of Object.keys(fx.defaults)) if (Ctl.CONTROLS[k].kind === "num" && !Ctl.CONTROLS[k].still) drive.add(new Option((fx.labels && fx.labels[k]) || Ctl.CONTROLS[k].label, k));
  drive.value = L.drive || "strength"; drive.onchange = () => { L.drive = drive.value; if (hist) hist.touch(); };
  box.appendChild(pickRow("Between keys", "How values move from one key to the next, for this layer's strength and all its dials.", Mosh.CURVES, L.curve || "linear", (v) => { L.curve = v; rerender(); }));
  part.onchange = () => { L.follow = part.value; if (hist) hist.touch(); };
  box.querySelector("[data-k=beat]").onclick = () => follow(L).catch((e) => status(e.message === "cancelled" ? "Song split cancelled." : "Follow the beat: " + e.message, e.message === "cancelled" ? "ok" : "err"));
  return box;
}
async function follow(L) {
  const id = L.follow || "all", f = Mosh.FOLLOW[id], bytes = st.bytes; if (!bytes) return;
  let level;
  if (id === "all") {
    if (!st.levels) { status("Listening to the clip's sound...", "busy"); const lv = await Video.audioLevels(bytes, st.info); if (st.bytes !== bytes) return; st.levels = lv; }
    level = st.levels;
  } else {
    if (splitting) return status("The song is still being split. Wait for it to finish, or press Cancel split.", "err");
    if (!st.parts) { const p = await splitSong(); if (!p || st.bytes !== bytes) return; st.parts = p; }
    level = st.parts[id];
    if (!level) return status("No " + f.name.toLowerCase() + " found in this clip's sound.", "err");
  }
  if (!st.layers.includes(L)) return status("The song is split. Press Follow the beat on the layer you want.", "ok");   // undone or removed while waiting
  const keys = f.keys(level, L.in, L.out >= frames() ? st.info.frames : L.out), dial = L.drive && L.drive !== "strength" && L.drive in Mosh.EFFECTS[L.fx].defaults ? L.drive : "";
  if (dial) {   // from the dial's own value when it is quiet to the end of the dial on a full hit
    const c = Ctl.CONTROLS[dial], low = (L.params && L.params[dial] != null) ? L.params[dial] : rest(L, dial); L.dials = { ...L.dials, [dial]: keys.map(([i, v]) => [i, Math.round((low + (c.max - low) * v) * 1000) / 1000]) };
  } else L.keys = keys;
  buildLayers(); rerender();
  status("Following " + f.name.toLowerCase() + ": " + keys.length + " keys from the clip's sound.", "ok");
}
// ---------- 2.2: song splitter (drums, bass, vocals, other), all on this computer ----------
async function splitSong() {
  const { bytes, info } = st, invoke = (...a) => ipcRenderer.invoke(...a).catch((e) => { throw new Error(e.message.replace(/^Error invoking remote method '[^']*': (Error: )?/, "")); });
  splitting = true; $("cancelSplit").hidden = false;
  let tmp = null;
  try {
    const id = require("crypto").createHash("sha256").update(bytes).digest("hex").slice(0, 32) + "-" + info.frames, old = await invoke("stems:saved", id);
    if (old) return old;
    if (!info.hasAudio) throw new Error("this clip has no sound");
    if (!(await invoke("stems:ready"))) { status("The song splitter was not downloaded. Whole sound works without it.", "ok"); return null; }
    status("Reading the clip's sound...", "busy");
    const mix = await Video.stereoMix(bytes, info, Stems.RATE);
    tmp = path.join(require("os").tmpdir(), "mosh-lab-" + process.pid + "-" + Date.now() + ".f32");
    fs.writeFileSync(tmp, new Uint8Array(mix.buffer));
    if (st.bytes !== bytes) return null;
    return await invoke("stems:split", { id, mix: tmp, total: mix.length / 2, info: { frames: info.frames, fps: info.fps } });
  } finally { splitting = null; $("cancelSplit").hidden = true; meter(1); if (tmp) fs.rmSync(tmp, { force: true }); }
}
let splitT0 = 0;
ipcRenderer.on("stems:progress", (e, m) => {
  if (!splitting) return;
  if (m.step === "download") { meter(m.p); status("Downloading the song splitter (once): " + Math.round(m.p * 100) + "%", "busy"); }
  else if (m.step === "load") { splitT0 = performance.now(); meter(0); status("Starting the song splitter...", "busy"); }
  else { const left = Math.ceil((performance.now() - splitT0) / m.n * (m.of - m.n) / 1000); meter(m.n / m.of); status("Splitting the song: " + m.n + " / " + m.of + (left > 0 ? ", about " + (left < 90 ? left + " s" : Math.round(left / 60) + " min") + " left" : ""), "busy"); }
});
$("cancelSplit").onclick = () => ipcRenderer.invoke("stems:cancel");
// ---------- 2.0: mosh mask ----------
function maskBox(L) {
  const mk = L.mask || { kind: "none" }, box = document.createElement("div"); box.className = "sub";
  box.innerHTML = "<div class=subhead data-help='Mosh mask: where this layer acts. Everything outside stays clean, like a mosh map.'>Mask</div><select data-help='Where this layer acts.'></select>";
  const sel = box.querySelector("select");
  for (const [id, m] of Object.entries(Mosh.MASKS)) sel.add(new Option(m.name, id, false, id === (mk.kind || "none")));
  const upd = (patch) => { L.mask = { ...(L.mask || mk), ...patch }; buildLayers(); rerender(); };
  sel.onchange = () => upd({ kind: sel.value });
  for (const k of Ctl.MASK[mk.kind] || []) box.appendChild(dialRow(L, "mask." + k, mk.kind === "moving" ? { label: "Threshold", help: "How much movement counts as moving." } : null));
  if (mk.kind === "map") {
    const b = document.createElement("button"); b.textContent = mk.picture ? "Change map (" + (mk.pictureName || "picture") + ")" : "Load map picture";
    b.dataset.help = "A black-and-white picture: white = mosh, black = clean. It is stretched to the video.";
    b.onclick = async () => {
      const f = await ipcRenderer.invoke("dlg:open", { title: "Mosh map picture (white = mosh)", image: true }); if (!f) return;
      try { upd({ picture: await loadMap(f), pictureName: path.basename(f) }); } catch (e) { status("Could not read that picture: " + e.message, "err"); }
    };
    box.appendChild(b);
  }
  if (mk.kind && mk.kind !== "none") box.appendChild(toggle("Invert", mk.invert, "Swap where the mask acts and where it stays clean.", (v) => upd({ invert: v })));
  return box;
}
async function loadMap(file) {
  const bm = await createImageBitmap(new Blob([await ipcRenderer.invoke("fs:read", file)]));
  const w = Math.min(512, bm.width), h = Math.max(1, Math.round(bm.height * w / bm.width)), c = new OffscreenCanvas(w, h), g = c.getContext("2d");
  g.drawImage(bm, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data, data = new Float32Array(w * h);
  for (let i = 0; i < data.length; i++) data[i] = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) / 255;
  return { w, h, data };
}
function toggle(label, on, helpTxt, cb) {
  const l = document.createElement("label"); l.className = "switch"; l.dataset.help = helpTxt;
  l.innerHTML = "<input type=checkbox><span></span>" + label;
  const i = l.querySelector("input"); i.checked = !!on; i.onchange = () => cb(i.checked);
  return l;
}
const clampInt = (v, a, b) => Math.max(a, Math.min(b, Math.round(+v || 0)));

// ---------- preview render (whole clip, in order, in the background; restarts when anything changes) ----------
function rerender() { if (hist) hist.touch(); st.gen++; st.out = []; drawTimeline(); renderLoop(st.gen); }
async function renderLoop(gen) {
  if (!st.proxy) return;
  const fr = st.proxy.frames, first = st.layers.length ? Math.min(...st.layers.map((l) => l.in)) : fr.length;
  const mosher = Mosh.createMosher({ layers: st.layers, seed: st.seed, scale: st.proxy.scale });
  const t0 = performance.now();
  status("Moshing preview...", "busy");
  for (let i = 0; i < fr.length; i++) {
    if (gen !== st.gen) return;
    // frames before the first layer pass through; the mosher still sees the frame before the first layer
    st.out[i] = i < first - 1 ? fr[i] : mosher.step(fr[i], i, swapAt(i));
    if (i % 6 === 5) { meter((i + 1) / fr.length); if (!st.playing) show(); await tick(); }
  }
  meter(1);
  if (gen === st.gen) { show(); drawTimeline(); status("Preview ready: " + st.layers.length + " layer(s), " + fr.length + " frames in " + Math.round(performance.now() - t0) + " ms", "ok"); }
}
function swapAt(i) { if (!st.swap) return null; const k = i % st.swap.length; return { swapA: st.swap[k], swapPrevA: st.swap[(k - 1 + st.swap.length) % st.swap.length] }; }

// ---------- drawing ----------
function show() {
  if (!st.proxy) return;
  const i = st.frame, f = st.original ? st.proxy.frames[i] : (st.out[i] || st.proxy.frames[i]), cv = $("view");
  if (cv.width !== f.w || cv.height !== f.h) { cv.width = f.w; cv.height = f.h; }
  cv.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(f.data.buffer, f.data.byteOffset, f.data.length), f.w, f.h), 0, 0);
  $("frameinfo").textContent = "frame " + i + " / " + (frames() - 1) + "   " + (i / st.info.fps).toFixed(2) + " s" + (st.out[i] ? "" : "   (rendering)");
  drawPlayhead(); paintJog(); if (!st.playing) syncRows();
}
// timeline: thumbnails (top 44 px), cut ticks, one bar row per layer, playhead
const TL = { thumbH: 44, rowH: 16, top: 52 };
let tlBase = null;
function drawTimeline() {
  $("timeline").style.height = Math.max(140, TL.top + st.layers.length * TL.rowH + 8) + "px";   // the box around it scrolls
  const cv = $("timeline"), w = cv.clientWidth * devicePixelRatio, h = cv.clientHeight * devicePixelRatio;
  if (!w) return;
  cv.width = w; cv.height = h;
  const g = cv.getContext("2d"), n = frames(), s = devicePixelRatio;
  g.fillStyle = "#050505"; g.fillRect(0, 0, w, h);
  if (!n) { tlBase = g.getImageData(0, 0, w, h); return; }
  const th = TL.thumbH * s, tw = Math.max(1, Math.round(th * st.proxy.w / st.proxy.h)), count = Math.ceil(w / tw);
  const tmp = new OffscreenCanvas(st.proxy.w, st.proxy.h), tg = tmp.getContext("2d");
  for (let k = 0; k < count; k++) {
    const i = Math.min(n - 1, Math.floor((k * tw + tw / 2) / w * n)), f = st.out[i] || st.proxy.frames[i];
    tg.putImageData(new ImageData(new Uint8ClampedArray(f.data.buffer, f.data.byteOffset, f.data.length), f.w, f.h), 0, 0);
    g.drawImage(tmp, k * tw, 0, tw, th);
  }
  g.fillStyle = "#ff2a55";
  for (const c of st.cuts) { const x = Math.round(c / n * w); g.fillRect(x - s, 0, 2 * s, h); g.beginPath(); g.moveTo(x - 5 * s, th); g.lineTo(x + 5 * s, th); g.lineTo(x, th + 7 * s); g.fill(); }
  const heard = new Set(Mosh.audible(st.layers));
  st.layers.forEach((L, k) => {
    const y = (TL.top + k * TL.rowH) * s, x0 = L.in / n * w, x1 = L.out / n * w;
    if (y > h) return;
    g.fillStyle = FX_COLOURS[L.fx]; g.globalAlpha = !heard.has(L) ? 0.15 : k === st.sel ? 0.95 : 0.55;
    g.fillRect(x0, y, Math.max(2 * s, x1 - x0), (TL.rowH - 4) * s);
    g.globalAlpha = 1; g.fillStyle = "#000"; g.font = (10 * s) + "px sans-serif";
    if (x1 - x0 > 60 * s) g.fillText(Mosh.EFFECTS[L.fx].name, x0 + 4 * s, y + 9 * s);
    if (k === st.sel) { g.strokeStyle = "#fff"; g.lineWidth = s; g.strokeRect(x0 + 0.5, y + 0.5, Math.max(2 * s, x1 - x0) - 1, (TL.rowH - 4) * s - 1); }
    if (L.keys && L.keys.length) {   // strength over time
      const bh = (TL.rowH - 4) * s; g.strokeStyle = "#fff"; g.lineWidth = 1.5 * s; g.beginPath();
      const stepF = Math.max(1, Math.floor((L.out - L.in) / Math.max(1, (x1 - x0) / s)));
      for (let f = L.in; f <= L.out; f += stepF) { const x = f / n * w, yy = y + bh - Mosh.envelope(L.keys, f, L.curve) * bh; f === L.in ? g.moveTo(x, yy) : g.lineTo(x, yy); }
      g.stroke();
    }
    if (L.dials) {   // dial keys
      const at = new Set(Object.values(L.dials).flatMap((d) => d.map((q) => q[0]))); if (at.size < 200) { g.fillStyle = "#fff"; for (const f of at) { const x = f / n * w, c = y + (TL.rowH - 4) * s / 2; g.beginPath(); g.moveTo(x, c - 4 * s); g.lineTo(x + 4 * s, c); g.lineTo(x, c + 4 * s); g.lineTo(x - 4 * s, c); g.fill(); } }
    }
  });
  if (st.range) { const a = st.range[0] / n * w, b = st.range[1] / n * w; g.fillStyle = "rgba(0,0,0,0.65)"; g.fillRect(0, 0, a, h); g.fillRect(b, 0, w - b, h); g.fillStyle = "#8fd8ff"; g.fillRect(a, 0, 2 * s, h); g.fillRect(b - 2 * s, 0, 2 * s, h); }
  $("rangeOut").textContent = st.range ? "Frames " + st.range[0] + " to " + (st.range[1] - 1) + " (" + ((st.range[1] - st.range[0]) / st.info.fps).toFixed(1) + " s)" : "Whole clip";
  tlBase = g.getImageData(0, 0, w, h);
  drawPlayhead();
}
function drawPlayhead() {
  const cv = $("timeline"), g = cv.getContext("2d"), n = frames();
  if (!tlBase || !n || tlBase.width !== cv.width) return;
  g.putImageData(tlBase, 0, 0);
  const x = (st.frame + 0.5) / n * cv.width;
  g.fillStyle = "#8fd8ff"; g.fillRect(x - devicePixelRatio / 2, 0, devicePixelRatio, cv.height);
}
// timeline mouse: playhead, or drag a layer's body / ends
(function timelineMouse() {
  const cv = $("timeline");
  let drag = null;
  const at = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: e.clientY - r.top }; };
  cv.addEventListener("mousedown", (e) => {
    const n = frames(); if (!n) return;
    const p = at(e), f = Math.floor(p.x * n), k = Math.floor((p.y - TL.top) / TL.rowH), L = st.layers[k];
    if (p.y >= TL.top && L) {
      const edge = 6 / cv.getBoundingClientRect().width * n;
      const mode = Math.abs(f - L.in) <= edge ? "in" : Math.abs(f - L.out) <= edge ? "out" : (f >= L.in && f < L.out ? "move" : null);
      select(k);
      if (mode) { drag = { mode, L, f0: f, in0: L.in, out0: L.out, keys0: L.keys, dials0: L.dials }; drawTimeline(); return; }
    }
    drag = { mode: "seek" }; seek(f);
  });
  addEventListener("mousemove", (e) => {
    if (!drag) return;
    const n = frames(), f = Math.max(0, Math.min(n, Math.round(at(e).x * n)));
    if (drag.mode === "seek") return seek(Math.min(n - 1, f));
    const L = drag.L, d = f - drag.f0;
    if (drag.mode === "in") L.in = Math.max(0, Math.min(L.out - 1, f));
    else if (drag.mode === "out") L.out = Math.max(L.in + 1, Math.min(n, f));
    else { const len = drag.out0 - drag.in0; L.in = Math.max(0, Math.min(n - len, drag.in0 + d)); L.out = L.in + len;
      const by = L.in - drag.in0, go = (a) => a.map(([q, v]) => [Math.max(0, q + by), v]);   // keyframes travel with their layer
      if (drag.keys0) L.keys = go(drag.keys0); if (drag.dials0) L.dials = Object.fromEntries(Object.entries(drag.dials0).map(([q, a]) => [q, go(a)])); }
    drag.moved = true; drawTimeline();
  });
  addEventListener("mouseup", () => { if (drag && drag.moved) { buildLayers(); rerender(); } drag = null; });
  addEventListener("resize", drawTimeline);
})();

// ---------- transport ----------
function seek(i) { st.frame = Math.max(0, Math.min(frames() - 1, i)); show(); }
const paintJog = window.LabCore ? LabCore.jog($("jogBox"), { frame: () => st.frame, count: () => (st.proxy ? frames() : 0), fps: () => st.info && st.info.fps, seek, hold: () => { if (st.playing) stop(); } }) : () => {};
let raf = 0, lastT = 0, acc = 0;
function play() {
  if (!st.proxy) return;
  st.playing = true; $("playBtn").textContent = "Pause"; $("playBtn").classList.add("on");
  lastT = performance.now(); acc = 0;
  const loop = (t) => {
    if (!st.playing) return;
    acc += (t - lastT) / 1000 * st.info.fps; lastT = t;
    if (acc >= 1) { const step = Math.floor(acc); acc -= step; const nx = st.frame + step; const [a, b] = st.range || [0, frames()]; st.frame = nx >= b || nx < a ? a : nx; show(); }
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
}
function stop() { st.playing = false; cancelAnimationFrame(raf); $("playBtn").textContent = "Play"; $("playBtn").classList.remove("on"); syncRows(); }
$("playBtn").onclick = () => (st.playing ? stop() : play());
$("startBtn").onclick = () => seek(0);
$("prevBtn").onclick = () => seek(st.frame - 1);
$("nextBtn").onclick = () => seek(st.frame + 1);
const orig = (on) => { st.original = on; $("origBtn").classList.toggle("on", on); show(); };
$("origBtn").addEventListener("mousedown", () => orig(true));
addEventListener("mouseup", () => { if (st.original) orig(false); });
addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") { e.preventDefault(); return void saveProject(e.shiftKey); }
  if (e.target.matches("input, select")) return;
  if (e.code === "Space") { e.preventDefault(); st.playing ? stop() : play(); }
  else if (e.code === "ArrowLeft") seek(st.frame - 1);
  else if (e.code === "ArrowRight") seek(st.frame + 1);
  else if (e.code === "Home") seek(0);
  else if (e.code === "KeyI") setRange(0);
  else if (e.code === "KeyO") setRange(1);
});

// ---------- 2.3: part of the clip to export ----------
function setRange(end) {
  if (!st.proxy) return; const r = st.range ? [...st.range] : [0, frames()];
  if (end) { r[1] = st.frame + 1; if (r[0] >= r[1]) r[0] = 0; } else { r[0] = st.frame; if (r[1] <= r[0]) r[1] = frames(); }
  st.range = r[0] === 0 && r[1] === frames() ? null : r; if (hist) hist.touch(); drawTimeline();
}
$("rangeIn").onclick = () => setRange(0); $("rangeEndBtn").onclick = () => setRange(1); $("rangeAll").onclick = () => { st.range = null; if (hist) hist.touch(); drawTimeline(); };
$("frameBtn").onclick = async () => {
  if (!st.bytes) return status("Open a video first.", "err");
  const f = await ipcRenderer.invoke("dlg:save", { title: "Save this frame", name: st.name + " mosh " + st.frame + ".png", filters: [{ name: "PNG", extensions: ["png"] }] }); if (f) saveFrame(f);
};
const saveFrame = (file) => doExport(file, "still", [st.frame, st.frame + 1]);

// ---------- 2.3: Surprise me and variations ----------
let tiles = null;
const dice = () => 1 + Math.floor(Math.random() * 999999);
function useLayers(layers, name) { closeTiles(); st.look = ""; st.layers = structuredClone(layers); st.sel = st.layers.length ? 0 : -1; syncPanel(); rerender(); if (name) status(name, "ok"); }
const another = (what) => (what === "vary" && st.layers.length ? Vary.vary(st.layers, dice(), +$("wild").value) : Vary.surprise(frames(), st.cuts, dice(), +$("wild").value, { swap: !!st.swap }));
function closeTiles() { if (tiles) { clearInterval(tiles.timer); tiles = null; } $("tiles").hidden = true; $("tiles").textContent = ""; }
// nine small moving versions of the busiest second around the first cut (or the playhead)
async function showTiles(what) {
  if (!st.proxy) return status("Open a video first.", "err");
  stop(); closeTiles(); st.gen++; const me = tiles = { timer: 0 }, box = $("tiles"), fr = st.proxy.frames, k = Math.min(1, 240 / Math.max(st.proxy.w, st.proxy.h)), w = Math.round(st.proxy.w * k), h = Math.round(st.proxy.h * k);
  const from = Math.max(0, Math.min(fr.length - 28, (st.frame > 0 ? st.frame : st.cuts.length ? st.cuts[0] : Math.floor(frames() / 3)) - 4)), to = Math.min(fr.length, from + 28), small = [];
  for (let i = from; i < to; i++) { const f = fr[i], d = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = (Math.floor(y / k) * f.w + Math.floor(x / k)) * 4, b = (y * w + x) * 4; d[b] = f.data[a]; d[b + 1] = f.data[a + 1]; d[b + 2] = f.data[a + 2]; d[b + 3] = 255; } small.push({ w, h, data: d }); }
  box.hidden = false; const head = document.createElement("div"); head.className = "row head"; box.append(head);
  const btn = (t, helpTxt, f) => { const b = document.createElement("button"); b.textContent = t; b.dataset.help = helpTxt; b.onclick = f; head.append(b); };
  btn("Close", "Keep what you have.", () => { closeTiles(); rerender(); }); btn("9 more", "Nine other versions.", () => showTiles(what));
  const list = [st.layers, ...Array.from({ length: 9 }, () => another(what))], films = [];
  me.timer = setInterval(() => { const n = Math.floor(performance.now() / 1000 * Math.min(24, st.info.fps)); for (const q of films) q.g.putImageData(q.pics[n % q.pics.length], 0, 0); }, 42);
  for (let n = 0; n < list.length; n++) {
    status("Variation " + n + " of 9...", "busy"); await tick(); if (tiles !== me) return;
    // a layer that began before this second is started here, so its picture still builds up
    const m = Mosh.createMosher({ layers: list[n], seed: st.seed, scale: st.proxy.scale * k }), pics = small.map((f, i) => { const o = m.step(f, from + i, swapAt(from + i)); return new ImageData(new Uint8ClampedArray(o.data), w, h); }).slice(4);
    const fig = document.createElement("figure"), cv = document.createElement("canvas"), cap = document.createElement("figcaption"); cv.width = w; cv.height = h; fig.dataset.help = n ? "Use this version. Undo brings the old one back." : "Keep what you have.";
    cap.textContent = n ? list[n].map((l) => Mosh.EFFECTS[l.fx].name).filter((v, i, a) => a.indexOf(v) === i).join(" + ") : "What you have"; fig.append(cv, cap); fig.onclick = () => (n ? useLayers(list[n], "Version " + n + " in use.") : (closeTiles(), rerender())); box.append(fig); films.push({ g: cv.getContext("2d"), pics });
  }
  status("Click the version you like.", "ok");
}
$("wild").oninput = () => { $("wildOut").textContent = $("wild").value + "%"; };
$("surpriseBtn").onclick = () => (st.proxy ? useLayers(another("new")) : status("Open a video first.", "err"));
$("gridNew").onclick = () => showTiles("new"); $("gridVary").onclick = () => showTiles("vary");

// ---------- controls ----------
for (const l of Mosh.LOOKS) $("look").add(new Option(l.name, l.id));
$("look").value = st.look;
$("look").onchange = () => { closeTiles(); st.look = $("look").value; if (Mosh.LOOKS.find((l) => l.id === st.look).needsSwap && !st.swap) status("Vector Dream needs a second clip: click Second clip.", "err"); applyLook(); };
$("len").oninput = () => { $("lenOut").textContent = $("len").value + "%"; };
$("len").onchange = () => { st.len = +$("len").value; applyLook(); };
$("seed").onchange = () => { st.seed = clampInt($("seed").value, 1, 9999); $("seed").value = st.seed; rerender(); };
$("reseedBtn").onclick = () => { st.seed = 1 + Math.floor(Math.random() * 9999); $("seed").value = st.seed; rerender(); };
$("addLayerBtn").onclick = () => {
  if (!st.proxy) return;
  const i = st.frame, n = frames();
  st.layers.push({ fx: "melt", in: Math.min(i, n - 1), out: Math.min(n, i + Math.round(st.info.fps * 1.5)), params: {}, seed: st.layers.length + 1 });
  st.sel = st.layers.length - 1; closeTiles(); buildLayers(); rerender();
};
$("gifFps").oninput = () => { $("gifFpsOut").textContent = $("gifFps").value; };
$("openBtn").onclick = async () => { const f = await ipcRenderer.invoke("dlg:open", { title: "Open video or project", filters: [{ name: "Video, GIF or Mosh Lab project", extensions: ["mp4", "mov", "m4v", "webm", "mkv", "gif", "moshlab"] }] }); if (f) openAny(f); };
$("saveBtn").onclick = () => saveProject(false);
$("swapBtn").onclick = async () => { const f = await ipcRenderer.invoke("dlg:open", { title: "Second clip (motion source)" }); if (f) openSwap(f); };
$("exportBtn").onclick = async () => {
  if (!st.bytes) return status("Open a video first.", "err");
  const fmt = $("format").value;
  if (fmt === "png") { const dir = await ipcRenderer.invoke("dlg:dir", { title: "Folder for PNG frames" }); if (dir) doExport(path.join(dir, st.name + " mosh"), fmt); return; }
  const ext = fmt === "gif" ? "gif" : fmt;
  const file = await ipcRenderer.invoke("dlg:save", { title: "Export", name: st.name + " mosh." + ext, filters: [{ name: fmt.toUpperCase(), extensions: [ext] }] });
  if (file) doExport(file, fmt);
};

// ---------- export (full clip, full size unless a size is picked) ----------
async function doExport(target, fmt, only) {
  stop();
  const max = +$("size").value || 100000, t0 = performance.now();
  // full-length layers: preview only covers PROXY_CAP frames, so layers ending at the proxy end run to the clip's end
  const layers = st.layers.map((l) => ({ ...l, out: l.out >= frames() ? st.info.frames : l.out }));
  const swap = st.swapBytes ? await Video.swapSource(st.swapBytes, st.info.frames) : null;
  const part = only || st.range, range = part ? [part[0], part[1] >= frames() && !only ? st.info.frames : part[1]] : null;
  const onFrame = (i, n) => { if (i % 10 === 0) { meter(i / n); status("Exporting " + fmt.toUpperCase() + ": frame " + i + " / " + n + "...", "busy"); } };
  $("exportBtn").disabled = true;
  try {
    let msg;
    if (fmt === "mp4" || fmt === "webm" || fmt === "mov") {
      const r = await Video.exportVideo(st.bytes, { info: st.info, container: fmt, quality: $("quality").value, range, max, loop: +$("loop").value, layers, seed: st.seed, swap, audio: $("audio").checked, onFrame, mark: markFn() });
      await ipcRenderer.invoke("fs:write", target, r.bytes);
      msg = r.frames + " frames, " + r.w + " x " + r.h + ", " + r.codec.toUpperCase() + (r.audio ? " + audio" : "");
    } else {
      const r = await Video.exportFrames(st.bytes, { info: st.info, kind: fmt === "still" ? "png" : fmt, range, loop: fmt === "still" ? 0 : +$("loop").value, max: +$("size").value || (fmt === "gif" ? 480 : 100000), fps: +$("gifFps").value, layers, seed: st.seed, swap, onFrame, mark: markFn() });
      if (fmt === "gif") { await ipcRenderer.invoke("fs:write", target, r.bytes); msg = r.w + " x " + r.h + " at " + r.fps + " fps"; }
      else if (fmt === "still") { await ipcRenderer.invoke("fs:write", target, r.pngs[0]); msg = "frame " + part[0] + ", " + r.w + " x " + r.h; }
      else {
        for (let k = 0; k < r.pngs.length; k++) await ipcRenderer.invoke("fs:write", path.join(target, st.name + "_" + String(k).padStart(5, "0") + ".png"), r.pngs[k]);
        msg = r.pngs.length + " PNG frames, " + r.w + " x " + r.h;
      }
    }
    meter(1);
    status("Exported " + path.basename(target) + ": " + msg + " in " + ((performance.now() - t0) / 1000).toFixed(1) + " s", "ok");
    return { ok: true, msg };
  } catch (e) { console.error(e); status("Export failed: " + e.message, "err"); return { ok: false, msg: e.message }; }
  finally { $("exportBtn").disabled = false; }
}

// ---------- drag and drop ----------
addEventListener("dragover", (e) => { e.preventDefault(); document.body.classList.add("dragging"); });
addEventListener("dragleave", (e) => { if (!e.relatedTarget) document.body.classList.remove("dragging"); });
addEventListener("drop", (e) => {
  e.preventDefault(); document.body.classList.remove("dragging");
  const f = e.dataTransfer.files[0]; if (f) openAny(require("electron").webUtils.getPathForFile(f));   // File.path is gone since Electron 32
});

// ---------- Lab licence (2.0): Licence button + trial banner; past the trial, exports carry a small mark ----------
const LIC = require(path.join(SRC, "licence", "licence-ui.js")).mount({ app: "mosh", parent: document.querySelector(".file-actions"), accent: "#ff2a55" });
const markFn = () => (LIC.marking() ? (px, w, h) => LIC.markRGBA(px, w, h) : null);

// ---------- undo / redo + My looks (2.1) ----------
function syncPanel() {
  if (!st.look && !$("look").querySelector("option[value='']")) $("look").add(new Option("Saved look", ""), 0);
  $("look").value = st.look; $("len").value = st.len; $("lenOut").textContent = st.len + "%"; $("seed").value = st.seed; buildLayers();
}
hist = StateUI.mountHistory({
  parent: $("shared"), ignore: ["sel"], status: (m) => status(m, "ok"),
  get: () => ({ look: st.look, len: st.len, seed: st.seed, sel: st.sel, layers: st.layers, range: st.range }),
  set(s) { closeTiles(); Object.assign(st, s); st.sel = Math.min(st.sel, st.layers.length - 1); syncPanel(); rerender(); }
});
const LOOK_FILE = [{ name: "Looks", extensions: ["json"] }];
const ready = Promise.all([ipcRenderer.invoke("app:userData"), ipcRenderer.invoke("app:documents")]).then(([dir, docs]) => {
  looks = StateUI.mountLooks({
    parent: $("shared"), file: path.join(dir, "my-looks.json"), status,
    shared: { dir: path.join(docs, "Lab", "Looks"), app: "Mosh Lab", files: { "mosh-lab": "mosh" }, fileOf: () => "mosh-lab", check: (e) => (Project.isLook(e) ? e : null) },
    current(name) { if (!st.proxy) throw new Error("open a video first"); return Project.saveLook(name, st, frames()); },
    apply(e) {
      if (!st.proxy) return status("Open a video first, then pick the look.", "err");
      const L = Project.loadLook(e, frames()); Object.assign(st, { look: "", seed: L.seed, layers: L.layers, sel: L.layers.length ? 0 : -1 }); syncPanel(); rerender();
    },
    async doExport(list) { const f = await ipcRenderer.invoke("dlg:save", { title: "Export looks", name: "mosh-lab-looks.json", filters: LOOK_FILE }); if (!f) return ""; await ipcRenderer.invoke("fs:write", f, JSON.stringify(list, null, 1)); return "Saved " + list.length + " look(s) to " + path.basename(f); },
    async doImport() { const f = await ipcRenderer.invoke("dlg:open", { title: "Import looks", filters: LOOK_FILE }); return f ? { looks: StateUI.Looks.parse(new TextDecoder().decode(await ipcRenderer.invoke("fs:read", f))).filter(Project.isLook) } : null; }
  });
});
// 2.1 check in the real app (ML_PROJECT=file): undo / redo, My looks, project save and reopen
async function stateSelftest(file, wait) {
  const ok = (c, m) => { if (!c) throw new Error("state check: " + m); }, sig = () => JSON.stringify([st.look, st.seed, st.len, st.layers]);
  const key = (k, shift) => document.body.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: k, ctrlKey: true, shiftKey: !!shift, cancelable: true }));
  hist.commit(); const a = sig();
  $("addLayerBtn").click(); hist.commit(); const b = sig(); ok(a !== b, "layer added");
  const r = $("layers").querySelector("input[type=range]"); r.value = 0.4; r.dispatchEvent(new Event("change")); hist.commit(); const c = sig(); ok(c !== b, "dial moved");
  key("z"); ok(sig() === b, "undo dial"); key("z"); ok(sig() === a, "undo layer"); key("z", true); key("y"); ok(sig() === c, "redo");
  st.layers[0].mask = { kind: "map", picture: { w: 2, h: 1, data: Float32Array.from([0, 1]) }, pictureName: "m" }; buildLayers(); rerender(); hist.commit(); const d = sig();
  $("myName").value = "Check look"; $("mySave").click(); const n = looks.store.list.length; ok(n >= 1, "look saved");
  $("look").value = "crunch"; $("look").onchange(); hist.commit();
  $("myLook").value = [...$("myLook").options].find((x) => x.textContent === "Check look").value; await $("myLook").onchange(); hist.commit();
  ok(JSON.stringify(st.layers) === JSON.stringify(JSON.parse(d)[3]), "saved look gives the same layers");
  const want = JSON.stringify(st.layers); await wait(); const pic = () => $("view").getContext("2d").getImageData(0, 0, $("view").width, $("view").height).data, clip = st.proxy.frames;
  const apart = (a, b) => { if (a.length !== b.length) return "size changed"; let n = 0, top = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { n++; top = Math.max(top, Math.abs(a[i] - b[i])); } return n ? n + " of " + a.length + " values differ, by up to " + top : ""; };
  seek(st.layers[0].in + 5); const p0 = pic();
  $("seed").value = 77; $("seed").onchange(); await writeProject(file); await wait(); seek(st.layers[0].in + 5); const p1 = pic();
  $("look").value = "clean"; $("look").onchange(); await openAny(file); await wait(); seek(st.layers[0].in + 5);
  ok(JSON.stringify(st.layers) === want && st.seed === 77, "project reopens with the same layers and seed");
  const off = apart(p1, pic()); ok(!off, "project reopens to the same picture: " + off + "; the clip itself, decoded again: " + (clip.map((f, i) => { const o = apart(f.data, st.proxy.frames[i].data); return o && "frame " + i + " " + o; }).filter(Boolean).slice(0, 6).join(", ") || "same")); ok(p0.some((v) => v && v !== 255), "picture drawn");
  $("myLooks").open = true;
  return "undo, looks and project ok";
}

// 2.3 check in the real app (ML_MAX=dir): dial keys, typed values, layer buttons, every effect, variations, range and every format
async function maxSelftest(dir, wait) {
  const ok = (c, m) => { if (!c) throw new Error("2.3 check: " + m); }, card = () => $("layers").querySelector(".layer.sel"), dial = (t) => [...card().querySelectorAll(".dial")].find((f) => f.firstChild.textContent === t), press = (t) => [...card().querySelectorAll(".six button")].find((b) => b.textContent === t).click();
  $("look").value = "clean"; $("look").onchange(); $("addLayerBtn").click(); const L = () => st.layers[st.sel]; L().in = 0; L().out = frames();
  for (const fx of Object.keys(Mosh.EFFECTS)) { if (fx === "swap") continue; const s = card().querySelector("select"); s.value = fx; s.onchange(); await wait(); await new Promise((r) => setTimeout(r, 30)); ok($("status").textContent.startsWith("Preview ready") && st.out.some((o, i) => Buffer.compare(Buffer.from(o.data), Buffer.from(st.proxy.frames[i].data))), fx + " changes the picture"); }
  const s = card().querySelector("select"); s.value = "split"; s.onchange(); seek(0); let d = dial("Amount"); d.children[2].value = "10"; d.children[2].onchange(); d.children[3].click(); ok(L().dials.amount[0][1] === 0.1, "typed value and first key");
  seek(20); d = dial("Amount"); d.children[1].value = 0.9; d.children[1].onchange(); seek(10); ok(L().dials.amount.length === 2 && dial("Amount").children[2].value === "50%", "dial shows the value between its keys: " + dial("Amount").children[2].value);
  press("Copy"); ok(st.layers.length === 2 && st.sel === 1, "copy"); press("Up"); ok(st.sel === 0, "up"); press("Mute"); ok(L().mute, "mute"); press("Delete"); ok(st.layers.length === 1, "delete");
  hist.commit(); const was = JSON.stringify(st.layers); await showTiles("new"); ok($("tiles").querySelectorAll("figure").length === 10, "ten tiles"); $("tiles").querySelectorAll("figure")[3].click(); hist.commit(); ok(JSON.stringify(st.layers) !== was, "tile used"); await wait();
  useLayers([{ fx: "melt", in: 2, out: 60, params: {}, seed: 1 }, { fx: "bend", in: 0, out: 72, params: { amount: 0.2 }, seed: 2 }]); await wait();
  seek(5); $("rangeIn").click(); seek(16); $("rangeEndBtn").click(); ok(String(st.range) === "5,17", "range " + st.range); $("size").value = "480"; if (!$("size").value) $("size").value = "854";
  const res = {}; for (const fmt of ["mp4", "mov", "webm", "gif", "png"]) { const r = await doExport(path.join(dir, fmt === "png" ? "frames" : "part." + fmt), fmt); ok(r.ok, fmt + ": " + r.msg); res[fmt] = r.msg; if (fmt !== "gif" && fmt !== "png") ok(r.msg.startsWith("12 frames"), fmt + " has every frame: " + r.msg); }
  // 2.4 seamless loop: shorter by the melted part in every format; its first frame is the frame after the kept ones, its last lies next to it
  $("loop").value = "0.25"; for (const fmt of ["mp4", "webm", "gif", "png"]) { const r = await doExport(path.join(dir, fmt === "png" ? "loop" : "loop." + fmt), fmt); ok(r.ok, "loop " + fmt + ": " + r.msg); if (fmt !== "gif") ok(r.msg.startsWith("8 "), "loop " + fmt + " length: " + r.msg); } $("loop").value = "0";
  const png = (d, k) => fs.readFileSync(path.join(dir, d, st.name + "_" + String(k).padStart(5, "0") + ".png")); ok(Buffer.compare(png("loop", 0), png("frames", 4)) === 0 && Buffer.compare(png("loop", 7), png("frames", 11)) !== 0, "the loop starts after the kept frames and its end is melted");
  const one = await doExport(path.join(dir, "still.png"), "still", [9, 10]); ok(one.ok, "still"); ok(Buffer.compare(fs.readFileSync(path.join(dir, "still.png")), fs.readFileSync(path.join(dir, "frames", st.name + "_00004.png"))) === 0, "a single frame equals the same frame of the range");
  const v = await Video.probe(new Uint8Array(fs.readFileSync(path.join(dir, "part.mp4")))); v.frames = (await (await new Video.MB.Input({ source: new Video.MB.BufferSource(new Uint8Array(fs.readFileSync(path.join(dir, "part.mp4")))), formats: Video.MB.ALL_FORMATS }).getPrimaryVideoTrack()).computePacketStats()).packetCount; ok(v.frames === 12, "range export has 12 frames: " + v.frames); ok(fs.readdirSync(path.join(dir, "frames")).length === 12, "12 PNG frames");
  // every frame of the MP4 is the right one: closest to the PNG with the same number
  const back = await Video.proxy(new Uint8Array(fs.readFileSync(path.join(dir, "part.mp4"))), v, 160, 99), pics = [];
  for (let k = 0; k < 12; k++) { const bm = await createImageBitmap(new Blob([fs.readFileSync(path.join(dir, "frames", st.name + "_" + String(k).padStart(5, "0") + ".png"))])), c = new OffscreenCanvas(back.w, back.h), g = c.getContext("2d"); g.drawImage(bm, 0, 0, back.w, back.h); pics.push(g.getImageData(0, 0, back.w, back.h).data); }
  back.frames.forEach((f, k) => { const off = pics.map((p) => { let e = 0; for (let q = 0; q < p.length; q++) e += Math.abs(p[q] - f.data[q]); return e; }); ok(off[k] <= Math.min(...off) * 1.02, "MP4 frame " + k + " looks like PNG " + off.indexOf(Math.min(...off))); });
  return res;
}

const link = Link.createLink({ st, status, frames, busy: () => !!splitting || $("exportBtn").disabled, openFile, openSwap, seek });   // films from the other Labs

// ---------- self-test hook (ML_SELFTEST, see main.js) ----------
window.__ml = {
  link, st, frames, openAny, writeProject,
  st,
  async selftest(o) {
    const res0 = {};
    const wait = async () => { while (st.out.length < frames() || st.out.some((x) => !x)) await new Promise((r) => setTimeout(r, 50)); };
    await ready;
    if (o.video) await openAny(o.video);
    if (o.swap) await openSwap(o.swap);
    if (o.look) { st.look = o.look; $("look").value = o.look; applyLook(); }
    if (o.v2 && st.layers[0]) {   // 2.0 check: fade in on the first layer, centre mask, then follow the beat when there is sound
      const L = st.layers[0];
      L.keys = [[L.in, 0], [Math.min(L.out, L.in + 12), 1]];
      L.mask = { kind: o.v2 === "edges" ? "edges" : "centre", size: 0.3, soft: 0.1 };
      if (st.info.hasAudio) { try { st.levels = await Video.audioLevels(st.bytes, st.info); L.keys = Mosh.beatKeys(st.levels, L.in, L.out); } catch (e) { res0.beat = e.message; } }
      buildLayers(); rerender();
    }
    await wait();
    const res = { ...res0, licence: LIC.state().status, marking: LIC.marking(), frames: frames(), cuts: st.cuts, layers: st.layers.length, info: st.info, keys: st.layers[0] && st.layers[0].keys ? st.layers[0].keys.length : 0, mask: st.layers[0] && st.layers[0].mask ? st.layers[0].mask.kind : "none" };
    if (o.stems) {   // 2.2 check: split the song, then one layer per part
      res.parts = {}; const t0 = performance.now(), base = st.layers[0] || { fx: "melt", params: {}, seed: 1 };
      st.layers = o.stems.split(",").map((follow, k) => ({ ...base, fx: ["melt", "tear", "rot", "drift"][k % 4], params: {}, in: 0, out: frames(), keys: [], follow, seed: k + 1 })); st.sel = 0; buildLayers(); rerender();
      for (const L of [...st.layers]) { try { await follow(L); } catch (e) { res.parts[L.follow] = e.message; continue; } const per = Math.round(st.info.fps); res.parts[L.follow] = L.keys.length ? Array.from({ length: Math.ceil(L.keys.length / per) }, (_, s) => Math.max(...L.keys.slice(s * per, (s + 1) * per).map((q) => q[1]))) : $("status").textContent; }
      res.splitMs = Math.round(performance.now() - t0); await wait();
    }
    if (o.project) res.state = await stateSelftest(o.project, wait);
    if (o.max) res.max = await maxSelftest(o.max, wait);
    if (o.exportTo) { const r = await doExport(o.exportTo, o.format || "mp4"); res.export = r; }
    seek(o.frame >= 0 ? o.frame : (st.layers[0] ? Math.min(frames() - 1, st.layers[0].in + 12) : 0));
    drawTimeline();
    return JSON.stringify(res);
  }
};
status("Open or drop a video to start.");
drawTimeline();
