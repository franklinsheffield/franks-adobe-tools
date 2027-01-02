"use strict";
// Saved work for Mosh Lab. No DOM.
//   project (.moshlab): where the clips are, the layers in frames, and the export settings. The video itself is not copied.
//   look: the layers with their times as shares of the clip, so a saved look fits a clip of any length.
const path = require("path");
const Mosh = require("./mosh.js"), { fit } = require("./state/looks.js"), Ctl = require("./controls.js");
const APP = "Mosh Lab", VERSION = 2;   // 2 = the 2.3 effects, blending and dial keyframes
const num = (v) => typeof v === "number" && Number.isFinite(v);

// mosh map pictures are 0..1 floats in memory; 8 bits are kept in files
function packMask(m) {
  if (!m) return m;
  const { picture, ...rest } = m;
  if (!picture) return rest;
  const b = Buffer.alloc(picture.data.length); for (let i = 0; i < b.length; i++) b[i] = Math.round(Math.max(0, Math.min(1, picture.data[i])) * 255);
  return { ...rest, picture: { w: picture.w, h: picture.h, b64: b.toString("base64") } };
}
function readMask(m) {
  if (!m || !Mosh.MASKS[m.kind]) return { kind: "none" };
  const o = { kind: m.kind }; if (m.invert) o.invert = true;
  for (const k of Object.keys(Ctl.MASK_CONTROLS)) if (num(m[k])) o[k] = Math.max(0, Math.min(1, m[k]));
  const p = m.picture;
  if (p && num(p.w) && num(p.h) && typeof p.b64 === "string") {
    const b = Buffer.from(p.b64, "base64");
    if (b.length && b.length === p.w * p.h) { o.picture = { w: p.w, h: p.h, data: Float32Array.from(b, (v) => v / 255) }; o.pictureName = String(m.pictureName || "picture").slice(0, 80); }
  }
  return o;
}
function packLayers(layers, at) {
  return layers.map((l) => { const o = { ...l, in: at(l.in), out: at(l.out) }; if (l.keys) o.keys = l.keys.map(([f, v]) => [at(f), v]); if (l.mask) o.mask = packMask(l.mask);
    if (l.dials) o.dials = Object.fromEntries(Object.entries(l.dials).map(([k, v]) => [k, v.map(([f, x]) => [at(f), x])])); return o; });
}
function readParams(fx, given) {
  const p = fit(fx.defaults, given), out = {};
  for (const k of Object.keys(p)) { const c = Ctl.CONTROLS[k]; if (k in fx.defaults && c && Ctl.clean(c, p[k])) out[k] = c.kind === "num" ? Ctl.fit(c, p[k]) : p[k]; }
  return out;
}
function readDials(fx, given, f) {
  const out = {}; if (!given || typeof given !== "object") return out;
  for (const k of Object.keys(given)) {
    const c = Ctl.controlFor(k); if (!c || c.kind !== "num" || c.still || !(k === "opacity" || k.startsWith("mask.") || k in fx.defaults) || !Array.isArray(given[k])) continue;
    const seen = new Map(); for (const q of given[k]) if (Array.isArray(q) && num(q[0]) && num(q[1])) seen.set(f(q[0]), Ctl.fit(c, q[1]));
    if (seen.size) out[k] = [...seen].sort((x, y) => x[0] - y[0]);
  }
  return out;
}
// any file's layers -> layers this clip can use: known effects, whole frames inside the clip, values of the right type
function readLayers(list, frames, at) {
  const out = [], f = (v) => Math.max(0, Math.min(frames, Math.round(at(v))));
  for (const l of Array.isArray(list) ? list : []) {
    const fx = l && Object.prototype.hasOwnProperty.call(Mosh.EFFECTS, l.fx) && Mosh.EFFECTS[l.fx]; if (!fx || !num(l.in) || !num(l.out)) continue;
    const a = Math.min(frames - 1, f(l.in)), o = { fx: l.fx, in: a, out: Math.max(a + 1, f(l.out)), params: readParams(fx, l.params), seed: num(l.seed) ? l.seed : out.length + 1 };
    if (Array.isArray(l.keys)) { const seen = new Map(); for (const k of l.keys) if (Array.isArray(k) && num(k[0]) && num(k[1])) seen.set(f(k[0]), Math.max(0, Math.min(1, k[1]))); o.keys = [...seen].sort((x, y) => x[0] - y[0]); }
    if (num(l.keyValue)) o.keyValue = l.keyValue;
    if (Mosh.FOLLOW[l.follow]) o.follow = l.follow;
    if (l.mask) o.mask = readMask(l.mask);
    if (l.dials) { const d = readDials(fx, l.dials, f); if (Object.keys(d).length) o.dials = d; }
    if (num(l.opacity)) o.opacity = Math.max(0, Math.min(1, l.opacity));
    if (l.blend !== "normal" && Object.prototype.hasOwnProperty.call(Mosh.BLENDS, l.blend)) o.blend = l.blend;
    if (l.curve !== "linear" && Object.prototype.hasOwnProperty.call(Mosh.CURVES, l.curve)) o.curve = l.curve;
    if (typeof l.feeds === "boolean") o.feeds = l.feeds; if (l.mute === true) o.mute = true; if (l.solo === true) o.solo = true;
    if (l.drive === "strength" || (typeof l.drive === "string" && l.drive in fx.defaults)) o.drive = l.drive;
    out.push(o);
  }
  return out;
}

const saveLook = (name, s, frames) => ({ name, tool: "mosh", p: { seed: s.seed, layers: packLayers(s.layers, (v) => Math.round(v / frames * 1e5) / 1e5) } });
const isLook = (e) => !!e.p && Array.isArray(e.p.layers) && (!e.tool || e.tool === "mosh");
function loadLook(e, frames) { return { seed: num(e.p.seed) ? e.p.seed : 1, layers: readLayers(e.p.layers, frames, (v) => v * frames) }; }

// s: { file, swapFile, look, len, seed, layers, exports }
function saveProject(s, projectFile) {
  const dir = path.dirname(projectFile), clip = (f) => (f ? { path: f, near: path.relative(dir, f) } : null);
  return JSON.stringify({ app: APP, version: VERSION, clip: clip(s.file), second: clip(s.swapFile), look: s.look, length: s.len, seed: s.seed, range: s.range || null, layers: packLayers(s.layers, (v) => v), export: s.exports }, null, 1);
}
function loadProject(text) {
  let j; try { j = JSON.parse(text); } catch (e) { throw new Error("this project file is damaged"); }
  if (!j || j.app !== APP || !j.clip || typeof j.clip.path !== "string") throw new Error("this is not a Mosh Lab project");
  if (j.version > VERSION) throw new Error("this project was made with a newer Mosh Lab. Update the app to open it");
  return { clip: j.clip, second: j.second && typeof j.second.path === "string" ? j.second : null, look: Mosh.LOOKS.some((l) => l.id === j.look) ? j.look : "", len: num(j.length) ? Math.max(25, Math.min(400, j.length)) : 100,
    seed: num(j.seed) ? Math.max(1, Math.min(9999, Math.round(j.seed))) : 1, range: Array.isArray(j.range) && j.range.length === 2 && j.range.every(num) && j.range[0] < j.range[1] && j.range[0] >= 0 ? j.range.map(Math.round) : null, layers: j.layers, exports: j.export && typeof j.export === "object" ? j.export : {} };
}
// where a clip is now: next to the project as before, at its old place, or beside the project file
function findClip(c, projectFile, exists) {
  const dir = path.dirname(projectFile), name = c.path.split(/[\\/]/).pop();
  return [typeof c.near === "string" ? path.resolve(dir, c.near.replace(/\\/g, "/")) : "", c.path, path.join(dir, name)].find((f) => f && exists(f)) || null;
}
module.exports = { saveLook, isLook, loadLook, saveProject, loadProject, findClip, readLayers };
