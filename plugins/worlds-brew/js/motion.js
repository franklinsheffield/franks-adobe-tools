"use strict";
// Pixel Scape: motion (0.17). Keyframes for the camera, the scene settings and every object, as plain data inside the scene,
// so they save, undo and travel with it. No Three.js and no window here: the app, the video export and the tests share it.
//
// THE FORMAT (version 1)
//   scene.motion = { v: 1, fps: 30, dur: 5, loop: true, tracks: [...], look: 0, shake: 0, moods, music }
//     fps, dur   frames per second and length in seconds
//     look       id of the object the camera keeps aiming at (0 = none)
//     shake      hand-held camera, 0..100
//     moods      optional: moods along the film, [{ t, fade, name, set }] (mood.js, cuesAt). A setting with its own track goes by its track
//     music      optional: what the music does (music.js)
//   track = { on, p, k: [key, ...] }              keyframes, in time order
//         | { on, p, bake: { t0, fps, v: [] } }   one value per step from t0 (physics); held before and after
//         | { on, p: "strips", strips: [{ clip, start, length, from, speed, blend }] }   a rigged character's moves, laid end to end or
//           overlapping (blend = seconds of cross-fade from the strip before). The character module turns them into a mesh
//     on         "cam", "scene" or an object's id
//     p          what moves: a name from PROPS. "quat" (bake only) holds x, y, z, w per step and turns the object any way up
//     off        true = the track is switched off
//   key   = { t, v, e }     seconds, the value there (a number, or "#RRGGBB"), and how it travels to the NEXT key:
//     e          "auto" (smooth through every key, never overshoots; the default), "linear", "hold", "in", "out", "inout",
//                "back", "bounce", "elastic", or [x1, y1, x2, y2] (a CSS-style curve)
//   clip  = { name, dur, tracks: [{ p, how, k }] }   a ready-made move for any object (see applyClip)
//     how        "add" (on top of where the object is), "times" (multiplies its value) or "set"
//
// Angles are degrees and may run past 360, so two full turns is 0 -> 720. Rotation is applied as Y, then X, then Z.
// pose(scene, t) writes the values at time t into the live scene: what you see is always the real data.
const { anyMoving } = require("./surfacemotion.js");
const MOOD = require("./mood.js"), MUSIC = require("./music.js"), skies = () => require("./scene.js").SKIES;   // asked for late: scene.js needs this file first
const D2R = Math.PI / 180;
const num = (name, min, max) => ({ name, min, max });
const col = (name) => ({ name, col: true });
const BIG = 1e5;
const PROPS = {
  cam: { yaw: num("Orbit", -BIG, BIG), pitch: num("Height angle", -89, 89), dist: num("Distance", 0.05, 2000), fov: num("Lens", 2, 120), tx: num("Aim X", -BIG, BIG), ty: num("Aim Y", -BIG, BIG), tz: num("Aim Z", -BIG, BIG) },
  scene: { sunAz: num("Sun direction", -BIG, BIG), sunAlt: num("Sun height", -90, 90), sunPow: num("Sun power", 0, 1000), sunCol: col("Sun colour"), ambPow: num("Sky light", 0, 1000), haze: num("Haze", 0, 100), fog: num("Fog", 0, 100), fogH: num("Fog height", 0, 1000),
    clouds: num("Clouds", 0, 100), rain: num("Rain", 0, 100), snow: num("Snow", 0, 100), wxWind: num("Weather wind", 0, 100), wet: num("Wet ground", 0, 100), snowOn: num("Settled snow", 0, 100), waterLvl: num("Water level", -BIG, BIG), waveH: num("Wave height", 0, 100), waveSize: num("Wave size", 0.05, 100), wind: num("Wind", -BIG, BIG), waterCol: col("Water colour"), clarity: num("Water clarity", 0, 100),
    camF: num("Aperture", 0.5, 64), camMini: num("Miniature", 0.1, 1000), camFocus: num("Focus distance", 0, 2000), camEV: num("Exposure", -10, 10), camBloom: num("Bloom", 0, 100),
    skyZen: col("Sky top colour"), skyHor: col("Horizon colour"), fxWarm: num("Warmth", -100, 100), fxTint: num("Tint", -100, 100), fxContrast: num("Contrast", -100, 100), fxSat: num("Colour strength", -100, 100), fxFade: num("Faded blacks", 0, 100), fxSplit: num("Toning", 0, 100),
    fxRays: num("Sun rays", 0, 100), fxGlow: num("Soft glow", 0, 100), fxHalo: num("Red halo", 0, 100), fxLeak: num("Light leak", 0, 100), fxVig: num("Dark edges", 0, 100), fxGrain: num("Film grain", 0, 100), fxFringe: num("Colour fringe", 0, 100),
    fxFlare: num("Lens flare", 0, 100), fxStar: num("Star bursts", 0, 100), fxWide: num("Wide-screen streaks", 0, 100), fxBokeh: num("Background blur", 0, 100), fxBeams: num("Lamp beams", 0, 100), fxShafts: num("Sun shafts", 0, 100), musGlow: num("Glow to the music", 0, 100), musLight: num("Light to the music", 0, 100), musCol: num("Colour to the music", 0, 100) },
  obj: { x: num("Left / right", -BIG, BIG), y: num("Up / down", -BIG, BIG), z: num("Near / far", -BIG, BIG), rx: num("Tip", -BIG, BIG), ry: num("Spin", -BIG, BIG), rz: num("Roll", -BIG, BIG), quat: { name: "Tumble", quat: true }, strips: { name: "Moves", strips: true },
    s: num("Size", 0.001, 1000), sx: num("Width", 0.001, 1000), sy: num("Height", 0.001, 1000), sz: num("Depth", 0.001, 1000), h: num("Peak height", 0, 1000), snow: num("Snow line", 0, 100),
    hue: num("Hue", 0, 360), refl: num("Shine", 0, 1), pcol: col("Colour"), pmet: num("Metal", 0, 1), prough: num("Roughness", 0, 1), pglass: num("Glass", 0, 1), pcoat: num("Lacquer", 0, 1), pglow: num("Glow", 0, 100), ptrans: num("Light in", 0, 1), furLen: num("Fur length", 0, 200), furCurl: num("Fur curl", 0, 100), furLie: num("Fur lie", 0, 100), furSway: num("Fur sway", 0, 100),
    pow: num("Light power", 0, 10000), range: num("Light reach", 0.1, 1000), col: col("Light colour"), tilt: num("Point down", -90, 90), cone: num("Cone", 1, 170), edge: num("Soft edge", 0, 100), lw: num("Softbox width", 0.01, 1000), lh: num("Softbox height", 0.01, 1000) }
};
const EASES = [["auto", "Smooth"], ["linear", "Even"], ["in", "Speed up"], ["out", "Slow down"], ["inout", "Ease both"], ["hold", "Hold"], ["back", "Overshoot"], ["bounce", "Bounce"], ["elastic", "Spring"]];
const FPS = [12, 24, 25, 30, 50, 60], MAX_DUR = 600;
const info = (on, p) => { const set = PROPS[on === "cam" || on === "scene" ? on : "obj"]; return Object.prototype.hasOwnProperty.call(set, p) ? set[p] : null; };

// ---- reading and cleaning
const HEX = /^#[0-9a-f]{6}$/i, isEase = (e) => EASES.some((q) => q[0] === e) || (Array.isArray(e) && e.length === 4 && e.every(Number.isFinite));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), fin = (v, d) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const blank = () => ({ v: 1, fps: 30, dur: 5, loop: true, tracks: [], look: 0, shake: 0 });
const good = (pi, v) => (pi.col ? typeof v === "string" && HEX.test(v) : typeof v === "number" && Number.isFinite(v));
// anything read from a file or made by another tool: keep what is valid, drop the rest. Never throws.
function clean(m) {
  const out = blank(); if (!m || typeof m !== "object") return out;
  out.fps = clamp(Math.round(fin(m.fps, 30)), 1, 120); out.dur = clamp(fin(m.dur, 5), 0.1, MAX_DUR); out.loop = m.loop !== false; out.shake = clamp(fin(m.shake, 0), 0, 100); out.look = fin(m.look, 0);
  const cues = MOOD.cleanCues(m.moods), music = MUSIC.clean(m.music); if (cues.length) out.moods = cues; if (music) out.music = music;
  const seen = new Set();
  for (const tr of Array.isArray(m.tracks) ? m.tracks : []) {
    if (!tr || typeof tr !== "object") continue; const pi = info(tr.on, tr.p), id = tr.on + "|" + tr.p;
    if (!pi || seen.has(id) || !(tr.on === "cam" || tr.on === "scene" || Number.isFinite(tr.on))) continue;
    const c = { on: tr.on, p: tr.p }; if (tr.off) c.off = true;
    const w = pi.quat ? 4 : 1, b = tr.bake;
    if (pi.strips) {
      c.strips = (Array.isArray(tr.strips) ? tr.strips : []).filter((q) => q && typeof q.clip === "string" && q.clip && fin(q.length, 0) > 0).map((q) => ({ clip: q.clip, start: Math.max(0, fin(q.start, 0)), length: q.length, from: Math.max(0, fin(q.from, 0)), speed: clamp(fin(q.speed, 1), 0.05, 20), blend: Math.max(0, fin(q.blend, 0)) })).sort((x, y) => x.start - y.start);
      if (c.strips.length) { seen.add(id); out.tracks.push(c); } continue;
    }
    if (b && !pi.col) { const v = Array.isArray(b.v) || ArrayBuffer.isView(b.v) ? Array.from(b.v) : []; if (v.length >= w && v.length % w === 0 && v.every(Number.isFinite)) c.bake = { t0: Math.max(0, fin(b.t0, 0)), fps: clamp(fin(b.fps, 30), 1, 240), v }; }
    else if (!pi.quat && Array.isArray(tr.k)) { c.k = []; for (const k of tr.k) if (k && Number.isFinite(k.t) && k.t >= 0 && good(pi, k.v)) put(c.k, { t: k.t, v: pi.col ? k.v.toUpperCase() : k.v, e: isEase(k.e) ? k.e : "auto" }); }
    if (c.bake || (c.k && c.k.length)) { seen.add(id); out.tracks.push(c); }
  }
  return out;
}
const clone = (m) => (m ? Object.assign({}, m, m.moods ? { moods: m.moods.slice() } : null, { tracks: m.tracks.map((tr) => Object.assign({}, tr, tr.k ? { k: tr.k.map((k) => Object.assign({}, k)) } : null, tr.strips ? { strips: tr.strips.map((q) => Object.assign({}, q)) } : null)) }) : m);   // baked values are shared: they are replaced, never edited
const ensure = (scene) => scene.motion || (scene.motion = blank());
const simulated = (scene) => (scene.objs || []).some((o) => o.sim && o.sim.on !== false) || !!(scene.water && scene.sea && scene.sea.on !== false);   // physics moves things without keyframes
const alive = (scene) => (scene.objs || []).some((o) => !o.hide && (anyMoving(o) || (o.fur && o.furSway > 0)));   // moving surfaces and swaying fur
const moves = (scene) => !!scene.motion && (simulated(scene) || alive(scene) || scene.motion.tracks.some((tr) => !tr.off) || scene.motion.shake > 0 || scene.motion.look > 0 || (scene.motion.moods || []).length > 1 || !!scene.motion.music);
// new ids for objects (loading a file, adding a scene): map = old id -> new id. Tracks of objects that are not in it go away
function remap(m, map) { m.tracks = m.tracks.filter((tr) => tr.on === "cam" || tr.on === "scene" || map.has(tr.on)); m.tracks.forEach((tr) => { if (map.has(tr.on)) tr.on = map.get(tr.on); }); m.look = map.get(m.look) || 0; return m; }

// ---- keys
const EPS = 1e-4, TOL = 6e-4;   // TOL: the app rounds positions to the millimetre, which is not an edit
function put(k, key) { let i = k.findIndex((q) => q.t > key.t - EPS); if (i < 0) i = k.length; if (k[i] && Math.abs(k[i].t - key.t) < EPS) k[i] = key; else k.splice(i, 0, key); return key; }
const track = (m, on, p) => (m ? m.tracks.find((tr) => tr.on === on && tr.p === p) || null : null);
const snapT = (m, t) => Math.round(clamp(t, 0, m.dur) * m.fps) / m.fps;
function setKey(m, on, p, t, v, e) {
  const pi = info(on, p); if (!pi || pi.quat || pi.strips || !good(pi, v)) throw new Error("Can't animate " + p + " with " + v);
  let tr = track(m, on, p); if (!tr) m.tracks.push(tr = { on, p, k: [] });
  if (tr.bake) { delete tr.bake; tr.k = []; }
  const was = tr.k.find((k) => Math.abs(k.t - t) < EPS); return put(tr.k, { t, v: pi.col ? v.toUpperCase() : clamp(v, pi.min, pi.max), e: e || (was ? was.e : "auto") });
}
const drop = (m, tr) => { m.tracks = m.tracks.filter((q) => q !== tr); };
function delKey(m, tr, key) { tr.k = tr.k.filter((k) => k !== key); if (!tr.k.length) drop(m, tr); }
// slide keys in time by dt; list = [{ tr, key }]. Keys that land on others replace them
function moveKeys(m, list, dt) {
  const lo = Math.min(...list.map((q) => q.key.t)), hi = Math.max(...list.map((q) => q.key.t)); dt = clamp(dt, -lo, Math.max(0, m.dur - hi)); if (Math.abs(dt) < EPS) return 0;
  const by = new Map(); list.forEach((q) => { if (!by.has(q.tr)) by.set(q.tr, []); by.get(q.tr).push(q.key); });
  for (const [tr, keys] of by) { tr.k = tr.k.filter((k) => !keys.includes(k)); keys.sort((a, b) => a.t - b.t).forEach((k) => { k.t = snapT(m, k.t + dt); put(tr.k, k); }); }
  return dt;
}
function bake(m, on, p, b) { const pi = info(on, p); if (!pi || pi.col || pi.strips) throw new Error("Can't bake " + p); const c = clean({ tracks: [{ on, p, bake: b }] }).tracks[0]; if (!c) throw new Error("Nothing to bake for " + p); drop(m, track(m, on, p)); m.tracks.push(c); return c; }
// a character's moves: list = strips as in the format above; an empty list takes the track away
function setStrips(m, on, list) { drop(m, track(m, on, "strips")); const c = clean({ tracks: [{ on, p: "strips", strips: list }] }).tracks[0]; if (c) m.tracks.push(c); return c || null; }
const strips = (m, on) => { const tr = track(m, on, "strips"); return tr && !tr.off ? tr.strips : []; };
const dropObject = (m, id) => { if (!m) return; m.tracks = m.tracks.filter((tr) => tr.on !== id); if (m.look === id) m.look = 0; };
function copyTracks(m, from, to) { clone(m).tracks.filter((tr) => tr.on === from).forEach((tr) => { drop(m, track(m, to, tr.p)); tr.on = to; m.tracks.push(tr); }); }
// the times where something happens, for jumping from key to key
function keyTimes(m, only) { const s = new Set(); m.tracks.forEach((tr) => { if (tr.k && (!only || only(tr))) tr.k.forEach((k) => s.add(+k.t.toFixed(4))); }); return [...s].sort((a, b) => a - b); }

// ---- values between keys
function bez(x, [x1, y1, x2, y2]) { x1 = clamp(x1, 0, 1); x2 = clamp(x2, 0, 1); let lo = 0, hi = 1, s = x; const f = (a, b, q) => 3 * a * q * (1 - q) * (1 - q) + 3 * b * q * q * (1 - q) + q * q * q; for (let i = 0; i < 32; i++) { if (f(x1, x2, s) < x) lo = s; else hi = s; s = (lo + hi) / 2; } return f(y1, y2, s); }
function ease(e, u) {
  if (Array.isArray(e)) return bez(u, e);
  switch (e) {
    case "hold": return u >= 1 ? 1 : 0;
    case "in": return u * u * u;
    case "out": return 1 - Math.pow(1 - u, 3);
    case "inout": return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(2 - 2 * u, 3) / 2;
    case "back": { const c = 1.70158; return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2); }
    case "bounce": { const n = 7.5625, d = 2.75; if (u < 1 / d) return n * u * u; if (u < 2 / d) return n * (u -= 1.5 / d) * u + 0.75; if (u < 2.5 / d) return n * (u -= 2.25 / d) * u + 0.9375; return n * (u -= 2.625 / d) * u + 0.984375; }
    case "elastic": return u <= 0 ? 0 : u >= 1 ? 1 : Math.pow(2, -10 * u) * Math.sin((u * 10 - 0.75) * 2.0943951) + 1;
    case "auto": return u * u * (3 - 2 * u);
  }
  return u;
}
// the slope of an "auto" curve at key i: level at the ends and at every peak, and never steep enough to overshoot (Fritsch-Carlson)
function slope(k, i) {
  if (i <= 0 || i >= k.length - 1) return 0;
  const h0 = k[i].t - k[i - 1].t, h1 = k[i + 1].t - k[i].t, d0 = (k[i].v - k[i - 1].v) / h0, d1 = (k[i + 1].v - k[i].v) / h1;
  if (d0 * d1 <= 0) return 0; const w0 = 2 * h1 + h0, w1 = h1 + 2 * h0; return (w0 + w1) / (w0 / d0 + w1 / d1);
}
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), hex = (c) => "#" + c.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0")).join("").toUpperCase();
const mixCol = (a, b, u) => { const A = rgb(a), B = rgb(b); return hex(A.map((v, i) => Math.sqrt(Math.max(0, v * v + (B[i] * B[i] - v * v) * u)))); };   // mixed as light, so red to green does not go through mud
function slerp(a, b, u) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = 1; if (d < 0) { d = -d; s = -1; }
  let p = 1 - u, q = u; if (d < 0.9995) { const th = Math.acos(d), n = Math.sin(th); p = Math.sin(p * th) / n; q = Math.sin(q * th) / n; } q *= s;
  const r = a.map((v, i) => v * p + b[i] * q), l = Math.hypot(...r) || 1; return r.map((v) => v / l);
}
function valueAt(tr, t) {
  const pi = info(tr.on, tr.p);
  if (tr.bake) {
    const b = tr.bake, w = pi.quat ? 4 : 1, n = b.v.length / w, f = clamp((t - b.t0) * b.fps, 0, n - 1), i = Math.min(n - 1, Math.floor(f + 1e-6)), j = Math.min(n - 1, i + 1), u = clamp(f - i, 0, 1);
    return pi.quat ? slerp(b.v.slice(i * 4, i * 4 + 4), b.v.slice(j * 4, j * 4 + 4), u) : b.v[i] + (b.v[j] - b.v[i]) * u;
  }
  const k = tr.k, n = k.length; if (t <= k[0].t) return k[0].v; if (t >= k[n - 1].t) return k[n - 1].v;
  let i = 0, hi = n - 1; while (hi - i > 1) { const m = (i + hi) >> 1; if (k[m].t <= t + 1e-9) i = m; else hi = m; }
  const a = k[i], b = k[i + 1], h = b.t - a.t, u = clamp((t - a.t) / h, 0, 1);
  if (pi.col) return mixCol(a.v, b.v, clamp(ease(a.e, u), 0, 1));
  let v;
  if (a.e === "auto") { const u2 = u * u, u3 = u2 * u; v = a.v * (2 * u3 - 3 * u2 + 1) + b.v * (3 * u2 - 2 * u3) + h * ((u3 - 2 * u2 + u) * slope(k, i) + (u3 - u2) * slope(k, i + 1)); }
  else v = a.v + (b.v - a.v) * ease(a.e, u);
  return clamp(v, pi.min, pi.max);
}

// ---- turning: degrees (Y, then X, then Z) <-> the 3x3 turn and the x, y, z, w form that physics uses
function rotMat(o) {   // row by row; local -> world
  const x = (o.rx || 0) * D2R, y = (o.ry || 0) * D2R, z = (o.rz || 0) * D2R, a = Math.cos(x), b = Math.sin(x), c = Math.cos(y), d = Math.sin(y), e = Math.cos(z), f = Math.sin(z);
  return [c * e + d * b * f, d * b * e - c * f, a * d, a * f, a * e, -b, c * b * f - d * e, d * f + c * b * e, a * c];
}
function matDeg(m) { const x = Math.asin(clamp(-m[5], -1, 1)); return Math.abs(m[5]) < 0.9999999 ? { rx: x / D2R, ry: Math.atan2(m[2], m[8]) / D2R, rz: Math.atan2(m[3], m[4]) / D2R } : { rx: x / D2R, ry: Math.atan2(-m[6], m[0]) / D2R, rz: 0 }; }
function quatDeg(q) { const [x, y, z, w] = q; return matDeg([1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y), 2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x), 2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)]); }
function degQuat(o) {
  const x = (o.rx || 0) * D2R / 2, y = (o.ry || 0) * D2R / 2, z = (o.rz || 0) * D2R / 2, a = Math.cos(x), b = Math.cos(y), c = Math.cos(z), d = Math.sin(x), e = Math.sin(y), f = Math.sin(z);
  return [d * b * c + a * e * f, a * e * c - d * b * f, a * b * f - d * e * c, a * b * c + d * e * f];
}

// ---- moods along the film. A cue is replaced, never edited in place, as undo keeps the list
const hasMoods = (m) => !!(m && m.moods && m.moods.length);
function poseMood(scene, t) {
  const m = scene.motion, c = m.moods[MOOD.cueOf(m.moods, t)]; Object.assign(scene, MOOD.cuesAt(m.moods, t, skies()), { moodName: c.name, moodAmt: 100 }); delete scene.moodBase; delete scene.moodSet; delete scene.moodWas;   // the strength dial works on a still scene only
}
// puts a mood at t (null = the look the scene has now). The first one also gives the start of the film the look it had, so there is something to fade from
function setMood(scene, t, mood, fade) {
  const m = ensure(scene), list = (m.moods || []).slice(), cue = (at, q, name) => ({ t: at, fade: fade == null ? 2 : fade, name, set: MOOD.cueSet(scene, q, skies()) }); t = Math.max(0, Math.min(m.dur, t));
  if (!list.length && t > 0.05) list.push(cue(0, null, scene.moodName || "Start")); const i = list.findIndex((c) => Math.abs(c.t - t) < 0.05), c = cue(i < 0 ? t : list[i].t, mood, mood ? mood.name : scene.moodName || "Look"); if (i < 0) list.push(c); else { c.fade = list[i].fade; list[i] = c; }
  m.moods = list.sort((a, b) => a.t - b.t); return c;
}
// changes a cue: { t }, { fade }, { name, set }, or null to take it away
function editMood(m, cue, to) { const i = m.moods.indexOf(cue); if (i < 0) return null; const c = to ? Object.assign({}, cue, to) : null, list = m.moods.slice(); if (c) list[i] = c; else list.splice(i, 1); m.moods = list.sort((a, b) => a.t - b.t); if (!list.length) delete m.moods; return c; }
// dials moved by hand while moods run along the film belong to the mood at the playhead
function recordMood(scene, t) {
  const m = scene.motion; if (!hasMoods(m)) return 0; const now = MOOD.cuesAt(m.moods, t, skies()), c = m.moods[MOOD.cueOf(m.moods, t)], set = {}; for (const k of MOOD.KEYS) if (scene[k] !== undefined && scene[k] !== now[k] && !track(m, "scene", k)) set[k] = scene[k];
  const named = scene.moodName && scene.moodName !== c.name; if (!Object.keys(set).length && !named) return 0;
  if (set.camLook || set.sky) { const first = m.moods[0]; if (first !== c) editMood(m, first, { set: Object.assign({}, first.set, set.camLook ? { camLook: set.camLook } : null, set.sky ? { sky: set.sky } : null) }); }
  editMood(m, c, { name: scene.moodName || c.name, set: Object.assign({}, c.set, set) }); return 1;
}

// ---- the scene at a time
const finder = (scene) => { const by = new Map(scene.objs.map((o) => [o.id, o])); return (on) => (on === "cam" ? scene.cam : on === "scene" ? scene : by.get(on)); };
// write every animated value at time t into the scene. skipCam leaves the camera where the user has put it
function pose(scene, t, skipCam) {
  const m = scene.motion; if (!m) return scene; const at = finder(scene); if (hasMoods(m)) poseMood(scene, t);
  for (const tr of m.tracks) {
    if (tr.off || tr.strips || (skipCam && tr.on === "cam")) continue; const o = at(tr.on); if (!o) continue;
    const v = valueAt(tr, t); if (tr.p === "quat") Object.assign(o, quatDeg(v)); else o[tr.p] = v;
  }
  return scene;
}
// the same, on a copy: the live scene is left alone. Objects keep their ids, and share their models and pictures with the original
function sceneAt(scene, t) { return pose(Object.assign({}, scene, { cam: Object.assign({}, scene.cam), objs: scene.objs.map((o) => Object.assign({}, o)) }), t); }
// the camera to draw with at time t: the scene's own, aimed at the "look" object and with the hand-held movement on top.
// (still = without that movement). A copy: the movement never ends up in the saved camera
const wob = (t, s) => (Math.sin(t * 1.3 + s) + 0.6 * Math.sin(t * 2.9 + s * 2.1) + 0.35 * Math.sin(t * 5.3 + s * 3.7) + 0.15 * Math.sin(t * 11.7 + s * 5.9)) / 2.1;
function cameraAt(scene, t, still) {
  const m = scene.motion, c = Object.assign({}, scene.cam); if (!m) return c;
  const o = m.look ? scene.objs.find((q) => q.id === m.look) : null; if (o) { c.tx = o.x; c.ty = o.y + (o.type === "terrain" ? (o.h || 0) * 0.4 : 0); c.tz = o.z; }
  if (m.shake > 0 && !still) { const k = m.shake / 100, f = c.fov / 45; c.yaw += wob(t, 1) * 2.4 * k * f; c.pitch = clamp(c.pitch + wob(t, 7) * 1.8 * k * f, -89, 89); c.tx += wob(t * 0.7, 3) * 0.02 * k * c.dist; c.ty += wob(t * 0.8, 11) * 0.02 * k * c.dist; }
  return c;
}
// after an edit at time t: every value that already has keys and was changed by hand gets a key there. Returns how many.
// Not the camera (looking around must not change the film) unless withCam is true
function record(scene, t, withCam) {
  const m = scene.motion; if (!m) return 0; let n = recordMood(scene, t); const at = finder(scene);
  for (const tr of m.tracks) {
    if (tr.off || !tr.k || (tr.on === "cam" && !withCam)) continue; const o = at(tr.on), pi = info(tr.on, tr.p); if (!o || !good(pi, o[tr.p])) continue;
    const v = valueAt(tr, t), w = o[tr.p]; if (same(pi, w, v)) continue;
    setKey(m, tr.on, tr.p, t, w); n++;
  }
  return n;
}
// Record switched on: everything that differs from the scene before the edit gets a key at t. A value that starts moving here
// also gets a key at the start of the film holding what it was, so it travels from there
const same = (pi, a, b) => (pi.col ? String(a).toUpperCase() === String(b).toUpperCase() : Math.abs(a - b) < TOL * Math.max(1, Math.abs(b)));
function recordAll(before, scene, t) {
  const m = ensure(scene), old = finder(before); let n = recordMood(scene, t); const mood = hasMoods(m) ? MOOD.KEYS : [];
  const go = (on, a, b, set) => { for (const p in set) { if (on === "scene" && mood.includes(p) && !track(m, on, p)) continue; const pi = set[p]; if (pi.quat || pi.strips || !good(pi, a[p]) || !good(pi, b[p]) || same(pi, a[p], b[p])) continue; const tr = track(m, on, p); if (tr && tr.bake) continue; if (!tr && t > EPS) setKey(m, on, p, 0, a[p]); setKey(m, on, p, t, b[p]); n++; } };
  go("scene", before, scene, PROPS.scene); for (const o of scene.objs) { const a = old(o.id); if (a) go(o.id, a, o, PROPS.obj); } return n;
}
// tracks of objects that are gone
function prune(scene) { const m = scene.motion; if (!m) return; const at = finder(scene); m.tracks = m.tracks.filter((tr) => at(tr.on)); if (m.look && !at(m.look)) m.look = 0; }
const near = (a, b) => a + Math.round((b - a) / 360) * 360;   // the turn equal to a that is closest to b
// a camera key: the whole camera at once. The orbit goes the short way round from the key before it
function keyCamera(scene, t, e) {
  const m = ensure(scene), c = scene.cam, tr = track(m, "cam", "yaw"); if (tr && tr.k) { const b = tr.k.filter((k) => k.t < t - EPS).pop(); if (b) c.yaw = near(c.yaw, b.v); }
  for (const p in PROPS.cam) setKey(m, "cam", p, t, c[p], e);
}
const frames = (m) => Math.max(1, Math.round(m.dur * m.fps));

// ---- ready-made moves for objects: a clip lands on the object at time o.at, stretched by o.speed and repeated o.times
function applyClip(scene, on, clip, o) {
  o = o || {}; const m = ensure(scene), ob = finder(scene)(on); if (!ob) throw new Error("Nothing to move");
  const at = o.at || 0, sp = o.speed || 1, amt = o.amount == null ? 1 : o.amount, times = Math.max(1, Math.round(o.times || 1)), len = clip.dur / sp, made = [];
  for (const c of clip.tracks) {
    const pi = info(on, c.p); if (!pi || pi.quat || pi.strips) continue; let base = ob[c.p]; if (base == null) base = pi.col ? "#FFFFFF" : /^s[xyz]?$/.test(c.p) ? 1 : 0;
    const old = track(m, on, c.p); if (old) { base = valueAt(old, at); if (old.bake) drop(m, old); else { old.k = old.k.filter((k) => k.t < at - EPS || k.t > at + len * times + EPS); if (!old.k.length) drop(m, old); } }
    for (let r = 0; r < times; r++) c.k.forEach((k, i) => {
      if (r && i === 0 && c.k[0].t === 0 && c.how !== "add") return;
      const turn = c.how === "add" && r ? (c.k[c.k.length - 1].v - c.k[0].v) * r * amt : 0;   // a spin keeps turning from one repeat to the next
      const v = pi.col || c.how === "set" ? k.v : c.how === "times" ? base * (1 + (k.v - 1) * amt) : base + k.v * amt + turn; setKey(m, on, c.p, +(at + r * len + k.t / sp).toFixed(5), v, k.e);
    });
    made.push(track(m, on, c.p));
  }
  m.dur = Math.min(MAX_DUR, Math.max(m.dur, at + len * times)); return made;
}

// a few everyday moves; the motion library adds more in the same form
const CLIPS = {
  Turntable: { dur: 4, tracks: [{ p: "ry", how: "add", k: [{ t: 0, v: 0, e: "linear" }, { t: 4, v: 360, e: "linear" }] }] },
  Float: { dur: 3, tracks: [{ p: "y", how: "add", k: [{ t: 0, v: 0 }, { t: 1.5, v: 0.35 }, { t: 3, v: 0 }] }, { p: "rz", how: "add", k: [{ t: 0, v: 0 }, { t: 0.75, v: 3 }, { t: 2.25, v: -3 }, { t: 3, v: 0 }] }] },
  Hop: { dur: 1, tracks: [{ p: "y", how: "add", k: [{ t: 0, v: 0 }, { t: 0.12, v: 0, e: "out" }, { t: 0.5, v: 1.2, e: "in" }, { t: 0.88, v: 0 }, { t: 1, v: 0 }] }, { p: "sy", how: "times", k: [{ t: 0, v: 1 }, { t: 0.12, v: 0.8 }, { t: 0.3, v: 1.12 }, { t: 0.88, v: 1.05 }, { t: 0.94, v: 0.82 }, { t: 1, v: 1 }] }] },
  "Pop in": { dur: 0.7, tracks: [{ p: "s", how: "times", k: [{ t: 0, v: 0.001, e: "back" }, { t: 0.7, v: 1 }] }] },
  "Drop in": { dur: 1.2, tracks: [{ p: "y", how: "add", k: [{ t: 0, v: 8, e: "bounce" }, { t: 1.2, v: 0 }] }] },
  Sway: { dur: 3, tracks: [{ p: "rz", how: "add", k: [{ t: 0, v: 0 }, { t: 0.75, v: 6 }, { t: 2.25, v: -6 }, { t: 3, v: 0 }] }] }
};
// light over the whole film: the sun climbs, sets or crosses the sky
const SUN_MOVES = { Sunrise: [[0, -2, 0], [1, 35, 25]], Sunset: [[0, 30, 0], [1, -2, 30]], "Sun crossing": [[0, 6, -80], [0.5, 60, 0], [1, 6, 80]] };
function sunMove(scene, name) { const m = ensure(scene), mv = SUN_MOVES[name]; if (!mv) throw new Error("No sun move called " + name); const az = scene.sunAz; m.tracks = m.tracks.filter((tr) => !(tr.on === "scene" && (tr.p === "sunAlt" || tr.p === "sunAz"))); mv.forEach(([u, alt, turn]) => { setKey(m, "scene", "sunAlt", snapT(m, u * m.dur), alt); setKey(m, "scene", "sunAz", snapT(m, u * m.dur), az + turn); }); return m; }

// ---- ready-made camera moves, from where the camera is now, over the whole length. a = amount, 1 = as designed
const CAM_MOVES = {
  Orbit: { help: "All the way round what you're looking at", ease: "linear", to: (c, a) => ({ yaw: c.yaw + 360 * a }) },
  "Slow arc": { help: "A gentle quarter circle", from: (c, a) => ({ yaw: c.yaw - 22 * a }), to: (c, a) => ({ yaw: c.yaw + 22 * a }) },
  "Push in": { help: "Moves closer", to: (c, a) => ({ dist: c.dist * Math.pow(0.45, a) }) },
  "Pull back": { help: "Starts close and reveals the scene", from: (c, a) => ({ dist: c.dist * Math.pow(0.35, a) }), to: () => ({}) },
  "Crane up": { help: "Rises while looking down", from: (c, a) => ({ pitch: Math.max(1, c.pitch - 14 * a) }), to: (c, a) => ({ pitch: Math.min(80, c.pitch + 28 * a), dist: c.dist * (1 + 0.25 * a) }) },
  "Slide past": { help: "Travels sideways like a camera on rails", from: (c, a) => side(c, -0.35 * a), to: (c, a) => side(c, 0.35 * a) },
  "Fly over": { help: "Travels forward over the land", from: (c, a) => ahead(c, -0.6 * a), to: (c, a) => ahead(c, 0.9 * a) },
  "Dolly zoom": { help: "The background stretches while the subject stays the same size", steps: 9, ease: "linear", at: (c, a, u) => { const q = u * u * (3 - 2 * u), f = c.fov + (Math.min(100, c.fov * 2.2) - c.fov) * Math.min(1, a) * q; return { fov: f, dist: c.dist * Math.tan(c.fov * D2R / 2) / Math.tan(f * D2R / 2) }; } },
  Spiral: { help: "Circles inward and down", from: (c, a) => ({ yaw: c.yaw - 270 * a, dist: c.dist * (1 + 1.2 * a), pitch: Math.min(75, c.pitch + 30 * a) }), to: () => ({}) }
};
const side = (c, k) => ({ tx: c.tx + Math.cos(c.yaw * D2R) * c.dist * k, tz: c.tz - Math.sin(c.yaw * D2R) * c.dist * k });
const ahead = (c, k) => ({ tx: c.tx - Math.sin(c.yaw * D2R) * c.dist * k, tz: c.tz - Math.cos(c.yaw * D2R) * c.dist * k });
function cameraMove(scene, name, o) {
  const mv = CAM_MOVES[name]; if (!mv) throw new Error("No camera move called " + name); o = o || {};
  const m = ensure(scene), c = Object.assign({}, scene.cam), a = o.amount == null ? 1 : o.amount, n = mv.steps || 2;
  m.tracks = m.tracks.filter((tr) => tr.on !== "cam");
  for (let i = 0; i < n; i++) { const u = i / (n - 1), v = Object.assign({}, c, mv.at ? mv.at(c, a, u) : u ? mv.to(c, a) : mv.from ? mv.from(c, a) : null); for (const p in PROPS.cam) setKey(m, "cam", p, snapT(m, u * m.dur), v[p], mv.ease || "auto"); }
  return m;
}

module.exports = { setMood, editMood, hasMoods, PROPS, EASES, FPS, MAX_DUR, info, blank, clean, clone, ensure, alive, moves, remap, track, snapT, setKey, delKey, drop, moveKeys, bake, setStrips, strips, dropObject, copyTracks, keyTimes, ease, valueAt, rotMat, matDeg, quatDeg, degQuat, pose, sceneAt, cameraAt, record, recordAll, prune, near, keyCamera, frames, applyClip, CLIPS, SUN_MOVES, sunMove, CAM_MOVES, cameraMove };
