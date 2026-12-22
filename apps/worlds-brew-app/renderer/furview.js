// Pixel Scape app: puts fur (engine/fur.js) on screen. A mesh of strands hangs under the object's own node, so it moves, turns and
// scales with it. The strands are ordinary triangles with their own colours, so shadows, Cinema and the noise filter see them too.
//
//   syncFur(world, o, node, scene)   at every sync: grow, regrow or remove
//   hideOnSim(world)                 after the physics: a surface that is being simulated (cloth, pieces, water) shows no fur
//   cinemaFur(node, world, scene)    a posed copy for the path tracer, or null
import * as THREE from "three";

const F = window.require("../engine/fur.js"), S = window.require("../engine/scene.js"), M = window.require("../engine/models.js"), P = window.require("../engine/paint.js"), SF = window.require("../engine/surface.js");
const DIALS = ["furLen", "furN", "furW", "furCurl", "furClump", "furLie", "furVary", "furSurf", "furCol", "furTip", "furTipK"], QUICK = 7000;
let ID = 1; const ids = new WeakMap(), idOf = (x) => { if (!x) return 0; if (!ids.has(x)) ids.set(x, ID++); return ids.get(x); };
const lin = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));

const shapes = {};
function meshOf(o) {   // { v, f, n, uv, tc }: imported models as they are, the basic shapes from the paint engine
  if (o.type === "mesh") { const m = M.meshVerts(o); return { v: m.v, n: m.n, f: o.mesh.f, uv: o.mesh.uv && o.mesh.uv.length === o.mesh.f.length * 2 ? o.mesh.uv : null, tc: o.vc !== false ? o.mesh.tc : null }; }
  return shapes[o.type] || (shapes[o.type] = (() => { const m = P.shapeMesh(o.type); return { v: m.v, f: m.f, n: M.vertexNormals(m.v, m.f), uv: null, tc: null }; })());
}
const sizeOf = (o) => [(o.s || 1) * (o.sx || 1), (o.s || 1) * (o.sy || 1), (o.s || 1) * (o.sz || 1)];
// the colour under a strand: the material's colour or the model's own, then the object's picture, then its surface layers
function painter(o, mesh) {
  const base = S.matOf(o).col, F0 = SF.frame(o), lay = SF.active(o), c4 = [0, 0, 0, 0], ry = (o.ry || 0) * Math.PI / 180, img = o.img;
  const hue = o.hue && o.mat !== "Custom" ? new THREE.Color().setHSL(o.hue / 360, 0.6, 0.5) : null, col = hue ? [hue.r, hue.g, hue.b] : base; void ry;
  return (p, n, t, w) => {
    const b = { r: col[0], g: col[1], b: col[2], rough: 0.5, metal: 0 };
    if (mesh.tc) { b.r = mesh.tc[t * 3] / 255; b.g = mesh.tc[t * 3 + 1] / 255; b.b = mesh.tc[t * 3 + 2] / 255; }
    if (img) { const k = o.ts || 1, a = Math.abs(n[0]), h = Math.abs(n[1]), e = Math.abs(n[2]); if (a >= h && a >= e) SF.sample(img, p[2] * 0.5 * k, p[1] * 0.5 * k, c4); else if (h >= e) SF.sample(img, p[0] * 0.5 * k, p[2] * 0.5 * k, c4); else SF.sample(img, p[0] * 0.5 * k, p[1] * 0.5 * k, c4); b.r = c4[0]; b.g = c4[1]; b.b = c4[2]; }
    if (lay) { let uv = null; if (mesh.uv) { const q = t * 6, U = mesh.uv; uv = [U[q] * w[0] + U[q + 2] * w[1] + U[q + 4] * w[2], U[q + 1] * w[0] + U[q + 3] * w[1] + U[q + 5] * w[2]]; } SF.shade(o, F0, p, n, n[1], uv, b); }
    return [b.r, b.g, b.b];
  };
}
function keyOf(o, z) {
  const look = o.furSurf === false ? "" : [o.mat, o.hue, o.pcol, o.vc, o.ts, idOf(o.img), JSON.stringify((o.layers || []).map((L) => [L.on, L.wrap, L.tile, L.ox, L.oy, L.rot, L.opacity, L.blend, L.mask, L.lo, L.hi, L.soft, L.inv, L.rev || 0, idOf(L.img), idOf(L.mimg)]))].join("|");
  return [o.type, o.mesh ? o.mesh.id : 0, o.disp || 0, z.map((x) => (x / z[0]).toFixed(3)).join(), (o.furSurf === false || !o.img) ? "" : z[0], ...DIALS.map((k) => o[k]), idOf(o.furMap), look].join("|");
}
function geometry(o, count) {
  const mesh = meshOf(o), z = sizeOf(o), g = F.grow(o, mesh, z, { count, colourAt: painter(o, mesh) }), geo = new THREE.BufferGeometry(); for (let i = 0; i < g.col.length; i++) g.col[i] = lin(g.col[i]);
  for (const [n, k] of [["position", 3], ["normal", 3], ["color", 3], ["sway", 2]]) geo.setAttribute(n, new THREE.BufferAttribute(g[{ position: "pos", normal: "nor", color: "col", sway: "sway" }[n]], k));
  geo.setIndex(new THREE.BufferAttribute(g.idx, 1)); geo.userData = { grown: g, size: z, len: Math.max(1e-6, F.reach(mesh, z) * (o.furLen || 0) / 100) }; return geo;
}
function material() {
  const U = { furK: { value: new THREE.Vector4(0, 0, 1, 0) } }, m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.35 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 sway; uniform vec4 furK;\n" + F.SWAY_GLSL).replace("#include <begin_vertex>", "vec3 transformed = position; if (furK.x > 0.0) transformed += furSway(position, sway, furK);");
    sh.fragmentShader = sh.fragmentShader.replace("#include <normal_fragment_begin>", "float faceDirection = 1.0; vec3 normal = normalize(vNormal), nonPerturbedNormal = normal;");   // a blade is lit the same from both sides
  };
  m.customProgramCacheKey = () => "fur"; m.userData.U = U; return m;
}
const loop = (scene) => { const m = scene && scene.motion; return m && m.loop !== false && m.dur > 0 ? m.dur : 0; };

export function syncFur(world, o, node, scene) {
  let f = node.userData.fur; const on = !!o.fur && !o.hide && F.canGrow(o) && o.furLen > 0;
  if (!on) { if (f) dropFur(node); return; }
  if (!f) { f = node.userData.fur = new THREE.Mesh(new THREE.BufferGeometry(), material()); f.castShadow = f.receiveShadow = true; f.raycast = () => {}; f.userData = {}; node.add(f); }
  const z = sizeOf(o), key = keyOf(o, z), u = f.userData, set = (count) => { f.geometry.dispose(); f.geometry = geometry(o, count); u.full = !count; };
  if (key !== u.key) {   // in the live view a dial shows a light version at once, and the full coat as soon as it rests
    const first = !u.key; u.key = key; clearTimeout(u.timer); const n = (o.furN || 30) * 1000;
    if (world.live && !first && n > QUICK) { set(QUICK); u.timer = setTimeout(() => { if (node.userData.fur !== f) return; set(0); fit(f, o); if (world.redraw) world.redraw(); }, 220); } else set(0);
  }
  fit(f, o); f.visible = true; tick(f, o, world, scene);
}
function fit(f, o) { const g = f.geometry.userData, z = sizeOf(o); void z; if (g.size) f.scale.set(1 / g.size[0], 1 / g.size[1], 1 / g.size[2]); }
function tick(f, o, world, scene) { const s = F.swayAt(o, world.waveT, loop(scene)); f.material.userData.U.furK.value.set(s.k, s.ph, f.geometry.userData.len || 1, 0); }
export function dropFur(node) { const f = node.userData.fur; if (!f) return; clearTimeout(f.userData.timer); node.remove(f); f.geometry.dispose(); f.material.dispose(); node.userData.fur = null; }
export function hideOnSim(world) { for (const { node } of world.nodes.values()) { const f = node.userData.fur; if (f) f.visible = !node.userData.sim; } }
export const swaying = (o) => !!o.fur && o.furSway > 0 && F.canGrow(o);

// The live view paints the shade between the strands into the roots. The path tracer finds that shade by itself, so take it out
function bright(from) { const c = from.getAttribute("color").array.slice(), w = from.getAttribute("sway").array; for (let i = 0; i < c.length; i++) c[i] = Math.min(0.95, c[i] / Math.pow(0.32 + 0.68 * Math.min(1, w[(i / 3 | 0) * 2] * 1.5), 2.2)); return c; }
// The path tracer lights a triangle by which side it is seen from. So here every blade faces away from the skin, and its corners
// mostly keep the blade's own direction: with the skin's direction alone, strands at the rim come out black
function facing(geo, from) {
  const p = geo.getAttribute("position").array, n = from.getAttribute("normal").array, idx = from.index.array.slice(), out = new Float32Array(p.length);
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z) || 1, s = x * n[a] + y * n[a + 1] + z * n[a + 2] < 0 ? -1 : 1; if (s < 0) { const q = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = q; }
    x *= s / l; y *= s / l; z *= s / l; for (const k of [a, b, c]) { out[k] += x; out[k + 1] += y; out[k + 2] += z; }
  }
  for (let i = 0; i < out.length; i += 3) { const l = Math.hypot(out[i], out[i + 1], out[i + 2]) || 1; let x = out[i] / l + n[i] * 0.35, y = out[i + 1] / l + n[i + 1] * 0.35, z = out[i + 2] / l + n[i + 2] * 0.35; const q = Math.hypot(x, y, z) || 1; out[i] = x / q; out[i + 1] = y / q; out[i + 2] = z / q; }
  geo.setAttribute("normal", new THREE.BufferAttribute(out, 3)); geo.setIndex(new THREE.BufferAttribute(idx, 1));
}

export function cinemaFur(node, world, scene) {
  const f = node.userData.fur, o = node.userData.obj; if (!f || !f.visible || !f.geometry.index) return null;
  const u = f.geometry.userData, s = F.swayAt(o, world.waveT, loop(scene)), geo = new THREE.BufferGeometry(); geo.setAttribute("position", s.k > 0 ? new THREE.BufferAttribute(F.swayed(u.grown, u.len, s), 3) : f.geometry.getAttribute("position"));
  facing(geo, f.geometry); geo.setAttribute("color", new THREE.BufferAttribute(bright(f.geometry), 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.45, metalness: 0, side: THREE.DoubleSide, transparent: true, opacity: 0.7 }));   // hair lets light through: solid blades would swallow it all
  f.updateWorldMatrix(true, false); f.matrixWorld.decompose(mesh.position, mesh.quaternion, mesh.scale); return mesh;
}
