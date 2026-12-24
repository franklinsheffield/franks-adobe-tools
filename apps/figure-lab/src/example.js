// A finished, rigged character from a .glb (the Example cast, or any humanoid file) made into a Figure Lab figure,
// so the motion library, puppet posing, keyframes and GLB / VRM export all work on it as on a drawn figure.
// The file's own skeleton is boiled down to Figure Lab's 15 humanoid bones: shoulders, necks, fingers, IK targets and
// extra spine bones hand their skin to the nearest bone that stays. Rest rotations become identity (bones keep only
// their places), which is how Figure Lab rigs work. Materials become one texture: the file's first image on top and
// a strip of flat colours below it. No three.js and no window: the page paints the texture from `paint`.
import { v3, mat4 } from "./geom.js";
import { openGLB, readSkeleton, roleOfBone } from "./motion/character.js";

// texture: the file's image in the top 1024 x 896 and 64 px colour cells below it, or only 128 px colour cells.
// Big cells keep each colour clean when the texture is shrunk (mipmaps), here and in any app the GLB goes to.
export const TEX = 1024, IMAGE_H = 896;
const cellsFor = (image) => (image ? { size: 64, y0: IMAGE_H, cols: 16, max: 32 } : { size: 128, y0: 0, cols: 8, max: 64 });
const LIMB = { upperarm: "UpperArm", lowerarm: "LowerArm", hand: "Hand", upperleg: "UpperLeg", lowerleg: "LowerLeg", foot: "Foot" };
const SPINE = new Set(["spine", "chest", "upperChest", "midChest"]);
const KEEP = ["hips", "spine", "chest", "head", "leftUpperArm", "leftLowerArm", "leftHand", "rightUpperArm", "rightLowerArm", "rightHand", "leftUpperLeg", "leftLowerLeg", "leftFoot", "rightUpperLeg", "rightLowerLeg", "rightFoot"];

// bone names Figure Lab knows (VRM, Mixamo, Unreal, Rigify) plus Quaternius-style names: Hips, Abdomen, Torso, Chest, UpperArm.L
export function exampleRole(name) {
  const r = roleOfBone(name); if (r) return r;
  const n = name.replace(/^.*[:|]/, "").toLowerCase(), m = /^(upperarm|lowerarm|hand|upperleg|lowerleg|foot)[._]([lr])$/.exec(n);
  if (m) return (m[2] === "l" ? "left" : "right") + LIMB[m[1]];
  return { abdomen: "spine", torso: "chest", chest: "upperChest", spine: "spine" }[n] || null;
}

const toSRGB = (c) => Math.round(255 * Math.min(1, Math.max(0, c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)));
const localMatrix = (n) => { if (n.matrix) return n.matrix; const m = mat4.fromTR(n.translation || [0, 0, 0], n.rotation || [0, 0, 0, 1]), s = n.scale || [1, 1, 1]; for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) m[c * 4 + r] *= s[c]; return m; };

export function exampleFigure(bytes, { height = 1.75 } = {}) {
  const file = openGLB(bytes), { json, read } = file, nodes = json.nodes;
  // every node's world matrix, and its parent
  const parentOf = nodes.map(() => -1); nodes.forEach((n, i) => (n.children || []).forEach((c) => { parentOf[c] = i; }));
  const world = []; const W = (i) => world[i] || (world[i] = parentOf[i] >= 0 ? mat4.mul(W(parentOf[i]), localMatrix(nodes[i])) : localMatrix(nodes[i]));
  const prims = []; const visit = (i) => { const n = nodes[i]; if (n.mesh !== undefined) for (const pr of json.meshes[n.mesh].primitives) if (pr.mode === undefined || pr.mode === 4) prims.push({ pr, node: i }); (n.children || []).forEach(visit); };
  json.scenes[json.scene || 0].nodes.forEach(visit);
  const skinIds = [...new Set(prims.map((p) => nodes[p.node].skin).filter((s) => s !== undefined))];
  if (!skinIds.length) throw new Error("This model has no bones.");
  // one skeleton, though each mesh may carry its own skin of it
  const allJoints = [...new Set(skinIds.flatMap((k) => json.skins[k].joints))], S = readSkeleton(file, { joints: allJoints });
  if (S.joints.filter((j) => j.parent < 0).length > 1 && skinIds.length > 1) throw new Error("This model has more than one skeleton.");
  S.joints.forEach((j) => { j.role = exampleRole(j.name) || j.role; });

  // the 15 (or 16) bones that stay
  const at = {}; S.joints.forEach((j, i) => { if (j.role && at[j.role] === undefined) at[j.role] = i; });
  const ancestors = (i) => { const out = []; for (let k = S.joints[i].parent; k >= 0; k = S.joints[k].parent) out.push(k); return out; };
  const arm = at.leftUpperArm !== undefined ? at.leftUpperArm : at.rightUpperArm;
  const spineUp = arm !== undefined ? ancestors(arm).filter((k) => SPINE.has(S.joints[k].role)) : []; // nearest first
  if (spineUp.length) { S.joints.forEach((j) => { if (SPINE.has(j.role)) j.role = null; }); S.joints[spineUp[0]].role = "chest"; if (spineUp.length > 1) S.joints[spineUp[spineUp.length > 2 ? Math.floor(spineUp.length / 2) : 1]].role = "spine"; }
  const role2 = {}; S.joints.forEach((j, i) => { if (KEEP.includes(j.role) && role2[j.role] === undefined) role2[j.role] = i; });
  const need = ["hips", "head", "leftUpperArm", "leftLowerArm", "rightUpperArm", "rightLowerArm", "leftUpperLeg", "leftLowerLeg", "leftFoot", "rightUpperLeg", "rightLowerLeg", "rightFoot"].filter((r) => role2[r] === undefined);
  if (need.length) throw new Error("This model is not a two-armed, two-legged figure (no " + need.join(", ") + ").");
  const roles = KEEP.filter((r) => role2[r] !== undefined);
  // Figure Lab's parents, whatever the file had (IK feet hanging off the root, legs hanging off a "Body" bone)
  const PARENT = { spine: "hips", chest: "spine", head: "chest", leftUpperArm: "chest", rightUpperArm: "chest", leftLowerArm: "leftUpperArm", rightLowerArm: "rightUpperArm", leftHand: "leftLowerArm", rightHand: "rightLowerArm",
    leftUpperLeg: "hips", rightUpperLeg: "hips", leftLowerLeg: "leftUpperLeg", rightLowerLeg: "rightUpperLeg", leftFoot: "leftLowerLeg", rightFoot: "rightLowerLeg" };
  const par = (r) => { let p = PARENT[r]; while (p && !roles.includes(p)) p = PARENT[p]; return p || null; };
  // each skeleton bone's skin goes to itself if kept, else to its nearest kept ancestor; bones above the hips go to the hips
  const keptOf = S.joints.map((_, i) => { for (let k = i; k >= 0; k = S.joints[k].parent) { const r = S.joints[k].role; if (roles.includes(r) && role2[r] === k) return roles.indexOf(r); } return 0; });
  const nodeToKept = new Map(); S.index.forEach((s, node) => nodeToKept.set(node, keptOf[s]));

  // the rest-pose mesh, all primitives in one
  const restOf = new Map(); // per skin: joint k -> (bone world) x (inverse bind)
  const restMats = (si) => { if (!restOf.has(si)) { const sk = json.skins[si], ibm = sk.inverseBindMatrices !== undefined ? read(sk.inverseBindMatrices) : null; restOf.set(si, sk.joints.map((node, k) => mat4.mul(S.world[S.index.get(node)], ibm ? Array.from(ibm.subarray(k * 16, k * 16 + 16)) : mat4.id()))); } return restOf.get(si); };
  const pos = [], nrm = [], uv = [], idx = [], jw = [], mats = [], images = [];
  const matCell = new Map();
  const cellFor = (mi) => { if (!matCell.has(mi)) { const m = json.materials && json.materials[mi], f = (m && m.pbrMetallicRoughness && m.pbrMetallicRoughness.baseColorFactor) || [0.8, 0.8, 0.8, 1]; matCell.set(mi, mats.length); mats.push(f.slice(0, 3).map(toSRGB)); } return matCell.get(mi); };
  // the first image any material uses (one is enough for the files we ship); every other material is a flat colour
  const texSource = (pr) => { const m = pr.material !== undefined && json.materials ? json.materials[pr.material] : null, tx = m && m.pbrMetallicRoughness && m.pbrMetallicRoughness.baseColorTexture, T = tx && json.textures[tx.index];
    return T && pr.attributes.TEXCOORD_0 !== undefined ? (T.source !== undefined ? T.source : T.extensions && T.extensions.EXT_texture_webp ? T.extensions.EXT_texture_webp.source : undefined) : undefined; };
  const firstImage = prims.map((p) => texSource(p.pr)).find((x) => x !== undefined), C = cellsFor(firstImage !== undefined);
  if (firstImage !== undefined) images.push(firstImage);
  for (const { pr, node } of prims) {
    const A = pr.attributes, P = read(A.POSITION), N = A.NORMAL !== undefined ? read(A.NORMAL) : null, n = P.length / 3, base = pos.length / 3;
    const UVs = A.TEXCOORD_0 !== undefined ? read(A.TEXCOORD_0) : null;
    const img = firstImage !== undefined && texSource(pr) === firstImage ? 0 : -1;
    const cell = img < 0 ? Math.min(C.max - 1, cellFor(pr.material)) : -1, cu = cell >= 0 ? ((cell % C.cols) + 0.5) * C.size / TEX : 0, cv = cell >= 0 ? (C.y0 + (Math.floor(cell / C.cols) + 0.5) * C.size) / TEX : 0;
    const skinned = A.JOINTS_0 !== undefined && nodes[node].skin !== undefined, J = skinned ? read(A.JOINTS_0) : null, Wt = skinned ? read(A.WEIGHTS_0) : null;
    const skin = skinned ? json.skins[nodes[node].skin] : null, RM = skinned ? restMats(nodes[node].skin) : null;
    // a mesh that is not skinned (a helmet parented to the head bone) rides on its nearest bone
    let rigid = 0; if (!skinned) for (let k = node; k >= 0; k = parentOf[k]) if (nodeToKept.has(k)) { rigid = nodeToKept.get(k); break; }
    const M = W(node);
    for (let v = 0; v < n; v++) {
      const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2], a = N ? N[v * 3] : 0, b = N ? N[v * 3 + 1] : 1, c = N ? N[v * 3 + 2] : 0;
      let o, on;
      if (skinned) {
        o = [0, 0, 0]; on = [0, 0, 0]; let sum = 0;
        for (let k = 0; k < 4; k++) { const w = Wt[v * 4 + k]; if (!w) continue; const R = RM[J[v * 4 + k]]; sum += w; const p = mat4.point(R, [x, y, z]), d = mat4.dir(R, [a, b, c]); for (let q = 0; q < 3; q++) { o[q] += w * p[q]; on[q] += w * d[q]; } }
        o = v3.scale(o, 1 / (sum || 1));
      } else { o = mat4.point(M, [x, y, z]); on = mat4.dir(M, [a, b, c]); }
      on = v3.norm(on); pos.push(...o); nrm.push(...on);
      if (img >= 0) uv.push(Math.min(1, Math.max(0, UVs[v * 2])), Math.min(1, Math.max(0, UVs[v * 2 + 1])) * IMAGE_H / TEX); else uv.push(cu, cv);
      // skin, moved onto the kept bones and merged
      const acc = new Map();
      if (skinned) for (let k = 0; k < 4; k++) { const w = Wt[v * 4 + k]; if (!w) continue; const kj = nodeToKept.get(skin.joints[J[v * 4 + k]]) || 0; acc.set(kj, (acc.get(kj) || 0) + w); }
      if (!acc.size) acc.set(rigid, 1); // unweighted vertices ride on their nearest bone (or the hips)
      const top = [...acc].sort((p, q) => q[1] - p[1]).slice(0, 4), s = top.reduce((t, e) => t + e[1], 0) || 1;
      for (let k = 0; k < 4; k++) jw.push(top[k] ? top[k][0] : 0, top[k] ? top[k][1] / s : 0);
    }
    if (pr.indices !== undefined) for (const i of read(pr.indices)) idx.push(base + i); else for (let i = 0; i < n; i++) idx.push(base + i);
  }

  // stand it on the floor at the origin, `height` metres tall
  const nv = pos.length / 3, mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i++) { const k = i % 3; mn[k] = Math.min(mn[k], pos[i]); mx[k] = Math.max(mx[k], pos[i]); }
  const s = height / ((mx[1] - mn[1]) || 1), off = [-(mn[0] + mx[0]) / 2, -mn[1], -(mn[2] + mx[2]) / 2];
  const place = (p) => [(p[0] + off[0]) * s, (p[1] + off[1]) * s, (p[2] + off[2]) * s];
  const P = new Float32Array(pos.length); for (let v = 0; v < nv; v++) P.set(place([pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]]), v * 3);
  const skinJ = new Uint16Array(nv * 4), skinW = new Float32Array(nv * 4); for (let i = 0; i < nv * 4; i++) { skinJ[i] = jw[i * 2]; skinW[i] = jw[i * 2 + 1]; }

  // the rig, in the shape buildRig makes: parts body, head, arms, legs; chains; where each chain ends
  const PART = (r) => (r === "head" ? 1 : /^left(UpperArm|LowerArm|Hand)$/.test(r) ? 2 : /^right(UpperArm|LowerArm|Hand)$/.test(r) ? 3 : /^left/.test(r) ? 4 : /^right/.test(r) ? 5 : 0);
  const joints = roles.map((r) => ({ name: r, role: r, parent: -1, pos: place(S.joints[role2[r]].pos), part: PART(r) }));
  joints.forEach((j) => { const p = par(j.role); j.parent = p ? roles.indexOf(p) : -1; });
  const chains = [0, 1, 2, 3, 4, 5].map((p) => joints.map((j, i) => (j.part === p ? i : -1)).filter((i) => i >= 0));
  // a chain's end: the farthest skin of its last bone along the bone, or the top of the head
  const own = new Int32Array(nv); for (let v = 0; v < nv; v++) { let b = 0; for (let k = 1; k < 4; k++) if (skinW[v * 4 + k] > skinW[v * 4 + b]) b = k; own[v] = skinJ[v * 4 + b]; }
  const reach = (ji, dir) => { const o = joints[ji].pos; let best = 0; for (let v = 0; v < nv; v++) if (own[v] === ji) best = Math.max(best, v3.dot(v3.sub([P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], o), dir)); return v3.add(o, v3.scale(dir, best || 0.08)); };
  const endPos = chains.map((ch, p) => {
    const last = ch[ch.length - 1], j = joints[last];
    if (p === 0) return joints[roles.indexOf("head")].pos.slice();
    if (p === 1) return reach(last, [0, 1, 0]);
    if (p === 4 || p === 5) return reach(last, [0, 0, 1]);
    return reach(last, v3.norm(v3.sub(j.pos, joints[j.parent].pos)));
  });
  chains.forEach((ch, p) => { ch.end = endPos[p]; });
  const rig = { joints, chains, endPos, parent: [-1, 0, 0, 0, 0, 0], roles: ["body", "head", "arm", "arm", "leg", "leg"], root: 0, sides: [null, null, "left", "right", "left", "right"] };

  const mesh = { pos: P, nrm: Float32Array.from(nrm), uv: Float32Array.from(uv), idx: Uint32Array.from(idx), frame: { layout: "example", texW: TEX, texH: TEX } };
  const im = images.length ? json.images[images[0]] : null;
  const image = im && im.bufferView !== undefined ? imageBlob(bytes, json, im.bufferView, im.mimeType || "image/png") : null;
  return { mesh, rig, skin: { joints: skinJ, weights: skinW }, paint: { colors: mats, image }, height };
}

// the bytes of an image stored inside the .glb
function imageBlob(bytes, json, bufferView, mime) {
  const u = ArrayBuffer.isView(bytes) ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength) : new Uint8Array(bytes), dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  let off = 12, bin = null; while (off + 8 <= u.length) { const n = dv.getUint32(off, true), type = dv.getUint32(off + 4, true); if (type === 0x004e4942) { bin = u.subarray(off + 8, off + 8 + n); break; } off += 8 + n; }
  const bv = json.bufferViews[bufferView]; return { bytes: bin.slice(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength), mime };
}

// paint the texture onto a 2D canvas context (the page passes a decoded image, if there is one)
export function paintTexture(g, paint, decoded = null) {
  const C = cellsFor(!!paint.image);
  g.fillStyle = "#808080"; g.fillRect(0, 0, TEX, TEX);
  if (decoded) g.drawImage(decoded, 0, 0, TEX, IMAGE_H);
  paint.colors.slice(0, C.max).forEach((c, k) => { g.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`; g.fillRect((k % C.cols) * C.size, C.y0 + Math.floor(k / C.cols) * C.size, C.size, C.size); });
}
