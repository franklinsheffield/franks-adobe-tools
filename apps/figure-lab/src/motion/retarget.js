// Puts a canonical pose (canon.js) onto a character: any skeleton with humanoid roles, any proportions, any rest pose.
//  - directions, not raw angles: an arm drawn raised still hangs when the move says "hang"
//  - feet: the hips are placed so the lowest foot is exactly as high as the move says
//  - lying and rolling: a body thicker than the reference is lifted until it rests on the floor
//  - thick bodies and big heads: hands and elbows are pushed out of the body and head instead of sinking in
import { v3, quat, mat4 } from "../geom.js";
import { BONES, LEG, LEG_LENGTH, HIP_Y } from "./canon.js";

const LIMB = /(UpperArm|LowerArm|Hand|UpperLeg|LowerLeg)$/;
const FINGER_ROLE = /^(left|right)(Thumb|Index|Middle|Ring|Little)(Metacarpal|Proximal|Intermediate|Distal)$/;
const NEXT = { UpperArm: "LowerArm", LowerArm: "Hand", UpperLeg: "LowerLeg", LowerLeg: "Foot" };

// joints: [{ name, parent, role, pos: world rest position, rot?: world rest rotation, end?: where the bone ends }], parents first
export function makeTarget(joints, body = null) {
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
export const isHumanoid = (T) => ["hips", "head", "leftUpperArm", "rightUpperArm", "leftUpperLeg", "rightUpperLeg", "leftLowerLeg", "rightLowerLeg", "leftFoot", "rightFoot"].every((r) => T.at[r] !== undefined);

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
export function retarget(T, pose, { x = 0, z = 0 } = {}) {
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
  if (T.body) {
    const up = T.body.floor - lowestBody(T, W, P); if (up > 0) { hips = [hips[0], hips[1] + up, hips[2]]; P = P.map((p, i) => (i === T.root || T.joints[i].parent >= 0 ? [p[0], p[1] + up, p[2]] : p)); }
    keepArmsOut(T, W, P);
  }
  return { W, P, hips };
}

// height of the lowest point of the body and head
function lowestBody(T, W, P) {
  let low = Infinity;
  for (const { i, pts } of T.body.skin) { const back = quat.rotate(quat.mul(T.rest[i], quat.conj(W[i])), [0, 1, 0]); for (const p of pts) low = Math.min(low, P[i][1] + v3.dot(back, p)); }
  return low;
}

function keepArmsOut(T, W, P) {
  for (const sd of ["left", "right"]) {
    const a = T.at[sd + "UpperArm"], b = T.at[sd + "LowerArm"], h = T.at[sd + "Hand"]; if (a === undefined || b === undefined || h === undefined) continue;
    const pad = T.body.arm[sd] || 0;
    const clear = (p) => { // out of the chest, then out of the head, then up from the floor
      for (const part of ["chest", "head"]) {
        const shape = T.body[part], i = T.at[part]; if (!shape || i === undefined) continue;
        const turn = quat.mul(W[i], quat.conj(T.rest[i])), l = quat.rotate(quat.conj(turn), v3.sub(p, P[i])), o = pushOut(shape, l, pad);
        if (o !== l) p = v3.add(P[i], quat.rotate(turn, o));
      }
      if (p[1] < T.body.floor + pad) p = [p[0], T.body.floor + pad, p[2]];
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
export const localRotations = (T, W) => T.joints.map((j, i) => (j.parent >= 0 ? quat.normalize(quat.mul(quat.conj(W[j.parent]), W[i])) : W[i]));

// measure how thick the character's chest and head are, from its skin (vertices belong to the joint that moves them most)
export function measureBody(joints, pos, skinJoints, skinWeights) {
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
  let floor = Infinity; for (let v = 0; v < n; v++) floor = Math.min(floor, pos[v * 3 + 1]);
  // a spread of skin points on the bones a lying character rests on, measured from their joint
  const skin = ["hips", "spine", "midChest", "chest", "head"].filter((r) => at[r] !== undefined).map((r) => {
    const i = at[r], mine = []; for (let v = 0; v < n; v++) if (own[v] === i) mine.push(v);
    const step = Math.max(1, Math.floor(mine.length / 150)); return { i, pts: mine.filter((_, k) => k % step === 0).map((v) => v3.sub([pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]], joints[i].pos)) };
  });
  return { floor, skin, chest: shapeOf(["hips", "spine", "chest", "upperChest"], "chest"), head: shapeOf(["head"], "head"), arm };
}
