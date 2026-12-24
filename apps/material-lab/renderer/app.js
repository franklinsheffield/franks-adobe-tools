"use strict";
// Material Lab renderer: photo -> tileable PBR maps, live preview (maps grid, single map, 2x2 tile, lit sphere / tile), export.
const { ipcRenderer } = require("electron");
const path = require("path"), fs = require("fs");
const SRC = path.join(__dirname, "..", "src");
const M = require(path.join(SRC, "material.js"));
const { CARDS } = require(path.join(SRC, "schema.js"));
const Targets = require(path.join(SRC, "targets.js"));
const PNG = require(path.join(SRC, "png.js"));
const Sphere = require(path.join(SRC, "sphere.js"));
const Depth = require(path.join(SRC, "depth.js"));

const Straighten = require(path.join(SRC, "straighten.js")), GLB = require(path.join(SRC, "glb.js")), { vary } = require(path.join(SRC, "vary.js"));
const LAB = require(path.join(SRC, "link", "lab-link.js")), LinkUI = require(path.join(SRC, "link", "lab-link-ui.js"));   // hands materials to Pixel Scape (shared/lab-link)
const StateUI = require(path.join(SRC, "state", "state-ui.js"));

const $ = (id) => document.getElementById(id);
const PREVIEW = 512, FULL_MAX = 8192, OUT_DIR = "Material Lab";
const VIEWS = [["photo", "Photo"], ["maps", "Maps"], ["tile", "Tile 3x3"], ["flat", "Lit tile"], ["sphere", "3D"]];   // single maps are in the list beside the buttons
const st = { img: null, look: 0, P: M.lookSettings(0), view: "maps", maps: null, light: { x: -0.5, y: -0.6 }, target: "blender", size: 1024, holding: false, shape: "sphere", tiles: 1, drag: "light", yaw: 0.6, pitch: 0.45, power: 100, depth: 0, custom: Targets.CUSTOM() };
let hist = null;   // undo history, made at the end of this file

function status(msg, kind) { $("status").textContent = msg; $("led").className = "led" + (kind ? " " + kind : ""); }
const tick = () => new Promise((r) => setTimeout(r, 0));

// ---------- image in ----------
async function decode(bytes) {
  const bm = await createImageBitmap(new Blob([bytes]));
  let w = bm.width, h = bm.height; const k = Math.max(w, h) / FULL_MAX; if (k > 1) { w = Math.round(w / k); h = Math.round(h / k); }
  const c = new OffscreenCanvas(w, h), g = c.getContext("2d");
  g.drawImage(bm, 0, 0, w, h);
  return { w, h, data: new Uint8Array(g.getImageData(0, 0, w, h).data.buffer) };
}
async function openImage(file) {
  status("Opening " + path.basename(file) + "...", "busy");
  try { setImage(await decode(await ipcRenderer.invoke("fs:read", file)), path.basename(file).replace(/\.[^.]+$/, ""), file); }
  catch (e) { status("Could not open " + path.basename(file) + ": " + e.message, "err"); }
}
function setImage(full, name, file) {
  if (st.img && st.P.straight.corners) st.P.straight.corners = null;   // the pinned corners belong to the photo before
  st.img = { full, name, file }; $("drop").classList.add("hidden"); schedule();
}
// the photo after Straighten and frame. Previews work from a smaller copy; the last result of each kind is kept.
const framed = { preview: {}, full: {} };
function frame(full, S, preview) {
  if (!Straighten.active(S)) return full;
  const slot = framed[preview ? "preview" : "full"], key = JSON.stringify(S);
  if (slot.of === full && slot.key === key) return slot.out;
  let src = full;
  if (preview) { if (slot.of !== full) { const k = Math.min(1, 1600 / Math.max(full.w, full.h)), s = k < 1 ? M.prepare(full, Math.round(full.w * k), false) : null; slot.small = s ? { w: s.w, h: s.h, data: new Uint8Array(M.toRGBA(s.rgb, 3, s.w * s.h).buffer) } : full; } src = slot.small; }
  return Object.assign(slot, { of: full, key, out: Straighten.apply(src, S, preview ? 1600 : FULL_MAX) }).out;
}

// ---------- AI depth ----------
// Worked out once per framed photo and crop, then reused for every dial change and export. The framed preview copy is always the
// one that is read (it is larger than the model's input), so an export uses exactly the shapes you saw.
const depths = new WeakMap();
async function depthFor(full, P) {
  if (!M.usesDepth(P)) return null;
  const src = frame(full, P.straight, true), key = P.source.square ? "square" : "whole", got = depths.get(src) || {};
  if (!got[key]) {
    status("AI depth: reading the shapes in the photo...", "busy"); await tick();
    const out = await ipcRenderer.invoke("depth:run", Depth.prepareInput(src, P.source.square));
    got[key] = Depth.finish(out.data, out.w, out.h); depths.set(src, got);
  }
  return got[key];
}
ipcRenderer.on("depth:progress", (e, p) => status("Downloading the AI depth model (once): " + Math.round(p * 100) + "%", "busy"));
const reason = (e) => e.message.replace(/^Error invoking remote method '[^']*': (Error: )?/, "");

// ---------- render loop (never overlaps; re-runs once if something changed mid-render) ----------
let running = false, dirty = false, idle = [];
function schedule() { if (hist) hist.touch(); dirty = true; if (!running) loop(); }
async function loop() {
  running = true;
  while (dirty) {
    dirty = false;
    if (!st.img) break;
    status("Rendering...", "busy"); await tick();
    const t0 = performance.now();
    try {
      let depth = null, problem = "";
      try { depth = await depthFor(st.img.full, st.P); }
      catch (e) { console.error(e); problem = reason(e); st.P.height.from = "Brightness"; buildCards(); }   // keep working without it, and say so
      if (dirty) continue;   // something changed while the model was busy
      st.maps = M.make(frame(st.img.full, st.P.straight, true), st.P, PREVIEW, depth); draw();
      if (problem) { status("AI depth is off, using Brightness. " + problem, "err"); continue; }
      const seam = st.P.source.tile > 0 ? M.seamScore({ w: st.maps.w, h: st.maps.h, rgb: st.maps.albedo }) : 0;
      status(st.P.look + " - " + st.img.name + " (" + st.img.full.w + " x " + st.img.full.h + ") in " + Math.round(performance.now() - t0) + " ms" + (seam ? " - seam " + seam.toFixed(1) + "x (1.0 = invisible)" : ""), "ok");
    }
    catch (e) { console.error(e); status("Render failed: " + e.message, "err"); }
  }
  running = false;
  idle.splice(0).forEach((r) => r());
}
const whenIdle = () => (running ? new Promise((r) => idle.push(r)) : Promise.resolve());

// ---------- drawing ----------
function mapRGBA(id) {
  const m = st.maps, def = M.MAPS.find((d) => d.id === id);
  return M.toRGBA(m[id], def.ch, m.w * m.h);
}
function put(cv, rgba, w, h) { cv.width = w; cv.height = h; cv.getContext("2d").putImageData(new ImageData(rgba, w, h), 0, 0); }
function draw() {
  if (!st.maps) return;
  const m = st.maps, cv = $("view"), grid = $("grid");
  if (st.holding) { const s = M.prepare(frame(st.img.full, st.P.straight, true), PREVIEW, st.P.source.square); put(cv, M.toRGBA(s.rgb, 3, s.w * s.h), s.w, s.h); grid.hidden = true; cv.hidden = false; return; }
  if (st.view === "photo") { grid.hidden = true; cv.hidden = false; return drawPhoto(); }
  grid.hidden = st.view !== "maps"; cv.hidden = st.view === "maps";
  cv.classList.toggle("drag", ["sphere", "flat", "photo"].includes(st.view));
  if (st.view === "maps") {
    grid.innerHTML = "";
    for (const d of M.MAPS) {
      const f = document.createElement("figure"), c = document.createElement("canvas"), cap = document.createElement("figcaption");
      put(c, mapRGBA(d.id), m.w, m.h); cap.textContent = d.name; f.append(c, cap); f.title = "Show " + d.name + " full size";
      f.onclick = () => setView(d.id); grid.appendChild(f);
    }
  } else if (st.view === "tile") {
    // 3x3 at full preview size (2.0): a repeat that shows in 9 copies is easy to spot; the seam is under the eye in the middle
    const one = mapRGBA("albedo"), w = m.w, h = m.h, W = w * 3, H = h * 3, out = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) { const r = (y % h) * w * 4; out.set(one.subarray(r, r + w * 4), y * W * 4); out.set(one.subarray(r, r + w * 4), (y * W + w) * 4); out.set(one.subarray(r, r + w * 4), (y * W + 2 * w) * 4); }
    put(cv, out, W, H);
  } else if (st.view === "sphere" || st.view === "flat") {
    put(cv, Sphere.shade(m, turning ? 300 : 620, lit(st.view === "flat" ? "flat" : st.shape)), turning ? 300 : 620, turning ? 300 : 620);
  } else put(cv, mapRGBA(st.view), m.w, m.h);
}
let turning = false;   // while dragging, the lit view renders smaller so it keeps up
const lit = (shape) => ({ light: st.light, shape, tiles: st.tiles, yaw: shape === "sphere" && !st.turned ? 0 : st.yaw, pitch: shape === "sphere" && !st.turned ? 0 : st.pitch, power: st.power, depth: st.depth });
function setView(v) {
  st.view = v; closeVary(); [...$("views").children].forEach((b) => b.classList.toggle("on", b.dataset.v === v));
  $("oneMap").value = M.MAPS.some((m) => m.id === v) ? v : ""; $("lit").hidden = v !== "sphere" && v !== "flat"; draw();
}
// the photo as it came in, with the four corners to pin
const SQUARE = [[0, 0], [1, 0], [1, 1], [0, 1]];
let photoSmall = {};
function drawPhoto() {
  const full = st.img.full, cv = $("view"), k = Math.min(1, 1200 / Math.max(full.w, full.h));
  if (photoSmall.of !== full) { const s = M.prepare(full, Math.max(1, Math.round(full.w * k)), false); photoSmall = { of: full, w: s.w, h: s.h, px: M.toRGBA(s.rgb, 3, s.w * s.h) }; }
  put(cv, photoSmall.px, photoSmall.w, photoSmall.h);
  const g = cv.getContext("2d"), c = (st.P.straight.corners || SQUARE).map(([x, y]) => [x * cv.width, y * cv.height]), r = Math.max(cv.width, cv.height) / 70;
  g.lineWidth = r / 5; g.strokeStyle = "#8fd8ff"; g.beginPath(); c.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.closePath(); g.stroke();
  g.fillStyle = "rgba(143,216,255,0.45)"; for (const p of c) { g.beginPath(); g.arc(p[0], p[1], r, 0, 7); g.fill(); g.stroke(); }
}

// ---------- side panel ----------
function buildLooks() {
  const sel = $("look"); sel.innerHTML = "";
  M.LOOKS.forEach(([name], i) => { const o = document.createElement("option"); o.value = i; o.textContent = name; sel.appendChild(o); });
  sel.value = st.look;
  sel.onchange = () => selectLook(+sel.value, true);   // where height comes from is a choice about the photo, not the look
}
function selectLook(i, keepDepth) { const keep = st.P.straight, from = st.P.height.from; st.look = i; st.P = M.lookSettings(i); st.P.straight = keep; if (keepDepth) st.P.height.from = from; $("look").value = i; buildCards(); schedule(); }
const shut = new Set(CARDS.filter((c) => c.fold).map((c) => c.id));
const isOn = (c) => { const v = st.P[c.id]; return c.id === "straight" ? Straighten.active(v) : v.mode !== undefined && c.fold ? v.mode !== "Off" : (v.amount || v.level) > 0; };
function buildCards() {
  const box = $("cards"); box.innerHTML = "";
  for (const card of CARDS) {
    const el = document.createElement("details"); el.className = "card"; el.open = !shut.has(card.id);   // cards stay as you left them, also after an undo
    el.ontoggle = () => { shut[el.open ? "delete" : "add"](card.id); };
    const sum = document.createElement("summary"); const name = () => { sum.textContent = card.title + (card.fold && card.id !== "colour" && isOn(card) ? " (on)" : ""); }; name(); el.appendChild(sum);
    const base = card.id === "straight" ? Straighten.defaults() : M.lookSettings(st.look)[card.id], done = () => { name(); schedule(); };
    if (card.note) { const p = document.createElement("div"); p.className = "note"; p.textContent = card.note; el.appendChild(p); }
    for (const it of card.items) {
      const obj = st.P[card.id], lab = document.createElement("label"); lab.title = it.help;
      if (it.kind === "bool") {
        lab.className = "switch";
        const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = !!obj[it.k];
        cb.onchange = () => { obj[it.k] = cb.checked; done(); };
        lab.append(cb, document.createTextNode(it.label));
      } else if (it.kind === "choice") {
        lab.className = "field";
        const sp = document.createElement("span"); sp.textContent = it.label;
        const sel = document.createElement("select"); it.options.forEach((o) => { const op = document.createElement("option"); op.textContent = o; sel.appendChild(op); }); sel.value = obj[it.k];
        sel.onchange = () => { obj[it.k] = sel.value; done(); };
        lab.append(sp, sel);
      } else if (it.kind === "color") {
        lab.className = "field";
        const sp = document.createElement("span"); sp.textContent = it.label;
        const c = document.createElement("input"); c.type = "color"; c.value = obj[it.k].toLowerCase(); c.oninput = () => { obj[it.k] = c.value.toUpperCase(); done(); };
        lab.append(sp, c);
      } else {
        lab.className = "field";
        const sp = document.createElement("span"); sp.textContent = it.label;
        const r = document.createElement("input"); r.type = "range"; r.min = it.min; r.max = it.max; r.value = obj[it.k];
        const out = document.createElement("input"); out.type = "text"; out.inputMode = "decimal"; out.className = "exact"; out.value = obj[it.k] + (it.unit || ""); out.setAttribute("aria-label", it.label + ", exact value");
        lab.title = it.help + " Type an exact value from " + it.min + " to " + it.max + ", or double-click the name to go back to " + base[it.k] + ".";
        const to = (v) => { obj[it.k] = Math.round(Math.max(it.min, Math.min(it.max, v))); r.value = obj[it.k]; out.value = obj[it.k] + (it.unit || ""); done(); };
        out.onfocus = () => out.select(); out.onkeydown = (e) => { if (e.key === "Enter") out.blur(); };
        out.onchange = () => { const v = parseFloat(out.value); to(Number.isFinite(v) ? v : obj[it.k]); };
        sp.ondblclick = () => to(base[it.k]);
        r.addEventListener("wheel", (e) => { e.preventDefault(); $("side").scrollTop += e.deltaY; }, { passive: false });   // rule: the wheel scrolls the panel, never a control
        r.oninput = () => { obj[it.k] = +r.value; out.value = r.value + (it.unit || ""); done(); };
        lab.append(sp, r, out);
      }
      el.appendChild(lab);
    }
    if (card.id === "straight") {
      const row = document.createElement("div"), b = (t, h, f) => { const x = document.createElement("button"); x.textContent = t; x.title = h; x.onclick = f; row.append(x); }; row.className = "row";
      b("Pin corners", "Opens the Photo view, where you drag the four corners.", () => { if (!st.img) return status("Open a photo first.", "err"); setView("photo"); });
      b("Reset", "Uses the photo as it came in.", () => { st.P.straight = Straighten.defaults(); buildCards(); schedule(); }); el.appendChild(row);
    }
    box.appendChild(el);
  }
}
function buildViews() {
  const box = $("views");
  for (const [v, name] of VIEWS) { const b = document.createElement("button"); b.dataset.v = v; b.textContent = name; b.onclick = () => setView(v); box.appendChild(b); }
  $("oneMap").append(new Option("One map...", ""), ...M.MAPS.map((m) => new Option(m.name, m.id))); $("oneMap").onchange = () => setView($("oneMap").value || "maps");
  $("shape").onchange = () => { st.shape = $("shape").value; draw(); }; $("tiles").onchange = () => { st.tiles = +$("tiles").value; draw(); }; $("drag").onchange = () => { st.drag = $("drag").value; };
  $("power").oninput = () => { st.power = +$("power").value; draw(); }; $("depth").oninput = () => { st.depth = +$("depth").value; draw(); };
  setView(st.view);
}
// ---------- Surprise me and variations (2.2) ----------
let varyRun = 0;
const another = () => vary(st.P, 1 + Math.floor(Math.random() * 999999), { amount: +$("wild").value, weather: $("weather").checked });
function useP(P) { st.P = JSON.parse(JSON.stringify(P)); closeVary(); buildCards(); schedule(); draw(); }
function closeVary() { varyRun++; $("varyGrid").hidden = true; $("varyGrid").innerHTML = ""; }
async function variations() {
  if (!st.img) return status("Open a photo first.", "err");
  await whenIdle(); closeVary(); const run = varyRun, box = $("varyGrid"), src = frame(st.img.full, st.P.straight, true), list = [st.P, ...Array.from({ length: 9 }, another)];
  const depth = await depthFor(st.img.full, st.P);   // framing, crop and Height from are never varied, so one reading fits all ten
  $("grid").hidden = $("view").hidden = true; box.hidden = false;
  const head = document.createElement("div"), b = (t, h, f) => { const x = document.createElement("button"); x.textContent = t; x.title = h; x.onclick = f; head.append(x); }; head.className = "row head"; b("Close", "Keep what you have.", () => { closeVary(); draw(); }); b("9 more", "Nine other versions.", variations); box.append(head);
  for (let i = 0; i < list.length; i++) {
    status("Variation " + i + " of 9...", "busy"); await tick(); if (run !== varyRun) return;
    const m = M.make(src, list[i], 256, depth), f = document.createElement("figure"), c = document.createElement("canvas"), cap = document.createElement("figcaption");
    put(c, Sphere.shade(m, 260, lit(st.shape)), 260, 260); cap.textContent = i ? "Version " + i : "What you have"; f.title = i ? "Use this one" : "Keep what you have"; f.append(c, cap); f.onclick = () => (i ? useP(list[i]) : (closeVary(), draw())); box.append(f);
  }
  status("Click the version you like.", "ok");
}
// ---------- Custom packing (2.2) ----------
function buildCustom() {
  const box = $("custom"); box.innerHTML = ""; if (st.target !== "custom") return;
  const el = document.createElement("div"), h = document.createElement("h2"), note = document.createElement("div"); el.className = "card"; h.textContent = "Custom packing"; note.className = "note"; note.textContent = "One block per file. Pick the map that goes in each colour channel."; el.append(h, note);
  const save = () => { if (hist) hist.touch(); };
  st.custom.forEach((f, i) => {
    const b = document.createElement("div"); b.className = "packfile";
    const name = document.createElement("input"); name.type = "text"; name.value = f.name; name.maxLength = 30; name.title = "The end of the file name."; name.onchange = () => { f.name = name.value.trim() || "Map" + (i + 1); name.value = f.name; save(); };
    const bits = document.createElement("select"); bits.append(new Option("8-bit", 8), new Option("16-bit", 16)); bits.value = f.bits; bits.title = "16-bit keeps smooth slopes in height and normal maps."; bits.onchange = () => { f.bits = +bits.value; save(); };
    const del = document.createElement("button"); del.textContent = "\u00d7"; del.title = "Remove this file"; del.disabled = st.custom.length < 2; del.onclick = () => { st.custom.splice(i, 1); buildCustom(); save(); };
    const top = document.createElement("div"); top.className = "packtop"; top.append(name, bits, del); b.append(top);
    for (const [k, label] of [["r", "Red"], ["g", "Green"], ["b", "Blue"], ["a", "Alpha"]]) {
      const lab = document.createElement("label"), sp = document.createElement("span"), sel = document.createElement("select"); lab.className = "field"; lab.title = "What goes in the " + label.toLowerCase() + " channel."; sp.textContent = label;
      if (k === "a") sel.append(new Option("No alpha", "off")); for (const [id, n] of Targets.SOURCES) sel.append(new Option(n, id)); sel.value = f[k]; sel.onchange = () => { f[k] = sel.value; save(); }; lab.append(sp, sel); b.append(lab);
    }
    el.append(b);
  });
  const add = document.createElement("button"); add.textContent = "Add file"; add.title = "Another file, up to 12."; add.disabled = st.custom.length >= 12; add.onclick = () => { st.custom.push({ name: "Map" + (st.custom.length + 1), r: "height", g: "height", b: "height", a: "off", bits: 8 }); buildCustom(); save(); };
  el.append(add); box.append(el);
}
function buildTargets() {
  const sel = $("target");
  for (const [k, t] of Object.entries(Targets.TARGETS)) { const o = document.createElement("option"); o.value = k; o.textContent = t.name; o.title = t.note; sel.appendChild(o); }
  sel.value = st.target; sel.onchange = () => { st.target = sel.value; buildCustom(); if (st.target === "custom") $("custom").scrollIntoView({ block: "nearest" }); };
  $("size").onchange = () => { st.size = +$("size").value; };
}

// ---------- export ----------
function exportSize(full) { return st.size || (st.P.source.square ? Math.min(full.w, full.h) : full.w); }
async function writeSet(full, name, target, dir, plainFrame, lab) {
  const P = JSON.parse(JSON.stringify(st.P)); P.normal.directx = false;   // built OpenGL-style; targets flip green themselves
  if (plainFrame) P.straight.corners = null;   // a folder of photos: the pinned corners fit only the open photo
  const src = frame(full, P.straight, false), m = M.make(src, P, exportSize(src), await depthFor(full, P)), n = m.w * m.h, T = Targets.TARGETS[target], files = [];
  markAlbedo(m);
  if (T.model) { const file = path.join(dir, Targets.slug(name) + ".glb"); await ipcRenderer.invoke("fs:write", file, GLB.encode(m, name, { shape: st.shape, tiles: st.tiles })); files.push(file); }
  for (const [suffix, ch, bits, fn, when] of T.custom ? Targets.customFiles(st.custom) : T.files) {
    if (when && !when(m)) continue;
    const file = path.join(dir, Targets.fileName(target, name, suffix));
    await ipcRenderer.invoke("fs:write", file, PNG.encode(fn(m, n), m.w, m.h, ch, bits)); files.push(file); await tick();
  }
  if (T.block) return files;   // a resource pack folder holds only its textures
  const info = { app: "Material Lab 2.2", source: path.basename(st.img ? st.img.file || "" : ""), target: T.name, size: [m.w, m.h], normal: target === "unreal" ? "DirectX" : target === "all" || target === "custom" ? "see file names" : "OpenGL", settings: P };
  if (lab) info.lab = { id: lab };   // Pixel Scape shows a linked material once, from Documents/Lab
  await ipcRenderer.invoke("fs:write", path.join(dir, Targets.TARGETS[target].plain ? "material.json" : Targets.slug(name) + "_material.json"), JSON.stringify(info, null, 2));
  return files;
}
async function guarded(label, fn) {
  if (!st.img) { status("Open a photo first.", "err"); return; }
  await whenIdle(); status(label + "...", "busy"); await tick();
  try { await fn(); } catch (e) { console.error(e); status(label + " failed: " + reason(e), "err"); }
}
async function exportTo(dir) {
  const out = path.join(dir, Targets.slug(st.img.name) + "-" + st.target);
  const files = await writeSet(st.img.full, st.img.name, st.target, out);
  status("Saved " + files.length + " maps for " + Targets.TARGETS[st.target].name + " to " + out, "ok");
  return out;
}
// Send to Pixel Scape: a linked item in Documents/Lab (sending it again updates every object that wears it) and the plain
// folder in Documents/Pixel Scape that versions before the link read. Photo and settings go along, for Reopen sent.
const ROLES = { albedo: "colour", normal: "normal", height: "height", roughness: "rough", metallic: "metal", ao: "ao" };
async function sendPixelScape(docs) {
  docs = docs || await ipcRenderer.invoke("app:documents");
  const im = st.img, id = im.lab || LAB.newId(), dir = Targets.pixelScapeDir(docs, im.name), settings = JSON.parse(JSON.stringify(st.P));
  const files = await writeSet(im.full, im.name, "pixelscape", dir, false, id);
  const parts = files.map((f) => { const n = path.basename(f); return { role: ROLES[n.replace(/\.png$/, "")], name: n, copy: f }; });
  if (im.file && fs.existsSync(im.file)) parts.push({ role: "photo", name: "photo" + path.extname(im.file).toLowerCase(), copy: im.file });
  const r = await LAB.send({ docs, id, kind: "material", name: im.name, from: { app: "material-lab", version: await ipcRenderer.invoke("app:version") }, files: parts, settings: { P: settings, size: st.size } }, "pixel-scape");
  im.lab = id; status(r.text, "ok"); listSent(docs).catch(() => {});
  return { dir, opened: r.opened, card: r.card };
}
// ---------- materials sent before ----------
let sent = [];
async function listSent(docs) {
  sent = LAB.list(docs || await ipcRenderer.invoke("app:documents"), "material").filter((c) => c.file("photo") && c.settings.P);
  const sel = $("reopen"); sel.length = 1; for (const c of sent) sel.append(new Option(c.name + (c.changed ? ", " + new Date(c.changed).toLocaleDateString() : ""), c.id)); sel.value = ""; sel.disabled = !sent.length;
}
async function reopen(id) {
  const c = typeof id === "string" ? sent.find((x) => x.id === id) : id; if (!c) return;
  status("Opening " + c.name + "...", "busy");
  const full = await decode(await ipcRenderer.invoke("fs:read", c.file("photo")));
  setImage(full, c.name, c.file("photo")); st.img.lab = c.id;
  const straight = c.settings.P.straight, P = readLook(c.settings.P); P.look = String(c.settings.P.look || P.look); P.straight = readCard(CARDS.find((x) => x.id === "straight"), straight, Straighten.defaults());
  if (straight && Straighten.okCorners(straight.corners)) P.straight.corners = straight.corners.map((q) => q.slice());
  if ([...$("size").options].some((o) => o.value === String(c.settings.size))) { st.size = +c.settings.size; $("size").value = String(st.size); }
  st.look = Math.max(0, M.LOOKS.findIndex(([n]) => n === P.look)); $("look").value = st.look; useP(P); if (hist) hist.reset();
  await whenIdle(); status("Opened " + c.name + ". Send it again and it updates in Pixel Scape.", "ok");
}
async function batch(dir) {
  const list = await ipcRenderer.invoke("fs:images", dir), out = path.join(dir, OUT_DIR); let done = 0;
  for (const f of list) {
    status("Batch " + (done + 1) + " / " + list.length + ": " + path.basename(f), "busy"); await tick();
    const full = await decode(await ipcRenderer.invoke("fs:read", f)), name = path.basename(f).replace(/\.[^.]+$/, "");
    await writeSet(full, name, st.target, path.join(out, Targets.slug(name) + "-" + st.target), true); done++;
  }
  status("Batch done: " + done + " material(s) in " + out, "ok");
  return out;
}

// ---------- wiring ----------
function wire() {
  $("openBtn").onclick = async () => { const f = await ipcRenderer.invoke("dlg:open", {}); if (f) openImage(f[0]); };
  $("exportBtn").onclick = () => guarded("Exporting", async () => { const d = await ipcRenderer.invoke("dlg:dir", { title: "Export maps into folder" }); if (d) ipcRenderer.invoke("shell:show", await exportTo(d)); else status("Export cancelled.", "ok"); });
  $("psBtn").onclick = () => guarded("Sending to Pixel Scape", async () => { const r = await sendPixelScape(); if (!r.opened) ipcRenderer.invoke("shell:show", r.dir); });
  $("reopen").onfocus = () => listSent().catch(() => {}); $("reopen").onchange = () => reopen($("reopen").value).catch((e) => status("Could not open it: " + reason(e), "err")); listSent().catch(() => {});
  $("batchBtn").onclick = async () => { const d = await ipcRenderer.invoke("dlg:dir", { title: "Folder of photos" }); if (d) { await whenIdle(); try { ipcRenderer.invoke("shell:show", await batch(d)); } catch (e) { status("Batch failed: " + reason(e), "err"); } } };
  $("surpriseBtn").onclick = () => useP(another()); $("gridBtn").onclick = () => variations().catch((e) => status("Variations failed: " + reason(e), "err"));
  $("wild").oninput = () => { $("wildOut").textContent = $("wild").value; };
  $("resetBtn").onclick = () => selectLook(st.look);
  const hold = (v) => () => { st.holding = v; draw(); };
  $("compareBtn").onmousedown = hold(true); $("compareBtn").onmouseup = hold(false); $("compareBtn").onmouseleave = hold(false);
  // drag on the lit views moves the light
  const cv = $("view"); let dragging = false;
  let from = null, corner = -1;
  const at = (e) => { const r = cv.getBoundingClientRect(); return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))]; };
  const move = (e) => {
    if (corner >= 0) { const c = (st.P.straight.corners || SQUARE).map((p) => p.slice()); c[corner] = at(e); if (Straighten.okCorners(c)) { st.P.straight.corners = c; drawPhoto(); } return; }
    if (st.drag === "turn" && st.view === "sphere") { st.turned = true; st.yaw = from.yaw + (e.clientX - from.x) / 150; st.pitch = Math.max(-1.4, Math.min(1.4, from.pitch + (e.clientY - from.y) / 150)); return draw(); }
    const r = cv.getBoundingClientRect(); st.light = { x: Math.max(-1, Math.min(1, (e.clientX - r.left) / r.width * 2 - 1)), y: Math.max(-1, Math.min(1, (e.clientY - r.top) / r.height * 2 - 1)) }; draw();
  };
  cv.onmousedown = (e) => {
    if (st.view === "photo") { const p = at(e), r = cv.getBoundingClientRect(), d = (st.P.straight.corners || SQUARE).map((c) => Math.hypot((c[0] - p[0]) * r.width, (c[1] - p[1]) * r.height)), near = Math.min(...d); if (near < 60) { corner = d.indexOf(near); dragging = true; } }
    if (st.view === "sphere" || st.view === "flat") { from = { x: e.clientX, y: e.clientY, yaw: st.yaw, pitch: st.pitch }; dragging = turning = true; move(e); }
  };
  window.addEventListener("mousemove", (e) => { if (dragging) move(e); });
  window.addEventListener("mouseup", () => { if (!dragging) return; dragging = false; if (corner >= 0) { corner = -1; buildCards(); schedule(); } if (turning) { turning = false; draw(); } });
  // drag and drop
  document.addEventListener("dragover", (e) => { e.preventDefault(); document.body.classList.add("dragging"); });
  document.addEventListener("dragleave", (e) => { if (!e.relatedTarget) document.body.classList.remove("dragging"); });
  document.addEventListener("drop", (e) => {
    e.preventDefault(); document.body.classList.remove("dragging");
    const f = e.dataTransfer.files[0]; if (f) openImage(require("electron").webUtils ? require("electron").webUtils.getPathForFile(f) : f.path);
  });
}

buildLooks(); buildCards(); buildViews(); buildTargets(); wire();
// Lab licence (2.0): Licence button + trial banner; past the trial the colour map carries a small mark
const LIC = require(path.join(SRC, "licence", "licence-ui.js")).mount({ app: "material", parent: document.querySelector(".file-actions"), accent: "#ff7eb6" });
function markAlbedo(m) {
  if (!LIC.marking()) return;
  const n = m.w * m.h, px = M.toRGBA(m.albedo, 3, n);
  LIC.markRGBA(px, m.w, m.h);
  for (let i = 0; i < n; i++) { m.albedo[i * 3] = px[i * 4] / 255; m.albedo[i * 3 + 1] = px[i * 4 + 1] / 255; m.albedo[i * 3 + 2] = px[i * 4 + 2] / 255; }
}

// ---------- undo / redo + My looks (2.1) ----------
hist = StateUI.mountHistory({
  parent: $("shared"), status: (m) => status(m, "ok"),
  get: () => ({ look: st.look, P: st.P, custom: st.custom }),
  set(s) { st.look = s.look; st.P = s.P; st.custom = s.custom; $("look").value = s.look; closeVary(); buildCards(); buildCustom(); schedule(); }
});
// a saved or imported look -> settings: anything missing or out of range falls back to the default
function readCard(c, from, to) {
  for (const it of c.items) {
    const v = from && from[it.k];
    if (it.kind === "num" ? typeof v === "number" && v >= it.min && v <= it.max : it.kind === "bool" ? typeof v === "boolean" : it.kind === "color" ? /^#[0-9a-f]{6}$/i.test(v) : it.options.includes(v)) to[it.k] = v;
  }
  return to;
}
function readLook(p) {
  const P = M.defaults();
  for (const c of CARDS) if (c.id !== "straight") readCard(c, p && p[c.id], P[c.id]);   // framing belongs to the photo
  return P;
}
const isMaterial = (e) => !!e.p && (!e.tool || e.tool === "material") && CARDS.some((c) => e.p[c.id]);
const LOOK_FILE = [{ name: "Looks", extensions: ["json"] }];
const ready = Promise.all([ipcRenderer.invoke("app:userData"), ipcRenderer.invoke("app:documents")]).then(([dir, docs]) => StateUI.mountLooks({
  parent: $("shared"), file: path.join(dir, "my-looks.json"), status,
  shared: { dir: path.join(docs, "Lab", "Looks"), app: "Material Lab", files: { "material-lab": "material" }, fileOf: () => "material-lab", check: (e) => (isMaterial(e) ? e : null) },
  current: (name) => ({ name, tool: "material", p: JSON.parse(JSON.stringify(st.P)) }),
  apply(e) { st.P = Object.assign(readLook(e.p), { look: e.name, straight: st.P.straight }); st.look = Math.max(0, M.LOOKS.findIndex(([n]) => n === e.p.look)); $("look").value = st.look; buildCards(); schedule(); },
  async doExport(list) { const f = await ipcRenderer.invoke("dlg:save", { title: "Export looks", name: "material-lab-looks.json", filters: LOOK_FILE }); if (!f) return ""; await ipcRenderer.invoke("fs:write", f, JSON.stringify(list, null, 1)); return "Saved " + list.length + " look(s) to " + path.basename(f); },
  async doImport() { const f = await ipcRenderer.invoke("dlg:open", { title: "Import looks", filters: LOOK_FILE }); return f ? { looks: StateUI.Looks.parse(new TextDecoder().decode(await ipcRenderer.invoke("fs:read", f[0]))).filter(isMaterial) } : null; }
}));
// 2.1 check in the real app (ML_STATE=1): undo / redo and My looks
async function stateSelftest() {
  const ok = (c, m) => { if (!c) throw new Error("state check: " + m); }, sig = () => JSON.stringify(st.P);
  const dial = () => $("cards").querySelectorAll("details")[1].querySelector("input[type=range]");   // the first card is the framing, which looks leave alone
  const key = (k, shift) => document.body.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: k, ctrlKey: true, shiftKey: !!shift, cancelable: true }));
  hist.reset(); const a = sig(), r = dial();
  for (const v of [10, 30, 77]) { r.value = v; r.dispatchEvent(new Event("input")); } hist.commit(); const b = sig(); ok(a !== b && hist.steps === 2, "a drag is one step");
  $("look").value = 1; $("look").onchange(); hist.commit(); ok(sig() !== b, "look changed");
  key("z"); ok(sig() === b && dial().value === "77", "undo look"); key("z"); ok(sig() === a, "undo dial"); key("y"); ok(sig() === b, "redo");
  await ready; $("myName").value = "Check look"; $("mySave").click(); $("look").value = 2; $("look").onchange();
  $("myLook").value = [...$("myLook").options].find((x) => x.textContent === "Check look").value; await $("myLook").onchange();
  ok(JSON.stringify({ ...st.P, look: "" }) === JSON.stringify({ ...JSON.parse(b), look: "" }), "saved look comes back"); await whenIdle(); $("myLooks").open = true;
  return "undo and looks ok ";
}

// 2.2 check in the real app (ML_MAX=dir): framing, typed values, variations, every target written to dir
async function maxSelftest(dir) {
  const ok = (c, m) => { if (!c) throw new Error("2.2 check: " + m); }, before = st.maps.albedo;
  setView("photo"); const cv = $("view"), r = cv.getBoundingClientRect(), go = (type, el, x, y) => el.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: r.left + x * r.width, clientY: r.top + y * r.height }));
  go("mousedown", cv, 0.01, 0.01); go("mousemove", window, 0.2, 0.15); go("mouseup", window, 0.2, 0.15); await whenIdle();
  const c = st.P.straight.corners; ok(c && Math.abs(c[0][0] - 0.2) < 0.02 && Math.abs(c[0][1] - 0.15) < 0.02 && c[2][0] === 1, "corner drag"); ok(st.maps.albedo !== before, "framing changes the maps");
  selectLook(2, true); await whenIdle(); ok(st.P.straight.corners === c, "a look keeps the framing");
  const row = (t) => [...$("cards").querySelectorAll("label.field")].find((l) => l.firstChild.textContent === t), box = row("Hue").querySelector(".exact");
  box.value = "999"; box.onchange(); ok(st.P.colour.hue === 180 && row("Hue").querySelector("[type=range]").value === "180", "typed value stops at the end of the dial"); row("Hue").firstChild.ondblclick(); ok(st.P.colour.hue === 0, "double-click goes back");
  await whenIdle(); const was = JSON.stringify(st.P); await variations(); ok($("varyGrid").querySelectorAll("figure").length === 10, "ten pictures"); $("varyGrid").querySelectorAll("figure")[4].click(); await whenIdle(); ok(JSON.stringify(st.P) !== was && $("varyGrid").hidden, "variation used");
  hist.commit();
  Object.assign(st.P.emit, { mode: "Low areas" }); Object.assign(st.P.cut, { mode: "Dark areas" }); st.P.wear.amount = 40; st.size = 256;
  for (const [id, T] of Object.entries(Targets.TARGETS)) { st.target = id; const sub = await exportTo(dir); const n = require("fs").readdirSync(sub).filter((f) => /\.(png|glb)$/.test(f)).length, want = T.model ? 1 : T.custom ? st.custom.length : T.files.length; ok(n === want, id + ": " + n + " files, expected " + want); }
  return "2.2 ok, " + Object.keys(Targets.TARGETS).length + " targets ";
}
// Lab Studio's Home opens a material here again (Lab Link, shared/lab-link/README.md)
const inbox = ipcRenderer.invoke("app:documents").then((docs) => LAB.receive({ docs, app: "material-lab", busy: () => running, fail: (m) => status(m, "err"),
  async take(card) {
    if (card.kind !== "material" || !card.file("photo") || !card.settings.P) throw new Error(card.name + " has no photo and settings to open here.");
    if (st.img && !(await LinkUI.ask("Material from the library: " + card.name, { help: "Open it here with its photo and settings. It replaces the photo that is open." }))) return "later";
    await whenIdle(); await reopen(card);
  } }));
// headless self-test (see main.js)
window.__ml = { st, whenIdle, selectLook, sendPixelScape, reopen, listSent, useP,
  async selftest(o) {
    if (o.image) await openImage(o.image);
    if (o.look) { const i = M.LOOKS.findIndex(([n]) => n.toLowerCase() === o.look.toLowerCase()); if (i >= 0) selectLook(i); }
    if (o.set) { for (const k of Object.keys(o.set)) Object.assign(st.P[k], o.set[k]); buildCards(); schedule(); }
    await whenIdle();
    const checked = (o.state ? await stateSelftest() : "") + (o.max ? await maxSelftest(o.max) : "");
    if (o.target) { st.target = o.target; $("target").value = o.target; }
    if (o.exportDir) await exportTo(o.exportDir);
    if (o.docs) await sendPixelScape(o.docs);
    if (o.batchDir) await batch(o.batchDir);
    setView(o.view || "maps"); await tick();
    return checked + (LIC.state().status + " ") + (st.img ? "ok " + st.maps.w + "x" + st.maps.h + " " + st.P.look : "ok (no image)");
  }
};
