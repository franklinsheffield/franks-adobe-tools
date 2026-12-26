// A rigged character in a .glb, posed by the motion library. No three.js and no window: it returns plain vertex arrays,
// so any renderer can show it. Reads Figure Lab, VRM, Mixamo, Unreal and Blender Rigify bone names.
import { v3, quat, mat4 } from "../geom.js";
import { makeTarget, retarget, measureBody, isHumanoid } from "./retarget.js";
import { poseStrips, getMove, framesMove } from "./library.js";
import { captureClips } from "./capture.js";
import { ROLES } from "./canon.js";

const MIXAMO_ROLE = { hips: "hips", spine: "spine", spine1: "chest", spine2: "upperChest", neck: "neck", head: "head",
  leftshoulder: "leftShoulder", leftarm: "leftUpperArm", leftforearm: "leftLowerArm", lefthand: "leftHand", rightshoulder: "rightShoulder", rightarm: "rightUpperArm", rightforearm: "rightLowerArm", righthand: "rightHand",
  leftupleg: "leftUpperLeg", leftleg: "leftLowerLeg", leftfoot: "leftFoot", lefttoebase: "leftToes", rightupleg: "rightUpperLeg", rightleg: "rightLowerLeg", rightfoot: "rightFoot", righttoebase: "rightToes" };
const UNREAL_ROLE = { pelvis: "hips", spine_01: "spine", spine_02: "chest", spine_03: "upperChest", neck_01: "neck", head: "head" };
const UNREAL_LIMB = { clavicle: "Shoulder", upperarm: "UpperArm", lowerarm: "LowerArm", hand: "Hand", thigh: "UpperLeg", calf: "LowerLeg", foot: "Foot", ball: "Toes" };
const RIGIFY_ROLE = { "def-hips": "hips", "def-spine.001": "spine", "def-spine.002": "chest", "def-spine.003": "upperChest", "def-neck": "neck", "def-head": "head" };
const RIGIFY_LIMB = { shoulder: "Shoulder", upper_arm: "UpperArm", forearm: "LowerArm", hand: "Hand", thigh: "UpperLeg", shin: "LowerLeg", foot: "Foot", toe: "Toes" };
const cap = (s) => s[0].toUpperCase() + s.slice(1);

export function roleOfBone(name) {
  if (ROLES.includes(name) || /^(left|right)(Thumb|Index|Middle|Ring|Little)(Metacarpal|Proximal|Intermediate|Distal)$/.test(name)) return name;
  const n = name.replace(/^.*[:|]/, "").replace(/^mixamorig\d*_?/i, "").toLowerCase();
  if (MIXAMO_ROLE[n]) return MIXAMO_ROLE[n];
  let m = /^(left|right)hand(thumb|index|middle|ring|pinky)([123])$/.exec(n);
  if (m) return m[1] + (m[2] === "pinky" ? "Little" : cap(m[2])) + (m[2] === "thumb" ? ["Metacarpal", "Proximal", "Distal"] : ["Proximal", "Intermediate", "Distal"])[m[3] - 1];
  if (UNREAL_ROLE[n]) return UNREAL_ROLE[n];
  m = /^(clavicle|upperarm|lowerarm|hand|thigh|calf|foot|ball)_([lr])$/.exec(n); if (m) return (m[2] === "l" ? "left" : "right") + UNREAL_LIMB[m[1]];
  m = /^(thumb|index|middle|ring|pinky)_0([123])_([lr])$/.exec(n);
  if (m) return (m[3] === "l" ? "left" : "right") + (m[1] === "pinky" ? "Little" : cap(m[1])) + (m[1] === "thumb" ? ["Metacarpal", "Proximal", "Distal"] : ["Proximal", "Intermediate", "Distal"])[m[2] - 1];
  // Blender's Rigify names: DEF-upper_arm.L, DEF-f_index.01.R
  m = /^(?:def-)?(shoulder|upper_arm|forearm|hand|thigh|shin|foot|toe)\.([lr])$/.exec(n); if (m) return (m[2] === "l" ? "left" : "right") + RIGIFY_LIMB[m[1]];
  m = /^(?:def-)?(?:f_)?(thumb|index|middle|ring|pinky)\.0([123])\.([lr])$/.exec(n);
  if (m) return (m[3] === "l" ? "left" : "right") + (m[1] === "pinky" ? "Little" : cap(m[1])) + (m[1] === "thumb" ? ["Metacarpal", "Proximal", "Distal"] : ["Proximal", "Intermediate", "Distal"])[m[2] - 1];
  if (RIGIFY_ROLE[n]) return RIGIFY_ROLE[n];
  return null;
}

const COMPS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }, TYPES = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5122: Int16Array, 5121: Uint8Array, 5120: Int8Array };
export function openGLB(bytes) { // re-wrapped as a plain Uint8Array: a Node Buffer's slice() shares memory instead of copying
  const u = ArrayBuffer.isView(bytes) ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength) : new Uint8Array(bytes), dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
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
export function matrixTurn(m) { // the rotation inside a matrix that may also scale
  const c = [0, 1, 2].map((k) => v3.norm([m[k * 4], m[k * 4 + 1], m[k * 4 + 2]])), t = c[0][0] + c[1][1] + c[2][2];
  const Q = [Math.sqrt(Math.max(0, 1 + c[0][0] - c[1][1] - c[2][2])) / 2, Math.sqrt(Math.max(0, 1 - c[0][0] + c[1][1] - c[2][2])) / 2, Math.sqrt(Math.max(0, 1 - c[0][0] - c[1][1] + c[2][2])) / 2, Math.sqrt(Math.max(0, 1 + t)) / 2];
  const k = Q.indexOf(Math.max(...Q)), d = 4 * Q[k];
  if (k === 3) return quat.normalize([(c[1][2] - c[2][1]) / d, (c[2][0] - c[0][2]) / d, (c[0][1] - c[1][0]) / d, Q[3]]);
  if (k === 0) return quat.normalize([Q[0], (c[0][1] + c[1][0]) / d, (c[2][0] + c[0][2]) / d, (c[1][2] - c[2][1]) / d]);
  if (k === 1) return quat.normalize([(c[0][1] + c[1][0]) / d, Q[1], (c[1][2] + c[2][1]) / d, (c[2][0] - c[0][2]) / d]);
  return quat.normalize([(c[2][0] + c[0][2]) / d, (c[1][2] + c[2][1]) / d, Q[2], (c[0][1] - c[1][0]) / d]);
}

// the bones of a .glb as a retarget skeleton: every node from the scene down to the skin's joints, parents first
export function readSkeleton({ json }, skin) {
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

export function loadCharacter(bytes) {
  const file = openGLB(bytes), { json, read } = file;
  const parts = []; // skinned meshes in scene order, the order every glTF reader visits them
  const visit = (i) => { const n = json.nodes[i]; if (n.mesh !== undefined) for (const pr of json.meshes[n.mesh].primitives) if (pr.mode === undefined || pr.mode === 4) parts.push({ pr, skin: n.skin }); (n.children || []).forEach(visit); };
  json.scenes[json.scene || 0].nodes.forEach(visit);
  if (!parts.length || parts.some((p) => p.skin === undefined || p.pr.attributes.JOINTS_0 === undefined)) throw new Error("this model has no bones; rig it in Figure Lab first");
  if (new Set(parts.map((p) => p.skin)).size > 1) throw new Error("this model has more than one skeleton");
  const skin = json.skins[parts[0].skin], S = readSkeleton(file, skin), ibm = skin.inverseBindMatrices !== undefined ? read(skin.inverseBindMatrices) : null;
  const nodeOf = []; S.index.forEach((i, node) => { nodeOf[i] = node; });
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
  // how far each bone has moved from where the skin was tied to it: one matrix for each joint of the file's skin
  const matsOf = (at) => {
    if (!at) return restMats; const { W: R, P } = retarget(T, at.pose);
    // move each bone from its rest place to its new one, keeping any scale the file had
    const turn = S.joints.map((j, i) => { const q = quat.mul(R[i], quat.conj(j.rot)); return mat4.fromTR(v3.sub(P[i], quat.rotate(q, j.pos)), q); });
    return slots.map((s, k) => mul(turn[s], restMats[k]));
  };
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
    const at = humanoid ? poseStrips(strips, seconds, find) : null; run(matsOf(at), positions, normals);
    if (fitted) for (let i = 0; i < positions.length; i++) positions[i] = (positions[i] - centre[i % 3]) / half;
    return { positions, normals, travel: { x: 0, z: at ? (at.travel * T.scale) / (fitted ? half : 1) : 0, turn: 0 } };
  }
  // the same moment as bones instead of points: every joint's matrix next to its parent, for animation files.
  // node = its number in the .glb. travel is in the file's own units
  function bonesAt(strips, seconds) {
    const at = humanoid ? poseStrips(strips, seconds, find) : null; let W = S.world;
    if (at) { const { W: R, P } = retarget(T, at.pose); W = S.joints.map((j, i) => { const q = quat.mul(R[i], quat.conj(j.rot)); return mul(mat4.fromTR(v3.sub(P[i], quat.rotate(q, j.pos)), q), S.world[i]); }); }
    return { bones: nodeOf.map((node, i) => ({ node, m: W[i], parent: S.joints[i].parent >= 0 ? W[S.joints[i].parent] : null })), travel: at ? at.travel * T.scale : 0 };
  }
  // what ties the skin to the bones at a time, for things worn on it: point = the shares' sum of mats, in the file's own units
  function skinAt(strips, seconds) { return { mats: matsOf(humanoid ? poseStrips(strips, seconds, find) : null), J, K: W, skin: parts[0].skin }; }
  // the feet alone, without moving the skin: { feet: [{ at, dir, long, wide }], travel }. at is the middle of the sole and dir points to the
  // toes, in the same units as poseAt. For footprints, which need many moments of a film.
  let soles = null;
  function feetAt(strips, seconds) {
    if (!humanoid) return { feet: [], travel: { x: 0, z: 0, turn: 0 } };
    if (!soles) soles = ["left", "right"].map((side) => {
      const foot = T.at[side + "Foot"], toes = T.at[side + "Toes"], a = [Infinity, Infinity, Infinity], b = [-Infinity, -Infinity, -Infinity];
      for (let v = 0; v < n; v++) { let w = 0; for (let k = 0; k < 4; k++) if (worldJ[v * 4 + k] === foot || (toes !== undefined && worldJ[v * 4 + k] === toes)) w += W[v * 4 + k]; if (w > 0.6) for (let k = 0; k < 3; k++) { a[k] = Math.min(a[k], rest[v * 3 + k]); b[k] = Math.max(b[k], rest[v * 3 + k]); } }
      const j = S.joints[foot]; if (!(b[0] > a[0])) { a[0] = j.pos[0] - 0.05 * T.scale; b[0] = j.pos[0] + 0.05 * T.scale; a[1] = 0; a[2] = j.pos[2] - 0.08 * T.scale; b[2] = j.pos[2] + 0.18 * T.scale; }
      return { foot, off: v3.sub([(a[0] + b[0]) / 2, a[1], (a[2] + b[2]) / 2], j.pos), long: (b[2] - a[2]) / half, wide: (b[0] - a[0]) / half };
    });
    const at = poseStrips(strips, seconds, find), r = at && retarget(T, at.pose);
    return { feet: soles.map((q) => { const j = S.joints[q.foot], turn = r ? quat.mul(r.W[q.foot], quat.conj(j.rot)) : [0, 0, 0, 1], p = v3.add(r ? r.P[q.foot] : j.pos, quat.rotate(turn, q.off)); return { at: p.map((x, k) => (x - centre[k]) / half), dir: quat.rotate(turn, [0, 0, 1]), long: q.long, wide: q.wide }; }), travel: { x: 0, z: at ? (at.travel * T.scale) / half : 0, turn: 0 } };
  }
  return { humanoid, clips, count: n, joints: S.joints, scale: T.scale, target: T, centre, half, poseAt, bonesAt, skinAt, feetAt };
}
