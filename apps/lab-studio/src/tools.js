"use strict";
// Lab Studio tool registry: the Lab effects, loaded from engines/ (synced from the Photoshop plugins).
// Every engine has the same shape: render(src, P, hooks) -> result, composite(result, bg, src) -> RGB bytes.
const path = require("path");
const ENG = path.join(__dirname, "..", "engines");

const TOOLS = [
  { id: "dithers-brew", name: "Dithers Lab",      code: "DB-01", glow: "#ff9f1c", blurb: "Halftone, dither and print screens" },
  { id: "chrometone",   name: "Chroma Lab",       code: "CT-02", glow: "#00e5ff", blurb: "Liquid chrome and metal" },
  { id: "depthtone",    name: "Depth Lab",        code: "DT-03", glow: "#f5ff3b", blurb: "Contours, terraces and depth styles" },
  { id: "mobglow",      name: "Glow",             code: "MG-04", glow: "#ff2fd6", blurb: "Glow, neon, shine, glitch and chromatic light" },
  { id: "decompressor", name: "Decompressor Lab", code: "DC-05", glow: "#39ff14", blurb: "JPEG decay, bit crush and datamosh blocks" },
  { id: "crt-phaser",   name: "Scanline Lab",     code: "CRT-06", glow: "#bc71fe", blurb: "CRT tube, scanlines and phase" },
  { id: "paint-brew",   name: "Paint Lab",        code: "PB-09", glow: "#6c96ff", blurb: "Oil, watercolour, ink and more" },
  { id: "ascii-lab",    name: "ASCII Lab",        code: "AL-11", glow: "#c8ff2e", blurb: "Characters in any colour, phrase as image" },
  { id: "illusion-lab", name: "Illusion Lab",     code: "IL-18", glow: "#ffa3d7", blurb: "Optical illusions: photos that seem to move, a hole that grows, black sparks" }
];
const cache = {};
function load(id) {
  if (!cache[id]) {
    const t = TOOLS.find((x) => x.id === id);
    if (!t) throw new Error("Unknown tool " + id);
    cache[id] = { engine: require(path.join(ENG, id, "engine.js")), state: require(path.join(ENG, id, "state.js")) };
  }
  return cache[id];
}
function tool(id) { return TOOLS.find((x) => x.id === id); }
// looks grouped by category, in the plugin's own order
function looks(id) {
  return load(id).state.PRESETS.map((p, i) => ({ i, cat: p.cat || "Looks", name: p.name }));
}
function settingsFor(id, lookIndex) {
  const S = load(id).state, p = S.PRESETS[lookIndex];
  return S.merge(S.DEFAULTS, (p && p.p) || {});
}
function defaults(id) { return load(id).state.clone(load(id).state.DEFAULTS); }
function merge(id, base, patch) { return load(id).state.merge(base, patch); }

// src = { w, h, c: 4, data } ; returns { res, rgb } (rgb = w*h*3 composite on white, or the effect's own paper)
async function render(id, src, P, hooks) {
  const { engine } = load(id);
  const res = await engine.render(src, P, hooks || {});
  const rgb = engine.composite(res, { type: "white" }, src);
  return { res, rgb };
}
function demoImage(w, h) { return load("chrometone").engine.demoImage(w, h); }

module.exports = { TOOLS, tool, looks, settingsFor, defaults, merge, render, load, demoImage };
