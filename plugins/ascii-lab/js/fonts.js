"use strict";
// ======================================================================
// ASCII Lab font picker. The 4 built-in pixel fonts (core/ascii3.js) plus any font
// installed in Photoshop. UXP cannot draw system fonts, so Photoshop draws the
// character set once in a hidden document (one text layer, one line per character,
// fixed leading); the pixels are cut into a grey glyph sheet ("master", 64 px tall),
// kept in memory and cached in the plugin's data folder.
// Pure part (Node-safe): addMaster, resolve(fontId, cellPx) -> a registered bitmap
// font at that size, coverage-checked; options(); isMono(name).
// Photoshop part: listInstalled(), renderSheet(font) (needs executeAsModal).
// ======================================================================
const A3 = require("../core/ascii3.js");

const CHARS = " !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~";
const MASTER_H = 64;
const MONO_RX = /mono|courier|consol|menlo|monaco|code|typewriter|fixed|terminal|ocr|andale|lucida console|source code|fira code|jetbrains|ibm plex mono|sf mono|space mono|roboto mono|overpass mono|inconsolata|hack|anonymous/i;
const isMono = (name) => MONO_RX.test(String(name || ""));

const masters = {};        // fontId -> { id, name, ps, w, h, glyphs: { ch: Uint8Array grey 0..255 } }
const errors = {};         // fontId -> message
let installed = [];        // [{ id, name, ps, mono }]
let showAll = false, search = "";
const selects = [];        // live <select>s that list fonts (rebuilt when the list changes)

const BUILTIN = A3.FONTS.filter((f) => !f.ext).map((f) => ({ v: f.id, l: f.name }));
const OPTS = BUILTIN.slice();
function rebuildOptions() {
  const q = search.trim().toLowerCase();
  const list = installed.filter((f) => (showAll || f.mono) && (!q || f.name.toLowerCase().indexOf(q) >= 0));
  OPTS.length = 0;
  BUILTIN.forEach((o) => OPTS.push(o));
  list.slice(0, 400).forEach((f) => OPTS.push({ v: f.id, l: f.name }));
  for (const s of selects) {
    while (s.sel.firstChild) s.sel.removeChild(s.sel.firstChild);
    OPTS.forEach((o) => { const op = s.doc.createElement("option"); op.value = o.v; op.textContent = o.l; s.sel.appendChild(op); });
    s.refresh();
  }
}
const options = () => OPTS;
const isExt = (id) => typeof id === "string" && id.indexOf("ps:") === 0;

// ---- pure: master sheet -> bitmap font at a cell size --------------------------
function addMaster(m) {
  if (!m || !m.id || !m.glyphs) throw new Error("addMaster needs id and glyphs");
  masters[m.id] = m; delete errors[m.id];
  Object.keys(derived).forEach((k) => { if (k.indexOf(m.id + "@") === 0) { A3.unregisterFont(derived[k]); delete derived[k]; } });
  return m;
}
const derived = {};
// cellPx = the cell height asked for; the glyph is drawn 1 px smaller (the engine adds the gap)
function resolve(fontId, cellPx) {
  if (!isExt(fontId)) return fontId;
  const m = masters[fontId];
  if (!m) return "classic";
  const h = Math.max(4, Math.round(cellPx) - 1), key = fontId + "@" + h;
  if (derived[key]) return derived[key];
  const w = Math.max(2, Math.round(m.w * h / m.h)), glyphs = {};
  for (const ch of Object.keys(m.glyphs)) {
    const g = m.glyphs[ch], b = new Uint8Array(w * h);
    let any = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const sy0 = Math.floor(y * m.h / h), sy1 = Math.max(sy0 + 1, Math.floor((y + 1) * m.h / h));
      const sx0 = Math.floor(x * m.w / w), sx1 = Math.max(sx0 + 1, Math.floor((x + 1) * m.w / w));
      let s = 0, n = 0;
      for (let yy = sy0; yy < sy1; yy++) for (let xx = sx0; xx < sx1; xx++) { s += g[yy * m.w + xx]; n++; }
      if (n && s / n >= 110) { b[y * w + x] = 1; any = 1; }
    }
    // thin strokes vanish at small sizes: keep the darkest pixel so the glyph still prints
    if (!any && ch !== " ") {
      let best = -1, bi = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = g[Math.floor((y + 0.5) * m.h / h) * m.w + Math.floor((x + 0.5) * m.w / w)]; if (v > best) { best = v; bi = y * w + x; } }
      if (best > 40) b[bi] = 1;
    }
    glyphs[ch] = b;
  }
  const id = key;
  A3.registerFont({ id, name: m.name + " " + (h + 1) + " px", w, h, glyphs });
  derived[key] = id;
  return id;
}

// cut a rendered sheet into glyphs. grey: Uint8Array W*H, 0 = paper, 255 = ink.
// lines: one per CHARS character, baseline i at y0 + i * lead; window [base - asc, base + desc).
function cutSheet(grey, W, H, o) {
  const { x0, y0, lead, asc, desc } = o, hh = asc + desc, glyphs = {};
  let right = 0;
  const rows = [];
  for (let i = 0; i < CHARS.length; i++) {
    const top = Math.round(y0 + i * lead - asc), cell = new Uint8Array(W * hh);
    for (let y = 0; y < hh; y++) { const sy = top + y; if (sy < 0 || sy >= H) continue; for (let x = 0; x < W; x++) { const v = grey[sy * W + x]; cell[y * W + x] = v; if (v > 60 && x > right) right = x; } }
    rows.push(cell);
  }
  const cw = Math.max(4, Math.min(W - x0, right - x0 + 2));
  for (let i = 0; i < CHARS.length; i++) {
    const g = new Uint8Array(cw * hh), r = rows[i];
    for (let y = 0; y < hh; y++) for (let x = 0; x < cw; x++) g[y * cw + x] = r[y * W + x0 + x];
    glyphs[CHARS[i]] = g;
  }
  // scale to the master height
  const w2 = Math.max(2, Math.round(cw * MASTER_H / hh)), out = {};
  for (const ch of Object.keys(glyphs)) {
    const g = glyphs[ch], b = new Uint8Array(w2 * MASTER_H);
    for (let y = 0; y < MASTER_H; y++) for (let x = 0; x < w2; x++) b[y * w2 + x] = g[Math.min(hh - 1, Math.floor(y * hh / MASTER_H)) * cw + Math.min(cw - 1, Math.floor(x * cw / w2))];
    out[ch] = b;
  }
  return { w: w2, h: MASTER_H, glyphs: out };
}

// ---- Photoshop part ------------------------------------------------------------
let PSmod = null;
function ps() { if (!PSmod) PSmod = require("photoshop"); return PSmod; }
function listInstalled() {
  const fonts = Array.from((ps().app && ps().app.fonts) || []);
  const seen = {};
  installed = fonts.map((f) => ({ id: "ps:" + f.postScriptName, name: f.name || f.postScriptName, style: f.style || "", ps: f.postScriptName, mono: isMono((f.name || "") + " " + (f.family || "") + " " + f.postScriptName) }))
    .filter((f) => f.ps && !seen[f.id] && (seen[f.id] = 1));
  // Mac test 2026-12-04: some families list every weight under one name ("Source Code Pro" x 8)
  const count = {};
  installed.forEach((f) => { count[f.name] = (count[f.name] || 0) + 1; });
  installed.forEach((f) => { if (count[f.name] > 1) f.name = (f.style && !f.name.includes(f.style)) ? f.name + " " + f.style : f.ps; });
  installed.sort((a, b) => a.name.localeCompare(b.name));
  rebuildOptions();
  return installed;
}
const pending = {};
let drawing = 0;
function busy() { return drawing > 0; }
async function renderSheet(fontId) {
  drawing++;
  try { return await renderSheetNow(fontId); } finally { drawing--; }
}
async function renderSheetNow(fontId) {
  const f = installed.find((x) => x.id === fontId) || { id: fontId, name: fontId.slice(3), ps: fontId.slice(3) };
  const P = ps(), { runModal } = require("../core/modal.js");
  const size = 96, lead = Math.round(size * 1.6), asc = Math.round(size * 1.05), desc = Math.round(size * 0.45);
  const W = Math.round(size * 1.4), x0 = Math.round(size * 0.2), y0 = Math.round(size * 1.2);
  const H = y0 + lead * CHARS.length + desc + 8;
  let sheet = null;
  await runModal("ASCII Lab font", async () => {
    const active = P.app.activeDocument;
    const doc = await P.app.documents.add({ width: W, height: H, resolution: 72, mode: "RGBColorMode", fill: "white", name: "ASCII Lab font sheet" });
    try {
      // one character per line (Photoshop paragraph break = \r); space stays as an empty line
      const contents = CHARS.split("").map((c) => (c === " " ? "" : c)).join("\r");
      const L = await doc.createTextLayer({ contents, fontSize: size, position: { x: x0, y: y0 }, fontName: f.ps });
      try { const cs = L.textItem.characterStyle; cs.useAutoLeading = false; cs.leading = lead; cs.font = f.ps; } catch (e) { /* defaults */ }
      const img = await P.imaging.getPixels({ documentID: doc.id, layerID: L.id, sourceBounds: { left: 0, top: 0, right: W, bottom: H }, componentSize: 8, applyAlpha: false });
      const pd = await img.imageData.getData();
      const comp = img.imageData.components || 4, iw = img.imageData.width, ih = img.imageData.height;
      const b = img.sourceBounds || { left: 0, top: 0 };
      const grey = new Uint8Array(W * H);
      for (let y = 0; y < ih; y++) for (let x = 0; x < iw; x++) {
        const gx = x + (b.left || 0), gy = y + (b.top || 0); if (gx >= W || gy >= H) continue;
        // ink = the text layer's own alpha (Mac test 2026-12-04: the text colour is not always black)
        const j = (y * iw + x) * comp;
        grey[gy * W + gx] = comp >= 4 ? pd[j + 3] : Math.round(255 - (pd[j] + pd[j + 1] + pd[j + 2]) / 3);
      }
      img.imageData.dispose && img.imageData.dispose();
      sheet = cutSheet(grey, W, H, { x0, y0, lead, asc, desc });
    } finally {
      await doc.closeWithoutSaving();
      try { if (active) P.app.activeDocument = active; } catch (e) { /* none */ }
    }
  });
  return Object.assign({ id: f.id, name: f.name, ps: f.ps }, sheet);
}
async function readCache(id) {
  try {
    const fs = require("uxp").storage.localFileSystem, dir = await fs.getDataFolder();
    const file = await dir.getEntry(cacheName(id));
    const j = JSON.parse(await file.read());
    if (j.v !== 2) return null;   // v1 sheets could be blank (white text)
    const glyphs = {}; Object.keys(j.glyphs).forEach((c) => { glyphs[c] = Uint8Array.from(atobBin(j.glyphs[c])); });
    return Object.assign(j, { glyphs });
  } catch (e) { return null; }
}
async function writeCache(m) {
  try {
    const fs = require("uxp").storage.localFileSystem, dir = await fs.getDataFolder();
    const file = await dir.createFile(cacheName(m.id), { overwrite: true });
    const glyphs = {}; Object.keys(m.glyphs).forEach((c) => { glyphs[c] = btoaBin(m.glyphs[c]); });
    await file.write(JSON.stringify({ id: m.id, name: m.name, ps: m.ps, w: m.w, h: m.h, v: 2, glyphs }));
  } catch (e) { /* cache is optional */ }
}
const cacheName = (id) => "font-" + id.replace(/[^A-Za-z0-9_-]/g, "_") + ".json";
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function btoaBin(u8) { let s = ""; for (let i = 0; i < u8.length; i += 3) { const a = u8[i], b = u8[i + 1] || 0, c = u8[i + 2] || 0, n = (a << 16) | (b << 8) | c; s += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < u8.length ? B64[(n >> 6) & 63] : "=") + (i + 2 < u8.length ? B64[n & 63] : "="); } return s; }
function atobBin(s) { const out = []; for (let i = 0; i < s.length; i += 4) { const n = (B64.indexOf(s[i]) << 18) | (B64.indexOf(s[i + 1]) << 12) | ((s[i + 2] === "=" ? 0 : B64.indexOf(s[i + 2])) << 6) | (s[i + 3] === "=" ? 0 : B64.indexOf(s[i + 3])); out.push((n >> 16) & 255); if (s[i + 2] !== "=") out.push((n >> 8) & 255); if (s[i + 3] !== "=") out.push(n & 255); } return out; }

// make sure an installed font's sheet is loaded (memory -> disk cache -> Photoshop)
async function ensure(fontId) {
  if (!isExt(fontId) || masters[fontId]) return;
  if (pending[fontId]) return pending[fontId];
  pending[fontId] = (async () => {
    try {
      let m = await readCache(fontId);
      if (!m) { m = await renderSheet(fontId); await writeCache(m); }
      addMaster(m);
    } catch (e) { errors[fontId] = (e && e.message) || String(e); throw e; }
    finally { delete pending[fontId]; }
  })();
  return pending[fontId];
}
function status(fontId) {
  if (!isExt(fontId)) return "";
  if (errors[fontId]) return "Could not draw this font (" + errors[fontId] + "). Using Classic 5 x 7.";
  if (pending[fontId]) return "Drawing the font in Photoshop...";
  if (!masters[fontId]) return "This font is drawn when the preview updates.";
  return "";
}

// ---- panel rows -----------------------------------------------------------------
function fontSelect(ui, kit, label, path) {
  const r = ui.selectRow(label, path, OPTS, (v) => { ensure(v).then(() => kit.touch()).catch((e) => kit.setStatus("Font: " + ((e && e.message) || e), true)); });
  const sel = r.querySelector("select");
  const doc = sel.ownerDocument;
  selects.push({ sel, doc, refresh: () => ui.refreshAll() });
  return r;
}
function pickerRow(ui, kit) {
  const { el, row } = ui;
  const load = el("button", { class: "btn small", text: "Installed fonts" });
  const find = el("input", { type: "text", placeholder: "Search fonts" });
  const all = el("button", { class: "btn small", text: "Mono only" });
  const note = el("div", { class: "hint", text: "" });
  load.addEventListener("click", () => {
    try { const n = listInstalled().length; note.textContent = n + " fonts found. " + (showAll ? "Showing all." : "Showing monospace fonts (best for ASCII)."); }
    catch (e) { note.textContent = "Photoshop did not list its fonts (" + e.message + ")."; }
    ui.refreshAll();
  });
  find.addEventListener("input", () => { search = find.value; rebuildOptions(); });
  all.addEventListener("click", () => { showAll = !showAll; all.textContent = showAll ? "All fonts" : "Mono only"; rebuildOptions(); note.textContent = showAll ? "Showing all installed fonts." : "Showing monospace fonts (best for ASCII)."; });
  const rowF = row("Fonts", load, all); rowF.classList.add("wraps");
  const wrap = el("div", {}, [rowF, row("Search", find), note]);
  if (ui.helpAt) { ui.helpAt(load, { key: "fonts.load", name: "Installed fonts" }); ui.helpAt(all, { key: "fonts.mono", name: "Mono only" }); ui.helpAt(find, { key: "fonts.search", name: "Search fonts" }); }
  return wrap;
}

module.exports = { CHARS, MASTER_H, isMono, isExt, options, addMaster, resolve, cutSheet, ensure, status, listInstalled, renderSheet, busy, fontSelect, pickerRow, _masters: masters, _setInstalled: (l) => { installed = l; rebuildOptions(); } };
