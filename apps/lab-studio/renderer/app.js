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
const Stack = require(path.join(SRC, "stack.js")), Tone = require(path.join(SRC, "tone.js"));
const StateUI = require(path.join(SRC, "state", "state-ui.js"));
const { state: plusState, createPlus } = require(path.join(__dirname, "fxplus.js")), { dial } = require(path.join(__dirname, "dials.js"));
const { createLink, itemOf } = require(path.join(__dirname, "link.js"));
const { createProofMode } = require(path.join(__dirname, "proof.js"));
const Files = require(path.join(SRC, "files.js")), { decodeFile } = require(path.join(__dirname, "decode.js")), Render = require(path.join(__dirname, "render.js"));
const { createSession } = require(path.join(__dirname, "session.js")), { createDepth } = require(path.join(__dirname, "depth.js"));

const $ = (id) => document.getElementById(id);
const PREVIEW_MAX = 1100, PROOF_MAX = 3000, FULL_MAX = 10000, OUT_DIR = "Lab Studio";

const st = {
  mode: "effects", lastMode: "effects", img: null, fx: [Stack.step("dithers-brew", 0)], cur: 0, fxCache: [], openCards: new Set(),   // fx = the effect stack, cur = the step being edited
  print: { inks: [], paper: Riso.PAPERS[1], screen: "round", lpi: 45, dpi: 600, widthIn: 0, view: "proof",
    on: "paper", garment: Garment.GARMENTS[0], base: { density: 100, angle: null }, choke: 0.5, trap: 0.3, knock: 28 },
  px: { look: 0, P: Pixel.settings(0), source: "image", grid: true, result: null, sheet: null, loaded: null,
    model: null, m3: { directions: 8, camera: "three-quarter", light: 45, toon: 3, clip: -1, frames: 6 }, frames: null, framesKey: "" },
  watchDir: null, last: null
};
Object.assign(st, plusState());   // tone, motion, clip, view and export settings of Effects mode
const PX_GLOW = "#ff5c8a";
const cur = () => st.fx[st.cur];
let hist = null, looks = null, plus = null, session = null;   // undo history and My looks, made at the end of this file

// ---------- status ----------
const depth = createDepth({ ipcRenderer, status: (...a) => status(...a) });
function status(msg, kind) { $("status").textContent = $("status").title = msg; $("led").className = "led" + (kind ? " " + kind : ""); }
const tick = () => new Promise((r) => setTimeout(r, 0));

// ---------- image in ----------
async function decode(file, bytes) { return Raster.fit(await decodeFile(file, bytes), FULL_MAX); }
async function openImage(file) {
  status("Opening " + path.basename(file) + "...", "busy");
  try {
    setImage(await decode(file), Files.stem(file), file);
  } catch (e) { status("Could not open " + path.basename(file) + ": " + e.message, "err"); }
}
function openAny(file) {
  if (st.mode === "proof") setMode(st.lastMode);   // a picture is worked on in the other tabs
  return /\.(glb|gltf)$/i.test(file) ? openModel(file) : /\.(mp4|m4v|mov|webm)$/i.test(file) || (/\.gif$/i.test(file) && (st.mode === "pixel" || st.mode === "effects")) ? (st.mode === "effects" ? plus.openClip(file) : openClip(file)) : openImage(file);
}
function setImage(full, name, file, clip) {
  if (hist) hist.commit();
  st.img = { full, name, file, lab: itemOf(file), prev: Raster.fit(full, st.view.quality), clear: !clip && Raster.clear(full) };   // lab: the item it came in, when another Lab sent it
  if (plus) plus.opened(clip);
  if (session) session.opened(file);
  // print size starts at the picture's size at 300 PPI (rounded to 1/4 in), so plates are a sensible size
  st.print.widthIn = Math.max(1, Math.round(full.w / 300 * 4) / 4); $("widthIn").value = st.print.widthIn;
  if (hist) hist.absorb();   // the new picture's print size is not a change to undo
  $("drop").classList.add("hidden");
  if (st.mode === "pixel" && st.px.source !== "image") return pixelSource("image");
  schedule();
}

// ---------- drawing ----------
// cut: an image whose transparency the result keeps, or nothing
function draw(rgb, w, h, cut) {
  const cv = $("view"); cv.width = w; cv.height = h; cv.classList.toggle("clear", !!cut);
  cv.getContext("2d").putImageData(new ImageData(cut ? Raster.cutOut(rgb, cut) : Raster.rgbToRgba(rgb, w, h), w, h), 0, 0);
}
function drawOriginal() {
  if (st.mode === "pixel") return pixelOriginal();
  if (!st.img) return;
  const s = st.img.prev, cv = $("view"); cv.width = s.w; cv.height = s.h;
  cv.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(s.data), s.w, s.h), 0, 0);
}

// ---------- render loop (never overlaps; re-runs once if something changed mid-render) ----------
let running = false, dirty = false, idle = [];
function schedule(same) { if (hist) hist.touch(); if (session) session.touch(); if (plus && same !== "position") plus.changed(); dirty = true; if (!running) loop(); }
async function loop() {
  running = true;
  while (dirty) {
    dirty = false;
    if (st.mode === "proof") break;   // nothing to render there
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
  return st.mode === "effects" ? fxName() + " (" + f.w + " x " + f.h + ")" + depth.note(st.fx) : "Print Lab - " + (st.print.on === "dtf" ? "DTF film, " : (st.print.on === "shirt" ? st.print.garment.name + " shirt, " : "") + st.print.inks.length + " ink(s), ") + printSize().w + " x " + printSize().h + " px at " + st.print.dpi + " DPI";
}

// ---------- Effects mode ----------
function fxName() {
  const live = st.fx.filter((s) => s.on);
  if (!live.length) return "Original (every effect is off)";
  return live.length === 1 ? Tools.tool(live[0].tool).name + " - " + Stack.lookName(live[0]) : live.map((s) => Tools.tool(s.tool).name.replace(" Lab", "")).join(" > ");
}
function fxSlug() { const live = st.fx.filter((s) => s.on); return live.length === 1 ? slug(Tools.tool(live[0].tool).name) : live.length ? "stack" : "original"; }
async function renderEffects() {
  await plus.frameIn();
  const { prev, full } = st.img, steps = plus.steps(st.pos); await depth.give(prev, steps, plus.origin(st.pos, "view"));
  const r = await Stack.render(steps, prev, full, Object.assign({ cache: st.fxCache }, plus.options()));
  st.last = { rgb: r.rgb };
  plus.paint(r.rgb, prev);
}
// full size, in the background thread
async function renderFull(src, layers) {
  const steps = plus.steps(st.pos); await depth.give(src, steps, st.img && src === st.img.full ? plus.origin(st.pos, "view") : { of: src });
  return Render.render({ steps, src, full: src, layers, tone: plus.options().tone }, onStep);
}
function onStep(i, n, tool) { status("Rendering full size: " + (n > 1 ? "effect " + (i + 1) + "/" + n + ", " : "") + Tools.tool(tool).name + "...", "busy"); }
// the stack list: top row works first, each row works on the result above it
function buildStack() {
  const box = $("stack"); box.innerHTML = "";
  st.fx.forEach((s, i) => {
    const t = Tools.tool(s.tool), row = document.createElement("div"); row.className = "step" + (i === st.cur ? " sel" : "") + (s.on ? "" : " off"); row.style.setProperty("--glow", t.glow);
    const on = document.createElement("label"); on.className = "dot"; on.title = "Turn this effect on or off";
    const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = s.on; cb.setAttribute("aria-label", t.name + " on"); cb.onchange = () => { s.on = cb.checked; buildStack(); schedule(); };
    on.append(cb, document.createElement("i"));
    const pick = document.createElement("button"); pick.className = "pick"; pick.title = "Edit this effect";
    pick.innerHTML = "<b></b><span></span>"; pick.querySelector("b").textContent = (i + 1) + ". " + t.name.replace(" Lab", ""); pick.querySelector("span").textContent = Stack.lookName(s);
    pick.onclick = () => { st.cur = i; showStep(); if (hist) hist.touch(); };
    const small = (txt, title, off, fn) => { const b = document.createElement("button"); b.className = "mini"; b.textContent = txt; b.title = title; b.setAttribute("aria-label", title); b.disabled = off; b.onclick = fn; return b; };
    row.append(on, pick, small("\u2191", "Move up (works earlier)", i === 0, () => moveStep(i, -1)), small("\u2193", "Move down (works later)", i === st.fx.length - 1, () => moveStep(i, 1)),
      small("\u00d7", "Remove this effect", st.fx.length === 1, () => { st.fx.splice(i, 1); if (st.cur > i || st.cur >= st.fx.length) st.cur--; showStep(); schedule(); }));
    box.appendChild(row);
  });
  $("addStep").disabled = $("dupStep").disabled = st.fx.length >= Stack.MAX; $("stackCount").textContent = st.fx.length + " / " + Stack.MAX;
}
function moveStep(i, d) {
  const sel = cur(); [st.fx[i], st.fx[i + d]] = [st.fx[i + d], st.fx[i]];
  st.cur = st.fx.indexOf(sel); buildStack(); schedule();
}
function addStep(s) { if (st.fx.length >= Stack.MAX) return; st.fx.splice(st.cur + 1, 0, s); st.cur++; showStep(); schedule(); }
function buildTools() {
  const box = $("tools"); box.innerHTML = "";
  for (const t of Tools.TOOLS) {
    const b = document.createElement("button");
    b.style.setProperty("--glow", t.glow); b.title = t.blurb;
    b.innerHTML = '<span class="n"></span><span class="c"></span>';
    b.querySelector(".n").textContent = t.name.replace(" Lab", ""); b.querySelector(".c").textContent = t.code;
    b.className = t.id === cur().tool ? "on" : "";
    b.onclick = () => selectTool(t.id);
    box.appendChild(b);
  }
}
// everything in the side panel that belongs to the selected step
function showStep() {
  const s = cur();
  if (st.mode === "effects") document.documentElement.style.setProperty("--tool", Tools.tool(s.tool).glow);
  buildStack(); buildTools(); buildLooks(); buildSettings(); buildMix(); $("blend").value = s.blend.mode;
  if (plus) { plus.buildMask(); plus.buildTime(); }
}
function buildMix() {
  const s = cur(), box = $("mixRow"); box.innerHTML = "";
  box.append(dial({ label: "Mix", help: "How strong this effect is. 0 = not at all.", min: 0, max: 100, step: 1, def: 100, get: () => s.blend.opacity, set: (v) => { s.blend.opacity = v; schedule(); }, anim: plus && plus.animOf(s, "@mix") }));
  box.querySelector("input[type=range]").id = "mix";
}
// a tool or look picked for the selected step; its on/off, blend, mix and mask stay
function selectTool(id, look) { const s = cur(); st.fx[st.cur] = Object.assign(Stack.step(id, look), { on: s.on, blend: s.blend }, s.mask && { mask: s.mask }, s.anim && { anim: Stack.ownAnim(s) }); showStep(); schedule(); }
function buildLooks() {
  const sel = $("look"), s = cur(); sel.innerHTML = "";
  if (s.look < 0) sel.appendChild(new Option(Stack.lookName(s), -1));
  let grp = null, cat = null;
  for (const l of Tools.looks(s.tool)) {
    if (l.cat !== cat) { cat = l.cat; grp = document.createElement("optgroup"); grp.label = cat; sel.appendChild(grp); }
    const o = document.createElement("option"); o.value = l.i; o.textContent = l.name; grp.appendChild(o);
  }
  sel.value = s.look;
}
function buildSettings() {
  const box = $("settings"); box.innerHTML = "";
  Schema.build(cur().tool, cur().P).forEach((g, gi) => {
    const d = document.createElement("details"), id = cur().tool + ":" + g.group; d.className = "card";
    d.open = st.openCards.has(id) || (gi === 0 && !st.openCards.has(id + ":shut"));   // cards stay as you left them, also after an undo
    d.ontoggle = () => { st.openCards[d.open ? "add" : "delete"](id); st.openCards[d.open ? "delete" : "add"](id + ":shut"); };
    const s = document.createElement("summary"); s.textContent = g.group; d.appendChild(s);
    for (const it of g.items) d.appendChild(control(it));
    box.appendChild(d);
  });
}
// one setting of the selected tool: exact values, double-click to reset to the look, ~ to move it over time
function control(it) {
  const s = cur(), start = Schema.get(s.base || Tools.settingsFor(s.tool, s.look), it.path);
  return dial(Object.assign({}, it, {
    help: it.label + (it.kind === "number" ? ", from " + it.min + " to " + it.max + "." : "."), def: start == null ? undefined : start,
    get: () => Schema.get(s.P, it.path), set: (v) => { Schema.set(s.P, it.path, v); schedule(); if (it.kind === "choice" || it.kind === "bool") refit(it.label); }, anim: plus && plus.animOf(s, it.path.join("."))
  }));
}
// tools that hide the settings their chosen style ignores (state.js shows): show the right ones after a pick
function refit(label) {
  if (!Tools.load(cur().tool).state.shows) return;
  buildSettings();
  const same = Array.from($("settings").querySelectorAll("[aria-label]")).find((e) => e.getAttribute("aria-label") === label); if (same) same.focus();
}

// ---------- Print mode ----------
function printSize(img) {
  const f = img || st.img.full, w = st.print.widthIn > 0 ? Math.round(st.print.widthIn * st.print.dpi) : f.w;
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
// A dot needs about 5 screen pixels: with fewer, the inks' dots clash into blotches that the exported plates do not have.
function proofSize(size) {
  const dots = Print.DOT_SCREENS.includes(st.print.screen) ? 5 * st.print.lpi * Math.max(size.w, size.h) / st.print.dpi : 0;
  return Math.min(PROOF_MAX, Math.max(PREVIEW_MAX, Math.round(dots)));
}
async function renderPrint() {
  const size = printSize(), sharp = proofSize(size);
  await renderProof(st.img.prev, size, PREVIEW_MAX);
  if (sharp <= PREVIEW_MAX) return;
  status("Sharpening the proof...", "busy"); await new Promise((r) => setTimeout(r, 200));   // a dial still turning only needs the quick one
  if (!dirty) await renderProof(st.img.full, size, sharp);
}
async function renderProof(src, size, max) {
  const k = Math.min(1, max / Math.max(size.w, size.h), max === PREVIEW_MAX ? src.w / size.w : 1), prev = Raster.resize(src, Math.max(1, Math.round(size.w * k)), Math.max(1, Math.round(size.h * k)));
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
  if (st.print.on === "shirt" && $("baseDials").childElementCount) buildGarmentDials();   // the default angle follows the number of inks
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
  const set = $("inkSet"); set.innerHTML = ""; set.dataset.sets = String(st.print.on === "shirt");
  inkSets().forEach((s, i) => { const o = document.createElement("option"); o.value = i; o.textContent = s.name + (s.inks.length ? "  (" + s.inks.length + ")" : ""); set.appendChild(o); });
}
function buildGarmentPanel() {
  const p = st.print, sel = $("garment"); sel.innerHTML = "";
  Garment.GARMENTS.forEach((g, i) => { const o = document.createElement("option"); o.value = i; o.textContent = g.name; sel.appendChild(o); });
  const own = document.createElement("option"); own.value = "own"; own.textContent = "Own colour"; sel.appendChild(own);
  sel.onchange = () => { p.garment = sel.value === "own" ? { name: "Own colour", hex: $("garmentHex").value } : Garment.GARMENTS[+sel.value]; $("garmentHex").value = p.garment.hex.toLowerCase(); schedule(); };
  $("garmentHex").oninput = () => { sel.value = "own"; p.garment = { name: "Own colour", hex: $("garmentHex").value }; schedule(); };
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
// the shirt / film dials: drag, type an exact value, or double-click the name to reset
function buildGarmentDials() {
  const p = st.print, start = PRINT_START[p.on] || PRINT_START.shirt;
  const add = (box, label, help, obj, key, min, max, step, def) => $(box).append(dial({ label, help, min, max, step, def, get: () => obj[key], set: (v) => { obj[key] = v; schedule(); } }));
  $("knockDial").innerHTML = $("baseDials").innerHTML = "";
  add("knockDial", "Knock out", "Darks this close to the shirt colour are left as bare shirt.", p, "knock", 0, 100, 1, 28);
  if (p.on === "shirt") {
    add("baseDials", "Strength %", "How much white goes under the inks. 0 = no white plate.", p.base, "density", 0, 150, 1, 100);
    const auto = Garment.BASE_ANGLE[Math.min(4, p.inks.length)];
    $("baseDials").append(dial({ label: "Angle \u00b0", help: "Screen angle of the white plate. It follows the number of inks until you change it.", min: 0, max: 180, step: 1, def: auto, get: () => (p.base.angle == null ? auto : p.base.angle), set: (v) => { p.base.angle = v === auto ? null : v; schedule(); } }));
  }
  add("baseDials", "Choke pt", "Pulls the white in from the edge so it does not peek out. Plain white areas keep their shape.", p, "choke", 0, 3, 0.1, start.choke);
  if (p.on === "shirt") add("baseDials", "Trap pt", "Spreads the lighter ink under a darker neighbour so no white gap shows.", p, "trap", 0, 3, 0.1, 0.3);
}
// puts the shirt / film side of st.print into the panel: which cards show, shirt colour, underbase
function syncGarment() {
  const p = st.print, on = p.on, g = Garment.GARMENTS.findIndex((x) => x.hex === p.garment.hex);
  if ($("inkSet").dataset.sets !== String(on === "shirt")) buildInkSets();
  $("garment").value = g < 0 || p.garment.name === "Own colour" ? "own" : g; $("garmentHex").value = p.garment.hex.toLowerCase();
  buildGarmentDials();
  document.querySelectorAll("[data-on]").forEach((b) => b.classList.toggle("on", b.dataset.on === on));
  $("inkCard").hidden = on === "dtf"; $("paperCard").hidden = on !== "paper"; $("garmentCard").hidden = $("baseCard").hidden = on === "paper";
  $("solidScreen").hidden = $("solidScreen").disabled = on !== "dtf"; $("lpiField").hidden = p.screen === "solid";
  document.querySelector('[data-view="proof"]').textContent = on === "paper" ? "Overprint proof" : "On the shirt";
  document.querySelector('[data-view="plates"]').textContent = on === "dtf" ? "Film files" : "Plates";
  if (st.mode === "print") $("exportBtn").textContent = on === "dtf" ? "Export film" : "Export plates";
}

// puts st.print back into the panel after an undo or a saved look; every Print control needs a line here
function syncPrintPanel() {
  const p = st.print; buildInks();
  $("paper").value = Riso.PAPERS.findIndex((x) => x.name === p.paper.name); $("screen").value = p.screen;
  $("lpi").value = p.lpi; $("lpiOut").textContent = p.lpi; $("dpi").value = p.dpi; $("widthIn").value = p.widthIn; syncGarment();
  document.querySelectorAll("[data-view]").forEach((b) => b.classList.toggle("on", b.dataset.view === p.view));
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
  $("pxOpenModel").hidden = src === "clip"; $("pxOpenClip").hidden = src !== "clip"; $("view").classList.remove("clear");
  if (src === "clip") $("pxModelInfo").textContent = st.px.clip ? st.px.clip.info : "Open a video (MP4, MOV, WebM) or an animated GIF.";
  syncTurntable();
  if (src === "model") $("pxModelInfo").textContent = st.px.model ? st.px.model.infoText || st.px.model.name : "Open a GLB or glTF file.";
  schedule();
}
function syncTurntable() {
  const m = st.px.m3; $("pxDirs").value = m.directions; $("pxCam").value = m.camera; $("pxLight").value = m.light; $("pxLightOut").textContent = m.light;
  $("pxToon").value = m.toon; $("pxToonOut").textContent = m.toon; $("pxClip").value = m.clip; $("pxFrames").value = m.frames; $("pxFramesOut").textContent = m.frames;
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
    if (hist) hist.commit();
    st.px.m3.clip = info.clips.length ? 0 : -1; clip.value = st.px.m3.clip;
    if (hist) hist.absorb();   // the new model's first animation is not a change to undo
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
    const colors = /\.png$/i.test(f[0]) ? Pixel.paletteFromImage(await decode(f[0], bytes)) : Pixel.parsePalette(new TextDecoder().decode(bytes));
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
LIC.button.hidden = !LIC.state().on;   // no licence button while licensing is switched off
window.addEventListener("keydown", (e) => { if (e.key === "Escape") LIC.close(); });
function pixelMarking() { const s = LIC.state(); return LIC.marking() || (s.licensed && s.apps.indexOf("pixel") < 0); }
function pxPNG(img, s) { const u = Pixel.upscale(img, s), d = new Uint8ClampedArray(u.data); if (pixelMarking()) LicUI.markRGBA(d, u.w, u.h); return Print.png(d, u.w, u.h, 4); }
function scaleJson(j, s, image) {
  for (const f of Object.values(j.frames)) { for (const o of [f.frame, f.spriteSourceSize, f.sourceSize]) for (const key of Object.keys(o)) o[key] *= s; }
  j.meta.size.w *= s; j.meta.size.h *= s; j.meta.image = image;
}

// ---------- mode ----------
function setMode(m) {
  st.mode = m; if (m !== "proof") st.lastMode = m;
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.mode === m));
  $("effectsPanel").hidden = m !== "effects"; $("printPanel").hidden = m !== "print"; $("pixelPanel").hidden = m !== "pixel"; $("proofPanel").hidden = m !== "proof";
  ["openBtn", "exportBtn", "batchBtn", "moshBtn"].forEach((id) => { $(id).disabled = m === "proof"; });
  $("exportBtn").textContent = m === "print" ? (st.print.on === "dtf" ? "Export film" : "Export plates") : "Export";
  $("layersBtn").textContent = m === "pixel" ? "Export pack" : "Export layers";
  $("layersBtn").disabled = m === "print" || m === "proof"; $("watchBtn").disabled = m === "proof" && !st.watchDir;
  $("plates").hidden = true;
  $("view").classList.toggle("pixel", m === "pixel");
  if (m !== "pixel") $("view").style.width = $("view").style.height = "";
  document.documentElement.style.setProperty("--tool", m === "print" ? "#ff9f1c" : m === "pixel" ? PX_GLOW : m === "proof" ? "#ff7eb6" : Tools.tool(cur().tool).glow);
  $("shared").hidden = m === "proof"; if (looks) looks.refresh(); if (hist) hist.refresh(); if (plus) plus.sync();
  $("view").hidden = m === "proof"; $("proofHint").hidden = m !== "proof" || !!st.proofShown;
  if (m === "proof") { $("drop").classList.add("hidden"); $("view").classList.remove("clear"); if (st.proofShown) st.proofShown(); status($("proofState").textContent + ".", ""); }
  else $("drop").classList.toggle("hidden", !!st.img || !!st.px.model || !!st.px.clip);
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
  await plus.still(src, file, onStep);
}
async function exportPlates(src, dir, base) {
  const size = printSize(src), work = Raster.resize(src, size.w, size.h), J = job(1);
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
      await plus.doExport();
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
  if (!st.img || st.mode !== "effects") return st.mode === "effects" ? status("Open an image first.", "err") : undefined;
  if (plus.exporting) return status("An export is still running.", "err");
  const { full: src, name } = st.img, dir = await ipcRenderer.invoke("dlg:dir", { title: "Choose a folder for the layers" });
  if (!dir) return;
  try {
    const { done } = await plus.job(() => renderFull(src, true)), out = path.join(dir, name + " layers");
    let n = 0;
    for (let k = 0; k < done.length; k++) for (const L of done[k].layers) {
      const file = String(++n).padStart(2, "0") + "-" + (done.length > 1 ? slug(Tools.tool(done[k].tool).name) + "-" : "") + slug(L.name || "layer") + ".png";
      await ipcRenderer.invoke("fs:write", path.join(out, file), Print.png(layerRGBA(L, src.w, src.h), src.w, src.h, 4));
    }
    if (!n) return status("Every effect is off, so there are no layers to save.", "err");
    status("Saved " + n + " layer(s) to " + out, "ok"); ipcRenderer.invoke("shell:show", out);
  } catch (e) { console.error(e); status(e.message === "stopped" ? "Export stopped. Nothing was saved." : "Layer export failed: " + e.message, e.message === "stopped" ? "" : "err"); }
}

// ---------- batch + watch ----------
// all = every picture in the folder, so two files with the same name and another type both keep a result
async function processFile(file, outDir, all) {
  const src = await decode(file), base = Files.outName(file, all), mode = st.lastMode;
  if (mode === "effects") await exportEffect(src, path.join(outDir, base + "-" + fxSlug() + "." + plus.stillExt()));
  else if (mode === "pixel") { const r = Pixel.pixelate(Raster.fit(src, PREVIEW_MAX), st.px.P); await ipcRenderer.invoke("fs:write", path.join(outDir, base + "-pixel-x" + st.px.P.exportScale + ".png"), pxPNG(r, st.px.P.exportScale)); }
  else await exportPlates(src, path.join(outDir, base + " plates"), base);
}
// while a batch runs the controls rest, so every picture gets the same settings
let batch = null;
function batching(on) {
  batch = on ? { stop: false } : null; for (const el of [$("side"), $("tabs"), document.querySelector(".file-actions"), document.querySelector(".stagebox"), $("watchBtn"), $("moshBtn")]) el.inert = on;
  document.body.classList.toggle("batching", on); $("batchBtn").textContent = on ? "Stop batch" : "Batch folder"; ipcRenderer.invoke("app:working", on ? "The batch" : "");
}
async function doBatch(given) {
  if (batch) { batch.stop = true; Render.stop(); return; }
  if (plus.exporting) return status("An export is still running.", "err");
  const dir = typeof given === "string" ? given : await ipcRenderer.invoke("dlg:dir", { title: "Batch: choose a folder of images" });
  if (!dir) return;
  await whenIdle();
  const files = await ipcRenderer.invoke("fs:images", dir), out = path.join(dir, OUT_DIR), bad = [];
  if (!files.length) { status("There are no pictures in " + dir, "err"); return 0; }
  let n = 0, stopped = false; batching(true); const me = batch;
  try {
    for (const f of files) {
      status("Batch " + (n + bad.length + 1) + "/" + files.length + ": " + path.basename(f), "busy"); await tick();
      try { if (!me.stop) await processFile(f, out, files); if (me.stop) { stopped = true; break; } n++; } catch (e) { if (me.stop) { stopped = true; break; } console.error(e); bad.push(path.basename(f) + " (" + e.message.replace(/\.$/, "") + ")"); }
    }
  } finally { batching(false); }
  status((stopped ? "Batch stopped: " : "Batch done: ") + n + " of " + files.length + " saved to " + out + (bad.length ? ". Not saved: " + bad.join(", ") : ""), bad.length ? "err" : stopped ? "" : "ok");
  if (n && typeof given !== "string") ipcRenderer.invoke("shell:show", out);
  return n;
}
async function toggleWatch(given) {
  if (st.watchDir) { await ipcRenderer.invoke("watch:stop"); st.watchDir = null; $("watchBtn").classList.remove("on"); $("watchBtn").disabled = st.mode === "proof"; $("watchBtn").textContent = "Watch folder"; return status("Stopped watching.", ""); }
  const dir = typeof given === "string" ? given : await ipcRenderer.invoke("dlg:dir", { title: "Watch: choose the folder your drawing app exports to" });
  if (!dir) return;
  st.watchDir = dir; await ipcRenderer.invoke("watch:start", dir, OUT_DIR);
  $("watchBtn").classList.add("on"); $("watchBtn").textContent = "Watching";
  status("Watching " + dir + ": new exports render into " + OUT_DIR + "/", "ok");
}
// one file at a time, in the order they came
let watchLine = Promise.resolve();
ipcRenderer.on("watch:file", (e, file) => { watchLine = watchLine.then(() => watched(file)); });
async function watched(file) {
  const dir = st.watchDir; if (!dir) return;
  while (batch || plus.exporting) await new Promise((r) => setTimeout(r, 300));
  await whenIdle();
  try { status("New file: " + path.basename(file) + ", rendering...", "busy"); await processFile(file, path.join(dir, OUT_DIR), await ipcRenderer.invoke("fs:images", dir)); await openImage(file); await whenIdle(); status("Rendered " + path.basename(file) + " into " + OUT_DIR + "/", "ok"); }
  catch (err) { status("Could not render " + path.basename(file) + ": " + err.message, "err"); }
}

// ---------- wiring ----------
function wire() {
  document.querySelectorAll("#tabs button").forEach((b) => b.onclick = () => setMode(b.dataset.mode));
  $("openBtn").onclick = async () => {
    const more = st.mode === "pixel" ? Files.CLIPS.concat(Files.MODELS) : st.mode === "effects" ? Files.CLIPS : [];
    const f = await ipcRenderer.invoke("dlg:open", { title: st.mode === "pixel" ? "Open image, clip or 3D model" : more.length ? "Open image, video or GIF" : "Open image", filters: [{ name: "Files Lab Studio opens", extensions: Files.pictures(process.platform).concat(more) }] });
    if (f) openAny(f[0]);
  };
  $("exportBtn").onclick = doExport; $("layersBtn").onclick = doExportLayers;
  $("batchBtn").onclick = () => doBatch(); $("watchBtn").onclick = () => toggleWatch();
  $("look").onchange = () => { const i = +$("look").value; if (i >= 0) selectTool(cur().tool, i); };
  $("resetBtn").onclick = () => { Stack.reset(cur()); buildSettings(); schedule(); };
  $("addStep").onclick = () => addStep(Stack.step(cur().tool === "mobglow" ? "crt-phaser" : "mobglow", 0));
  $("dupStep").onclick = () => addStep(JSON.parse(JSON.stringify(cur())));
  for (const [id, label] of Stack.MODES) $("blend").appendChild(new Option(label, id));
  $("blend").onchange = () => { cur().blend.mode = $("blend").value; schedule(); };
  const cmp = $("compareBtn");
  let held = false;
  cmp.onmousedown = async () => { held = true; plus.stop(); await whenIdle(); if (held) drawOriginal(); };
  const back = () => { held = false; plus.redraw(); };
  cmp.onmouseup = back; cmp.onmouseleave = back;
  // drag and drop anywhere
  window.addEventListener("dragover", (e) => { e.preventDefault(); document.body.classList.add("dragging"); });
  window.addEventListener("dragleave", (e) => { if (!e.relatedTarget) document.body.classList.remove("dragging"); });
  window.addEventListener("drop", (e) => {
    e.preventDefault(); document.body.classList.remove("dragging");
    const f = e.dataTransfer.files[0]; if (f && !batch) openAny(require("electron").webUtils ? require("electron").webUtils.getPathForFile(f) : f.path);
  });
  let rz = null; window.addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => { if (st.mode === "pixel") drawPixelResult(); }, 120); });
  // the app menu (src/menu.js) holds the shortcuts and presses the same buttons
  const press = { open: "openBtn", export: "exportBtn", batch: "batchBtn", undo: "undoBtn", redo: "redoBtn" };
  let undone = 0; window.addEventListener("keydown", (e) => { if ((e.metaKey || e.ctrlKey) && /^[zy]$/i.test(e.key)) undone = performance.now(); }, true);   // the page already did it
  ipcRenderer.on("menu", (e, id) => {
    if (id.startsWith("mode:")) { if (!batch) setMode(id.slice(5)); return; }
    if (id === "undo" || id === "redo") { if (performance.now() - undone < 300) return; if (document.activeElement && document.activeElement.matches("input[type=text], textarea")) return document.execCommand(id); }
    if (!$(press[id]).closest("[inert]")) $(press[id]).click();
  });
  ipcRenderer.on("open:file", (e, file) => { if (!batch) openAny(file); });
  // the empty screen: click to open, try the sample, or go on with the last piece
  $("dropOpen").onclick = () => $("openBtn").click();
  $("dropSample").onclick = () => openImage(path.join(__dirname, "sample.jpg"));
}

// the last save of a process record; it comes back when the Proof tab is opened again
const Proof = createProofMode({ status, drawSnapshot(bm) {
  st.proofShown = () => { const cv = $("view"); cv.hidden = false; cv.style.width = cv.style.height = ""; cv.width = bm.width; cv.height = bm.height; cv.getContext("2d").drawImage(bm, 0, 0); $("proofHint").hidden = true; };
  if (st.mode === "proof") st.proofShown();
} });
plus = createPlus({ st, cur, status, tick, schedule, whenIdle, draw, setImage, decode, showStep, fxSlug, onStep, depth });
wire(); buildPrintPanel(); buildPixelPanel(); showStep(); plus.sync(); Proof.init();

function histState() { const { view, ...print } = st.print; return { mode: st.mode, cur: st.cur, fx: st.fx, tone: st.tone, motion: st.motion, print, px: { look: st.px.look, P: st.px.P, m3: st.px.m3 } }; }
// ---------- undo / redo: every setting in Effects, Print Lab and Pixel Lab ----------
hist = StateUI.mountHistory({
  parent: $("shared"), ignore: ["mode", "cur"], enabled: () => st.mode !== "proof", status: (m) => status(m, "ok"),
  get: () => histState(),
  set(s) {
    st.fx = s.fx; st.cur = Math.min(s.cur, s.fx.length - 1); st.tone = s.tone; st.motion = s.motion; Object.assign(st.print, s.print);
    const clips = st.px.model ? st.px.model.info.clips.length : 0; if (s.px.m3.clip >= clips) s.px.m3.clip = st.px.m3.clip;
    Object.assign(st.px, s.px);
    if (s.mode !== "proof" && s.mode !== st.mode) setMode(s.mode);
    showStep(); plus.sync(); syncPrintPanel(); $("pxLook").value = st.px.look; buildPixelSettings(); syncTurntable(); schedule();
  }
});

// ---------- the last piece, kept in session.json: a restart, a crash or a closed window loses nothing ----------
session = createSession({
  button: $("dropLast"), status,
  get: () => (st.img || st.px.model || st.px.clip ? { mode: st.lastMode, source: st.px.source, file: st.lastMode === "pixel" && st.px.source === "model" ? st.px.model.file : st.lastMode === "pixel" && st.px.source === "clip" ? st.px.clip.file : st.img && st.img.file, state: histState(), loaded: st.px.loaded, out: { ...st.out } } : null),
  async set(s) {
    setMode(["print", "pixel"].includes(s.mode) ? s.mode : "effects"); await openAny(s.file);
    // steps go through the same clean-up as saved looks, so a file from an older version can't break anything
    const x = s.state, fx = x.fx.filter((k) => Tools.tool(k.tool)).map((k) => { const t = Stack.loadStep(Object.assign(Stack.saveStep(k.name || Stack.lookName(k), k), { on: k.on })); if (Tools.looks(k.tool)[k.look]) { t.look = k.look; delete t.base; } return t; });
    if (fx.length) { st.fx = fx; st.cur = Math.max(0, Math.min(x.cur, fx.length - 1)); }
    st.tone = Stack.loadTone(x); if (x.motion && x.motion.secs > 0 && x.motion.fps > 0) st.motion = { secs: x.motion.secs, fps: x.motion.fps };
    const { widthIn, ...print } = x.print; applyLook({ tool: "print", p: print }); if (widthIn >= 0) { st.print.widthIn = widthIn; $("widthIn").value = widthIn; }
    st.px.P = Object.assign({}, Pixel.DEFAULTS, Looks.fit(Pixel.DEFAULTS, x.px.P)); if (st.px.P.palette === "custom") { if (s.loaded) { st.px.loaded = s.loaded; st.px.P.colors = s.loaded.colors; } else st.px.P.palette = "auto"; }
    st.px.look = Pixel.LOOKS[x.px.look] ? x.px.look : -1; $("pxLook").value = st.px.look;
    for (const k of Object.keys(st.px.m3)) if (typeof x.px.m3[k] === typeof st.px.m3[k]) st.px.m3[k] = x.px.m3[k];
    for (const k of Object.keys(st.out)) if (typeof (s.out || {})[k] === typeof st.out[k] && !["from", "to", "span"].includes(k)) st.out[k] = s.out[k];
    st.fxCache.length = 0; buildPixelSettings(); syncTurntable(); showStep(); plus.sync(); hist.reset(); schedule();
  }
});

// ---------- My looks: one effect, a whole stack, a print setup or a pixel look ----------
const { Looks } = StateUI, isHex = (h) => /^#[0-9a-f]{6}$/i.test(h);
const kindOf = (e) => (e.steps ? "effects" : e.tool === "print" || e.tool === "pixel" ? e.tool : "effects");
function currentLook(name) {
  if (st.mode === "print") { const { view, widthIn, ...p } = st.print; return JSON.parse(JSON.stringify({ name, tool: "print", p })); }
  if (st.mode === "pixel") return JSON.parse(JSON.stringify({ name, tool: "pixel", p: st.px.P }));
  const toned = Object.values(st.tone).some(Tone.active);
  return st.fx.length > 1 || toned ? Stack.saveStack(name, st.fx, { tone: st.tone, motion: st.motion }) : Stack.saveStep(name, cur());
}
function applyLook(e) {
  if (e.tool === "print") {
    const p = Looks.fit(st.print, e.p), inks = (p.inks || []).filter((k) => k && isHex(k.hex) && Number.isFinite(k.angle) && Number.isFinite(k.density)).slice(0, 4);
    Object.assign(p, Garment.clean(e.p));   // looks from before 2.3 are paper setups
    if (inks.length || p.on !== "paper") p.inks = JSON.parse(JSON.stringify(inks)); else delete p.inks;
    p.paper = Riso.PAPERS.find((x) => p.paper && x.name === p.paper.name) || st.print.paper;
    delete p.view; delete p.widthIn; Object.assign(st.print, p); syncPrintPanel();
  } else if (e.tool === "pixel") {
    const p = Object.assign({}, Pixel.DEFAULTS, Looks.fit(Pixel.DEFAULTS, e.p)), colors = (Array.isArray(p.colors) ? p.colors : []).filter((c) => typeof c === "string" && isHex(c));
    if (p.palette === "custom" && colors.length) { p.colors = colors; st.px.loaded = { name: e.name, colors }; } else if (p.palette !== "auto" && !Pixel.palette(p.palette)) p.palette = "auto";
    st.px.P = p; st.px.look = -1; $("pxLook").value = -1; buildPixelSettings();
  } else if (e.steps) {
    const fx = Stack.loadStack(e); if (!fx.length) throw new Error("it has no effects this app knows");
    st.fx = fx; st.cur = 0; st.tone = Stack.loadTone(e);
    if (e.motion && e.motion.secs >= 0.5 && e.motion.secs <= 20 && e.motion.fps >= 1 && e.motion.fps <= 60) st.motion = { secs: e.motion.secs, fps: e.motion.fps };
    showStep(); plus.sync();
  } else { st.fx[st.cur] = Object.assign(Stack.loadStep(e), { on: cur().on }); showStep(); }
  schedule();
}
// a look this app can use, with its tool named, or null
function readLook(e) {
  if (e.steps) return Stack.loadStack(e).length ? e : null;
  if (e.tool !== "print" && e.tool !== "pixel") e.tool = Stack.toolOf(e);
  return e.tool ? e : null;
}
function readLooks(text) {
  let odd = 0; const out = [];
  for (const e of Looks.parse(text)) { if (!readLook(e)) continue; if (!e.steps && kindOf(e) === "effects" && Stack.lossy(e)) odd++; out.push(e); }
  return { looks: out, note: odd ? odd + " used the Colour Deck or switched-off cards, which only the Photoshop panels have, so they may look different here." : "" };
}
// one file per tool, in the Photoshop panels' own format, so a look can go back into Photoshop too
async function writeLooks(list, dir) {
  const files = new Map();
  for (const e of list) { const f = e.steps ? "stacks" : e.tool === "print" ? "print-lab" : e.tool === "pixel" ? "pixel-lab" : slug(Tools.tool(e.tool).name); if (!files.has(f)) files.set(f, []); files.get(f).push(e); }
  for (const [f, l] of files) await ipcRenderer.invoke("fs:write", path.join(dir, f + "-looks.json"), JSON.stringify(l, null, 2));
  return files.size;
}
// Documents/Lab/Looks: the Photoshop, After Effects and Premiere panels use the same files
const LOOK_FILES = Object.assign({ stacks: undefined, "print-lab": "print", "pixel-lab": "pixel" }, Object.fromEntries(Tools.TOOLS.map((t) => [t.id, t.id])));
const ready = Promise.all([ipcRenderer.invoke("app:userData"), ipcRenderer.invoke("app:documents")]).then(([dir, docs]) => {
  looks = StateUI.mountLooks({
    shared: { dir: path.join(docs, "Lab", "Looks"), app: "Lab Studio", files: LOOK_FILES, fileOf: (e) => (e.steps ? "stacks" : e.tool === "print" || e.tool === "pixel" ? e.tool + "-lab" : e.tool), check: readLook },
    parent: $("shared"), file: path.join(dir, "my-looks.json"), status, show: (e) => kindOf(e) === st.mode, current: currentLook, apply: applyLook,
    group: (e) => (e.steps ? "Stacks" : kindOf(e) === "effects" ? Tools.tool(e.tool).name : ""),
    async doExport(list) { const d = await ipcRenderer.invoke("dlg:dir", { title: "Export looks: choose a folder" }); if (!d) return ""; const out = path.join(d, "Lab Studio looks"), n = await writeLooks(list, out); ipcRenderer.invoke("shell:show", out); return "Saved " + list.length + " look(s) in " + n + " file(s) to " + out; },
    async doImport() { const f = await ipcRenderer.invoke("dlg:open", { title: "Import looks (from Lab Studio or a Photoshop Lab panel)", filters: [{ name: "Looks", extensions: ["json"] }] }); return f ? readLooks(new TextDecoder().decode(await ipcRenderer.invoke("fs:read", f[0]))) : null; }
  });
});
status("Open or drop an image to start.", "");

// Proof mode check: record two saves in a watch folder, finish, save the .proof + card, verify (LS_MODE=proof LS_WATCH=<dir>)
async function proofSelftest(o) {
  const fs = require("fs"), dir = o.watchDir, img = o.image;
  setMode("proof"); $("proofTitle").value = "Self-test piece";
  await Proof.start(dir);
  for (let i = 1; i <= 2; i++) { fs.copyFileSync(img, path.join(dir, "piece.png")); fs.writeFileSync(path.join(dir, "piece.kra"), "krita " + i); await new Promise((r) => setTimeout(r, 1800)); }
  // 2.1: an answer without ticks stops Finish; then a stated sheet is saved and signed
  const tick = (id) => { const e = $(id); if (e.type === "checkbox") e.checked = true; e.dispatchEvent(new Event("input", { bubbles: true })); };
  $("proofAiMode").value = "some"; tick("proofAiMode");
  if (await Proof.finish(img, path.join(dir, "piece.proof"))) return "AI use: finished without ticks";
  tick("proofAi_parts"); tick("proofAi_realistic"); $("proofAiNote").value = "Background made with a local model"; tick("proofAiNote");
  const sheet = await Proof.saveAI(path.join(dir, "piece-ai-use.txt")), shown = $("proofAiList").textContent.split("\n").length;
  if (o.aiShot) return "ok ai card " + shown;
  const res = await Proof.finish(img, path.join(dir, "piece.proof"));
  const card = await Proof.saveCard(path.join(dir, "piece-process-card.png"));
  const replay = await Proof.saveReplay(path.join(dir, "piece-replay.webm"));
  const rsize = replay && fs.existsSync(replay) ? fs.statSync(replay).size : 0;
  return "ok proof " + (res && res.ok) + " steps=" + (res && res.stats.steps) + " snaps=" + (res && res.stats.snapshots) + " card=" + !!card + " replay=" + rsize + " ai=" + JSON.stringify(res && res.manifest.aiUse) + " sheet=" + !!sheet + " cleared=" + ($("proofAiMode").value === "unset") + " " + $("status").textContent;
}

// 2.1 check in the real app (LS_STATE=1): stack, undo / redo, My looks (LS_USERDATA keeps them out of the real folder)
async function stateSelftest() {
  const ok = (c, m) => { if (!c) throw new Error("state check: " + m); }, shot = () => $("view").toDataURL(), rest = async () => { await tick(); await whenIdle(); };
  const key = (k, shift) => document.body.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: k, ctrlKey: true, shiftKey: !!shift, cancelable: true }));
  const type = (id, v) => { $(id).value = v; $(id).dispatchEvent(new Event("input")); $(id).dispatchEvent(new Event("change")); };
  await rest(); hist.reset(); const one = shot();
  $("addStep").click(); hist.commit(); await rest(); const two = shot(); ok(st.fx.length === 2 && two !== one, "second effect changes the picture");
  type("blend", "MULTIPLY"); hist.commit(); await rest(); const three = shot(); ok(three !== two, "blend mode changes the picture");
  for (const v of [90, 70, 40]) type("mix", v); hist.commit(); await rest(); const n = hist.steps; ok(n === 4, "a drag is one step, got " + n);
  key("z"); await rest(); ok(shot() === three && $("mix").value === "100", "undo mix");
  key("z"); key("z"); await rest(); ok(st.fx.length === 1 && shot() === one && $("undoBtn").disabled, "undo to the start");
  key("z", true); key("y"); await rest(); ok(shot() === three, "redo twice");
  $("myName").value = "Check stack"; $("mySave").click(); ok(looks.store.list.some((e) => e.steps && e.steps.length === 2), "stack saved");
  key("z"); key("z"); await rest();
  const opt = [...$("myLook").options].find((x) => x.textContent === "Check stack"); type("myLook", opt.value); await rest(); ok(shot() === three, "saved stack gives the same picture");
  setMode("print"); hist.commit(); type("lpi", 20); hist.commit(); setMode("effects"); await rest(); key("z"); await rest(); ok(st.mode === "print" && st.print.lpi === 45 && $("lpi").value === "45", "undo goes back to the tab it changed");
  setMode("effects"); await rest();
  const full = await renderFull(st.img.full, true); ok(full.done.length === 2 && full.rgb.length === st.img.full.w * st.img.full.h * 3, "full-size stack");
  $("myLooks").open = true;
  return "ok state " + $("status").textContent;
}

// 2.2 check in the real app (LS_MAX=<folder for the exports>, LS_CLIP=<video or gif>): masks, tone, motion, variations, formats, clips
async function maxSelftest(o) {
  const fs = require("fs"), ok = (c, m) => { if (!c) throw new Error("max check: " + m); }, shot = () => $("view").toDataURL(), rest = async () => { await tick(); await whenIdle(); }, out = [], dir = o.max;
  const pick = (el, v) => { el.value = v; el.dispatchEvent(new Event("input")); el.dispatchEvent(new Event("change")); }, named = (box, text) => [...$(box).querySelectorAll(".dial")].find((d) => d.querySelector("span").textContent === text);
  const save = async (f, name) => { st.out.format = f; const t0 = performance.now(), file = await plus.doExport(path.join(dir, name)); ok(file && fs.existsSync(file), f + " saved: " + $("status").textContent); out.push(name + " " + fs.statSync(file).size + "B " + Math.round(performance.now() - t0) + "ms [" + $("status").textContent + "]"); };
  const pointer = (type, x, y) => { const r = $("view").getBoundingClientRect(); $("view").dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, clientX: r.left + r.width * x, clientY: r.top + r.height * y })); };
  $("view").setPointerCapture = () => {};
  await rest(); hist.reset(); const one = shot();
  // mask
  pick($("maskCard").querySelector("select"), "oval"); await rest(); const masked = shot(); ok(masked !== one, "mask changes the picture");
  document.querySelector('[data-pick="place"]').click(); pointer("pointerdown", 0.25, 0.3); pointer("pointerup", 0.25, 0.3); await rest(); ok(cur().mask.x === 25 && cur().mask.y === 30 && shot() !== masked, "place mask on the picture");
  pick($("maskCard").querySelector("select"), "picture"); document.querySelector('[data-pick="paint"]').click(); pointer("pointerdown", 0.2, 0.5); pointer("pointermove", 0.8, 0.5); pointer("pointerup", 0.8, 0.5); await rest(); ok(cur().mask.picture.name === "Painted by hand" && Buffer.from(cur().mask.picture.b64, "base64").some((v) => v > 200), "paint a mask");
  hist.commit(); while (!$("undoBtn").disabled) $("undoBtn").click(); await rest(); ok(!cur().mask && shot() === one, "undo back to no mask");
  // tone: typed value, then double-click to reset
  const box = named("tone-pre", "Exposure"), ex = box.querySelector(".exact"); ex.value = "35"; ex.dispatchEvent(new Event("change")); await rest(); ok(st.tone.pre.exposure === 35 && box.querySelector("input[type=range]").value === "35" && shot() !== one, "typed exposure " + st.tone.pre.exposure + " " + box.querySelector("input[type=range]").value + " " + (shot() !== one) + " " + $("status").textContent);
  box.querySelector("span").dispatchEvent(new MouseEvent("dblclick")); await rest(); ok(st.tone.pre.exposure === 0 && shot() === one, "double-click resets");
  // stills
  for (const f of ["png", "jpg", "webp", "tiff"]) await save(f, "still." + f);
  st.out.scale = 2; await save("png", "still-200.png"); st.out.scale = 1;
  // variations
  await plus.grid(); ok(plus.tiles.length === 10, "ten tiles"); plus.tiles[3].click(); await rest(); ok($("grid").hidden && shot() !== one, "a variation is used"); hist.commit(); $("undoBtn").click(); await rest(); ok(shot() === one, "undo the variation");
  // motion on a still
  const mix = $("mixRow"); mix.querySelector(".wave").click(); await rest(); ok(!$("timebar").hidden && plus.total() === 72, "time bar appears"); pick($("pos"), 36); await rest(); ok(shot() !== one, "the dial moves");
  st.motion = { secs: 1, fps: 12 }; plus.buildTime(); await plus.toggle(); ok(plus.playing, "preview plays: " + $("status").textContent); plus.stop(); st.out.max = 480; st.out.from = 0; st.out.to = plus.total();
  for (const [f, n] of [["mp4", "loop.mp4"], ["webm", "loop.webm"], ["gif", "loop.gif"], ["sheet", "loop-sheet.png"], ["pngs", "loop-frames.png"]]) await save(f, n);
  if (o.clip) { hist.commit(); await openAny(o.clip); ok(st.clip && !$("timebar").hidden, "clip opened: " + $("status").textContent); await rest(); const a = shot(); pick($("pos"), Math.floor(plus.total() / 2)); await rest(); ok(shot() !== a, "scrubbing"); st.out.from = 2; st.out.to = Math.min(plus.total(), 26); await save("mp4", "clip.mp4"); await save("gif", "clip.gif"); }
  st.view.split = true; plus.redraw(); fs.writeFileSync(path.join(dir, "log.txt"), out.join("\n"));
  return "ok max\n" + out.join("\n");
}

const link = createLink({ st, plus, status, schedule, whenIdle, setMode, openImage });   // films and pictures from and to the other Labs
// headless check used by main.js (LS_SELFTEST)
window.__ls = {
  schedule, openAny, setMode, doBatch, toggleWatch, renderFull, session, hist,
  link, plus, whenIdle, showStep, src: SRC,
  st, Proof,
  async selftest(o) {
    await ready;
    if (o.mode === "proof") return proofSelftest(o);
    if (o.image) await openImage(o.image); else setImage(Tools.demoImage(1200, 800), "demo");
    if (o.tool) { const t = Tools.TOOLS.find((x) => x.id === o.tool || x.name.toLowerCase().startsWith(o.tool.toLowerCase())); if (t) selectTool(t.id); }
    if (o.look) { const l = Tools.looks(cur().tool).find((x) => x.name.toLowerCase().includes(o.look.toLowerCase())); if (l) selectTool(cur().tool, l.i); }
    if (o.state) return stateSelftest();
    if (o.max) return maxSelftest(o);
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
        if (q.inks) setInks(q.inks);
        const { on, garment, inks, base, ...rest } = q; Object.assign(st.print, rest, { garment: Garment.GARMENTS.find((g) => g.name === garment) || st.print.garment }); Object.assign(st.print.base, base);
        syncPrintPanel(); schedule();
      }
      if (o.mode === "plates") document.querySelector('[data-view="plates"]').click(); }
    await tick(); await whenIdle();
    if (o.exportDir) {   // also write the real export files (plates or full-size image)
      if (st.mode === "effects") await exportEffect(st.img.full, path.join(o.exportDir, st.img.name + "-" + fxSlug() + ".png"));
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
    return "ok " + st.mode + " " + cur().tool + " " + $("status").textContent;
  }
};
// a file that was dropped on the app's icon, or picked with Open with
if (!process.env.LS_SELFTEST) ipcRenderer.invoke("app:up").then((file) => { if (file) openAny(file); });
