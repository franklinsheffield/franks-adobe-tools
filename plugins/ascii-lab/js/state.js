"use strict";
const { clone, merge } = require("../core/imgmath.js");
// gradients (dark end -> light end of the driver)
const G = {
  lime:    [{ c: "#0B3D00", p: 0 }, { c: "#5FD000", p: 50 }, { c: "#E8FF9A", p: 100 }],
  neon:    [{ c: "#FF2FD6", p: 0 }, { c: "#7A5CFF", p: 50 }, { c: "#00E5FF", p: 100 }],
  sunset:  [{ c: "#2A0845", p: 0 }, { c: "#C2185B", p: 40 }, { c: "#FF7043", p: 70 }, { c: "#FFE082", p: 100 }],
  amber:   [{ c: "#3A1A00", p: 0 }, { c: "#FF9F1C", p: 60 }, { c: "#FFE7B0", p: 100 }],
  ice:     [{ c: "#0A1F44", p: 0 }, { c: "#2E86DE", p: 50 }, { c: "#E0F7FF", p: 100 }],
  rainbow: [{ c: "#FF3B30", p: 0 }, { c: "#FF9500", p: 17 }, { c: "#FFCC00", p: 33 }, { c: "#34C759", p: 50 }, { c: "#00C7BE", p: 67 }, { c: "#007AFF", p: 83 }, { c: "#AF52DE", p: 100 }],
  white:   [{ c: "#9A9A9A", p: 0 }, { c: "#FFFFFF", p: 100 }],
  fire:    [{ c: "#200000", p: 0 }, { c: "#B71C1C", p: 35 }, { c: "#FF6F00", p: 70 }, { c: "#FFF59D", p: 100 }]
};
const DEFAULTS = {
  source: "photo",
  ascii: { algo: "luma", font: "classic", size: 12, spacing: 0, invert: false, seed: 1, set: "dense", custom: "FRANK", keepOrder: false, edge: 0, contrast: 0 },
  phrase: { text: "SCIENCE IS MAGIC", repeat: true, fill: "size", keepBreaks: false, bigFont: "console", align: "center", soften: 40, photo: 0 },
  map: { driver: "tone", driver2: "none", mix: 0, stops: G.lime, reverse: false, contrast: 0, steps: 0, cx: 50, cy: 50, angle: 0, seed: 1, boost: 0, paper: "black", paperColor: "#05040C" },
  depth: { source: "brightness", auto: true, invert: false, smooth: 2, near: 100, far: 0, levels: 12, pop: 50, horizon: 45, detail: 1, layerId: null, layerName: "", layerDoc: null },
  view: { kind: "whole", bg: "black", size: 360 },
  out: { source: "flat", hide: true }
};
const PRESETS = [
  { cat: "Terminal", name: "Phosphor Lime", p: {} },
  { cat: "Terminal", name: "Amber Monitor", p: { ascii: { font: "terminal", size: 16, set: "classic" }, map: { stops: G.amber } } },
  { cat: "Terminal", name: "Matrix Rain", p: { ascii: { algo: "rain", font: "console", size: 10, set: "binary" }, map: { driver: "random", driver2: "tone", mix: 60, stops: G.lime } } },
  { cat: "Colour map", name: "Neon Halo", p: { ascii: { algo: "shapetone", size: 10 }, map: { driver: "radial", driver2: "tone", mix: 30, stops: G.neon } } },
  { cat: "Colour map", name: "Depth Sunset", p: { ascii: { algo: "luma", size: 10 }, map: { driver: "depth", stops: G.sunset, reverse: true }, depth: { source: "smart" } } },
  { cat: "Colour map", name: "Photo Colour", p: { ascii: { algo: "equal", size: 9, set: "dense" }, map: { driver: "photo", boost: 40 } } },
  { cat: "Colour map", name: "Rainbow Sweep", p: { ascii: { algo: "ordered", size: 10 }, map: { driver: "across", angle: 30, stops: G.rainbow } } },
  { cat: "Colour map", name: "Ice Bands", p: { ascii: { algo: "luma", font: "console", size: 12, set: "blocks" }, map: { driver: "tone", steps: 4, stops: G.ice } } },
  { cat: "Phrase", name: "Poem Portrait", p: { ascii: { algo: "poem", font: "classic", size: 8 }, phrase: { text: "SCIENCE IS MAGIC\nAND MAGIC IS SCIENCE", fill: "size" }, map: { driver: "tone", stops: G.white } } },
  { cat: "Phrase", name: "Lyric Glow", p: { ascii: { algo: "poem", font: "console", size: 9 }, phrase: { text: "WE ARE ALL MADE OF STARS", fill: "bright" }, map: { driver: "order", stops: G.rainbow } } },
  { cat: "Phrase", name: "Big Type", p: { source: "phrase", ascii: { algo: "equal", font: "classic", size: 8, set: "dense" }, phrase: { text: "ASCII\nLAB", bigFont: "console" }, map: { driver: "across", angle: 90, stops: G.fire } } },
  { cat: "Print", name: "Blueprint", p: { ascii: { algo: "shapetone", font: "classic", size: 9, set: "dense" }, map: { driver: "tone", stops: [{ c: "#7FB2FF", p: 0 }, { c: "#FFFFFF", p: 100 }], paper: "colour", paperColor: "#0B2A5C" } } }
];
module.exports = { DEFAULTS, PRESETS, GRADIENTS: G, clone, merge };
