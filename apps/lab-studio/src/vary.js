"use strict";
// Surprise me and Variations: random settings that stay inside what each tool's own looks use, so results are usable. No DOM.
// The same seed always gives the same picture.
const T = require("./tools.js"), Schema = require("./schema.js");
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i, SKIP = new Set(["view", "out", "colorView", "src"]);
const pools = {};
// every value the tool's looks use for each setting
function pool(id) {
  if (pools[id]) return pools[id];
  const S = T.load(id).state, seen = new Map();
  const walk = (o, path) => { for (const k of Object.keys(o)) { if (!path.length && SKIP.has(k)) continue; const v = o[k], p = path.concat(k); if (v && typeof v === "object") walk(v, p); else if (v != null) { const key = p.join("."); if (!seen.has(key)) seen.set(key, []); seen.get(key).push(v); } } };
  S.PRESETS.forEach((p) => walk(S.merge(S.DEFAULTS, p.p || {}), []));
  return (pools[id] = seen);
}
// o: { amount 0..100, colours: false keeps colours }
function dials(step, rnd, o) {
  const P = JSON.parse(JSON.stringify(step.P)), k = o.amount / 100;
  for (const [key, vals] of pool(step.tool)) {
    const path = key.split("."), now = Schema.get(P, path); if (now == null || vals.every((v) => v === vals[0])) continue;
    const pick = vals[Math.floor(rnd() * vals.length)], r = rnd(), r2 = rnd();
    if (typeof now === "number" && typeof pick === "number") {
      const lo = Math.min(...vals), hi = Math.max(...vals), goal = r < 0.5 ? pick : lo + (hi - lo) * r2, v = now + (goal - now) * k * (0.4 + 0.6 * r2);
      Schema.set(P, path, vals.every(Number.isInteger) && Number.isInteger(now) ? Math.round(v) : v);
    } else if (typeof now === "string" && HEX.test(now)) { if (o.colours !== false && HEX.test(pick) && r < k * 0.7) Schema.set(P, path, pick); }
    else if (typeof now === typeof pick && r < k * 0.6) Schema.set(P, path, pick);   // switches and choices change less often than dials
  }
  return Object.assign({}, step, { P });
}
// what: "dials" same looks with other settings; "looks" another look of the same tools; "stack" new effects
function vary(steps, makeStep, seed, o) {
  const rnd = rng(seed * 7919 + 17), max = o.max || 4;
  if (o.what === "stack") {
    const n = 1 + Math.floor(rnd() * Math.min(3, max)), ids = T.TOOLS.map((t) => t.id), out = [];
    for (let i = 0; i < n; i++) {
      const id = ids.splice(Math.floor(rnd() * ids.length), 1)[0], looks = T.looks(id), s = makeStep(id, looks[Math.floor(rnd() * looks.length)].i);
      if (i) { s.blend.opacity = 50 + Math.round(rnd() * 50); if (rnd() < 0.5) s.blend.mode = ["SCREEN", "OVERLAY", "SOFTLIGHT", "MULTIPLY", "LIGHTEN"][Math.floor(rnd() * 5)]; }
      out.push(dials(s, rnd, Object.assign({}, o, { amount: o.amount * 0.4 })));
    }
    return out;
  }
  return steps.map((s) => {
    if (!s.on) return s;
    let from = s;
    if (o.what === "looks") { const looks = T.looks(s.tool); from = Object.assign(makeStep(s.tool, looks[Math.floor(rnd() * looks.length)].i), { on: s.on, blend: s.blend, mask: s.mask }); return dials(from, rnd, Object.assign({}, o, { amount: o.amount * 0.4 })); }
    return dials(from, rnd, o);
  });
}
module.exports = { vary, dials, pool, rng };
