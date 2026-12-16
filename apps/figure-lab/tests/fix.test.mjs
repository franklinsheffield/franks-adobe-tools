// Figure Lab 0.2 (C): hand fix with finger bones, face fix
import test from "node:test";
import assert from "node:assert/strict";
import * as C from "../src/clean.js";
import { fixHands, addFingerBones, fingerWeights, fixFace, makeHand, measureHand } from "../src/fix.js";
import { projectViews } from "../src/project.js";
import { assignParts } from "../src/carve.js";
import { skinWeights } from "../src/rig.js";
import { writeGLB, readGLBJson } from "../src/glb.js";
import { pip } from "./helpers.mjs";

const P = pip(), raw = C.cleanUp({ pos: P.mesh.pos, idx: P.mesh.idx }, { cells: 128 });

test("makeHand: palm + 5 fingers + thumb fingers list, all along the arm", () => {
  const H = measureHand(raw, [0.3, 0.8, 0], [1, -1, 0]);
  assert.ok(H.r > 0 && H.L > H.r);
  for (const [style, n] of [["mitten", 2], ["four", 4], ["five", 5]]) assert.equal(makeHand(H, style, "left").fingers.length, n, style);
});

test("fixHands: closed mesh, finger bones, finger skinning, Mixamo + VRM finger names", () => {
  const r = fixHands(raw, P.rig, "five", 128);
  assert.ok(C.stats(r.mesh).closed); assert.equal(r.fingers.length, 10); assert.equal(r.anchors.length, 2);
  const rig = addFingerBones(P.rig, r.fingers, P.mesh.frame);
  assert.equal(rig.joints.length, P.rig.joints.length + 20);
  assert.equal(addFingerBones(rig, r.fingers, P.mesh.frame).joints.length, rig.joints.length, "running it twice doesn't stack bones");
  const m = projectViews(C.decimate(r.mesh, 12000), P.mesh.frame, {}, r.anchors); assignParts(m, P.parts);
  const sk = fingerWeights(m, rig, skinWeights(m, rig));
  let onFinger = 0; for (let v = 0; v < m.pos.length / 3; v++) if (rig.joints[sk.joints[v * 4]].finger) onFinger++;
  assert.ok(onFinger > 50, "finger vertices follow finger bones: " + onFinger);
  const names = readGLBJson(writeGLB(m, rig, sk, { boneNames: "mixamo" })).nodes.map((n) => n.name);
  for (const b of ["LeftHandIndex1", "LeftHandPinky2", "RightHandThumb1", "RightHandThumb2"]) assert.ok(names.includes("mixamorig:" + b), b);
  const bones = readGLBJson(writeGLB(m, rig, sk, { vrm: {} })).extensions.VRMC_vrm.humanoid.humanBones;
  for (const b of ["leftIndexProximal", "leftThumbMetacarpal", "rightLittleIntermediate"]) assert.ok(bones[b], b);
});

test("fixFace: only the head moves, the head becomes more symmetric", () => {
  const lop = { pos: Float32Array.from(raw.pos), idx: raw.idx }, neckY = P.rig.joints.find((j) => j.role === "head").pos[1];
  for (let i = 0; i < lop.pos.length; i += 3) if (lop.pos[i + 1] > neckY + 0.05 && lop.pos[i] > 0) lop.pos[i] *= 1.15;
  const f = fixFace(lop, P.rig);
  let moved = 0, below = 0, mn = 0, mx = 0, mn0 = 0, mx0 = 0;
  for (let i = 0; i < f.pos.length; i += 3) {
    const d = Math.abs(f.pos[i] - lop.pos[i]) + Math.abs(f.pos[i + 1] - lop.pos[i + 1]) + Math.abs(f.pos[i + 2] - lop.pos[i + 2]);
    if (d > 1e-6) { moved++; if (lop.pos[i + 1] < neckY - 0.05) below++; }
    if (lop.pos[i + 1] > neckY + 0.05) { mn = Math.min(mn, f.pos[i]); mx = Math.max(mx, f.pos[i]); mn0 = Math.min(mn0, lop.pos[i]); mx0 = Math.max(mx0, lop.pos[i]); }
  }
  assert.ok(moved > 100); assert.equal(below, 0, "body untouched");
  assert.ok(Math.abs(mx + mn) < Math.abs(mx0 + mn0) * 0.5, `asymmetry ${mx0 + mn0} -> ${mx + mn}`);
});
