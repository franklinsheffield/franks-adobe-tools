// Figure Lab export: binary glTF 2.0 (.glb) with mesh, skin, texture and animations, and VRM 1.0 avatars
// (the same file plus the VRMC_vrm extension: humanoid bone map + licence meta, rest pose T-pose, facing +Z).
import { mat4, quat, v3 } from "./geom.js";
import { bake } from "./anim.js";
import { HUMANOID_REQUIRED, humanoidMissing } from "./rig.js";

const enc = new TextEncoder();
const pad4 = (n) => (4 - (n % 4)) % 4;

class Bin {
  constructor() { this.parts = []; this.len = 0; this.views = []; this.accessors = []; }
  view(bytes, target) {
    const off = this.len; this.parts.push(bytes); this.len += bytes.byteLength;
    const p = pad4(this.len); if (p) { this.parts.push(new Uint8Array(p)); this.len += p; }
    const v = { buffer: 0, byteOffset: off, byteLength: bytes.byteLength }; if (target) v.target = target;
    this.views.push(v); return this.views.length - 1;
  }
  accessor(arr, type, componentType, opts = {}) {
    const bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
    const a = { bufferView: this.view(bytes.slice(), opts.target), componentType, count: opts.count, type };
    if (opts.minmax) { a.min = opts.minmax[0]; a.max = opts.minmax[1]; }
    if (opts.normalized) a.normalized = true;
    this.accessors.push(a); return this.accessors.length - 1;
  }
  bytes() { const out = new Uint8Array(this.len); let o = 0; for (const p of this.parts) { out.set(p, o); o += p.byteLength; } return out; }
}

function minmax(arr, k) {
  const mn = Array(k).fill(Infinity), mx = Array(k).fill(-Infinity);
  for (let i = 0; i < arr.length; i += k) for (let c = 0; c < k; c++) { mn[c] = Math.min(mn[c], arr[i + c]); mx[c] = Math.max(mx[c], arr[i + c]); }
  return [mn, mx];
}

// Bake a T-pose: arms rotated to point straight out along +-X (VRM rest pose). Returns new mesh positions/normals and joint positions.
export function tPose(mesh, rig, skin) {
  const pose = { rot: {}, root: [0, 0, 0] };
  const J = rig.joints.map((j) => ({ ...j, pos: j.pos.slice() }));
  const world = rig.joints.map(() => quat.id());
  // per joint world rotation; aim upper arms sideways, lower arms / hands straight (relative to upper)
  const aimOf = { leftUpperArm: [1, 0, 0], rightUpperArm: [-1, 0, 0] };
  rig.joints.forEach((j, i) => {
    const pw = j.parent >= 0 ? world[j.parent] : quat.id();
    let w = pw;
    if (aimOf[j.role]) {
      const kid = rig.joints.findIndex((k) => k.parent === i);
      const rest = kid >= 0 ? v3.sub(rig.joints[kid].pos, j.pos) : [aimOf[j.role][0], 0, 0];
      w = quat.between(rest, aimOf[j.role]);
    } else if (j.role === "leftLowerArm" || j.role === "rightLowerArm" || j.role === "leftHand" || j.role === "rightHand") {
      // straighten the elbow: same rotation as the arm direction change for the forearm itself
      const kid = rig.joints.findIndex((k) => k.parent === i);
      const end = kid >= 0 ? rig.joints[kid].pos : (rig.endPos && rig.endPos[j.part]) || null;
      if (end) w = quat.between(v3.sub(end, j.pos), j.role.startsWith("left") ? [1, 0, 0] : [-1, 0, 0]);
    }
    world[i] = w;
    pose.rot[j.name] = quat.normalize(quat.mul(quat.conj(pw), w));
  });
  // world matrices for the T pose
  const M = [];
  rig.joints.forEach((j, i) => {
    const t = j.parent >= 0 ? v3.sub(j.pos, rig.joints[j.parent].pos) : j.pos;
    const L = mat4.fromTR(t, pose.rot[j.name]); M[i] = j.parent >= 0 ? mat4.mul(M[j.parent], L) : L;
  });
  const S = M.map((m, i) => mat4.mul(m, mat4.fromTR(v3.scale(rig.joints[i].pos, -1), quat.id())));
  const n = mesh.pos.length / 3, pos = new Float32Array(mesh.pos.length), nrm = new Float32Array(mesh.nrm.length);
  for (let v = 0; v < n; v++) {
    const p = [mesh.pos[v * 3], mesh.pos[v * 3 + 1], mesh.pos[v * 3 + 2]], q = [mesh.nrm[v * 3], mesh.nrm[v * 3 + 1], mesh.nrm[v * 3 + 2]];
    let o = [0, 0, 0], on = [0, 0, 0];
    for (let k = 0; k < 4; k++) { const w = skin.weights[v * 4 + k]; if (!w) continue; const m = S[skin.joints[v * 4 + k]]; o = v3.add(o, v3.scale(mat4.point(m, p), w)); on = v3.add(on, v3.scale(mat4.dir(m, q), w)); }
    on = v3.norm(on); pos.set(o, v * 3); nrm.set(on, v * 3);
  }
  M.forEach((m, i) => { J[i].pos = [m[12], m[13], m[14]]; });
  const endPos = (rig.endPos || []).map((e, pi) => {
    if (!e) return e; const ch = rig.chains[pi]; const last = ch[ch.length - 1];
    return mat4.point(S[last], e);
  });
  return { mesh: { ...mesh, pos, nrm }, rig: { ...rig, joints: J, endPos }, turned: world };
}

// Mixamo bone names (character's own left/right, like VRM), so Mixamo / Unity / Unreal / Blender retargeting
// recognise the skeleton. Bones without a humanoid role keep Figure Lab's names.
export const MIXAMO = {
  hips: "Hips", spine: "Spine", chest: "Spine1", neck: "Neck", head: "Head",
  leftUpperArm: "LeftArm", leftLowerArm: "LeftForeArm", leftHand: "LeftHand", rightUpperArm: "RightArm", rightLowerArm: "RightForeArm", rightHand: "RightHand",
  leftUpperLeg: "LeftUpLeg", leftLowerLeg: "LeftLeg", leftFoot: "LeftFoot", rightUpperLeg: "RightUpLeg", rightLowerLeg: "RightLeg", rightFoot: "RightFoot"
};
const FINGER = /^(left|right)(Thumb|Index|Middle|Ring|Little)(Metacarpal|Proximal|Intermediate|Distal)$/;
function mixamoOf(role) {
  if (MIXAMO[role]) return MIXAMO[role];
  const f = FINGER.exec(role || ""); if (!f) return null;
  const n = f[2] === "Little" ? "Pinky" : f[2], k = f[2] === "Thumb" ? { Metacarpal: 1, Proximal: 2, Distal: 3 }[f[3]] : { Proximal: 1, Intermediate: 2, Distal: 3 }[f[3]];
  return (f[1] === "left" ? "Left" : "Right") + "Hand" + n + k;
}
export const boneName = (j, names) => { const m = names === "mixamo" && j.role ? mixamoOf(j.role) : null; return m ? "mixamorig:" + m : j.name; };

// a pose made for the drawn rest pose, said again for the T-pose rest (turned = each joint's world turn into the T-pose)
function poseFromTPose(rig, pose, turned) {
  const W = [], rot = {};
  rig.joints.forEach((j, i) => { const l = pose.rot[j.name] || quat.id(); W[i] = j.parent >= 0 ? quat.mul(W[j.parent], l) : l; });
  const N = W.map((w, i) => quat.mul(w, quat.conj(turned[i])));
  rig.joints.forEach((j, i) => { rot[j.name] = quat.normalize(j.parent >= 0 ? quat.mul(quat.conj(N[j.parent]), N[i]) : N[i]); });
  return { rot, root: pose.root };
}

// opts: { name, texture: Uint8Array PNG, clips: [], vrm: { author } , fps, boneNames: "figure" | "mixamo" }
export function writeGLB(mesh, rig, skin, opts = {}) {
  let turned = null;
  if (opts.vrm) {
    const missing = humanoidMissing(rig);
    if (missing.length) throw new Error("VRM needs a humanoid rig. Missing: " + missing.join(", "));
    ({ mesh, rig, turned } = tPose(mesh, rig, skin));
  }
  const b = new Bin(), n = mesh.pos.length / 3;
  const ARRAY = 34962, ELEMENT = 34963, FLOAT = 5126, U16 = 5123, U32 = 5125, U8 = 5121;
  const POS = b.accessor(mesh.pos, "VEC3", FLOAT, { count: n, minmax: minmax(mesh.pos, 3), target: ARRAY });
  const NRM = b.accessor(mesh.nrm, "VEC3", FLOAT, { count: n, target: ARRAY });
  const UV = b.accessor(mesh.uv, "VEC2", FLOAT, { count: n, target: ARRAY });
  const big = n > 65535, idx = big ? new Uint32Array(mesh.idx) : new Uint16Array(mesh.idx);
  const IDX = b.accessor(idx, "SCALAR", big ? U32 : U16, { count: idx.length, target: ELEMENT });
  const j8 = rig.joints.length < 256, jarr = j8 ? new Uint8Array(skin.joints) : new Uint16Array(skin.joints);
  const JNT = b.accessor(jarr, "VEC4", j8 ? U8 : U16, { count: n, target: ARRAY });
  // weights must sum to 1 exactly-ish
  const W = new Float32Array(skin.weights);
  for (let v = 0; v < n; v++) { const s = W[v * 4] + W[v * 4 + 1] + W[v * 4 + 2] + W[v * 4 + 3] || 1; for (let k = 0; k < 4; k++) W[v * 4 + k] /= s; }
  const WGT = b.accessor(W, "VEC4", FLOAT, { count: n, target: ARRAY });
  // nodes: 0 = skinned mesh (a scene root, as glTF asks), 1.. = joints
  const JB = 1, nodes = [{ name: opts.name || "Figure", mesh: 0, skin: 0 }];
  rig.joints.forEach((j) => {
    const t = j.parent >= 0 ? v3.sub(j.pos, rig.joints[j.parent].pos) : j.pos;
    const node = { name: boneName(j, opts.boneNames), translation: t.map((x) => Math.round(x * 1e6) / 1e6) };
    const kids = rig.joints.map((k, i) => (k.parent === rig.joints.indexOf(j) ? JB + i : -1)).filter((x) => x >= 0);
    if (kids.length) node.children = kids;
    nodes.push(node);
  });
  const ibm = new Float32Array(rig.joints.length * 16);
  rig.joints.forEach((j, i) => ibm.set(mat4.fromTR(v3.scale(j.pos, -1), quat.id()), i * 16));
  const IBM = b.accessor(ibm, "MAT4", FLOAT, { count: rig.joints.length });
  const gltf = {
    asset: { version: "2.0", generator: "Figure Lab 0.2" },
    scene: 0, scenes: [{ name: opts.name || "Figure", nodes: [0, JB + rig.joints.findIndex((j) => j.parent < 0)] }], nodes,
    meshes: [{ name: opts.name || "Figure", primitives: [{ attributes: { POSITION: POS, NORMAL: NRM, TEXCOORD_0: UV, JOINTS_0: JNT, WEIGHTS_0: WGT }, indices: IDX, material: 0 }] }],
    skins: [{ name: "Rig", inverseBindMatrices: IBM, joints: rig.joints.map((_, i) => JB + i), skeleton: JB + rig.joints.findIndex((j) => j.parent < 0) }],
    materials: [{ name: "Drawing", pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.85, baseColorFactor: [1, 1, 1, 1] } }]
  };
  if (opts.texture) {
    const iv = b.view(opts.texture);
    gltf.images = [{ name: "drawing", bufferView: iv, mimeType: "image/png" }];
    gltf.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }];
    gltf.textures = [{ source: 0, sampler: 0 }];
    gltf.materials[0].pbrMetallicRoughness.baseColorTexture = { index: 0 };
  }
  // animations
  const clips = (opts.clips || []).filter((c) => c.keys && c.keys.length);
  if (clips.length) {
    gltf.animations = clips.map((clip) => {
      const { times, frames: drawn } = bake(rig, clip, opts.fps || 30), frames = turned ? drawn.map((f) => poseFromTPose(rig, f, turned)) : drawn;
      const T = b.accessor(new Float32Array(times), "SCALAR", FLOAT, { count: times.length, minmax: [[times[0]], [times[times.length - 1]]] });
      const samplers = [], channels = [];
      const used = new Set(); frames.forEach((f) => Object.keys(f.rot).forEach((k) => used.add(k)));
      rig.joints.forEach((j, i) => {
        if (!used.has(j.name)) return;
        const out = new Float32Array(times.length * 4);
        let prev = null;
        frames.forEach((f, k) => { let q = f.rot[j.name] || [0, 0, 0, 1]; if (prev && prev[0] * q[0] + prev[1] * q[1] + prev[2] * q[2] + prev[3] * q[3] < 0) q = q.map((x) => -x); out.set(q, k * 4); prev = q; });
        samplers.push({ input: T, output: b.accessor(out, "VEC4", FLOAT, { count: times.length }), interpolation: "LINEAR" });
        channels.push({ sampler: samplers.length - 1, target: { node: JB + i, path: "rotation" } });
      });
      const ri = rig.joints.findIndex((j) => j.parent < 0);
      if (frames.some((f) => f.root && (f.root[0] || f.root[1] || f.root[2]))) {
        const out = new Float32Array(times.length * 3); frames.forEach((f, k) => out.set(v3.add(rig.joints[ri].pos, f.root || [0, 0, 0]), k * 3));
        samplers.push({ input: T, output: b.accessor(out, "VEC3", FLOAT, { count: times.length }), interpolation: "LINEAR" });
        channels.push({ sampler: samplers.length - 1, target: { node: JB + ri, path: "translation" } });
      }
      return { name: clip.name, samplers, channels };
    }).filter((a) => a.channels.length);
    if (!gltf.animations.length) delete gltf.animations;
  }
  if (opts.vrm) {
    const humanBones = {};
    rig.joints.forEach((j, i) => { if (j.role && (HUMANOID_REQUIRED.includes(j.role) || j.role === "chest" || FINGER.test(j.role))) humanBones[j.role] = { node: JB + i }; });
    gltf.extensionsUsed = ["VRMC_vrm"];
    gltf.extensions = { VRMC_vrm: {
      specVersion: "1.0",
      meta: { name: opts.name || "Figure", version: "1", authors: [opts.vrm.author || "Figure Lab artist"], licenseUrl: "https://vrm.dev/licenses/1.0/",
        avatarPermission: "onlyAuthor", allowExcessivelyViolentUsage: false, allowExcessivelySexualUsage: false, commercialUsage: "personalNonProfit",
        allowPoliticalOrReligiousUsage: false, allowAntisocialOrHateUsage: false, creditNotation: "required", allowRedistribution: false, modification: "prohibited" },
      humanoid: { humanBones }
    } };
  }
  gltf.buffers = [{ byteLength: b.len }];
  gltf.bufferViews = b.views; gltf.accessors = b.accessors;
  const bin = b.bytes();
  let json = enc.encode(JSON.stringify(gltf)); const jp = pad4(json.length);
  if (jp) { const j2 = new Uint8Array(json.length + jp); j2.set(json); j2.fill(0x20, json.length); json = j2; }
  const total = 12 + 8 + json.length + 8 + bin.length, out = new Uint8Array(total), dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, json.length, true); dv.setUint32(16, 0x4e4f534a, true); out.set(json, 20);
  dv.setUint32(20 + json.length, bin.length, true); dv.setUint32(24 + json.length, 0x004e4942, true); out.set(bin, 28 + json.length);
  return out;
}

// read the JSON chunk back (tests, and importing our own files)
export function readGLBJson(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), jl = dv.getUint32(12, true);
  return JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jl)));
}
