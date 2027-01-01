// Pixel Scape footprints: engine/footsteps.js finds the steps, this draws the marks and hands the dust to the particles.
// On bare ground they are pictures laid over it (world.prints), in settled snow they are real relief (world.trails).
import * as THREE from "three";
import { bare, soil, lying } from "./lying.js";
import { lies, WHITE, ROUGH } from "./snowshape.js";
import { worldHooks } from "./view3d.js";
import { bodyOf, filmTime, filmMotion } from "./char-app.js";

const FS = window.require("../engine/footsteps.js"), PT = window.require("../engine/particles.js"), skins = new Map(), heights = new Map();   // heights: object id -> the ground under each of its steps
const live = (sc) => (filmTime(sc) == null ? [] : sc.objs.filter((o) => o.steps && o.steps.on !== false && !o.hide && o.rig));
const stepsOf = (sc, o) => { const m = sc.motion || filmMotion(); return m ? FS.steps(o, bodyOf(o), m) : []; };
function skin(shape) {
  if (skins.has(shape)) return skins.get(shape); const p = FS.picture(shape), tex = (d, srgb) => { const t = new THREE.DataTexture(d, p.w, p.h); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; };
  const s = { map: tex(p.rgba, true), normalMap: tex(p.nrm, false) }; skins.set(shape, s); return s;
}
// everything that stands still can be walked on
function floors(world, sc) {
  const moves = new Set((sc.motion ? sc.motion.tracks : []).filter((k) => !k.off).map((k) => k.on)), out = []; let sig = sc.ground ? "g" : "";
  for (const [o, rec] of world.nodes) { const n = rec.node; if (!n.isMesh || o.rig || o.hide || moves.has(o.id) || !n.geometry.attributes.position) continue; n.updateMatrixWorld(); const g = n.geometry; sig += "|" + g.uuid + n.matrixWorld.elements.map((x) => x.toFixed(3)).join(); out.push(n); } return { list: out, sig };
}
function gather(nodes, prints) {   // only the ones a print can touch
  const box = new THREE.Box3(), b = new THREE.Box3(), v = new THREE.Vector3(); for (const p of prints) { v.set(p.x, p.y, p.z); box.expandByPoint(v.clone().addScalar(p.long)); box.expandByPoint(v.addScalar(-p.long)); }
  return nodes.filter((n) => { if (!n.geometry.boundingBox) n.geometry.computeBoundingBox(); return b.copy(n.geometry.boundingBox).applyMatrix4(n.matrixWorld).intersectsBox(box); }).map((n) => ({ p: n.geometry.attributes.position.array, index: n.geometry.index ? n.geometry.index.array : null, m: n.matrixWorld.elements }));
}
function geometry(o, patches) {
  const NU = FS.NU, NV = FS.NV, per = (NU + 1) * (NV + 1), P = new Float32Array(patches.length * per * 3), T = new Float32Array(patches.length * per * 2), I = [], e = o.steps;
  patches.forEach((q, n) => { const base = n * per, shape = FS.shapeOf(o, q.step), flip = q.step.side ? -1 : 1;
    for (let j = 0, k = 0; j <= NV; j++) for (let i = 0; i <= NU; i++, k++) { const u = i / NU, v = j / NV, a = (base + k) * 3; P[a] = q.pos[k * 3]; P[a + 1] = q.pos[k * 3 + 1] + 0.003 + Math.max(0, FS.press(shape, (u * 2 - 1) * flip, v * 2 - 1)) * q.step.long * 0.07 * e.depth; P[a + 2] = q.pos[k * 3 + 2]; T[(base + k) * 2] = flip > 0 ? u : 1 - u; T[(base + k) * 2 + 1] = v; }
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = base + j * (NU + 1) + i, b = a + 1, c = a + NU + 1, d = c + 1; I.push(a, c, b, b, c, d); } });
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("uv", new THREE.BufferAttribute(T, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}
const cover = (k) => (x, y, z, up) => { const s = Math.max(0, Math.min(1, (lies(x, y, z, up, k) + 0.02) / 0.14)); return s * s * (3 - 2 * s); };
// the marks as relief in the snow, or null where none lies. patches as FS.drape gives them with FS.DEEP
function relief(o, patches, k) {
  const R = FS.trod(patches, (p) => FS.shapeOf(o, p), cover(k), k, o.steps.depth); if (!R.index.length) return null; const g = new THREE.BufferGeometry(), C = new Float32Array(R.shade.length * 4);
  R.shade.forEach((s, i) => { C[i * 4] = 0.5 + 0.5 * s; C[i * 4 + 1] = 0.63 + 0.37 * s; C[i * 4 + 2] = 0.82 + 0.18 * s; C[i * 4 + 3] = R.clear[i]; });   // light that gets into a hole in the snow has gone through snow: it is bluer
  g.setAttribute("position", new THREE.BufferAttribute(R.pos, 3)); g.setAttribute("color", new THREE.BufferAttribute(C, 4)); g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(R.shade.length * 2), 2)); g.setIndex(R.index); g.computeVertexNormals(); return { g, ends: R.ends };
}
const sized = (S, e) => S.map((p) => Object.assign({}, p, { long: p.long * e.size, wide: p.wide * e.size }));
// for files that other programs open: every mark of a film as its own shape, in the world. -> [{ t, g }]
export function trodSnow(world, sc, o, motion) {
  const k = lying(sc); if (!(k > 0) || !o.steps || o.steps.on === false || !(o.steps.depth > 0) || o.hide || !o.rig || !motion) return []; const S = sized(FS.steps(o, bodyOf(o), motion), o.steps); if (!S.length) return [];
  const patches = FS.drape(S, gather(floors(world, Object.assign({}, sc, { motion })).list, S), sc.ground ? 0 : null, FS.DEEP).filter(Boolean), r = patches.length && relief(o, patches, k); if (!r) return [];
  const I = r.g.index.array, out = []; patches.forEach((q, n) => { const a = n ? r.ends[n - 1] : 0, b = r.ends[n]; if (a === b) return; const thin = r.g.attributes.color, map = new Map(), pos = [], nor = [], idx = [], P = r.g.attributes; for (let i = a; i < b; i++) { if ((i - a) % 3 === 0 && thin.getW(I[i]) + thin.getW(I[i + 1]) + thin.getW(I[i + 2]) < 1.1) { i += 2; continue; } let v = map.get(I[i]); if (v == null) { map.set(I[i], v = map.size); for (const [A, to] of [[P.position, pos], [P.normal, nor]]) to.push(A.getX(I[i]), A.getY(I[i]), A.getZ(I[i])); } idx.push(v); } if (!idx.length) return; const g = new THREE.BufferGeometry(); for (const [name, d] of [["position", pos], ["normal", nor]]) g.setAttribute(name, new THREE.BufferAttribute(Float32Array.from(d), 3)); g.setIndex(idx); out.push({ t: q.step.t, x: q.step.x, y: q.y, z: q.step.z, g }); });
  r.g.dispose(); return out;
}
// what Cinema traces: the marks that are there at this moment, as plain shapes
export function printMeshes(world) {
  const out = []; for (const list of [world.prints, world.trails]) if (list) for (const m of list.values()) { const n = m.geometry.drawRange.count; if (!m.visible || !n) continue; const g = m.geometry.clone(); g.setDrawRange(0, Infinity); g.setIndex(Array.from(m.geometry.index.array.slice(0, n))); const k = m.material.clone(); k.onBeforeCompile = () => {}; k.userData = {}; if (list === world.trails) k.ior = 1.33; /* snowRays() in lying.js leaves these alone: they are snow already, with their own shade */ out.push(new THREE.Mesh(g, k)); } return out;
}
function drop(world, m) { world.scene.remove(m); m.geometry.dispose(); m.material.dispose(); }
function sync(world, sc) {
  const list = live(sc); if (!list.length && !world.prints) return; const lie = lying(sc);
  if (!world.prints) { world.prints = new Map(); world.trails = new Map(); const was = world.dispose; world.dispose = function () { for (const m of [...this.prints.values(), ...this.trails.values()]) drop(this, m); this.prints = this.trails = null; this.dispose = was; was.call(this); }; }
  const used = new Set(), t = filmTime(sc), F = list.length ? floors(world, sc) : null;
  for (const o of list) {
    const e = o.steps, S = sized(stepsOf(sc, o), e), key = F.sig + JSON.stringify([S, e]); let m = world.prints.get(o.id);
    if (!m || m.userData.key !== key) {
      if (m) drop(world, m); const got = FS.drape(S, gather(F.list, S), sc.ground ? 0 : null), patches = got.filter(Boolean); heights.set(o.id, new Map(got.map((q, i) => [i, q ? q.y : null])));
      const look = skin(patches.length ? FS.shapeOf(o, patches[0].step) : "Boot"); m = new THREE.Mesh(geometry(o, patches), new THREE.MeshStandardMaterial({ map: look.map, normalMap: look.normalMap, normalScale: new THREE.Vector2(1, 1).multiplyScalar(e.depth), color: e.col, roughness: 0.96, metalness: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
      soil(m.material); m.receiveShadow = true; m.raycast = () => {}; m.renderOrder = 1; m.frustumCulled = false; m.userData = { key, times: patches.map((q) => q.step.t) }; world.prints.set(o.id, m); world.scene.add(m);
    }
    let r = world.trails.get(o.id); const white = lie > 0 && e.depth > 0 ? key + lie : "";
    if ((r ? r.userData.key : "") !== white) {
      if (r) { drop(world, r); world.trails.delete(o.id); r = null; } const patches = white ? FS.drape(S, gather(F.list, S), sc.ground ? 0 : null, FS.DEEP).filter(Boolean) : [], got = patches.length ? relief(o, patches, lie) : null;
      if (white) { r = new THREE.Mesh(got ? got.g : new THREE.BufferGeometry(), bare(new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...WHITE), vertexColors: true, roughness: ROUGH, metalness: 0, transparent: true }))); r.castShadow = r.receiveShadow = true; r.raycast = () => {}; r.frustumCulled = false; r.userData = { key: white, times: patches.map((q) => q.step.t), ends: got ? got.ends : [] }; world.trails.set(o.id, r); world.scene.add(r); }
    }
    if (r) { const n = r.userData.times.filter((x) => x <= t).length; r.geometry.setDrawRange(0, n && r.userData.ends.length ? r.userData.ends[n - 1] : 0); r.visible = r.geometry.drawRange.count > 0; }
    used.add(o.id); m.geometry.setDrawRange(0, m.userData.times.filter((x) => x <= t).length * FS.NU * FS.NV * 6); m.visible = e.depth > 0 && m.geometry.drawRange.count > 0;
  }
  for (const [id, m] of world.prints) if (!used.has(id)) { drop(world, m); world.prints.delete(id); heights.delete(id); const r = world.trails.get(id); if (r) { drop(world, r); world.trails.delete(id); } }
}
worldHooks.sync.push(sync);
PT.more.push((sc) => { const k = lying(sc); return live(sc).flatMap((o) => { const S = stepsOf(sc, o), at = heights.get(o.id); return at ? FS.dust(o, S, filmTime(sc), (p) => at.get(S.indexOf(p)), (p) => k > 0 && lies(p.x, at.get(S.indexOf(p)) || 0, p.z, 1, k) > 0) : []; }); });
