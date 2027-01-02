"use strict";
const { clone, merge } = require("../core/imgmath.js");
// Glow 4.0 (rework from Frank's reference images, 2026-12-04).
// Threshold is absolute now (0 = everything glows, 1 = only pure white), with a
// Soft / Medium / Hard edge, like the reference panel. Styles are look groups:
// Glow, Neon, Shine, Glitch, Chromatic, Haze.
const DEFAULTS = {
  glow: { radius: 120, strength: 300, threshold: 0.55, edge: "medium", cutoff: 0, fade: 0, core: 0, gamma: 1, sat: 50, key: "bright", falloff: 50, detail: 60, darks: 0 },
  keycol: { on: false, hex: "#8A4DFF", range: 30 },
  shine: { on: false, type: "star", strength: 50, length: 50, lights: 50, points: 4, angle: 0, cx: 50, cy: 40, color: "own" },
  chroma: { on: false, amount: 12, mode: "linear", pair: "rb", angle: 0, blur: 0 },
  glitch: { on: false, amount: 50, split: 10, blocks: 40, bars: 40, scan: 0, seed: 1 },
  mist: { on: false, amount: 60, start: 25, bright: 50, tint: false, hex: "#BFD4E6" },
  spot: { on: false, follow: true, cx: 50, cy: 50, size: 52, soft: 45, dark: 80, light: 60, beam: 35, angle: -25, depth: 70, hex: "#FFE9C4" },
  depth: { source: "smart", pop: 50, horizon: 45 },
  color: { on: false, hex: "#FF9A1F" },
  finish: { grain: 0, darken: 0 },
  view: { kind: "whole", bg: "black", size: 360, split: 0 },
  out: { source: "flat", hide: false, glow: "screen" }
};
const PRESETS = [
  // Glow: the core bloom
  { cat: "Glow", name: "Glow", p: {} },
  { cat: "Glow", name: "Dreamy", p: { glow: { radius: 420, strength: 260, threshold: 0.6, edge: "soft", gamma: 0.8, sat: 40, falloff: 65 } } },
  { cat: "Glow", name: "Soft Portrait", p: { glow: { radius: 300, strength: 160, threshold: 0.7, edge: "soft", gamma: 0.9, sat: 30, fade: 40 } } },
  { cat: "Glow", name: "Hot Lights", p: { glow: { radius: 100, strength: 500, threshold: 0.55, edge: "hard", gamma: 1.2, sat: 60 } } },
  { cat: "Glow", name: "Blue Hour", p: { glow: { radius: 380, strength: 300, threshold: 0.45, edge: "soft", sat: 50 }, color: { on: true, hex: "#2BB8FF" }, finish: { darken: 15 } } },
  { cat: "Glow", name: "Rose Haze", p: { glow: { radius: 360, strength: 280, threshold: 0.5, edge: "soft", sat: 50 }, color: { on: true, hex: "#FF4F9A" } } },
  // Neon: tight, saturated light with white-hot cores
  { cat: "Neon", name: "Neon Bloom", p: { glow: { key: "light", radius: 140, strength: 380, threshold: 0.45, edge: "medium", gamma: 1, sat: 90, core: 40, falloff: 40 } } },
  { cat: "Neon", name: "Neon Tubes", p: { glow: { key: "light", radius: 60, strength: 480, threshold: 0.5, edge: "hard", gamma: 1.1, sat: 100, core: 70, falloff: 25 }, finish: { darken: 20 } } },
  { cat: "Neon", name: "Neon Edges", p: { glow: { key: "light", radius: 30, strength: 520, threshold: 0.35, edge: "hard", sat: 100, core: 30, falloff: 20 }, finish: { darken: 40 } } },
  { cat: "Neon", name: "Violet Strip", p: { glow: { key: "light", radius: 200, strength: 500, threshold: 0.35, sat: 90, core: 30 }, keycol: { on: true, hex: "#8A4DFF", range: 45 } } },
  // Shine: rays, stars and lens streaks
  { cat: "Shine", name: "Star Glint", p: { glow: { radius: 100, strength: 320, threshold: 0.6, sat: 60, core: 30 }, shine: { on: true, type: "star", points: 4, angle: 0, strength: 60, length: 40, lights: 20 } } },
  { cat: "Shine", name: "Six Point", p: { glow: { radius: 120, strength: 320, threshold: 0.6, sat: 60 }, shine: { on: true, type: "star", points: 6, angle: 15, strength: 55, length: 45, lights: 25 } } },
  { cat: "Shine", name: "Anamorphic", p: { glow: { key: "light", radius: 160, strength: 340, threshold: 0.5, sat: 70 }, shine: { on: true, type: "streak", strength: 60, length: 70, lights: 50, color: "blue" } } },
  { cat: "Shine", name: "Light Rays", p: { glow: { radius: 260, strength: 320, threshold: 0.5, edge: "soft", sat: 60 }, shine: { on: true, type: "rays", strength: 70, length: 60, lights: 60, cx: 50, cy: 35 } } },
  { cat: "Shine", name: "Neon Shine", p: { glow: { key: "light", radius: 120, strength: 400, threshold: 0.45, sat: 95, core: 50 }, shine: { on: true, type: "streak", strength: 45, length: 55, lights: 55, color: "own" } } },
  // Glitch: the picture breaks up, the glow flares through it
  { cat: "Glitch", name: "Glitch Glow", p: { glow: { key: "light", radius: 140, strength: 480, threshold: 0.45, sat: 90, core: 30 }, glitch: { on: true, amount: 45, split: 12, blocks: 35, bars: 40, seed: 3 } } },
  { cat: "Glitch", name: "RGB Tear", p: { glow: { radius: 120, strength: 360, threshold: 0.5, sat: 80 }, glitch: { on: true, amount: 70, split: 24, blocks: 0, bars: 20, scan: 30, seed: 8 }, chroma: { on: true, amount: 20, pair: "rb" } } },
  { cat: "Glitch", name: "Pixel Burst", p: { glow: { key: "light", radius: 160, strength: 520, threshold: 0.4, sat: 90 }, glitch: { on: true, amount: 30, split: 8, blocks: 90, bars: 30, seed: 5 } } },
  { cat: "Glitch", name: "Signal Flare", p: { glow: { key: "light", radius: 200, strength: 520, threshold: 0.4, sat: 85, core: 40 }, glitch: { on: true, amount: 25, split: 6, blocks: 10, bars: 100, seed: 11 } } },
  // Chromatic: colour fringes and spectrum light leaks
  { cat: "Chromatic", name: "Prism", p: { glow: { radius: 140, strength: 420, threshold: 0.45, sat: 80 }, chroma: { on: true, amount: 18, mode: "radial", pair: "rb", blur: 4 } } },
  { cat: "Chromatic", name: "Spectrum Leak", p: { glow: { key: "light", radius: 220, strength: 520, threshold: 0.4, sat: 85 }, chroma: { on: true, amount: 40, mode: "linear", pair: "spectrum", angle: 0, blur: 8 } } },
  { cat: "Chromatic", name: "Supercharged", p: { glow: { key: "light", radius: 180, strength: 420, threshold: 0.35, sat: 100, core: 40 }, chroma: { on: true, amount: 30, mode: "radial", pair: "spectrum", blur: 6 } } },
  // Haze: low threshold, the whole subject lights up (the Abysswalker reference)
  { cat: "Haze", name: "Ember", p: { glow: { radius: 420, strength: 420, threshold: 0.1, edge: "soft", gamma: 0.9, sat: 60, falloff: 60 }, color: { on: true, hex: "#FF7A1A" }, finish: { grain: 15 } } },
  { cat: "Haze", name: "Fog City", p: { glow: { radius: 700, strength: 200, threshold: 0.4, edge: "soft", gamma: 0.8, sat: 40, falloff: 75 } } },
  { cat: "Haze", name: "Moonlit", p: { glow: { radius: 600, strength: 260, threshold: 0.25, edge: "soft", sat: 50, falloff: 70 }, color: { on: true, hex: "#7FB2FF" } } },
  // added in the 2027-01 looks audit; new looks go last so saved look numbers in AE and Premiere don't move
  { cat: "Haze", name: "Pro Mist", p: { glow: { radius: 300, strength: 200, threshold: 0.5, edge: "soft", fade: 55, sat: 60, falloff: 60 }, mist: { on: true, amount: 85, start: 35, bright: 45 } } },
  { cat: "Glow", name: "Film Halation", p: { glow: { radius: 60, strength: 340, threshold: 0.66, edge: "medium", fade: 35, sat: 100, falloff: 60 }, color: { on: true, hex: "#FF3A12" } } },
  { cat: "Haze", name: "Warm Haze", p: { glow: { radius: 520, strength: 220, threshold: 0.45, edge: "soft", fade: 50, falloff: 70, darks: 80 }, color: { on: true, hex: "#FFA040" } } },
  { cat: "Glow", name: "City Lights", p: { glow: { key: "light", radius: 110, strength: 200, threshold: 0.62, edge: "medium", fade: 45, sat: 100, core: 0, falloff: 55 } } },
  { cat: "Glow", name: "Spotlight", p: { glow: { radius: 120, strength: 60, threshold: 0.75, edge: "soft", fade: 50 }, spot: { on: true } } },
  { cat: "Shine", name: "Warm Streak", p: { glow: { radius: 140, strength: 190, threshold: 0.78, edge: "medium", fade: 50, sat: 60, darks: 60 }, shine: { on: true, type: "streak", strength: 60, length: 70, lights: 10, color: "tint" }, color: { on: true, hex: "#FFB060" } } },
  { cat: "Neon", name: "Acid Green", p: { glow: { radius: 260, strength: 260, threshold: 0.4, edge: "soft", fade: 40, falloff: 55 }, color: { on: true, hex: "#7CFF3A" }, finish: { darken: 45 } } },
  { cat: "Shine", name: "Clean Sparkle", p: { glow: { radius: 60, strength: 200, threshold: 0.7, edge: "medium", fade: 45, sat: 40, darks: 70 }, shine: { on: true, type: "star", points: 4, angle: 45, strength: 100, length: 55, lights: 30 } } },
  { cat: "Neon", name: "Violet Night", p: { glow: { radius: 340, strength: 240, threshold: 0.4, edge: "soft", fade: 45, falloff: 60 }, color: { on: true, hex: "#9A4DFF" }, finish: { darken: 40 } } }
];
module.exports = { DEFAULTS, PRESETS, clone, merge };
