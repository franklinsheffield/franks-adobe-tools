"use strict";
// ASCII Lab look pack "Terminal Colours" (20 looks). Import file: ascii-lab-terminal-colours.json
const S = (...a) => a.map(([c, p]) => ({ c, p }));
const ICE = S(["#1F5FBF", 0], ["#4FB4FF", 50], ["#F0FBFF", 100]);
module.exports = { tool: "ascii-lab", name: "ASCII Lab", pack: "Terminal Colours", file: "ascii-lab-terminal-colours.json", looks: [
  { cat: "Terminal", name: "Cobalt Console", p: { ascii: { font: "console", size: 10, set: "classic", density: 30 }, map: { stops: S(["#0A2A8A", 0], ["#2F7BFF", 50], ["#D8E8FF", 100]), glow: 45, fill: 25 } } },
  { cat: "Terminal", name: "Rose Terminal", p: { ascii: { font: "console", size: 10, set: "classic", density: 35, contrast: 25 }, map: { stops: S(["#C2185B", 0], ["#FF4F9A", 45], ["#FFE0EE", 100]), glow: 55, fill: 30 } } },
  { cat: "Terminal", name: "White Phosphor", p: { ascii: { font: "console", size: 10, set: "classic", density: 35, contrast: 25 }, map: { stops: S(["#9A9AA8", 0], ["#FFFFFF", 100]), glow: 60, fill: 30 } } },
  { cat: "Terminal", name: "Binary Ice", p: { ascii: { algo: "luma", font: "console", size: 9, set: "binary", density: 40, contrast: 20 }, map: { driver: "tone", stops: ICE, glow: 55, fill: 35 } } },
  { cat: "Terminal", name: "Block Graphics", p: { ascii: { font: "console", size: 12, set: "blocks", density: 20, headroom: 20 }, map: { stops: S(["#3A3A3A", 0], ["#C8FF2E", 100]), steps: 5, glow: 30, fill: 20 } } },
  { cat: "Gradient", name: "Toxic Sweep", p: { ascii: { algo: "ordered", size: 9, density: 30 }, map: { driver: "across", angle: 0, stops: S(["#39FF14", 0], ["#E8FF3B", 50], ["#FF2FD6", 100]), glow: 45, fill: 20 } } },
  { cat: "Gradient", name: "Ocean Radial", p: { ascii: { algo: "shapetone", size: 9, density: 30 }, map: { driver: "radial", driver2: "tone", mix: 40, stops: S(["#03045E", 0], ["#00B4D8", 50], ["#CAF0F8", 100]), reverse: true, glow: 45, fill: 25 } } },
  { cat: "Gradient", name: "Lava Lamp", p: { ascii: { algo: "equal", size: 9, density: 30 }, map: { driver: "tone", stops: S(["#5A0A2A", 0], ["#FF3B30", 40], ["#FF9500", 70], ["#FFE38A", 100]), glow: 50, fill: 20 } } },
  { cat: "Gradient", name: "Aurora", p: { ascii: { algo: "ordered", size: 9, density: 30 }, map: { driver: "across", angle: 90, stops: S(["#3DF2FF", 0], ["#39FF88", 40], ["#9C7BFF", 75], ["#FF2FD6", 100]), glow: 55, fill: 25 } } },
  { cat: "Gradient", name: "Candy Bands", p: { ascii: { algo: "shapetone", size: 10, set: "classic", density: 30 }, map: { driver: "tone", steps: 5, overlap: true, stops: S(["#FF8FA3", 0], ["#FFD6E0", 35], ["#9BF6FF", 70], ["#CAFFBF", 100]), glow: 30, fill: 15 } } },
  { cat: "Gradient", name: "Heat Map", p: { ascii: { algo: "equal", size: 8, density: 25 }, map: { driver: "tone", stops: S(["#1A0A5A", 0], ["#7A1FA2", 25], ["#FF2E63", 50], ["#FF9F1C", 75], ["#FFFFB0", 100]), glow: 40, fill: 10 } } },
  { cat: "Photo", name: "Photo Mosaic Small", p: { ascii: { algo: "equal", size: 6, set: "dense", density: 15 }, map: { driver: "photo", boost: 40, glow: 20, fill: 0 } } },
  { cat: "Photo", name: "Photo Mosaic Bold", p: { ascii: { algo: "equal", font: "console", size: 14, set: "classic", density: 20 }, map: { driver: "photo", boost: 70, glow: 40, fill: 30 } } },
  { cat: "Photo", name: "Photo Glow Blocks", p: { ascii: { font: "console", size: 11, set: "blocks", density: 15 }, map: { driver: "photo", boost: 60, glow: 60, fill: 15 } } },
  { cat: "Print", name: "Sepia Typewriter", p: { ascii: { algo: "shapetone", font: "classic", size: 9, set: "dense", density: 30 }, map: { driver: "tone", stops: S(["#8A7A5A", 0], ["#F1EADB", 100]), paper: "colour", paperColor: "#1E1A14", glow: 15, fill: 20 } } },
  { cat: "Print", name: "Red Darkroom", p: { ascii: { algo: "shapetone", font: "classic", size: 9, set: "classic", density: 30 }, map: { driver: "tone", stops: S(["#7A0A12", 0], ["#FF3B3B", 60], ["#FFD0C8", 100]), paper: "colour", paperColor: "#160203", glow: 35, fill: 25 } } },
  { cat: "Print", name: "Navy Blueprint Fine", p: { ascii: { algo: "shapetone", font: "classic", size: 7, set: "dense", density: 30 }, map: { driver: "tone", stops: S(["#5F8FD8", 0], ["#FFFFFF", 100]), paper: "colour", paperColor: "#0A1F45", glow: 15, fill: 30 } } },
  { cat: "Depth", name: "Depth Neon", p: { ascii: { algo: "equal", size: 9, density: 30 }, map: { driver: "depth", stops: S(["#FF2FD6", 0], ["#9C7BFF", 50], ["#3DF2FF", 100]), glow: 45, fill: 10 } } },
  { cat: "Depth", name: "Depth Fire", p: { ascii: { algo: "equal", size: 9, density: 30 }, map: { driver: "depth", stops: S(["#C4141B", 0], ["#FF5A00", 45], ["#FFB300", 75], ["#FFF59D", 100]), reverse: true, glow: 40, fill: 10 } } },
  { cat: "Depth", name: "Depth Ghost", p: { ascii: { algo: "luma", size: 9, density: 25 }, map: { driver: "depth", stops: S(["#202030", 0], ["#B8C8FF", 100]), glow: 55, fill: 25 } } }
] };
