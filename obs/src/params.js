"use strict";
// Lab Console for OBS: the controls of each shader filter and its looks.
// One source for three things: the shader's uniform block (tools/build-obs.js writes it),
// the dock's sliders, and the looks (taken from the Photoshop Lab presets, so the names
// and numbers match Scanline Lab and Halo Lab in Photoshop).
// Uniform names avoid GLSL keywords and built-ins (OBS turns the shader into GLSL on Mac).

const SEL = (key, label, def, options, group) => ({ key, label, type: "int", widget: "select", def, options, group });
const F = (key, label, min, max, step, def, group, live) => ({ key, label, type: "float", min, max, step, def, group, live: !!live });
const COL = (key, label, def, group) => ({ key, label, type: "color", def, group });

const TOOLS = {
  scanline: {
    id: "scanline", name: "Scanline Lab", code: "CRT-06", glow: "#bc71fe", file: "scanline-lab", motionInBody: true,
    blurb: "Old CRT tube: scanlines, phosphor mask, curved glass, bloom, rolling band.",
    params: [
      F("mix_amount", "Mix", 0, 100, 1, 100, "Output"),
      F("line_count", "Lines", 60, 1200, 1, 240, "Screen"),
      F("conv_x", "Converge X", -8, 8, 0.1, 1, "Screen"),
      F("conv_y", "Converge Y", -8, 8, 0.1, 0, "Screen"),
      SEL("mask_type", "Mask", 1, [[0, "None"], [1, "Grille"], [2, "Shadow"], [3, "Slot"]], "Mask"),
      F("mask_scale", "Mask size", 1, 6, 0.5, 1, "Mask"),
      F("mask_strength", "Mask strength", 0, 100, 1, 45, "Mask"),
      F("scan_strength", "Scan strength", 0, 100, 1, 55, "Scanlines"),
      F("scan_width", "Beam width", 10, 100, 1, 45, "Scanlines"),
      F("tube_bloom", "Bloom", 0, 100, 1, 35, "Tube"),
      F("tube_curve", "Curve", 0, 100, 1, 25, "Tube"),
      F("tube_corner", "Corners", 0, 100, 1, 30, "Tube"),
      F("tube_vignette", "Vignette", 0, 100, 1, 35, "Tube"),
      F("noise_amt", "Noise", 0, 100, 1, 6, "Signal"),
      F("roll_pos", "Band position", 0, 100, 1, 30, "Signal"),
      F("roll_strength", "Band strength", 0, 100, 1, 0, "Signal"),
      F("roll_speed", "Band speed", 0, 100, 1, 0, "Signal", true),
      F("flicker", "Flicker", 0, 100, 1, 0, "Signal", true),
      F("brightness", "Brightness", 50, 200, 1, 115, "Finish"),
      F("contrast", "Contrast", 50, 200, 1, 105, "Finish"),
      SEL("tint_mode", "Phosphor", 0, [[0, "Colour"], [1, "Green"], [2, "Amber"], [3, "White"]], "Finish")
    ]
  },
  halo: {
    id: "halo", name: "Halo Lab", code: "MG-04", glow: "#ff2fd6", file: "halo-lab",
    blurb: "Dreamy bloom: light spreads from the bright parts, with streaks and a tint.",
    params: [
      F("mix_amount", "Mix", 0, 100, 1, 100, "Output"),
      SEL("quality", "Quality", 1, [[0, "Fast"], [1, "Normal"], [2, "High"]], "Output"),
      F("glow_radius", "Radius", 1, 1000, 1, 431, "Glow"),
      F("glow_strength", "Strength", 0, 500, 1, 299, "Glow"),
      F("glow_threshold", "Threshold", 0, 3, 0.01, 1.45, "Glow"),
      F("glow_gamma", "Gamma", 0.1, 3, 0.01, 0.63, "Glow"),
      F("glow_sat", "Saturation", 0, 100, 1, 52, "Glow"),
      F("glow_falloff", "Falloff", 0, 100, 1, 50, "Glow"),
      SEL("key_mode", "Key", 0, [[0, "Brightness"], [1, "Light colour"]], "Key"),
      SEL("keycol_on", "Key colour", 0, [[0, "Off"], [1, "On"]], "Key"),
      COL("keycol_color", "Key hue", "#8A4DFF", "Key"),
      F("keycol_range", "Hue range", 5, 180, 1, 30, "Key"),
      SEL("tint_on", "Tint", 0, [[0, "Off"], [1, "On"]], "Colour"),
      COL("tint_color", "Tint colour", "#E0305A", "Colour"),
      SEL("streak_dir", "Streaks", 0, [[0, "Off"], [1, "Horizontal"], [2, "Vertical"], [3, "Cross"]], "Streaks"),
      F("streak_length", "Streak length", 0, 100, 1, 60, "Streaks"),
      F("streak_strength", "Streak strength", 0, 100, 1, 40, "Streaks"),
      SEL("streak_color", "Streak colour", 0, [[0, "Blue"], [1, "Own"]], "Streaks"),
      F("grain_amt", "Grain", 0, 100, 1, 0, "Finish"),
      F("darken", "Background darken", 0, 100, 1, 0, "Finish"),
      F("pulse", "Pulse", 0, 100, 1, 0, "Live", true),
      F("pulse_speed", "Pulse speed", 0, 100, 1, 30, "Live", true)
    ]
  }
};

function defaults(tool) {
  const o = {};
  for (const p of TOOLS[tool].params) o[p.key] = p.def;
  return o;
}

// Photoshop preset (state.js shape, merged over DEFAULTS) -> shader uniform values
function scanlineFromPS(P) {
  return {
    line_count: P.screen.lines, conv_x: P.conv.x, conv_y: P.conv.y,
    mask_type: { none: 0, grille: 1, shadow: 2, slot: 3, dots: 2 }[P.mask.type] ?? 1,
    mask_scale: P.mask.scale, mask_strength: P.mask.strength,
    scan_strength: P.scan.strength, scan_width: P.scan.width,
    tube_bloom: P.tube.bloom, tube_curve: P.tube.curve, tube_corner: P.tube.corner, tube_vignette: P.tube.vignette,
    noise_amt: P.signal.noise, roll_pos: P.signal.roll, roll_strength: P.signal.rollStrength,
    brightness: P.finish.brightness, contrast: P.finish.contrast,
    tint_mode: { none: 0, green: 1, amber: 2, white: 3 }[P.finish.tint] ?? 0
  };
}
function haloFromPS(P) {
  const g = P.glow, kc = P.keycol || {}, st = P.streak || {}, col = P.color || {}, fin = P.finish || {};
  return {
    glow_radius: g.radius, glow_strength: g.strength, glow_threshold: g.threshold, glow_gamma: g.gamma, glow_sat: g.sat,
    glow_falloff: g.falloff == null ? 50 : g.falloff, key_mode: g.key === "light" ? 1 : 0,
    keycol_on: kc.on ? 1 : 0, keycol_color: kc.hex || "#8A4DFF", keycol_range: kc.range == null ? 30 : kc.range,
    tint_on: col.on ? 1 : 0, tint_color: col.hex || "#E0305A",
    streak_dir: st.on ? ({ h: 1, v: 2, x: 3 }[st.dir] || 1) : 0, streak_length: st.length == null ? 60 : st.length,
    streak_strength: st.strength == null ? 40 : st.strength, streak_color: st.color === "own" ? 1 : 0,
    grain_amt: fin.grain || 0, darken: fin.darken || 0
  };
}

// Live extras for OBS only (moving band, flicker, pulse): added to a few looks
const LIVE = {
  scanline: { "Busted VHS Set": { roll_speed: 25, flicker: 20 }, "Consumer TV": { flicker: 8 }, "Green Phosphor": { flicker: 6 }, "Amber Terminal": { flicker: 6 } },
  halo: { "Neon Rain": { pulse: 20, pulse_speed: 35 }, "Neon Bloom": { pulse: 15, pulse_speed: 25 } }
};

// Build the looks from the Photoshop presets (needs the repo; the build embeds the result)
function buildLooks(root) {
  const path = require("path");
  const out = {};
  const sc = require(path.join(root, "plugins/crt-phaser/js/state.js"));
  out.scanline = sc.PRESETS.filter((p) => !(p.p.phase && p.p.phase.mode && p.p.phase.mode !== "off"))
    .map((p) => ({ cat: p.cat, name: p.name, v: Object.assign(defaults("scanline"), scanlineFromPS(sc.merge(sc.DEFAULTS, p.p)), LIVE.scanline[p.name] || {}) }));
  const hl = require(path.join(root, "ports/halo-3/state.js"));   // ports stay on 3.0 until the Glow Lab 4.0 port gate
  out.halo = hl.PRESETS.map((p) => ({ cat: p.cat, name: p.name, v: Object.assign(defaults("halo"), haloFromPS(hl.merge(hl.DEFAULTS, p.p)), LIVE.halo[p.name] || {}) }));
  return out;
}

// HLSL uniform block for obs-shaderfilter (annotations make its own properties UI too)
function hexToRgba(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => +(v / 255).toFixed(4)).concat([1]);
}
function uniformBlock(tool) {
  const lines = [];
  for (const p of TOOLS[tool].params.concat(M.MOTION)) {
    if (p.type === "color") {
      lines.push(`uniform float4 ${p.key}<\n    string label = "${p.label}";\n> = {${hexToRgba(p.def).join(", ")}};`);
    } else if (p.widget === "select") {
      const opts = p.options.map(([v, l], i) => `    int option_${i}_value = ${v};\n    string option_${i}_label = "${l}";`).join("\n");
      lines.push(`uniform int ${p.key}<\n    string label = "${p.label}";\n    string widget_type = "select";\n${opts}\n> = ${p.def};`);
    } else {
      const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v));
      lines.push(`uniform float ${p.key}<\n    string label = "${p.label}";\n    string widget_type = "slider";\n    float minimum = ${f(p.min)};\n    float maximum = ${f(p.max)};\n    float step = ${f(p.step)};\n> = ${f(p.def)};`);
    }
  }
  return lines.join("\n");
}

// 1.3, 1.4: the Motion groups (obs/src/motion.js), same controls as the AE effects, on every tool
const M = require("./motion.js");

// 1.1: Dithers, Chroma, Depth and Decompressor Lab (obs/src/tools-wave2.js); dock order = Lab code order
const W2 = require("./tools-wave2.js");
Object.assign(TOOLS, W2.TOOLS2);
for (const k of Object.keys(TOOLS).sort((a, b) => TOOLS[a].code.split("-")[1] - TOOLS[b].code.split("-")[1])) { const T = TOOLS[k]; delete TOOLS[k]; TOOLS[k] = T; }
const GEN = W2.GEN;
// A look saved in Photoshop, After Effects, Premiere or a Lab app -> this filter's values, inside each control's range.
// null when it needs something the live filter doesn't have.
const SAVED = Object.assign({ scanline: "plugins/crt-phaser/js/state.js", halo: "ports/halo-3/state.js" }, W2.SOURCES), FROM = Object.assign({ scanline: scanlineFromPS, halo: haloFromPS }, W2.FROM_PS);
function fromSaved(tool, p, root) {
  const st = require(require("path").join(root, SAVED[tool])), P = st.merge(st.DEFAULTS, p), v = Object.assign(defaults(tool), FROM[tool](P));
  if (tool === "scanline" && P.phase && P.phase.mode && P.phase.mode !== "off") return null;
  if (tool === "ascii" && (P.source === "phrase" || P.ascii.algo === "poem")) return null;
  for (const c of TOOLS[tool].params) {
    const x = v[c.key];
    if (c.type === "float") v[c.key] = Number.isFinite(+x) ? Math.max(c.min, Math.min(c.max, +x)) : c.def;
    else if (c.type === "int" ? !c.options.some(([k]) => k === x) : !/^#[0-9A-F]{6}$/i.test(x)) v[c.key] = c.def;
  }
  return v;
}
function buildAllLooks(root) { return Object.assign(buildLooks(root), W2.buildLooks2(root, defaults)); }

if (typeof module !== "undefined") module.exports = { TOOLS, GEN, MOTION: M.MOTION, defaults, buildLooks: buildAllLooks, uniformBlock, hexToRgba, scanlineFromPS, haloFromPS, fromSaved, SAVED };
