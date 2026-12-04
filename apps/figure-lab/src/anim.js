// Figure Lab motion: poses, keyframed clips, forward kinematics, IK helpers and the built-in motion library.
// A pose is { rot: { jointName: quat }, root: [x, y, z] } (root = hips offset in metres from rest).
// A clip is { name, length, loop, keys: [{ t, pose, ease: "ease"|"linear"|"hold" }] }.
import { quat, mat4, v3, smooth } from "./geom.js";

export const emptyPose = () => ({ rot: {}, root: [0, 0, 0] });
export const clonePose = (p) => ({ rot: Object.fromEntries(Object.entries(p.rot).map(([k, q]) => [k, q.slice()])), root: p.root.slice() });

// world matrices of every joint for a pose (rest rotations are identity)
export function fk(rig, pose) {
  const M = [];
  rig.joints.forEach((j, i) => {
    const pj = j.parent >= 0 ? rig.joints[j.parent] : null;
    let t = pj ? v3.sub(j.pos, pj.pos) : j.pos.slice();
    if (!pj && pose.root) t = v3.add(t, pose.root);
    const L = mat4.fromTR(t, (pose.rot && pose.rot[j.name]) || quat.id());
    M[i] = pj ? mat4.mul(M[j.parent], L) : L;
  });
  return M;
}
export const jointPositions = (rig, pose) => fk(rig, pose).map((m) => [m[12], m[13], m[14]]);

// rotation (world) of a joint's frame
function worldQuat(rig, pose, i) {
  let q = quat.id(); const chain = [];
  for (let k = i; k >= 0; k = rig.joints[k].parent) chain.unshift(k);
  for (const k of chain) q = quat.mul(q, pose.rot[rig.joints[k].name] || quat.id());
  return q;
}
export const parentWorldQuat = (rig, pose, i) => (rig.joints[i].parent >= 0 ? worldQuat(rig, pose, rig.joints[i].parent) : quat.id());

// where a joint's bone points at rest: toward its first child, or toward the part's end
export function restDir(rig, i) {
  const kid = rig.joints.findIndex((j) => j.parent === i && j.part === rig.joints[i].part);
  if (kid >= 0) return v3.sub(rig.joints[kid].pos, rig.joints[i].pos);
  const ch = rig.chains[rig.joints[i].part];
  if (ch && ch.end && ch[ch.length - 1] === i) { const e = rig.endPos ? rig.endPos[rig.joints[i].part] : null; if (e) return v3.sub(e, rig.joints[i].pos); }
  return [0, 1, 0];
}

// set a joint's local rotation so its bone points along world direction `dir`, given the pose of its parents
export function aim(rig, pose, i, dir, twist = 0) {
  const w = quat.mul(quat.axisAngle(dir, twist), quat.between(restDir(rig, i), dir));
  pose.rot[rig.joints[i].name] = quat.normalize(quat.mul(quat.conj(parentWorldQuat(rig, pose, i)), w));
}

// two-bone IK in any plane: move the end of joint a's two-bone chain (a -> b -> tip) to `target`.
// `pole` is the bend direction hint (world). Keeps bone lengths.
export function ik2(rig, pose, a, b, tipPos, target, pole = [0, 0, 1]) {
  const P = jointPositions(rig, pose);
  const A = P[a], l1 = v3.len(v3.sub(P[b], A)), l2 = v3.len(v3.sub(tipPos, P[b]));
  const toT = v3.sub(target, A); let d = v3.len(toT); d = Math.max(Math.abs(l1 - l2) + 1e-4, Math.min(l1 + l2 - 1e-4, d));
  const dirT = v3.norm(toT);
  // angle at a between target line and upper bone (law of cosines)
  const ca = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), ang = Math.acos(Math.max(-1, Math.min(1, ca)));
  let bend = v3.sub(pole, v3.scale(dirT, v3.dot(pole, dirT))); if (v3.len(bend) < 1e-6) bend = [0, 0, 1]; bend = v3.norm(bend);
  const elbow = v3.add(A, v3.add(v3.scale(dirT, Math.cos(ang) * l1), v3.scale(bend, Math.sin(ang) * l1)));
  aim(rig, pose, a, v3.sub(elbow, A));
  const tipTarget = v3.add(A, v3.scale(dirT, d));
  aim(rig, pose, b, v3.sub(tipTarget, elbow));
}

const ease = { linear: (f) => f, ease: smooth, hold: () => 0 };

export function evaluate(clip, t) {
  const keys = clip.keys; if (!keys.length) return emptyPose();
  if (clip.loop && clip.length > 0) t = ((t % clip.length) + clip.length) % clip.length;
  if (t <= keys[0].t) return clonePose(keys[0].pose);
  let k = 0; while (k < keys.length - 1 && keys[k + 1].t <= t) k++;
  const A = keys[k];
  let B = keys[k + 1], span;
  if (!B) { if (!clip.loop) return clonePose(A.pose); B = keys[0]; span = clip.length - A.t + B.t; } else span = B.t - A.t;
  const f = (ease[A.ease] || smooth)(span > 0 ? (t - A.t) / span : 0);
  const out = emptyPose(), names = new Set([...Object.keys(A.pose.rot), ...Object.keys(B.pose.rot)]);
  for (const n of names) out.rot[n] = quat.slerp(A.pose.rot[n] || quat.id(), B.pose.rot[n] || quat.id(), f);
  out.root = v3.lerp(A.pose.root || [0, 0, 0], B.pose.root || [0, 0, 0], f);
  return out;
}

// add or replace the key at time t
export function setKey(clip, t, pose, easeName = "ease") {
  t = Math.round(t * 1000) / 1000;
  const i = clip.keys.findIndex((k) => Math.abs(k.t - t) < 1e-3);
  const key = { t, pose: clonePose(pose), ease: easeName };
  if (i >= 0) clip.keys[i] = key; else { clip.keys.push(key); clip.keys.sort((a, b) => a.t - b.t); }
  if (t > clip.length) clip.length = t;
  return key;
}

// puppet takes record every frame; keep a key only where the motion turns (max angle error `tol` radians)
export function reduceKeys(clip, tol = 0.03) {
  if (clip.keys.length < 3) return clip;
  const keep = [clip.keys[0]];
  for (let i = 1; i < clip.keys.length - 1; i++) {
    const a = keep[keep.length - 1], b = clip.keys[i + 1], k = clip.keys[i], f = (k.t - a.t) / (b.t - a.t || 1);
    let err = 0;
    for (const n of Object.keys(k.pose.rot)) {
      const q = quat.slerp(a.pose.rot[n] || quat.id(), b.pose.rot[n] || quat.id(), f), p = k.pose.rot[n];
      err = Math.max(err, 2 * Math.acos(Math.min(1, Math.abs(q[0] * p[0] + q[1] * p[1] + q[2] * p[2] + q[3] * p[3]))));
    }
    err = Math.max(err, v3.len(v3.sub(v3.lerp(a.pose.root, b.pose.root, f), k.pose.root)) * 10);
    if (err > tol) keep.push(k);
  }
  keep.push(clip.keys[clip.keys.length - 1]);
  clip.keys = keep.map((k) => ({ ...k, ease: "linear" }));
  return clip;
}

// ---------- motion library ----------
const R = (rig, role) => rig.joints.findIndex((j) => j.role === role);
const rotX = (a) => quat.axisAngle([1, 0, 0], a), rotZ = (a) => quat.axisAngle([0, 0, 1], a);
function setLocal(rig, pose, role, q) { const i = R(rig, role); if (i >= 0) pose.rot[rig.joints[i].name] = q; }
function aimRole(rig, pose, role, dir) { const i = R(rig, role); if (i >= 0) aim(rig, pose, i, dir); }
// rotate a world direction about the X axis (forward / back swing)
const swing = (dir, a) => quat.rotate(rotX(a), dir);

const LIB = {
  idle: { length: 2.4, n: 6, f(rig, p, ph) {
    setLocal(rig, p, "chest", rotX(0.03 * Math.sin(ph)));
    setLocal(rig, p, "head", rotZ(0.05 * Math.sin(ph + 1)));
    aimRole(rig, p, "leftUpperArm", [0.22, -1, 0.04]); aimRole(rig, p, "rightUpperArm", [-0.22, -1, 0.04]);
    setLocal(rig, p, "leftLowerArm", rotX(-0.15)); setLocal(rig, p, "rightLowerArm", rotX(-0.15));
    p.root = [0, -0.006 * (1 + Math.sin(ph)), 0];
  } },
  walk: { length: 1.0, n: 8, f(rig, p, ph) {
    const s = Math.sin(ph);
    setLocal(rig, p, "spine", quat.axisAngle([0, 1, 0], 0.08 * s));
    setLocal(rig, p, "leftUpperLeg", rotX(-0.45 * s)); setLocal(rig, p, "rightUpperLeg", rotX(0.45 * s));
    setLocal(rig, p, "leftLowerLeg", rotX(0.7 * Math.max(0, s))); setLocal(rig, p, "rightLowerLeg", rotX(0.7 * Math.max(0, -s)));
    aimRole(rig, p, "leftUpperArm", swing([0.15, -1, 0], -0.5 * s)); aimRole(rig, p, "rightUpperArm", swing([-0.15, -1, 0], 0.5 * s));
    setLocal(rig, p, "leftLowerArm", rotX(-0.35)); setLocal(rig, p, "rightLowerArm", rotX(-0.35));
    p.root = [0, 0.025 * Math.abs(Math.cos(ph)) - 0.02, 0];
  } },
  wave: { length: 1.6, n: 8, f(rig, p, ph) {
    aimRole(rig, p, "rightUpperArm", [-0.75, 0.65, 0.12]);
    setLocal(rig, p, "rightLowerArm", rotZ(-0.6 + 0.45 * Math.sin(ph * 2)));
    aimRole(rig, p, "leftUpperArm", [0.2, -1, 0.05]);
    setLocal(rig, p, "head", rotZ(-0.08));
  } },
  jump: { length: 1.2, n: 12, f(rig, p, ph) {
    const t = ph / (Math.PI * 2), crouch = Math.max(0, Math.sin(Math.min(1, t / 0.3) * Math.PI)) * (t < 0.3 ? 1 : 0) + (t > 0.8 ? Math.sin(((t - 0.8) / 0.2) * Math.PI) * 0.7 : 0);
    const air = t > 0.3 && t < 0.8 ? Math.sin(((t - 0.3) / 0.5) * Math.PI) : 0;
    setLocal(rig, p, "leftUpperLeg", rotX(-0.7 * crouch - 0.2 * air)); setLocal(rig, p, "rightUpperLeg", rotX(-0.7 * crouch - 0.2 * air));
    setLocal(rig, p, "leftLowerLeg", rotX(1.3 * crouch + 0.5 * air)); setLocal(rig, p, "rightLowerLeg", rotX(1.3 * crouch + 0.5 * air));
    const up = air > 0.05;
    aimRole(rig, p, "leftUpperArm", up ? [0.35, 1, 0.1] : [0.3, -1, 0.3 * crouch]); aimRole(rig, p, "rightUpperArm", up ? [-0.35, 1, 0.1] : [-0.3, -1, 0.3 * crouch]);
    setLocal(rig, p, "chest", rotX(0.25 * crouch));
    p.root = [0, -0.14 * crouch + 0.38 * air, 0];
  } },
  cast: { length: 1.8, n: 9, f(rig, p, ph) {
    const t = ph / (Math.PI * 2), lift = smooth(Math.min(1, t / 0.45)), fall = t > 0.75 ? smooth((t - 0.75) / 0.25) : 0, k = lift * (1 - fall);
    aimRole(rig, p, "leftUpperArm", v3.lerp([0.25, -1, 0.1], [0.3, 0.55, 0.8], k)); aimRole(rig, p, "rightUpperArm", v3.lerp([-0.25, -1, 0.1], [-0.3, 0.55, 0.8], k));
    setLocal(rig, p, "leftLowerArm", rotX(-0.2 * (1 - k))); setLocal(rig, p, "rightLowerArm", rotX(-0.2 * (1 - k)));
    setLocal(rig, p, "chest", rotX(-0.15 * k)); setLocal(rig, p, "head", rotX(-0.18 * k));
    p.root = [0, 0.03 * k, 0];
  } },
  bow: { length: 2.0, n: 8, f(rig, p, ph) {
    const k = (1 - Math.cos(ph)) / 2;
    setLocal(rig, p, "spine", rotX(0.35 * k)); setLocal(rig, p, "chest", rotX(0.4 * k)); setLocal(rig, p, "head", rotX(0.25 * k));
    aimRole(rig, p, "leftUpperArm", [0.1, -1, 0.35 * k]); aimRole(rig, p, "rightUpperArm", [-0.1, -1, 0.35 * k]);
  } },
  // works on any rig (creatures, props): every bone sways with a ripple down the chain
  wiggle: { length: 1.6, n: 8, any: true, f(rig, p, ph) {
    rig.joints.forEach((j, i) => { if (j.parent >= 0) p.rot[j.name] = rotZ(0.22 * Math.sin(ph - i * 0.7)); });
    p.root = [0, 0.015 * Math.sin(ph * 2), 0];
  } }
};
export const LIBRARY = Object.keys(LIB);
const NEEDS = { walk: ["leftUpperLeg", "rightUpperLeg"], wave: ["rightUpperArm"], jump: ["leftUpperLeg"], cast: ["leftUpperArm", "rightUpperArm"], bow: ["chest"], idle: ["chest"] };
export const canUse = (rig, name) => (NEEDS[name] || []).every((r) => R(rig, r) >= 0);

export function libraryClip(rig, name) {
  const L = LIB[name]; if (!L) throw new Error("no clip " + name);
  const clip = { name, length: L.length, loop: true, keys: [] };
  for (let k = 0; k < L.n; k++) {
    const p = emptyPose(); L.f(rig, p, (k / L.n) * Math.PI * 2);
    clip.keys.push({ t: Math.round((k / L.n) * L.length * 1000) / 1000, pose: p, ease: "linear" });
  }
  return clip;
}

// sample a clip at a fixed rate for export
export function bake(rig, clip, fps = 30) {
  const n = Math.max(2, Math.round(clip.length * fps) + 1), times = [], frames = [];
  for (let i = 0; i < n; i++) { const t = Math.min(clip.length, i / fps); times.push(t); frames.push(evaluate(clip, t)); }
  return { times, frames };
}
