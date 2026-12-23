"use strict";
// Pixel Scape: moving surfaces. Any surface layer can move by itself while the object stands still: a picture that flows
// (lava, a river, a news ticker), churns (molten metal, clouds, energy), ripples (water, silk) or pulses (neon, a heartbeat).
// Plain maths shared by the ray tracer (surface.js) and the graphics card (renderer/surfaces.js), so every engine agrees.
//
//   L.mv       "Still" | "Flow" | "Churn" | "Ripple" | "Pulse"
//   L.mvSpeed  Flow: pictures per second. The others: rounds per second
//   L.mvDir    Flow: which way it travels on the object, degrees (0 = right, 90 = up)
//   L.mvAmt    0..100: how far Churn and Ripple bend the picture, how deep Pulse dips
//   L.mvSize   Churn and Ripple: how many swirls or waves fit in one picture
//
// at(L, t, dur) gives the state at t seconds. With dur (the length of a looping film) the motion always makes whole rounds in
// that time, so the last frame runs into the first without a jump.
const KINDS = ["Still", "Flow", "Churn", "Ripple", "Pulse"], TAU = Math.PI * 2;
const DEFAULTS = { mv: "Still", mvSpeed: 0.2, mvDir: 90, mvAmt: 50, mvSize: 2 };
const val = (L, k) => (typeof L[k] === "number" && Number.isFinite(L[k]) ? L[k] : DEFAULTS[k]);
const kindOf = (L) => { const k = KINDS.indexOf(L.mv); return k > 0 && (!L.paint || k === 4) ? k : 0; };   // paint sits in scattered patches, so it can only pulse
const moving = (L) => !!L && !!L.on && !!L.img && kindOf(L) > 0 && val(L, "mvSpeed") !== 0;
const anyMoving = (o) => !!o && !!o.layers && o.layers.some(moving);
const frac = (x) => x - Math.floor(x);

function at(L, t, dur) {
  const kind = kindOf(L), out = { kind, ox: 0, oy: 0, ph: 0, amt: val(L, "mvAmt") / 100, size: Math.max(1, Math.round(val(L, "mvSize"))), gain: 1 }; if (!kind) return out;
  const v = val(L, "mvSpeed"); t = t || 0;
  if (kind === 1) {
    const a = (val(L, "mvDir") + (L.rot || 0)) * Math.PI / 180; let x = -Math.cos(a) * v, y = -Math.sin(a) * v;
    if (dur > 0) {   // whole pictures per loop, at least one along the main direction
      let nx = Math.round(x * dur), ny = Math.round(y * dur); if (!nx && !ny && v) { if (Math.abs(x) > Math.abs(y)) nx = Math.sign(x); else ny = Math.sign(y); } x = nx / dur; y = ny / dur;
    }
    out.ox = frac(x * t); out.oy = frac(y * t); return out;
  }
  const n = dur > 0 ? (v ? Math.sign(v) * Math.max(1, Math.round(Math.abs(v) * dur)) / dur : 0) : v; out.ph = frac(n * t);
  if (kind === 4) out.gain = 1 - out.amt * (0.5 + 0.5 * Math.cos(out.ph * TAU + Math.PI));
  return out;
}

// waves of whole numbers per picture, so the bend tiles exactly like the picture does: kx, ky, share, start, rounds per loop
const WAVES = [[1, 0, 0.5, 0.3, 1], [0, 1, 0.5, 1.7, 1], [1, 1, 0.3, 4.1, -1], [-2, 1, 0.22, 2.6, 2], [1, -2, 0.2, 5.2, -2], [3, 2, 0.1, 0.9, 3]];
// where to read the picture for the place (u, v), and h = the height of the wave there (-1..1). ph overrides the phase (Churn)
function bend(m, u, v, out, ph) {
  out[0] = u; out[1] = v; out[2] = 0; if (m.kind !== 2 && m.kind !== 3) return out;
  const p = ph == null ? m.ph : ph, S = m.size; let gx = 0, gy = 0, h = 0;
  for (const [kx, ky, a, s, n] of WAVES) { const w = (kx * u + ky * v) * S * TAU + s + (m.kind === 3 ? n * p * TAU : 0), c = Math.cos(w); gx += a * kx * c; gy += a * ky * c; h += a * Math.sin(w); }
  if (m.kind === 3) { const k = 0.05 * m.amt / S; out[0] += gx * k; out[1] += gy * k; out[2] = h * 0.6; }
  else { const k = 0.28 * m.amt / S * (p - 0.5); out[0] += gy * k; out[1] -= gx * k; }   // along the swirls, never into or out of them
  return out;
}
// Churn reads the picture twice, half a round apart, and fades between the two, so the stretch never shows its reset
const pair = (m) => { const a = m.ph, b = frac(a + 0.5); return [a, b, Math.abs(2 * a - 1)]; };   // phase 1, phase 2, share of phase 2

// the same as GLSL. wbMv = kind, phase, amount, size (Flow: 1, how far across, how far up). A mask is read with wbMv = 0: it stays where it is
const n1 = (x) => { const s = String(x); return /[.e]/.test(s) ? s : s + ".0"; };
const GLSL = `
vec4 wbMv = vec4(0.0); float wbPh = 0.0;
vec3 wbBend(vec2 p) {
  if (wbMv.x > 0.5 && wbMv.x < 1.5) return vec3(p + wbMv.yz, 0.0);
  if (wbMv.x < 1.5 || wbMv.x > 3.5) return vec3(p, 0.0);
  vec2 g = vec2(0.0); float h = 0.0, w, rip = step(2.5, wbMv.x);
${WAVES.map(([kx, ky, a, s, n]) => `  w = dot(p, vec2(${n1(kx)}, ${n1(ky)})) * wbMv.w * 6.2831853 + ${n1(s)} + rip * ${n1(n)} * wbPh * 6.2831853; g += ${n1(a)} * cos(w) * vec2(${n1(kx)}, ${n1(ky)}); h += ${n1(a)} * sin(w);`).join("\n")}
  return rip > 0.5 ? vec3(p + g * 0.05 * wbMv.z / wbMv.w, h * 0.6) : vec3(p + vec2(g.y, -g.x) * 0.28 * wbMv.z / wbMv.w * (wbPh - 0.5), 0.0);
}`;

module.exports = { KINDS, DEFAULTS, GLSL, kindOf, moving, anyMoving, at, bend, pair };
