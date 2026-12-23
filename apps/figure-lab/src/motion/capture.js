// Recorded clips: turns the animations inside a rigged .glb into moves for this library (canonical poses, 30 a second),
// and packs / unpacks them small enough to ship.
import { v3, quat } from "../geom.js";
import { ROLES } from "./canon.js";
import { makeTarget } from "./retarget.js";
import { readSkeleton } from "./character.js";

const nearest = (times, t) => { let i = 0; while (i < times.length - 2 && times[i + 1] <= t) i++; return i; };
function sampler(read, s) {
  const T = read(s.input), V = read(s.output), cubic = s.interpolation === "CUBICSPLINE", c = V.length / T.length / (cubic ? 3 : 1);
  const at = (i) => Array.from(V.subarray((cubic ? i * 3 + 1 : i) * c, (cubic ? i * 3 + 1 : i) * c + c));
  return { end: T[T.length - 1], get: (t) => { if (T.length < 2 || t <= T[0]) return at(0); if (t >= T[T.length - 1]) return at(T.length - 1); const i = nearest(T, t), f = s.interpolation === "STEP" ? 0 : (t - T[i]) / (T[i + 1] - T[i] || 1); return c === 4 ? quat.slerp(at(i), at(i + 1), f) : v3.lerp(at(i), at(i + 1), f); } };
}

// file = openGLB(bytes). fps = poses kept per second. Returns [{ name, length, fps, frames: [pose] , speed, loop }]
export function captureClips(file, { fps = 30, only = null } = {}) {
  const { json, read } = file, skin = (json.skins || [])[0]; if (!skin || !json.animations) return [];
  const S = readSkeleton(file, skin);
  // characters that face another way are turned to face +Z: their left hip must be on +X
  const L = S.joints.find((j) => j.role === "leftUpperLeg"), R = S.joints.find((j) => j.role === "rightUpperLeg");
  const d = L && R ? v3.sub(L.pos, R.pos) : [1, 0, 0], face = quat.axisAngle([0, 1, 0], Math.atan2(d[2], d[0])), turned = Math.abs(Math.atan2(d[2], d[0])) > 0.02;
  const joints = S.joints.map((j) => (turned ? { ...j, pos: quat.rotate(face, j.pos), rot: quat.mul(face, j.rot), end: j.end && quat.rotate(face, j.end) } : j));
  const T = makeTarget(joints), nodeOf = [...S.index.keys()], nodes = json.nodes;
  return json.animations.filter((a) => !only || only(a.name)).map((a) => {
    const ch = new Map(); let end = 0;
    for (const c of a.channels) { const s = sampler(read, a.samplers[c.sampler]); end = Math.max(end, s.end); if (!ch.has(c.target.node)) ch.set(c.target.node, {}); ch.get(c.target.node)[c.target.path] = s; }
    const n = Math.max(2, Math.round(end * fps) + 1), frames = [], feet = [];
    for (let i = 0; i < n; i++) {
      const t = Math.min(end, (i / (n - 1)) * end), W = [], P = [], scale = [];
      joints.forEach((j, k) => {
        const node = nodes[nodeOf[k]], c = ch.get(nodeOf[k]) || {}, p = j.parent;
        const r = c.rotation ? quat.normalize(c.rotation.get(t)) : node.rotation || quat.id(), tr = c.translation ? c.translation.get(t) : node.translation || [0, 0, 0], sc = (node.scale || [1, 1, 1])[0];
        if (p < 0) { W[k] = quat.mul(face, r); P[k] = quat.rotate(face, tr); scale[k] = sc; }
        else { W[k] = quat.mul(W[p], r); P[k] = v3.add(P[p], quat.rotate(W[p], v3.scale(tr, scale[p]))); scale[k] = scale[p] * sc; }
      });
      const q = {}, turnOf = (k) => quat.normalize(quat.mul(quat.mul(W[k], quat.conj(T.rest[k])), quat.conj(T.fix[k])));
      for (const role of ROLES) q[role] = T.at[role] !== undefined ? turnOf(T.at[role]) : q.chest || quat.id();
      const low = T.legs.length ? Math.min(...T.legs.map((s) => P[T.at[s + "Foot"]][1] - joints[T.at[s + "Foot"]].pos[1])) / T.scale : 0;
      const bent = (s) => { const f = T.at[s + "MiddleDistal"]; if (f === undefined) return 0.3; const x = quat.mul(quat.conj(q[s + "Hand"]), quat.mul(W[f], quat.conj(quat.mul(T.fix[T.at[s + "Hand"]], T.rest[f])))); return Math.min(1, (2 * Math.acos(Math.min(1, Math.abs(quat.normalize(x)[3])))) / (2.7 * 68 * (Math.PI / 180))); };
      frames.push({ q, hips: v3.scale(v3.sub(P[T.root], joints[T.root].pos), 1 / T.scale), low, curl: { left: bent("left"), right: bent("right") }, point: { left: 0, right: 0 } });
      feet.push(T.legs.map((s) => v3.scale(P[T.at[s + "Foot"]], 1 / T.scale)));
    }
    return finishClip({ name: a.name, length: end, fps: (n - 1) / end, frames }, feet);
  });
}

// how alike two poses are: the largest angle between matching bones, degrees
export const poseGap = (a, b) => Math.max(...ROLES.map((r) => { const d = a.q[r].reduce((s, x, k) => s + x * b.q[r][k], 0); return (2 * Math.acos(Math.min(1, Math.abs(d))) * 180) / Math.PI; }));

function finishClip(c, feet) {
  const F = c.frames, n = F.length, dt = c.length / (n - 1), moved = F[n - 1].hips[2] - F[0].hips[2];
  c.loop = poseGap(F[0], F[n - 1]) < 12;
  if (Math.abs(moved) > (c.loop ? 0.3 : 0.6)) { c.speed = moved / c.length; F.forEach((f, i) => { f.hips = [f.hips[0], f.hips[1], f.hips[2] - (moved * i) / (n - 1)]; }); } // moves forward: keep it in place, remember the speed
  else { // played in place: a foot that is on the floor slides back at the speed the character would walk
    const v = [], floor = Math.min(...feet.flat().map((p) => p[1])); if (c.loop) for (let i = 1; i < n; i++) feet[i].forEach((p, k) => { const o = feet[i - 1][k]; if (Math.max(p[1], o[1]) < floor + 0.08) v.push((o[2] - p[2]) / dt); });
    v.sort((x, y) => x - y); const mid = v.length ? v[Math.floor(v.length * (v[v.length >> 1] < 0 ? 0.25 : 0.75))] : 0; c.speed = Math.abs(mid) > 0.25 ? mid : 0; // landing and lifting off are slower
  }
  if (c.loop) { const gap = quatGap(F[0], F[n - 1]), slip = v3.sub(F[0].hips, F[n - 1].hips); F.forEach((f, i) => { const k = i / (n - 1); f.hips = v3.add(f.hips, v3.scale(slip, k)); for (const r of ROLES) f.q[r] = quat.mul(quat.slerp(quat.id(), gap[r], k), f.q[r]); }); } // close the small step where it repeats
  return c;
}
const quatGap = (a, b) => Object.fromEntries(ROLES.map((r) => [r, quat.normalize(quat.mul(a.q[r], quat.conj(b.q[r])))]));

// ---------- packing: 16-bit rotations, positions and hands, as text ----------
const PER = ROLES.length * 4 + 6;
export function packClip(c) {
  const out = new Int16Array(c.frames.length * PER); let o = 0;
  for (const f of c.frames) { for (const r of ROLES) for (const x of f.q[r]) out[o++] = Math.round(x * 32767); for (const x of [...f.hips, f.low]) out[o++] = Math.round(Math.max(-3.2, Math.min(3.2, x)) * 10000); for (const x of [f.curl.left, f.curl.right]) out[o++] = Math.round(x * 10000); }
  let s = ""; const u = new Uint8Array(out.buffer); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}
export function unpackClip(text) {
  const s = atob(text), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  const v = new Int16Array(u.buffer), n = v.length / PER, frames = [];
  for (let i = 0; i < n; i++) { let o = i * PER; const q = {}; for (const r of ROLES) { q[r] = quat.normalize([v[o], v[o + 1], v[o + 2], v[o + 3]]); o += 4; } frames.push({ q, hips: [v[o] / 1e4, v[o + 1] / 1e4, v[o + 2] / 1e4], low: v[o + 3] / 1e4, curl: { left: v[o + 4] / 1e4, right: v[o + 5] / 1e4 }, point: { left: 0, right: 0 } }); }
  return frames;
}
