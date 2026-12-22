// Motion library core: the reference body every ready-made move is written for.
// It stands in a T-pose, faces +Z, its left is +X, and is measured in metres (about 1.7 m tall).
// A move gives a "canonical pose": the world rotation of each humanoid bone away from that T-pose, plus the hips
// position. retarget.js turns that into a pose for any rigged character, whatever its proportions.
import { v3, quat, mat4 } from "../geom.js";

export const LEG = { thigh: 0.42, shin: 0.41, ankle: 0.08, ball: 0.13, heel: 0.05 };
export const LEG_LENGTH = LEG.thigh + LEG.shin;
export const HIP_Y = LEG_LENGTH + LEG.ankle;

// bone: [parent, offset from the parent joint, direction the bone points in the T-pose]
const arm = (s) => ({
  [side(s) + "UpperArm"]: ["chest", [0.17 * s, 0.2, 0], [s, 0, 0]],
  [side(s) + "LowerArm"]: [side(s) + "UpperArm", [0.27 * s, 0, 0], [s, 0, 0]],
  [side(s) + "Hand"]: [side(s) + "LowerArm", [0.25 * s, 0, 0], [s, 0, 0]]
});
const leg = (s) => ({
  [side(s) + "UpperLeg"]: ["hips", [0.09 * s, 0, 0], [0, -1, 0]],
  [side(s) + "LowerLeg"]: [side(s) + "UpperLeg", [0, -LEG.thigh, 0], [0, -1, 0]],
  [side(s) + "Foot"]: [side(s) + "LowerLeg", [0, -LEG.shin, 0], [0, 0, 1]]
});
function side(s) { return s > 0 ? "left" : "right"; }
export const BONES = {
  hips: [null, [0, HIP_Y, 0], [0, 1, 0]],
  spine: ["hips", [0, 0.1, 0], [0, 1, 0]],
  chest: ["spine", [0, 0.14, 0], [0, 1, 0]],
  head: ["chest", [0, 0.29, 0], [0, 1, 0]],
  ...arm(1), ...arm(-1), ...leg(1), ...leg(-1)
};
export const ROLES = Object.keys(BONES);
export const swapSide = (role) => (role.startsWith("left") ? "right" + role.slice(4) : role.startsWith("right") ? "left" + role.slice(5) : role);

const RAD = Math.PI / 180;
export const rx = (deg) => quat.axisAngle([1, 0, 0], deg * RAD);
export const ry = (deg) => quat.axisAngle([0, 1, 0], deg * RAD);
export const rz = (deg) => quat.axisAngle([0, 0, 1], deg * RAD);
export const chainQ = (...qs) => qs.reduce((a, b) => quat.mul(a, b));

// rotation whose columns are the given orthonormal axes
export function basisQuat(x, y, z) {
  const tr = x[0] + y[1] + z[2]; let q;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; q = [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]; }
  else if (x[0] > y[1] && x[0] > z[2]) { const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2; q = [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]; }
  else if (y[1] > z[2]) { const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2; q = [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]; }
  else { const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2; q = [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s]; }
  return quat.normalize(q);
}

// two-bone reach: the middle joint and the reachable end for a chain a -> mid -> end that bends toward `pole`
export function reach(a, l1, l2, target, pole) {
  const to = v3.sub(target, a), d = Math.max(Math.abs(l1 - l2) + 1e-3, Math.min((l1 + l2) * 0.9995, v3.len(to))), dir = v3.norm(to);
  const cos = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))), sin = Math.sqrt(1 - cos * cos);
  let side = v3.sub(pole, v3.scale(dir, v3.dot(pole, dir)));
  side = v3.len(side) < 1e-5 ? [0, 0, 1] : v3.norm(side);
  return { mid: v3.add(a, v3.add(v3.scale(dir, cos * l1), v3.scale(side, sin * l1))), end: v3.add(a, v3.scale(dir, d)), side };
}

// world joint matrices of the reference body for a canonical pose
export function canonFK(pose) {
  const M = {};
  for (const role of ROLES) {
    const [parent, off] = BONES[role], q = pose.q[role] || quat.id();
    M[role] = mat4.fromTR(parent ? mat4.point(M[parent], off) : v3.add(off, pose.hips), q);
  }
  return M;
}

export function blendPoses(a, b, f) {
  if (f <= 0) return a; if (f >= 1) return b;
  const q = {}; for (const r of ROLES) q[r] = quat.slerp(a.q[r], b.q[r], f);
  const mix = (x, y) => x + (y - x) * f;
  return { q, hips: v3.lerp(a.hips, b.hips, f), low: mix(a.low, b.low), curl: { left: mix(a.curl.left, b.curl.left), right: mix(a.curl.right, b.curl.right) }, point: { left: mix(a.point.left, b.point.left), right: mix(a.point.right, b.point.right) } };
}

// the same pose with left and right swapped
export function mirrorPose(p) {
  const q = {}; for (const r of ROLES) { const s = p.q[swapSide(r)]; q[r] = [s[0], -s[1], -s[2], s[3]]; }
  return { q, hips: [-p.hips[0], p.hips[1], p.hips[2]], low: p.low, curl: { left: p.curl.right, right: p.curl.left }, point: { left: p.point.right, right: p.point.left } };
}
