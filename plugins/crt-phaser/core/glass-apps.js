"use strict";
// Every app's own two colours, sphere pattern and icon (Frank, 2026-12-23: "at least 2 colors for
// apps ... every app has like its own standalone vibe and color combination").
// Keyed by the app's rack code in tokens/brew-tokens.json. This table, the
// plugins' styles.css (--glow, --glow2) and the tokens agree: tests/glass.js.
// pattern = a name in shared/glass.js PATTERNS, icon = a name in tools/make-glass-assets.js ICONS.
const APPS = {
  "DB-01": { name: "Dithers Lab", lead: "#ff9f1c", second: "#2b6bff", pattern: "dots", icon: "dithers" },
  "CT-02": { name: "Chroma Lab", lead: "#00e5ff", second: "#ff7a45", pattern: "bands", icon: "chroma" },
  "DT-03": { name: "Depth Lab", lead: "#f5ff3b", second: "#8a52ff", pattern: "contours", icon: "depth" },
  "MG-04": { name: "Glow", lead: "#ff2fd6", second: "#ffb35c", pattern: "horizon", icon: "glow" },
  "DC-05": { name: "Decompressor Lab", lead: "#39ff14", second: "#ff3131", pattern: "blocks", icon: "decompressor" },
  "CRT-06": { name: "Scanline Lab", lead: "#bc71fe", second: "#2ff3e0", pattern: "scan", icon: "scanline" },
  "BM-07": { name: "Batch Mock Lab", lead: "#fe5e4f", second: "#ffe6bd", pattern: "cards", icon: "batch" },
  "PB-09": { name: "Paint Lab", lead: "#6c96ff", second: "#ffb400", pattern: "strokes", icon: "paint" },
  "WB-10": { name: "Pixel Scape", lead: "#5effc8", second: "#ff6a3d", pattern: "terrain", icon: "pixelscape" },
  "AL-11": { name: "ASCII Lab", lead: "#c8ff2e", second: "#ff4f9a", pattern: "marks", icon: "ascii" },
  "PF-13": { name: "Proof Lab", lead: "#ff7eb6", second: "#4dffa6", pattern: "whorl", icon: "proof" },
  "IL-18": { name: "Illusion Lab", lead: "#ffa3d7", second: "#5cc8ff", pattern: "swirl", icon: "illusion" }
};
module.exports = { APPS };
