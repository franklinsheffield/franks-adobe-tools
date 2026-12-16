"use strict";
// Glow look pack "Night Lights" (20 looks). Import file: glow-night-lights.json
const g = (o) => ({ glow: o });
module.exports = { tool: "mobglow", name: "Glow", pack: "Night Lights", file: "glow-night-lights.json", looks: [
  { cat: "Glow", name: "Golden Hour Bloom", p: { glow: { radius: 380, strength: 280, threshold: 0.45, edge: "soft", gamma: 0.85, sat: 55, falloff: 65 }, color: { on: true, hex: "#FFB45A" } } },
  { cat: "Glow", name: "Silver Screen", p: { glow: { radius: 320, strength: 220, threshold: 0.55, edge: "soft", sat: 0, fade: 30 }, finish: { grain: 18 } } },
  { cat: "Glow", name: "Peach Mist", p: { glow: { radius: 500, strength: 200, threshold: 0.35, edge: "soft", gamma: 0.8, sat: 35, falloff: 70 }, color: { on: true, hex: "#FFB8A0" } } },
  { cat: "Glow", name: "Mint Dream", p: { glow: { radius: 420, strength: 260, threshold: 0.4, edge: "soft", sat: 40 }, color: { on: true, hex: "#7FFFD0" } } },
  { cat: "Neon", name: "Cyber Pink", p: { glow: { key: "light", radius: 120, strength: 460, threshold: 0.4, edge: "medium", sat: 100, core: 50, falloff: 35 }, keycol: { on: true, hex: "#FF2FD6", range: 40 }, finish: { darken: 25 } } },
  { cat: "Neon", name: "Arcade Cyan", p: { glow: { key: "light", radius: 90, strength: 480, threshold: 0.45, edge: "hard", sat: 100, core: 60, falloff: 30 }, keycol: { on: true, hex: "#2BE7FF", range: 40 }, finish: { darken: 20 } } },
  { cat: "Neon", name: "Motel Sign", p: { glow: { key: "light", radius: 70, strength: 520, threshold: 0.4, edge: "hard", sat: 100, core: 70, falloff: 25 }, finish: { darken: 35, grain: 10 } } },
  { cat: "Neon", name: "Electric Lime", p: { glow: { key: "light", radius: 110, strength: 460, threshold: 0.4, sat: 100, core: 40 }, keycol: { on: true, hex: "#B6FF2E", range: 45 } } },
  { cat: "Shine", name: "Stage Star", p: { glow: { radius: 140, strength: 360, threshold: 0.55, sat: 60, core: 30 }, shine: { on: true, type: "star", points: 8, angle: 22, strength: 60, length: 55, lights: 25 } } },
  { cat: "Shine", name: "Blue Flare Streak", p: { glow: { key: "light", radius: 150, strength: 360, threshold: 0.5, sat: 75 }, shine: { on: true, type: "streak", strength: 70, length: 80, lights: 45, color: "blue" } } },
  { cat: "Shine", name: "Cathedral Rays", p: { glow: { radius: 300, strength: 300, threshold: 0.45, edge: "soft", sat: 50 }, shine: { on: true, type: "rays", strength: 80, length: 75, lights: 55, cx: 50, cy: 25 } } },
  { cat: "Shine", name: "Twinkle", p: { glow: { radius: 80, strength: 300, threshold: 0.6, sat: 50, core: 20 }, shine: { on: true, type: "star", points: 4, angle: 45, strength: 50, length: 30, lights: 40 } } },
  { cat: "Glitch", name: "VHS Afterglow", p: { glow: { radius: 160, strength: 380, threshold: 0.45, sat: 70 }, glitch: { on: true, amount: 30, split: 8, blocks: 0, bars: 60, scan: 40, seed: 4 }, finish: { grain: 20 } } },
  { cat: "Glitch", name: "Data Bloom", p: { glow: { key: "light", radius: 180, strength: 480, threshold: 0.4, sat: 90, core: 30 }, glitch: { on: true, amount: 55, split: 16, blocks: 70, bars: 20, seed: 9 } } },
  { cat: "Glitch", name: "Broken Broadcast", p: { glow: { radius: 120, strength: 340, threshold: 0.5, sat: 70 }, glitch: { on: true, amount: 75, split: 28, blocks: 30, bars: 70, scan: 50, seed: 13 }, chroma: { on: true, amount: 16, pair: "rb" } } },
  { cat: "Chromatic", name: "Lens Fringe", p: { glow: { radius: 150, strength: 320, threshold: 0.5, sat: 65 }, chroma: { on: true, amount: 14, mode: "radial", pair: "rb", blur: 2 } } },
  { cat: "Chromatic", name: "Rainbow Leak", p: { glow: { key: "light", radius: 260, strength: 480, threshold: 0.35, sat: 90 }, chroma: { on: true, amount: 50, mode: "linear", pair: "spectrum", angle: 30, blur: 10 } } },
  { cat: "Haze", name: "Blood Moon", p: { glow: { radius: 520, strength: 360, threshold: 0.15, edge: "soft", sat: 70, falloff: 65 }, color: { on: true, hex: "#FF2A3A" }, finish: { darken: 20, grain: 12 } } },
  { cat: "Haze", name: "Ultraviolet", p: { glow: { radius: 560, strength: 320, threshold: 0.2, edge: "soft", sat: 70, falloff: 70 }, color: { on: true, hex: "#8A4DFF" } } },
  { cat: "Haze", name: "Seafoam Fog", p: { glow: { radius: 750, strength: 220, threshold: 0.3, edge: "soft", gamma: 0.8, sat: 40, falloff: 80 }, color: { on: true, hex: "#6FE8D8" } } }
] };
