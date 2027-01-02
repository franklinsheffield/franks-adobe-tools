"use strict";
// Effect stack: several Lab effects on one picture, each working on the result of the one above it.
// A step is { tool, look, P, on, blend: { mode, opacity }, mask, anim }: mask = where it works (mask.js), anim = dials that move (motion.js).
// Blend uses the same maths as the Photoshop panels (shared/blend.js).
// Also the settings side of My looks: what a saved look holds, and reading looks exported from the Photoshop panels.
const path = require("path");
const T = require("./tools.js"), Raster = require("./raster.js"), Looks = require("./state/looks.js");
const Tone = require("./tone.js"), Mask = require("./mask.js"), Motion = require("./motion.js");
const Blend = require(path.join(__dirname, "..", "engines", "core", "blend.js")), Depth = require("./depth-ai/depth-ai.js");
const MAX = 16;

function step(tool, look) { return { tool, look: look || 0, P: T.settingsFor(tool, look || 0), on: true, blend: { mode: "NORMAL", opacity: 100 } }; }

// settings for a picture that is `src.w` wide on screen and `full` in the file: screens keep their printed size
function scaled(s, src, full) {
  const Q = JSON.parse(JSON.stringify(s.P)); Q.scale = src.w / full.w; Q.fullW = full.w; Q.fullH = full.h;
  if (s.tool === "dithers-brew") Q.ppi = Q.ppi || 300;
  return Q;
}
// back to the look the step started from
function reset(s) { s.P = s.base ? JSON.parse(JSON.stringify(s.base)) : T.settingsFor(s.tool, s.look); s.anim = ownAnim(s); }
// the moving dials that belong to the step itself (Mix and mask), not to its tool: they stay when the tool changes
function ownAnim(s) { return Object.fromEntries(Object.entries(s.anim || {}).filter(([k]) => k[0] === "@")); }
function lookName(s) { const l = T.looks(s.tool)[s.look]; return l ? l.name : s.name || "Custom"; }
function opaque(rgb, w, h) { const d = Raster.rgbToRgba(rgb, w, h); return { w, h, c: 4, data: new Uint8Array(d.buffer) }; }
function onWhite(src) { return Raster.mix(new Uint8Array(src.w * src.h * 3), src, 0); }
function blended(r, src, tool, blend) {
  const b = Blend.norm(blend);
  if (b.mode === "NORMAL") return Raster.mix(r.rgb, src, b.opacity);
  const top = Blend.flatten(T.load(tool).engine, r.res, src), n = src.w * src.h, px = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { for (let c = 0; c < 3; c++) px[i * 4 + c] = Math.round(top.rgb[i * 3 + c] * 255); px[i * 4 + 3] = Math.round(top.alpha[i] * 255); }
  return Blend.blendPreview(px, onWhite(src), src.w, src.h, b);
}
function toned(img, tone, full, cache, slot) {
  if (!Tone.active(tone)) return img;
  const key = JSON.stringify(tone) + full.w + "x" + full.h, old = cache && cache[slot];
  if (old && old.img === img && old.key === key) return old.out;
  const out = Tone.apply(img, tone, full); if (cache) cache[slot] = { img, key, out };
  return out;
}
// ---------- depth ----------
// A picture that has been read by the depth AI carries src.reading = { id, w, h, data, lo, hi } (renderer/depth.js puts it there). Every effect that
// works with depth gets it as a field of the picture's own size, always that of the picture itself, whatever the effects before it did.
const needsDepth = (s) => { const E = s.on && T.load(s.tool).engine; return !!(E && E.needsDepth && E.needsDepth(s.P)); };
const DEPTH_MAX = 16e6;   // points. Above that the field is made smaller first, so a huge picture does not run out of memory
function depthOf(src) {
  const q = src.reading, k = Math.min(1, Math.sqrt(DEPTH_MAX / (src.w * src.h))), w = Math.round(src.w * k), h = Math.round(src.h * k);
  const D = Depth.fit(q, { lo: q.lo, hi: q.hi }, w, h); return k < 1 ? Depth.resize(D, w, h, src.w, src.h) : D;
}
// cache is an array kept by the caller: a step whose input and settings did not change is not rendered again.
// o: { cache, onStep(i, n, step), layers: true to also get every step's own layers in `done`, tone: { pre, post } }
async function render(steps, src, full, o) {
  const { cache, onStep, layers, tone } = o || {};
  const start = toned(src, tone && tone.pre, full, cache, "pre");
  let input = start, rgb = null, out = null; const done = [], live = steps.filter((s) => s.on), keep = []; let field = null;
  for (let i = 0; i < live.length; i++) {
    const s = live[i], deep = src.reading && needsDepth(s), key = (deep ? "depth " + src.reading.id + " " : "") + s.tool + JSON.stringify(s.P) + full.w + "x" + full.h;
    let c = cache && cache.find((x) => x.input === input && x.key === key);
    if (!c) { if (onStep) await onStep(i, live.length, s); if (deep && !field) field = depthOf(src);
      c = { input, key, r: await T.render(s.tool, deep ? Object.assign({}, input, { depth: field }) : input, scaled(s, input, full)) };
    }
    const bk = JSON.stringify([Blend.norm(s.blend), s.mask || 0]);
    if (c.bk !== bk) {
      c.bk = bk; c.rgb = blended(c.r, input, s.tool, s.blend); c.out = null;
      const M = Mask.make(src, s.mask); if (M) c.rgb = Mask.lerp(onWhite(input), c.rgb, M);
    }
    rgb = c.rgb; if (cache) keep.push(c); if (layers) done.push({ step: s, r: c.r });
    if (!c.out) c.out = opaque(rgb, src.w, src.h);
    input = out = c.out;
  }
  if (cache) cache.splice(0, cache.length, ...keep);
  if (!rgb) rgb = onWhite(start);
  if (tone && Tone.active(tone.post)) rgb = onWhite(toned(out || start, tone.post, full, cache, "post"));
  return { rgb, done };
}

// ---------- looks ----------
function saveStep(name, s) {
  const e = { name, tool: s.tool, p: Object.assign(JSON.parse(JSON.stringify(s.P)), { blend: Blend.norm(s.blend) }) };
  if (Mask.clean(s.mask)) e.mask = Mask.clean(s.mask);
  if (s.anim && Object.keys(s.anim).length) e.anim = JSON.parse(JSON.stringify(s.anim));
  return e;
}
// extra: { tone: { pre, post }, motion: { secs, fps } }
function saveStack(name, steps, extra) {
  const e = { name, steps: steps.map((s) => Object.assign(saveStep("", s), { on: s.on, name: lookName(s) })) };
  if (extra && extra.tone && (Tone.active(extra.tone.pre) || Tone.active(extra.tone.post))) e.tone = JSON.parse(JSON.stringify(extra.tone));
  if (extra && extra.motion && Motion.moving(steps)) e.motion = Object.assign({}, extra.motion);
  return e;
}
// a saved or imported look -> a step (only settings this app has; anything missing or of the wrong type uses the default)
function loadStep(e) {
  const S = T.load(e.tool).state, D = S.DEFAULTS;
  let p = JSON.parse(JSON.stringify(e.p || {}));
  if (S.normAscii) p = S.normAscii(p);
  const known = {}; for (const k of Object.keys(p)) if (k in D) known[k] = p[k];
  const P = S.merge(D, Looks.fit(D, known));
  const s = { tool: e.tool, look: -1, name: e.name || "", base: S.clone(P), P, on: e.on !== false, blend: Blend.norm(p.blend) }, mask = Mask.clean(e.mask);
  if (mask) s.mask = mask;
  const anim = Motion.clean(s, e.anim); if (Object.keys(anim).length) s.anim = anim;
  return s;
}
function loadStack(e) { return e.steps.filter((x) => x && T.tool(x.tool)).slice(0, MAX).map(loadStep); }
function loadTone(e) { const t = e.tone || {}; return { pre: Tone.clean(t.pre), post: Tone.clean(t.post) }; }
// The Photoshop panels export [{ name, p }] with no tool name: the settings themselves say which tool they belong to.
function toolOf(e) {
  if (T.tool(e.tool)) return e.tool;
  const skip = new Set(["deck", "blend", "_off", "view", "out", "src"]), keys = Object.keys(e.p || {}).filter((k) => !skip.has(k));
  let best = null, top = 0, tie = false;
  for (const t of T.TOOLS) {
    const D = T.load(t.id).state.DEFAULTS, hit = keys.filter((k) => k in D).length, score = hit * 2 - (keys.length - hit) - Object.keys(D).filter((k) => !skip.has(k) && !keys.includes(k)).length;
    if (hit && (best === null || score > top)) { best = t.id; top = score; tie = false; } else if (hit && score === top) tie = true;
  }
  return tie || top <= 0 ? null : best;
}
// Colour Deck and switched-off cards exist only in the Photoshop panels
function lossy(e) { const p = e.p || {}; return !!((p.deck && p.deck.mode && p.deck.mode !== "off") || (Array.isArray(p._off) && p._off.length)); }

module.exports = { MAX, MODES: Blend.MODES, step, reset, ownAnim, lookName, loadTone, needsDepth, render, saveStep, saveStack, loadStep, loadStack, toolOf, lossy };
