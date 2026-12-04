// Lab Console for OBS 1.3: the Motion group, the same controls as the After Effects Lab
// effects (ae/core/brew_ae.h addMotion + ae/core/motion.h). One list feeds the shader
// uniforms (every tool), the dock's Motion card, the motion presets and saved looks.
// Lab Live reuses this file: keep names, ranges and defaults in step with AE.

(function () {
"use strict";
const SEL = (key, label, def, options, group) => ({ key, label, type: "int", widget: "select", def, options, group, motion: true });
const F = (key, label, min, max, step, def, group) => ({ key, label, type: "float", min, max, step, def, group, motion: true });

const MOTION = [
  SEL("motion_on", "Animate", 0, [[0, "Off"], [1, "On"]], "Motion"),
  F("mo_speed", "Speed %", 0, 400, 1, 100, "Motion"),
  F("mo_loop", "Loop (frames)", 0, 600, 1, 0, "Motion"),
  F("mo_seed", "Seed", 0, 999, 1, 0, "Motion"),
  SEL("mo_boil", "Boil", 0, [[0, "Off"], [1, "Every frame"], [2, "On 2s"], [3, "On 3s"], [4, "On 4s"], [6, "On 6s"], [12, "On 12s"]], "Motion"),
  F("mo_drift_x", "Drift X px/s", -500, 500, 1, 0, "Move"),
  F("mo_drift_y", "Drift Y px/s", -500, 500, 1, 0, "Move"),
  F("mo_spin", "Spin deg/s", -360, 360, 1, 0, "Move"),
  F("mo_pulse", "Pulse %", 0, 100, 1, 0, "Light"),
  F("mo_pulse_rate", "Pulse rate Hz", 0, 10, 0.05, 1, "Light"),
  F("mo_flicker", "Flicker %", 0, 100, 1, 0, "Light"),
  F("mo_flicker_rate", "Flicker rate Hz", 0, 30, 0.1, 12, "Light"),
  F("mo_jitter", "Jitter px", 0, 50, 0.5, 0, "Shake"),
  F("mo_jitter_rate", "Jitter rate Hz", 0, 30, 0.1, 12, "Shake"),
  F("mo_reveal", "Reveal %", 0, 100, 1, 100, "Reveal"),
  SEL("mo_reveal_mode", "Reveal mode", 0, [[0, "Fade"], [1, "Wipe"], [2, "Dissolve"], [3, "Scan"]], "Reveal"),
  F("mo_reveal_angle", "Wipe angle", -180, 180, 1, 0, "Reveal"),
  // set by the dock from OBS's video settings (frames for Loop and Boil), not shown
  Object.assign(F("mo_fps", "Frame rate", 1, 240, 0.001, 30, "Motion"), { hidden: true })
];

function motionDefaults() { const o = {}; for (const p of MOTION) o[p.key] = p.def; return o; }
const MOTION_KEYS = MOTION.map((p) => p.key);

// Six motion presets (the dock's Motion card). Only motion keys; fps is kept.
const MOTION_PRESETS = [
  { name: "Still", v: {} },
  { name: "Gentle drift", v: { motion_on: 1, mo_drift_x: 14, mo_drift_y: 6, mo_pulse: 10, mo_pulse_rate: 0.25 } },
  { name: "VHS shake", v: { motion_on: 1, mo_jitter: 3, mo_jitter_rate: 8, mo_flicker: 25, mo_flicker_rate: 10, mo_boil: 2 } },
  { name: "Heartbeat", v: { motion_on: 1, mo_pulse: 40, mo_pulse_rate: 1.2 } },
  { name: "Strobe", v: { motion_on: 1, mo_flicker: 70, mo_flicker_rate: 14 } },
  { name: "Slow reveal", v: { motion_on: 1, mo_reveal: 0, mo_reveal_mode: 1 }, reveal: 4 }
];
function presetValues(preset, fps) {
  return Object.assign(motionDefaults(), preset.v, { mo_fps: fps || 30 });
}

// Look B + Morph (dock side, like AE's Look B + Morph): blend every control of a tool.
// Numbers blend, colours blend per channel, menu choices switch at 50%. Motion keys are left alone.
function hexMix(a, b, k) {
  const pa = parseInt(String(a).slice(1), 16) || 0, pb = parseInt(String(b).slice(1), 16) || 0;
  const ch = (n, s) => (n >> s) & 255;
  return "#" + [16, 8, 0].map((s) => Math.round(ch(pa, s) + (ch(pb, s) - ch(pa, s)) * k).toString(16).padStart(2, "0")).join("").toUpperCase();
}
function morphValues(params, a, b, k) {
  k = Math.min(1, Math.max(0, k));
  const o = {};
  for (const p of params) {
    if (p.motion) continue;
    const x = a[p.key], y = b[p.key] == null ? x : b[p.key];
    if (x == null) continue;
    if (p.type === "float") o[p.key] = +(x + (y - x) * k).toFixed(4);
    else if (p.type === "color") o[p.key] = hexMix(x, y, k);
    else o[p.key] = k < 0.5 ? x : y;
  }
  return o;
}

// Same time base as ae/core/motion.h Clock, for tests and the dock (seconds in, effective seconds out)
function clock(m, timeSec) {
  const fps = m.mo_fps > 0 ? m.mo_fps : 30;
  if (!m.motion_on) return { on: false, te: timeSec, loopSec: 0, frame: 0 };
  let tc = timeSec, loopSec = 0;
  if (m.mo_loop > 0) { const L = m.mo_loop / fps; tc = ((tc % L) + L) % L; loopSec = L * m.mo_speed / 100; }
  return { on: true, te: tc * m.mo_speed / 100, loopSec, frame: Math.floor(tc * fps + 1e-6) };
}
function cycles(c, hz) {
  if (!c.on) return 0;
  if (c.loopSec > 0) return Math.round(hz * c.loopSec) / c.loopSec * c.te;
  return hz * c.te;
}

const api = { MOTION, MOTION_KEYS, MOTION_PRESETS, motionDefaults, presetValues, morphValues, hexMix, clock, cycles };
if (typeof module !== "undefined") module.exports = api;
if (typeof window !== "undefined") window.LabMotion = api;
})();
