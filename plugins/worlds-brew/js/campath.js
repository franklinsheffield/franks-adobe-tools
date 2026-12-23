"use strict";
// Pixel Scape: the film camera's path as points in space. Nothing new is stored: a point is the camera's keys at one time (see motion.js),
// read as a place and an aim. The camera is kept as an orbit (yaw, pitch, dist) around its aim, so a point that moves gets a new orbit.
// No Three.js and no window here: the app and the tests share it.
const MO = require("./motion.js");
const D2R = Math.PI / 180, CAM = Object.keys(MO.PROPS.cam), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const camTracks = (m) => (m ? m.tracks.filter((tr) => tr.on === "cam" && !tr.off && tr.k) : []);
// the exact key times (rounding them would shift the points a hair)
const times = (m) => camTracks(m).flatMap((tr) => tr.k.map((k) => k.t)).sort((a, b) => a - b).filter((t, i, T) => !i || t - T[i - 1] > 1e-3);
const posOf = (c) => { const y = c.yaw * D2R, p = c.pitch * D2R; return { x: c.tx + Math.sin(y) * Math.cos(p) * c.dist, y: c.ty + Math.sin(p) * c.dist, z: c.tz + Math.cos(y) * Math.cos(p) * c.dist }; };
// the film camera at time t, without posing the scene. A followed object is the aim, wherever it is by then
function camAt(scene, t) {
  const m = scene.motion, c = Object.assign({}, scene.cam); if (!m) return c;
  for (const tr of m.tracks) if (tr.on === "cam" && !tr.off && !tr.strips) c[tr.p] = MO.valueAt(tr, t);
  const o = m.look ? scene.objs.find((q) => q.id === m.look) : null; if (!o) return c;
  const at = { id: o.id, type: o.type, x: o.x, y: o.y, z: o.z, h: o.h }; for (const tr of m.tracks) if (tr.on === o.id && !tr.off && tr.p in at && tr.p !== "id" && tr.p !== "type") at[tr.p] = MO.valueAt(tr, t);
  return MO.cameraAt({ cam: c, objs: [at], motion: m }, t, true);
}
// the path as places, evenly in time from the first key to the last: [{ t, x, y, z }]
function samples(scene, n) { const T = times(scene.motion); if (!T.length) return []; const a = T[0], b = T[T.length - 1]; if (b - a < 1e-6) return [Object.assign({ t: a }, posOf(camAt(scene, a)))]; const out = []; for (let i = 0; i <= n; i++) { const t = a + (b - a) * i / n; out.push(Object.assign({ t }, posOf(camAt(scene, t)))); } return out; }
const points = (scene) => times(scene.motion).map((t) => { const c = camAt(scene, t); return { t, pos: posOf(c), aim: { x: c.tx, y: c.ty, z: c.tz } }; });
const setAll = (scene, t, c) => CAM.forEach((p) => MO.setKey(MO.ensure(scene), "cam", p, t, c[p]));
// the orbit that puts the camera at pos, looking at aim. The turn stays the one closest to before, so full circles survive
function orbit(c, pos, aim) {
  const x = pos.x - aim.x, y = pos.y - aim.y, z = pos.z - aim.z, d = Math.hypot(x, y, z); if (d < 0.05) return null;
  return Object.assign({}, c, { tx: aim.x, ty: aim.y, tz: aim.z, dist: d, pitch: clamp(Math.asin(clamp(y / d, -1, 1)) / D2R, -89, 89), yaw: Math.hypot(x, z) < 1e-6 ? c.yaw : MO.near(Math.atan2(x, z) / D2R, c.yaw) });
}
function moveTo(scene, t, pos) { const c = camAt(scene, t), n = orbit(c, pos, { x: c.tx, y: c.ty, z: c.tz }); if (n) setAll(scene, t, n); return !!n; }
function aimAt(scene, t, aim) { const c = camAt(scene, t), n = orbit(c, posOf(c), aim); if (n) setAll(scene, t, n); return !!n; }
// a point on the path at time t, where the camera already passes
function insert(scene, t) { const m = scene.motion; t = MO.snapT(m, t); if (times(m).some((q) => Math.abs(q - t) < 1e-3)) return null; setAll(scene, t, camAt(scene, t)); return t; }
// the next point: the scene's camera, gap seconds after the last one. The film grows when it has to
function append(scene, gap) {
  const m = MO.ensure(scene), T = times(m); let t = 0; if (T.length) { t = T[T.length - 1] + gap; if (t > MO.MAX_DUR) return null; m.dur = Math.max(m.dur, t); t = MO.snapT(m, t); }
  const c = Object.assign({}, scene.cam); if (T.length) c.yaw = MO.near(c.yaw, camAt(scene, T[T.length - 1]).yaw); setAll(scene, t, c); return t;
}
// put the scene's camera into the point at time t
function replace(scene, t) { const c = Object.assign({}, scene.cam); c.yaw = MO.near(c.yaw, camAt(scene, t).yaw); setAll(scene, t, c); }
function remove(scene, t) { const m = scene.motion; camTracks(m).forEach((tr) => tr.k.filter((k) => Math.abs(k.t - t) < 1e-3).forEach((k) => MO.delKey(m, tr, k))); }
// end where the film began, so it can loop
function close(scene) {
  const m = scene.motion, T = times(m); if (T.length < 2) return null; const a = camAt(scene, T[0]), l = T[T.length - 1], pa = posOf(a), pl = posOf(camAt(scene, l));
  if (Math.hypot(pa.x - pl.x, pa.y - pl.y, pa.z - pl.z) < 1e-3 * Math.max(1, a.dist)) return null;
  let t = m.dur; if (t - l < 0.5) { t = l + (l - T[0]) / (T.length - 1); if (t > MO.MAX_DUR) return null; m.dur = Math.max(m.dur, t); t = MO.snapT(m, t); }
  a.yaw = MO.near(a.yaw, camAt(scene, l).yaw); setAll(scene, t, a); return t;
}
// share the time out by distance, so the camera neither rushes nor crawls. First and last point keep their times
function even(scene) {
  const m = scene.motion; let done = false;
  for (let r = 0; r < 4; r++) {
    const T = times(m), n = T.length; if (n < 3) return done; const N = Math.max(240, n * 40), S = samples(scene, N), L = [0]; for (let i = 1; i <= N; i++) L.push(L[i - 1] + Math.hypot(S[i].x - S[i - 1].x, S[i].y - S[i - 1].y, S[i].z - S[i - 1].z));
    if (L[N] < 1e-6) return done; const f0 = Math.round(T[0] * m.fps), f1 = Math.round(T[n - 1] * m.fps); if (f1 - f0 < n - 1) return done;
    const to = T.map((t) => { const f = (t - T[0]) / (T[n - 1] - T[0]) * N, i = Math.min(N - 1, Math.floor(f)); return Math.round(f0 + (f1 - f0) * (L[i] + (L[i + 1] - L[i]) * (f - i)) / L[N]); });
    for (let i = 1; i < n; i++) to[i] = Math.max(to[i], to[i - 1] + 1); to[n - 1] = f1; for (let i = n - 2; i >= 0; i--) to[i] = Math.min(to[i], to[i + 1] - 1);   // at least a frame apart
    camTracks(m).forEach((tr) => { tr.k = tr.k.map((k) => Object.assign({}, k, { t: to[T.findIndex((q) => Math.abs(q - k.t) < 1e-3)] / m.fps })); }); done = true;
  }
  return done;
}
module.exports = { times, posOf, camAt, samples, points, moveTo, aimAt, insert, append, replace, remove, close, even };
