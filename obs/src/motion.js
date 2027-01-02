// Lab Console for OBS 1.4: the Motion groups, the same controls as the After Effects Lab effects
// (ae/core/brew_ae.h addMotion, ae/core/motion2_ae.h, ae/core/motion.h). Ease in, Loop blend and timed
// reveals are for rendered clips and stay in After Effects; live, use Reveal In / Out. One list feeds the shader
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
  SEL("mo_hold", "Frame hold", 1, [[1, "Off"], [2, "On 2s"], [3, "On 3s"], [4, "On 4s"], [6, "On 6s"], [12, "On 12s"]], "Motion"),
  F("mo_drift_x", "Drift X px/s", -500, 500, 1, 0, "Move"),
  F("mo_drift_y", "Drift Y px/s", -500, 500, 1, 0, "Move"),
  F("mo_spin", "Spin deg/s", -360, 360, 1, 0, "Move"),
  F("mo_pulse", "Pulse %", 0, 100, 1, 0, "Light"),
  F("mo_pulse_rate", "Pulse rate Hz", 0, 10, 0.05, 1, "Light"),
  F("mo_tempo", "Tempo BPM", 0, 300, 0.1, 0, "Light"),
  F("mo_beat_shift", "Beat shift %", 0, 100, 1, 0, "Light"),
  SEL("mo_pulse_shape", "Pulse shape", 0, [[0, "Sine"], [1, "Breathe"], [2, "Heart"], [3, "Beat"], [4, "Build"], [5, "Blink"]], "Light"),
  F("mo_flicker", "Flicker %", 0, 100, 1, 0, "Light"),
  F("mo_flicker_rate", "Flicker rate Hz", 0, 30, 0.1, 12, "Light"),
  F("mo_jitter", "Jitter px", 0, 50, 0.5, 0, "Shake"),
  F("mo_jitter_rate", "Jitter rate Hz", 0, 30, 0.1, 12, "Shake"),
  F("mo_smooth", "Smoothness %", 0, 100, 1, 0, "Shake"),
  F("mo_sweep", "Sweep %", 0, 100, 1, 0, "Sweep"),
  F("mo_sweep_speed", "Passes/s", -4, 4, 0.01, 0.25, "Sweep"),
  F("mo_sweep_width", "Width %", 5, 100, 1, 50, "Sweep"),
  F("mo_reveal", "Reveal %", 0, 100, 1, 100, "Reveal"),
  SEL("mo_reveal_mode", "Reveal mode", 0, [[0, "Fade"], [1, "Wipe"], [2, "Dissolve"], [3, "Scan"], [4, "Iris"], [5, "Brights"], [6, "Clouds"], [7, "Blocks"]], "Reveal"),
  F("mo_reveal_angle", "Wipe angle", -180, 180, 1, 0, "Reveal"),
  F("mo_reveal_soft", "Softness %", 0, 100, 1, 4, "Reveal"),
  // set by the dock from OBS's video settings (frames for Loop and Boil), not shown
  Object.assign(F("mo_fps", "Frame rate", 1, 240, 0.001, 30, "Motion"), { hidden: true })
];

// Hover help, one line per control
const HELP = {
  motion_on: "Turns all of the motion below on or off. Off is the plain effect.",
  mo_speed: "How fast everything moves, including the effect's own live parts.",
  mo_loop: "Repeat after this many frames, with every pulse and shake landing back on its start. 0 never repeats.",
  mo_seed: "Another number gives another random pattern.",
  mo_boil: "Re-rolls the random parts every few frames, like hand-drawn animation.",
  mo_hold: "The motion steps every few frames like stop motion. Your video keeps running.",
  mo_drift_x: "Slides the effect's pattern sideways. The picture stays still.",
  mo_drift_y: "Slides the effect's pattern up or down. The picture stays still.",
  mo_spin: "Turns the effect's pattern, in degrees per second.",
  mo_pulse: "How strongly the effect swells in brightness.",
  mo_pulse_rate: "Pulses per second. With a Tempo it is pulses per beat: 1 = every beat, 0.25 = once a bar.",
  mo_tempo: "Beats per minute of your track. 0 counts Pulse in seconds. TAP TEMPO sets it by ear.",
  mo_beat_shift: "Nudges the pulse earlier until it lands on your track's beat.",
  mo_pulse_shape: "Sine is even, Breathe is slow at the bottom, Heart is a double beat, Beat hits and fades, Build grows then drops, Blink is on and off.",
  mo_flicker: "Random dips in brightness.",
  mo_flicker_rate: "Flickers per second.",
  mo_jitter: "Shakes the effect by up to this many pixels (at 1080p).",
  mo_jitter_rate: "Shakes per second. 1 to 3 with Smoothness at 100 feels handheld.",
  mo_smooth: "0 jumps from one position to the next, 100 glides. Works on Jitter and Flicker.",
  mo_sweep: "Gathers the effect into a soft band that travels across the picture.",
  mo_sweep_speed: "Times the band crosses per second. Below 0 it runs the other way.",
  mo_sweep_width: "How much of the picture the band covers.",
  mo_reveal: "How much of the effect is in: 0 is the plain picture, 100 is the full effect.",
  mo_reveal_mode: "How the effect comes in: Fade, a Wipe, dots, from the top, from the centre, bright parts first, soft patches or blocks.",
  mo_reveal_angle: "Direction of the Wipe and of the Sweep.",
  mo_reveal_soft: "How soft the edge of the reveal is."
};
for (const p of MOTION) if (HELP[p.key]) p.help = HELP[p.key];

// Tempo from taps (ms): the average gap of the run that ends with the last tap; a pause of 2 s starts again
function tapTempo(taps) {
  let i = taps.length - 1; while (i > 0 && taps[i] - taps[i - 1] < 2000) i--;
  const n = taps.length - 1 - i; if (n < 1) return 0;
  return Math.min(300, Math.round(600000 / ((taps[taps.length - 1] - taps[i]) / n)) / 10);
}

function motionDefaults() { const o = {}; for (const p of MOTION) o[p.key] = p.def; return o; }
const MOTION_KEYS = MOTION.map((p) => p.key);

// Motion presets (the dock's Motion card). Only motion keys; fps is kept.
const MOTION_PRESETS = [
  { name: "Still", tip: "No motion: puts every motion control back", v: {} },
  { name: "Gentle drift", tip: "Slow slide with a light pulse", v: { motion_on: 1, mo_drift_x: 14, mo_drift_y: 6, mo_pulse: 10, mo_pulse_rate: 0.25 } },
  { name: "VHS shake", tip: "Jumpy tape shake and flicker", v: { motion_on: 1, mo_jitter: 3, mo_jitter_rate: 8, mo_flicker: 25, mo_flicker_rate: 10, mo_boil: 2 } },
  { name: "Heartbeat", tip: "Double beat like a heart", v: { motion_on: 1, mo_pulse: 60, mo_pulse_rate: 1.2, mo_pulse_shape: 2 } },
  { name: "Strobe", tip: "Fast, strong flicker. Warn viewers who are sensitive to flashing light", v: { motion_on: 1, mo_flicker: 70, mo_flicker_rate: 14 } },
  { name: "Slow reveal", tip: "Wipes the effect in over 4 seconds", v: { motion_on: 1, mo_reveal: 0, mo_reveal_mode: 1 }, reveal: 4 },
  { name: "Float", tip: "Slow drift with a soft breath, always forward", v: { motion_on: 1, mo_drift_x: 12, mo_drift_y: -6, mo_pulse: 25, mo_pulse_rate: 0.2, mo_pulse_shape: 1 } },
  { name: "Sweep", tip: "A soft band of the effect travels across", v: { motion_on: 1, mo_sweep: 100, mo_sweep_speed: 0.2, mo_sweep_width: 50 } },
  { name: "Handheld", tip: "Smooth handheld shake", v: { motion_on: 1, mo_jitter: 4, mo_jitter_rate: 2, mo_smooth: 100 } },
  { name: "On the beat", tip: "Hits on every beat at 120 BPM; use TAP TEMPO for your track", v: { motion_on: 1, mo_pulse: 70, mo_pulse_rate: 1, mo_tempo: 120, mo_pulse_shape: 3 } },
  { name: "Stop motion", tip: "The motion steps every 3 frames", v: { motion_on: 1, mo_hold: 3, mo_boil: 3, mo_drift_x: 20 } },
  { name: "Clouds in", tip: "The effect grows in soft patches over 4 seconds", v: { motion_on: 1, mo_reveal: 0, mo_reveal_mode: 6, mo_reveal_soft: 25 }, reveal: 4 }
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
  if (m.mo_hold > 1) { const n = m.mo_hold / fps; tc = Math.floor(tc / n + 1e-3) * n; }
  return { on: true, te: tc * m.mo_speed / 100, loopSec, frame: Math.floor(tc * fps + 1e-6) };
}
function cycles(c, hz) {
  if (!c.on) return 0;
  if (c.loopSec > 0) return (Math.round(hz * c.loopSec) || Math.sign(hz)) / c.loopSec * c.te;
  return hz * c.te;
}

const api = { tapTempo, MOTION, MOTION_KEYS, MOTION_PRESETS, motionDefaults, presetValues, morphValues, hexMix, clock, cycles };
if (typeof module !== "undefined") module.exports = api;
if (typeof window !== "undefined") window.LabMotion = api;
})();
