"use strict";
const { clone, merge } = require("../core/imgmath.js");
const DEFAULTS = {
  style: "stripes",
  photo: 50,
  clear: false,
  depth: { source: "smart", auto: true, invert: false, smooth: 8, near: 100, far: 0, pop: 50, horizon: 45, detail: 1, layerId: null, layerName: "", layerDoc: null },
  look: { paint: "inks", dark: "#0A0A0A", light: "#F6F3EA", shade: "#1D3FBF", tint: "#F2C230" },
  stripes: { shape: "lines", count: 60, lift: 60, angle: 0, sway: 0 },
  bulge: { count: 24, amount: 75, disc: 78, gap: 0 },
  drift: { layout: "waves", lanes: 18, wheels: 3, steps: 20, x: 50, y: 50, flip: true, centre: false },
  float: { count: 60, ratio: 4, cut: 45 },
  grid: { pattern: "grid", count: 60, width: 22, boost: 60, angle: 45 },
  after: { show: "stare", strength: 80 },
  stereo: { strips: 8, depth: 60, grain: 50, guide: true },
  hole: { kind: "dark", size: 62, count: 22, dot: 30, behind: true, x: 50, y: 50 },
  loom: { rings: 5, tilt: 20, x: 50, y: 50, centre: false },
  sparkle: { count: 11, lane: 20 },
  view: { kind: "whole", bg: "checker", size: 360, depth: false },
  out: { source: "flat", hide: true }
};
const PRESETS = [
  { cat: "Swelling lines", name: "Op Lines", p: {} },
  { cat: "Swelling lines", name: "Hidden in Lines", p: { photo: 0, stripes: { count: 70, lift: 45, angle: 90 }, depth: { smooth: 14 } } },
  { cat: "Swelling lines", name: "Neon Swell", p: { photo: 60, look: { paint: "depth", dark: "#07030F", shade: "#2A3BFF", tint: "#FF2BD6" }, stripes: { count: 64, lift: 70, angle: 45 } } },
  { cat: "Swelling lines", name: "Photo Tunnel", p: { photo: 80, look: { paint: "photo", dark: "#000000" }, stripes: { shape: "rings", count: 80, lift: 45 } } },
  { cat: "Swelling lines", name: "Riley Sway", p: { photo: 35, stripes: { count: 54, lift: 50, sway: 60, angle: 90 } } },
  { cat: "Bulging grid", name: "Vasarely Globe", p: { style: "bulge", photo: 0, depth: { smooth: 20 }, bulge: { count: 26, amount: 90, disc: 78 } } },
  { cat: "Bulging grid", name: "Photo Beads", p: { style: "bulge", photo: 100, bulge: { count: 44, amount: 70, disc: 86 } } },
  { cat: "Bulging grid", name: "Pop Tiles", p: { style: "bulge", photo: 70, look: { dark: "#101010", light: "#FFFFFF", shade: "#E5352B", tint: "#19A7A0" }, bulge: { count: 34, amount: 80, disc: 70, gap: 10 } } },
  { cat: "Seems to move", name: "Living Photo", p: { style: "drift", photo: 100 } },
  { cat: "Seems to move", name: "Living Backdrop", p: { style: "drift", photo: 100, clear: true, drift: { flip: false } } },
  { cat: "Seems to move", name: "Photo Vortex", p: { style: "drift", photo: 100, clear: true, drift: { layout: "wheels", wheels: 1, steps: 44, flip: false, centre: true } } },
  { cat: "Seems to move", name: "Photo Wheels", p: { style: "drift", photo: 100, drift: { layout: "wheels", wheels: 5, steps: 14, flip: false } } },
  { cat: "Seems to move", name: "Turning Wheels", p: { style: "drift", photo: 0, drift: { layout: "wheels", wheels: 2, steps: 18, flip: false } } },
  { cat: "Seems to move", name: "Lean In", p: { style: "loom", photo: 100, clear: true, loom: { centre: true } } },
  { cat: "Seems to move", name: "Growing Hole", p: { style: "hole", photo: 100 } },
  { cat: "Not really there", name: "False Glow", p: { style: "hole", photo: 100, hole: { kind: "glow", size: 75 } } },
  { cat: "Not really there", name: "Black Sparks", p: { style: "sparkle", photo: 100 } },
  { cat: "Floating checks", name: "Ouchi Float", p: { style: "float", photo: 0, depth: { smooth: 6 } } },
  { cat: "Floating checks", name: "Photo Float", p: { style: "float", photo: 70, look: { paint: "photo", dark: "#000000" }, float: { count: 90 } } },
  { cat: "Eye fills it in", name: "Colour Grid", p: { style: "grid" } },
  { cat: "Eye fills it in", name: "Colour Lines", p: { style: "grid", grid: { pattern: "lines", count: 80, width: 30, angle: 0 } } },
  { cat: "Eye fills it in", name: "Colour Dots", p: { style: "grid", grid: { pattern: "dots", count: 70, width: 50, boost: 70 } } },
  { cat: "Eye fills it in", name: "Afterimage", p: { style: "after" } },
  { cat: "Eye fills it in", name: "Afterimage Step 2", p: { style: "after", after: { show: "grey" } } },
  { cat: "Hidden 3D", name: "Magic 3D", p: { style: "stereo", photo: 0, depth: { smooth: 6 }, look: { dark: "#14213D", light: "#F1FAEE", shade: "#E63946", tint: "#2A9D8F" } } },
  { cat: "Hidden 3D", name: "Magic 3D Photo Ink", p: { style: "stereo", photo: 100, depth: { smooth: 6 }, stereo: { grain: 70 } } }
];
// Which settings do something in the chosen style: Lab Studio hides the rest. `path` is ["group", "key"].
// The ones in SUBJECT need Photoshop's Select Subject. Lab Studio has no subject mask, so there they stay hidden and the position dials show instead.
const SUBJECT = ["clear", "drift.flip", "drift.centre", "hole.behind", "loom.centre"];
const ONLY = ["stripes", "bulge", "drift", "float", "grid", "after", "stereo", "hole", "loom", "sparkle"];
const PHOTO = ["stripes", "bulge", "drift", "float", "stereo", "hole", "loom", "sparkle"], INKS = ["stripes", "bulge", "drift", "float", "stereo"], DEPTH = ["stripes", "bulge", "float", "stereo"];
function shows(P, path) {
  const [g, k] = path, st = P.style;
  if (SUBJECT.includes(path.join("."))) return false;
  if (ONLY.includes(g)) {
    if (g !== st) return false;
    const o = P[g];
    if (g === "drift") { const waves = o.layout === "waves"; if (k === "lanes") return waves; if (k === "wheels" || k === "steps" || k === "x" || k === "y") return !waves; }
    if (g === "hole") { if (k === "count" || k === "dot") return o.kind !== "glow"; }
    return true;
  }
  if (g === "photo") return PHOTO.includes(st);
  if (g === "look") {
    if (k === "paint") return st === "stripes" || st === "float";
    if (st === "stripes" || st === "float") return k === "dark" || (k === "light" ? P.look.paint === "inks" : P.look.paint === "depth");
    return INKS.includes(st);
  }
  if (g === "depth") {
    if (["pop", "horizon", "detail"].includes(k)) return false;       // these shape a Select Subject mask, which only Photoshop has
    return DEPTH.includes(st) && (P.depth.auto === false || (k !== "near" && k !== "far"));
  }
  return true;
}
module.exports = { DEFAULTS, PRESETS, shows, clone, merge };
