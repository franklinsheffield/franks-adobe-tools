"use strict";
// Builds an editable control list from a tool's own settings object, so every Lab tool gets a Settings panel
// without hand-written UI. Choices for text settings come from the values the tool's defaults and looks use.
const T = require("./tools.js");
const SKIP_TOP = new Set(["view", "out", "colorView"]);
// Settings of the Photoshop panels that do nothing here: there is no Select Subject and no layer to pick
const PANEL_ONLY = new Set(["depth.pop", "depth.horizon", "depth.detail", "depth.layerId", "depth.layerName", "depth.layerDoc"]);
const NAMED = { "depth.source": [["smart", "AI depth"], ["brightness", "Brightness"]] };   // choices with names of their own
const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

function get(o, path) { return path.reduce((a, k) => (a == null ? a : a[k]), o); }
function set(o, path, v) { let a = o; for (let i = 0; i < path.length - 1; i++) a = a[path[i]]; a[path[path.length - 1]] = v; }
function label(path) {
  const words = path.map((k) => String(k).replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]/g, " "));
  const s = words.slice(1).join(" ") || words[0];
  return s.charAt(0).toUpperCase() + s.slice(1);
}
// every string value seen at this path in the defaults and all looks
function choicesAt(id, path) {
  const seen = new Set(), S = T.load(id).state;
  const add = (o) => { const v = get(o, path); if (typeof v === "string" && !HEX.test(v)) seen.add(v); };
  add(S.DEFAULTS);
  for (const p of S.PRESETS) add(S.merge(S.DEFAULTS, p.p || {}));
  return Array.from(seen);
}
// Direction dials: the same travel as in the Photoshop panels. Their defaults are often 0, which says nothing about the range.
const ANGLES = {
  "chrometone": { "bands.phase": [0, 360], "relief.angle": [0, 360], "extrude.angle": [0, 360], "shine.sweep.angle": [0, 180], "shine.glints.rot": [0, 90] },
  "depthtone": { "light.angle": [0, 360] },
  "mobglow": { "shine.angle": [-90, 90], "chroma.angle": [-180, 180] },
  "decompressor": { "mosh.dir": [0, 360] },
  "crt-phaser": { "phase.angle": [0, 180] },
  "paint-brew": { "texture.light": [0, 360], "pastel.angle": [0, 180] },
  "ascii-lab": { "map.angle": [0, 360] },
  "illusion-lab": { "stripes.angle": [0, 360], "grid.angle": [0, 360] }
};
function numRange(id, path, def, cur) {
  const turn = (ANGLES[id] || {})[path.join(".")];
  if (turn) return { min: Math.min(turn[0], cur), max: Math.max(turn[1], cur), step: 1 };
  const m = Math.max(Math.abs(def), Math.abs(cur));
  const integer = Number.isInteger(def) && Number.isInteger(cur);
  let max = m <= 1 && !integer ? 2 : m <= 10 ? (integer ? 20 : 10) : m <= 100 ? 100 : m <= 360 ? 360 : Math.ceil(m * 2 / 100) * 100;
  const min = def < 0 || cur < 0 ? -max : 0;
  return { min, max, step: integer ? 1 : 0.01 };
}
// -> [{ group, items: [{ path, label, kind: number|bool|color|choice, min, max, step, options }] }]
function build(id, P) {
  const D = T.defaults(id), groups = [], shows = T.load(id).state.shows;   // shows(P, path): optional, hides settings the chosen style ignores
  (function walk(o, path) {
    for (const k of Object.keys(o)) {
      if (!path.length && SKIP_TOP.has(k)) continue;
      const v = o[k], p = path.concat(k), d = get(D, p), at = p.join(".");
      if (PANEL_ONLY.has(at)) continue;
      if (shows && (typeof v !== "object" || v === null) && !shows(P, p)) continue;
      const top = String(p[0]), gname = top.charAt(0).toUpperCase() + top.slice(1);
      let g = groups.find((x) => x.group === gname);
      const push = (item) => { if (!g) { g = { group: gname, items: [] }; groups.push(g); } g.items.push(item); };
      if (typeof v === "number") push(Object.assign({ path: p, label: label(p), kind: "number" }, numRange(id, p, typeof d === "number" ? d : v, v)));
      else if (typeof v === "boolean") push({ path: p, label: label(p), kind: "bool" });
      else if (NAMED[at]) push({ path: p, label: label(p), kind: "choice", options: NAMED[at] });
      else if (typeof v === "string" && HEX.test(v)) push({ path: p, label: label(p), kind: "color" });
      else if (typeof v === "string") { const options = choicesAt(id, p); if (options.length > 1) push({ path: p, label: label(p), kind: "choice", options }); }
      else if (Array.isArray(v)) { if (v.length && v.every((x) => typeof x === "string" && HEX.test(x))) v.forEach((x, i) => push({ path: p.concat(i), label: label(p) + " " + (i + 1), kind: "color" })); }
      else if (v && typeof v === "object") walk(v, p);
    }
  })(P, []);
  // the depth map itself, as a picture to look at or to export for another app
  const deep = groups.find((g) => g.group === "Depth"); if (deep && P.view && "depth" in P.view) deep.items.push({ path: ["view", "depth"], label: "Show the depth map", kind: "bool" });
  // single-item groups read better merged into "General"
  const general = { group: "General", items: [] }, out = [];
  for (const g of groups) (g.items.length === 1 ? general.items : out).push(...(g.items.length === 1 ? g.items : [g]));
  return general.items.length ? [general].concat(out) : out;
}
module.exports = { build, get, set, choicesAt };
