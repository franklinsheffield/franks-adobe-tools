"use strict";
// Dithers Lab look pack "Print Shop" (24 looks). Import file: dithers-lab-print-shop.json
const G = (id, x) => Object.assign({ engine: "halftone", algo: { halftone: id } }, x);
const D = (id, x) => Object.assign({ engine: "dither", algo: { dither: id } }, x);
const T = (inks, paper) => ({ mode: "tonal", tonal: { tone: "custom", inks, paper } });
const pre = (o) => ({ pre: Object.assign({ on: true }, o) });
module.exports = { tool: "dithers-brew", name: "Dithers Lab", pack: "Print Shop", file: "dithers-lab-print-shop.json", looks: [
  { cat: "Riso", name: "Riso Teal + Fluoro Orange", p: G("round", Object.assign(T(["#FF7A3D", "#00838A"], "#F6F1E4"), { lpi: 38, fx: Object.assign(pre({ contrast: 12 }), { misreg: { on: true, amount: 2 } }) })) },
  { cat: "Riso", name: "Riso Purple + Yellow", p: G("round", Object.assign(T(["#FFE800", "#765BA7"], "#FBF7EC"), { lpi: 34, fx: { misreg: { on: true, amount: 3 } } })) },
  { cat: "Riso", name: "Riso Green + Red Zine", p: D("fs", Object.assign(T(["#FF665E", "#00A95C"], "#F4EFE3"), { pixel: 2, fx: pre({ contrast: 15 }) })) },
  { cat: "Riso", name: "Riso Burgundy Stipple", p: D("stipple", Object.assign(T(["#F2A0A8", "#914E72"], "#FAF3EA"), { pixel: 1 })) },
  { cat: "Riso", name: "Riso Three-Drum", p: G("round", Object.assign(T(["#FFE800", "#FF48B0", "#0078BF"], "#F7F2E7"), { lpi: 32, fx: { misreg: { on: true, amount: 3 }, gain: { on: true, amount: 1 } } })) },
  { cat: "Poster", name: "Gig Poster Halftone", p: G("round", Object.assign(T(["#FFB000", "#D7263D", "#1B1B1E"], "#F2E8CF"), { lpi: 22, fx: Object.assign(pre({ contrast: 30 }), { distress: { on: true, amount: 25 } }) })) },
  { cat: "Poster", name: "Two-Tone Diamond Poster", p: G("diamond", Object.assign(T(["#3DDC97", "#24124D"], "#EDE7FF"), { lpi: 26, angle: 15 })) },
  { cat: "Poster", name: "Ellipse Pop Screen", p: G("ellipse", Object.assign(T(["#FF4F79", "#2B2D42"], "#FFF3E6"), { lpi: 24, angle: 60 })) },
  { cat: "Poster", name: "Square Dot Brutalist", p: G("square", { lpi: 26, angle: 45, mono: { ink: "#111111", paper: "#E9E5DA" }, fx: pre({ contrast: 25 }) }) },
  { cat: "Press", name: "Morning Edition", p: G("round", { lpi: 42, angle: 45, mono: { ink: "#1E1E1E", paper: "#EDE6D6" }, fx: Object.assign(pre({ contrast: 10 }), { gain: { on: true, amount: 1 } }) }) },
  { cat: "Press", name: "Tabloid Coarse", p: G("round", { lpi: 18, angle: 45, mono: { ink: "#151515", paper: "#F2EEE3" }, fx: Object.assign(pre({ contrast: 30 }), { distress: { on: true, amount: 20 } }) }) },
  { cat: "Press", name: "Fanzine Photocopy", p: G("grain", { lpi: 34, mono: { ink: "#0A0A0A", paper: "#F5F5F0" }, fx: Object.assign(pre({ contrast: 40, sharpen: 40 }), { distress: { on: true, amount: 35 } }) }) },
  { cat: "Press", name: "Comic Dots CMYK", p: G("round", { mode: "cmyk", lpi: 24, fx: Object.assign(pre({ contrast: 15 }), { misreg: { on: true, amount: 2 } }) }) },
  { cat: "Engraving", name: "Steel Plate Engraving", p: D("lineweight", { pixel: 1, tune: { direction: "d", spacing: 4 }, mono: { ink: "#1C2A3A", paper: "#F1ECDD" }, fx: pre({ contrast: 25, sharpen: 50 }) }) },
  { cat: "Engraving", name: "Copper Etch", p: G("line", { lpi: 46, angle: 30, mono: { ink: "#6B2E12", paper: "#F3E3CC" }, fx: pre({ contrast: 18 }) }) },
  { cat: "Engraving", name: "Crosshatch Ink", p: G("cross", { lpi: 34, angle: 45, mono: { ink: "#151515", paper: "#FBF8F0" }, fx: pre({ contrast: 20 }) }) },
  { cat: "Engraving", name: "Topographic Night", p: D("contour", { pixel: 2, tune: { weight: 3 }, mono: { ink: "#7CF3FF", paper: "#07121E" } }) },
  { cat: "Screen", name: "Blue Hour Duotone", p: G("round", Object.assign(T(["#8FB8FF", "#1A2350"], "#E9EEF8"), { lpi: 40 })) },
  { cat: "Screen", name: "Cyanotype Print", p: D("jjn", Object.assign(T(["#6FA8D6", "#1B5E8C", "#0B2A4A"], "#E8F1F8"), { pixel: 2 })) },
  { cat: "Screen", name: "Sepia Halftone", p: G("round", Object.assign(T(["#D8B98A", "#8A6239", "#2B1B0E"], "#F6EBD9"), { lpi: 44 })) },
  { cat: "Pixel", name: "Handheld Olive (Bayer)", p: D("b4", { mode: "grade", pixel: 3, grade: { palette: "custom", colors: ["#1F1F14", "#4A5A2A", "#94A65A", "#D8E2A8"], off: [] } }) },
  { cat: "Pixel", name: "Vapor Dusk (Atkinson)", p: D("atk", { mode: "grade", pixel: 2, grade: { palette: "vapor", off: [] } }) },
  { cat: "Pixel", name: "Neon Night (Bayer 8)", p: D("b8", { mode: "grade", pixel: 2, grade: { palette: "neon", off: [] } }) },
  { cat: "Pixel", name: "Earth 4 Stipple", p: D("fs", Object.assign(T(["#D9B38C", "#A47148", "#6F4E37", "#2F1B0C"], "#F2E8CF"), { pixel: 2 })) }
] };
