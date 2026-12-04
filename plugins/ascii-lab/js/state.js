"use strict";
const { clone, merge } = require("../core/imgmath.js");
// gradients (dark end -> light end of the driver)
const G = {
  lime:    [{ c: "#2F8F00", p: 0 }, { c: "#8CFF1A", p: 55 }, { c: "#F4FFD0", p: 100 }],
  neon:    [{ c: "#FF2FD6", p: 0 }, { c: "#9C7BFF", p: 50 }, { c: "#3DF2FF", p: 100 }],
  sunset:  [{ c: "#7B2FBE", p: 0 }, { c: "#FF2E7A", p: 40 }, { c: "#FF8A3D", p: 70 }, { c: "#FFE38A", p: 100 }],
  amber:   [{ c: "#B35A00", p: 0 }, { c: "#FFA31A", p: 55 }, { c: "#FFEBC2", p: 100 }],
  ice:     [{ c: "#1F5FBF", p: 0 }, { c: "#4FB4FF", p: 50 }, { c: "#F0FBFF", p: 100 }],
  rainbow: [{ c: "#FF3B30", p: 0 }, { c: "#FF9500", p: 17 }, { c: "#FFCC00", p: 33 }, { c: "#34C759", p: 50 }, { c: "#00C7BE", p: 67 }, { c: "#007AFF", p: 83 }, { c: "#AF52DE", p: 100 }],
  white:   [{ c: "#B8B8B8", p: 0 }, { c: "#FFFFFF", p: 100 }],
  fire:    [{ c: "#C4141B", p: 0 }, { c: "#FF5A00", p: 45 }, { c: "#FFB300", p: 75 }, { c: "#FFF59D", p: 100 }],
  blueprint: [{ c: "#7FB2FF", p: 0 }, { c: "#FFFFFF", p: 100 }]
};
const DEFAULTS = {
  source: "photo",
  ascii: { algo: "luma", font: "classic", size: 10, spacing: 0, invert: false, seed: 1, set: "dense", custom: "FRANK", keepOrder: false, edge: 25, contrast: 10, density: 25, headroom: 12 },
  phrase: { text: "SCIENCE IS MAGIC", repeat: true, fill: "size", keepBreaks: false, bigFont: "console", align: "center", soften: 40, photo: 0 },
  map: { driver: "tone", driver2: "none", mix: 0, stops: G.lime, reverse: false, overlap: false, contrast: 0, steps: 0, cx: 50, cy: 50, angle: 0, seed: 1, boost: 0, fill: 30, glow: 35, paper: "black", paperColor: "#05040C" },
  depth: { source: "brightness", auto: true, invert: false, smooth: 2, near: 100, far: 0, levels: 12, pop: 50, horizon: 45, detail: 1, layerId: null, layerName: "", layerDoc: null },
  view: { kind: "whole", bg: "black", size: 360 },
  out: { source: "flat", hide: true }
};
const PRESETS = [
  { cat: "Terminal", name: "Phosphor Lime", p: {} },
  { cat: "Terminal", name: "Amber Monitor", p: { ascii: { font: "terminal", size: 14, set: "classic", density: 30 }, map: { stops: G.amber, glow: 55, fill: 25 } } },
  { cat: "Terminal", name: "Matrix Rain", p: { ascii: { algo: "rain", font: "console", size: 9, set: "binary", density: 50, contrast: 20 }, map: { driver: "random", driver2: "tone", mix: 70, stops: G.lime, glow: 60, fill: 45 } } },
  { cat: "Colour map", name: "Neon Halo", p: { ascii: { algo: "shapetone", size: 9, density: 35 }, map: { driver: "radial", driver2: "tone", mix: 30, stops: G.neon, glow: 50, fill: 20 } } },
  { cat: "Colour map", name: "Depth Sunset", p: { ascii: { algo: "equal", size: 9, density: 30 }, map: { driver: "depth", stops: G.sunset, reverse: true, glow: 35, fill: 0 }, depth: { source: "smart" } } },
  { cat: "Colour map", name: "Photo Colour", p: { ascii: { algo: "equal", size: 8, set: "dense", density: 20 }, map: { driver: "photo", boost: 50, glow: 30, fill: 0 } } },
  { cat: "Colour map", name: "Rainbow Sweep", p: { ascii: { algo: "ordered", size: 9, density: 30 }, map: { driver: "across", angle: 30, stops: G.rainbow, glow: 40, fill: 25 } } },
  { cat: "Colour map", name: "Sunset Bands", p: { ascii: { algo: "shapetone", size: 9, set: "classic", density: 30 }, map: { driver: "tone", steps: 4, overlap: true, stops: G.sunset, glow: 30, fill: 15 } } },
  { cat: "Colour map", name: "Palette Print", p: { ascii: { algo: "equal", size: 9, set: "classic", density: 25 }, map: { driver: "match", stops: G.rainbow, glow: 30, fill: 10 } } },
  { cat: "Colour map", name: "Ice Bands", p: { ascii: { algo: "luma", font: "console", size: 11, set: "blocks", density: 20, headroom: 25 }, map: { driver: "tone", steps: 4, stops: G.ice, glow: 45, fill: 20 } } },
  { cat: "Phrase", name: "Poem Portrait", p: { ascii: { algo: "poem", font: "classic", size: 8, density: 35 }, phrase: { text: "SCIENCE IS MAGIC\nAND MAGIC IS SCIENCE", fill: "size" }, map: { driver: "tone", stops: G.white, glow: 30 } } },
  { cat: "Phrase", name: "Lyric Glow", p: { ascii: { algo: "poem", font: "console", size: 9, density: 25 }, phrase: { text: "WE ARE ALL MADE OF STARS", fill: "bright" }, map: { driver: "order", stops: G.rainbow, glow: 55 } } },
  { cat: "Phrase", name: "Big Type", p: { source: "phrase", ascii: { algo: "equal", font: "classic", size: 8, set: "dense", density: 0, contrast: 0 }, phrase: { text: "ASCII\nLAB", bigFont: "console", photo: 0 }, map: { driver: "across", angle: 90, stops: G.fire, glow: 50, fill: 20 } } },
  { cat: "Print", name: "Blueprint", p: { ascii: { algo: "shapetone", font: "classic", size: 9, set: "dense", density: 30 }, map: { driver: "tone", stops: G.blueprint, paper: "colour", paperColor: "#0B2A5C", glow: 20, fill: 35 } } }
];
module.exports = { DEFAULTS, PRESETS, GRADIENTS: G, clone, merge };
