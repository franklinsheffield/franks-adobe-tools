// Figure Lab 0.2: Clean tools, texture re-projection, Draw for 3D helpers, Mixamo names
import test from "node:test";
import assert from "node:assert/strict";
import * as C from "../src/clean.js";
import { projectViews } from "../src/project.js";
import { guideLines, aPoseGhost, check, splitSheet } from "../src/turnaround.js";
import { fillPolygon, makeMask, partsFromColours, fillHoles, count } from "../src/mask.js";
import { writeGLB, readGLBJson, MIXAMO } from "../src/glb.js";
import { skinWeights } from "../src/rig.js";
import { assignParts } from "../src/carve.js";
import { pip } from "./helpers.mjs";

function sphere(r = 0.5, c = [0, 0, 0], seg = 32) {
  const pos = [], idx = [];
  for (let i = 0; i <= seg; i++) { const th = (Math.PI * i) / seg; for (let j = 0; j < seg; j++) { const ph = (2 * Math.PI * j) / seg; pos.push(c[0] + r * Math.sin(th) * Math.cos(ph), c[1] + r * Math.cos(th), c[2] + r * Math.sin(th) * Math.sin(ph)); } }
  for (let i = 0; i < seg; i++) for (let j = 0; j < seg; j++) { const a = i * seg + j, b = i * seg + ((j + 1) % seg), cc = (i + 1) * seg + j, d = (i + 1) * seg + ((j + 1) % seg); idx.push(a, b, cc, b, d, cc); }
  return C.weld({ pos: new Float32Array(pos), idx: new Uint32Array(idx) });
}
const join = (...ms) => { const pos = [], idx = []; for (const m of ms) { const b = pos.length / 3; pos.push(...m.pos); for (const i of m.idx) idx.push(i + b); } return { pos: new Float32Array(pos), idx: new Uint32Array(idx) }; };
const V = (r) => (4 / 3) * Math.PI * r ** 3;

test("weld closes a UV sphere; volume is positive", () => {
  const s = sphere(); const st = C.stats(s);
  assert.ok(st.closed); assert.ok(Math.abs(C.volume(s) - V(0.5)) / V(0.5) < 0.03);
});

test("remesh: overlapping shells merge into one closed solid", () => {
  const a = sphere(0.5), b = sphere(0.4, [0.5, 0, 0]);
  const r = C.remesh(join(a, b), 64), st = C.stats(r);
  assert.ok(st.closed, "closed manifold"); assert.ok(C.volume(r) > 0, "faces point out");
  assert.ok(C.volume(r) < V(0.5) + V(0.4) && C.volume(r) > V(0.5), "union, not sum");
});

test("remesh: floating specks are dropped", () => {
  const r = C.remesh(join(sphere(0.5), sphere(0.02, [1.5, 0, 0], 8)), 64);
  let xmax = -Infinity; for (let i = 0; i < r.pos.length; i += 3) xmax = Math.max(xmax, r.pos[i]);
  assert.ok(xmax < 0.6);
});

test("decimate hits the target, stays closed, keeps the volume", () => {
  const r = C.remesh(sphere(), 64), d = C.decimate(r, 2000), st = C.stats(d);
  assert.ok(st.tris <= 2000 && st.tris > 1800, "tris " + st.tris); assert.ok(st.closed);
  assert.ok(Math.abs(C.volume(d) - C.volume(r)) / C.volume(r) < 0.02);
});

test("fillHoles closes a cut sphere; floaters removes a far piece", () => {
  const s = sphere(), open = { pos: s.pos, idx: s.idx.slice(0, s.idx.length - 96) };
  assert.ok(C.stats(open).openEdges > 0);
  const f = C.fillHoles(open); assert.ok(C.stats(f).closed); assert.equal(f.filled, 1);
  const g = C.floaters(join(sphere(), sphere(0.05, [2, 0, 0], 8)), 0.1);
  assert.equal(C.stats(g).tris, C.stats(sphere()).tris);
});

test("smooth (Taubin) barely shrinks; symmetrize makes a lopsided shape symmetric", () => {
  const r = C.remesh(sphere(), 48), sm = C.smooth(r, 6);
  assert.ok(Math.abs(C.volume(sm) - C.volume(r)) / C.volume(r) < 0.03);
  const lop = { pos: Float32Array.from(r.pos), idx: r.idx }; for (let i = 0; i < lop.pos.length; i += 3) if (lop.pos[i] > 0) lop.pos[i] *= 1.3;
  const sy = C.symmetrize(lop, "both");
  let mn = Infinity, mx = -Infinity; for (let i = 0; i < sy.pos.length; i += 3) { mn = Math.min(mn, sy.pos[i]); mx = Math.max(mx, sy.pos[i]); }
  assert.ok(Math.abs(mx + mn) < 0.03, `x range ${mn}..${mx}`);
});

test("cleanUp recipe on Pip (overlapping inflated parts) gives one closed, rig-ready mesh", () => {
  const P = pip(), r = C.cleanUp({ pos: P.mesh.pos, idx: P.mesh.idx }, { cells: 96, target: 6000, smooth: 2 });
  const st = C.stats(r); assert.ok(st.closed); assert.ok(st.tris <= 6000);
  const m = projectViews(r, P.mesh.frame, {});
  for (const u of m.uv) assert.ok(u >= 0 && u <= 1);
  assignParts(m, P.parts); const sk = skinWeights(m, P.rig);
  for (let v = 0; v < m.pos.length / 3; v++) { const s = sk.weights[v * 4] + sk.weights[v * 4 + 1]; assert.ok(Math.abs(s - 1) < 1e-5); }
});

test("projectViews: front faces map to the front page, back faces to the back half", () => {
  const frame = { s: 0.01, cx: 256, ground: 600, w: 512, h: 640 };
  const s = sphere(0.5, [0, 1, 0]), m = projectViews(s, frame, {});
  assert.equal(m.frame.texW, 1024); assert.equal(m.frame.texH, 2048);
  for (let v = 0; v < m.pos.length / 3; v++) {
    if (m.nrm[v * 3 + 2] > 0.9) assert.ok(m.uv[v * 2] < 0.5, "front");
    if (m.nrm[v * 3 + 2] < -0.9) assert.ok(m.uv[v * 2] >= 0.5, "back");
  }
});

test("Draw for 3D: guide lines in order, A-pose ghost, view check", () => {
  const L = guideLines(40, 600, "stylised"); for (let i = 1; i < L.length; i++) assert.ok(L[i].y > L[i - 1].y, L[i].name);
  assert.ok(aPoseGhost("front", 256, 40, 600).length >= 8); assert.ok(aPoseGhost("side", 256, 40, 600).length >= 4);
  const rect = (x0, y0, x1, y1) => fillPolygon([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], 512, 640);
  const ok = check({ front: { mask: rect(200, 40, 312, 600) }, side: { mask: rect(230, 40, 290, 600) }, back: { mask: rect(200, 40, 312, 600) } });
  assert.equal(ok[0].level, "ok");
  const bad = check({ front: { mask: rect(200, 40, 312, 600) }, side: { mask: rect(230, 100, 290, 560) }, back: null });
  assert.ok(bad.some((c) => /side view is \d+% of the front's height/.test(c.text)));
  assert.ok(bad.some((c) => /No back view/.test(c.text)));
});

test("splitSheet finds 3 figures side by side", () => {
  const m = makeMask(900, 300); for (const x0 of [50, 380, 650]) for (let y = 20; y < 280; y++) for (let x = x0; x < x0 + 150; x++) m.data[y * 900 + x] = 1;
  const r = splitSheet(m); assert.equal(r.length, 3); assert.deepEqual(r.map((q) => q.x0), [50, 380, 650]);
});

test("partsFromColours: flat colour areas split by ink lines, eyes don't punch holes", () => {
  const w = 200, h = 200, rgba = new Uint8Array(w * h * 4).fill(255);
  const paint = (m, c) => { for (let i = 0; i < m.data.length; i++) if (m.data[i]) rgba.set([...c, 255], i * 4); };
  const disc = (cx, cy, r) => fillPolygon(Array.from({ length: 40 }, (_, i) => [cx + Math.cos(i / 40 * 6.283) * r, cy + Math.sin(i / 40 * 6.283) * r]), w, h);
  paint(disc(100, 130, 50), [16, 20, 24]); paint(disc(100, 130, 47), [90, 169, 214]);
  paint(disc(100, 60, 33), [16, 20, 24]); paint(disc(100, 60, 30), [242, 208, 164]); paint(disc(90, 55, 4), [16, 20, 24]);
  const r = partsFromColours(rgba, w, h, { minArea: 50 });
  assert.equal(r.parts.length, 2); assert.equal(r.colors[0], "#5aa9d6");
  assert.ok(r.parts[1].data[55 * w + 90], "eye hole filled"); assert.equal(count(fillHoles(r.parts[1])), count(r.parts[1]));
  assert.equal(partsFromColours(rgba, w, h, { mode: "silhouette" }).parts.length, 1);
});

test("Mixamo bone names on export", () => {
  const P = pip(), j = readGLBJson(writeGLB(P.mesh, P.rig, P.skin, { boneNames: "mixamo" }));
  const names = j.nodes.map((n) => n.name);
  for (const b of ["Hips", "Spine", "Head", "LeftArm", "RightForeArm", "LeftUpLeg", "RightFoot"]) assert.ok(names.includes("mixamorig:" + b), b);
  assert.equal(Object.keys(MIXAMO).length, 17);
  const plain = readGLBJson(writeGLB(P.mesh, P.rig, P.skin, {})); assert.ok(!plain.nodes.some((n) => /mixamorig/.test(n.name)));
});
