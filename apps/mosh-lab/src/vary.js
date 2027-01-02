"use strict";
// Surprise me and variations. The same seed gives the same layers. Pure JS.
const Mosh = require("./mosh.js"), { CONTROLS } = require("./controls.js");
const TAME = { flow: 0.4, pull: 0.3, twist: 0.25, refresh: 0, residual: 0.35, turn: 0.4, zoom: 0.6, gain: 0.35, block: 0.6, cycle: 0.4, levels: 0.3, rgb: 0.5, slip: 0.6 };   // share of the dial used, where the ends are too much
const LOUD = new Set(["crush", "mirror", "snow", "stutter"]);
function nudge(params, defaults, r, k) {
  const out = { ...params };
  for (const key of Object.keys(defaults)) {
    const c = CONTROLS[key], v = out[key] == null ? defaults[key] : out[key], a = r(), b = r();
    if (c.kind === "num") { const span = (c.max - c.min) * (TAME[key] == null ? 0.8 : TAME[key]); if (!span) continue; const x = Math.max(c.min, Math.min(c.max, v + (a - 0.5) * span * k * 1.4)); out[key] = Math.round(Math.round(x / c.step) * c.step * 1000) / 1000; }
    else if (b < k * 0.4) { const o = c.kind === "on" ? [true, false] : Object.keys(c.options); out[key] = o[Math.floor(a * o.length)]; }
  }
  if ("lo" in out && "hi" in out && out.hi - out.lo < 0.15) { out.lo = Math.max(0, out.hi - 0.4); out.hi = Math.min(1, out.lo + 0.4); }
  if ("amount" in out) out.amount = Math.max(0.12, out.amount);
  return out;
}
// other settings for the layers you have: in and out, keys and masks stay
function vary(layers, seed, wild) {
  const r = Mosh.rng(seed * 7919 + 3), k = wild / 100;
  return layers.map((l) => ({ ...l, params: nudge(l.params || {}, Mosh.EFFECTS[l.fx].defaults, r, k), seed: 1 + Math.floor(r() * 9999) }));
}
// new layers: sometimes one motion effect at the cuts (or over the clip), plus one to three effects on top
function surprise(frames, cuts, seed, wild, o) {
  const r = Mosh.rng(seed * 104729 + 11), k = wild / 100, all = Object.keys(Mosh.EFFECTS), pick = (a) => a.splice(Math.floor(r() * a.length), 1)[0], out = [];
  const moves = all.filter((f) => Mosh.MOTION_FX.has(f) && (f !== "swap" || (o && o.swap))), tops = all.filter((f) => !Mosh.MOTION_FX.has(f)), blends = ["lighten", "screen", "difference", "overlay"];
  const add = (fx, a, b, extra) => out.push({ fx, in: a, out: b, params: nudge({}, Mosh.EFFECTS[fx].defaults, r, 0.3 + k * 0.7), seed: 1 + Math.floor(r() * 9999), ...extra });
  if (r() < 0.8) { const fx = pick(moves), whole = fx === "drift" || fx === "swap" || r() < 0.3; for (const s of whole ? [0] : cuts && cuts.length ? cuts : [Math.floor(frames / 3)]) add(fx, s, whole ? frames : Math.min(frames, s + 30 + Math.floor(r() * 60))); }
  let loud = false;
  for (let n = (out.length ? 0 : 1) + Math.round(r() * (0.8 + k * 2.2)); n > 0; n--) { let fx = pick(tops); if (loud && LOUD.has(fx)) fx = pick(tops.filter((f) => !LOUD.has(f))); if (out.some((l) => l.fx === fx)) continue; loud = loud || LOUD.has(fx); add(fx, 0, frames, r() < 0.15 + k * 0.3 ? { blend: blends[Math.floor(r() * blends.length)], opacity: 0.6 + Math.round(r() * 40) / 100 } : {}); }
  return out;
}
module.exports = { vary, surprise };
