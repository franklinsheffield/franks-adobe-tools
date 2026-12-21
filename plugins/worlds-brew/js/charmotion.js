"use strict";
// MADE BY tools/sync-motion.mjs from apps/figure-lab/src/motion. Don't edit: change it there and run the tool.
// Rigged characters (.glb from Figure Lab, VRM, Mixamo or Unreal bone names) and the ready-made moves they can play.
//   const c = loadCharacter(glbBytes)            c.humanoid, c.count (vertices), c.clips (names of clips saved in the file)
//   c.poseAt(strips, seconds)                    { positions, normals, travel: { x, z, turn } }; same vertex order as models.js, arrays reused
//   allMoves()                                   [{ id, name, group, length, loop, speed, source, licence }]
// A strip's clip is a move id ("walk", "wave:mirrored") or "file:Take 1" for a clip saved in the character's own file.
// ---- geom.js
const { v3, quat, mat4, clamp, smooth } = (() => {
// Figure Lab: small vector / quaternion / matrix helpers (column-major 4x4 like glTF and three.js).
const v3 = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
};

const quat = {
  id: () => [0, 0, 0, 1],
  axisAngle(axis, a) { const n = v3.norm(axis), s = Math.sin(a / 2); return [n[0] * s, n[1] * s, n[2] * s, Math.cos(a / 2)]; },
  // intrinsic XYZ euler (radians), same order as three.js "XYZ"
  euler(x, y, z) {
    const c1 = Math.cos(x / 2), c2 = Math.cos(y / 2), c3 = Math.cos(z / 2), s1 = Math.sin(x / 2), s2 = Math.sin(y / 2), s3 = Math.sin(z / 2);
    return [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 + s1 * s2 * c3, c1 * c2 * c3 - s1 * s2 * s3];
  },
  mul(a, b) {
    return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
      a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  },
  conj: (q) => [-q[0], -q[1], -q[2], q[3]],
  rotate(q, v) { const p = quat.mul(quat.mul(q, [v[0], v[1], v[2], 0]), quat.conj(q)); return [p[0], p[1], p[2]]; },
  // shortest rotation taking unit-ish vector a onto b
  between(a, b) {
    a = v3.norm(a); b = v3.norm(b);
    const d = v3.dot(a, b);
    if (d < -0.999999) { let ax = v3.cross([1, 0, 0], a); if (v3.len(ax) < 1e-6) ax = v3.cross([0, 1, 0], a); return quat.axisAngle(ax, Math.PI); }
    const c = v3.cross(a, b); return quat.normalize([c[0], c[1], c[2], 1 + d]);
  },
  normalize(q) { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; },
  slerp(a, b, t) {
    let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    if (d < 0) { b = [-b[0], -b[1], -b[2], -b[3]]; d = -d; }
    if (d > 0.9995) return quat.normalize([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t]);
    const th = Math.acos(d), s = Math.sin(th), wa = Math.sin((1 - t) * th) / s, wb = Math.sin(t * th) / s;
    return [a[0] * wa + b[0] * wb, a[1] * wa + b[1] * wb, a[2] * wa + b[2] * wb, a[3] * wa + b[3] * wb];
  }
};

const mat4 = {
  id: () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  // T * R (no scale)
  fromTR(t, q) {
    const [x, y, z, w] = q, x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
    return [1 - (yy + zz), xy + wz, xz - wy, 0, xy - wz, 1 - (xx + zz), yz + wx, 0, xz + wy, yz - wx, 1 - (xx + yy), 0, t[0], t[1], t[2], 1];
  },
  mul(a, b) {
    const o = new Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
    return o;
  },
  // inverse of a rigid transform (rotation + translation)
  invRigid(m) {
    const r = [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0];
    const t = [m[12], m[13], m[14]];
    return [r[0], r[1], r[2], 0, r[4], r[5], r[6], 0, r[8], r[9], r[10], 0,
      -(r[0] * t[0] + r[4] * t[1] + r[8] * t[2]), -(r[1] * t[0] + r[5] * t[1] + r[9] * t[2]), -(r[2] * t[0] + r[6] * t[1] + r[10] * t[2]), 1];
  },
  point(m, p) { return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]]; },
  dir(m, p) { return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2], m[1] * p[0] + m[5] * p[1] + m[9] * p[2], m[2] * p[0] + m[6] * p[1] + m[10] * p[2]]; }
};

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
return { v3, quat, mat4, clamp, smooth };
})();
// ---- motion/canon.js
const { LEG, LEG_LENGTH, HIP_Y, BONES, ROLES, swapSide, rx, ry, rz, chainQ, basisQuat, reach, canonFK, blendPoses, mirrorPose } = (() => {
// Motion library core: the reference body every ready-made move is written for.
// It stands in a T-pose, faces +Z, its left is +X, and is measured in metres (about 1.7 m tall).
// A move gives a "canonical pose": the world rotation of each humanoid bone away from that T-pose, plus the hips
// position. retarget.js turns that into a pose for any rigged character, whatever its proportions.

const LEG = { thigh: 0.42, shin: 0.41, ankle: 0.08, ball: 0.13, heel: 0.05 };
const LEG_LENGTH = LEG.thigh + LEG.shin;
const HIP_Y = LEG_LENGTH + LEG.ankle;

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
const BONES = {
  hips: [null, [0, HIP_Y, 0], [0, 1, 0]],
  spine: ["hips", [0, 0.1, 0], [0, 1, 0]],
  chest: ["spine", [0, 0.14, 0], [0, 1, 0]],
  head: ["chest", [0, 0.29, 0], [0, 1, 0]],
  ...arm(1), ...arm(-1), ...leg(1), ...leg(-1)
};
const ROLES = Object.keys(BONES);
const swapSide = (role) => (role.startsWith("left") ? "right" + role.slice(4) : role.startsWith("right") ? "left" + role.slice(5) : role);

const RAD = Math.PI / 180;
const rx = (deg) => quat.axisAngle([1, 0, 0], deg * RAD);
const ry = (deg) => quat.axisAngle([0, 1, 0], deg * RAD);
const rz = (deg) => quat.axisAngle([0, 0, 1], deg * RAD);
const chainQ = (...qs) => qs.reduce((a, b) => quat.mul(a, b));

// rotation whose columns are the given orthonormal axes
function basisQuat(x, y, z) {
  const tr = x[0] + y[1] + z[2]; let q;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; q = [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]; }
  else if (x[0] > y[1] && x[0] > z[2]) { const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2; q = [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]; }
  else if (y[1] > z[2]) { const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2; q = [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]; }
  else { const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2; q = [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s]; }
  return quat.normalize(q);
}

// two-bone reach: the middle joint and the reachable end for a chain a -> mid -> end that bends toward `pole`
function reach(a, l1, l2, target, pole) {
  const to = v3.sub(target, a), d = Math.max(Math.abs(l1 - l2) + 1e-3, Math.min((l1 + l2) * 0.9995, v3.len(to))), dir = v3.norm(to);
  const cos = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))), sin = Math.sqrt(1 - cos * cos);
  let side = v3.sub(pole, v3.scale(dir, v3.dot(pole, dir)));
  side = v3.len(side) < 1e-5 ? [0, 0, 1] : v3.norm(side);
  return { mid: v3.add(a, v3.add(v3.scale(dir, cos * l1), v3.scale(side, sin * l1))), end: v3.add(a, v3.scale(dir, d)), side };
}

// world joint matrices of the reference body for a canonical pose
function canonFK(pose) {
  const M = {};
  for (const role of ROLES) {
    const [parent, off] = BONES[role], q = pose.q[role] || quat.id();
    M[role] = mat4.fromTR(parent ? mat4.point(M[parent], off) : v3.add(off, pose.hips), q);
  }
  return M;
}

function blendPoses(a, b, f) {
  if (f <= 0) return a; if (f >= 1) return b;
  const q = {}; for (const r of ROLES) q[r] = quat.slerp(a.q[r], b.q[r], f);
  const mix = (x, y) => x + (y - x) * f;
  return { q, hips: v3.lerp(a.hips, b.hips, f), low: mix(a.low, b.low), curl: { left: mix(a.curl.left, b.curl.left), right: mix(a.curl.right, b.curl.right) }, point: { left: mix(a.point.left, b.point.left), right: mix(a.point.right, b.point.right) } };
}

// the same pose with left and right swapped
function mirrorPose(p) {
  const q = {}; for (const r of ROLES) { const s = p.q[swapSide(r)]; q[r] = [s[0], -s[1], -s[2], s[3]]; }
  return { q, hips: [-p.hips[0], p.hips[1], p.hips[2]], low: p.low, curl: { left: p.curl.right, right: p.curl.left }, point: { left: p.point.right, right: p.point.left } };
}
return { LEG, LEG_LENGTH, HIP_Y, BONES, ROLES, swapSide, rx, ry, rz, chainQ, basisQuat, reach, canonFK, blendPoses, mirrorPose };
})();
// ---- motion/moves.js
const { REST, bodyPose, OUR_MOVES } = (() => {
// The ready-made moves, all written by us for this library (no recorded or third-party data in this file).
// Two kinds: gaits (walks and runs, made from foot paths so planted feet never slide) and keyed moves (gestures and
// actions, a few poses joined by smooth curves). Every move returns a canonical pose (see canon.js) for any time.

const TAU = Math.PI * 2, RAD = Math.PI / 180;
const wrap = (x) => x - Math.floor(x);

// ---------- body controls -> canonical pose ----------
// Angles are degrees. Turns are [forward tilt, turn to its left, tilt to its right].
// Arms, from hanging straight down: [swing forward, lift sideways, twist outward, elbow bend, wrist bend].
// A "reach" is a hand target measured from the chest joint in chest space, x pointing away from the body's middle:
// [out, up, forward, elbow out, elbow down, elbow back]. Feet are the ball of the foot on the floor:
// [out from the middle, height, forward, heel lift, toes out].
const REST = {
  hips: [0, 0, 0], turn: [0, 0, 0], spine: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0],
  armL: [3, 9, -18, 14, 0], armR: [3, 9, -18, 14, 0], reachL: null, reachR: null,
  footL: [0.1, 0, LEG.ball, 0, 6], footR: [0.1, 0, LEG.ball, 0, 6], curlL: 0.3, curlR: 0.3, pointL: 0, pointR: 0
};
const REACH_REST = [0.24, -0.3, 0.05, 0.3, 0, -1];

function bodyPose(c) {
  const q = {}, e = (a) => chainQ(ry(a[1]), rz(a[2]), rx(a[0]));
  q.hips = e(c.turn); q.spine = quat.mul(q.hips, e(c.spine)); q.chest = quat.mul(q.spine, e(c.chest)); q.head = quat.mul(q.chest, e(c.head));
  const pose = { q, hips: c.hips, curl: { left: c.curlL, right: c.curlR }, point: { left: c.pointL, right: c.pointR }, low: 0 };
  const hipsAt = v3.add([0, HIP_Y, 0], c.hips);
  for (const [name, s, armKey, reachKey, footKey] of [["left", 1, "armL", "reachL", "footL"], ["right", -1, "armR", "reachR", "footR"]]) {
    // arm
    if (c[reachKey]) {
      const r = c[reachKey], A = BONES[name + "UpperArm"][1], pole = [r[3] * s, -r[4], r[5]];
      const R = reach(A, 0.27, 0.25, [r[0] * s, r[1], r[2]], pole);
      const frame = (dir) => { const x = v3.scale(v3.norm(dir), s); let z = v3.scale(R.side, -1); z = v3.norm(v3.sub(z, v3.scale(x, v3.dot(z, x)))); return basisQuat(x, v3.cross(z, x), z); };
      q[name + "UpperArm"] = quat.mul(q.chest, frame(v3.sub(R.mid, A)));
      q[name + "LowerArm"] = quat.mul(q.chest, frame(v3.sub(R.end, R.mid)));
      q[name + "Hand"] = quat.mul(q[name + "LowerArm"], rz(-s * c[armKey][4]));
    } else {
      const [flex, lift, twist, bend, wrist] = c[armKey], hang = rz(-90 * s);
      const up = chainQ(q.chest, rx(-flex), rz(lift * s), ry(twist * s)), low = quat.mul(up, rx(-bend));
      q[name + "UpperArm"] = quat.mul(up, hang); q[name + "LowerArm"] = quat.mul(low, hang); q[name + "Hand"] = chainQ(low, rz(-s * wrist), hang);
    }
    // leg: the ankle follows from the ball of the foot, then the knee bends toward the toes
    const [fx, fy, fz, heel, out] = c[footKey], foot = quat.mul(ry(out * s), rx(heel));
    const pivot = heel >= 0 ? LEG.ball : -LEG.heel; // lifting the heel rolls over the ball, lifting the toes rolls over the heel
    const base = v3.add([fx * s, fy, fz], quat.rotate(ry(out * s), [0, 0, pivot - LEG.ball]));
    const ankle = v3.add(base, quat.rotate(foot, [0, LEG.ankle, -pivot]));
    const hip = v3.add(hipsAt, quat.rotate(q.hips, BONES[name + "UpperLeg"][1]));
    const toes = quat.rotate(foot, [0, 0, 1]), front = quat.rotate(q.hips, [0, 0, 1]);
    const R = reach(hip, LEG.thigh, LEG.shin, ankle, v3.add(v3.add(toes, front), [0, 0.35, 0]));
    const frame = (dir) => { const y = v3.scale(v3.norm(dir), -1), z = v3.norm(v3.sub(R.side, v3.scale(y, v3.dot(R.side, y)))); return basisQuat(v3.cross(y, z), y, z); };
    q[name + "UpperLeg"] = frame(v3.sub(R.mid, hip)); q[name + "LowerLeg"] = frame(v3.sub(R.end, R.mid)); q[name + "Foot"] = foot;
  }
  const M = canonFK(pose);
  pose.low = Math.min(M.leftFoot[13], M.rightFoot[13]) - LEG.ankle;
  return pose;
}

// ---------- gaits ----------
// speed m/s, time = seconds for two steps, duty = share of the time a foot is on the floor
function gait(g) {
  const T = g.time, travel = g.speed * T, S = travel * g.duty, dir = g.speed < 0 ? -1 : 1;
  const foot = (p) => { // p 0..1: lands at 0, leaves at duty
    p = wrap(p); const start = S / 2 + (g.reachAhead || 0);
    if (p < g.duty) {
      const k = p / g.duty, land = Math.max(0, 1 - k / 0.18), off = Math.max(0, (k - 0.62) / 0.38);
      return [0, start - S * k, (dir > 0 ? -g.toeUp * land * land : g.toeUp * land * land) + g.heelUp * off * off];
    }
    // swing: a curve that leaves and lands at floor speed, so the foot never snaps
    const k = (p - g.duty) / (1 - g.duty), v = -travel * (1 - g.duty), a = start - S, b = start, k2 = k * k, k3 = k2 * k;
    const z = (2 * k3 - 3 * k2 + 1) * a + (k3 - 2 * k2 + k) * v + (3 * k2 - 2 * k3) * b + (k3 - k2) * v;
    const lift = Math.sin(Math.PI * Math.pow(k, 0.8)); // highest a little early
    const leave = 1 - Math.min(1, k / 0.6), arrive = Math.max(0, (k - 0.6) / 0.4);
    return [g.lift * lift * lift, z, g.heelUp * leave * leave * (3 - 2 * leave) + (dir > 0 ? -g.toeUp : g.toeUp) * arrive * arrive * (3 - 2 * arrive) + (g.kick || 0) * lift];
  };
  return (t) => {
    const p = wrap(t / T), s = Math.sin(TAU * p), c = Math.cos(TAU * p), c2 = Math.cos(TAU * 2 * (p - (g.bobAt || 0)));
    const L = foot(p), R = foot(p + 0.5), sw = Math.cos(TAU * (p - (g.armLag || 0.03))); // left foot in front at p = 0
    const armOf = (k) => [g.armMid + g.armSwing * k, g.armOut, g.armTwist, g.elbow + (g.elbowSwing || 0) * k, 0];
    const wob = g.wobble || 0;
    return bodyPose({ ...REST,
      hips: [g.sway * Math.sin(TAU * (p - 0.02)), -g.drop - g.bob * c2, (g.surge || 0) * c2],
      turn: [g.lean * 0.4, -g.hipTurn * c * dir, -g.hipRoll * s + wob * Math.sin(TAU * p + 1)],
      spine: [g.lean * 0.35 + g.hunch * 0.5, g.hipTurn * c * dir, g.hipRoll * 0.7 * s],
      chest: [g.lean * 0.25 + g.hunch * 0.5 + (g.nod || 0) * c2, g.chestTurn * c * dir, g.hipRoll * 0.5 * s - wob * Math.sin(TAU * p)],
      head: [g.look - g.lean * 0.7 - g.hunch * 0.6, -g.chestTurn * 0.8 * c * dir, wob * 0.6 * Math.sin(TAU * p + 2)],
      armL: armOf(-sw * dir), armR: armOf(sw * dir),
      footL: [g.width, L[0], L[1] + LEG.ball, L[2], g.toesOut], footR: [g.width, R[0], R[1] + LEG.ball, R[2], g.toesOut],
      curlL: g.curl, curlR: g.curl, ...(g.extra ? g.extra(p) : null)
    });
  };
}
const WALK = { time: 1.06, speed: 1.3, duty: 0.62, lift: 0.07, toeUp: 20, heelUp: 42, drop: 0.045, bob: 0.018, bobAt: 0.02, sway: 0.018, lean: 3, hipTurn: 6, hipRoll: 3, chestTurn: 7, hunch: 0, look: 0,
  armSwing: 24, armMid: 3, armOut: 8, armTwist: -14, elbow: 20, elbowSwing: 9, width: 0.075, toesOut: 6, curl: 0.35 };
const RUN = { ...WALK, time: 0.72, speed: 3.4, duty: 0.36, lift: 0.2, toeUp: 8, heelUp: 55, kick: 38, drop: 0.075, bob: -0.045, bobAt: 0.17, sway: 0.008, lean: 12, hipTurn: 9, hipRoll: 4, chestTurn: 13, armSwing: 42, armMid: -2, armOut: 10, armTwist: -22, elbow: 88, elbowSwing: 16, width: 0.05, toesOut: 3, curl: 0.75, reachAhead: -0.06 };

// ---------- keyed moves ----------
const flat = ["hips", "turn", "spine", "chest", "head", "armL", "armR", "reachL", "reachR", "footL", "footR", "curlL", "curlR", "pointL", "pointR"];
// smooth curve through the keys that never overshoots them (monotone cubic)
function curve(ts, vs, t, loop, len) {
  const n = ts.length; if (n === 1) return vs[0];
  if (loop) t = ((t % len) + len) % len; else t = Math.max(ts[0], Math.min(ts[n - 1], t));
  let i = 0; while (i < n - 2 && ts[i + 1] <= t) i++;
  const slope = (k) => (vs[k + 1] - vs[k]) / (ts[k + 1] - ts[k]);
  const tan = (k) => {
    let a, b; if (k > 0) a = slope(k - 1); else if (loop) a = slope(n - 2); else return 0;
    if (k < n - 1) b = slope(k); else if (loop) b = slope(0); else return 0;
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const h = ts[i + 1] - ts[i], u = (t - ts[i]) / h, u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * vs[i] + (u3 - 2 * u2 + u) * h * tan(i) + (3 * u2 - 2 * u3) * vs[i + 1] + (u3 - u2) * h * tan(i + 1);
}
// keys: [[seconds, controls that change], ...]. A control keeps its last value until a key changes it.
function keyed(len, loop, keys, opt = {}) {
  let cur = { ...REST, ...opt.base }; const rows = keys.map(([t, c]) => { cur = { ...cur, ...c }; return [t, cur]; });
  if (loop && rows[rows.length - 1][0] < len) rows.push([len, rows[0][1]]);
  for (const r of ["reachL", "reachR"]) if (rows.some(([, c]) => c[r])) for (const row of rows) if (!row[1][r]) row[1] = { ...row[1], [r]: REACH_REST };
  const ts = rows.map((r) => r[0]), breaths = opt.breaths === undefined ? Math.max(1, Math.round(len / 3)) : opt.breaths;
  return (t) => {
    const c = {};
    for (const k of flat) { const v0 = rows[0][1][k]; c[k] = v0 === null ? null : Array.isArray(v0) ? v0.map((_, i) => curve(ts, rows.map((r) => r[1][k][i]), t, loop, len)) : curve(ts, rows.map((r) => r[1][k]), t, loop, len); }
    if (breaths) { const b = Math.sin((TAU * breaths * t) / len); c.chest = [c.chest[0] - 0.9 * b, c.chest[1], c.chest[2]]; c.head = [c.head[0] + 0.7 * b, c.head[1], c.head[2]]; c.hips = [c.hips[0], c.hips[1] - 0.002 * (1 + b), c.hips[2]]; }
    if (opt.also) opt.also(c, t);
    return bodyPose(c);
  };
}
const sin = (t, len, n, phase = 0) => Math.sin(TAU * ((n * t) / len + phase));

const list = [];
const add = (id, name, group, length, loop, fn, extra = {}) => list.push({ id, name, group, length, loop, speed: 0, fn, source: "Figure Lab", licence: "ours", ...extra });
const addGait = (id, name, group, g, extra) => add(id, name, group, g.time, true, gait(g), { speed: g.speed, duty: g.duty, ...extra });

// walks
addGait("walk", "Walk", "Walk", WALK);
addGait("stroll", "Stroll", "Walk", { ...WALK, time: 1.3, speed: 0.85, duty: 0.65, lift: 0.05, toeUp: 13, heelUp: 32, drop: 0.028, lean: 1, armSwing: 14, sway: 0.024, hipRoll: 4, chestTurn: 5 });
addGait("brisk", "Brisk walk", "Walk", { ...WALK, time: 0.88, speed: 1.85, duty: 0.57, lift: 0.09, toeUp: 24, heelUp: 48, drop: 0.07, lean: 6, armSwing: 34, elbow: 45, chestTurn: 10, hipTurn: 9 });
addGait("strut", "Strut", "Walk", { ...WALK, time: 1.12, speed: 1.25, hipRoll: 7, hipTurn: 10, sway: 0.035, width: 0.03, lean: -5, hunch: -6, look: -2, chestTurn: 11, armSwing: 30, armOut: 14, elbow: 28, bob: 0.024 });
addGait("march", "March", "Walk", { ...WALK, time: 1.05, speed: 1.15, duty: 0.56, lift: 0.3, toeUp: 6, heelUp: 25, drop: 0.035, lean: -2, hunch: -4, armSwing: 46, elbow: 12, elbowSwing: 0, hipTurn: 3, chestTurn: 3, sway: 0.01, curl: 0.9 });
addGait("sneak", "Sneak", "Walk", { ...WALK, time: 1.7, speed: 0.6, duty: 0.66, lift: 0.17, toeUp: -14, heelUp: 34, drop: 0.17, bob: 0.02, lean: 20, hunch: 14, look: 4, armSwing: 14, armMid: 34, armOut: 16, elbow: 78, sway: 0.03, chestTurn: 8, curl: 0.45 });
addGait("tired", "Tired walk", "Walk", { ...WALK, time: 1.5, speed: 0.7, duty: 0.68, lift: 0.035, toeUp: 7, heelUp: 24, drop: 0.06, lean: 8, hunch: 22, look: 16, armSwing: 9, armMid: 10, elbow: 10, sway: 0.035, hipRoll: 5, nod: 3 });
addGait("tiptoe", "Tiptoe", "Walk", { ...WALK, time: 0.9, speed: 0.7, duty: 0.6, lift: 0.12, toeUp: -34, heelUp: 52, drop: 0.02, bob: 0.012, lean: 6, armSwing: 6, armMid: 24, armOut: 24, elbow: 88, width: 0.04, curl: 0.5 });
addGait("zombie", "Zombie walk", "Walk", { ...WALK, time: 1.8, speed: 0.55, duty: 0.7, lift: 0.03, toeUp: 0, heelUp: 18, drop: 0.05, lean: 6, hunch: 8, look: -6, armSwing: 4, armMid: 78, armOut: 4, armTwist: -8, elbow: 16, elbowSwing: 4, sway: 0.05, hipRoll: 7, wobble: 6, curl: 0.5 });
addGait("walk-back", "Walk backward", "Walk", { ...WALK, time: 1.15, speed: -0.85, toeUp: 24, heelUp: 14, lean: -1, armSwing: 14, lift: 0.06 });
addGait("robot", "Robot walk", "Walk", { ...WALK, time: 1.4, speed: 0.75, lift: 0.1, toeUp: 0, heelUp: 8, drop: 0.05, lean: 0, hipTurn: 0, hipRoll: 0, sway: 0.03, chestTurn: 14, armSwing: 26, armMid: 0, armOut: 10, elbow: 90, elbowSwing: 0, armTwist: 0, curl: 0.1 });
// runs
addGait("jog", "Jog", "Run", { ...RUN, time: 0.78, speed: 2.4, duty: 0.42, lift: 0.13, heelUp: 48, kick: 24, bob: -0.035, lean: 7, armSwing: 28, chestTurn: 10, drop: 0.065 });
addGait("run", "Run", "Run", RUN);
addGait("sprint", "Sprint", "Run", { ...RUN, time: 0.56, speed: 5.6, duty: 0.27, lift: 0.27, heelUp: 60, kick: 45, bob: -0.04, lean: 20, armSwing: 62, elbow: 92, elbowSwing: 22, chestTurn: 16, drop: 0.09, curl: 0.4 });
addGait("skip", "Skip", "Run", { ...RUN, time: 0.95, speed: 1.8, duty: 0.4, lift: 0.26, heelUp: 45, kick: 6, bob: -0.075, lean: 1, hunch: -4, armSwing: 52, elbow: 30, armOut: 20, look: -4, drop: 0.05, curl: 0.2 });
addGait("panic", "Panic run", "Run", { ...RUN, time: 0.55, speed: 3.6, lean: 4, hunch: -8, look: -8, armSwing: 14, armMid: 160, armOut: 22, elbow: 30, elbowSwing: 18, wobble: 6, curl: 0.05 });

// standing
add("idle", "Idle", "Stand", 6, true, keyed(6, true, [[0, {}], [2.6, { hips: [0.014, -0.004, 0], turn: [0, 0, -1.2], spine: [0, 0, 1.4], head: [0, 5, -1] }], [4.4, { hips: [-0.01, -0.003, 0], turn: [0, 0, 1], spine: [0, 0, -1.2], head: [1, -4, 1] }]], { breaths: 2 }));
add("look-around", "Look around", "Stand", 5, true, keyed(5, true, [[0, {}], [0.8, { head: [0, 46, 0], chest: [0, 14, 0], spine: [0, 6, 0] }], [1.8, { head: [-4, 50, 2] }], [2.7, { head: [2, -46, 0], chest: [0, -14, 0], spine: [0, -6, 0] }], [3.8, { head: [-4, -50, -2] }]]));
add("hero", "Hero stance", "Stand", 4, true, keyed(4, true, [[0, {}]], { breaths: 1, base: { chest: [-6, 0, 0], head: [2, 8, 0], footL: [0.19, 0, 0.13, 0, 14], footR: [0.19, 0, 0.13, 0, 14], hips: [0, -0.02, 0], reachL: [0.21, -0.2, 0.05, 1, 0, -0.5], reachR: [0.21, -0.2, 0.05, 1, 0, -0.5], curlL: 0.8, curlR: 0.8 } }));
add("arms-crossed", "Arms crossed", "Stand", 4, true, keyed(4, true, [[0, {}], [2, { head: [2, 6, 2], hips: [0.012, -0.004, 0] }]], { breaths: 1, base: { chest: [-3, 0, 0], head: [2, -4, 0], footL: [0.13, 0, 0.13, 0, 10], footR: [0.13, 0, 0.13, 0, 10], reachL: [-0.1, 0.05, 0.2, 1, 0.9, 0.2], reachR: [-0.1, 0.0, 0.25, 1, 0.9, 0.2], curlL: 0.35, curlR: 0.35 } }));
add("think", "Think", "Stand", 5, true, keyed(5, true, [[0, {}], [1.6, { head: [-9, 14, 7] }], [3.4, { head: [6, -8, 5] }]], { base: { reachR: [0.02, 0.28, 0.17, 0.7, 1, 0.1], reachL: [-0.1, 0.02, 0.19, 0.8, 1, 0], head: [4, 6, 5], curlR: 0.7, hips: [-0.02, -0.006, 0], turn: [0, 0, 2], spine: [0, 0, -2], footL: [0.15, 0, 0.17, 0, 16] } }));
add("cold", "Shiver", "Stand", 2, true, keyed(2, true, [[0, {}]], { breaths: 1, base: { spine: [10, 0, 0], chest: [10, 0, 0], head: [2, 0, 0], hips: [0, -0.05, -0.02], reachL: [-0.11, 0.08, 0.16, 0.7, 1, 0.2], reachR: [-0.11, 0.03, 0.2, 0.7, 1, 0.2], footL: [0.05, 0, 0.13, 0, -4], footR: [0.05, 0, 0.13, 0, -4] }, also: (c, t) => { c.chest = [c.chest[0], c.chest[1] + 1.6 * sin(t, 2, 16), c.chest[2]]; c.head = [c.head[0], c.head[1] - 1.5 * sin(t, 2, 16, 0.2), c.head[2] + sin(t, 2, 14)]; } }));

// gestures
const waveUp = { armR: [12, 92, 88, 78, 0], curlR: 0.05 };
add("wave", "Wave", "Gesture", 2.8, false, keyed(2.8, false, [[0, {}], [0.5, { ...waveUp, head: [-2, -6, 4], chest: [0, -3, -2] }], [0.8, { armR: [12, 92, 88, 50, 12] }], [1.1, { armR: [12, 92, 88, 96, -10] }], [1.4, { armR: [12, 92, 88, 50, 12] }], [1.7, { armR: [12, 92, 88, 96, -10] }], [2, { armR: [12, 88, 86, 60, 8] }], [2.8, { ...{ armR: REST.armR, head: [0, 0, 0], chest: [0, 0, 0], curlR: 0.3 } }]]));
add("wave-loop", "Keep waving", "Gesture", 0.9, true, keyed(0.9, true, [[0, { armR: [12, 92, 88, 96, -10] }], [0.45, { armR: [12, 92, 88, 50, 12] }]], { breaths: 0, base: { head: [-2, -6, 4], chest: [0, -3, -2], curlR: 0.05 } }));
add("big-wave", "Big wave", "Gesture", 1.2, true, keyed(1.2, true, [[0, { armR: [0, 150, 90, 12, 0], armL: [0, 150, 90, 12, 0], spine: [0, 0, 0] }], [0.3, { armR: [0, 122, 90, 20, 0], armL: [0, 172, 90, 8, 0], spine: [0, 0, -5] }], [0.6, { armR: [0, 150, 90, 12, 0], armL: [0, 150, 90, 12, 0], spine: [0, 0, 0] }], [0.9, { armR: [0, 172, 90, 8, 0], armL: [0, 122, 90, 20, 0], spine: [0, 0, 5] }]], { breaths: 0, base: { curlL: 0.05, curlR: 0.05, head: [-6, 0, 0] } }));
add("nod", "Nod yes", "Gesture", 1.6, false, keyed(1.6, false, [[0, {}], [0.28, { head: [17, 0, 0], chest: [2, 0, 0] }], [0.54, { head: [-5, 0, 0] }], [0.82, { head: [15, 0, 0] }], [1.08, { head: [-2, 0, 0], chest: [0, 0, 0] }], [1.6, { head: [0, 0, 0] }]]));
add("shake-head", "Shake head no", "Gesture", 1.8, false, keyed(1.8, false, [[0, {}], [0.3, { head: [3, 28, 0] }], [0.62, { head: [3, -28, 0] }], [0.94, { head: [3, 24, 0] }], [1.26, { head: [2, -16, 0] }], [1.8, { head: [0, 0, 0] }]]));
add("point", "Point ahead", "Gesture", 2.2, false, keyed(2.2, false, [[0, {}], [0.32, { armR: [30, 14, -20, 95, 0], curlR: 0.9, pointR: 1, chest: [0, -8, 0] }], [0.62, { armR: [88, 3, -6, 4, 0], chest: [4, 14, 0], head: [0, -12, 0], hips: [0, -0.01, 0.025] }], [1.5, { armR: [86, 4, -6, 6, 0] }], [2.2, { armR: REST.armR, curlR: 0.3, pointR: 0, chest: [0, 0, 0], head: [0, 0, 0], hips: [0, 0, 0] }]]));
add("beckon", "Come here", "Gesture", 2.4, false, keyed(2.4, false, [[0, {}], [0.5, { armR: [62, 10, 6, 34, 0], curlR: 0.1, head: [0, -4, 3] }], [0.85, { armR: [54, 10, 6, 112, -20], curlR: 0.6 }], [1.2, { armR: [62, 10, 6, 40, 0], curlR: 0.1 }], [1.55, { armR: [54, 10, 6, 112, -20], curlR: 0.6 }], [2.4, { armR: REST.armR, curlR: 0.3, head: [0, 0, 0] }]]));
add("stop", "Stop", "Gesture", 2, false, keyed(2, false, [[0, {}], [0.3, { armR: [48, 10, 0, 100, 0], curlR: 0 }], [0.52, { armR: [84, 4, 0, 6, -78], chest: [3, 10, 0], head: [-3, -8, 0], footR: [0.1, 0, 0.13, 0, 6], hips: [0, -0.012, 0.02] }], [1.4, { armR: [83, 5, 0, 8, -76] }], [2, { armR: REST.armR, curlR: 0.3, chest: [0, 0, 0], head: [0, 0, 0], hips: [0, 0, 0] }]]));
add("shrug", "Shrug", "Gesture", 1.9, false, keyed(1.9, false, [[0, {}], [0.45, { armL: [22, 30, 52, 96, -30], armR: [22, 30, 52, 96, -30], head: [2, 0, 13], chest: [-4, 0, 0], curlL: 0.05, curlR: 0.05 }], [1.1, { armL: [20, 32, 54, 92, -34], armR: [20, 32, 54, 92, -34], head: [0, 4, 15] }], [1.9, { armL: REST.armL, armR: REST.armR, head: [0, 0, 0], chest: [0, 0, 0], curlL: 0.3, curlR: 0.3 }]]));
const clapIn = { reachL: [0.012, 0.03, 0.31, 1, 1, -0.2], reachR: [0.012, 0.03, 0.31, 1, 1, -0.2] }, clapOut = { reachL: [0.17, 0.05, 0.29, 1, 1, -0.2], reachR: [0.17, 0.05, 0.29, 1, 1, -0.2] };
add("clap", "Clap", "Gesture", 0.5, true, keyed(0.5, true, [[0, clapOut], [0.22, clapIn], [0.28, clapIn]], { breaths: 0, base: { curlL: 0.05, curlR: 0.05, head: [-3, 0, 0], chest: [-2, 0, 0] } }));
add("cheer", "Cheer", "Gesture", 1.2, true, keyed(1.2, true, [[0, { hips: [0, -0.09, 0], armL: [22, 118, 80, 96, 0], armR: [22, 118, 80, 96, 0], chest: [4, 0, 0] }], [0.36, { hips: [0, 0.03, 0], armL: [4, 158, 84, 10, 0], armR: [4, 158, 84, 10, 0], chest: [-9, 0, 0], footL: [0.13, 0.03, 0.13, 32, 8], footR: [0.13, 0.03, 0.13, 32, 8] }], [0.62, { hips: [0, 0.0, 0], footL: [0.13, 0, 0.13, 10, 8], footR: [0.13, 0, 0.13, 10, 8] }]], { breaths: 0, base: { curlL: 1, curlR: 1, head: [-9, 0, 0], footL: [0.13, 0, 0.13, 0, 8], footR: [0.13, 0, 0.13, 0, 8] } }));
add("salute", "Salute", "Gesture", 2.4, false, keyed(2.4, false, [[0, {}], [0.24, { reachR: [0.27, 0.1, 0.3, 1, 0.6, -0.2] }], [0.5, { reachR: [0.13, 0.42, 0.12, 1, 0.25, 0.1], chest: [-5, 0, 0], head: [-2, 0, 0], curlR: 0 }], [1.6, {}], [1.85, { reachR: [0.29, 0.08, 0.28, 1, 0.6, -0.2] }], [2.15, { reachR: [0.27, -0.24, 0.1, 0.5, 0.2, -1], chest: [-3, 0, 0] }], [2.4, { reachR: REACH_REST, chest: [0, 0, 0], head: [0, 0, 0], curlR: 0.3 }]], { base: { footL: [0.045, 0, 0.13, 0, 14], footR: [0.045, 0, 0.13, 0, 14] } }));
add("bow", "Bow", "Gesture", 2.8, false, keyed(2.8, false, [[0, {}], [0.9, { hips: [0, -0.02, -0.09], turn: [30, 0, 0], spine: [20, 0, 0], chest: [12, 0, 0], head: [14, 0, 0], armL: [38, 6, -14, 10, 0], armR: [38, 6, -14, 10, 0] }], [1.6, {}], [2.8, { hips: [0, 0, 0], turn: [0, 0, 0], spine: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0], armL: REST.armL, armR: REST.armR }]]));
add("grand-bow", "Stage bow", "Gesture", 3.2, false, keyed(3.2, false, [[0, {}], [0.6, { armR: [30, 112, 60, 24, 0], armL: [-6, 40, 20, 20, 0], chest: [-6, 0, 0], head: [-6, 0, 0], curlR: 0.05, footR: [0.1, 0, 0.0, 8, 14] }], [1.4, { hips: [0, -0.08, -0.1], turn: [28, 0, 0], spine: [20, 0, 0], chest: [12, 0, 0], head: [16, 0, 0], armR: [62, -10, -58, 88, 0], armL: [-34, 56, 20, 10, 0], footR: [0.1, 0, -0.1, 22, 14] }], [2.1, {}], [3.2, { hips: [0, 0, 0], turn: [0, 0, 0], spine: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0], armR: REST.armR, armL: REST.armL, footR: REST.footR, curlR: 0.3 }]]));
add("facepalm", "Facepalm", "Gesture", 2.8, false, keyed(2.8, false, [[0, {}], [0.55, { reachR: [0.0, 0.46, 0.17, 0.9, 0.8, 0.1], head: [22, -4, 0], chest: [9, 0, 0], curlR: 0.15 }], [1.1, { head: [24, 6, 0] }], [1.5, { head: [24, -8, 0] }], [1.9, { head: [23, 4, 0] }], [2.8, { reachR: REACH_REST, head: [0, 0, 0], chest: [0, 0, 0], curlR: 0.3 }]]));
add("laugh", "Laugh", "Gesture", 2.4, true, keyed(2.4, true, [[0, { chest: [4, 0, 0], head: [-6, 0, 3] }], [1.2, { chest: [14, 0, 0], head: [4, 0, -3], spine: [6, 0, 0] }]], { breaths: 0, base: { reachL: [0.02, -0.12, 0.2, 1, 0.6, -0.3], reachR: [0.02, -0.17, 0.2, 1, 0.6, -0.3], hips: [0, -0.02, 0] }, also: (c, t) => { const b = Math.abs(sin(t, 2.4, 5)); c.chest = [c.chest[0] - 5 * b, c.chest[1], c.chest[2]]; c.head = [c.head[0] - 5 * b, c.head[1], c.head[2]]; } }));
add("talk", "Talk", "Gesture", 5, true, keyed(5, true, [[0, { armR: [34, 12, 16, 82, -10], armL: [24, 12, 8, 70, 0] }], [0.7, { armR: [44, 22, 38, 62, -24], head: [3, -5, 2] }], [1.4, { armR: [32, 8, 4, 92, 0], head: [6, 0, 0], chest: [2, -3, 0] }], [2.1, { armL: [46, 24, 40, 58, -24], armR: [30, 10, 6, 80, 0], head: [0, 7, -2], chest: [0, 5, 0] }], [2.9, { armL: [40, 14, 12, 84, -8], armR: [42, 16, 14, 82, -8], head: [7, 3, 0] }], [3.7, { armL: [30, 32, 50, 64, -30], armR: [30, 32, 50, 64, -30], head: [-3, 0, 4], chest: [-2, 0, 0] }]], { base: { curlL: 0.2, curlR: 0.2 } }));
add("listen", "Listen", "Gesture", 4, true, keyed(4, true, [[0, {}], [0.9, { head: [9, 7, 7] }], [1.3, { head: [2, 7, 7] }], [1.7, { head: [8, 7, 7] }], [2.4, { head: [2, 6, 7] }]], { base: { chest: [5, 3, 0], head: [3, 7, 7], hips: [0.015, -0.005, 0] } }));
add("cast", "Cast spell", "Gesture", 2.4, false, keyed(2.4, false, [[0, {}], [0.7, { armL: [34, 24, -8, 112, 0], armR: [34, 24, -8, 112, 0], chest: [10, 0, 0], spine: [6, 0, 0], head: [6, 0, 0], hips: [0, -0.1, -0.03], curlL: 0.7, curlR: 0.7 }], [0.98, { armL: [98, 20, 6, 8, -40], armR: [98, 20, 6, 8, -40], chest: [-8, 0, 0], spine: [4, 0, 0], head: [-6, 0, 0], hips: [0, -0.05, 0.07], curlL: 0, curlR: 0 }], [1.7, { armL: [102, 26, 10, 12, -40], armR: [102, 26, 10, 12, -40] }], [2.4, { armL: REST.armL, armR: REST.armR, chest: [0, 0, 0], spine: [0, 0, 0], head: [0, 0, 0], hips: [0, 0, 0], curlL: 0.3, curlR: 0.3 }]], { base: { footL: [0.12, 0, 0.25, 0, 6], footR: [0.12, 0, 0.0, 0, 20] } }));

// actions
const both = (v) => ({ footL: v, footR: v });
add("jump", "Jump", "Action", 1.5, false, keyed(1.5, false, [[0, {}], [0.36, { hips: [0, -0.24, -0.05], turn: [16, 0, 0], spine: [12, 0, 0], head: [-14, 0, 0], armL: [-48, 14, 0, 14, 0], armR: [-48, 14, 0, 14, 0] }], [0.52, { hips: [0, 0.05, 0], turn: [0, 0, 0], spine: [-3, 0, 0], head: [-6, 0, 0], armL: [84, 16, 0, 22, 0], armR: [84, 16, 0, 22, 0], ...both([0.1, 0.0, 0.13, 46, 6]) }], [0.76, { hips: [0, 0.4, 0], armL: [142, 24, 0, 22, 0], armR: [142, 24, 0, 22, 0], ...both([0.11, 0.37, 0.1, 42, 6]) }], [0.98, { hips: [0, 0.03, 0], armL: [84, 46, 0, 24, 0], armR: [84, 46, 0, 24, 0], ...both([0.12, 0.0, 0.14, 22, 6]) }], [1.12, { hips: [0, -0.2, -0.03], turn: [12, 0, 0], spine: [10, 0, 0], armL: [36, 34, 0, 34, 0], armR: [36, 34, 0, 34, 0], ...both([0.12, 0, 0.13, 0, 6]) }], [1.5, { hips: [0, 0, 0], turn: [0, 0, 0], spine: [0, 0, 0], head: [0, 0, 0], armL: REST.armL, armR: REST.armR, ...both(REST.footL) }]], { breaths: 0 }));
add("star-jump", "Star jumps", "Action", 0.9, true, keyed(0.9, true, [[0, { hips: [0, -0.06, 0], ...both([0.07, 0, 0.13, 0, 6]) }], [0.2, { hips: [0, 0.07, 0], armL: [0, 86, 60, 10, 0], armR: [0, 86, 60, 10, 0], ...both([0.18, 0.07, 0.13, 25, 8]) }], [0.42, { hips: [0, -0.1, 0], armL: [0, 160, 88, 12, 0], armR: [0, 160, 88, 12, 0], ...both([0.32, 0, 0.13, 0, 12]) }], [0.52, {}], [0.7, { hips: [0, 0.05, 0], armL: [0, 86, 60, 10, 0], armR: [0, 86, 60, 10, 0], ...both([0.18, 0.07, 0.13, 25, 8]) }]], { breaths: 0 }));
const sat = { hips: [0, -0.43, -0.32], spine: [2, 0, 0], armL: [38, 8, -10, 42, 0], armR: [38, 8, -10, 42, 0] };
add("sit-down", "Sit down", "Action", 1.7, false, keyed(1.7, false, [[0, {}], [0.7, { hips: [0, -0.2, -0.17], turn: [32, 0, 0], spine: [12, 0, 0], head: [-16, 0, 0], armL: [34, 12, 0, 20, 0], armR: [34, 12, 0, 20, 0] }], [1.25, { ...sat, turn: [10, 0, 0], head: [-4, 0, 0] }], [1.7, { turn: [0, 0, 0], head: [0, 0, 0] }]], { breaths: 0 }), { seat: true });
add("sit", "Sitting", "Action", 4, true, keyed(4, true, [[0, {}], [2, { head: [0, 8, 1] }]], { base: sat }), { seat: true });
add("stand-up", "Stand up", "Action", 1.6, false, keyed(1.6, false, [[0, sat], [0.45, { turn: [34, 0, 0], spine: [12, 0, 0], head: [-18, 0, 0], armL: [44, 10, 0, 30, 0], armR: [44, 10, 0, 30, 0] }], [0.9, { hips: [0, -0.2, -0.13], turn: [28, 0, 0] }], [1.6, { hips: [0, 0, 0], turn: [0, 0, 0], spine: [0, 0, 0], head: [0, 0, 0], armL: REST.armL, armR: REST.armR }]], { breaths: 0 }), { seat: true });
add("pick-up", "Pick up", "Action", 2.6, false, keyed(2.6, false, [[0, {}], [0.9, { hips: [0, -0.42, -0.14], turn: [34, 0, 0], spine: [16, 0, 0], chest: [8, 0, 0], head: [-10, 0, 0], armL: [68, 8, -8, 14, 0], armR: [68, 8, -8, 14, 0], curlL: 0.05, curlR: 0.05, footL: [0.16, 0, 0.13, 8, 14], footR: [0.16, 0, 0.13, 8, 14] }], [1.2, { curlL: 0.7, curlR: 0.7 }], [2, { hips: [0, -0.01, -0.02], turn: [-2, 0, 0], spine: [-3, 0, 0], chest: [0, 0, 0], head: [8, 0, 0], armL: [34, 10, -10, 84, 0], armR: [34, 10, -10, 84, 0], footL: [0.16, 0, 0.13, 0, 14], footR: [0.16, 0, 0.13, 0, 14] }], [2.6, { head: [0, 0, 0] }]], { breaths: 0, base: { footL: [0.16, 0, 0.13, 0, 14], footR: [0.16, 0, 0.13, 0, 14] } }));
const guard = { footL: [0.12, 0, 0.27, 0, -8], footR: [0.13, 0, -0.06, 16, 34], hips: [0, -0.07, 0], turn: [4, -24, 0], chest: [4, -6, 0], head: [2, 26, 0], reachL: [0.09, 0.22, 0.3, 0.5, 1, 0], reachR: [0.08, 0.2, 0.17, 0.6, 1, 0], curlL: 1, curlR: 1 };
add("fight-idle", "Fighting stance", "Action", 1.1, true, keyed(1.1, true, [[0, { hips: [0, -0.06, 0.01] }], [0.55, { hips: [0, -0.095, -0.01], reachL: [0.09, 0.2, 0.31, 0.5, 1, 0], reachR: [0.08, 0.18, 0.18, 0.6, 1, 0] }]], { base: guard, breaths: 0 }));
add("punch", "Punch", "Action", 0.9, false, keyed(0.9, false, [[0, {}], [0.16, { hips: [0, -0.09, -0.04], turn: [2, -38, 0], chest: [2, -14, 0], head: [2, 46, 0], reachR: [0.2, 0.02, 0.12, 0.7, 0.6, -0.6] }], [0.3, { hips: [0, -0.08, 0.1], turn: [8, 24, 0], chest: [4, 22, 0], head: [0, -40, 0], reachR: [0.05, 0.2, 0.55, 1, 0.5, 0], reachL: [0.09, 0.22, 0.17, 0.6, 1, 0], footR: [0.13, 0, -0.06, 38, 10] }], [0.42, {}], [0.9, guard]], { base: guard, breaths: 0 }));
add("kick", "Kick", "Action", 1.2, false, keyed(1.2, false, [[0, {}], [0.3, { footR: [0.1, 0.52, 0.26, 20, 6], hips: [0.06, -0.03, 0], turn: [-6, 0, 0], armL: [44, 20, -20, 70, 0], armR: [10, 34, 0, 60, 0] }], [0.48, { footR: [0.08, 0.74, 1.0, -10, 4], turn: [-24, 8, 0], spine: [6, 0, 0], head: [12, -6, 0], armR: [-24, 40, 0, 40, 0] }], [0.58, {}], [0.82, { footR: [0.1, 0.42, 0.22, 20, 6], turn: [-4, 0, 0], spine: [0, 0, 0], head: [0, 0, 0] }], [1.2, { footR: REST.footR, hips: [0, 0, 0], turn: [0, 0, 0], armL: REST.armL, armR: REST.armR }]], { breaths: 0 }));
add("throw", "Throw", "Action", 1.5, false, keyed(1.5, false, [[0, { curlR: 0.7 }], [0.5, { hips: [-0.02, -0.05, -0.08], turn: [-6, -34, 0], chest: [-8, -18, 0], head: [2, 44, 0], armR: [-10, 92, 74, 96, 0], armL: [70, 24, 0, 20, 0], footL: [0.1, 0.1, 0.3, 0, 0] }], [0.68, { hips: [0, -0.07, 0.05], turn: [6, 0, 0], footL: [0.1, 0, 0.42, 0, 0], armR: [40, 100, 60, 90, 0] }], [0.84, { hips: [0, -0.09, 0.14], turn: [14, 26, 0], chest: [14, 18, 0], head: [-8, -36, 0], armR: [100, 14, 0, 8, 20], armL: [-10, 30, 0, 40, 0], curlR: 0.05, footR: [0.12, 0, -0.02, 34, 10] }], [1.05, { armR: [44, -8, 0, 14, 10], chest: [20, 24, 0] }], [1.5, { ...REST, reachL: null, reachR: null }]], { breaths: 0 }));
add("push", "Push", "Action", 1.6, true, keyed(1.6, true, [[0, { hips: [0, -0.13, 0.05] }], [0.8, { hips: [0, -0.15, 0.09], chest: [6, 3, 0], head: [6, 0, 0] }]], { breaths: 0, base: { turn: [24, 0, 0], spine: [6, 0, 0], head: [-6, 0, 0], armL: [96, 12, 0, 26, -62], armR: [96, 12, 0, 26, -62], curlL: 0, curlR: 0, footL: [0.1, 0, 0.25, 0, 4], footR: [0.11, 0, -0.34, 30, 8] } }));
add("dodge", "Dodge", "Action", 1, false, keyed(1, false, [[0, guard], [0.26, { hips: [0.16, -0.24, -0.04], turn: [10, -24, -18], spine: [10, 0, -12], head: [0, 26, 14] }], [0.44, {}], [1, guard]], { base: guard, breaths: 0 }));

// dances
add("dance-groove", "Groove", "Dance", 2, true, keyed(2, true, [[0, {}], [0.5, { hips: [0.07, -0.07, 0], turn: [0, 8, -5], spine: [0, 0, 6], armL: [42, 18, 0, 92, 0], armR: [8, 24, 0, 74, 0], footR: [0.13, 0, 0.13, 28, 10] }], [1, { hips: [0, -0.02, 0], turn: [0, 0, 0], spine: [0, 0, 0], footR: [0.13, 0, 0.13, 0, 10] }], [1.5, { hips: [-0.07, -0.07, 0], turn: [0, -8, 5], spine: [0, 0, -6], armR: [42, 18, 0, 92, 0], armL: [8, 24, 0, 74, 0], footL: [0.13, 0, 0.13, 28, 10] }]], { breaths: 0, base: { hips: [0, -0.02, 0], armL: [26, 20, 0, 84, 0], armR: [26, 20, 0, 84, 0], footL: [0.13, 0, 0.13, 0, 10], footR: [0.13, 0, 0.13, 0, 10], curlL: 0.8, curlR: 0.8 }, also: (c, t) => { c.head = [c.head[0] + 6 * sin(t, 2, 4), c.head[1], c.head[2]]; } }));
const dl = { armR: [6, 146, 88, 8, 0], pointR: 1, curlR: 0.95, armL: [16, 24, 0, 60, 0], hips: [-0.07, -0.03, 0], turn: [0, 0, 6], spine: [0, 6, -4], head: [-6, -24, 0] };
add("dance-disco", "Disco", "Dance", 1.6, true, keyed(1.6, true, [[0, dl], [0.4, { armR: [54, -14, -30, 26, 0], hips: [0.07, -0.05, 0], turn: [0, 0, -6], spine: [6, 16, 4], head: [10, 10, 0], footR: [0.17, 0, 0.13, 26, 10] }], [0.8, { ...dl, footR: [0.17, 0, 0.13, 0, 10] }], [1.2, { armR: [54, -14, -30, 26, 0], hips: [0.07, -0.05, 0], turn: [0, 0, -6], spine: [6, 16, 4], head: [10, 10, 0], footR: [0.17, 0, 0.13, 26, 10] }]], { breaths: 0, base: { footL: [0.17, 0, 0.13, 0, 10], footR: [0.17, 0, 0.13, 0, 10] } }));
add("dance-bounce", "Party bounce", "Dance", 1, true, keyed(1, true, [[0, { hips: [0, -0.1, 0] }], [0.25, { hips: [0, 0, 0], armL: [20, 142, 84, 40, 0], armR: [20, 142, 84, 40, 0] }], [0.5, { hips: [0, -0.1, 0], armL: [30, 112, 80, 74, 0], armR: [30, 112, 80, 74, 0] }], [0.75, { hips: [0, 0, 0], armL: [20, 142, 84, 40, 0], armR: [20, 142, 84, 40, 0] }]], { breaths: 0, base: { armL: [30, 112, 80, 74, 0], armR: [30, 112, 80, 74, 0], footL: [0.15, 0, 0.13, 0, 10], footR: [0.15, 0, 0.13, 0, 10], curlL: 0.1, curlR: 0.1 }, also: (c, t) => { c.spine = [c.spine[0], c.spine[1], 7 * sin(t, 1, 1)]; c.head = [-5, 0, -6 * sin(t, 1, 1)]; } }));

const OUR_MOVES = list;
return { REST, bodyPose, OUR_MOVES };
})();
// ---- motion/library.js
const { GROUPS, allMoves, getMove, addMoves, framesMove, moveTime, poseOf, poseStrips } = (() => {
// The motion library's front door: list the moves, get a canonical pose at a time, and join moves into one track.

const byId = new Map(OUR_MOVES.map((m) => [m.id, m]));
const GROUPS = ["Walk", "Run", "Stand", "Gesture", "Action", "Dance"];
const allMoves = () => [...byId.values()];
// "wave:mirrored" is the wave with left and right swapped
const MIRROR = ":mirrored";
const getMove = (id) => { const m = byId.get(id.endsWith(MIRROR) ? id.slice(0, -MIRROR.length) : id); if (!m) throw new Error("No move called " + id); return m; };
// more moves (free recorded clips, see capture.js) join the same list
function addMoves(list) { for (const m of list) { if (byId.has(m.id)) throw new Error("There are two moves called " + m.id); byId.set(m.id, m); } }

// a list of recorded poses as a move: smooth between the kept frames
function framesMove(info, frames) {
  let F = typeof frames === "function" ? null : frames;
  return { speed: 0, ...info, fn: (t) => { F = F || frames(); const x = Math.max(0, Math.min(1, t / info.length)) * (F.length - 1), i = Math.min(F.length - 2, Math.floor(x)); return blendPoses(F[i], F[i + 1], x - i); } };
}

function moveTime(m, t) { return m.loop ? ((t % m.length) + m.length) % m.length : Math.max(0, Math.min(m.length, t)); }
function poseOf(id, t, find = getMove) { const m = find(id), p = m.fn(moveTime(m, t)); return id.endsWith(MIRROR) ? mirrorPose(p) : p; }

// strips: [{ clip, start, length, from = 0, speed = 1, blend = 0 }] in seconds, played in order of start.
// Where a strip starts it fades in over `blend` seconds from whatever was playing. Between strips the last one holds.
// Returns { pose, travel } where travel is metres walked forward on the reference body.
// find: where to look moves up (a character adds the clips saved in its own file).
function poseStrips(strips, t, find = getMove) {
  const S = strips.filter((s) => s.length > 0).slice().sort((a, b) => a.start - b.start); if (!S.length) return null;
  let pose = null, travel = 0;
  S.forEach((s, i) => {
    if (i && t < s.start) return;
    const rate = s.speed === undefined ? 1 : s.speed, from = s.from || 0, local = Math.max(0, Math.min(s.length, t - s.start)), m = find(s.clip);
    const p = poseOf(s.clip, from + local * rate, find), fade = i ? Math.min(s.blend || 0, s.length) : 0;
    const f = fade > 0 ? Math.max(0, Math.min(1, (t - s.start) / fade)) : 1;
    pose = pose ? blendPoses(pose, p, f * f * (3 - 2 * f)) : p;
    // while one strip plays past the start of the next, only the newest one moves the character
    const until = S[i + 1] ? Math.min(local, Math.max(0, S[i + 1].start - s.start)) : local; travel += m.speed * rate * until;
  });
  return { pose, travel };
}
return { GROUPS, allMoves, getMove, addMoves, framesMove, moveTime, poseOf, poseStrips };
})();
// ---- motion/retarget.js
const { makeTarget, isHumanoid, retarget, localRotations, measureBody } = (() => {
// Puts a canonical pose (canon.js) onto a character: any skeleton with humanoid roles, any proportions, any rest pose.
//  - directions, not raw angles: an arm drawn raised still hangs when the move says "hang"
//  - feet: the hips are placed so the lowest foot is exactly as high as the move says
//  - thick bodies and big heads: hands and elbows are pushed out of the body and head instead of sinking in

const LIMB = /(UpperArm|LowerArm|Hand|UpperLeg|LowerLeg)$/;
const FINGER_ROLE = /^(left|right)(Thumb|Index|Middle|Ring|Little)(Metacarpal|Proximal|Intermediate|Distal)$/;
const NEXT = { UpperArm: "LowerArm", LowerArm: "Hand", UpperLeg: "LowerLeg", LowerLeg: "Foot" };

// joints: [{ name, parent, role, pos: world rest position, rot?: world rest rotation, end?: where the bone ends }], parents first
function makeTarget(joints, body = null) {
  const at = {}; joints.forEach((j, i) => { if (j.role && at[j.role] === undefined) at[j.role] = i; });
  const legs = ["left", "right"].filter((s) => at[s + "UpperLeg"] !== undefined && at[s + "LowerLeg"] !== undefined && at[s + "Foot"] !== undefined);
  const len = (a, b) => v3.len(v3.sub(joints[at[a]].pos, joints[at[b]].pos));
  const legLen = legs.length ? legs.reduce((n, s) => n + len(s + "UpperLeg", s + "LowerLeg") + len(s + "LowerLeg", s + "Foot"), 0) / legs.length : (at.hips !== undefined ? joints[at.hips].pos[1] : 1) * (LEG_LENGTH / HIP_Y);
  // the turn from this character's rest pose to the reference T-pose, per limb bone
  const fix = joints.map((j) => {
    const m = LIMB.exec(j.role || ""); if (!m) return quat.id();
    const sd = j.role.startsWith("left") ? "left" : "right", next = NEXT[m[1]] ? at[sd + NEXT[m[1]]] : undefined;
    const to = next !== undefined ? joints[next].pos : j.end; if (!to) return null; // no end known: follow the bone above
    const d = v3.sub(to, j.pos); return v3.len(d) < 1e-6 ? null : quat.between(d, BONES[j.role][2]);
  });
  joints.forEach((j, i) => { if (!fix[i]) fix[i] = j.parent >= 0 && fix[j.parent] ? fix[j.parent] : quat.id(); });
  const root = at.hips !== undefined ? at.hips : joints.findIndex((j) => j.parent < 0);
  return { joints, at, fix, legs, root, scale: legLen / LEG_LENGTH, body, rest: joints.map((j) => j.rot || quat.id()) };
}

// what the target needs for a move ("legs" for walks and jumps, else arms or a head)
const isHumanoid = (T) => ["hips", "head", "leftUpperArm", "rightUpperArm", "leftUpperLeg", "rightUpperLeg", "leftLowerLeg", "rightLowerLeg", "leftFoot", "rightFoot"].every((r) => T.at[r] !== undefined);

function fingerTurn(m, pose, s) { // how far a finger bone is curled, from the straight hand
  const thumb = m[2] === "Thumb", open = m[2] === "Index" ? pose.point[m[1]] : 0, step = { Metacarpal: 0, Proximal: thumb ? 0.4 : 1, Intermediate: 2, Distal: thumb ? 1 : 2.7 }[m[3]];
  const a = step * 68 * pose.curl[m[1]] * (1 - open) * (Math.PI / 180);
  return quat.axisAngle(thumb ? [0, 1, 0] : [0, 0, 1], (thumb ? s * 0.6 : -s) * a);
}

function solve(T, W, hips) { // world positions from world rotations
  const P = [];
  T.joints.forEach((j, i) => {
    if (j.parent < 0) { P[i] = i === T.root ? hips : j.pos.slice(); return; }
    const p = j.parent, turn = quat.mul(W[p], quat.conj(T.rest[p]));
    P[i] = i === T.root ? hips : v3.add(P[p], quat.rotate(turn, v3.sub(j.pos, T.joints[p].pos)));
  });
  return P;
}

// push point p (in a bone's own space) out of an upright egg-shaped tube: radii change with height
function pushOut(shape, p, pad) {
  const k = ((p[1] - shape.y0) / (shape.y1 - shape.y0)) * shape.r.length - 0.5; if (k < -0.5 || k > shape.r.length - 0.5) return p;
  const a = Math.max(0, Math.min(shape.r.length - 1, Math.floor(k))), b = Math.min(shape.r.length - 1, a + 1), f = Math.max(0, Math.min(1, k - a));
  const mix = (i) => shape.r[a][i] * (1 - f) + shape.r[b][i] * f, rxx = mix(0) + pad, rzz = mix(1) + pad, cx = mix(2), cz = mix(3);
  const x = p[0] - cx, z = p[2] - cz, d = Math.hypot(x / rxx, z / rzz); if (d >= 1) return p;
  // near the middle there is no clear way out: go forward
  const nx = x / rxx, nz = z / rzz + (1 - d) * 0.5, l = Math.hypot(nx, nz) || 1;
  return [cx + (nx / l) * rxx, p[1], cz + (nz / l) * rzz];
}

// -> { W: world rotation per joint, P: world position per joint, hips }
function retarget(T, pose, { x = 0, z = 0 } = {}) {
  const W = [];
  T.joints.forEach((j, i) => {
    const q = j.role && pose.q[j.role], m = !q && FINGER_ROLE.exec(j.role || "");
    if (q) W[i] = quat.normalize(quat.mul(quat.mul(q, T.fix[i]), T.rest[i]));
    else if (m && pose.q[m[1] + "Hand"]) { const h = T.at[m[1] + "Hand"]; W[i] = quat.normalize(quat.mul(quat.mul(quat.mul(pose.q[m[1] + "Hand"], fingerTurn(m, pose, m[1] === "left" ? 1 : -1)), h === undefined ? T.fix[i] : T.fix[h]), T.rest[i])); }
    else W[i] = j.parent >= 0 ? quat.mul(W[j.parent], quat.mul(quat.conj(T.rest[j.parent]), T.rest[i])) : T.rest[i].slice();
  });
  const H = T.joints[T.root].pos, s = T.scale;
  let hips = [H[0] + pose.hips[0] * s + x, H[1] + pose.hips[1] * s, H[2] + pose.hips[2] * s + z], P = solve(T, W, hips);
  if (T.legs.length) {
    const low = Math.min(...T.legs.map((sd) => P[T.at[sd + "Foot"]][1] - T.joints[T.at[sd + "Foot"]].pos[1]));
    const dy = pose.low * s - low; hips = [hips[0], hips[1] + dy, hips[2]]; P = P.map((p, i) => (i === T.root || T.joints[i].parent >= 0 ? [p[0], p[1] + dy, p[2]] : p));
  }
  if (T.body) keepArmsOut(T, W, P);
  return { W, P, hips };
}

function keepArmsOut(T, W, P) {
  for (const sd of ["left", "right"]) {
    const a = T.at[sd + "UpperArm"], b = T.at[sd + "LowerArm"], h = T.at[sd + "Hand"]; if (a === undefined || b === undefined || h === undefined) continue;
    const pad = T.body.arm[sd] || 0;
    const clear = (p) => { // out of the chest, then out of the head
      for (const part of ["chest", "head"]) {
        const shape = T.body[part], i = T.at[part]; if (!shape || i === undefined) continue;
        const turn = quat.mul(W[i], quat.conj(T.rest[i])), l = quat.rotate(quat.conj(turn), v3.sub(p, P[i])), o = pushOut(shape, l, pad);
        if (o !== l) p = v3.add(P[i], quat.rotate(turn, o));
      }
      return p;
    };
    const swingTo = (i, from, to) => { // turn bone i and everything below it so `from` points at `to`
      const q = quat.between(v3.sub(from, P[i]), v3.sub(to, P[i])), pivot = P[i], below = new Set([i]);
      T.joints.forEach((j, k) => { if (below.has(j.parent)) below.add(k); });
      for (const k of below) { W[k] = quat.normalize(quat.mul(q, W[k])); if (k !== i) P[k] = v3.add(pivot, quat.rotate(q, v3.sub(P[k], pivot))); }
    };
    let to = clear(P[b]); if (to !== P[b]) swingTo(a, P[b], to);
    to = clear(P[h]); if (to !== P[h]) swingTo(b, P[h], to);
  }
}

// local rotation of every joint (what an animation file or three.js bone wants)
const localRotations = (T, W) => T.joints.map((j, i) => (j.parent >= 0 ? quat.normalize(quat.mul(quat.conj(W[j.parent]), W[i])) : W[i]));

// measure how thick the character's chest and head are, from its skin (vertices belong to the joint that moves them most)
function measureBody(joints, pos, skinJoints, skinWeights) {
  const at = {}; joints.forEach((j, i) => { if (j.role && at[j.role] === undefined) at[j.role] = i; });
  const n = pos.length / 3, own = new Int32Array(n);
  for (let v = 0; v < n; v++) { let b = 0; for (let k = 1; k < 4; k++) if (skinWeights[v * 4 + k] > skinWeights[v * 4 + b]) b = k; own[v] = skinJoints[v * 4 + b]; }
  const shapeOf = (roles, origin) => {
    const set = new Set(roles.map((r) => at[r]).filter((i) => i !== undefined)); if (!set.size || at[origin] === undefined) return null;
    const o = joints[at[origin]].pos, pts = []; for (let v = 0; v < n; v++) if (set.has(own[v])) pts.push([pos[v * 3] - o[0], pos[v * 3 + 1] - o[1], pos[v * 3 + 2] - o[2]]);
    if (pts.length < 20) return null;
    let y0 = Infinity, y1 = -Infinity; for (const p of pts) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); } if (y1 - y0 < 1e-6) return null;
    const K = 10, box = Array.from({ length: K }, () => [Infinity, -Infinity, Infinity, -Infinity]);
    for (const p of pts) { const b = box[Math.min(K - 1, Math.floor(((p[1] - y0) / (y1 - y0)) * K))]; b[0] = Math.min(b[0], p[0]); b[1] = Math.max(b[1], p[0]); b[2] = Math.min(b[2], p[2]); b[3] = Math.max(b[3], p[2]); }
    let last = null; for (const b of box) { if (b[0] > b[1]) { if (last) b.splice(0, 4, ...last); } else last = b.slice(); } for (let i = K - 1; i >= 0; i--) if (box[i][0] > box[i][1]) box[i] = box[i + 1].slice();
    return { y0, y1, r: box.map((b) => [(b[1] - b[0]) / 2, (b[3] - b[2]) / 2, (b[0] + b[1]) / 2, (b[2] + b[3]) / 2]) };
  };
  const arm = {};
  for (const sd of ["left", "right"]) {
    const a = at[sd + "LowerArm"], b = at[sd + "Hand"]; arm[sd] = 0; if (a === undefined || b === undefined) continue;
    const A = joints[a].pos, d = v3.sub(joints[b].pos, A), L2 = v3.dot(d, d) || 1; let sum = 0, c = 0;
    for (let v = 0; v < n; v++) if (own[v] === a) { const p = v3.sub([pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]], A), t = Math.max(0, Math.min(1, v3.dot(p, d) / L2)); sum += v3.len(v3.sub(p, v3.scale(d, t))); c++; }
    arm[sd] = c ? (sum / c) * 0.8 : 0;
  }
  return { chest: shapeOf(["hips", "spine", "chest", "upperChest"], "chest"), head: shapeOf(["head"], "head"), arm };
}
return { makeTarget, isHumanoid, retarget, localRotations, measureBody };
})();
// ---- motion/character.js
const { roleOfBone, openGLB, matrixTurn, readSkeleton, loadCharacter } = (() => {
// A rigged character in a .glb, posed by the motion library. No three.js and no window: it returns plain vertex arrays,
// so any renderer can show it. Reads Figure Lab, VRM, Mixamo and Unreal-style bone names.

const MIXAMO_ROLE = { hips: "hips", spine: "spine", spine1: "chest", spine2: "upperChest", neck: "neck", head: "head",
  leftshoulder: "leftShoulder", leftarm: "leftUpperArm", leftforearm: "leftLowerArm", lefthand: "leftHand", rightshoulder: "rightShoulder", rightarm: "rightUpperArm", rightforearm: "rightLowerArm", righthand: "rightHand",
  leftupleg: "leftUpperLeg", leftleg: "leftLowerLeg", leftfoot: "leftFoot", lefttoebase: "leftToes", rightupleg: "rightUpperLeg", rightleg: "rightLowerLeg", rightfoot: "rightFoot", righttoebase: "rightToes" };
const UNREAL_ROLE = { pelvis: "hips", spine_01: "spine", spine_02: "chest", spine_03: "upperChest", neck_01: "neck", head: "head" };
const UNREAL_LIMB = { clavicle: "Shoulder", upperarm: "UpperArm", lowerarm: "LowerArm", hand: "Hand", thigh: "UpperLeg", calf: "LowerLeg", foot: "Foot", ball: "Toes" };
const cap = (s) => s[0].toUpperCase() + s.slice(1);

function roleOfBone(name) {
  if (ROLES.includes(name) || /^(left|right)(Thumb|Index|Middle|Ring|Little)(Metacarpal|Proximal|Intermediate|Distal)$/.test(name)) return name;
  const n = name.replace(/^.*[:|]/, "").replace(/^mixamorig\d*_?/i, "").toLowerCase();
  if (MIXAMO_ROLE[n]) return MIXAMO_ROLE[n];
  let m = /^(left|right)hand(thumb|index|middle|ring|pinky)([123])$/.exec(n);
  if (m) return m[1] + (m[2] === "pinky" ? "Little" : cap(m[2])) + (m[2] === "thumb" ? ["Metacarpal", "Proximal", "Distal"] : ["Proximal", "Intermediate", "Distal"])[m[3] - 1];
  if (UNREAL_ROLE[n]) return UNREAL_ROLE[n];
  m = /^(clavicle|upperarm|lowerarm|hand|thigh|calf|foot|ball)_([lr])$/.exec(n); if (m) return (m[2] === "l" ? "left" : "right") + UNREAL_LIMB[m[1]];
  m = /^(thumb|index|middle|ring|pinky)_0([123])_([lr])$/.exec(n);
  if (m) return (m[3] === "l" ? "left" : "right") + (m[1] === "pinky" ? "Little" : cap(m[1])) + (m[1] === "thumb" ? ["Metacarpal", "Proximal", "Distal"] : ["Proximal", "Intermediate", "Distal"])[m[2] - 1];
  return null;
}

const COMPS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }, TYPES = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5122: Int16Array, 5121: Uint8Array, 5120: Int8Array };
function openGLB(bytes) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  if (u.length < 20 || dv.getUint32(0, true) !== 0x46546c67) throw new Error("not a binary glTF (.glb) file");
  let off = 12, json = null, bin = null;
  while (off + 8 <= u.length) { const n = dv.getUint32(off, true), type = dv.getUint32(off + 4, true), part = u.subarray(off + 8, off + 8 + n); if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(part)); else if (type === 0x004e4942) bin = part; off += 8 + n; }
  if (!json || !bin) throw new Error("the file has no data");
  const read = (i) => {
    const a = json.accessors[i], bv = json.bufferViews[a.bufferView], T = TYPES[a.componentType], c = COMPS[a.type]; if (!bv || !T || a.sparse || (bv.extensions && Object.keys(bv.extensions).length)) throw new Error("this .glb is compressed; export it without compression");
    const step = bv.byteStride || c * T.BYTES_PER_ELEMENT, start = (bv.byteOffset || 0) + (a.byteOffset || 0), out = new Float32Array(a.count * c), k = a.normalized ? { 5123: 65535, 5122: 32767, 5121: 255, 5120: 127 }[a.componentType] : 1;
    const tmp = bin.slice(start, start + (a.count - 1) * step + c * T.BYTES_PER_ELEMENT), v = new DataView(tmp.buffer), get = { 5126: "getFloat32", 5125: "getUint32", 5123: "getUint16", 5122: "getInt16", 5121: "getUint8", 5120: "getInt8" }[a.componentType];
    for (let e = 0; e < a.count; e++) for (let j = 0; j < c; j++) out[e * c + j] = v[get](e * step + j * T.BYTES_PER_ELEMENT, true) / k;
    return out;
  };
  return { json, read };
}

const mul = (a, b) => mat4.mul(a, b);
function localMatrix(n) { if (n.matrix) return n.matrix; const m = mat4.fromTR(n.translation || [0, 0, 0], n.rotation || [0, 0, 0, 1]), s = n.scale || [1, 1, 1]; for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) m[c * 4 + r] *= s[c]; return m; }
function matrixTurn(m) { // the rotation inside a matrix that may also scale
  const c = [0, 1, 2].map((k) => v3.norm([m[k * 4], m[k * 4 + 1], m[k * 4 + 2]])), t = c[0][0] + c[1][1] + c[2][2];
  const Q = [Math.sqrt(Math.max(0, 1 + c[0][0] - c[1][1] - c[2][2])) / 2, Math.sqrt(Math.max(0, 1 - c[0][0] + c[1][1] - c[2][2])) / 2, Math.sqrt(Math.max(0, 1 - c[0][0] - c[1][1] + c[2][2])) / 2, Math.sqrt(Math.max(0, 1 + t)) / 2];
  const k = Q.indexOf(Math.max(...Q)), d = 4 * Q[k];
  if (k === 3) return quat.normalize([(c[1][2] - c[2][1]) / d, (c[2][0] - c[0][2]) / d, (c[0][1] - c[1][0]) / d, Q[3]]);
  if (k === 0) return quat.normalize([Q[0], (c[0][1] + c[1][0]) / d, (c[2][0] + c[0][2]) / d, (c[1][2] - c[2][1]) / d]);
  if (k === 1) return quat.normalize([(c[0][1] + c[1][0]) / d, Q[1], (c[1][2] + c[2][1]) / d, (c[2][0] - c[0][2]) / d]);
  return quat.normalize([(c[2][0] + c[0][2]) / d, (c[1][2] + c[2][1]) / d, Q[2], (c[0][1] - c[1][0]) / d]);
}

// the bones of a .glb as a retarget skeleton: every node from the scene down to the skin's joints, parents first
function readSkeleton({ json }, skin) {
  const nodes = json.nodes, parent = nodes.map(() => -1); nodes.forEach((n, i) => (n.children || []).forEach((c) => { parent[c] = i; }));
  const need = new Set(); for (const j of skin.joints) for (let k = j; k >= 0 && !need.has(k); k = parent[k]) need.add(k);
  const order = [], visit = (i) => { if (!need.has(i)) return; order.push(i); (nodes[i].children || []).forEach(visit); };
  nodes.forEach((_, i) => { if (parent[i] < 0) visit(i); });
  const vrm = json.extensions && json.extensions.VRMC_vrm, human = {}; if (vrm) for (const [role, b] of Object.entries(vrm.humanoid.humanBones)) human[b.node] = role;
  const world = [], index = new Map(), isJoint = new Set(skin.joints);
  const joints = order.map((ni, i) => {
    index.set(ni, i); const p = parent[ni] >= 0 ? index.get(parent[ni]) : -1, L = localMatrix(nodes[ni]); world[i] = p >= 0 ? mul(world[p], L) : L;
    const role = human[ni] || (isJoint.has(ni) ? roleOfBone(nodes[ni].name || "") : null);
    return { name: nodes[ni].name || "node" + ni, parent: p, role, pos: [world[i][12], world[i][13], world[i][14]], rot: matrixTurn(world[i]) };
  });
  // skeletons with three spine bones: the arms hang from the top one, so that is the chest
  const up = joints.find((j) => j.role === "upperChest"), ch = joints.find((j) => j.role === "chest"); if (up) { if (ch) ch.role = "midChest"; up.role = "chest"; }
  joints.forEach((j, i) => { const kid = joints.find((k) => k.parent === i); if (kid) j.end = kid.pos; });
  return { joints, world, index };
}

function loadCharacter(bytes) {
  const file = openGLB(bytes), { json, read } = file;
  const parts = []; // skinned meshes in scene order, the order every glTF reader visits them
  const visit = (i) => { const n = json.nodes[i]; if (n.mesh !== undefined) for (const pr of json.meshes[n.mesh].primitives) if (pr.mode === undefined || pr.mode === 4) parts.push({ pr, skin: n.skin }); (n.children || []).forEach(visit); };
  json.scenes[json.scene || 0].nodes.forEach(visit);
  if (!parts.length || parts.some((p) => p.skin === undefined || p.pr.attributes.JOINTS_0 === undefined)) throw new Error("this model has no bones; rig it in Figure Lab first");
  if (new Set(parts.map((p) => p.skin)).size > 1) throw new Error("this model has more than one skeleton");
  const skin = json.skins[parts[0].skin], S = readSkeleton(file, skin), ibm = skin.inverseBindMatrices !== undefined ? read(skin.inverseBindMatrices) : null;
  const slots = skin.joints.map((n) => S.index.get(n)), inv = skin.joints.map((_, k) => (ibm ? Array.from(ibm.subarray(k * 16, k * 16 + 16)) : mat4.id()));
  const pos = [], nrm = [], ji = [], jw = [];
  for (const { pr } of parts) {
    const A = pr.attributes, p = read(A.POSITION), n = A.NORMAL !== undefined ? read(A.NORMAL) : new Float32Array(p.length), j = read(A.JOINTS_0), w = read(A.WEIGHTS_0);
    for (const x of p) pos.push(x); for (const x of n) nrm.push(x); for (const x of j) ji.push(x); for (const x of w) jw.push(x);
  }
  const n = pos.length / 3, P0 = Float32Array.from(pos), N0 = Float32Array.from(nrm), J = Uint16Array.from(ji), W = Float32Array.from(jw);
  const run = (mats, out, on) => {
    for (let v = 0; v < n; v++) {
      const x = P0[v * 3], y = P0[v * 3 + 1], z = P0[v * 3 + 2], a = N0[v * 3], b = N0[v * 3 + 1], c = N0[v * 3 + 2]; let ox = 0, oy = 0, oz = 0, nx = 0, ny = 0, nz = 0, sum = 0;
      for (let k = 0; k < 4; k++) { const w = W[v * 4 + k]; if (!w) continue; const m = mats[J[v * 4 + k]]; sum += w;
        ox += w * (m[0] * x + m[4] * y + m[8] * z + m[12]); oy += w * (m[1] * x + m[5] * y + m[9] * z + m[13]); oz += w * (m[2] * x + m[6] * y + m[10] * z + m[14]);
        nx += w * (m[0] * a + m[4] * b + m[8] * c); ny += w * (m[1] * a + m[5] * b + m[9] * c); nz += w * (m[2] * a + m[6] * b + m[10] * c); }
      sum = sum || 1; out[v * 3] = ox / sum; out[v * 3 + 1] = oy / sum; out[v * 3 + 2] = oz / sum; const l = Math.hypot(nx, ny, nz) || 1; on[v * 3] = nx / l; on[v * 3 + 1] = ny / l; on[v * 3 + 2] = nz / l;
    }
  };
  const restMats = slots.map((s, k) => mul(S.world[s], inv[k])), rest = new Float32Array(n * 3), restN = new Float32Array(n * 3); run(restMats, rest, restN);
  // the box Pixel Scape fits every model into, taken from the rest pose so the character never changes size as it moves
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < rest.length; i++) { const k = i % 3; mn[k] = Math.min(mn[k], rest[i]); mx[k] = Math.max(mx[k], rest[i]); }
  const centre = [0, 1, 2].map((k) => (mn[k] + mx[k]) / 2), half = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) / 2 || 1;
  const worldJ = Uint16Array.from(J, (k) => slots[k]), T = makeTarget(S.joints, measureBody(S.joints, rest, worldJ, W)), humanoid = isHumanoid(T);
  const positions = new Float32Array(n * 3), normals = new Float32Array(n * 3);
  // the character at a time on its track of strips. Same vertices, same order, every time; the two arrays are reused.
  // fitted (default): in the -1..1 box of models.js. travel is in the same units, along the way the character faces (+z).
  // a strip's clip is a library id ("walk"), or "file:Take 1" for a clip saved inside this .glb.
  const own = new Map(), clips = (json.animations || []).map((a) => a.name);
  const find = (id) => {
    if (!id.startsWith("file:")) return getMove(id);
    if (!own.has(id)) { const c = captureClips(file, { only: (name) => name === id.slice(5) })[0]; if (!c) throw new Error("This character has no clip called " + id.slice(5)); own.set(id, framesMove({ id, name: c.name, length: c.length, loop: c.loop, speed: c.speed }, c.frames)); }
    return own.get(id);
  };
  function poseAt(strips, seconds, { fitted = true } = {}) {
    const at = humanoid ? poseStrips(strips, seconds, find) : null; let mats = restMats;
    if (at) {
      const { W: R, P } = retarget(T, at.pose);
      // move each bone from its rest place to its new one, keeping any scale the file had
      const turn = S.joints.map((j, i) => { const q = quat.mul(R[i], quat.conj(j.rot)); return mat4.fromTR(v3.sub(P[i], quat.rotate(q, j.pos)), q); });
      mats = slots.map((s, k) => mul(turn[s], restMats[k]));
    }
    run(mats, positions, normals);
    if (fitted) for (let i = 0; i < positions.length; i++) positions[i] = (positions[i] - centre[i % 3]) / half;
    return { positions, normals, travel: { x: 0, z: at ? (at.travel * T.scale) / (fitted ? half : 1) : 0, turn: 0 } };
  }
  return { humanoid, clips, count: n, joints: S.joints, scale: T.scale, target: T, centre, half, poseAt };
}
return { roleOfBone, openGLB, matrixTurn, readSkeleton, loadCharacter };
})();
// ---- motion/capture.js
const { captureClips, poseGap, packClip, unpackClip } = (() => {
// Recorded clips: turns the animations inside a rigged .glb into moves for this library (canonical poses, 30 a second),
// and packs / unpacks them small enough to ship.

const nearest = (times, t) => { let i = 0; while (i < times.length - 2 && times[i + 1] <= t) i++; return i; };
function sampler(read, s) {
  const T = read(s.input), V = read(s.output), cubic = s.interpolation === "CUBICSPLINE", c = V.length / T.length / (cubic ? 3 : 1);
  const at = (i) => Array.from(V.subarray((cubic ? i * 3 + 1 : i) * c, (cubic ? i * 3 + 1 : i) * c + c));
  return { end: T[T.length - 1], get: (t) => { if (T.length < 2 || t <= T[0]) return at(0); if (t >= T[T.length - 1]) return at(T.length - 1); const i = nearest(T, t), f = s.interpolation === "STEP" ? 0 : (t - T[i]) / (T[i + 1] - T[i] || 1); return c === 4 ? quat.slerp(at(i), at(i + 1), f) : v3.lerp(at(i), at(i + 1), f); } };
}

// file = openGLB(bytes). fps = poses kept per second. Returns [{ name, length, fps, frames: [pose] , speed, loop }]
function captureClips(file, { fps = 30, only = null } = {}) {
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
const poseGap = (a, b) => Math.max(...ROLES.map((r) => { const d = a.q[r].reduce((s, x, k) => s + x * b.q[r][k], 0); return (2 * Math.acos(Math.min(1, Math.abs(d))) * 180) / Math.PI; }));

function finishClip(c, feet) {
  const F = c.frames, n = F.length, dt = c.length / (n - 1), moved = F[n - 1].hips[2] - F[0].hips[2];
  c.loop = poseGap(F[0], F[n - 1]) < 12;
  if (c.loop && Math.abs(moved) > 0.3) { c.speed = moved / c.length; F.forEach((f, i) => { f.hips = [f.hips[0], f.hips[1], f.hips[2] - (moved * i) / (n - 1)]; }); } // walks forward: keep it in place, remember the speed
  else { // played in place: the planted foot slides back at walking speed
    const v = []; for (let i = 1; i < n; i++) { const k = feet[i][0] && (feet[i].length < 2 || feet[i][0][1] <= feet[i][1][1]) ? 0 : 1; if (feet[i][k]) v.push(-(feet[i][k][2] - feet[i - 1][k][2]) / dt); }
    v.sort((a, b) => a - b); const mid = v.length ? v[v.length >> 1] : 0; c.speed = c.loop && Math.abs(mid) > 0.25 ? mid : 0;
  }
  if (c.loop) { const gap = quatGap(F[0], F[n - 1]), slip = v3.sub(F[0].hips, F[n - 1].hips); F.forEach((f, i) => { const k = i / (n - 1); f.hips = v3.add(f.hips, v3.scale(slip, k)); for (const r of ROLES) f.q[r] = quat.mul(quat.slerp(quat.id(), gap[r], k), f.q[r]); }); } // close the small step where it repeats
  return c;
}
const quatGap = (a, b) => Object.fromEntries(ROLES.map((r) => [r, quat.normalize(quat.mul(a.q[r], quat.conj(b.q[r])))]));

// ---------- packing: 16-bit rotations, positions and hands, as text ----------
const PER = ROLES.length * 4 + 6;
function packClip(c) {
  const out = new Int16Array(c.frames.length * PER); let o = 0;
  for (const f of c.frames) { for (const r of ROLES) for (const x of f.q[r]) out[o++] = Math.round(x * 32767); for (const x of [...f.hips, f.low]) out[o++] = Math.round(Math.max(-3.2, Math.min(3.2, x)) * 10000); for (const x of [f.curl.left, f.curl.right]) out[o++] = Math.round(x * 10000); }
  let s = ""; const u = new Uint8Array(out.buffer); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}
function unpackClip(text) {
  const s = atob(text), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  const v = new Int16Array(u.buffer), n = v.length / PER, frames = [];
  for (let i = 0; i < n; i++) { let o = i * PER; const q = {}; for (const r of ROLES) { q[r] = quat.normalize([v[o], v[o + 1], v[o + 2], v[o + 3]]); o += 4; } frames.push({ q, hips: [v[o] / 1e4, v[o + 1] / 1e4, v[o + 2] / 1e4], low: v[o + 3] / 1e4, curl: { left: v[o + 4] / 1e4, right: v[o + 5] / 1e4 }, point: { left: 0, right: 0 } }); }
  return frames;
}
return { captureClips, poseGap, packClip, unpackClip };
})();
module.exports = { loadCharacter, allMoves, getMove, GROUPS };
