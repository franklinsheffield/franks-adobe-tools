"use strict";
// Match Lab clip set (no DOM): what is worked out per clip, the recipe a clip is finished with, and set files.
const path = require("path"), M = require("./match.js"), F = require("./finish.js");

// every dial in one place; panel, undo and set files read this table
const pct = (label, help, def, min, max) => ({ label, help, def, min: min || 0, max: max == null ? 1 : max, step: 0.01, unit: "%" });
const CLIP = {
  match: pct("Match", "How far this clip's colours move to the hero's. 0 leaves its colours alone.", 1),
  steady: pct("Steady", "Takes out colour and brightness that wander during a shot. Cuts inside the clip are kept.", 1),
  sharp: pct("Sharpness", "How far this clip's edge sharpness moves to the hero's. It can sharpen or soften.", 0.7),
  skin: pct("Protect skin", "Stops the match from turning skin green, blue or grey. Sand and wood look like skin to it too.", 0.5),
  exposure: { label: "Brightness", help: "Your own correction on top of the match, in stops.", def: 0, min: -2, max: 2, step: 0.05, unit: "" },
  warmth: pct("Warmth", "Your own correction on top of the match: warmer above zero, cooler below.", 0, -1, 1),
  saturation: pct("Colour", "Your own correction on top of the match: stronger colours above zero, weaker below.", 0, -1, 1)
};
const SET = {
  grain: pct("Grain", "The same film grain on every clip, the hero too, so they look shot on one camera. It also hides banding.", 0),
  size: { label: "Grain size", help: "Size of one grain, in pixels of a 1080p picture.", def: 1.6, min: 1, max: 5, step: 0.1, unit: " px" }
};
const defaults = (T) => Object.fromEntries(Object.entries(T).map(([k, c]) => [k, c.def]));
const fit = (c, v) => Math.max(c.min, Math.min(c.max, v));
const clean = (T, o) => Object.fromEntries(Object.entries(T).map(([k, c]) => [k, o && typeof o[k] === "number" && Number.isFinite(o[k]) ? fit(c, o[k]) : c.def]));

// frames: every preview frame of a clip. Finds the shots, the drift in each, and the clip's palette.
function analyse(frames) {
  const n = frames.length, cuts = F.findCuts(frames.map((f) => M.small(f, 48))), edges = [0, ...cuts, n], shots = [];
  for (let k = 0; k + 1 < edges.length; k++) shots.push({ a: edges[k], b: edges[k + 1], at: F.keysFor(edges[k], edges[k + 1], Math.max(8, Math.floor(40 / (edges.length - 1)))) });
  const pics = M.trimBars(shots.flatMap((s) => s.at.map((i) => M.small(frames[i])))); let p = 0;
  for (const s of shots) { s.keys = pics.slice(p, p += s.at.length); s.drift = null; drift(s, 0); }
  return { cuts, shots, box: pics[0].box || [0, 0, 1, 1], pal: M.palette(pics, shots.flatMap((s) => s.drift || s.keys.map(M.ID))) };
}
// correction per key frame of one shot; `anchor` = the key that stays as it is. Null when the shot is steady.
// AI drift is a few percent. A much bigger change is probably the story (a sunset, lights going on), so only part of it is taken out.
const MOST = 0.1;
function drift(s, anchor) {
  const g = M.findDrift(s.keys, anchor); s.wander = M.driftSize(s.keys, g); s.big = s.wander > MOST;
  s.drift = s.wander ? (s.big ? g.map((q) => M.blend(q, MOST / s.wander)) : g) : null; return s;
}
function cropped(f, box) {
  const l = Math.ceil(box[0] * f.w), t = Math.ceil(box[1] * f.h), w = Math.floor(box[2] * f.w) - l, h = Math.floor(box[3] * f.h) - t; if (w === f.w && h === f.h) return f;
  const d = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) d.set(f.data.subarray(((y + t) * f.w + l) * 4, ((y + t) * f.w + l + w) * 4), y * w * 4); return { w, h, data: d };
}
// what the other clips are matched to: the hero's whole shot, steadied to look like the hero frame
function heroLook(an, frame) {
  const shots = an.shots.map((s) => ({ ...s })), s = shots.find((q) => frame >= q.a && frame < q.b) || shots[0]; let k = 0;
  s.at.forEach((i, j) => { if (Math.abs(i - frame) < Math.abs(s.at[k] - frame)) k = j; }); drift(s, k);
  return { shots, pal: M.palette(s.keys, s.drift), sharp: F.sharpness(an.sharp) };
}
// how one clip gets to the hero
const matchTo = (an, hero) => ({ shots: an.shots, grade: M.matchPalette(an.pal, hero.pal), sharp: F.sharpFor(an.sharp, hero.sharp) });
const heroMatch = (hero) => ({ shots: hero.shots, grade: M.ID(), sharp: 0, hero: true });

function recipe(m, dials, set, seed) {
  const R = { grade: m.grade, amount: m.hero ? 0 : dials.match, exposure: dials.exposure, warmth: dials.warmth, saturation: dials.saturation, skin: dials.skin, steady: dials.steady, shots: m.shots, sharp: m.sharp * dials.sharp, grain: { amount: set.grain, size: set.size, seed } };
  R.fn = F.colour(R); return R;
}

// ---------- set files ----------
const SORT = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
const byName = (files) => files.slice().sort((a, b) => SORT.compare(path.basename(a), path.basename(b)));
function save(st, file) {
  const dir = path.dirname(file);
  return JSON.stringify({ app: "Match Lab", v: 1, hero: st.hero, set: st.set, clips: st.clips.map((c) => ({ path: c.file, near: path.relative(dir, c.file).split(path.sep).join("/"), dials: c.dials })) }, null, 1);
}
function load(text) {
  let o; try { o = JSON.parse(text); } catch (e) { throw new Error("this is not a Match Lab set"); }
  if (!o || o.app !== "Match Lab" || !Array.isArray(o.clips)) throw new Error("this is not a Match Lab set"); if (o.v > 1) throw new Error("this set was made with a newer Match Lab");
  const clips = o.clips.filter((c) => c && typeof c.path === "string").map((c) => ({ path: c.path, near: typeof c.near === "string" ? c.near : "", dials: clean(CLIP, c.dials) })), h = o.hero || {};
  return { clips, set: clean(SET, o.set), hero: { clip: Number.isInteger(h.clip) && h.clip >= 0 && h.clip < clips.length ? h.clip : 0, frame: Number.isInteger(h.frame) && h.frame >= 0 ? h.frame : 0 } };
}
const locate = (c, file, exists) => (c.near && exists(path.resolve(path.dirname(file), c.near)) ? path.resolve(path.dirname(file), c.near) : exists(c.path) ? c.path : null);
// "03 night market" for the third clip, safe on Mac and Windows
const outName = (k, file) => String(k + 1).padStart(2, "0") + " " + path.basename(file).replace(/\.[^.]+$/, "").replace(/[<>:"/\\|?*\x00-\x1f]/g, "-").slice(0, 100).trim();

module.exports = { CLIP, SET, defaults, fit, clean, analyse, drift, cropped, heroLook, heroMatch, matchTo, recipe, byName, save, load, locate, outName };
