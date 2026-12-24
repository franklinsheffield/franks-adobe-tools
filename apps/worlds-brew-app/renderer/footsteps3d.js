// Pixel Scape footprints in the live view and the GPU engine: engine/footsteps.js finds the steps, this draws the marks and hands the dust to the particles.
import * as THREE from "three";
import { bare } from "./lying.js";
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
function drop(world, m) { world.scene.remove(m); m.geometry.dispose(); m.material.dispose(); }
function sync(world, sc) {
  const list = live(sc); if (!list.length && !world.prints) return;
  if (!world.prints) { world.prints = new Map(); const was = world.dispose; world.dispose = function () { for (const m of this.prints.values()) drop(this, m); this.prints = null; this.dispose = was; was.call(this); }; }
  const used = new Set(), t = filmTime(sc), F = list.length ? floors(world, sc) : null;
  for (const o of list) {
    const e = o.steps, S = stepsOf(sc, o).map((p) => Object.assign({}, p, { long: p.long * e.size, wide: p.wide * e.size })), key = F.sig + JSON.stringify([S, e]); let m = world.prints.get(o.id);
    if (!m || m.userData.key !== key) {
      if (m) drop(world, m); const got = FS.drape(S, gather(F.list, S), sc.ground ? 0 : null), patches = got.filter(Boolean); heights.set(o.id, new Map(got.map((q, i) => [i, q ? q.y : null])));
      const look = skin(patches.length ? FS.shapeOf(o, patches[0].step) : "Boot"); m = new THREE.Mesh(geometry(o, patches), new THREE.MeshStandardMaterial({ map: look.map, normalMap: look.normalMap, normalScale: new THREE.Vector2(1, 1).multiplyScalar(e.depth), color: e.col, roughness: 0.96, metalness: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
      bare(m.material); m.receiveShadow = true; m.raycast = () => {}; m.renderOrder = 1; m.frustumCulled = false; m.userData = { key, times: patches.map((q) => q.step.t) }; world.prints.set(o.id, m); world.scene.add(m);
    }
    used.add(o.id); m.geometry.setDrawRange(0, m.userData.times.filter((x) => x <= t).length * FS.NU * FS.NV * 6); m.visible = e.depth > 0 && m.geometry.drawRange.count > 0;
  }
  for (const [id, m] of world.prints) if (!used.has(id)) { drop(world, m); world.prints.delete(id); heights.delete(id); }
}
worldHooks.sync.push(sync);
PT.more.push((sc) => live(sc).flatMap((o) => { const S = stepsOf(sc, o), at = heights.get(o.id); return at ? FS.dust(o, S, filmTime(sc), (p) => at.get(S.indexOf(p))) : []; }));
