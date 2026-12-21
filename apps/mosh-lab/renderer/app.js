"use strict";
// Mosh Lab renderer: open a clip, pick a look, edit mosh layers on the timeline, preview live, export.
const { ipcRenderer } = require("electron");
const path = require("path");
const SRC = path.join(__dirname, "..", "src");
const Mosh = require(path.join(SRC, "mosh.js"));
const Video = require(path.join(SRC, "video.js"));
const Project = require(path.join(SRC, "project.js"));
const Stems = require(path.join(SRC, "stems.js"));
const StateUI = require(path.join(SRC, "state", "state-ui.js"));
const fs = require("fs");

const $ = (id) => document.getElementById(id);
const PROXY_MAX = 480, PROXY_CAP = 1800;
const FX_COLOURS = { melt: "#ff2a55", bloom: "#ff9f1c", drift: "#8fd8ff", swap: "#b14cff", rot: "#39ff14", tear: "#f5ff3b", sort: "#ff2fd6" };

const st = {
  file: null, name: "", bytes: null, info: null, proxy: null, analysed: null, cuts: [],
  swap: null, swapName: "", swapFile: null, projectFile: null, look: "classic-melt", len: 100, seed: 1, layers: [], sel: -1,
  out: [], gen: 0, frame: 0, playing: false, original: false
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
    st.frame = 0; st.projectFile = null;
    if (project) {
      st.look = project.look; st.len = project.len; st.seed = project.seed; st.layers = Project.readLayers(project.layers, frames(), (v) => v); st.sel = st.layers.length ? 0 : -1;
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
    const exports = { format: $("format").value, size: $("size").value, gifFps: +$("gifFps").value, audio: $("audio").checked };
    await ipcRenderer.invoke("fs:write", file, Project.saveProject({ file: st.file, swapFile: st.swapFile, look: st.look, len: st.len, seed: st.seed, layers: st.layers, exports }, file));
    st.projectFile = file; status("Saved project " + path.basename(file), "ok");
  } catch (e) { status("Could not save the project: " + e.message, "err"); }
}
async function openProject(file) {
  try {
    const p = Project.loadProject(new TextDecoder().decode(await ipcRenderer.invoke("fs:read", file)));
    const find = async (c, what) => Project.findClip(c, file, fs.existsSync) || (status(what + " has moved: " + path.basename(c.path) + ". Show me where it is.", "err"), ipcRenderer.invoke("dlg:open", { title: "Find " + path.basename(c.path) }));
    const clip = await find(p.clip, "The video"); if (!clip) return status("Project not opened: its video was not found.", "err");
    st.swap = st.swapBytes = st.swapFile = null; st.swapName = "";
    if (!(await openFile(clip, p))) return;
    if (p.second) { const s2 = await find(p.second, "The second clip"); if (s2) await openSwap(s2); }
    const x = p.exports; for (const id of ["format", "size"]) if ([...$(id).options].some((o) => o.value === String(x[id]))) $(id).value = x[id];
    if (x.gifFps) { $("gifFps").value = x.gifFps; $("gifFpsOut").textContent = $("gifFps").value; } if (typeof x.audio === "boolean") $("audio").checked = x.audio;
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
function buildLayers() {
  const box = $("layers"); box.textContent = "";
  st.layers.forEach((L, k) => {
    const fx = Mosh.EFFECTS[L.fx], P = { ...fx.defaults, ...L.params };
    const card = document.createElement("div");
    card.className = "card layer" + (k === st.sel ? " sel" : ""); card.style.setProperty("--lc", FX_COLOURS[L.fx]);
    card.innerHTML = "<h2><span>Layer " + (k + 1) + "</span><button data-act=remove data-help='Remove this layer.'>Remove</button></h2>";
    card.addEventListener("mousedown", () => { if (st.sel !== k) { st.sel = k; markSel(); drawTimeline(); } });
    const sel = document.createElement("select");
    sel.dataset.help = "Effect for this layer. " + Object.values(Mosh.EFFECTS).map((e) => e.name + ": " + e.help).join(" ");
    for (const [id, e] of Object.entries(Mosh.EFFECTS)) sel.add(new Option(e.name, id, false, id === L.fx));
    sel.onchange = () => { L.fx = sel.value; L.params = {}; buildLayers(); rerender(); };
    card.appendChild(sel);
    const io = document.createElement("div"); io.className = "inout";
    io.innerHTML = "<label data-help='First frame of this layer.'>In <input type=number min=0></label><label data-help='Last frame of this layer (not included).'>Out <input type=number min=1></label>";
    const [iIn, iOut] = io.querySelectorAll("input");
    iIn.value = L.in; iOut.value = L.out; iIn.max = iOut.max = frames();
    iIn.onchange = () => { L.in = clampInt(iIn.value, 0, L.out - 1); iIn.value = L.in; rerender(); };
    iOut.onchange = () => { L.out = clampInt(iOut.value, L.in + 1, frames()); iOut.value = L.out; rerender(); };
    card.appendChild(io);
    const dial = (key, label, min, max, stepv, fmt, helpTxt) => {
      if (P[key] == null) return;
      const f = document.createElement("label"); f.className = "field"; f.dataset.help = helpTxt;
      f.innerHTML = "<span>" + label + "</span><input type=range><output></output>";
      const r = f.querySelector("input"), o = f.querySelector("output");
      r.min = min; r.max = max; r.step = stepv; r.value = P[key]; o.textContent = fmt(P[key]);
      r.oninput = () => { o.textContent = fmt(+r.value); };
      r.onchange = () => { L.params = { ...L.params, [key]: +r.value }; rerender(); };
      card.appendChild(f);
    };
    const pct = (v) => Math.round(v * 100) + "%";
    dial("amount", "Amount", 0, 1, 0.01, pct, "How strong this layer is.");
    dial("residual", "Ghost", 0, 0.6, 0.01, pct, "How much of the real picture leaks through the mosh, like a codec's leftover detail.");
    dial("block", "Block size", 4, 64, 4, (v) => v + " px", "Size of the motion blocks (like codec macroblocks), in source pixels. Small = fine smear, big = chunky.");
    dial("repeat", "Pour speed", 0.5, 4, 0.1, (v) => v.toFixed(1) + "x", "Bloom: how far the frozen motion pushes each frame.");
    dial("decay", "Trail", 0.3, 0.99, 0.01, pct, "Drift: how long built-up motion lasts.");
    dial("lo", "Sort from", 0, 1, 0.01, pct, "Pixel sort: darkest brightness that gets sorted.");
    dial("hi", "Sort to", 0, 1, 0.01, pct, "Pixel sort: brightest brightness that gets sorted.");
    if (P.smooth != null) card.appendChild(toggle("Liquid", P.smooth, "Liquid: blend motion between blocks for smooth flow. Off = blocky codec look.", (v) => { L.params = { ...L.params, smooth: v }; rerender(); }));
    if (P.dir != null) {
      const f = document.createElement("label"); f.className = "field"; f.dataset.help = "Pixel sort direction.";
      f.innerHTML = "<span>Direction</span><select><option value=right>Across</option><option value=down>Down</option></select>";
      const s = f.querySelector("select"); s.value = P.dir; s.onchange = () => { L.params = { ...L.params, dir: s.value }; rerender(); };
      card.appendChild(f);
      card.appendChild(toggle("Moving only", P.motionOnly, "Only sort pixels that are moving.", (v) => { L.params = { ...L.params, motionOnly: v }; rerender(); }));
    }
    card.appendChild(strengthBox(L));
    card.appendChild(maskBox(L));
    card.querySelector("[data-act=remove]").onclick = () => { st.layers.splice(k, 1); st.sel = Math.min(st.sel, st.layers.length - 1); buildLayers(); rerender(); };
    box.appendChild(card);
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
  L.keys = f.keys(level, L.in, L.out >= frames() ? st.info.frames : L.out);
  buildLayers(); rerender();
  status("Following " + f.name.toLowerCase() + ": " + L.keys.length + " keys from the clip's sound.", "ok");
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
  const upd = (patch) => { L.mask = { ...mk, ...patch }; buildLayers(); rerender(); };
  sel.onchange = () => upd({ kind: sel.value });
  const dial = (key, label, def, helpTxt) => {
    const f = document.createElement("label"); f.className = "field"; f.dataset.help = helpTxt;
    f.innerHTML = "<span>" + label + "</span><input type=range min=0 max=1 step=0.01><output></output>";
    const r = f.querySelector("input"), o = f.querySelector("output"), v = mk[key] == null ? def : mk[key];
    r.value = v; o.textContent = Math.round(v * 100) + "%";
    r.oninput = () => { o.textContent = Math.round(r.value * 100) + "%"; };
    r.onchange = () => upd({ [key]: +r.value });
    box.appendChild(f);
  };
  if (mk.kind === "bright" || mk.kind === "dark") { dial("lo", "From", 0.45, "Brightness where the mask starts."); dial("hi", "To", 0.75, "Brightness where the mask is full."); }
  if (mk.kind === "centre" || mk.kind === "edges") { dial("size", "Size", 0.35, "Size of the oval."); dial("soft", "Soft edge", 0.15, "How gently the oval fades."); }
  if (mk.kind === "moving") dial("lo", "Threshold", 0.5, "How much movement counts as moving.");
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
function markSel() { [...$("layers").children].forEach((c, k) => c.classList.toggle("sel", k === st.sel)); }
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
  drawPlayhead();
}
// timeline: thumbnails (top 44 px), cut ticks, one bar row per layer, playhead
const TL = { thumbH: 44, rowH: 16, top: 52 };
let tlBase = null;
function drawTimeline() {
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
  st.layers.forEach((L, k) => {
    const y = (TL.top + k * TL.rowH) * s, x0 = L.in / n * w, x1 = L.out / n * w;
    if (y > h) return;
    g.fillStyle = FX_COLOURS[L.fx]; g.globalAlpha = k === st.sel ? 0.95 : 0.55;
    g.fillRect(x0, y, Math.max(2 * s, x1 - x0), (TL.rowH - 4) * s);
    g.globalAlpha = 1; g.fillStyle = "#000"; g.font = (10 * s) + "px sans-serif";
    if (x1 - x0 > 60 * s) g.fillText(Mosh.EFFECTS[L.fx].name, x0 + 4 * s, y + 9 * s);
    if (k === st.sel) { g.strokeStyle = "#fff"; g.lineWidth = s; g.strokeRect(x0 + 0.5, y + 0.5, Math.max(2 * s, x1 - x0) - 1, (TL.rowH - 4) * s - 1); }
    if (L.keys && L.keys.length) {   // strength over time
      const bh = (TL.rowH - 4) * s; g.strokeStyle = "#fff"; g.lineWidth = 1.5 * s; g.beginPath();
      const stepF = Math.max(1, Math.floor((L.out - L.in) / Math.max(1, (x1 - x0) / s)));
      for (let f = L.in; f <= L.out; f += stepF) { const x = f / n * w, yy = y + bh - Mosh.envelope(L.keys, f) * bh; f === L.in ? g.moveTo(x, yy) : g.lineTo(x, yy); }
      g.stroke();
    }
  });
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
      st.sel = k; markSel();
      if (mode) { drag = { mode, L, f0: f, in0: L.in, out0: L.out }; drawTimeline(); return; }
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
    else { const len = drag.out0 - drag.in0; L.in = Math.max(0, Math.min(n - len, drag.in0 + d)); L.out = L.in + len; }
    drag.moved = true; drawTimeline();
  });
  addEventListener("mouseup", () => { if (drag && drag.moved) { buildLayers(); rerender(); } drag = null; });
  addEventListener("resize", drawTimeline);
})();

// ---------- transport ----------
function seek(i) { st.frame = Math.max(0, Math.min(frames() - 1, i)); show(); }
let raf = 0, lastT = 0, acc = 0;
function play() {
  if (!st.proxy) return;
  st.playing = true; $("playBtn").textContent = "Pause"; $("playBtn").classList.add("on");
  lastT = performance.now(); acc = 0;
  const loop = (t) => {
    if (!st.playing) return;
    acc += (t - lastT) / 1000 * st.info.fps; lastT = t;
    if (acc >= 1) { const step = Math.floor(acc); acc -= step; const nx = st.frame + step; st.frame = nx >= frames() ? 0 : nx; show(); }
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
}
function stop() { st.playing = false; cancelAnimationFrame(raf); $("playBtn").textContent = "Play"; $("playBtn").classList.remove("on"); }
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
});

// ---------- controls ----------
for (const l of Mosh.LOOKS) $("look").add(new Option(l.name, l.id));
$("look").value = st.look;
$("look").onchange = () => { st.look = $("look").value; if (Mosh.LOOKS.find((l) => l.id === st.look).needsSwap && !st.swap) status("Vector Dream needs a second clip: click Second clip.", "err"); applyLook(); };
$("len").oninput = () => { $("lenOut").textContent = $("len").value + "%"; };
$("len").onchange = () => { st.len = +$("len").value; applyLook(); };
$("seed").onchange = () => { st.seed = clampInt($("seed").value, 1, 9999); $("seed").value = st.seed; rerender(); };
$("reseedBtn").onclick = () => { st.seed = 1 + Math.floor(Math.random() * 9999); $("seed").value = st.seed; rerender(); };
$("addLayerBtn").onclick = () => {
  if (!st.proxy) return;
  const i = st.frame, n = frames();
  st.layers.push({ fx: "melt", in: Math.min(i, n - 1), out: Math.min(n, i + Math.round(st.info.fps * 1.5)), params: {}, seed: st.layers.length + 1 });
  st.sel = st.layers.length - 1; buildLayers(); rerender();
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
async function doExport(target, fmt) {
  stop();
  const max = +$("size").value || 100000, t0 = performance.now();
  // full-length layers: preview only covers PROXY_CAP frames, so layers ending at the proxy end run to the clip's end
  const layers = st.layers.map((l) => ({ ...l, out: l.out >= frames() ? st.info.frames : l.out }));
  const swap = st.swapBytes ? await Video.swapSource(st.swapBytes, st.info.frames) : null;
  const onFrame = (i, n) => { if (i % 10 === 0) { meter(i / n); status("Exporting " + fmt.toUpperCase() + ": frame " + i + " / " + n + "...", "busy"); } };
  $("exportBtn").disabled = true;
  try {
    let msg;
    if (fmt === "mp4" || fmt === "webm") {
      const r = await Video.exportVideo(st.bytes, { info: st.info, container: fmt, max, layers, seed: st.seed, swap, audio: $("audio").checked, onFrame, mark: markFn() });
      await ipcRenderer.invoke("fs:write", target, r.bytes);
      msg = r.frames + " frames, " + r.w + " x " + r.h + ", " + r.codec.toUpperCase() + (r.audio ? " + audio" : "");
    } else {
      const r = await Video.exportFrames(st.bytes, { info: st.info, kind: fmt, max: +$("size").value || (fmt === "gif" ? 480 : 100000), fps: +$("gifFps").value, layers, seed: st.seed, swap, onFrame, mark: markFn() });
      if (fmt === "gif") { await ipcRenderer.invoke("fs:write", target, r.bytes); msg = r.w + " x " + r.h + " at " + r.fps + " fps"; }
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
  get: () => ({ look: st.look, len: st.len, seed: st.seed, sel: st.sel, layers: st.layers }),
  set(s) { Object.assign(st, s); st.sel = Math.min(st.sel, st.layers.length - 1); syncPanel(); rerender(); }
});
const LOOK_FILE = [{ name: "Looks", extensions: ["json"] }];
const ready = ipcRenderer.invoke("app:userData").then((dir) => {
  looks = StateUI.mountLooks({
    parent: $("shared"), file: path.join(dir, "my-looks.json"), status,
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
  const want = JSON.stringify(st.layers); await wait(); const pic = () => $("view").toDataURL(); seek(st.layers[0].in + 5); const p0 = pic();
  $("seed").value = 77; $("seed").onchange(); await writeProject(file); await wait(); seek(st.layers[0].in + 5); const p1 = pic();
  $("look").value = "clean"; $("look").onchange(); await openAny(file); await wait(); seek(st.layers[0].in + 5);
  ok(JSON.stringify(st.layers) === want && st.seed === 77 && pic() === p1, "project reopens to the same picture"); ok(p0.length > 100, "picture drawn");
  $("myLooks").open = true;
  return "undo, looks and project ok";
}

// ---------- self-test hook (ML_SELFTEST, see main.js) ----------
window.__ml = {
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
    if (o.exportTo) { const r = await doExport(o.exportTo, o.format || "mp4"); res.export = r; }
    seek(o.frame >= 0 ? o.frame : (st.layers[0] ? Math.min(frames() - 1, st.layers[0].in + 12) : 0));
    drawTimeline();
    return JSON.stringify(res);
  }
};
status("Open or drop a video to start.");
drawTimeline();
