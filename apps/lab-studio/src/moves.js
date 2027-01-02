"use strict";
// "Move it for me" (2.5): one click makes the current effect move, with dials that really change this look.
// Each kind has a short list per tool, best first; pick() renders a tiny picture and takes the first move that shows. No DOM.
const Motion = require("./motion.js"), Mask = require("./mask.js"), Schema = require("./schema.js");
const turn = (k) => ({ [k]: { wave: "turn" } }), flow = (k, to) => ({ [k]: { to, wave: "flow" } }), by = (k, d, wave) => ({ [k]: { by: d, wave: wave || "sine" } });
const KINDS = [
  ["flow", "Flow", "Keeps travelling one way: a light going round or a pattern turning. In looks without either, the effect sweeps across."],
  ["sweep", "Sweep", "The effect travels across the picture in a wide soft band (a mask that moves)."],
  ["breathe", "Breathe", "Swells and settles slowly."],
  ["alive", "Alive", "Wanders gently and never does the same thing twice in a loop."],
  ["hits", "Hits", "Hits and falls twice per loop."],
  ["build", "Build in", "Starts on the plain picture, builds up to your look and stays there. For clips and intros."]
];
const MOVES = {
  "chrometone": { flow: [turn("bands.phase"), turn("relief.angle"), flow("shine.sweep.pos", 100)], swell: [["relief.depth", 30], ["bands.mix", -35], ["finish.bloom", 30], ["tone.contrast", 20]] },
  "dithers-brew": { flow: [flow("angle", "+90"), by("tune.spacing", 30, "wander")], swell: [["tune.weight", 25], ["tune.threshold", 15], ["fx.pre.brightness", 15], ["lpi", 8]] },
  "depthtone": { flow: [turn("light.angle"), by("ridges.tilt", 25, "wander"), by("lines.width", 2, "wander")], swell: [["ridges.lift", 30], ["light.strength", 35], ["look.fog", 30], ["lines.width", 2], ["photo", 30]] },
  "mobglow": { flow: [turn("chroma.angle"), by("shine.angle", 30, "wander")], swell: [["glow.strength", 45], ["glow.fade", 20], ["shine.length", 30]] },
  "decompressor": { flow: [turn("mosh.dir"), by("glitch.offset", 20, "wander")], swell: [["glitch.offset", 25], ["jpeg.quality", 15], ["mosh.amount", 30], ["sort.lo", 20]] },
  "crt-phaser": { flow: [flow("phase.angle", "+180"), flow("signal.roll", "+100")], swell: [["tube.bloom", 35], ["phase.glow", 35], ["phase.warp", 15], ["finish.brightness", 12]] },
  "paint-brew": { flow: [turn("texture.light"), flow("pastel.angle", "+180")], swell: [["texture.impasto", 35], ["colour.saturation", 25], ["ink.flow", 25], ["brush.size", 8]] },
  "ascii-lab": { flow: [turn("map.angle"), by("map.cx", 40, "wander")], swell: [["map.glow", 40], ["ascii.contrast", 25], ["ascii.density", 20], ["ascii.headroom", 20]] },
  "illusion-lab": { flow: [turn("stripes.angle"), turn("grid.angle"), by("droste.x", 15, "wander")], swell: [["bulge.amount", 30], ["stripes.lift", 30], ["droste.size", 10], ["float.ratio", 15], ["grid.boost", 30], ["stereo.depth", 25], ["photo", 30]] }
};
const BAND = { kind: "box", x: 0, y: 50, w: 90, h: 200, angle: 0, soft: 100 };
const SWING = { breathe: { wave: "sine", cycles: 1 }, alive: { wave: "wander", cycles: 1 }, hits: { wave: "pulse", cycles: 2 } };

// how far a one-click move goes. Bold also moves two dials together where the look has them
const SIZES = [["gentle", "Gentle"], ["clear", "Clear"], ["bold", "Bold"]], FAR = { gentle: 0.5, clear: 1, bold: 2 }, MIX = { gentle: 70, clear: 35, bold: 0 };

// every move of one kind for a step, best first: [{ anim, mask }], anim = { "<dial>": { to, wave, cycles, phase } }
function options(s, kind, size) {
  const far = FAR[size] || 1;
  const sweep = s.mask ? [] : [{ anim: { "@mask.x": { to: 100, wave: "flow", cycles: 1, phase: 0 } }, mask: Mask.clean(BAND) }];   // a mask of your own is never replaced
  if (kind === "sweep") return sweep;
  if (kind === "build") return [{ anim: { "@mix": { to: 0, wave: "arrive", cycles: 1, phase: 0 } } }];
  const T = MOVES[s.tool], items = Schema.build(s.tool, s.P).flatMap((g) => g.items), out = [];
  const list = kind === "flow" ? T.flow : T.swell.map(([k, d]) => ({ [k]: Object.assign({ by: d }, SWING[kind]) }));
  for (const m of list) {
    const [k] = Object.keys(m), a = m[k], it = items.find((i) => i.path.join(".") === k); if (!it) continue;
    const v = Schema.get(s.P, it.path); if (typeof v !== "number" || (a.wave === "turn" && !it.turn)) continue;
    let to = a.to;
    if (a.wave === "turn") to = it.max;
    else if (typeof to === "string") to = v + Number(to);                        // whole turn of a pattern: where it ends looks like where it began
    else if (a.by) { const by = a.by * far, fit = (x) => Math.max(it.min, Math.min(it.max, x)); to = fit(v + by); if (Math.abs(to - v) < Math.abs(by) / 2 && Math.abs(fit(v - by) - v) > Math.abs(to - v)) to = fit(v - by); }
    if (to !== v) out.push({ anim: { [k]: { to, wave: a.wave, cycles: a.cycles || 1, phase: 0 } } });
  }
  if (kind === "flow") out.push(...sweep); else out.push({ anim: { "@mix": Object.assign({ to: MIX[size] == null ? 35 : MIX[size], phase: 0 }, SWING[kind]) } });
  if (size === "bold" && kind !== "flow" && out.length > 2) out.unshift({ anim: Object.assign({}, out[0].anim, out[1].anim) });
  return out;
}
// the first move that changes the picture. render(steps) -> rgb of a small picture
async function pick(steps, cur, kind, render, size) {
  const s = steps[cur], tried = options(s, kind, size), one = (m, t) => { const c = steps.slice(); c[cur] = Object.assign({}, s, { on: true, anim: m.anim }, m.mask ? { mask: m.mask } : {}); return render(Motion.at(c, t)); };
  for (const m of tried) {
    const a = await one(m, 0), b = await one(m, 0.45); let d = 0; for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]);
    if (d / a.length > 0.3) return m;
  }
  return null;
}
module.exports = { KINDS, SIZES, MOVES, options, pick };
