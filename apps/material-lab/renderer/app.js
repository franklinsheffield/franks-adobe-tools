"use strict";
// Material Lab renderer: photo -> tileable PBR maps, live preview (maps grid, single map, 2x2 tile, lit sphere / tile), export.
const { ipcRenderer } = require("electron");
const path = require("path");
const SRC = path.join(__dirname, "..", "src");
const M = require(path.join(SRC, "material.js"));
const { CARDS } = require(path.join(SRC, "schema.js"));
const Targets = require(path.join(SRC, "targets.js"));
const PNG = require(path.join(SRC, "png.js"));
const Sphere = require(path.join(SRC, "sphere.js"));

const StateUI = require(path.join(SRC, "state", "state-ui.js"));

const $ = (id) => document.getElementById(id);
const PREVIEW = 512, FULL_MAX = 8192, OUT_DIR = "Material Lab";
const VIEWS = [["maps", "Maps"], ["albedo", "Albedo"], ["normal", "Normal"], ["height", "Height"], ["rough", "Rough"], ["metal", "Metal"], ["ao", "AO"], ["curv", "Curve"], ["tile", "Tile 3x3"], ["sphere", "Sphere"], ["flat", "Lit tile"]];
const st = { img: null, look: 0, P: M.lookSettings(0), view: "maps", maps: null, light: { x: -0.5, y: -0.6 }, target: "blender", size: 1024, holding: false };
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
function setImage(full, name, file) { st.img = { full, name, file }; $("drop").classList.add("hidden"); schedule(); }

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
      st.maps = M.make(st.img.full, st.P, PREVIEW); draw();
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
  if (st.holding) { const s = M.prepare(st.img.full, PREVIEW, st.P.source.square); put(cv, M.toRGBA(s.rgb, 3, s.w * s.h), s.w, s.h); grid.hidden = true; cv.hidden = false; return; }
  grid.hidden = st.view !== "maps"; cv.hidden = st.view === "maps";
  cv.classList.toggle("drag", st.view === "sphere" || st.view === "flat");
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
    put(cv, Sphere.shade(m, 512, { light: st.light, shape: st.view === "flat" ? "flat" : "sphere", tiles: st.view === "flat" ? 1 : 2 }), 512, 512);
  } else put(cv, mapRGBA(st.view), m.w, m.h);
}
function setView(v) { st.view = v; [...$("views").children].forEach((b) => b.classList.toggle("on", b.dataset.v === v)); draw(); }

// ---------- side panel ----------
function buildLooks() {
  const sel = $("look"); sel.innerHTML = "";
  M.LOOKS.forEach(([name], i) => { const o = document.createElement("option"); o.value = i; o.textContent = name; sel.appendChild(o); });
  sel.value = st.look;
  sel.onchange = () => selectLook(+sel.value);
}
function selectLook(i) { st.look = i; st.P = M.lookSettings(i); $("look").value = i; buildCards(); schedule(); }
const shut = new Set();
function buildCards() {
  const box = $("cards"); box.innerHTML = "";
  for (const card of CARDS) {
    const el = document.createElement("details"); el.className = "card"; el.open = !shut.has(card.id);   // cards stay as you left them, also after an undo
    el.ontoggle = () => { shut[el.open ? "delete" : "add"](card.id); };
    const sum = document.createElement("summary"); sum.textContent = card.title; el.appendChild(sum);
    if (card.note) { const p = document.createElement("div"); p.className = "note"; p.textContent = card.note; el.appendChild(p); }
    for (const it of card.items) {
      const obj = st.P[card.id], lab = document.createElement("label"); lab.title = it.help;
      if (it.kind === "bool") {
        lab.className = "switch";
        const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = !!obj[it.k];
        cb.onchange = () => { obj[it.k] = cb.checked; schedule(); };
        lab.append(cb, document.createTextNode(it.label));
      } else if (it.kind === "choice") {
        lab.className = "field";
        const sp = document.createElement("span"); sp.textContent = it.label;
        const sel = document.createElement("select"); it.options.forEach((o) => { const op = document.createElement("option"); op.textContent = o; sel.appendChild(op); }); sel.value = obj[it.k];
        sel.onchange = () => { obj[it.k] = sel.value; schedule(); };
        lab.append(sp, sel);
      } else {
        lab.className = "field";
        const sp = document.createElement("span"); sp.textContent = it.label;
        const r = document.createElement("input"); r.type = "range"; r.min = it.min; r.max = it.max; r.value = obj[it.k];
        const out = document.createElement("output"); out.textContent = obj[it.k] + (it.unit || "");
        r.addEventListener("wheel", (e) => { e.preventDefault(); $("side").scrollTop += e.deltaY; }, { passive: false });   // rule: the wheel scrolls the panel, never a control
        r.oninput = () => { obj[it.k] = +r.value; out.textContent = r.value + (it.unit || ""); schedule(); };
        lab.append(sp, r, out);
      }
      el.appendChild(lab);
    }
    box.appendChild(el);
  }
}
function buildViews() {
  const box = $("views");
  for (const [v, name] of VIEWS) { const b = document.createElement("button"); b.dataset.v = v; b.textContent = name; b.onclick = () => setView(v); box.appendChild(b); }
  setView(st.view);
}
function buildTargets() {
  const sel = $("target");
  for (const [k, t] of Object.entries(Targets.TARGETS)) { const o = document.createElement("option"); o.value = k; o.textContent = t.name; o.title = t.note; sel.appendChild(o); }
  sel.value = st.target; sel.onchange = () => { st.target = sel.value; };
  $("size").onchange = () => { st.size = +$("size").value; };
}

// ---------- export ----------
function exportSize(full) { return st.size || (st.P.source.square ? Math.min(full.w, full.h) : full.w); }
async function writeSet(full, name, target, dir) {
  const P = JSON.parse(JSON.stringify(st.P)); P.normal.directx = false;   // built OpenGL-style; targets flip green themselves
  const m = M.make(full, P, exportSize(full)), n = m.w * m.h, T = Targets.TARGETS[target], files = [];
  markAlbedo(m);
  for (const [suffix, ch, bits, fn] of T.files) {
    const file = path.join(dir, Targets.fileName(target, name, suffix));
    await ipcRenderer.invoke("fs:write", file, PNG.encode(fn(m, n), m.w, m.h, ch, bits)); files.push(file); await tick();
  }
  const info = { app: "Material Lab 2.1", source: path.basename(st.img ? st.img.file || "" : ""), target: T.name, size: [m.w, m.h], normal: target === "unreal" ? "DirectX" : "OpenGL", settings: P };
  await ipcRenderer.invoke("fs:write", path.join(dir, Targets.TARGETS[target].plain ? "material.json" : Targets.slug(name) + "_material.json"), JSON.stringify(info, null, 2));
  return files;
}
async function guarded(label, fn) {
  if (!st.img) { status("Open a photo first.", "err"); return; }
  await whenIdle(); status(label + "...", "busy"); await tick();
  try { await fn(); } catch (e) { console.error(e); status(label + " failed: " + e.message, "err"); }
}
async function exportTo(dir) {
  const out = path.join(dir, Targets.slug(st.img.name) + "-" + st.target);
  const files = await writeSet(st.img.full, st.img.name, st.target, out);
  status("Saved " + files.length + " maps for " + Targets.TARGETS[st.target].name + " to " + out, "ok");
  return out;
}
async function sendPixelScape(docs) {
  const dir = Targets.pixelScapeDir(docs || await ipcRenderer.invoke("app:documents"), st.img.name);
  const files = await writeSet(st.img.full, st.img.name, "pixelscape", dir);
  status("Sent " + files.length + " maps to Pixel Scape: Library > Shaders > " + path.basename(dir), "ok");
  return dir;
}
async function batch(dir) {
  const list = await ipcRenderer.invoke("fs:images", dir), out = path.join(dir, OUT_DIR); let done = 0;
  for (const f of list) {
    status("Batch " + (done + 1) + " / " + list.length + ": " + path.basename(f), "busy"); await tick();
    const full = await decode(await ipcRenderer.invoke("fs:read", f)), name = path.basename(f).replace(/\.[^.]+$/, "");
    await writeSet(full, name, st.target, path.join(out, Targets.slug(name) + "-" + st.target)); done++;
  }
  status("Batch done: " + done + " material(s) in " + out, "ok");
  return out;
}

// ---------- wiring ----------
function wire() {
  $("openBtn").onclick = async () => { const f = await ipcRenderer.invoke("dlg:open", {}); if (f) openImage(f[0]); };
  $("exportBtn").onclick = () => guarded("Exporting", async () => { const d = await ipcRenderer.invoke("dlg:dir", { title: "Export maps into folder" }); if (d) ipcRenderer.invoke("shell:show", await exportTo(d)); else status("Export cancelled.", "ok"); });
  $("psBtn").onclick = () => guarded("Sending to Pixel Scape", async () => { ipcRenderer.invoke("shell:show", await sendPixelScape()); });
  $("batchBtn").onclick = async () => { const d = await ipcRenderer.invoke("dlg:dir", { title: "Folder of photos" }); if (d) { await whenIdle(); try { ipcRenderer.invoke("shell:show", await batch(d)); } catch (e) { status("Batch failed: " + e.message, "err"); } } };
  $("resetBtn").onclick = () => selectLook(st.look);
  const hold = (v) => () => { st.holding = v; draw(); };
  $("compareBtn").onmousedown = hold(true); $("compareBtn").onmouseup = hold(false); $("compareBtn").onmouseleave = hold(false);
  // drag on the lit views moves the light
  const cv = $("view"); let dragging = false;
  const move = (e) => { const r = cv.getBoundingClientRect(); st.light = { x: Math.max(-1, Math.min(1, (e.clientX - r.left) / r.width * 2 - 1)), y: Math.max(-1, Math.min(1, (e.clientY - r.top) / r.height * 2 - 1)) }; draw(); };
  cv.onmousedown = (e) => { if (st.view === "sphere" || st.view === "flat") { dragging = true; move(e); } };
  window.addEventListener("mousemove", (e) => { if (dragging) move(e); });
  window.addEventListener("mouseup", () => { dragging = false; });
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
  get: () => ({ look: st.look, P: st.P }),
  set(s) { st.look = s.look; st.P = s.P; $("look").value = s.look; buildCards(); schedule(); }
});
// a saved or imported look -> settings: anything missing or out of range falls back to the default
function readLook(p) {
  const P = M.defaults();
  for (const c of CARDS) for (const it of c.items) {
    const v = p && p[c.id] && p[c.id][it.k];
    if (it.kind === "num" ? typeof v === "number" && v >= it.min && v <= it.max : it.kind === "bool" ? typeof v === "boolean" : it.options.includes(v)) P[c.id][it.k] = v;
  }
  return P;
}
const LOOK_FILE = [{ name: "Looks", extensions: ["json"] }];
const ready = ipcRenderer.invoke("app:userData").then((dir) => StateUI.mountLooks({
  parent: $("shared"), file: path.join(dir, "my-looks.json"), status,
  current: (name) => ({ name, tool: "material", p: JSON.parse(JSON.stringify(st.P)) }),
  apply(e) { st.P = Object.assign(readLook(e.p), { look: e.name }); st.look = Math.max(0, M.LOOKS.findIndex(([n]) => n === e.p.look)); $("look").value = st.look; buildCards(); schedule(); },
  async doExport(list) { const f = await ipcRenderer.invoke("dlg:save", { title: "Export looks", name: "material-lab-looks.json", filters: LOOK_FILE }); if (!f) return ""; await ipcRenderer.invoke("fs:write", f, JSON.stringify(list, null, 1)); return "Saved " + list.length + " look(s) to " + path.basename(f); },
  async doImport() { const f = await ipcRenderer.invoke("dlg:open", { title: "Import looks", filters: LOOK_FILE }); return f ? { looks: StateUI.Looks.parse(new TextDecoder().decode(await ipcRenderer.invoke("fs:read", f[0]))).filter((e) => e.p && (!e.tool || e.tool === "material") && CARDS.some((c) => e.p[c.id])) } : null; }
}));
// 2.1 check in the real app (ML_STATE=1): undo / redo and My looks
async function stateSelftest() {
  const ok = (c, m) => { if (!c) throw new Error("state check: " + m); }, sig = () => JSON.stringify(st.P);
  const key = (k, shift) => document.body.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: k, ctrlKey: true, shiftKey: !!shift, cancelable: true }));
  hist.reset(); const a = sig(), r = $("cards").querySelector("input[type=range]");
  for (const v of [10, 30, 77]) { r.value = v; r.dispatchEvent(new Event("input")); } hist.commit(); const b = sig(); ok(a !== b && hist.steps === 2, "a drag is one step");
  $("look").value = 1; $("look").onchange(); hist.commit(); ok(sig() !== b, "look changed");
  key("z"); ok(sig() === b && $("cards").querySelector("input[type=range]").value === "77", "undo look"); key("z"); ok(sig() === a, "undo dial"); key("y"); ok(sig() === b, "redo");
  await ready; $("myName").value = "Check look"; $("mySave").click(); $("look").value = 2; $("look").onchange();
  $("myLook").value = [...$("myLook").options].find((x) => x.textContent === "Check look").value; await $("myLook").onchange();
  ok(JSON.stringify({ ...st.P, look: "" }) === JSON.stringify({ ...JSON.parse(b), look: "" }), "saved look comes back"); await whenIdle(); $("myLooks").open = true;
  return "undo and looks ok ";
}

// headless self-test (see main.js)
window.__ml = {
  async selftest(o) {
    if (o.image) await openImage(o.image);
    if (o.look) { const i = M.LOOKS.findIndex(([n]) => n.toLowerCase() === o.look.toLowerCase()); if (i >= 0) selectLook(i); }
    if (o.set) { for (const k of Object.keys(o.set)) Object.assign(st.P[k], o.set[k]); buildCards(); schedule(); }
    await whenIdle();
    const checked = o.state ? await stateSelftest() : "";
    if (o.target) { st.target = o.target; $("target").value = o.target; }
    if (o.exportDir) await exportTo(o.exportDir);
    if (o.docs) await sendPixelScape(o.docs);
    if (o.batchDir) await batch(o.batchDir);
    setView(o.view || "maps"); await tick();
    return checked + (LIC.state().status + " ") + (st.img ? "ok " + st.maps.w + "x" + st.maps.h + " " + st.P.look : "ok (no image)");
  }
};
