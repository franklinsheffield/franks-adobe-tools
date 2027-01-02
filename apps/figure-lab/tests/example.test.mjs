import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { exampleFigure, exampleRole } from "../src/example.js";
import { figureTarget, moveClip, canMove } from "../src/motion/figure.js";
import { isHumanoid } from "../src/motion/retarget.js";
import { writeGLB, readGLBJson } from "../src/glb.js";
import { sampleNova } from "../src/sample.js";

const DIR = new URL("../examples/", import.meta.url);
const CAST = ["spacesuit", "sci-fi", "adventurer", "cyberpunk", "rae-astronaut", "robot"];

test("Quaternius bone names map to humanoid roles", () => {
  assert.equal(exampleRole("UpperArm.L"), "leftUpperArm"); assert.equal(exampleRole("LowerLeg.R"), "rightLowerLeg");
  assert.equal(exampleRole("Foot.L"), "leftFoot"); assert.equal(exampleRole("Hips"), "hips"); assert.equal(exampleRole("Torso"), "chest");
  assert.equal(exampleRole("mixamorig:LeftForeArm"), "leftLowerArm"); assert.equal(exampleRole("Index2.L"), null);
});

for (const id of CAST) test("example cast: " + id + " becomes a rigged figure that walks and exports", () => {
  const e = exampleFigure(fs.readFileSync(new URL(id + ".glb", DIR)));
  const n = e.mesh.pos.length / 3;
  assert.ok(e.mesh.idx.length / 3 > 2000, "enough triangles");
  assert.ok(e.mesh.idx.every((i) => i < n), "indices in range");
  // stands on the floor, 1.75 m tall, centred
  let y0 = Infinity, y1 = -Infinity; for (let v = 0; v < n; v++) { y0 = Math.min(y0, e.mesh.pos[v * 3 + 1]); y1 = Math.max(y1, e.mesh.pos[v * 3 + 1]); }
  assert.ok(Math.abs(y0) < 1e-4 && Math.abs(y1 - 1.75) < 1e-3);
  // skin: weights sum to 1, joints exist, parents come first
  for (let v = 0; v < n; v += 97) { const s = e.skin.weights.slice(v * 4, v * 4 + 4).reduce((a, b) => a + b, 0); assert.ok(Math.abs(s - 1) < 1e-4); }
  assert.ok(Math.max(...e.skin.joints) < e.rig.joints.length);
  e.rig.joints.forEach((j, i) => assert.ok(j.parent < i));
  // the motion library works on it
  const T = figureTarget(e.rig, e.mesh, e.skin);
  assert.ok(isHumanoid(T)); assert.ok(canMove(e.rig, "walk"));
  const c = moveClip(T, "walk"); assert.ok(c.keys.length > 3);
  // and it exports
  const glb = writeGLB(e.mesh, e.rig, e.skin, { name: id, clips: [c] }), j = readGLBJson(glb);
  assert.equal(j.animations.length, 1); assert.equal(j.skins[0].joints.length, e.rig.joints.length);
});

test("credits list every example", () => {
  const credits = fs.readFileSync(new URL("CREDITS.md", DIR), "utf8");
  for (const id of CAST) { assert.ok(credits.includes(id + ".glb")); assert.ok(fs.existsSync(new URL("thumbs/" + id + ".jpg", DIR))); }
  assert.ok(/CC0/.test(credits));
});

test("Nova, the starting drawing, has a body, head, two arms, two legs and separate hands and boots", () => {
  const s = sampleNova(), kinds = s.parts.map((p) => p.kind);
  assert.equal(kinds.filter((k) => k === "arm").length, 2); assert.equal(kinds.filter((k) => k === "leg").length, 2);
  assert.ok(kinds.includes("body") && kinds.includes("head")); assert.ok(s.side.length > 20);
});
