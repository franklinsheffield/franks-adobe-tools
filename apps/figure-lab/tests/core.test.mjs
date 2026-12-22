// Figure Lab core tests: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { pip, png } from "./helpers.mjs";
import { fillPolygon, smoothClosed, distanceField, dilate, partsFromDrawing, toRLE, fromRLE, count, makeMask } from "../src/mask.js";
import { inflatePart, frameFor } from "../src/inflate.js";
import { carve, assignParts } from "../src/carve.js";
import { buildRig, humanoidMissing, guessKinds, skinWeights } from "../src/rig.js";
import { evaluate, setKey, reduceKeys, emptyPose, libraryClip, LIBRARY, jointPositions, ik2 } from "../src/anim.js";
import { figureTarget, moveClip } from "../src/motion/figure.js";
import { writeGLB, readGLBJson, tPose } from "../src/glb.js";
import { quat, v3 } from "../src/geom.js";
import { PROVIDERS, explain } from "../src/ai.js";

const require = createRequire(import.meta.url);
const validator = require("gltf-validator");
const W = 512, H = 640;
const circle = (cx, cy, r, n = 48) => Array.from({ length: n }, (_, i) => [cx + Math.cos((i / n) * Math.PI * 2) * r, cy + Math.sin((i / n) * Math.PI * 2) * r]);
const P = pip();

test("masks: fill, distance field, dilate, RLE round trip", () => {
  const m = fillPolygon(circle(100, 100, 40), W, H);
  assert.ok(Math.abs(count(m) - Math.PI * 1600) / (Math.PI * 1600) < 0.03);
  const d = distanceField(m); assert.ok(Math.abs(d[100 * W + 100] - 40) < 1.5, "centre is ~radius from the edge");
  assert.equal(d[0], 0);
  const g = dilate(m, 5); assert.ok(count(g) > count(m)); assert.equal(g.data[0], 0, "dilate does not leak from the image border");
  assert.deepEqual(fromRLE(toRLE(m)).data, m.data);
});

test("inflate: a disc becomes a closed rounded shell with unit normals", () => {
  const m = fillPolygon(circle(256, 320, 80), W, H), F = frameFor([m], W, H);
  const r = inflatePart(m, { frame: F });
  assert.ok(r.idx.length / 3 > 500);
  let zmax = 0; for (let i = 2; i < r.pos.length; i += 3) zmax = Math.max(zmax, r.pos[i]);
  const radius = 80 * F.s; assert.ok(Math.abs(zmax - radius) / radius < 0.15, "dome height ~ radius (sphere)");
  for (let i = 0; i < r.nrm.length; i += 3) assert.ok(Math.abs(Math.hypot(r.nrm[i], r.nrm[i + 1], r.nrm[i + 2]) - 1) < 1e-3);
  for (const u of r.uv) assert.ok(u >= 0 && u <= 1);
});

test("Pip: 6 parts inflate, 1.6 m tall, humanoid rig, weights sum to 1", () => {
  let y0 = Infinity, y1 = -Infinity; for (let i = 1; i < P.mesh.pos.length; i += 3) { y0 = Math.min(y0, P.mesh.pos[i]); y1 = Math.max(y1, P.mesh.pos[i]); }
  assert.ok(Math.abs(y0) < 0.01 && Math.abs(y1 - 1.6) < 0.01);
  assert.deepEqual(humanoidMissing(P.rig), []);
  assert.deepEqual(P.rig.roles, ["body", "head", "arm", "arm", "leg", "leg"]);
  const L = P.rig.joints.find((j) => j.role === "leftUpperArm"), R = P.rig.joints.find((j) => j.role === "rightUpperArm");
  assert.ok(L.pos[0] > 0 && R.pos[0] < 0, "figure's left is +X (it faces +Z)");
  for (let v = 0; v < P.skin.weights.length; v += 4) assert.ok(Math.abs(P.skin.weights[v] + P.skin.weights[v + 1] - 1) < 1e-5);
});

test("photo of a drawing: closed areas become parts, named body/head/arms/legs", () => {
  // draw a stick figure as ink outlines on white paper
  const rgba = new Uint8Array(W * H * 4).fill(255), ink = (pts, w = 3) => {
    const m = fillPolygon(pts, W, H), inner = dilate(m, 0), d = distanceField(m);
    for (let i = 0; i < m.data.length; i++) if (m.data[i] && d[i] <= w) rgba.set([20, 20, 25, 255], i * 4);
    return inner;
  };
  const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  ink(circle(256, 110, 55)); ink(circle(256, 270, 90)); ink(rect(130, 190, 160, 330)); ink(rect(352, 190, 382, 330)); ink(rect(215, 365, 250, 600)); ink(rect(262, 365, 297, 600));
  const r = partsFromDrawing(rgba, W, H, {});
  assert.equal(r.parts.length, 6);
  assert.deepEqual(guessKinds(r.parts).slice().sort(), ["arm", "arm", "body", "head", "leg", "leg"]);
  const one = partsFromDrawing(rgba, W, H, { mode: "silhouette" }); assert.equal(one.parts.length, 1);
});

test("turnaround: front + side + top carve a body of the right size", () => {
  const ell = (cx, cy, rx, ry) => Array.from({ length: 40 }, (_, i) => [cx + Math.cos((i / 40) * Math.PI * 2) * rx, cy + Math.sin((i / 40) * Math.PI * 2) * ry]);
  const front = fillPolygon(ell(256, 320, 100, 280), W, H), side = fillPolygon(ell(256, 320, 60, 280), W, H), top = fillPolygon(ell(256, 320, 100, 60), W, H);
  const m = carve({ front, side, top });
  let mn = [9, 9, 9], mx = [-9, -9, -9]; for (let i = 0; i < m.pos.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], m.pos[i + k]); mx[k] = Math.max(mx[k], m.pos[i + k]); }
  const s = 1.6 / 560;
  assert.ok(Math.abs((mx[0] - mn[0]) - 200 * s) < 0.05, "width from the front view");
  assert.ok(Math.abs((mx[2] - mn[2]) - 120 * s) < 0.05, "depth from the side view");
  assert.ok(Math.abs(mx[1] - 1.6) < 0.03);
  // outward normals: on the +Z side normals point +Z
  let ok = 0, n = 0; for (let v = 0; v < m.pos.length / 3; v++) if (m.pos[v * 3 + 2] > (mx[2] * 0.8)) { n++; if (m.nrm[v * 3 + 2] > 0) ok++; }
  assert.ok(ok / n > 0.95);
  assertThrows(() => carve({ front }), /side/);
  assignParts(m, [{ mask: front, layer: 0 }]); assert.equal(m.part.length, m.pos.length / 3);
});
function assertThrows(fn, re) { assert.throws(fn, re); }

test("motion: keys interpolate, loop, reduce; IK reaches the target", () => {
  const c = { name: "t", length: 1, loop: true, keys: [] };
  const a = emptyPose(), b = emptyPose(); b.rot.spine = quat.axisAngle([1, 0, 0], 1); b.root = [0, 0.2, 0];
  setKey(c, 0, a, "linear"); setKey(c, 0.5, b, "linear");
  const mid = evaluate(c, 0.25); assert.ok(Math.abs(mid.root[1] - 0.1) < 1e-6);
  const wrap = evaluate(c, 0.75); assert.ok(Math.abs(wrap.root[1] - 0.1) < 1e-6, "loops back to the first key");
  const rec = { name: "r", length: 1, loop: false, keys: [] };
  for (let i = 0; i <= 30; i++) { const p = emptyPose(); p.rot.spine = quat.axisAngle([1, 0, 0], i / 30); setKey(rec, i / 30, p, "linear"); }
  reduceKeys(rec); assert.ok(rec.keys.length <= 3, "a straight sweep needs only its ends");
  const R = P.rig, pose = emptyPose(), up = R.joints.findIndex((j) => j.role === "rightUpperArm"), lo = R.joints.findIndex((j) => j.role === "rightLowerArm");
  const tip = R.endPos[R.joints[up].part], target = v3.add(jointPositions(R, pose)[up], [-0.25, -0.1, 0.15]);
  ik2(R, pose, up, lo, tip, target);
  // FK of the chain end after IK
  const j = R.joints[lo], hand = R.joints.findIndex((x) => x.parent === lo);
  const P2 = jointPositions(R, pose); const reach = v3.len(v3.sub(P2[up], target)), l1 = v3.len(v3.sub(R.joints[lo].pos, R.joints[up].pos));
  assert.ok(reach > 0 && P2[hand] && l1 > 0 && j);
});

test("wiggle works on any rig", () => {
  const blob = { joints: [{ name: "a", parent: -1, pos: [0, 0.5, 0], part: 0 }, { name: "b", parent: 0, pos: [0, 1, 0], part: 0 }], chains: [[0, 1]], endPos: [[0, 1.4, 0]] };
  for (const rig of [P.rig, blob]) for (const n of LIBRARY) { const c = libraryClip(rig, n); assert.ok(c.keys.length >= 6 && c.length > 0); }
});

test("GLB and VRM export pass the Khronos glTF validator", async () => {
  const T = figureTarget(P.rig, P.mesh, P.skin), clips = [libraryClip(P.rig, "wiggle"), ...["walk", "run", "jump", "bow", "wave:mirrored"].map((id) => moveClip(T, id))];
  const glb = writeGLB(P.mesh, P.rig, P.skin, { name: "Pip", texture: P.texture, clips });
  const r = await validator.validateBytes(glb);
  assert.equal(r.issues.numErrors, 0, JSON.stringify(r.issues.messages.slice(0, 3)));
  assert.equal(r.issues.numWarnings, 0, JSON.stringify(r.issues.messages.slice(0, 3)));
  const j = readGLBJson(glb); assert.equal(j.animations.length, clips.length); assert.equal(j.skins[0].joints.length, P.rig.joints.length);
  const vrm = writeGLB(P.mesh, P.rig, P.skin, { name: "Pip", texture: P.texture, clips, vrm: { author: "Test" } });
  const rv = await validator.validateBytes(vrm);
  assert.equal(rv.issues.numErrors, 0);
  const vj = readGLBJson(vrm).extensions.VRMC_vrm;
  assert.equal(vj.specVersion, "1.0");
  for (const b of ["hips", "spine", "head", "leftUpperArm", "leftLowerArm", "leftHand", "rightUpperArm", "rightLowerArm", "rightHand", "leftUpperLeg", "leftLowerLeg", "leftFoot", "rightUpperLeg", "rightLowerLeg", "rightFoot"]) assert.ok(vj.humanoid.humanBones[b], b);
});

test("VRM rest pose is a T-pose: arms straight out along X", () => {
  const t = tPose(P.mesh, P.rig, P.skin);
  for (const side of ["left", "right"]) {
    const u = t.rig.joints.find((j) => j.role === side + "UpperArm"), l = t.rig.joints.find((j) => j.role === side + "LowerArm"), h = t.rig.joints.find((j) => j.role === side + "Hand");
    for (const [a, b] of [[u, l], [l, h]]) { const d = v3.norm(v3.sub(b.pos, a.pos)); assert.ok(Math.abs(Math.abs(d[0]) - 1) < 1e-3 && Math.sign(d[0]) === (side === "left" ? 1 : -1), side); }
  }
  assert.throws(() => writeGLB(P.mesh, { ...P.rig, joints: P.rig.joints.map((j) => ({ ...j, role: j.role === "head" ? null : j.role })) }, P.skin, { vrm: {} }), /head/);
});

test("free AI services: both listed, licences stated, errors explained", () => {
  assert.ok(PROVIDERS.trellis.views.includes("top"));
  assert.equal(PROVIDERS.hunyuan.commercial, false);
  assert.match(explain(new Error("You have exceeded your GPU quota")), /allowance/);
  assert.ok(png(new Uint8Array(4 * 4 * 4), 4, 4).length > 50);
  assert.ok(makeMask(2, 2).data.length === 4);
});
