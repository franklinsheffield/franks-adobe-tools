"use strict";
// Lab Studio renderer: Effects mode (Lab tools on any image), Print Lab (Riso / screen-print plates, shirts, DTF film) and
// Pixel Lab (photos, artwork and 3D models -> pixel art with game palettes, sprite sheets).
const { ipcRenderer } = require("electron");
const path = require("path");
const SRC = path.join(__dirname, "..", "src");
const Tools = require(path.join(SRC, "tools.js"));
const Schema = require(path.join(SRC, "schema.js"));
const Raster = require(path.join(SRC, "raster.js"));
const Print = require(path.join(SRC, "print.js"));
const Riso = require(path.join(SRC, "riso.js"));
const Garment = require(path.join(SRC, "garment.js"));
const Pixel = require(path.join(SRC, "pixel.js"));
const { createProofMode } = require(path.join(__dirname, "proof.js"));

const $ = (id) => document.getElementById(id);
const PREVIEW_MAX = 1100, FULL_MAX = 10000, OUT_DIR = "Lab Studio";

const st = {
  mode: "effects", img: null, tool: "dithers-brew", look: 0, P: null, mix: 100,
  print: { inks: [], paper: Riso.PAPERS[1], screen: "round", lpi: 45, dpi: 600, widthIn: 0, view: "proof",
    on: "paper", garment: Garment.GARMENTS[0], base: { density: 100, angle: null }, choke: 0.5, trap: 0.3, knock: 28 },
  px: { look: 0, P: Pixel.settings(0), source: "image", grid: true, result: null, sheet: null, loaded: null,
    model: null, m3: { directions: 8, camera: "three-quarter", light: 45, toon: 3, clip: -1, frames: 6 }, frames: null, framesKey: "" },
  watchDir: null, last: null
};
const PX_GLOW = "#ff5c8a";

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
function openAny(file) { return /\.(glb|gltf)$/i.test(file) ? openModel(file) : /\.(mp4|m4v|mov|webm)$/i.test(file) || (/\.gif$/i.test(file) && st.mode === "pixel") ? openClip(file) : openImage(file); }
function setImage(full, name, file) {
  st.img = { full, name, file, prev: Raster.fit(full, PREVIEW_MAX) };
  // print size starts at the picture's size at 300 PPI (rounded to 1/4 in), so plates are a sensible size
  st.print.widthIn = Math.max(1, Math.round(full.w / 300 * 4) / 4); $("widthIn").value = st.print.widthIn;
  $("drop").classList.add("hidden");
  if (st.mode === "pixel" && st.px.source !== "image") return pixelSource("image");
  schedule();
}

// ---------- drawing ----------
function draw(rgb, w, h) {
  const cv = $("view"); cv.width = w; cv.height = h;
  cv.getContext("2d").putImageData(new ImageData(Raster.rgbToRgba(rgb, w, h), w, h), 0, 0);
}
function drawOriginal() {
  if (st.mode === "pixel") return pixelOriginal();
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
    if (!st.img && !(st.mode === "pixel" && ((st.px.source === "model" && st.px.model) || (st.px.source === "clip" && st.px.clip)))) break;
    const t0 = performance.now();
    status("Rendering...", "busy");
    try {
      if (st.mode === "effects") await renderEffects(); else if (st.mode === "pixel") await renderPixel(); else if (st.mode === "print") await renderPrint();
      status(previewNote() + " in " + Math.round(performance.now() - t0) + " ms", "ok");
    } catch (e) { console.error(e); status("Render failed: " + e.message, "err"); }
  }
  running = false;
  idle.splice(0).forEach((r) => r());
}
const whenIdle = () => (running ? new Promise((r) => idle.push(r)) : Promise.resolve());
function previewNote() {
  if (st.mode === "pixel") return pixelNote();
  const f = st.img.full;
  return st.mode === "effects" ? Tools.tool(st.tool).name + " - " + lookName() + " (" + f.w + " x " + f.h + ")" : "Print Lab - " + (st.print.on === "dtf" ? "DTF film, " : (st.print.on === "shirt" ? st.print.garment.name + " shirt, " : "") + st.print.inks.length + " ink(s), ") + printSize().w + " x " + printSize().h + " px at " + st.print.dpi + " DPI";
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
  const p = st.print, j = { inks: p.inks.map((k) => Object.assign({}, k)), paper: p.paper, screen: p.screen, lpi: p.lpi, dpi: p.dpi, scale };
  return p.on === "paper" ? j : Object.assign(j, { on: p.on, garment: p.garment, base: Object.assign({}, p.base), choke: p.choke, trap: p.trap, knock: p.knock });
}
// every print job ends up as { plates: [{ name, hex, angle, density, mask }], proofRGB, warnings } (DTF also has colour)
async function runPrint(src, J, progress) {
  if (J.on) return Garment.run(src, J, progress);
  const r = await Print.run(src, J, progress);
  return Object.assign(r, { plates: J.inks.map((k, i) => Object.assign({}, k, { mask: r.masks[i] })) });
}
async function renderPrint() {
  const size = printSize(), prev = Raster.fit(Raster.resize(st.img.prev, Math.min(size.w, st.img.prev.w), Math.round(Math.min(size.w, st.img.prev.w) * size.h / size.w)), PREVIEW_MAX);
  const J = job(prev.w / size.w), r = await runPrint(prev, J);
  st.last = { print: r, w: prev.w, h: prev.h };
  showWarnings(r.warnings);
  if (st.print.view === "proof") { $("plates").hidden = true; if (J.on) drawOnShirt(r.proofRGB, prev.w, prev.h, J.garment.hex); else draw(r.proofRGB, prev.w, prev.h); }
  else showPlates(r, prev.w, prev.h);
}
function drawOnShirt(rgb, w, h, hex) {   // shirt colour all round, so the edge of the print is easy to judge
  const m = Math.round(Math.max(w, h) * 0.06), cv = $("view"), g = cv.getContext("2d"); cv.width = w + m * 2; cv.height = h + m * 2;
  g.fillStyle = hex; g.fillRect(0, 0, cv.width, cv.height);
  g.putImageData(new ImageData(Raster.rgbToRgba(rgb, w, h), w, h), m, m);
}
function showWarnings(list) {
  const ul = $("warnings"); ul.innerHTML = "";
  if (!list.length) { const li = document.createElement("li"); li.className = "ok"; li.textContent = "Screens, angles and LPI look safe."; ul.appendChild(li); }
  for (const w of list) { const li = document.createElement("li"); li.textContent = w; ul.appendChild(li); }
}
function showPlates(r, w, h) {
  const box = $("plates"); box.innerHTML = ""; box.hidden = false;
  if (r.colour) {   // DTF: the full-colour file, on a checkerboard where the film stays clear
    const f = document.createElement("figure"), cv = document.createElement("canvas"); cv.className = "clear"; cv.width = w; cv.height = h;
    cv.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(r.colour), w, h), 0, 0);
    const cap = document.createElement("figcaption"); cap.textContent = "Artwork - full colour"; f.append(cv, cap); box.appendChild(f);
  }
  r.plates.forEach((k, i) => {
    const m = k.mask, f = document.createElement("figure"), cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    const g = new Uint8Array(w * h * 3); for (let p = 0; p < w * h; p++) g[p * 3] = g[p * 3 + 1] = g[p * 3 + 2] = 255 - m[p];
    cv.getContext("2d").putImageData(new ImageData(Raster.rgbToRgba(g, w, h), w, h), 0, 0);
    const cap = document.createElement("figcaption"); cap.innerHTML = "<i></i><span></span>";
    cap.querySelector("i").style.background = k.hex; cap.querySelector("span").textContent = r.colour ? "White ink plate" : (i + 1) + ". " + k.name + " - " + k.angle + "°, " + k.density + "%";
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
  if (st.print.base.angle == null) $("baseAngle").value = Garment.BASE_ANGLE[Math.min(4, st.print.inks.length)];
  $("removeInk").disabled = st.print.inks.length <= (st.print.on === "shirt" ? 0 : 1); $("addInk").disabled = st.print.inks.length >= 4;
}
function num(v, min, max, on) { const n = document.createElement("input"); n.type = "number"; n.min = min; n.max = max; n.value = v; n.onchange = () => on(Math.max(min, Math.min(max, +n.value || 0))); return n; }
function buildPrintPanel() {
  buildInkSets();
  $("inkSet").onchange = () => { setInks(inkSets()[+$("inkSet").value].inks); schedule(); };
  const pap = $("paper"); pap.innerHTML = "";
  Riso.PAPERS.forEach((p, i) => { const o = document.createElement("option"); o.value = i; o.textContent = p.name + "  " + p.hex; pap.appendChild(o); });
  pap.value = 1; pap.onchange = () => { st.print.paper = Riso.PAPERS[+pap.value]; schedule(); };
  const scr = $("screen"), eng = Tools.load("dithers-brew").engine; scr.innerHTML = "";
  const g1 = document.createElement("optgroup"); g1.label = "Halftone dots (angled)";
  for (const s of eng.SCREENS.filter((x) => Print.DOT_SCREENS.includes(x.id))) { const o = document.createElement("option"); o.value = s.id; o.textContent = s.name; g1.appendChild(o); }
  const g2 = document.createElement("optgroup"); g2.label = "Dithers (no angle, no moiré)";
  for (const id of ["fs", "atk", "jjn", "b4", "b8", "ign"]) { const d = eng.DITHERS.find((x) => x.id === id); if (d) { const o = document.createElement("option"); o.value = id; o.textContent = d.name; g2.appendChild(o); } }
  scr.append(g1, g2); scr.value = st.print.screen; scr.onchange = () => { st.print.screen = scr.value; $("lpiField").hidden = scr.value === "solid"; schedule(); };
  $("lpi").oninput = () => { st.print.lpi = +$("lpi").value; $("lpiOut").textContent = st.print.lpi; schedule(); };
  $("dpi").onchange = () => { st.print.dpi = +$("dpi").value; schedule(); };
  $("widthIn").onchange = () => { st.print.widthIn = Math.max(0, +$("widthIn").value || 0); schedule(); };
  $("addInk").onclick = () => { const used = new Set(st.print.inks.map((k) => k.name)); const next = Riso.INKS.find((k) => !used.has(k.name)); setInks(st.print.inks.map((k) => k.name).concat(next.name)); schedule(); };
  $("removeInk").onclick = () => { setInks(st.print.inks.slice(0, -1).map((k) => k.name)); schedule(); };
  document.querySelectorAll("[data-view]").forEach((b) => b.onclick = () => {
    st.print.view = b.dataset.view; document.querySelectorAll("[data-view]").forEach((x) => x.classList.toggle("on", x === b)); schedule();
  });
  buildGarmentPanel();
  setInks(Riso.SETS[0].inks);
}
function inkSets() { return st.print.on === "shirt" ? Garment.SETS : Riso.SETS; }
function buildInkSets() {
  const set = $("inkSet"); set.innerHTML = "";
  inkSets().forEach((s, i) => { const o = document.createElement("option"); o.value = i; o.textContent = s.name + (s.inks.length ? "  (" + s.inks.length + ")" : ""); set.appendChild(o); });
}
function buildGarmentPanel() {
  const p = st.print, sel = $("garment"); sel.innerHTML = "";
  Garment.GARMENTS.forEach((g, i) => { const o = document.createElement("option"); o.value = i; o.textContent = g.name; sel.appendChild(o); });
  const own = document.createElement("option"); own.value = "own"; own.textContent = "Own colour"; sel.appendChild(own);
  sel.onchange = () => { p.garment = sel.value === "own" ? { name: "Own colour", hex: $("garmentHex").value } : Garment.GARMENTS[+sel.value]; $("garmentHex").value = normHex(p.garment.hex); schedule(); };
  $("garmentHex").oninput = () => { sel.value = "own"; p.garment = { name: "Own colour", hex: $("garmentHex").value }; schedule(); };
  $("knock").oninput = () => { p.knock = +$("knock").value; syncGarment(); schedule(); };
  $("baseDensity").oninput = () => { p.base.density = +$("baseDensity").value; syncGarment(); schedule(); };
  $("baseAngle").onchange = () => { p.base.angle = Math.max(0, Math.min(180, +$("baseAngle").value || 0)); $("baseAngle").value = p.base.angle; schedule(); };
  $("choke").oninput = () => { p.choke = +$("choke").value; syncGarment(); schedule(); };
  $("trap").oninput = () => { p.trap = +$("trap").value; syncGarment(); schedule(); };
  const solid = document.createElement("option"); solid.value = "solid"; solid.id = "solidScreen"; solid.textContent = "Solid (no halftone)"; $("screen").prepend(solid);
  document.querySelectorAll("[data-on]").forEach((b) => b.onclick = () => { printOn(b.dataset.on); schedule(); });
  printOn(p.on);
}
// Paper / Shirt / DTF film. Each keeps its own inks, screen, LPI, DPI and choke while you switch.
const PRINT_START = { shirt: { inks: Garment.SETS[0].inks, screen: "round", lpi: 45, dpi: 600, choke: 0.5 }, dtf: { inks: [], screen: "solid", lpi: 25, dpi: 300, choke: 0.3 } };
const printKept = {};
function printOn(on) {
  const p = st.print;
  if (on !== p.on) {
    printKept[p.on] = { rows: p.inks, screen: p.screen, lpi: p.lpi, dpi: p.dpi, choke: p.choke, set: $("inkSet").value };
    const k = printKept[on] || PRINT_START[on]; p.on = on;
    for (const key of ["screen", "lpi", "dpi", "choke"]) p[key] = k[key];
    buildInkSets(); if (k.set) $("inkSet").value = k.set;
    if (k.rows) { p.inks = k.rows; buildInks(); } else setInks(k.inks);
    $("screen").value = p.screen; $("lpi").value = p.lpi; $("lpiOut").textContent = p.lpi; $("dpi").value = p.dpi;
  }
  syncGarment();
}
// puts the shirt / film side of st.print into the panel: which cards show, shirt colour, underbase
function syncGarment() {
  const p = st.print, on = p.on, g = Garment.GARMENTS.findIndex((x) => x.hex === p.garment.hex);
  $("garment").value = g < 0 || p.garment.name === "Own colour" ? "own" : g; $("garmentHex").value = normHex(p.garment.hex);
  $("baseAngle").value = p.base.angle == null ? Garment.BASE_ANGLE[Math.min(4, p.inks.length)] : p.base.angle;
  $("knock").value = $("knockOut").textContent = p.knock; $("baseDensity").value = $("baseDensityOut").textContent = p.base.density;
  $("choke").value = p.choke; $("chokeOut").textContent = p.choke.toFixed(1); $("trap").value = p.trap; $("trapOut").textContent = p.trap.toFixed(1);
  document.querySelectorAll("[data-on]").forEach((b) => b.classList.toggle("on", b.dataset.on === on));
  document.querySelectorAll(".shirt-only").forEach((e) => { e.hidden = on !== "shirt"; });
  $("inkCard").hidden = on === "dtf"; $("paperCard").hidden = on !== "paper"; $("garmentCard").hidden = $("baseCard").hidden = on === "paper";
  $("solidScreen").hidden = $("solidScreen").disabled = on !== "dtf"; $("lpiField").hidden = p.screen === "solid";
  document.querySelector('[data-view="proof"]').textContent = on === "paper" ? "Overprint proof" : "On the shirt";
  document.querySelector('[data-view="plates"]').textContent = on === "dtf" ? "Film files" : "Plates";
  if (st.mode === "print") $("exportBtn").textContent = on === "dtf" ? "Export film" : "Export plates";
}

// ---------- Pixel mode (PX-12) ----------
const PX_GROUPS = [
  { group: "Size", open: true, items: [
    { k: "width", label: "Width (px)", kind: "number", min: 8, max: 512, step: 1 },
    { k: "downscale", label: "Downscale", kind: "choice", options: [["dominant", "Dominant colour"], ["average", "Average"], ["nearest", "Nearest"]] },
    { k: "exportScale", label: "Export scale", kind: "choice", options: [1, 2, 3, 4, 6, 8, 10, 12, 16].map((v) => [v, "x" + v]) }] },
  { group: "Palette", open: true, items: [
    { k: "palette", label: "Palette", kind: "palette" },
    { k: "autoColors", label: "Auto colours", kind: "number", min: 2, max: 64, step: 1 },
    { k: "match", label: "Match by", kind: "choice", options: [["colour", "Colour (OKLab)"], ["tone", "Tone only"]] }] },
  { group: "Dither", open: true, items: [
    { k: "dither", label: "Dither", kind: "choice", options: [["none", "None"], ["bayer2", "Ordered 2x2"], ["bayer4", "Ordered 4x4"], ["bayer8", "Ordered 8x8"], ["fs", "Floyd-Steinberg"], ["atkinson", "Atkinson"]] },
    { k: "ditherAmount", label: "Amount", kind: "number", min: 0, max: 100, step: 1 }] },
  { group: "Prepare", items: [
    { k: "autoTone", label: "Auto tone", kind: "bool" },
    { k: "brightness", label: "Brightness", kind: "number", min: -100, max: 100, step: 1 },
    { k: "contrast", label: "Contrast", kind: "number", min: -100, max: 100, step: 1 },
    { k: "saturation", label: "Saturation", kind: "number", min: -100, max: 100, step: 1 },
    { k: "removeBg", label: "Remove background", kind: "bool" },
    { k: "bgTol", label: "Bg tolerance", kind: "number", min: 1, max: 40, step: 1 },
    { k: "alphaCut", label: "Alpha cut-off", kind: "number", min: 1, max: 99, step: 1 }] },
  { group: "Clean up", items: [
    { k: "orphans", label: "Remove lone pixels", kind: "bool" },
    { k: "pixelPerfect", label: "Pixel-perfect lines", kind: "bool" },
    { k: "outline", label: "Outline", kind: "choice", options: [["none", "None"], ["outer", "Outer (1 px)"], ["inner", "Inner (edge)"]] },
    { k: "outlineColor", label: "Outline colour", kind: "outline" },
    { k: "steady", label: "Steady colours (animation)", kind: "number", min: 0, max: 100, step: 1 }] }
];
function buildPixelPanel() {
  const sel = $("pxLook"); sel.innerHTML = "";
  let grp = null, cat = null;
  Pixel.LOOKS.forEach((l, i) => {
    if (l.cat !== cat) { cat = l.cat; grp = document.createElement("optgroup"); grp.label = cat; sel.appendChild(grp); }
    const o = document.createElement("option"); o.value = i; o.textContent = l.name; grp.appendChild(o);
  });
  sel.value = st.px.look;
  sel.onchange = () => pixelLook(+sel.value);
  $("pxReset").onclick = () => pixelLook(st.px.look);
  const cmp = $("pxCompare"); cmp.onmousedown = () => pixelOriginal(); cmp.onmouseup = cmp.onmouseleave = () => drawPixelResult();
  $("pxSrcImage").onclick = () => pixelSource("image"); $("pxSrcModel").onclick = () => pixelSource("model"); $("pxSrcClip").onclick = () => pixelSource("clip");
  $("pxOpenClip").onclick = async () => { const f = await ipcRenderer.invoke("dlg:open", { title: "Open clip (video or GIF)", filters: [{ name: "Video or GIF", extensions: ["mp4", "m4v", "mov", "webm", "gif"] }] }); if (f) openClip(f[0]); };
  const reclip = () => { st.px.clipOpt = { fps: +$("pxClipFps").value, max: +$("pxClipMax").value, start: Math.max(0, +$("pxClipStart").value || 0) }; $("pxClipMaxOut").textContent = $("pxClipMax").value; if (st.px.clip) openClip(st.px.clip.file); };
  $("pxClipFps").onchange = reclip; $("pxClipMax").oninput = () => { $("pxClipMaxOut").textContent = $("pxClipMax").value; }; $("pxClipMax").onchange = reclip; $("pxClipStart").onchange = reclip;
  $("pxOpenModel").onclick = async () => { const f = await ipcRenderer.invoke("dlg:open", { title: "Open 3D model", filters: [{ name: "3D model", extensions: ["glb", "gltf"] }] }); if (f) openModel(f[0]); };
  const cam = $("pxCam"); cam.innerHTML = "";
  for (const [id, label] of [["side", "Side"], ["three-quarter", "Three-quarter"], ["iso", "Isometric (2:1)"], ["top", "Top-down"]]) { const o = document.createElement("option"); o.value = id; o.textContent = label; cam.appendChild(o); }
  cam.value = st.px.m3.camera;
  const m3 = (id, key, out) => { $(id).oninput = $(id).onchange = () => { st.px.m3[key] = isNaN(+$(id).value) ? $(id).value : +$(id).value; if (out) $(out).textContent = $(id).value; schedule(); }; };
  m3("pxDirs", "directions"); m3("pxCam", "camera"); m3("pxLight", "light", "pxLightOut"); m3("pxToon", "toon", "pxToonOut"); m3("pxClip", "clip"); m3("pxFrames", "frames", "pxFramesOut");
  $("pxLoadPal").onclick = loadPalette; $("pxSavePal").onclick = savePalette;
  buildPixelSettings();
}
function pixelLook(i) { st.px.look = i; const keep = st.px.P.exportScale; st.px.P = Pixel.settings(i); st.px.P.exportScale = keep || st.px.P.exportScale; if (st.px.P.palette === "custom") st.px.P.palette = "pico8"; $("pxLook").value = i; buildPixelSettings(); schedule(); }
function buildPixelSettings() {
  const box = $("pxSettings"); box.innerHTML = "";
  for (const g of PX_GROUPS) {
    const d = document.createElement("details"); d.className = "card"; d.open = !!g.open;
    const s = document.createElement("summary"); s.textContent = g.group; d.appendChild(s);
    for (const it of g.items) d.appendChild(pxControl(it));
    box.appendChild(d);
  }
}
function pxControl(it) {
  const P = st.px.P, row = document.createElement("label"); row.className = "field";
  const name = document.createElement("span"); name.textContent = it.label; row.appendChild(name);
  const change = (v) => { P[it.k] = v; schedule(); };
  const select = (opts, cur, on) => { const s = document.createElement("select"); for (const o of opts) { if (o.group) { const g = document.createElement("optgroup"); g.label = o.group; s.appendChild(g); continue; } const e = document.createElement("option"); e.value = o[0]; e.textContent = o[1]; (s.lastElementChild && s.lastElementChild.tagName === "OPTGROUP" ? s.lastElementChild : s).appendChild(e); } s.value = String(cur); s.onchange = () => on(s.value); return s; };
  if (it.kind === "number") {
    const r = document.createElement("input"); r.type = "range"; r.min = it.min; r.max = it.max; r.step = it.step; r.value = P[it.k];
    const o = document.createElement("output"); o.textContent = P[it.k];
    r.oninput = () => { o.textContent = r.value; change(+r.value); }; row.append(r, o);
  } else if (it.kind === "bool") {
    const c = document.createElement("input"); c.type = "checkbox"; c.checked = !!P[it.k]; c.onchange = () => change(c.checked); row.appendChild(c);
  } else if (it.kind === "choice") {
    row.appendChild(select(it.options, P[it.k], (v) => change(isNaN(+v) ? v : +v)));
  } else if (it.kind === "palette") {
    const opts = [["auto", "Auto (from the image)"]];
    if (st.px.loaded) opts.push(["custom", "Loaded: " + st.px.loaded.name + " (" + st.px.loaded.colors.length + ")"]);
    for (const grp of ["Hardware", "Community"]) { opts.push({ group: grp }); for (const p of Pixel.PALETTES.filter((x) => x.group === grp)) opts.push([p.id, p.name + " (" + p.colors.length + ")"]); }
    row.appendChild(select(opts, P.palette, (v) => { P.palette = v; if (v === "custom") P.colors = st.px.loaded.colors; const pal = Pixel.palette(v); if (pal) P.match = /^(gb|gbp|bw|paper)$/.test(v) ? "tone" : "colour"; buildPixelSettings(); schedule(); }));
  } else if (it.kind === "outline") {
    const isHex = /^#/.test(P.outlineColor);
    const s = select([["darkest", "Darkest palette colour"], ["shade", "Darker shade (sel-out)"], ["pick", "Pick a colour"]], isHex ? "pick" : P.outlineColor, (v) => { if (v === "pick") { P.outlineColor = c.value.toUpperCase(); c.hidden = false; } else { P.outlineColor = v; c.hidden = true; } schedule(); });
    const c = document.createElement("input"); c.type = "color"; c.value = isHex ? P.outlineColor.toLowerCase() : "#1a1c2c"; c.hidden = !isHex;
    c.oninput = () => { P.outlineColor = c.value.toUpperCase(); schedule(); };
    row.append(s, c);
  }
  return row;
}
function pixelSource(src) {
  st.px.source = src;
  $("pxSrcImage").classList.toggle("on", src === "image"); $("pxSrcModel").classList.toggle("on", src === "model"); $("pxSrcClip").classList.toggle("on", src === "clip");
  $("pxTurntable").hidden = src !== "model"; $("pxClipCard").hidden = src !== "clip";
  $("pxOpenModel").hidden = src === "clip"; $("pxOpenClip").hidden = src !== "clip";
  if (src === "clip") $("pxModelInfo").textContent = st.px.clip ? st.px.clip.info : "Open a video (MP4, MOV, WebM) or an animated GIF.";
  const m = st.px.m3; $("pxDirs").value = m.directions; $("pxCam").value = m.camera; $("pxLight").value = m.light; $("pxLightOut").textContent = m.light;
  $("pxToon").value = m.toon; $("pxToonOut").textContent = m.toon; $("pxClip").value = m.clip; $("pxFrames").value = m.frames; $("pxFramesOut").textContent = m.frames;
  if (src === "model") $("pxModelInfo").textContent = st.px.model ? st.px.model.infoText || st.px.model.name : "Open a GLB or glTF file.";
  schedule();
}
function px3d() {
  if (window.PX3D) return Promise.resolve(window.PX3D);
  return new Promise((res, rej) => { window.addEventListener("px3d-ready", () => res(window.PX3D), { once: true }); setTimeout(() => rej(new Error("3D module did not load")), 15000); });
}
async function openModel(file) {
  status("Opening " + path.basename(file) + "...", "busy");
  try {
    const info = await (await px3d()).load(new Uint8Array(await ipcRenderer.invoke("fs:read", file)));
    st.px.model = { name: path.basename(file).replace(/\.[^.]+$/, ""), file, info }; st.px.framesKey = "";
    const clip = $("pxClip"); clip.innerHTML = '<option value="-1">None (still)</option>';
    info.clips.forEach((n, i) => { const o = document.createElement("option"); o.value = i; o.textContent = n; clip.appendChild(o); });
    st.px.m3.clip = info.clips.length ? 0 : -1; clip.value = st.px.m3.clip;
    if (info.clips.length > 1) { const o = document.createElement("option"); o.value = -2; o.textContent = "All animations (" + info.clips.length + ")"; clip.appendChild(o); }
    st.px.model.infoText = st.px.model.name + ": " + info.triangles.toLocaleString() + " triangles, " + (info.clips.length ? info.clips.length + " animation(s)" : "no animation");
    $("pxModelInfo").textContent = st.px.model.infoText;
    $("drop").classList.add("hidden");
    if (st.mode !== "pixel") setMode("pixel");
    pixelSource("model");
  } catch (e) { console.error(e); status("Could not open " + path.basename(file) + ": " + e.message, "err"); }
}
// 3D frames are cached: only turntable changes (or a bigger width) re-render the model
async function modelFrames() {
  const m = st.px.m3, size = Math.max(128, Math.min(1024, st.px.P.width * 4)), key = JSON.stringify([st.px.model.file, m, size]);
  if (key !== st.px.framesKey) {
    const X = await px3d(), clips = m.clip === -2 ? st.px.model.info.clips.map((n, i) => i) : [m.clip], all = [], tags = [];
    for (const ci of clips) {
      const fr = await X.render({ size, directions: m.directions, camera: m.camera, light: m.light, toon: m.toon, clip: ci, frames: ci >= 0 ? m.frames : 1 });
      const cname = ci >= 0 ? slug(st.px.model.info.clips[ci]) || "clip" + ci : "turntable";
      if (ci >= 0) { const per = m.frames; for (let d = 0; d < fr.length / per; d++) tags.push({ name: cname + (fr.length > per ? "_" + fr[d * per].name.slice(0, 6) : ""), from: all.length + d * per, to: all.length + d * per + per - 1 }); }
      else tags.push({ name: "turntable", from: all.length, to: all.length + fr.length - 1 });
      fr.forEach((f) => { f.name = (clips.length > 1 ? cname + "_" : "") + f.name; all.push(f); });
    }
    st.px.frames = all; st.px.tags = tags;
    st.px.framesKey = key;
  }
  return st.px.frames;
}
// 2.0: a video or animated GIF becomes the frames of a pixel animation
async function openClip(file) {
  const o = st.px.clipOpt || { fps: 8, max: 32, start: 0 }, name = path.basename(file).replace(/\.[^.]+$/, "");
  status("Reading " + path.basename(file) + "...", "busy");
  try {
    const bytes = new Uint8Array(await ipcRenderer.invoke("fs:read", file)), frames = [];
    const grab = (src, w, h) => { const k = Math.min(1, 512 / Math.max(w, h)), W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k)); const c = new OffscreenCanvas(W, H), g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(src, 0, 0, W, H); return { w: W, h: H, c: 4, data: new Uint8Array(g.getImageData(0, 0, W, H).data.buffer) }; };
    let fps = o.fps;
    if (/\.gif$/i.test(file)) {
      const dec = new ImageDecoder({ data: bytes, type: "image/gif" }); await dec.tracks.ready;
      const n = dec.tracks.selectedTrack.frameCount; let t = 0, next = o.start * 1e6;
      for (let i = 0; i < n && frames.length < o.max; i++) {
        const { image } = await dec.decode({ frameIndex: i }); const d = image.duration || 100000;
        if (t + d > next) { frames.push(grab(image, image.displayWidth, image.displayHeight)); next += 1e6 / fps; }
        t += d; image.close();
      }
      dec.close();
    } else {
      const v = document.createElement("video"); v.muted = true; v.src = URL.createObjectURL(new Blob([bytes]));
      await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error("this video can't be played here")); });
      for (let t = o.start; t < v.duration && frames.length < o.max; t += 1 / fps) {
        await new Promise((ok) => { v.onseeked = ok; v.currentTime = t; });
        frames.push(grab(v, v.videoWidth, v.videoHeight));
      }
      URL.revokeObjectURL(v.src);
    }
    if (!frames.length) throw new Error("no frames found");
    frames.forEach((f, i) => (f.name = "f" + String(i).padStart(3, "0")));
    st.px.clip = { file, name, frames, fps, info: name + ": " + frames.length + " frames at " + fps + " fps (" + frames[0].w + " x " + frames[0].h + " before pixelating)" };
    $("drop").classList.add("hidden");
    if (st.mode !== "pixel") setMode("pixel");
    pixelSource("clip");
  } catch (e) { console.error(e); status("Could not read " + path.basename(file) + ": " + e.message, "err"); }
}
async function pixelBuild(src) {
  if (st.px.source === "model" && st.px.model) {
    const frames = Pixel.trimFrames(await modelFrames(), 2), P = Object.assign({}, st.px.P, { removeBg: false }), pal = Pixel.sharedPalette(frames, P);
    const res = frames.map((f) => Pixel.pixelate(f, P, pal)), perDir = st.px.m3.clip >= 0 ? st.px.m3.frames : st.px.m3.directions;
    const sh = Pixel.sheet(res, perDir, frames.map((f) => f.name), slug(st.px.model.name) + "-sheet.png");
    return { img: sh.img, json: sh.json, palette: res[0].palette, frames: res, model: true, name: st.px.model.name, anim: { fps: Math.max(1, Math.round(st.px.m3.frames * 1.5)), tags: st.px.tags || [] } };
  }
  if (st.px.source === "clip" && st.px.clip) {
    const c = st.px.clip, P = st.px.P, res = Pixel.pixelateFrames(c.frames, P, Pixel.sharedPalette(c.frames, P));
    const sh = Pixel.sheet(res, Math.min(8, res.length), c.frames.map((f) => f.name), slug(c.name) + "-sheet.png");
    return { img: sh.img, json: sh.json, palette: res[0].palette, frames: res, model: true, name: c.name, anim: { fps: c.fps, tags: [{ name: slug(c.name) || "clip", from: 0, to: res.length - 1 }] } };
  }
  const r = Pixel.pixelate(src || st.img.prev, st.px.P);
  return { img: r, palette: r.palette, used: r.used, model: false };
}
async function renderPixel() {
  const r = await pixelBuild();
  st.px.result = r; st.last = null;
  drawPixelResult();
  showSwatches(r.used || r.palette);
}
function pixelZoom(img) {
  const stage = $("stage"), k = Math.floor(Math.min((stage.clientWidth - 40) / img.w, (stage.clientHeight - 40) / img.h));
  return Math.max(1, Math.min(32, k || 1));
}
function drawPixelResult() {
  const r = st.px.result; if (!r) return;
  const img = r.img, k = pixelZoom(img), cv = $("view");
  cv.width = img.w * k; cv.height = img.h * k; cv.style.width = cv.width + "px"; cv.style.height = cv.height + "px";
  const g = cv.getContext("2d"), small = new OffscreenCanvas(img.w, img.h);
  small.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(img.data), img.w, img.h), 0, 0);
  g.imageSmoothingEnabled = false; g.clearRect(0, 0, cv.width, cv.height); g.drawImage(small, 0, 0, cv.width, cv.height);
  if (st.px.grid && k >= 6) {
    g.strokeStyle = "rgba(255,255,255,0.10)"; g.lineWidth = 1; g.beginPath();
    for (let x = 0; x <= img.w; x++) { g.moveTo(x * k + 0.5, 0); g.lineTo(x * k + 0.5, cv.height); }
    for (let y = 0; y <= img.h; y++) { g.moveTo(0, y * k + 0.5); g.lineTo(cv.width, y * k + 0.5); }
    g.stroke();
  }
  if (r.model && r.json) {   // frame borders on sprite sheets
    g.strokeStyle = "rgba(255,92,138,0.55)"; g.lineWidth = 1;
    for (const f of Object.values(r.json.frames)) g.strokeRect(f.frame.x * k + 0.5, f.frame.y * k + 0.5, f.frame.w * k - 1, f.frame.h * k - 1);
  }
}
function pixelOriginal() {
  if (st.px.source === "model" && st.px.frames) { const f = st.px.frames[0], cv = $("view"); cv.width = f.w; cv.height = f.h; cv.style.width = cv.style.height = ""; cv.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(f.data), f.w, f.h), 0, 0); return; }
  if (!st.img) return;
  const s = st.img.prev, cv = $("view"); cv.width = s.w; cv.height = s.h; cv.style.width = cv.style.height = "";
  cv.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(s.data), s.w, s.h), 0, 0);
}
function showSwatches(cols) {
  const box = $("pxSwatches"); box.innerHTML = "";
  for (const c of cols || []) { const i = document.createElement("i"); i.style.background = Pixel.toHex(c); i.title = Pixel.toHex(c); box.appendChild(i); }
}
function pixelNote() {
  const r = st.px.result; if (!r) return "Pixel Lab";
  const n = (r.used || r.palette).length;
  return "Pixel Lab - " + (Pixel.LOOKS[st.px.look] || { name: "Custom" }).name + ", " + (r.model ? r.frames.length + " frame(s), sheet " : "") + r.img.w + " x " + r.img.h + " px, " + n + " colour(s)";
}
async function loadPalette() {
  const f = await ipcRenderer.invoke("dlg:open", { title: "Load palette (.gpl, .hex, .pal, .txt or a PNG strip)", filters: [{ name: "Palette", extensions: ["gpl", "hex", "pal", "txt", "png"] }] });
  if (!f) return;
  try {
    const bytes = await ipcRenderer.invoke("fs:read", f[0]), name = path.basename(f[0]).replace(/\.[^.]+$/, "");
    const colors = /\.png$/i.test(f[0]) ? Pixel.paletteFromImage(await decode(bytes)) : Pixel.parsePalette(new TextDecoder().decode(bytes));
    if (!colors.length) return status("No colours found in " + path.basename(f[0]), "err");
    st.px.loaded = { name, colors }; st.px.P.palette = "custom"; st.px.P.colors = colors; st.px.P.match = "colour";
    buildPixelSettings(); schedule(); status("Loaded palette " + name + " (" + colors.length + " colours)", "ok");
  } catch (e) { status("Could not load palette: " + e.message, "err"); }
}
async function savePalette() {
  const r = st.px.result; if (!r) return status("Nothing to export yet.", "err");
  const file = await ipcRenderer.invoke("dlg:save", { title: "Export palette", name: "pixel-lab-palette.gpl", filters: [{ name: "GIMP / Aseprite palette", extensions: ["gpl"] }, { name: "Hex list (Lospec)", extensions: ["hex"] }, { name: "JASC palette", extensions: ["pal"] }, { name: "Swatch PNG", extensions: ["png"] }] });
  if (!file) return;
  await writePalette(file, r.used || r.palette);
  status("Saved " + path.basename(file), "ok");
}
async function writePalette(file, cols) {
  const ext = path.extname(file).slice(1).toLowerCase();
  if (ext === "png") { const sw = Pixel.swatch(cols, 16); return ipcRenderer.invoke("fs:write", file, Print.png(sw.data, sw.w, sw.h, 4)); }
  return ipcRenderer.invoke("fs:write", file, Pixel.paletteFile(cols, ext === "pal" ? "pal" : ext === "gpl" ? "gpl" : "hex", path.basename(file, path.extname(file))));
}
// Export: the art at the export scale (sprite sheet + JSON for 3D). Export pack: a folder with 1x, scaled, palette files
// and (3D) every frame on its own.
async function pixelExport(pack, givenDir) {
  if (!st.px.result) return status(st.px.source === "model" ? "Open a 3D model first." : "Open an image first.", "err");
  await whenIdle();
  const r = st.px.result, k = st.px.P.exportScale, base = slug(r.model ? r.name : st.img.name) || "pixel";
  const png = pxPNG;
  try {
    if (!pack) {
      const file = givenDir ? path.join(givenDir, base + (r.model ? "-sheet" : "-pixel") + "-x" + k + ".png") : await ipcRenderer.invoke("dlg:save", { title: "Export pixel art", name: base + (r.model ? "-sheet" : "-pixel") + "-x" + k + ".png" });
      if (!file) return;
      await ipcRenderer.invoke("fs:write", file, png(r.img, k));
      if (r.model) { const j = JSON.parse(JSON.stringify(r.json)); scaleJson(j, k, path.basename(file)); await ipcRenderer.invoke("fs:write", file.replace(/\.png$/i, ".json"), JSON.stringify(j, null, 2)); }
      if (r.anim && r.frames.length > 1) await ipcRenderer.invoke("fs:write", file.replace(/\.png$/i, ".gif"), animGif(r, k));
      status("Saved " + path.basename(file) + (r.model ? " + .json" : "") + (r.anim && r.frames.length > 1 ? " + .gif" : ""), "ok"); if (!givenDir) ipcRenderer.invoke("shell:show", file);
      return file;
    }
    const dir = givenDir || await ipcRenderer.invoke("dlg:dir", { title: "Choose a folder for the pixel pack" });
    if (!dir) return;
    const out = path.join(dir, base + " pixel pack"), files = [];
    const put = async (name, data) => { await ipcRenderer.invoke("fs:write", path.join(out, name), data); files.push(name); };
    const stem = r.model ? base + "-sheet" : base;
    await put(stem + "-x1.png", png(r.img, 1));
    if (k > 1) await put(stem + "-x" + k + ".png", png(r.img, k));
    if (r.model) {
      for (const s of k > 1 ? [1, k] : [1]) { const j = JSON.parse(JSON.stringify(r.json)); scaleJson(j, s, stem + "-x" + s + ".png"); await put(stem + "-x" + s + ".json", JSON.stringify(j, null, 2)); }
      const names = Object.keys(r.json.frames);
      for (let i = 0; i < r.frames.length; i++) await put("frames/" + names[i] + ".png", png(r.frames[i], k));
      if (r.anim) {   // 2.0: Aseprite JSON with tags, Godot 4 SpriteFrames, animated GIF
        await put(stem + "-x" + k + "-aseprite.json", JSON.stringify(Object.assign(Pixel.asepriteJson(r.json, r.anim.tags, r.anim.fps, k), {}), (key, v) => (key === "image" ? stem + "-x" + k + ".png" : v), 1));
        await put(stem + "-x" + k + ".tres", Pixel.godotTres(r.json, r.anim.tags, r.anim.fps, stem + "-x" + k + ".png", k));
        if (r.frames.length > 1) await put(base + "-x" + k + ".gif", animGif(r, k));
      }
    }
    const cols = r.used || r.palette;
    for (const ext of ["gpl", "hex", "pal"]) await put("palette." + ext, Pixel.paletteFile(cols, ext, base));
    const sw = Pixel.swatch(cols, 16); await put("palette.png", Print.png(sw.data, sw.w, sw.h, 4));
    status("Saved " + files.length + " file(s) to " + out, "ok"); if (!givenDir) ipcRenderer.invoke("shell:show", path.join(out, stem + "-x1.png"));
    return files;
  } catch (e) { console.error(e); status("Export failed: " + e.message, "err"); }
}
// frames of one animation share a palette; GIF scale is capped so big exports stay small
function animGif(r, k) {
  const s = Math.max(1, Math.min(k, Math.floor(1024 / Math.max(r.frames[0].w, r.frames[0].h))));
  let mark = null;
  if (pixelMarking()) {   // trial mark in the palette's own darkest / lightest colours, so the GIF keeps its palette
    const l = (c) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
    let dark = 0, light = 0; r.palette.forEach((c, i) => { if (l(c) < l(r.palette[dark])) dark = i; if (l(c) > l(r.palette[light])) light = i; });
    mark = (px, w, h) => LicUI.markIndex(px, w, h, dark, light);
  }
  return Pixel.gif(r.frames, r.palette, Math.round(1000 / r.anim.fps), s, mark);
}
// ---------- Lab licence (2.0): Lab Studio opens with a Pixel Lab or a Proof Lab key; Pixel exports past the trial are marked ----------
const LicUI = require(path.join(SRC, "licence", "licence-ui.js"));
const LIC = LicUI.mount({ app: "pixel", also: ["proof"], parent: document.querySelector(".file-actions"), accent: "#ff5c8a" });
function pixelMarking() { const s = LIC.state(); return LIC.marking() || (s.licensed && s.apps.indexOf("pixel") < 0); }
function pxPNG(img, s) { const u = Pixel.upscale(img, s), d = new Uint8ClampedArray(u.data); if (pixelMarking()) LicUI.markRGBA(d, u.w, u.h); return Print.png(d, u.w, u.h, 4); }
function scaleJson(j, s, image) {
  for (const f of Object.values(j.frames)) { for (const o of [f.frame, f.spriteSourceSize, f.sourceSize]) for (const key of Object.keys(o)) o[key] *= s; }
  j.meta.size.w *= s; j.meta.size.h *= s; j.meta.image = image;
}

// ---------- mode ----------
function setMode(m) {
  st.mode = m;
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.mode === m));
  $("effectsPanel").hidden = m !== "effects"; $("printPanel").hidden = m !== "print"; $("pixelPanel").hidden = m !== "pixel"; $("proofPanel").hidden = m !== "proof";
  ["openBtn", "exportBtn"].forEach((id) => { $(id).disabled = m === "proof"; });
  $("exportBtn").textContent = m === "print" ? (st.print.on === "dtf" ? "Export film" : "Export plates") : "Export";
  $("layersBtn").textContent = m === "pixel" ? "Export pack" : "Export layers";
  $("layersBtn").disabled = m === "print" || m === "proof";
  $("plates").hidden = true;
  $("view").classList.toggle("pixel", m === "pixel");
  if (m !== "pixel") $("view").style.width = $("view").style.height = "";
  document.documentElement.style.setProperty("--tool", m === "print" ? "#ff9f1c" : m === "pixel" ? PX_GLOW : m === "proof" ? "#ff7eb6" : Tools.tool(st.tool).glow);
  if (m === "proof") { $("drop").classList.add("hidden"); if (!st.proofShown) { const cv = $("view"); cv.width = 1; cv.height = 1; } }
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
  const r = await runPrint(work, J, (i, n, name) => status("Screening " + name + " (" + (i + 1) + "/" + n + ")...", "busy"));
  const files = [], write = (file, data) => ipcRenderer.invoke("fs:write", path.join(dir, file), data);
  if (J.on === "dtf") {   // same size, no margins or marks: a RIP lines the two files up by their corners
    const m = r.plates[0].mask, g = new Uint8Array(m.length); for (let p = 0; p < m.length; p++) g[p] = 255 - m[p];
    await write("dtf-artwork.png", Print.png(r.colour, work.w, work.h, 4, J.dpi)); await tick();
    await write("dtf-white.png", Print.png(g, work.w, work.h, 1, J.dpi)); files.push("dtf-artwork.png", "dtf-white.png");
  } else for (let i = 0; i < r.plates.length; i++) {
    const k = r.plates[i], file = String(i + 1).padStart(2, "0") + "-" + slug(k.name) + ".png";
    const sh = Print.sheet(k.mask, work.w, work.h, { dpi: J.dpi, label: (i + 1) + " " + k.name + "  " + k.angle + " DEG" });
    await ipcRenderer.invoke("fs:write", path.join(dir, file), Print.png(sh.grey, sh.w, sh.h, 1, J.dpi));
    files.push(file); k.file = file; await tick();
  }
  await ipcRenderer.invoke("fs:write", path.join(dir, "proof.png"), Print.png(r.proofRGB, work.w, work.h, 3, J.dpi));
  await ipcRenderer.invoke("fs:write", path.join(dir, "print-notes.txt"), J.on ? Garment.notes({ w: work.w, h: work.h, job: J, plates: r.plates, warnings: r.warnings }) : Print.notes({ w: work.w, h: work.h, dpi: J.dpi, paper: J.paper, screen: J.screen, lpi: J.lpi, inks: r.plates, warnings: r.warnings, base }));
  return files;
}
async function doExport() {
  if (st.mode === "proof") return;
  if (st.mode === "pixel") return pixelExport(false);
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
      status("Saved " + files.length + " print file(s), proof and notes to " + out, "ok"); ipcRenderer.invoke("shell:show", path.join(out, "proof.png"));
    }
  } catch (e) { console.error(e); status("Export failed: " + e.message, "err"); }
}
async function doExportLayers() {
  if (st.mode === "pixel") return pixelExport(true);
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
  else if (st.mode === "pixel") { const r = Pixel.pixelate(Raster.fit(src, PREVIEW_MAX), st.px.P); await ipcRenderer.invoke("fs:write", path.join(outDir, base + "-pixel-x" + st.px.P.exportScale + ".png"), pxPNG(r, st.px.P.exportScale)); }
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
    const f = await ipcRenderer.invoke("dlg:open", st.mode === "pixel" ? { title: "Open image or 3D model", filters: [{ name: "Images, 3D models and clips", extensions: ["png", "jpg", "jpeg", "webp", "glb", "gltf", "gif", "mp4", "m4v", "mov", "webm"] }] } : {});
    if (f) openAny(f[0]);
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
    const f = e.dataTransfer.files[0]; if (f) openAny(require("electron").webUtils ? require("electron").webUtils.getPathForFile(f) : f.path);
  });
  let rz = null; window.addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => { if (st.mode === "pixel") drawPixelResult(); }, 120); });
  window.addEventListener("keydown", (e) => {
    if (!(e.metaKey || e.ctrlKey)) return;
    if (e.key === "o") { e.preventDefault(); $("openBtn").click(); }
    if (e.key === "e") { e.preventDefault(); doExport(); }
  });
}

const Proof = createProofMode({ status, drawSnapshot(bm) { st.proofShown = true; const cv = $("view"); cv.width = bm.width; cv.height = bm.height; cv.getContext("2d").drawImage(bm, 0, 0); } });
wire(); buildPrintPanel(); buildPixelPanel(); selectTool("dithers-brew"); Proof.init();
status("Open or drop an image to start.", "");

// Proof mode check: record two saves in a watch folder, finish, save the .proof + card, verify (LS_MODE=proof LS_WATCH=<dir>)
async function proofSelftest(o) {
  const fs = require("fs"), dir = o.watchDir, img = o.image;
  setMode("proof"); $("proofTitle").value = "Self-test piece";
  await Proof.start(dir);
  for (let i = 1; i <= 2; i++) { fs.copyFileSync(img, path.join(dir, "piece.png")); fs.writeFileSync(path.join(dir, "piece.kra"), "krita " + i); await new Promise((r) => setTimeout(r, 1800)); }
  const res = await Proof.finish(img, path.join(dir, "piece.proof"));
  const card = await Proof.saveCard(path.join(dir, "piece-process-card.png"));
  const replay = await Proof.saveReplay(path.join(dir, "piece-replay.webm"));
  const rsize = replay && fs.existsSync(replay) ? fs.statSync(replay).size : 0;
  return "ok proof " + (res && res.ok) + " steps=" + (res && res.stats.steps) + " snaps=" + (res && res.stats.snapshots) + " card=" + !!card + " replay=" + rsize + " " + $("status").textContent;
}

// headless check used by main.js (LS_SELFTEST)
window.__ls = {
  st, Proof,
  async selftest(o) {
    if (o.mode === "proof") return proofSelftest(o);
    if (o.image) await openImage(o.image); else setImage(Tools.demoImage(1200, 800), "demo");
    if (o.tool) { const t = Tools.TOOLS.find((x) => x.id === o.tool || x.name.toLowerCase().startsWith(o.tool.toLowerCase())); if (t) selectTool(t.id); }
    if (o.look) { const l = Tools.looks(st.tool).find((x) => x.name.toLowerCase().includes(o.look.toLowerCase())); if (l) { st.look = l.i; $("look").value = l.i; st.P = Tools.settingsFor(st.tool, l.i); buildSettings(); schedule(); } }
    if (o.mode === "pixel") {
      setMode("pixel");
      if (o.look) { const i = Pixel.LOOKS.findIndex((l) => l.name.toLowerCase().includes(o.look.toLowerCase())); if (i >= 0) pixelLook(i); }
      if (o.model) { if (o.m3) Object.assign(st.px.m3, JSON.parse(o.m3)); await openModel(o.model); if (o.m3 && JSON.parse(o.m3).clip != null) { st.px.m3.clip = JSON.parse(o.m3).clip; schedule(); } }
      if (o.clip) await openClip(o.clip);
      await tick(); await whenIdle();
      if (o.exportDir) { const files = await pixelExport(true, o.exportDir); await pixelExport(false, o.exportDir); return "ok pixel export licence=" + LIC.state().status + " mark=" + pixelMarking() + " " + (files || []).length + " " + $("status").textContent; }
      if (o.batchDir) { const n = await doBatch(o.batchDir); return "ok batch " + n + " " + $("status").textContent; }
      return "ok pixel " + $("status").textContent;
    }
    if (o.mode === "print" || o.mode === "plates") {
      setMode("print");
      if (o.print) {   // LS_PRINT='{"on":"shirt","garment":"Navy","inks":["Yellow"],"choke":1,"widthIn":6}'
        const q = JSON.parse(o.print); if (q.on) document.querySelector('[data-on="' + q.on + '"]').click();
        if (q.garment) { $("garment").value = Garment.GARMENTS.findIndex((g) => g.name === q.garment); $("garment").onchange(); }
        if (q.inks) setInks(q.inks);
        for (const id of ["screen", "lpi", "dpi", "widthIn", "knock", "baseDensity", "choke", "trap"]) if (q[id] != null) { $(id).value = q[id]; ($(id).oninput || $(id).onchange)(); }
      }
      if (o.mode === "plates") document.querySelector('[data-view="plates"]').click(); }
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
