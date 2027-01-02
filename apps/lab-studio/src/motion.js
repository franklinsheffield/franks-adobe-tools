"use strict";
// Moving dials: any number or colour of a step can travel from its set value to another one and back while the picture plays.
// A step keeps them in s.anim = { "<path joined by .>": { to, wave, cycles, phase } }; "@mix" is the step's own Mix, "@mask.x" a dial of its mask. No DOM.
// Time t runs 0..1 over the whole loop. Whole cycles make every wave end where it began, so loops are seamless (Ramp jumps back on purpose).
// Forward-only moves (2.5): "turn" takes a direction dial once round; "flow" goes one way, and near the end of the loop the picture melts into
// the start of the next pass, so nothing ever runs backwards; "arrive" starts at the other value, settles on the dial and stays.
const WAVES = [["sine", "Smooth there and back"], ["triangle", "Straight there and back"], ["turn", "All the way round, one direction"], ["flow", "One way, melts into the next loop"], ["arrive", "Start there, settle here"], ["hold", "There, wait, back"], ["ramp", "One way, then jump back"], ["pulse", "Hit and fall"], ["step", "On and off"], ["wander", "Wander"], ["shake", "Shake"]];
const frac = (v) => v - Math.floor(v);
const ease = (x) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
const MELT = 0.25;   // part of the loop in which a flow melts into its next pass
const hash = (n) => frac(Math.sin(n * 127.1 + 311.7) * 43758.5453);
function wave(kind, t, cycles, phase) {
  const p = frac(t * cycles + phase / 100);
  switch (kind) {
    case "triangle": return p < 0.5 ? p * 2 : 2 - p * 2;
    case "ramp": return p;
    case "turn": return p;
    case "flow": return Math.max(0, Math.min(1, (t + MELT) / (1 + MELT)));          // one pass per loop; its first part is seen under the end of the loop before
    case "arrive": return 1 - ease(Math.max(0, Math.min(1, t * cycles)));
    case "hold": return p < 0.3 ? ease(p / 0.3) : p < 0.6 ? 1 : p < 0.9 ? 1 - ease((p - 0.6) / 0.3) : 0;
    case "pulse": return Math.pow(1 - p, 3);
    case "step": return p < 0.5 ? 0 : 1;
    case "wander": { const a = 2 * Math.PI * (t * cycles + phase / 100); return Math.max(0, Math.min(1, 0.5 - 0.27 * Math.cos(a) + 0.17 * Math.sin(2 * a + 1.3) + 0.1 * Math.sin(3 * a + 4.1))); }
    case "shake": return hash(Math.floor(frac(t + phase / 100) * cycles * 8 + 1e-6));
    default: return 0.5 - 0.5 * Math.cos(2 * Math.PI * p);
  }
}
const HEX = /^#[0-9a-f]{6}$/i;
// Dials that count things stay whole numbers; every other dial moves through the values in between, so slow moves glide instead of stepping.
const COUNTS = /(^|\.)(seed|count|levels|steps|lines|generations|block|cans|lights|points|rays|wheels|strips|blocks|slices|bars)$/i;
const counts = (key) => key !== "bands.count" && COUNTS.test(key);
function between(a, b, k, whole) {
  if (typeof a === "number") { const v = a + (b - a) * k; return whole ? Math.round(v) : v; }
  const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16); let o = 0;
  for (const s of [16, 8, 0]) o |= Math.round(((x >> s) & 255) + (((y >> s) & 255) - ((x >> s) & 255)) * k) << s;
  return "#" + (o + 0x1000000).toString(16).slice(1).toUpperCase();
}
const full = (h) => (typeof h === "string" && /^#[0-9a-f]{3}$/i.test(h) ? "#" + h.slice(1).split("").map((c) => c + c).join("") : h);
const get = (o, path) => path.reduce((a, k) => (a == null ? a : a[k]), o);
const okValue = (now, to) => (typeof now === "number" ? Number.isFinite(to) : HEX.test(full(now) || "") && HEX.test(to || ""));
const now = (s, key) => (key === "@mix" ? s.blend.opacity : key.startsWith("@mask.") ? (s.mask || {})[key.slice(6)] : get(s.P, key.split(".")));
function clean(s, anim) {
  const out = {};
  for (const key of Object.keys(anim && typeof anim === "object" ? anim : {})) {
    const a = anim[key]; if (!a || !okValue(now(s, key), a.to)) continue;
    out[key] = { to: a.to, wave: WAVES.some((w) => w[0] === a.wave) ? a.wave : "sine", cycles: Math.max(1, Math.min(32, Math.round(a.cycles) || 1)), phase: Math.max(0, Math.min(100, +a.phase || 0)) };
  }
  return out;
}
const moving = (steps) => steps.some((s) => s.on && s.anim && Object.keys(s.anim).length);
// a direction dial going round: up if it moves to a higher value, else down, and past 360 it carries on from 0
function round(v, a, t) { const lo = v < 0 ? -180 : 0, r = (v - lo + 360 * (a.to < v ? -1 : 1) * (t * a.cycles + a.phase / 100)) % 360; return lo + (r < 0 ? r + 360 : r); }
// the stack as it stands at time t. When a flow is melting into its next pass the result also has .melt = { steps, k }: render both, mix by k (stack.js does)
function at(steps, t) {
  const out = frame(steps, t);
  if (t > 1 - MELT && steps.some((s) => s.on && Object.values(s.anim || {}).some((a) => a.wave === "flow"))) out.melt = { steps: frame(steps, t, true), k: ease((t - 1 + MELT) / MELT) };
  return out;
}
function frame(steps, t, next) {
  return steps.map((s) => {
    if (!s.on || !s.anim || !Object.keys(s.anim).length) return s;
    const o = Object.assign({}, s, { P: JSON.parse(JSON.stringify(s.P)), blend: Object.assign({}, s.blend) }, s.mask ? { mask: Object.assign({}, s.mask) } : {});
    for (const key of Object.keys(s.anim)) {
      const a = s.anim[key], v0 = full(now(s, key)); if (!okValue(v0, a.to)) continue;
      const v = a.wave === "turn" && typeof v0 === "number" ? round(v0, a, t) : between(v0, a.to, wave(a.wave, next && a.wave === "flow" ? t - 1 : t, a.cycles, a.phase), counts(key));
      if (key === "@mix") o.blend.opacity = v; else if (key[0] === "@") o.mask[key.slice(6)] = v; else { const p = key.split("."), last = p.pop(); get(o.P, p)[last] = v; }
    }
    return o;
  });
}
module.exports = { WAVES, counts, wave, between, at, moving, clean, now, full };
