"use strict";
// Proof Lab: the Photoshop side (host-only). Reads the document state, takes small composite snapshots,
// exports the final PNG, and keeps the artist key + an unfinished-record journal in the plugin data folder.
const { app, action } = require("photoshop");
const fsys = require("uxp").storage.localFileSystem;
const formats = require("uxp").storage.formats || { binary: "binary" };
const PS = require("../core/ps-io.js");
const PNG = require("../core/png.js");
const R = require("./record.js");

function doc() { try { return app.activeDocument || null; } catch (e) { return null; } }
function countLayers(list) { let n = 0; for (const L of Array.from(list || [])) { n++; try { if (L.layers) n += countLayers(L.layers); } catch (e) { /* ignore */ } } return n; }

// what the recorder watches: history length + current state name (undo/redo also change it)
function readState() {
  const d = doc();
  if (!d) return null;
  let name = "Edit", count = 0, layers = 0, hist = null;
  try {
    const hs = d.activeHistoryState; name = hs ? hs.name : name;
    const list = d.historyStates ? Array.from(d.historyStates) : []; count = list.length;
    if (hs) { const k = list.findIndex((x) => x.id === hs.id); if (k >= 0) hist = k; }   // position goes down on undo
  } catch (e) { /* ignore */ }
  try { layers = countLayers(d.layers); } catch (e) { /* ignore */ }
  const w = Math.round(+d.width || 0), h = Math.round(+d.height || 0);
  return { docId: d.id, key: count + "|" + (hist == null ? "" : hist) + "|" + name + "|" + layers, name, layers, w, h, hist, title: String(d.title || d.name || "Untitled").replace(/\.[^.]+$/, "") };
}

// composite snapshot, longest side <= maxPx, as PNG
async function snapshot(maxPx) {
  const d = doc();
  if (!d) return null;
  const W = Math.max(1, Math.round(+d.width)), H = Math.max(1, Math.round(+d.height)), s = Math.min(1, maxPx / Math.max(W, H));
  const px = await PS.getPixels(d, null, { left: 0, top: 0, right: W, bottom: H }, { width: Math.max(1, Math.round(W * s)), height: Math.max(1, Math.round(H * s)) });
  return { bytes: PNG.encodePNG(rgbOf(px), px.w, px.h, 3), type: "image/png" };
}
// full-size flattened PNG of the document (the "Finish: export PNG" route)
async function fullPNG() {
  const d = doc(); if (!d) throw new Error("No document is open.");
  const W = Math.round(+d.width), H = Math.round(+d.height);
  const px = await PS.getPixels(d, null, { left: 0, top: 0, right: W, bottom: H });
  return { bytes: PNG.encodePNG(rgbOf(px), px.w, px.h, 3), w: px.w, h: px.h };
}
// RGBA over white -> RGB (a transparent canvas reads as paper, like the artist sees it)
function rgbOf(px) {
  if (px.c === 3) return px.data;
  const n = px.w * px.h, out = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++) { const a = px.data[i * 4 + 3] / 255; for (let k = 0; k < 3; k++) out[i * 3 + k] = Math.round(px.data[i * 4 + k] * a + 255 * (1 - a)); }
  return out;
}

// ---- artist key: made once, kept in the plugin's data folder ----
function entropySeed() {
  try { if (typeof crypto !== "undefined" && crypto.getRandomValues) return crypto.getRandomValues(new Uint8Array(32)); } catch (e) { /* UXP without WebCrypto */ }
  let s = String(Date.now()) + "|" + (typeof performance !== "undefined" ? performance.now() : 0) + "|" + app.version;
  for (let i = 0; i < 64; i++) s += "|" + Math.random();
  return R.seedFrom(s);
}
async function loadKey() {
  let k = await PS.loadData("artist-key.json");
  if (k && k.publicKey && k.secretKey) return k;
  try { k = R.newKey(); } catch (e) { k = R.newKey(entropySeed()); }   // no PRNG in this host
  await PS.saveData("artist-key.json", k);
  return k;
}
async function exportKey(k) {
  const f = await fsys.getFileForSaving("proof-lab-artist-key-" + R.artistId(k.publicKey) + ".json", { types: ["json"] });
  if (f) await f.write(JSON.stringify(k));
  return !!f;
}
async function importKey() {
  const f = await fsys.getFileForOpening({ types: ["json"] });
  if (!f) return null;
  const k = JSON.parse(await f.read());
  if (!k.publicKey || !k.secretKey) throw new Error("That is not a Proof Lab key file.");
  await PS.saveData("artist-key.json", k);
  return k;
}

// ---- journal: the unfinished record survives a Photoshop restart ----
async function journalFolder() { const data = await fsys.getDataFolder(); try { return await data.getEntry("journal"); } catch (e) { return data.createFolder("journal"); } }
async function journalStep(step, bytes, manifest) {
  const dir = await journalFolder();
  if (bytes) { const f = await dir.createFile(step.snap.replace("snaps/", ""), { overwrite: true }); await f.write(bytes, { format: formats.binary }); }
  const m = await dir.createFile("manifest.json", { overwrite: true });
  await m.write(JSON.stringify(manifest));
}
async function journalLoad() {
  try {
    const dir = await journalFolder(), m = JSON.parse(await (await dir.getEntry("manifest.json")).read());
    const snaps = {};
    for (const s of m.steps) if (s.snap) { try { snaps[s.snap] = new Uint8Array(await (await dir.getEntry(s.snap.replace("snaps/", ""))).read({ format: formats.binary })); } catch (e) { /* missing: verify will say so */ } }
    return { manifest: m, snaps };
  } catch (e) { return null; }
}
async function journalClear() { try { const data = await fsys.getDataFolder(), dir = await data.getEntry("journal"); await dir.delete(); } catch (e) { /* none */ } }

// "Save to: my folder": the folder is picked once and remembered with a persistent token
const FOLDER_KEY = "proofLab.saveFolder";
async function chooseFolder() {
  const dir = await fsys.getFolder();
  if (!dir) return null;
  try { localStorage.setItem(FOLDER_KEY, await fsys.createPersistentToken(dir)); } catch (e) { /* not remembered */ }
  return dir.nativePath || dir.name || "the chosen folder";
}
async function savedFolder() {
  try { const t = localStorage.getItem(FOLDER_KEY); return t ? await fsys.getEntryForPersistentToken(t) : null; } catch (e) { return null; }
}
function stamp(name, ext) { return name.replace(/[\\/:*?"<>|]+/g, "-") + "-" + new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-") + "." + ext; }
async function saveBytes(name, bytes, types, toFolder) {
  if (toFolder) {
    let dir = await savedFolder();
    if (!dir && await chooseFolder()) dir = await savedFolder();
    if (!dir) return null;
    const f = await dir.createFile(stamp(name.replace(/\.[a-z]+$/i, ""), types[0]), { overwrite: true });
    await f.write(bytes, { format: formats.binary });
    return f.nativePath || f.name;
  }
  const f = await fsys.getFileForSaving(name, { types });
  if (!f) return null;
  await f.write(bytes, { format: formats.binary });
  return f.nativePath || f.name;
}
async function pickArtwork() {
  const f = await fsys.getFileForOpening({ types: ["png", "jpg", "jpeg", "webp", "tif", "tiff", "psd", "gif"] });
  if (!f) return null;
  return { name: f.name, bytes: new Uint8Array(await f.read({ format: formats.binary })) };
}
// history changes, saves and document switches wake the recorder at once (the poll timer is the backup)
function listen(fn) {
  try { action.addNotificationListener(["historyStateChanged", "make", "set", "delete", "save", "select"], fn); } catch (e) { /* older Photoshop: timer only */ }
}

module.exports = { readState, snapshot, fullPNG, loadKey, exportKey, importKey, journalStep, journalLoad, journalClear, saveBytes, chooseFolder, savedFolder, pickArtwork, listen, host: () => "Photoshop " + app.version };
