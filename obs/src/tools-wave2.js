"use strict";
// Lab Console for OBS 1.1: Dithers Lab, Chroma Lab, Depth Lab and Decompressor Lab; 1.2: ASCII Lab.
// Same shape as params.js (controls, looks from the Photoshop presets) plus GEN: code
// that tools/build-obs.js pastes into the .hlsl bodies at /*@GEN:name@*/ (tables
// that HLSL can't initialise in one line, taken from the Photoshop engines).
const path = require("path");
const SEL = (key, label, def, options, group, extra) => Object.assign({ key, label, type: "int", widget: "select", def, options, group }, extra || {});
const F = (key, label, min, max, step, def, group, live) => ({ key, label, type: "float", min, max, step, def, group, live: !!live });
const COL = (key, label, def, group, extra) => Object.assign({ key, label, type: "color", def, group }, extra || {});
const ONOFF = [[0, "Off"], [1, "On"]];

// gradient controls: n colours (shown) + n positions (hidden; looks set them)
function GRAD(pre, label, n, group, stops) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(COL(`${pre}c${i + 1}`, `${label} ${i + 1}`, stops[i][1], group));
  for (let i = 0; i < n; i++) out.push(F(`${pre}p${i + 1}`, `${label} ${i + 1} at`, 0, 100, 1, stops[i][0], group));
  for (let i = 0; i < n; i++) out[n + i].hidden = true;
  return out;
}
// fit Photoshop stops [{p, c}] to exactly n stops: insert midpoints in the widest gap, or
// drop the stop whose removal changes the gradient least
function fitStops(stops, n) {
  const hex = (c) => String(c).replace("#", "").toUpperCase();
  const rgb = (h) => [0, 2, 4].map((i) => parseInt(hex(h).slice(i, i + 2), 16));
  const toHex = (a) => "#" + a.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase();
  let s = stops.map((x) => ({ p: Number(x.p), c: rgb(x.c) })).sort((a, b) => a.p - b.p);
  if (s[0].p > 0) s.unshift({ p: 0, c: s[0].c.slice() });
  if (s[s.length - 1].p < 100) s.push({ p: 100, c: s[s.length - 1].c.slice() });
  while (s.length < n) {
    let gi = 0, g = -1;
    for (let i = 0; i < s.length - 1; i++) if (s[i + 1].p - s[i].p > g) { g = s[i + 1].p - s[i].p; gi = i; }
    const a = s[gi], b = s[gi + 1];
    s.splice(gi + 1, 0, { p: (a.p + b.p) / 2, c: a.c.map((v, k) => (v + b.c[k]) / 2) });
  }
  while (s.length > n) {
    let bi = 1, be = Infinity;
    for (let i = 1; i < s.length - 1; i++) {
      const a = s[i - 1], b = s[i + 1], t = (s[i].p - a.p) / Math.max(1e-6, b.p - a.p);
      const e = s[i].c.reduce((acc, v, k) => acc + Math.abs(v - (a.c[k] + (b.c[k] - a.c[k]) * t)), 0);
      if (e < be) { be = e; bi = i; }
    }
    s.splice(bi, 1);
  }
  return s.map((x) => [Math.round(x.p), toHex(x.c)]);
}
function gradVals(pre, stops, n) {
  const o = {};
  fitStops(stops, n).forEach(([p, c], i) => { o[`${pre}c${i + 1}`] = c; o[`${pre}p${i + 1}`] = p; });
  return o;
}

// ------------------------------------------------------------------ Decompressor Lab
const decompressor = {
  id: "decompressor", name: "Decompressor Lab", code: "DC-05", glow: "#39ff14", file: "decompressor-lab", icon: "decompressor.png",
  blurb: "Digital decay: real JPEG blocks, chroma bleed, bit crush, fax, datamosh, glitch slices, pixel sort.",
  params: [
    F("mix_amount", "Mix", 0, 100, 1, 100, "Output"),
    SEL("lab_quality", "Quality", 1, [[0, "Fast"], [1, "Balanced"], [2, "High"]], "Output"),
    SEL("jpeg_on", "JPEG", 1, ONOFF, "JPEG"),
    F("jpeg_quality", "Quality", 1, 100, 1, 12, "JPEG"),
    F("generations", "Generations", 1, 30, 1, 3, "JPEG"),
    SEL("chroma_mode", "Chroma", 1, [[0, "4:4:4"], [1, "4:2:0"], [2, "4:1:1"]], "JPEG"),
    SEL("block_size", "Block size", 1, [[1, "1x"], [2, "2x"], [3, "3x"], [4, "4x"]], "JPEG"),
    F("fry", "Deep fry", 0, 100, 1, 0, "JPEG"),
    SEL("crush_mode", "Crush", 0, [[0, "Bits"], [1, "Fax"]], "Crush"),
    F("bit_depth", "Bits", 1, 8, 1, 8, "Crush"),
    F("fax_level", "Fax level", 0, 100, 1, 50, "Crush"),
    F("mosh_amount", "Mosh", 0, 100, 1, 0, "Datamosh"),
    F("mosh_dir", "Direction", 0, 360, 1, 0, "Datamosh"),
    F("mosh_block", "Block", 2, 64, 1, 16, "Datamosh"),
    F("glitch_slices", "Slices", 0, 40, 1, 0, "Glitch"),
    F("glitch_offset", "Offset", 0, 200, 1, 40, "Glitch"),
    F("glitch_seed", "Seed", 1, 99, 1, 1, "Glitch"),
    SEL("sort_on", "Pixel sort", 0, ONOFF, "Sort"),
    F("sort_lo", "Low", 0, 100, 1, 25, "Sort"),
    F("sort_hi", "High", 0, 100, 1, 80, "Sort"),
    SEL("sort_dir", "Direction", 0, [[0, "Across"], [1, "Down"]], "Sort"),
    F("sort_length", "Length", 1, 100, 1, 60, "Sort"),
    SEL("sort_reverse", "Reverse", 0, ONOFF, "Sort"),
    F("glitch_speed", "Glitch speed", 0, 100, 1, 0, "Live", true)
  ]
};
function decompressorFromPS(P) {
  return {
    jpeg_on: P.jpeg.on ? 1 : 0, jpeg_quality: P.jpeg.quality, generations: P.jpeg.generations,
    chroma_mode: { "444": 0, "420": 1, "411": 2 }[P.jpeg.chroma] ?? 1, fry: P.jpeg.fry || 0,
    crush_mode: P.crush.mode === "fax" ? 1 : 0, bit_depth: Math.max(1, Math.min(8, P.crush.bits)), fax_level: P.crush.fax == null ? 50 : P.crush.fax,
    mosh_amount: P.mosh.amount, mosh_dir: P.mosh.dir, mosh_block: P.mosh.block,
    glitch_slices: P.glitch.slices, glitch_offset: P.glitch.offset, glitch_seed: P.glitch.seed,
    sort_on: P.sort && P.sort.on ? 1 : 0, sort_lo: P.sort.lo, sort_hi: P.sort.hi, sort_dir: P.sort.dir === "vertical" ? 1 : 0,
    sort_length: P.sort.length || 100, sort_reverse: P.sort.reverse ? 1 : 0,
    mix_amount: P.finish.mix
  };
}
// JPEG tables (decompressor engine) + DCT cosines, as array fills
function genDct() {
  const QY = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99];
  const QC = [17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99, 24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99, 99, 99, 99, 99, 99].concat(new Array(32).fill(99));
  const lines = [];
  for (let i = 0; i < 64; i += 8) {
    const row = [];
    for (let k = i; k < i + 8; k++) {
      const x = Math.floor(k / 8), u = k % 8;
      const c = Math.cos((2 * x + 1) * u * Math.PI / 16) * (u === 0 ? Math.SQRT1_2 : 1) / 2;
      row.push(`CS[${k}] = ${c.toFixed(7)};`);
    }
    lines.push("    " + row.join(" "));
  }
  for (const [nm, T] of [["QY", QY], ["QC", QC]]) for (let i = 0; i < 64; i += 8) lines.push("    " + T.slice(i, i + 8).map((v, j) => `${nm}[${i + j}] = ${v.toFixed(1)};`).join(" "));
  return lines.join("\n");
}


// ------------------------------------------------------------------ Dithers Lab tables
// spot (halftone) and pattern kinds share one rank table: raw value -> tone percentile,
// so a flat d% grey prints about d% ink (rankLUT / tile rank-equalising in Photoshop)
const SCREEN_IDS = ["round", "ellipse", "diamond", "square", "line", "cross", "hex", "rings", "wave", "checker", "grain"];
const PATTERN_IDS = ["modlines", "modcolumn", "modtilt", "moddisp", "circuit", "vhatch", "brick", "knit", "serpent", "stitchv", "stitchh", "star", "grid", "clock", "cyber"];
function rankTables(root) {
  const PI = Math.PI, SQ3 = Math.sqrt(3);
  const SP = {
    round: (u, v) => { const x = 2 * u - 1, y = 2 * v - 1; return 0.5 * (1 - 0.5 * (Math.cos(PI * x) + Math.cos(PI * y))); },
    ellipse: (u, v) => { const x = 2 * u - 1, y = 2 * v - 1; return (0.6 * x * x + y * y) / 1.6; },
    diamond: (u, v) => (Math.abs(2 * u - 1) + Math.abs(2 * v - 1)) / 2,
    square: (u, v) => Math.max(Math.abs(2 * u - 1), Math.abs(2 * v - 1)),
    line: (u, v) => Math.abs(2 * v - 1),
    cross: (u, v) => Math.min(Math.abs(2 * u - 1), Math.abs(2 * v - 1)),
    rings: (u, v) => { const x = 2 * u - 1, y = 2 * v - 1; const t = Math.sqrt(x * x + y * y) / 1.41421356 * 2.5; return Math.abs((t - Math.floor(t)) - 0.5) * 2; },
    wave: (u, v) => { const x = 2 * u - 1, y = 2 * v - 1; return Math.min(1, Math.abs(y + 0.4 * Math.sin(PI * x)) / 1.4); },
    checker: (u, v) => { const x = 2 * u - 1, y = 2 * v - 1; return (1 - Math.cos(PI * x) * Math.cos(PI * y)) / 2; },
    hex: (u, v) => { const X = u, Y = v * SQ3; let d = 1e9; for (const [px, py] of [[0, 0], [1, 0], [0.5, SQ3 / 2], [0, SQ3], [1, SQ3]]) d = Math.min(d, (X - px) ** 2 + (Y - py) ** 2); return Math.min(1, Math.sqrt(d) / 0.57735); }
  };
  SP.grain = SP.round;
  const RAW = require(path.join(root, "plugins/dithers-brew/js/patterns.js"))._internal.RAW;
  const tables = [];
  const table = (vals) => {
    vals.sort((a, b) => a - b);
    const lo = vals[0], hi = vals[vals.length - 1], N = vals.length, T = [];
    for (let k = 0; k <= 32; k++) {
      const r = lo + (hi - lo) * k / 32;
      let a = 0, b = N; while (a < b) { const m = (a + b) >> 1; if (vals[m] < r) a = m + 1; else b = m; }   // first >= r
      let e = a; while (e < N && vals[e] <= r) e++;                                                   // ties: mid rank
      T.push(Math.min(1, Math.max(0, (a + e) / 2 / N)));
    }
    return { lo, hi: hi > lo ? hi : lo + 1e-6, T };
  };
  for (const id of SCREEN_IDS) { const v = []; const M = 160; for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) v.push(Math.min(1, Math.max(0, SP[id]((i + 0.5) / M, (j + 0.5) / M)))); tables.push(table(v)); }
  for (const id of PATTERN_IDS) { const v = []; const p = 6, n = 144; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) v.push(RAW[id](x, y, p)); tables.push(table(v)); }
  return tables;
}
function genRank() {
  const root = path.resolve(__dirname, "../..");
  const lines = [];
  rankTables(root).forEach((t, k) => {
    const v = t.T.slice(0, 32).concat([1, 1, 1, 1]).map((x) => x.toFixed(5));   // the very top of a spot never inks (as rankLUT)
    const f4 = [];
    for (let i = 0; i < 36; i += 4) f4.push(`V[${i / 4}] = float4(${v.slice(i, i + 4).join(", ")});`);
    lines.push(`    ${k ? "else " : ""}if (kind == ${k}) { lo = ${t.lo.toFixed(6)}; hi = ${t.hi.toFixed(6)};`);
    lines.push("        " + f4.slice(0, 5).join(" "));
    lines.push("        " + f4.slice(5).join(" ") + " }");
  });
  return lines.join("\n");
}
// ASCII ramps from the Photoshop 5x7 font (light -> dark, blank first); 35 bits as two floats
const GLYPH_SETS = ["classic", "dense", "digits", "binary", "blocks"];
const ASCII_JS = () => require(path.resolve(__dirname, "../../shared/ascii.js"));
function genGlyphs() {
  const A = ASCII_JS();
  const enc = (b) => { let a = 0, c = 0; for (let i = 0; i < 20; i++) if (b[i]) a += 2 ** i; for (let i = 20; i < 35; i++) if (b[i]) c += 2 ** (i - 20); return `float2(${a}.0, ${c}.0)`; };
  const sets = GLYPH_SETS.map((id) => A.buildRamp(id));
  sets.push(["F", "R", "A", "N", "K"].map((c) => A.glyphBits(c)));          // 5: text halftone FRANK
  sets.push(["-", "\\", "|", "/"].map((c) => A.glyphBits(c)));             // 6: edge glyphs
  const lines = [];
  sets.forEach((g, k) => {
    lines.push(`    ${k ? "else " : ""}if (set == ${k}) {`);
    lines.push(`        n = ${g.length};`);
    for (let i = 0; i < g.length; i += 4) lines.push("        " + g.slice(i, i + 4).map((b, j) => `G[${i + j}] = ${enc(b)};`).join(" "));
    lines.push("    }");
  });
  return lines.join("\n");
}
// palettes (Palette mode) from palettes.js, up to 16 colours each
function paletteList() {
  return require(path.resolve(__dirname, "../../plugins/dithers-brew/js/palettes.js")).PALETTES.filter((p) => p.colors.length <= 16);
}
function genPalettes() {
  const lines = [];
  paletteList().forEach((p, k) => {
    const c = p.colors.map((h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => (v / 255).toFixed(4)); });
    lines.push(`    ${k ? "else " : ""}if (palette == ${k}) {`);
    lines.push(`        n = ${c.length};`);
    for (let i = 0; i < c.length; i += 4) lines.push("        " + c.slice(i, i + 4).map((v, j) => `C[${i + j}] = float3(${v.join(", ")});`).join(" "));
    lines.push("    }");
  });
  return lines.join("\n");
}

// ------------------------------------------------------------------ Dithers Lab
const LINE_IDS = ["wavescan", "waveamp", "lineweight", "contour", "spiral", "ripple", "stipple", "crosswave"];
const ED_IDS = ["fs", "fsj", "atk", "jjn", "stu", "bur", "sl", "sierra3", "sierra2"];
const ORD_IDS = ["b2", "b4", "b8", "b16", "c4", "c8", "d8", "l6", "ign", "white", "thr"];
const PATTERN_OPTS = [[0, "Bayer 2x2"], [1, "Bayer 4x4"], [2, "Bayer 8x8"], [3, "Bayer 16x16"], [4, "Cluster 4x4"], [5, "Cluster 8x8"], [6, "Diamond 8x8"], [7, "Line 6x6"],
  [8, "Diffuse (live)"], [9, "White noise"], [10, "Threshold"], [11, "Wave scan"], [12, "Wave amplitude"], [13, "Line weight"], [14, "Contour lines"], [15, "Spiral"],
  [16, "Ripple"], [17, "Stipple"], [18, "Crosswave"], [19, "Modulation lines"], [20, "Modulation columns"], [21, "Modulation tilt"], [22, "Dispersed modulation"],
  [23, "Circuit"], [24, "Variable hatch"], [25, "Brick"], [26, "Knit"], [27, "Serpentine"], [28, "Vertical stitch"], [29, "Horizontal stitch"], [30, "Star"],
  [31, "Grid"], [32, "Clock"], [33, "Cyber"]];
function ditherPatternIndex(id) {
  if (ED_IDS.includes(id)) return 8;
  if (ORD_IDS.includes(id)) return ORD_IDS.indexOf(id);
  if (LINE_IDS.includes(id)) return 11 + LINE_IDS.indexOf(id);
  if (PATTERN_IDS.includes(id)) return 19 + PATTERN_IDS.indexOf(id);
  return 8;
}
const dithers = {
  id: "dithers", name: "Dithers Lab", code: "DB-01", glow: "#ff9f1c", file: "dithers-lab", icon: "dithers-brew.png",
  blurb: "Print screens live: halftone, ordered and pattern dithers, line art, tonal / CMYK / RGB / palette inks.",
  params: [
    F("mix_amount", "Mix", 0, 100, 1, 100, "Output"),
    SEL("lab_quality", "Quality", 1, [[0, "Fast"], [1, "Balanced"], [2, "High"]], "Output"),
    SEL("engine", "Engine", 0, [[0, "Halftone"], [1, "Dither"]], "Engine"),
    SEL("screen", "Screen", 0, SCREEN_IDS.map((id, i) => [i, ["Round dot", "Ellipse", "Diamond", "Square", "Line", "Cross-hatch", "Hex dots", "Rings", "Wavy line", "Checker dot", "Xerox grain"][i]]), "Engine"),
    SEL("pattern", "Dither", 8, PATTERN_OPTS, "Engine"),
    F("lpi", "LPI", 5, 150, 1, 35, "Screen"),
    F("screen_angle", "Angle", 0, 180, 1, 45, "Screen"),
    SEL("edge_smooth", "Edges", 1, [[0, "Hard"], [1, "Smooth"]], "Screen"),
    F("pixel_size", "Pixel size", 1, 12, 1, 1, "Dither"),
    SEL("smooth_px", "Resample", 0, [[0, "Pixel"], [1, "Smooth"]], "Dither"),
    F("spacing_amt", "Spacing", 2, 30, 1, 6, "Dither"),
    F("weight_amt", "Weight", 1, 8, 1, 2, "Dither"),
    SEL("line_dir", "Direction", 0, [[0, "Across"], [1, "Down"], [2, "Diagonal"], [3, "Radial"]], "Dither"),
    F("threshold_amt", "Threshold", 0, 100, 1, 50, "Tune"),
    F("strength_amt", "Strength", 0, 100, 1, 100, "Tune"),
    F("jitter_amt", "Jitter", 0, 100, 1, 0, "Tune"),
    SEL("color_mode", "Colour", 0, [[0, "Mono"], [1, "Tonal"], [2, "CMYK"], [3, "RGB"], [4, "Palette"]], "Colour"),
    SEL("ink_count", "Inks", 2, [[2, "2"], [3, "3"], [4, "4"]], "Colour"),
    COL("ink1", "Ink 1", "#000000", "Colour"),
    COL("ink2", "Ink 2", "#1B2A49", "Colour"),
    COL("ink3", "Ink 3", "#808080", "Colour"),
    COL("ink4", "Ink 4", "#181818", "Colour"),
    SEL("paper_on", "Paper", 1, [[0, "Clear"], [1, "Paper"]], "Colour"),
    COL("paper_col", "Paper colour", "#FFFFFF", "Colour"),
    SEL("palette", "Palette", 0, paletteList().map((p, i) => [i, p.name]), "Colour"),
    F("spread", "Spread", 0, 100, 1, 50, "Colour"),
    F("pre_bright", "Brightness", -100, 100, 1, 0, "Image"),
    F("pre_contrast", "Contrast", -100, 100, 1, 0, "Image"),
    F("pre_black", "Black point", 0, 250, 1, 0, "Image"),
    F("pre_white", "White point", 1, 255, 1, 255, "Image"),
    F("pre_invert", "Invert", 0, 100, 1, 0, "Image"),
    F("pre_sharpen", "Sharpen", 0, 100, 1, 0, "Image"),
    F("gain_amt", "Dot gain", 0, 8, 1, 0, "Print"),
    F("distress_amt", "Distress", 0, 100, 1, 0, "Print"),
    F("misreg_amt", "Misregister", 0, 20, 1, 0, "Print"),
    SEL("colour_view", "Colour in view", 0, ONOFF, "Print"),
    F("crawl", "Screen crawl", 0, 100, 1, 0, "Live", true),
    F("boil", "Noise boil", 0, 100, 1, 0, "Live", true)
  ]
};
// ------------------------------------------------------------------ ASCII Lab (own filter since 2026-12-04)
// glyph sets: the 5x7 font ramps; ASCII Lab character sets map to the nearest of these
const ASCII_SET_MAP = { classic: 0, dense: 1, digits: 2, binary: 3, blocks: 4, letters: 0, math: 0, hatch: 0, symbols: 1, dots: 4, bars: 4, custom: 1 };
const DRV = [[0, "Tone"], [1, "Across"], [2, "Centre"], [3, "Random"], [4, "Photo"], [5, "Palette"]];
const ascii = {
  id: "ascii", name: "ASCII Lab", code: "AL-11", glow: "#c8ff2e", file: "ascii-lab", icon: "ascii-lab.png",
  blurb: "The picture as characters, every character its own colour: tone, across, centre, photo or palette.",
  params: [
    F("mix_amount", "Mix", 0, 100, 1, 100, "Output"),
    SEL("glyphs", "Characters", 1, [[0, "Classic"], [1, "Dense"], [2, "Digits"], [3, "Binary"], [4, "Blocks"]], "Characters"),
    F("ascii_cell", "Size", 8, 64, 1, 20, "Characters"),
    F("ascii_edge", "Edge glyphs", 0, 100, 1, 25, "Characters"),
    F("brighten", "Brighten", 0, 100, 1, 40, "Characters"),
    F("tone_contrast", "Contrast", -100, 100, 1, 10, "Characters"),
    F("density", "Density", -100, 100, 1, 25, "Characters"),
    F("headroom", "Headroom", 0, 50, 1, 12, "Characters"),
    SEL("invert_on", "Invert", 0, ONOFF, "Characters"),
    SEL("driver", "Colour by", 0, DRV, "Colour map"),
    ...GRAD("g", "Colour", 4, "Colour map", [[0, "#2F8F00"], [33, "#5FC70D"], [55, "#8CFF1A"], [100, "#F4FFD0"]]),
    SEL("driver2", "Mix in", -1, [[-1, "Nothing"], [0, "Tone"], [1, "Across"], [2, "Centre"], [3, "Random"]], "Colour map"),
    F("map_mix", "Mix amount", 0, 100, 1, 0, "Colour map"),
    F("map_angle", "Angle", 0, 360, 1, 0, "Colour map"),
    F("map_cx", "Centre X", 0, 100, 1, 50, "Colour map"),
    F("map_cy", "Centre Y", 0, 100, 1, 50, "Colour map"),
    F("map_seed", "Colour seed", 1, 99, 1, 1, "Colour map"),
    F("boost", "Colour boost", 0, 100, 1, 0, "Colour map"),
    F("map_contrast", "Map contrast", -100, 100, 1, 0, "Colour map"),
    F("steps", "Steps", 0, 12, 1, 0, "Colour map"),
    SEL("reverse_on", "Reverse", 0, ONOFF, "Colour map"),
    SEL("paper", "Paper", 0, [[0, "Black"], [1, "White"], [2, "Colour"], [3, "None"], [4, "Photo"]], "Finish"),
    COL("paper_col", "Paper colour", "#05040C", "Finish"),
    F("glow", "Glow", 0, 100, 1, 35, "Finish"),
    F("fill", "Background characters", 0, 100, 1, 30, "Finish"),
    F("boil", "Glyph boil", 0, 100, 1, 0, "Live", true)
  ]
};
function asciiFromPS(P) {
  const a = P.ascii, m = P.map, D = { tone: 0, across: 1, radial: 2, random: 3, photo: 4, match: 5, depth: 0, order: 1 };
  const v = {
    glyphs: ASCII_SET_MAP[a.set] ?? 1, ascii_cell: Math.max(8, Math.min(64, Math.round(a.size * 2))),
    ascii_edge: a.edge || 0, tone_contrast: a.contrast || 0, density: a.density || 0, headroom: a.headroom == null ? 12 : a.headroom, invert_on: a.invert ? 1 : 0,
    driver: D[m.driver] ?? 0, driver2: m.driver2 && m.driver2 !== "none" && D[m.driver2] != null && D[m.driver2] < 4 ? D[m.driver2] : -1,
    map_mix: m.mix || 0, map_angle: m.driver === "order" ? 0 : ((m.angle || 0) % 360 + 360) % 360, map_cx: m.cx, map_cy: m.cy, map_seed: Math.max(1, Math.min(99, m.seed || 1)),
    boost: m.boost || 0, map_contrast: m.contrast || 0, steps: m.steps || 0,
    // live there is no depth map: Depth reads as brightness reversed (near = bright), as in Photoshop without a depth source
    reverse_on: (m.reverse ? 1 : 0) ^ (m.driver === "depth" ? 1 : 0),
    paper: { black: 0, white: 1, colour: 2, none: 3, photo: 4 }[m.paper] ?? 0, paper_col: m.paperColor || "#05040C",
    glow: m.glow || 0, fill: m.fill || 0
  };
  return Object.assign(v, gradVals("g", m.stops, 4));
}

function dithersFromPS(P0) {
  const P = require(path.resolve(__dirname, "../../plugins/dithers-brew/js/state.js")).normAscii(JSON.parse(JSON.stringify(P0)));
  const pal = paletteList();
  const v = {
    engine: P.engine === "dither" ? 1 : 0,
    screen: Math.max(0, SCREEN_IDS.indexOf(P.algo.halftone)),
    pattern: ditherPatternIndex(P.algo.dither),
    lpi: P.lpi, edge_smooth: P.aa ? 1 : 0, screen_angle: ((P.angle % 180) + 180) % 180, pixel_size: P.pixel || 1, smooth_px: P.resample === "smooth" ? 1 : 0,
    spacing_amt: P.tune.spacing, weight_amt: P.tune.weight, line_dir: { h: 0, v: 1, d: 2, r: 3 }[P.tune.direction] ?? 0,
    threshold_amt: P.tune.threshold, strength_amt: P.tune.strength, jitter_amt: P.tune.jitter,
    color_mode: { mono: 0, tonal: 1, cmyk: 2, rgb: 3, grade: 4 }[P.mode] ?? 0,
    spread: P.grade.spread == null ? 50 : P.grade.spread,
    palette: Math.max(0, pal.findIndex((x) => x.id === P.grade.palette)),
    colour_view: P.colorView && P.colorView.on ? 1 : 0
  };
  // paper: a Photoshop look with no paper shows the document's white underneath
  if (P.mode === "mono") { v.ink1 = P.mono.ink; v.paper_col = P.mono.paper || "#FFFFFF"; }
  if (P.mode === "tonal") {
    const inks = P.tonal.inks.slice(0, 4);
    inks.forEach((c, i) => { v["ink" + (i + 1)] = c; });
    v.ink_count = Math.max(2, inks.length); v.paper_col = P.tonal.paper || "#FFFFFF";
  }
  const pre = P.fx.pre;
  if (pre.on) {
    Object.assign(v, { pre_bright: pre.brightness, pre_contrast: pre.contrast, pre_black: pre.black, pre_white: pre.white,
      pre_invert: typeof pre.invert === "number" ? pre.invert : (pre.invert ? 100 : 0), pre_sharpen: pre.sharpen });
  }
  if (P.fx.gain.on) v.gain_amt = Math.max(0, P.fx.gain.amount);
  if (P.fx.distress.on) v.distress_amt = P.fx.distress.amount;
  if (P.fx.misreg.on) v.misreg_amt = P.fx.misreg.amount;
  return v;
}

// ------------------------------------------------------------------ Chroma Lab
const CT_METAL = [[0, "#0A0C10"], [30, "#5A6270"], [55, "#F4F7FA"], [62, "#C0C6CE"], [70, "#8C95A3"], [100, "#FFFFFF"]];
const chroma = {
  id: "chroma", name: "Chroma Lab", code: "CT-02", glow: "#00e5ff", file: "chroma-lab", icon: "chrometone.png",
  blurb: "Liquid chrome from the picture: tone bands through a metal gradient, relief light, shine and bloom.",
  params: [
    F("mix_amount", "Mix", 0, 100, 1, 100, "Output"),
    SEL("lab_quality", "Quality", 1, [[0, "Fast"], [1, "Balanced"], [2, "High"]], "Output"),
    SEL("surface", "Surface", 0, [[0, "Classic"], [1, "Photo"]], "Surface"),
    SEL("reflect_mode", "Reflect", 0, [[0, "Gradient"], [1, "Horizon"]], "Surface"),
    ...GRAD("m", "Metal", 6, "Metal", CT_METAL),
    SEL("invert_on", "Invert", 0, ONOFF, "Metal"),
    F("tone_blur", "Blur", 0, 20, 0.5, 2, "Tone"),
    F("tone_contrast", "Contrast", 20, 300, 1, 140, "Tone"),
    F("tone_mid", "Midpoint", 0, 100, 1, 50, "Tone"),
    F("band_count", "Bands", 0, 10, 1, 3, "Bands"),
    F("band_phase", "Phase", 0, 360, 1, 0, "Bands"),
    SEL("band_shape", "Shape", 0, [[0, "Sine"], [1, "Triangle"], [2, "Hard"]], "Bands"),
    F("band_soft", "Softness", 0, 100, 1, 50, "Bands"),
    F("band_mix", "Band mix", 0, 100, 1, 60, "Bands"),
    F("relief_depth", "Depth", 0, 100, 1, 45, "Relief"),
    F("light_angle", "Light angle", 0, 360, 1, 135, "Relief"),
    F("gloss", "Gloss", 0, 100, 1, 40, "Relief"),
    F("spec", "Shine", 0, 100, 1, 60, "Relief"),
    F("relief_soft", "Softness", 0, 20, 0.5, 3, "Relief"),
    F("horizon", "Horizon", 0, 100, 1, 52, "Horizon"),
    F("wave", "Wave", 0, 100, 1, 35, "Horizon"),
    F("wave_size", "Wave size", 0, 100, 1, 40, "Horizon"),
    ...GRAD("s", "Sky", 3, "Horizon", [[0, "#FFFFFF"], [55, "#BFD9FF"], [100, "#7FA8E8"]]),
    ...GRAD("g", "Ground", 4, "Horizon", [[0, "#3A2418"], [45, "#B86A3C"], [73, "#DCAE8C"], [100, "#FFF1DC"]]),
    F("bloom", "Bloom", 0, 100, 1, 20, "Finish"),
    F("grain", "Grain", 0, 100, 1, 0, "Finish"),
    SEL("grain_live", "Grain motion", 0, [[0, "Still"], [1, "Live"]], "Finish"),
    F("shimmer", "Band shimmer", 0, 100, 1, 0, "Live", true),
    F("wave_drift", "Horizon drift", 0, 100, 1, 0, "Live", true)
  ]
};
function chromaFromPS(P) {
  const photo = P.surface && P.surface.from === "photo";
  const v = Object.assign({
    surface: photo ? 1 : 0, reflect_mode: photo && P.surface.reflect === "horizon" ? 1 : 0, invert_on: P.look.invert ? 1 : 0,
    tone_blur: P.tone.blur, tone_contrast: P.tone.contrast, tone_mid: P.tone.mid,
    band_count: P.bands.count, band_phase: P.bands.phase, band_shape: { sine: 0, triangle: 1, hard: 2 }[P.bands.shape] ?? 0, band_soft: P.bands.soft, band_mix: P.bands.mix,
    relief_depth: P.relief.depth, light_angle: P.relief.angle, gloss: P.relief.gloss, spec: P.relief.spec, relief_soft: P.relief.soft,
    horizon: P.surface.horizon, wave: P.surface.wave, wave_size: P.surface.waveSize,
    bloom: P.finish.bloom, grain: P.finish.grain, mix_amount: 100 - (P.finish.mix || 0)
  }, gradVals("m", P.look.stops, 6), gradVals("s", P.surface.sky, 3), gradVals("g", P.surface.ground, 4));
  return v;
}

// ------------------------------------------------------------------ Depth Lab
const depth = {
  id: "depth", name: "Depth Lab", code: "DT-03", glow: "#f5ff3b", file: "depth-lab", icon: "depthtone.png",
  blurb: "Depth from brightness (+ floor plane), drawn as contours, terraces, relief, depth waves, heat, anaglyph or haze.",
  params: [
    F("mix_amount", "Mix", 0, 100, 1, 100, "Output"),
    SEL("lab_quality", "Quality", 1, [[0, "Fast"], [1, "Balanced"], [2, "High"]], "Output"),
    SEL("style", "Style", 1, [[0, "Contours"], [1, "Terraces"], [2, "Relief"], [3, "Ridges"], [4, "Heat"], [5, "Anaglyph"], [6, "Haze"]], "Style"),
    F("photo", "Photo mix", 0, 100, 1, 0, "Style"),
    SEL("depth_view", "Show depth", 0, ONOFF, "Style"),
    SEL("depth_mode", "Depth from", 0, [[0, "Brightness"], [1, "Floor + bright"]], "Depth"),
    SEL("depth_auto", "Auto range", 1, ONOFF, "Depth"),
    F("horizon", "Horizon", 0, 95, 1, 45, "Depth"),
    F("pop", "Pop", 0, 100, 1, 50, "Depth"),
    F("depth_smooth", "Smooth", 0, 20, 0.5, 2, "Depth"),
    F("depth_far", "Far", 0, 100, 1, 0, "Depth"),
    F("depth_near", "Near", 0, 100, 1, 100, "Depth"),
    SEL("depth_invert", "Invert", 0, ONOFF, "Depth"),
    ...GRAD("d", "Colour", 6, "Colours", [[0, "#1B1F3B"], [25, "#35507A"], [50, "#4F7CAC"], [62, "#80A0BC"], [75, "#A0B2C3"], [100, "#F2E8CF"]]),
    F("fog", "Fog", 0, 100, 1, 0, "Colours"),
    COL("fog_color", "Fog colour", "#C9D6DF", "Colours"),
    F("levels", "Levels", 2, 60, 1, 12, "Lines"),
    F("line_width", "Width", 0.5, 8, 0.1, 2, "Lines"),
    F("line_every", "Every", 1, 5, 1, 1, "Lines"),
    SEL("line_by", "Colour by", 0, [[0, "Solid"], [1, "Depth"]], "Lines"),
    COL("line_color", "Line colour", "#111111", "Lines"),
    SEL("fill_on", "Fill", 0, ONOFF, "Lines"),
    SEL("index_on", "Index lines", 1, ONOFF, "Lines"),
    F("light_angle", "Light angle", 0, 360, 1, 135, "Light"),
    F("shadow", "Shadow", 0, 30, 1, 6, "Light"),
    F("light_strength", "Strength", 0, 100, 1, 60, "Light"),
    F("light_shine", "Shine", 0, 100, 1, 30, "Light"),
    F("light_detail", "Detail", 0, 100, 1, 100, "Light"),
    F("ridge_spacing", "Spacing", 2, 30, 1, 7, "Ridges"),
    F("ridge_lift", "Lift", 0, 100, 1, 40, "Ridges"),
    SEL("ridge_by", "Colour by", 0, [[0, "Depth"], [1, "Photo"]], "Ridges"),
    COL("ridge_bg", "Background", "#000000", "Ridges"),
    SEL("ridge_dir", "Direction", 0, [[0, "Rows"], [1, "Columns"]], "Ridges"),
    F("ridge_tilt", "Tilt", 0, 100, 1, 0, "Ridges"),
    F("ridge_contrast", "Contrast", 0, 100, 1, 0, "Ridges"),
    F("ridge_glow", "Glow", 0, 100, 1, 0, "Ridges"),
    F("ana_strength", "3D strength", 0, 100, 1, 40, "Anaglyph"),
    SEL("ana_grey", "Grey left eye", 1, ONOFF, "Anaglyph"),
    F("haze_blur", "Far blur", 0, 30, 1, 6, "Haze"),
    F("haze_warm", "Near warmth", 0, 100, 1, 100, "Haze"),
    COL("near_tint", "Near tint", "#FFB36B", "Haze"),
    F("scroll", "Ridge scroll", 0, 100, 1, 0, "Live", true)
  ]
};
function depthFromPS(P) {
  return Object.assign({
    style: ["contours", "terraces", "relief", "ridges", "heat", "anaglyph", "haze"].indexOf(P.style), photo: P.photo || 0,
    depth_mode: 0, depth_auto: P.depth.auto === false ? 0 : 1, horizon: P.depth.horizon, pop: P.depth.pop, depth_smooth: P.depth.smooth, depth_invert: P.depth.invert ? 1 : 0,
    depth_far: P.depth.far == null ? 0 : P.depth.far, depth_near: P.depth.near == null ? 100 : P.depth.near,
    fog: P.look.fog || 0, fog_color: P.look.fogColor,
    levels: P.depth.levels, line_width: P.lines.width, line_every: P.lines.every, line_by: P.lines.colorBy === "depth" ? 1 : 0, line_color: P.lines.color,
    fill_on: P.lines.fill ? 1 : 0, index_on: P.lines.index ? 1 : 0,
    light_angle: P.light.angle, shadow: P.light.shadow, light_strength: P.light.strength, light_shine: P.light.shine, light_detail: P.light.detail,
    ridge_spacing: P.ridges.spacing, ridge_lift: P.ridges.lift, ridge_by: P.ridges.colorBy === "photo" ? 1 : 0, ridge_bg: P.ridges.bg,
    ridge_dir: P.ridges.dir === "cols" ? 1 : 0, ridge_tilt: P.ridges.tilt, ridge_contrast: P.ridges.contrast, ridge_glow: P.ridges.glow,
    ana_strength: P.anaglyph.strength, ana_grey: P.anaglyph.grey ? 1 : 0,
    haze_blur: P.haze.blur, haze_warm: P.haze.warm, near_tint: P.haze.nearTint
  }, gradVals("d", P.look.stops, 6));
}

const TOOLS2 = { dithers, chroma, depth, decompressor, ascii };
function genGlyphCount() {
  const A = ASCII_JS();
  return GLYPH_SETS.map((id, k) => `    if (set == ${k}) return ${A.buildRamp(id).length};`).join("\n");
}
const GEN = { dct: genDct, rank: genRank, glyphs: genGlyphs, glyphcount: genGlyphCount, palettes: genPalettes };
const FROM_PS = { depth: depthFromPS, chroma: chromaFromPS, dithers: dithersFromPS, decompressor: decompressorFromPS, ascii: asciiFromPS };
const SOURCES = { depth: "plugins/depthtone/js/state.js", chroma: "plugins/chrometone/js/state.js", dithers: "plugins/dithers-brew/js/state.js", decompressor: "plugins/decompressor/js/state.js", ascii: "plugins/ascii-lab/js/state.js" };
// Live extras for OBS only
const LIVE2 = {
  depth: { "Scan Floor": { scroll: 20 }, "Depth Waves": { scroll: 10 }, "Neon Ridges": { scroll: 12 } },
  chroma: { "Holo Foil": { shimmer: 15 }, "Y2K Ice": { shimmer: 10 }, "Photo Chrome Desert": { wave_drift: 10, grain_live: 1 } },
  dithers: { "Xerox grain photocopy": { boil: 40 }, "Riso grain (gradient noise, 2 px)": { boil: 25 } },
  ascii: { "Matrix Rain": { boil: 40 }, "Amber Monitor": { boil: 5 } },
  decompressor: { "VHS Rip": { glitch_speed: 30 }, "Broken Stream": { glitch_speed: 20 }, "Datamosh Drift": { glitch_speed: 8 }, "Old Webcam": { glitch_speed: 15 } }
};
// looks that can't run as a live filter (needs Photoshop-only data), left out of the dock
const SKIP = {
  dithers: (p) => p.cat === "DTF",
  ascii: (p) => p.cat === "Phrase",   // phrase and poem need Photoshop or Lab Studio
  chroma: (p) => p.badge === "Shape" || /^Subject/.test(p.name)   // need a cut-out shape (Photoshop only)
};

function buildLooks2(root, defaults) {
  const out = {};
  for (const t of Object.keys(TOOLS2)) {
    const st = require(path.join(root, SOURCES[t]));
    out[t] = st.PRESETS.filter((p) => !(SKIP[t] && SKIP[t](p))).map((p) => ({
      cat: p.cat, name: p.name,
      v: Object.assign(defaults(t), FROM_PS[t](st.merge(st.DEFAULTS, p.p)), (LIVE2[t] || {})[p.name] || {})
    }));
  }
  return out;
}

module.exports = { TOOLS2, GEN, FROM_PS, SOURCES, buildLooks2, fitStops, gradVals, GRAD, SEL, F, COL };
