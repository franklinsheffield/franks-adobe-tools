// Decks of Fate sounds, made with Web Audio (no files). They follow the Chamber's Sound FX switch and volume (chamber-sfx.js).
import { fxMuted as isMuted, fxOut } from "../chamber-sfx.js";

let ac = null, out = null;
function ctx() {
  if (isMuted()) return null;
  try {
    if (!ac) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; ac = new AC(); out = ac.createGain(); out.gain.value = 0.22; out.connect(fxOut(ac)); }
    if (ac.state === "suspended") ac.resume();
    return ac;
  } catch { return null; }
}
function noise(c, dur) { const b = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * dur)), c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const s = c.createBufferSource(); s.buffer = b; return s; }
function tone(c, freq, t, dur, { type = "sine", vol = 0.5, to = null } = {}) {
  const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.05);
}
function hiss(c, t, dur, { from = 1200, to = 4000, vol = 0.35, q = 0.8, type = "bandpass" } = {}) {
  const n = noise(c, dur), f = c.createBiquadFilter(), g = c.createGain(); f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  n.connect(f); f.connect(g); g.connect(out); n.start(t); n.stop(t + dur);
}
// A short House motif for each House sting.
const MOTIF = { alchemist: [392, 523, 659], observatory: [523, 784, 1047], parlour: [311, 370, 466], scriptorium: [440, 554, 659], oracle: [466, 698, 932] };

/** A riffle shuffle. */
export function shuffle() { const c = ctx(); if (!c) return; const t = c.currentTime; for (let i = 0; i < 12; i++) hiss(c, t + i * 0.035, 0.04, { from: 2500, to: 5000, vol: 0.16, q: 2 }); }
/** A card laid down (pitch rises with the slot). */
export function place(i = 0) { const c = ctx(); if (!c) return; tone(c, 600 * Math.pow(1.12, i), c.currentTime, 0.1, { type: "triangle", vol: 0.22 }); }
export function unplace() { const c = ctx(); if (!c) return; tone(c, 480, c.currentTime, 0.1, { type: "triangle", vol: 0.16, to: 340 }); }
/** A card flips. */
export function flip() { const c = ctx(); if (!c) return; const t = c.currentTime; hiss(c, t, 0.08, { from: 1800, to: 5200, vol: 0.22, q: 1.4 }); tone(c, 900, t + 0.06, 0.06, { type: "triangle", vol: 0.12 }); }
/** The curtain opens. */
export function curtain() { const c = ctx(); if (!c) return; const t = c.currentTime; hiss(c, t, 1.1, { from: 400, to: 1400, vol: 0.18, q: 0.4, type: "lowpass" }); }
/** A House sting when the Festival begins. */
export function sting(house = "oracle") { const c = ctx(); if (!c) return; const t = c.currentTime; (MOTIF[house] || MOTIF.oracle).forEach((f, i) => tone(c, f, t + i * 0.13, 0.35, { type: "triangle", vol: 0.25 })); }
/** The Venue bell: a new day. */
export function bell() { const c = ctx(); if (!c) return; const t = c.currentTime; [523, 1046, 1570].forEach((f, i) => tone(c, f, t, 1.6 - i * 0.4, { vol: 0.25 / (i + 1) })); }
/** A Debunk is called. */
export function call() { const c = ctx(); if (!c) return; const t = c.currentTime; tone(c, 330, t, 0.12, { type: "square", vol: 0.1 }); tone(c, 440, t + 0.12, 0.18, { type: "square", vol: 0.1 }); }
/** A hoax exposed: a gasp, then boos. */
export function exposed() { const c = ctx(); if (!c) return; const t = c.currentTime; hiss(c, t, 0.35, { from: 900, to: 2600, vol: 0.3, q: 0.9 });
  for (let i = 0; i < 4; i++) tone(c, 140 + Math.random() * 40, t + 0.35 + i * 0.05, 0.6, { type: "sawtooth", vol: 0.05, to: 100 }); }
/** A Debunk that misses: an awkward trombone. */
export function miss() { const c = ctx(); if (!c) return; const t = c.currentTime; [392, 370, 349, 330].forEach((f, i) => tone(c, f, t + i * 0.22, i === 3 ? 0.7 : 0.22, { type: "sawtooth", vol: 0.08, to: i === 3 ? 290 : null })); }
/** An Accident: a crack and a fizz. */
export function accident() { const c = ctx(); if (!c) return; const t = c.currentTime; hiss(c, t, 0.25, { from: 300, to: 80, vol: 0.5, q: 0.5, type: "lowpass" }); tone(c, 90, t, 0.4, { vol: 0.4, to: 40 }); hiss(c, t + 0.15, 0.6, { from: 4000, to: 9000, vol: 0.15, q: 1 }); }
/** A Spell: a shimmer. */
export function spell() { const c = ctx(); if (!c) return; const t = c.currentTime; for (let i = 0; i < 6; i++) tone(c, 1200 + i * 220, t + i * 0.04, 0.3, { vol: 0.08 }); }
/** Gear doing its work: a clink. */
export function gear() { const c = ctx(); if (!c) return; const t = c.currentTime; tone(c, 1800, t, 0.08, { type: "triangle", vol: 0.12 }); tone(c, 2400, t + 0.05, 0.1, { type: "triangle", vol: 0.08 }); }
/** Gear put on. */
export function wear() { const c = ctx(); if (!c) return; const t = c.currentTime; hiss(c, t, 0.12, { from: 800, to: 2000, vol: 0.18 }); tone(c, 700, t + 0.08, 0.1, { type: "triangle", vol: 0.15 }); }
/** Applause: louder for more seats (0..6). */
export function applause(seats = 3) { const c = ctx(); if (!c) return; const t = c.currentTime, n = 6 + seats * 6, len = 0.6 + seats * 0.2;
  for (let i = 0; i < n; i++) hiss(c, t + Math.random() * len, 0.03, { from: 1500, to: 3000, vol: 0.05 + seats * 0.02, q: 1.5 }); }
/** A Laurel won (or lost). */
export function laurel(won = true) { const c = ctx(); if (!c) return; const t = c.currentTime;
  (won ? [523, 659, 784, 1047] : [440, 392, 349]).forEach((f, i) => tone(c, f, t + i * 0.12, 0.3, { type: "triangle", vol: 0.25 })); }
/** The Festival ends. */
export function finale(won = true) { const c = ctx(); if (!c) return; const t = c.currentTime;
  (won ? [523, 659, 784, 1047, 1319] : [392, 330, 262]).forEach((f, i) => { tone(c, f, t + i * 0.16, 0.5, { type: "triangle", vol: 0.25 }); if (won) tone(c, f / 2, t + i * 0.16, 0.5, { vol: 0.12 }); });
  if (won) applause(6); }
export function coins() { const c = ctx(); if (!c) return; const t = c.currentTime; [1400, 1800, 2200].forEach((f, i) => tone(c, f, t + i * 0.06, 0.15, { type: "triangle", vol: 0.15 })); }
export function click() { const c = ctx(); if (!c) return; tone(c, 1000, c.currentTime, 0.04, { type: "square", vol: 0.05 }); }
