// The motion library on a Figure Lab character: a move becomes an ordinary clip you can scrub, edit and export.
import { v3, quat } from "../geom.js";
import { makeTarget, retarget, localRotations, measureBody } from "./retarget.js";
import { getMove, poseOf } from "./library.js";
import "./recorded.js"; // adds the free recorded clips to the list

export function figureTarget(rig, mesh = null, skin = null) {
  const joints = rig.joints.map((j, i) => {
    const ch = rig.chains && rig.chains[j.part], last = ch && ch[ch.length - 1] === i;
    return { name: j.name, parent: j.parent, role: j.role, pos: j.pos, end: last && rig.endPos ? rig.endPos[j.part] : null };
  });
  return makeTarget(joints, mesh && skin ? measureBody(joints, mesh.pos, skin.joints, skin.weights) : null);
}

// walks, runs, actions and dances need legs; standing moves and gestures need a chest and both arms
const LEGS = ["hips", "leftUpperLeg", "leftLowerLeg", "leftFoot", "rightUpperLeg", "rightLowerLeg", "rightFoot"], ARMS = ["chest", "leftUpperArm", "leftLowerArm", "rightUpperArm", "rightLowerArm"];
export const canMove = (rig, id) => { const have = new Set(rig.joints.map((j) => j.role)), g = getMove(id).group; return (g === "Stand" || g === "Gesture" ? ARMS : [...LEGS, ...ARMS]).every((r) => have.has(r)); };

export function figurePose(T, canon) {
  const { W, hips } = retarget(T, canon), Q = localRotations(T, W), rot = {};
  T.joints.forEach((j, i) => { if (j.role || j.parent < 0) rot[j.name] = Q[i]; });
  return { rot, root: v3.sub(hips, T.joints[T.root].pos) };
}

// The move as { name, length, loop, keys }. Keys sit only where they are needed: between them the pose stays within
// `tol` radians of the full move (and `tol` / 5 metres at the hips).
export function moveClip(T, id, { fps = 30, tol = 0.02 } = {}) {
  const m = getMove(id), n = Math.max(2, Math.round(m.length * fps)), P = [];
  for (let i = 0; i <= n; i++) P.push(figurePose(T, m.loop && i === n ? poseOf(id, 0) : poseOf(id, (i / n) * m.length)));
  const names = Object.keys(P[0].rot);
  const gap = (a, b, i) => {
    const f = (i - a) / (b - a); let worst = v3.len(v3.sub(v3.lerp(P[a].root, P[b].root, f), P[i].root)) * 5;
    for (const k of names) { const q = quat.slerp(P[a].rot[k], P[b].rot[k], f), p = P[i].rot[k]; worst = Math.max(worst, 2 * Math.acos(Math.min(1, Math.abs(q[0] * p[0] + q[1] * p[1] + q[2] * p[2] + q[3] * p[3])))); }
    return worst;
  };
  const keep = new Set([0, n]);
  const split = (a, b) => { let at = -1, worst = tol; for (let i = a + 1; i < b; i++) { const e = gap(a, b, i); if (e > worst) { worst = e; at = i; } } if (at > 0) { keep.add(at); split(a, at); split(at, b); } };
  split(0, n);
  return { name: m.name + (id.endsWith(":mirrored") ? " mirrored" : ""), length: m.length, loop: m.loop, keys: [...keep].sort((a, b) => a - b).map((i) => ({ t: Math.round((i / n) * m.length * 1000) / 1000, pose: P[i], ease: "linear" })) };
}
