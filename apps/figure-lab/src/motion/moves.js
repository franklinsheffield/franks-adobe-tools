// The ready-made moves, all written by us for this library (no recorded or third-party data in this file).
// Two kinds: gaits (walks and runs, made from foot paths so planted feet never slide) and keyed moves (gestures and
// actions, a few poses joined by smooth curves). Every move returns a canonical pose (see canon.js) for any time.
import { v3, quat } from "../geom.js";
import { BONES, LEG, HIP_Y, rx, ry, rz, chainQ, basisQuat, reach, canonFK } from "./canon.js";

const TAU = Math.PI * 2, RAD = Math.PI / 180;
const wrap = (x) => x - Math.floor(x);

// ---------- body controls -> canonical pose ----------
// Angles are degrees. Turns are [forward tilt, turn to its left, tilt to its right].
// Arms, from hanging straight down: [swing forward, lift sideways, twist outward, elbow bend, wrist bend].
// A "reach" is a hand target measured from the chest joint in chest space, x pointing away from the body's middle:
// [out, up, forward, elbow out, elbow down, elbow back]. Feet are the ball of the foot on the floor:
// [out from the middle, height, forward, heel lift, toes out].
export const REST = {
  hips: [0, 0, 0], turn: [0, 0, 0], spine: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0],
  armL: [3, 9, -18, 14, 0], armR: [3, 9, -18, 14, 0], reachL: null, reachR: null,
  footL: [0.1, 0, LEG.ball, 0, 6], footR: [0.1, 0, LEG.ball, 0, 6], curlL: 0.3, curlR: 0.3, pointL: 0, pointR: 0
};
const REACH_REST = [0.24, -0.3, 0.05, 0.3, 0, -1];

export function bodyPose(c) {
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

export const OUR_MOVES = list;
