// Motion library tests: the moves, the retargeting onto real characters, and the .glb player Pixel Scape uses.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { pip } from "./helpers.mjs";
import { PAGE } from "../src/sample.js";
import { fillPolygon, smoothClosed } from "../src/mask.js";
import { inflateCharacter } from "../src/inflate.js";
import { buildRig, skinWeights } from "../src/rig.js";
import { evaluate, jointPositions } from "../src/anim.js";
import { writeGLB } from "../src/glb.js";
import { quat, v3 } from "../src/geom.js";
import { allMoves, getMove, poseOf, poseStrips, GROUPS } from "../src/motion/library.js";
import { canonFK, ROLES, LEG, BONES } from "../src/motion/canon.js";
import { figureTarget, figurePose, moveClip, canMove } from "../src/motion/figure.js";
import { makeTarget, retarget } from "../src/motion/retarget.js";
import { loadCharacter, openGLB, roleOfBone } from "../src/motion/character.js";
import { captureClips, packClip, unpackClip, poseGap } from "../src/motion/capture.js";
import { bundle, OUT } from "../../../tools/sync-motion.mjs";
import fs from "node:fs";

const require = createRequire(import.meta.url);
// a long-legged, thin figure: the opposite of Pip
function lanky() {
  const limb = (a, b, r) => { const t = Math.atan2(b[1] - a[1], b[0] - a[0]), o = []; for (const [c, s] of [[a, 1], [b, -1]]) for (let i = 0; i <= 12; i++) { const q = t + (s * Math.PI) / 2 + (i / 12) * Math.PI; o.push([c[0] + Math.cos(q) * r, c[1] + Math.sin(q) * r]); } return o; };
  const egg = (x, y, w, h) => Array.from({ length: 40 }, (_, i) => [x + Math.cos((i / 20) * Math.PI) * w, y + Math.sin((i / 20) * Math.PI) * h]);
  const parts = [["body", egg(256, 220, 36, 80)], ["head", egg(256, 100, 28, 36)], ["arm", limb([216, 165], [176, 318], 11)], ["arm", limb([296, 165], [336, 318], 11)], ["leg", limb([238, 280], [230, 600], 14)], ["leg", limb([274, 280], [282, 600], 14)]]
    .map(([kind, o], i) => ({ kind, name: kind + i, layer: 0, mask: fillPolygon(smoothClosed(o), PAGE.w, PAGE.h) }));
  const mesh = inflateCharacter(parts), rig = buildRig(parts, mesh.frame, mesh.info); return { parts, mesh, rig, skin: skinWeights(mesh, rig) };
}
const P = pip(), L = lanky(), CAST = [["Pip", P], ["Lanky", L]].map(([name, f]) => ({ name, f, T: figureTarget(f.rig, f.mesh, f.skin) }));
const glb = (f, opt = {}) => writeGLB(f.mesh, f.rig, f.skin, { name: "x", ...opt });
const steps = (m, fps = 60) => Array.from({ length: Math.round(m.length * fps) }, (_, i) => i / fps);

test("every move: known group and licence, finite, unit rotations, no sudden flips, loops close", () => {
  assert.ok(allMoves().filter((m) => m.licence === "ours").length >= 50); assert.ok(allMoves().filter((m) => m.licence === "CC0 1.0").length >= 40, "the recorded clips are in the list");
  for (const m of allMoves()) {
    assert.ok(GROUPS.includes(m.group) && m.source && m.licence, m.id);
    let prev = null;
    for (const t of [...steps(m), m.loop ? 0 : m.length]) {
      const p = poseOf(m.id, t); for (const r of ROLES) assert.ok(Math.abs(Math.hypot(...p.q[r]) - 1) < 1e-6, m.id + " " + r); assert.ok([...p.hips, p.low].every(Number.isFinite));
      if (prev) assert.ok(poseGap(prev, p) < (m.licence === "ours" ? 40 : 60), // a real sword arm is that fast
         `${m.id} jumps ${poseGap(prev, p).toFixed(0)} degrees at ${t.toFixed(2)} s`);
      prev = p;
    }
  }
});

test("walks and runs: a planted foot stays where it is, on every body", () => {
  for (const m of allMoves().filter((x) => x.speed && x.duty)) for (const { name, T } of CAST) {
    const foot = T.at.leftFoot, spots = [];
    for (let i = 4; i <= 11; i++) { const t = (i / 20) * m.duty * m.length, r = retarget(T, poseOf(m.id, t)); spots.push(r.P[foot][2] + m.speed * T.scale * t); } // the flat-footed middle of the step
    const slide = Math.max(...spots) - Math.min(...spots), stride = Math.abs(m.speed) * m.length * T.scale;
    assert.ok(slide < stride * 0.05 + 0.01, `${m.id} on ${name} slides ${slide.toFixed(3)} m of a ${stride.toFixed(2)} m stride`);
  }
});

test("feet: never through the floor, and jumps leave it", () => {
  for (const { name, T } of CAST) {
    const rise = (id, t) => { const r = retarget(T, poseOf(id, t)); return Math.min(...["left", "right"].map((s) => r.P[T.at[s + "Foot"]][1] - T.joints[T.at[s + "Foot"]].pos[1])); };
    for (const m of allMoves()) for (const t of steps(m, 12)) assert.ok(rise(m.id, t) > (m.licence === "ours" ? -0.03 : -0.08), `${m.id} on ${name}`); // the ankle of a kneeling leg lies lower than a standing one
    assert.ok(rise("jump", 0.76) > 0.25 * T.scale, name);
  }
});

test("arms: hang when the move says hang, however they were drawn, and stay out of a round body", () => {
  const { T } = CAST[0], r = retarget(T, poseOf("idle", 0));
  for (const s of ["left", "right"]) { const d = v3.norm(v3.sub(r.P[T.at[s + "LowerArm"]], r.P[T.at[s + "UpperArm"]])); assert.ok(d[1] < -0.85, s + " arm hangs"); }
  const loose = makeTarget(T.joints, null), reach = (X, s) => Math.abs(retarget(X, poseOf("idle", 0)).P[X.at[s + "Hand"]][0]);
  assert.ok(reach(T, "left") > reach(loose, "left") + 0.02, "Pip's hands are moved clear of the belly");
});

test("mirrored: left and right swap", () => {
  const a = canonFK(poseOf("wave", 0.8)), b = canonFK(poseOf("wave:mirrored", 0.8));
  assert.ok(a.rightHand[13] > a.leftHand[13] + 0.3 && b.leftHand[13] > b.rightHand[13] + 0.3);
  assert.ok(Math.abs(a.rightHand[12] + b.leftHand[12]) < 1e-6);
  assert.throws(() => getMove("moonwalk"), /moonwalk/);
});

test("strips: hold, trim, speed, cross-fade and distance walked", () => {
  const S = [{ clip: "walk", start: 0, length: 3, from: 0, speed: 1, blend: 0 }, { clip: "wave", start: 3, length: 2.8, from: 0, speed: 1, blend: 0.4 }];
  assert.ok(Math.abs(poseStrips(S, 2).travel - 2.6) < 1e-9); assert.ok(Math.abs(poseStrips(S, 9).travel - 3.9) < 1e-9, "standing still after the walk");
  assert.ok(poseGap(poseStrips(S, 2.999).pose, poseStrips(S, 3.001).pose) < 3, "no jump at the join");
  assert.ok(poseGap(poseStrips(S, 3.5).pose, poseOf("wave", 0.5)) < 0.01, "fully faded after the blend");
  assert.ok(poseGap(poseStrips([{ clip: "bow", start: 0, length: 1, from: 0.5, speed: 2 }], 0.25).pose, poseOf("bow", 1)) < 0.01);
  assert.equal(poseStrips([], 1), null);
});

test("Figure Lab clips follow the move closely with few keys, and need the right limbs", () => {
  for (const { name, f, T } of CAST) for (const m of allMoves()) {
    assert.ok(canMove(f.rig, m.id)); const c = moveClip(T, m.id); assert.ok(c.keys.length <= Math.round(m.length * 30) + 1);
    for (const t of steps(m, 30).slice(0, 40)) { const a = jointPositions(f.rig, evaluate(c, t)), b = jointPositions(f.rig, figurePose(T, poseOf(m.id, t))); a.forEach((p, i) => assert.ok(v3.len(v3.sub(p, b[i])) < 0.035, `${m.id} on ${name} at ${t.toFixed(2)}`)); }
  }
  const noLegs = { joints: P.rig.joints.filter((j) => !/Leg|Foot/.test(j.role || "")) };
  assert.ok(!canMove(noLegs, "walk")); assert.ok(canMove(noLegs, "wave"));
});

test("any rest pose: bones with their own axes and an A-pose end up pointing the same way", () => {
  const ref = canonFK({ q: {}, hips: [0, 0, 0] }), names = ROLES, twist = (i) => quat.normalize([Math.sin(i * 3.1), Math.cos(i * 1.7), Math.sin(i * 0.9 + 1), 0.6]);
  const make = (rot) => names.map((r, i) => ({ name: r, role: r, parent: BONES[r][0] ? names.indexOf(BONES[r][0]) : -1, pos: [ref[r][12], ref[r][13], ref[r][14]], rot: rot(i) }));
  const plain = makeTarget(make(() => quat.id())), odd = makeTarget(make(twist)), p = poseOf("cast", 0.9), a = retarget(plain, p), b = retarget(odd, p), M = canonFK(p);
  names.forEach((r, i) => { assert.ok(v3.len(v3.sub(a.P[i], b.P[i])) < 1e-6, r); assert.ok(v3.len(v3.sub(a.P[i], [M[r][12], M[r][13], M[r][14]])) < 1e-6, r + " matches the reference body"); });
});

test("recorded moves: no body sinks into the floor, a lying one rests on it, and a roll carries on from where it ended", () => {
  // the body rests on the floor; a kneeling foot or a fingertip may dip in by a few centimetres
  for (const f of [P, L]) {
    const c = loadCharacter(glb(f)), low = (id, t) => { const p = c.poseAt([{ clip: id, start: 0, length: 99 }], t, { fitted: false }).positions; let y = Infinity; for (let i = 1; i < p.length; i += 3) y = Math.min(y, p[i]); return y; };
    for (const m of allMoves().filter((x) => x.licence !== "ours")) for (let i = 0; i <= 8; i++) assert.ok(low(m.id, (m.length * i) / 8.001) > -0.07, `${m.id} at ${i}/8`);
    assert.ok(Math.abs(low("rec-collapse", 2.4)) < 0.06, "lying on the floor: " + low("rec-collapse", 2.4));
  }
  const m = getMove("rec-roll"), S = [{ clip: "rec-roll", start: 0, length: 5 }]; assert.ok(m.speed > 2);
  assert.ok(Math.abs(poseStrips(S, 4).travel - m.speed * m.length) < 1e-6, "no gliding after the roll has ended");
});

test("bone names: Figure Lab, Mixamo, Unreal and Rigify", () => {
  assert.equal(roleOfBone("mixamorig:LeftForeArm"), "leftLowerArm"); assert.equal(roleOfBone("mixamorigRightUpLeg"), "rightUpperLeg"); assert.equal(roleOfBone("calf_l"), "leftLowerLeg");
  assert.equal(roleOfBone("leftHand"), "leftHand"); assert.equal(roleOfBone("mixamorig:RightHandPinky3"), "rightLittleDistal"); assert.equal(roleOfBone("Tail_1"), null);
  assert.equal(roleOfBone("DEF-upper_arm.L"), "leftUpperArm"); assert.equal(roleOfBone("DEF-f_pinky.03.R"), "rightLittleDistal"); assert.equal(roleOfBone("DEF-thumb.02.L"), "leftThumbProximal"); assert.equal(roleOfBone("DEF-spine.003"), "upperChest");
});

test("character player: same vertices as Pixel Scape's model reader, steady size, works with every bone naming", () => {
  const MODELS = require("../../../plugins/worlds-brew/js/models.js"), bytes = glb(P), m = MODELS.parseGLB(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "pip.glb");
  const c = loadCharacter(bytes), rest = c.poseAt([], 0); assert.ok(c.humanoid); assert.equal(rest.positions.length, m.v.length);
  let worst = 0; for (let i = 0; i < m.v.length; i++) worst = Math.max(worst, Math.abs(m.v[i] - rest.positions[i])); assert.ok(worst < 1e-4, "rest pose is exactly the imported model");
  const S = [{ clip: "walk", start: 0, length: 5, from: 0, speed: 1, blend: 0 }], a = c.poseAt(S, 1.3), pa = a.positions.slice();
  assert.ok(Math.abs(a.travel.z - (1.3 * 1.3 * c.scale) / c.half) < 1e-6);
  for (let i = 0; i < a.normals.length; i += 3) assert.ok(Math.abs(Math.hypot(a.normals[i], a.normals[i + 1], a.normals[i + 2]) - 1) < 1e-3);
  const mix = loadCharacter(glb(P, { boneNames: "mixamo" })).poseAt(S, 1.3).positions; let d = 0; for (let i = 0; i < pa.length; i++) d = Math.max(d, Math.abs(pa[i] - mix[i])); assert.ok(d < 1e-6, "Mixamo names pose the same");
  const node = loadCharacter(Buffer.concat([Buffer.alloc(8), bytes]).subarray(8)).poseAt(S, 1.3).positions; assert.deepEqual(node, pa, "a Node Buffer reads the same");
  const vrm = loadCharacter(glb(P, { vrm: {} })); assert.ok(vrm.humanoid); assert.ok(vrm.poseAt(S, 1.3).positions.every(Number.isFinite));
  assert.throws(() => loadCharacter(new Uint8Array(40)), /glb/);
});

test("clips saved in a character's file play back, also from a VRM's T-pose", () => {
  const T = CAST[0].T, clip = moveClip(T, "run"), pose = figurePose(T, poseOf("run", 0.2)), want = jointPositions(P.rig, pose);
  for (const opt of [{}, { vrm: {} }]) {
    const c = loadCharacter(glb(P, { clips: [clip], ...opt })); assert.deepEqual(c.clips, ["Run"]);
    const r = retarget(c.target, captureClips(openGLB(glb(P, { clips: [clip], ...opt })))[0].frames[6]); // 0.2 s at 30 fps
    const hand = c.joints.findIndex((j) => j.role === "rightHand"), hip = c.joints.findIndex((j) => j.role === "hips"), i = P.rig.joints.findIndex((j) => j.role === "rightHand"), h = P.rig.joints.findIndex((j) => j.role === "hips");
    const got = v3.sub(r.P[hand], r.P[hip]), exp = v3.sub(want[i], want[h]); assert.ok(v3.len(v3.sub(got, exp)) < 0.06, JSON.stringify([got, exp]));
    assert.ok(c.poseAt([{ clip: "file:Run", start: 0, length: 2 }], 0.5).positions.every(Number.isFinite)); assert.throws(() => c.poseAt([{ clip: "file:Nope", start: 0, length: 2 }], 0.5), /Nope/);
  }
});

test("recorded clips: a walk read back from a file keeps its pose, loop and speed, and packs small", () => {
  const { T, f } = CAST[1], c = captureClips(openGLB(glb(f, { clips: [moveClip(T, "walk", { tol: 0.002 })] })))[0], m = getMove("walk");
  assert.ok(c.loop); assert.ok(Math.abs(c.speed - m.speed) < 0.2, "speed " + c.speed);
  assert.ok(poseGap(c.frames[10], poseOf("walk", (10 / (c.frames.length - 1)) * m.length)) < 14);
  const back = unpackClip(packClip(c)); assert.equal(back.length, c.frames.length); assert.ok(poseGap(back[5], c.frames[5]) < 0.1);
});

test("Pixel Scape's copy of the library is up to date and works on its own", () => {
  assert.equal(fs.readFileSync(OUT, "utf8"), bundle(), "run node tools/sync-motion.mjs");
  const lib = require(OUT); assert.equal(lib.allMoves().length, allMoves().length);
  const S = [{ clip: "dance-disco", start: 0, length: 3 }], a = lib.loadCharacter(glb(P)).poseAt(S, 0.7).positions, b = loadCharacter(glb(P)).poseAt(S, 0.7).positions; assert.deepEqual(a, b);
});
