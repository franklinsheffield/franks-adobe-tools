"use strict";
// Lab Studio renderer: Effects mode (7 Lab tools on any image) and Print Lab (Riso / screen-print plates).
const { ipcRenderer } = require("electron");
const path = require("path");
const SRC = path.join(__dirname, "..", "src");
const Tools = require(path.join(SRC, "tools.js"));
const Schema = require(path.join(SRC, "schema.js"));
const Raster = require(path.join(SRC, "raster.js"));
const Print = require(path.join(SRC, "print.js"));
const Riso = require(path.join(SRC, "riso.js"));

const $ = (id) => document.getElementById(id);
const PREVIEW_MAX = 1100, FULL_MAX = 10000, OUT_DIR = "Lab Studio";

const st = {
  mode: "effects", img: null, tool: "dithers-brew", look: 0, P: null, mix: 100,
  print: { inks: [], paper: Riso.PAPERS[1], screen: "round", lpi: 45, dpi: 600, widthIn: 0, view: "proof" },
  watchDir: null, last: null
};

// ---------- status ----------
function status(msg, kind) { $("status").textContent = msg; $("led").className = "led" + (kind ? " " + kind : ""); }
const tick = () => new Promise((r) => setTimeout(r, 0));

// ---------- image in ----------
async function decode(bytes) {
  const bm = await createImageBitmap(new Blob([bytes]));
  const c = new OffscreenCanvas(bm.width, bm.height), g = c.getContext("2d");
  g.drawImage(bm, 0, 0);
  const d = g.getImageData(0, 0, bm.width, bm.height);
  return Raster.fit({ w: bm.width, h: bm.height, c: 4, data: new Uint8Array(d.data.buffer) }, FULL_MAX);
}
async function openImage(file) {
  status("Opening " + path.basename(file) + "...", "busy");
  try {
    const full = await decode(await ipcRenderer.invoke("fs:read", file));
    setImage(full, path.basename(file).replace(/\.[^.]+$/, ""), file);
  } catch (e) { status("Could not open " + path.basename(file) + ": " + e.message, "err"); }
}
function setImage(full, name, file) {
  st.img = { full, name, file, prev: Raster.fit(full, PREVIEW_MAX) };
  // print size starts at the picture's size at 300 PPI (rounded to 1/4 in), so plates are a sensible size
  st.print.widthIn = Math.max(1, Math.round(full.w / 300 * 4) / 4); $("widthIn").value = st.print.widthIn;
  $("drop").classList.add("hidden");
  schedule();
}

// ---------- drawing ----------
function draw(rgb, w, h) {
  const cv = $("view"); cv.width = w; cv.height = h;
  cv.getContext("2d").putImageData(new ImageData(Raster.rgbToRgba(rgb, w, h), w, h), 0, 0);
}
function drawOriginal() {
  if (!st.img) return;
  const s = st.img.prev, cv = $("view"); cv.width = s.w; cv.height = s.h;
  cv.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(s.data), s.w, s.h), 0, 0);
}

// ---------- render loop (never overlaps; re-runs once if something changed mid-render) ----------
let running = false, dirty = false, idle = [];
function schedule() { dirty = true; if (!running) loop(); }
async function loop() {
  running = true;
  while (dirty) {
    dirty = false;
    if (!st.img || st.mode === "remix") break;
    const t0 = performance.now();
    status("Rendering...", "busy");
    try {
      if (st.mode === "effects") await renderEffects(); else await renderPrint();
      if (st.mode !== "remix") status(previewNote() + " in " + Math.round(performance.now() - t0) + " ms", "ok");
    } catch (e) { console.error(e); status("Render failed: " + e.message, "err"); }
  }
  running = false;
  idle.splice(0).forEach((r) => r());
}
const whenIdle = () => (running ? new Promise((r) => idle.push(r)) : Promise.resolve());
function previewNote() {
  const f = st.img.full;
  return st.mode === "effects" ? Tools.tool(st.tool).name + " - " + lookName() + " (" + f.w + " x " + f.h + ")" : "Print Lab - " + st.print.inks.length + " ink(s), " + printSize().w + " x " + printSize().h + " px at " + st.print.dpi + " DPI";
}
function lookName() { const l = Tools.looks(st.tool)[st.look]; return l ? l.name : "Custom"; }

// ---------- Effects mode ----------
function scaled(P, src, full) { const Q = JSON.parse(JSON.stringify(P)); Q.scale = src.w / full.w; Q.fullW = full.w; Q.fullH = full.h; if (st.tool === "dithers-brew") Q.ppi = Q.ppi || 300; return Q; }
async function renderEffects() {
  const { prev, full } = st.img, r = await Tools.render(st.tool, prev, scaled(st.P, prev, full));
  st.last = r;
  draw(Raster.mix(r.rgb, prev, st.mix), prev.w, prev.h);
}
async function renderFull(src) {
  const r = await Tools.render(st.tool, src, scaled(st.P, src, src));
  return { r, rgb: Raster.mix(r.rgb, src, st.mix) };
}
function buildTools() {
  const box = $("tools"); box.innerHTML = "";
  for (const t of Tools.TOOLS) {
    const b = document.createElement("button");
    b.style.setProperty("--glow", t.glow); b.title = t.blurb;
    b.innerHTML = '<span class="n"></span><span class="c"></span>';
    b.querySelector(".n").textContent = t.name.replace(" Lab", ""); b.querySelector(".c").textContent = t.code;
    b.className = t.id === st.tool ? "on" : "";
    b.onclick = () => selectTool(t.id);
    box.appendChild(b);
  }
}
function selectTool(id, look) {
  st.tool = id; st.look = look || 0; st.P = Tools.settingsFor(id, st.look);
  document.documentElement.style.setProperty("--tool", Tools.tool(id).glow);
  buildTools(); buildLooks(); buildSettings(); schedule();
}
function buildLooks() {
  const sel = $("look"); sel.innerHTML = "";
  let grp = null, cat = null;
  for (const l of Tools.looks(st.tool)) {
    if (l.cat !== cat) { cat = l.cat; grp = document.createElement("optgroup"); grp.label = cat; sel.appendChild(grp); }
    const o = document.createElement("option"); o.value = l.i; o.textContent = l.name; grp.appendChild(o);
  }
  sel.value = st.look;
}
function buildSettings() {
  const box = $("settings"); box.innerHTML = "";
  Schema.build(st.tool, st.P).forEach((g, gi) => {
    const d = document.createElement("details"); d.className = "card"; d.open = gi === 0;
    const s = document.createElement("summary"); s.textContent = g.group; d.appendChild(s);
    for (const it of g.items) d.appendChild(control(it));
    box.appendChild(d);
  });
}
function control(it) {
  const row = document.createElement("label"); row.className = "field";
  const name = document.createElement("span"); name.textContent = it.label; row.appendChild(name);
  const cur = Schema.get(st.P, it.path);
  const change = (v) => { Schema.set(st.P, it.path, v); schedule(); };
  if (it.kind === "number") {
    const r = document.createElement("input"); r.type = "range"; r.min = Math.min(it.min, cur); r.max = Math.max(it.max, cur); r.step = it.step; r.value = cur;
    const o = document.createElement("output"); o.textContent = fmt(cur, it.step);
    r.oninput = () => { o.textContent = fmt(+r.value, it.step); change(+r.value); };
    row.append(r, o);
  } else if (it.kind === "bool") {
    const c = document.createElement("input"); c.type = "checkbox"; c.checked = !!cur; c.onchange = () => change(c.checked); row.appendChild(c);
  } else if (it.kind === "color") {
    const c = document.createElement("input"); c.type = "color"; c.value = normHex(cur); c.oninput = () => change(c.value.toUpperCase()); row.appendChild(c);
  } else if (it.kind === "choice") {
    const s = document.createElement("select");
    for (const v of it.options) { const o = document.createElement("option"); o.value = v; o.textContent = v; s.appendChild(o); }
    s.value = cur; s.onchange = () => change(s.value); row.appendChild(s);
  }
  return row;
}
const fmt = (v, step) => (step < 1 ? (+v).toFixed(2) : String(Math.round(v)));
function normHex(h) { h = String(h || "#000000"); if (h.length === 4) h = "#" + h.slice(1).split("").map((c) => c + c).join(""); return h.toLowerCase(); }

// ---------- Print mode ----------
function printSize() {
  const f = st.img.full, w = st.print.widthIn > 0 ? Math.round(st.print.widthIn * st.print.dpi) : f.w;
  const k = Math.min(1, FULL_MAX / Math.max(w, Math.round(w * f.h / f.w)));
  return { w: Math.round(w * k), h: Math.round(w * k * f.h / f.w) };
}
function job(scale) {
  return { inks: st.print.inks.map((k) => Object.assign({}, k)), paper: st.print.paper, screen: st.print.screen, lpi: st.print.lpi, dpi: st.print.dpi, scale };
}
async function renderPrint() {
  const size = printSize(), prev = Raster.fit(Raster.resize(st.img.prev, Math.min(size.w, st.img.prev.w), Math.round(Math.min(size.w, st.img.prev.w) * size.h / size.w)), PREVIEW_MAX);
  const J = job(prev.w / size.w), r = await Print.run(prev, J);
  st.last = { print: r, w: prev.w, h: prev.h };
  showWarnings(Print.check(J));
  if (st.print.view === "proof") { $("plates").hidden = true; draw(r.proofRGB, prev.w, prev.h); }
  else showPlates(r, prev.w, prev.h);
}
function showWarnings(list) {
  const ul = $("warnings"); ul.innerHTML = "";
  if (!list.length) { const li = document.createElement("li"); li.className = "ok"; li.textContent = "Screens, angles and LPI look safe."; ul.appendChild(li); }
  for (const w of list) { const li = document.createElement("li"); li.textContent = w; ul.appendChild(li); }
}
function showPlates(r, w, h) {
  const box = $("plates"); box.innerHTML = ""; box.hidden = false;
  r.masks.forEach((m, i) => {
    const k = st.print.inks[i], f = document.createElement("figure"), cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    const g = new Uint8Array(w * h * 3); for (let p = 0; p < w * h; p++) g[p * 3] = g[p * 3 + 1] = g[p * 3 + 2] = 255 - m[p];
    cv.getContext("2d").putImageData(new ImageData(Raster.rgbToRgba(g, w, h), w, h), 0, 0);
    const cap = document.createElement("figcaption"); cap.innerHTML = "<i></i><span></span>";
    cap.querySelector("i").style.background = k.hex; cap.querySelector("span").textContent = (i + 1) + ". " + k.name + " - " + k.angle + "°, " + k.density + "%";
    f.append(cv, cap); box.appendChild(f);
  });
}
function setInks(names) {
  const angles = Print.ANGLES[Math.min(4, names.length)] || Print.ANGLES[4];
  st.print.inks = names.map((n, i) => { const k = Riso.byName(n); return { name: k.name, hex: k.hex, angle: angles[i % angles.length], density: 100 }; });
  buildInks();
}
function buildInks() {
  const box = $("inks"); box.innerHTML = '<div class="ink-head"><span></span><span>Ink (print order)</span><span>Angle</span><span>Density</span></div>';
  st.print.inks.forEach((k, i) => {
    const row = document.createElement("div"); row.className = "ink";
    const sw = document.createElement("span"); sw.className = "sw"; sw.style.background = k.hex;
    const sel = document.createElement("select");
    for (const ink of Riso.INKS) { const o = document.createElement("option"); o.value = ink.name; o.textContent = ink.name; sel.appendChild(o); }
    sel.value = k.name; sel.onchange = () => { const ink = Riso.byName(sel.value); k.name = ink.name; k.hex = ink.hex; sw.style.background = ink.hex; schedule(); };
    const ang = num(k.angle, 0, 180, (v) => { k.angle = v; schedule(); }), den = num(k.density, 0, 150, (v) => { k.density = v; schedule(); });
    ang.title = "Screen angle (degrees)"; den.title = "Ink density (100 = as separated)";
    row.append(sw, sel, ang, den); box.appendChild(row);
  });
  $("removeInk").disabled = st.print.inks.length <= 1; $("addInk").disabled = st.print.inks.length >= 4;
}
function num(v, min, max, on) { const n = document.createElement("input"); n.type = "number"; n.min = min; n.max = max; n.value = v; n.onchange = () => on(Math.max(min, Math.min(max, +n.value || 0))); return n; }
function buildPrintPanel() {
  const set = $("inkSet"); set.innerHTML = "";
  Riso.SETS.forEach((s, i) => { const o = document.createElement("option"); o.value = i; o.textContent = s.name + "  (" + s.inks.length + ")"; set.appendChild(o); });
  set.onchange = () => { setInks(Riso.SETS[+set.value].inks); schedule(); };
  const pap = $("paper"); pap.innerHTML = "";
  Riso.PAPERS.forEach((p, i) => { const o = document.createElement("option"); o.value = i; o.textContent = p.name + "  " + p.hex; pap.appendChild(o); });
  pap.value = 1; pap.onchange = () => { st.print.paper = Riso.PAPERS[+pap.value]; schedule(); };
  const scr = $("screen"), eng = Tools.load("dithers-brew").engine; scr.innerHTML = "";
  const g1 = document.createElement("optgroup"); g1.label = "Halftone dots (angled)";
  for (const s of eng.SCREENS.filter((x) => Print.DOT_SCREENS.includes(x.id))) { const o = document.createElement("option"); o.value = s.id; o.textContent = s.name; g1.appendChild(o); }
  const g2 = document.createElement("optgroup"); g2.label = "Dithers (no angle, no moiré)";
  for (const id of ["fs", "atk", "jjn", "b4", "b8", "ign"]) { const d = eng.DITHERS.find((x) => x.id === id); if (d) { const o = document.createElement("option"); o.value = id; o.textContent = d.name; g2.appendChild(o); } }
  scr.append(g1, g2); scr.value = st.print.screen; scr.onchange = () => { st.print.screen = scr.value; schedule(); };
  $("lpi").oninput = () => { st.print.lpi = +$("lpi").value; $("lpiOut").textContent = st.print.lpi; schedule(); };
  $("dpi").onchange = () => { st.print.dpi = +$("dpi").value; schedule(); };
  $("widthIn").onchange = () => { st.print.widthIn = Math.max(0, +$("widthIn").value || 0); schedule(); };
  $("addInk").onclick = () => { const used = new Set(st.print.inks.map((k) => k.name)); const next = Riso.INKS.find((k) => !used.has(k.name)); setInks(st.print.inks.map((k) => k.name).concat(next.name)); schedule(); };
  $("removeInk").onclick = () => { setInks(st.print.inks.slice(0, -1).map((k) => k.name)); schedule(); };
  document.querySelectorAll("[data-view]").forEach((b) => b.onclick = () => {
    st.print.view = b.dataset.view; document.querySelectorAll("[data-view]").forEach((x) => x.classList.toggle("on", x === b)); schedule();
  });
  setInks(Riso.SETS[0].inks);
}

// ---------- mode ----------
function setMode(m) {
  st.mode = m;
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.mode === m));
  $("effectsPanel").hidden = m !== "effects"; $("printPanel").hidden = m !== "print"; $("remixPanel").hidden = m !== "remix";
  $("exportBtn").textContent = m === "print" ? "Export plates" : m === "remix" ? "Export font" : "Export";
  $("openBtn").textContent = m === "remix" ? "Open font" : "Open";
  $("layersBtn").disabled = m !== "effects";
  $("batchBtn").disabled = $("watchBtn").disabled = m === "remix";
  $("plates").hidden = true;
  document.body.classList.toggle("remix", m === "remix");
  document.documentElement.style.setProperty("--tool", m === "print" ? "#ff9f1c" : m === "remix" ? "#19ffb0" : Tools.tool(st.tool).glow);
  Remix.activate(m === "remix");
  if (m === "remix") { $("drop").classList.add("hidden"); return; }
  if (!st.img) $("drop").classList.remove("hidden");
  else if (st.last && st.last.rgb && m === "effects") draw(Raster.mix(st.last.rgb, st.img.prev, st.mix), st.img.prev.w, st.img.prev.h);
  schedule();
}

// ---------- export ----------
function layerRGBA(L, w, h) {
  if (L.rgba) return L.rgba;
  const out = new Uint8Array(w * h * 4), c = L.color || [0, 0, 0];
  for (let i = 0; i < w * h; i++) { out[i * 4] = c[0]; out[i * 4 + 1] = c[1]; out[i * 4 + 2] = c[2]; out[i * 4 + 3] = L.mask[i]; }
  return out;
}
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
async function exportEffect(src, file) {
  const { rgb } = await renderFull(src);
  await ipcRenderer.invoke("fs:write", file, Print.png(rgb, src.w, src.h, 3));
}
async function exportPlates(src, dir, base) {
  const size = printSize.call(null), work = Raster.resize(src, size.w, size.h), J = job(1);
  const r = await Print.run(work, J, (i, n, name) => status("Screening " + name + " (" + (i + 1) + "/" + n + ")...", "busy"));
  const files = [];
  for (let i = 0; i < r.masks.length; i++) {
    const k = J.inks[i], file = String(i + 1).padStart(2, "0") + "-" + slug(k.name) + ".png";
    const sh = Print.sheet(r.masks[i], work.w, work.h, { dpi: J.dpi, label: (i + 1) + " " + k.name + "  " + k.angle + " DEG" });
    await ipcRenderer.invoke("fs:write", path.join(dir, file), Print.png(sh.grey, sh.w, sh.h, 1, J.dpi));
    files.push(file); k.file = file; await tick();
  }
  await ipcRenderer.invoke("fs:write", path.join(dir, "proof.png"), Print.png(r.proofRGB, work.w, work.h, 3, J.dpi));
  await ipcRenderer.invoke("fs:write", path.join(dir, "print-notes.txt"), Print.notes({ w: work.w, h: work.h, dpi: J.dpi, paper: J.paper, screen: J.screen, lpi: J.lpi, inks: J.inks, warnings: r.warnings, base }));
  return files;
}
async function doExport() {
  if (st.mode === "remix") return Remix.exportFont();
  if (!st.img) return status("Open an image first.", "err");
  await whenIdle();
  try {
    if (st.mode === "effects") {
      const file = await ipcRenderer.invoke("dlg:save", { title: "Export image", name: st.img.name + "-" + slug(Tools.tool(st.tool).name) + ".png" });
      if (!file) return;
      status("Rendering full size...", "busy"); await tick();
      await exportEffect(st.img.full, file);
      status("Saved " + path.basename(file), "ok"); ipcRenderer.invoke("shell:show", file);
    } else {
      const dir = await ipcRenderer.invoke("dlg:dir", { title: "Choose a folder for the plates" });
      if (!dir) return;
      const out = path.join(dir, st.img.name + " plates");
      const files = await exportPlates(st.img.full, out, st.img.name);
      status("Saved " + files.length + " plate(s), proof and notes to " + out, "ok"); ipcRenderer.invoke("shell:show", path.join(out, "proof.png"));
    }
  } catch (e) { console.error(e); status("Export failed: " + e.message, "err"); }
}
async function doExportLayers() {
  if (!st.img || st.mode !== "effects") return;
  const dir = await ipcRenderer.invoke("dlg:dir", { title: "Choose a folder for the layers" });
  if (!dir) return;
  status("Rendering full size...", "busy"); await tick();
  try {
    const src = st.img.full, { r } = await renderFull(src), out = path.join(dir, st.img.name + " layers");
    const ls = r.res.layers.filter((L) => !L.hidden);
    for (let i = 0; i < ls.length; i++) await ipcRenderer.invoke("fs:write", path.join(out, String(i + 1).padStart(2, "0") + "-" + slug(ls[i].name || "layer") + ".png"), Print.png(layerRGBA(ls[i], src.w, src.h), src.w, src.h, 4));
    status("Saved " + ls.length + " layer(s) to " + out, "ok"); ipcRenderer.invoke("shell:show", out);
  } catch (e) { console.error(e); status("Layer export failed: " + e.message, "err"); }
}

// ---------- batch + watch ----------
async function processFile(file, outDir) {
  const src = await decode(await ipcRenderer.invoke("fs:read", file)), base = path.basename(file).replace(/\.[^.]+$/, "");
  if (st.mode === "effects") await exportEffect(src, path.join(outDir, base + "-" + slug(Tools.tool(st.tool).name) + ".png"));
  else { const keep = st.img; st.img = { full: src }; try { await exportPlates(src, path.join(outDir, base + " plates"), base); } finally { st.img = keep; } }
}
async function doBatch(given) {
  const dir = typeof given === "string" ? given : await ipcRenderer.invoke("dlg:dir", { title: "Batch: choose a folder of images" });
  if (!dir) return;
  await whenIdle();
  const files = await ipcRenderer.invoke("fs:images", dir), out = path.join(dir, OUT_DIR);
  let n = 0;
  for (const f of files) {
    status("Batch " + (n + 1) + "/" + files.length + ": " + path.basename(f), "busy"); await tick();
    try { await processFile(f, out); n++; } catch (e) { console.error(e); }
  }
  status("Batch done: " + n + "/" + files.length + " image(s) saved to " + out, n === files.length ? "ok" : "err");
  if (n && typeof given !== "string") ipcRenderer.invoke("shell:show", out);
  return n;
}
async function toggleWatch(given) {
  if (st.watchDir) { await ipcRenderer.invoke("watch:stop"); st.watchDir = null; $("watchBtn").classList.remove("on"); $("watchBtn").textContent = "Watch folder"; return status("Stopped watching.", ""); }
  const dir = typeof given === "string" ? given : await ipcRenderer.invoke("dlg:dir", { title: "Watch: choose the folder your drawing app exports to" });
  if (!dir) return;
  st.watchDir = dir; await ipcRenderer.invoke("watch:start", dir, OUT_DIR);
  $("watchBtn").classList.add("on"); $("watchBtn").textContent = "Watching";
  status("Watching " + dir + ": new exports render into " + OUT_DIR + "/", "ok");
}
ipcRenderer.on("watch:file", async (e, file) => {
  if (!st.watchDir) return;
  await whenIdle();
  try { status("New file: " + path.basename(file) + ", rendering...", "busy"); await processFile(file, path.join(st.watchDir, OUT_DIR)); await openImage(file); status("Rendered " + path.basename(file) + " into " + OUT_DIR + "/", "ok"); }
  catch (err) { status("Watch render failed: " + err.message, "err"); }
});

// ---------- wiring ----------
function wire() {
  document.querySelectorAll("#tabs button").forEach((b) => b.onclick = () => setMode(b.dataset.mode));
  $("openBtn").onclick = async () => {
    if (st.mode === "remix") return $("frOpenFont").click();
    const f = await ipcRenderer.invoke("dlg:open", {}); if (f) openImage(f[0]);
  };
  $("exportBtn").onclick = doExport; $("layersBtn").onclick = doExportLayers;
  $("batchBtn").onclick = () => doBatch(); $("watchBtn").onclick = () => toggleWatch();
  $("look").onchange = () => { st.look = +$("look").value; st.P = Tools.settingsFor(st.tool, st.look); buildSettings(); schedule(); };
  $("resetBtn").onclick = () => { st.P = Tools.settingsFor(st.tool, st.look); buildSettings(); schedule(); };
  $("mix").oninput = () => { st.mix = +$("mix").value; $("mixOut").textContent = st.mix; if (st.last && st.last.rgb && st.img) draw(Raster.mix(st.last.rgb, st.img.prev, st.mix), st.img.prev.w, st.img.prev.h); };
  const cmp = $("compareBtn");
  cmp.onmousedown = () => drawOriginal();
  const back = () => { if (st.last && st.last.rgb && st.img) draw(Raster.mix(st.last.rgb, st.img.prev, st.mix), st.img.prev.w, st.img.prev.h); };
  cmp.onmouseup = back; cmp.onmouseleave = back;
  // drag and drop anywhere
  window.addEventListener("dragover", (e) => { e.preventDefault(); document.body.classList.add("dragging"); });
  window.addEventListener("dragleave", (e) => { if (!e.relatedTarget) document.body.classList.remove("dragging"); });
  window.addEventListener("drop", (e) => {
    e.preventDefault(); document.body.classList.remove("dragging");
    const f = e.dataTransfer.files[0]; if (!f) return;
    const p = require("electron").webUtils ? require("electron").webUtils.getPathForFile(f) : f.path;
    if (/\.(ttf|otf)$/i.test(p)) { if (st.mode !== "remix") setMode("remix"); return Remix.openFont(p); }
    openImage(p);
  });
  window.addEventListener("keydown", (e) => {
    if (!(e.metaKey || e.ctrlKey)) return;
    if (e.key === "o") { e.preventDefault(); $("openBtn").click(); }
    if (e.key === "e") { e.preventDefault(); doExport(); }
  });
}

const Remix = require(path.join(__dirname, "remix-ui.js"))({ $, status, tick, ipcRenderer });
wire(); buildPrintPanel(); selectTool("dithers-brew");
status("Open or drop an image to start.", "");

// headless check used by main.js (LS_SELFTEST)
window.__ls = {
  st,
  async selftest(o) {
    if (o.image) await openImage(o.image); else setImage(Tools.demoImage(1200, 800), "demo");
    if (o.tool) { const t = Tools.TOOLS.find((x) => x.id === o.tool || x.name.toLowerCase().startsWith(o.tool.toLowerCase())); if (t) selectTool(t.id); }
    if (o.look) { const l = Tools.looks(st.tool).find((x) => x.name.toLowerCase().includes(o.look.toLowerCase())); if (l) { st.look = l.i; $("look").value = l.i; st.P = Tools.settingsFor(st.tool, l.i); buildSettings(); schedule(); } }
    if (o.mode === "print" || o.mode === "plates") { setMode("print"); if (o.mode === "plates") document.querySelector('[data-view="plates"]').click(); }
    if (o.mode === "remix") {   // Font Remix: optional LS_FONT (bundled id or file), LS_PROMPT, LS_VARIATIONS, LS_EXPORT
      setMode("remix");
      if (o.font) { if (/\.(ttf|otf)$/i.test(o.font)) await Remix.openFont(o.font); else { $("frFont").value = o.font; Remix.loadBundled(o.font); } }
      if (o.prompt) { $("frPrompt").value = o.prompt; await Remix.remix(o.variations ? 4 : 1); }
      await tick(); await Remix.whenIdle();
      if (o.exportDir) {
        const r1 = await Remix.exportFont(path.join(o.exportDir, "Remix-Regular.otf"));
        $("frFormat").value = "ttf"; const r2 = await Remix.exportFont(path.join(o.exportDir, "Remix-Regular.ttf"));
        await Remix.whenIdle();
        return "ok remix export " + !!r1 + " " + !!r2 + " " + $("status").textContent;
      }
      return "ok remix " + Remix.st.recipe.edits.map((e) => e.op).join(",") + " " + $("status").textContent;
    }
    await tick(); await whenIdle();
    if (o.exportDir) {   // also write the real export files (plates or full-size image)
      if (st.mode === "effects") await exportEffect(st.img.full, path.join(o.exportDir, st.img.name + "-" + slug(Tools.tool(st.tool).name) + ".png"));
      else await exportPlates(st.img.full, path.join(o.exportDir, st.img.name + " plates"), st.img.name);
      await whenIdle();
    }
    if (o.batchDir) { const n = await doBatch(o.batchDir); return "ok batch " + n + " " + $("status").textContent; }
    if (o.watchDir) {   // start watching, drop a copy of the image in, wait for the render
      await toggleWatch(o.watchDir);
      const fs = require("fs"); fs.copyFileSync(o.image, path.join(o.watchDir, "new-export.png"));
      for (let i = 0; i < 60 && !fs.existsSync(path.join(o.watchDir, OUT_DIR)); i++) await new Promise((r) => setTimeout(r, 250));
      await new Promise((r) => setTimeout(r, 1500)); await whenIdle();
      return "ok watch " + fs.readdirSync(path.join(o.watchDir, OUT_DIR)).join(",") + " " + $("status").textContent;
    }
    return "ok " + st.mode + " " + st.tool + " " + $("status").textContent;
  }
};
