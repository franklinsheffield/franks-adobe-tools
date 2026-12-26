// Pixel Scape app: the live GPU viewport (Three.js on WebGL2).
// A World mirrors one Pixel Scape scene (plain data from engine/scene.js) as Three objects;
// the Viewport adds the window's camera, picking, the move / rotate / scale handles and the brush ring.
// Renders: renderer/gpurender.js draws this same world offscreen at full size; the CPU ray tracer (engine/engine.js) is the other choice.
import * as THREE from "three";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { attachLayers, layersKey, setClock } from "./surfaces.js";
import { translucent } from "./translucent.js";
import { syncFur, dropFur, hideOnSim, swaying } from "./furview.js";
import { terrainMesh, terrainMaterial, raycastTerrain } from "./terrainlook.js";
import { Finisher, active, flicker } from "./moodfx.js";
import { createMirror } from "./mirror.js";
import { settles, lying, bare, follow, homeOf, rested, bends } from "./lying.js";

const req = window.require;
const S = req("../engine/scene.js");
const M = req("../engine/models.js");
const SF = req("../engine/surface.js");
const LENS = req("../engine/lens.js");
const MO = req("../engine/motion.js");
const HD = req("../engine/terrainhd.js");
const LIVE = window.__psWeb ? 256 : HD.LIVE;   // phones in the Discord build get a lighter live mountain
// objects rest on, and the brush touches, the mountain that is on screen
const shown = new WeakMap(); S.setFine((o, u, v) => { const r = shown.get(o); return r && r.base === S.heightmap(o) ? HD.at(r.hd, u, v) : null; });
const { hash2, vnoise, fbm, tileFbm } = req("../engine/noise.js");

const SRGB = THREE.SRGBColorSpace, D2R = Math.PI / 180;
const REST = new THREE.Object3D(), PLACE = new Set(["x", "y", "z", "s", "sx", "sy", "sz", "rx", "ry", "rz", "quat"]); REST.rotation.order = "YXZ";
const col3 = (a) => new THREE.Color().setRGB(a[0], a[1], a[2], SRGB);
const hexCol = (h, fb) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(h || "")); return m ? new THREE.Color("#" + m[1]) : (fb || new THREE.Color(1, 1, 1)); };

// ---- shared textures (procedural, made once)
const texCache = new Map();
function canvasTex(key, size, paint, srgb) {
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d"), img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const p = (y * size + x) * 4, v = paint(x / size, y / size); img.data[p] = v[0]; img.data[p + 1] = v[1]; img.data[p + 2] = v[2]; img.data[p + 3] = 255; }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb !== false) t.colorSpace = SRGB; t.anisotropy = 4;
  texCache.set(key, t); return t;
}
const grey = (k) => { const v = Math.max(0, Math.min(255, Math.round(k * 255))); return [v, v, v]; };
const CLOUD_FAST = 8, CLOUD_REST = 24;   // steps through the deep clouds in the live view
const GROUND = window.__psWeb ? 1024 : 2048;   // pixels of the ground picture
const PATTERNS = {
  stone: () => canvasTex("stone", 256, (u, v) => grey(0.7 + fbm(u * 8, v * 8, 4, 0.55) * 0.6 - 0.3)),
  checker: () => canvasTex("checker", 64, (u, v) => grey(((Math.floor(u * 2) + Math.floor(v * 2)) & 1) ? 1 : 0.15)),
  Marble: () => canvasTex("Marble", 256, (u, v) => { const lx = u * 4, ly = v * 4; return grey(0.3 + 0.7 * Math.pow(Math.abs(Math.sin(lx * 2.2 + ly * 1.3 + fbm(lx * 0.9 + 4, ly * 0.9, 5, 0.55) * 9)), 0.3)); }),
  Wood: () => canvasTex("Wood", 256, (u, v) => { const x = u * 2 - 1, y = v * 2 - 1, r = Math.hypot(x, y * 0.2) * 5 + fbm(x * 0.7, y * 0.25, 3, 0.5) * 2.5, g = r - Math.floor(r), m = 0.55 + 0.45 * (1 - g * g * g); return [Math.round(m * 242), Math.round(m * 158), Math.round(m * 92)]; }),
  Grid: () => canvasTex("Grid", 128, (u, v) => { const f = (q) => { const z = q * 2 - Math.floor(q * 2); return z < 0.07 || z > 0.93; }; return grey(f(u) || f(v) ? 0.15 : 1); }),
  Noise: () => canvasTex("Noise", 256, (u, v) => grey(0.45 + 1.1 * (fbm(u * 6 + 1, v * 6, 5, 0.55) - 0.5) + 0.25)),
  ground: () => canvasTex("ground", GROUND, (u, v) => { const n = tileFbm(u * 24, v * 24, 24, 5, 0.5), g = hash2(Math.floor(u * GROUND), Math.floor(v * GROUND)) * 0.09 - 0.045, k = n * 1.1 - 0.05 + g; return [Math.round((0.62 + k * 0.25) * 255), Math.round((0.52 + k * 0.2) * 255), Math.round((0.4 + k * 0.12) * 255)]; }),
  // the relief of the ground up close: grit and shallow hollows, as a repeating normal map
  grit: () => {
    if (texCache.has("grit")) return texCache.get("grit");
    const N = GROUND / 2, H = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) H[y * N + x] = tileFbm(x / N * 6, y / N * 6, 6, 7, 0.62) * 0.75;
    const at = (x, y) => H[((y + N) % N) * N + (x + N) % N], k = N / 60;
    const t = canvasTex("grit", N, (u, v) => { const x = Math.round(u * N), y = Math.round(v * N), dx = (at(x - 1, y) - at(x + 1, y)) * k, dy = (at(x, y + 1) - at(x, y - 1)) * k, l = Math.hypot(dx, dy, 1); return [(dx / l * 0.5 + 0.5) * 255, (dy / l * 0.5 + 0.5) * 255, (1 / l * 0.5 + 0.5) * 255]; }, false);
    t.anisotropy = 8; return t;
  },
  night: () => canvasTex("night", 64, (u, v) => grey(((Math.floor(u * 2) + Math.floor(v * 2)) & 1) ? 0.08 : 0.16))
};
// an object's own image texture (o.img = { w, h, d: RGBA }), cached per image
const imgTex = new WeakMap();
function imageTexture(img) {
  if (imgTex.has(img)) return imgTex.get(img);
  const t = new THREE.DataTexture(img.d, img.w, img.h, THREE.RGBAFormat); t.colorSpace = SRGB; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.flipY = true; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  imgTex.set(img, t); return t;
}

// ---- geometry: matches the ray tracer's shapes (scene units, before the object's size)
const UNIT = {};
function unitGeo(type) {
  if (UNIT[type]) return UNIT[type];
  let g;
  if (type === "sphere") g = new THREE.SphereGeometry(1, 64, 40);
  else if (type === "cube") g = new THREE.BoxGeometry(2, 2, 2);
  else if (type === "cylinder") g = new THREE.CylinderGeometry(1, 1, 2, 64, 1);
  else if (type === "cone") g = new THREE.ConeGeometry(1, 2, 64, 1);
  else if (type === "torus") { g = new THREE.TorusGeometry(0.72, 0.28, 32, 96); g.rotateX(-Math.PI / 2); }
  else if (type === "bulb") g = new THREE.SphereGeometry(1, 20, 14);
  UNIT[type] = g; return g;
}
// imported / pack models: one triangle list per (mesh, displacement, smooth, colours)
// plants (0.21): a leaf and bark picture, unless something else covers the surface. Its maker is desktop only: worldHooks.skin
const skinned = (o) => !!(worldHooks.skin && o.type === "mesh" && o.mesh && o.mesh.skin && o.mesh.pu && o.mesh.pu.length === o.mesh.f.length * 2 && o.vc !== false && !o.img && (!o.pat || o.pat === "None") && !(S.MATS[o.mat] || {}).tex && !(o.mat === "Custom" && (o.pglass > 0 || o.ptrans > 0)) && !SF.active(o));
const meshGeoCache = new WeakMap();
function meshGeo(o) {
  const sk = skinned(o), pu = o.mesh.pu, mv = M.meshVerts(o), f = o.mesh.f, tc = o.vc !== false ? o.mesh.tc : null, key = (o.disp || 0) + "|" + (o.smooth ? 1 : 0) + "|" + (tc ? 1 : 0) + (sk ? "|skin" : "");
  let per = meshGeoCache.get(o.mesh); if (!per) { per = new Map(); meshGeoCache.set(o.mesh, per); }
  if (per.has(key)) return per.get(key);
  const n = f.length, P = new Float32Array(n * 3), N = new Float32Array(n * 3), UV = new Float32Array(n * 2), C = tc ? new Float32Array(n * 3) : null, v = mv.v;
  for (let t = 0; t < n; t += 3) {
    const a = f[t] * 3, b = f[t + 1] * 3, c = f[t + 2] * 3;
    const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
    let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);   // box-projected texture coordinates
    for (let j = 0; j < 3; j++) {
      const i = f[t + j] * 3, q = (t + j) * 3;
      P[q] = v[i]; P[q + 1] = v[i + 1]; P[q + 2] = v[i + 2];
      if (o.smooth || (sk && pu[t * 2] >= 128 && pu[t * 2 + 2] >= 128)) { N[q] = mv.n[i]; N[q + 1] = mv.n[i + 1]; N[q + 2] = mv.n[i + 2]; } else { N[q] = nx; N[q + 1] = ny; N[q + 2] = nz; }
      const u2 = (t + j) * 2; if (ax >= ay && ax >= az) { UV[u2] = v[i + 2] * 0.5; UV[u2 + 1] = v[i + 1] * 0.5; } else if (ay >= az) { UV[u2] = v[i] * 0.5; UV[u2 + 1] = v[i + 2] * 0.5; } else { UV[u2] = v[i] * 0.5; UV[u2 + 1] = v[i + 1] * 0.5; }
      if (C) { C[q] = tc[t] / 255 * 0.92; C[q + 1] = tc[t + 1] / 255 * 0.92; C[q + 2] = tc[t + 2] / 255 * 0.92; }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.BufferAttribute(N, 3)); g.setAttribute("uv", new THREE.BufferAttribute(UV, 2));
  const box = o.mesh.buv; if (box && box.length === n * 2) UV.set(box);   // pieces of a broken object keep the old pattern coordinates
  if (sk) for (let i = 0; i < n * 2; i++) UV[i] = pu[i] / 255;
  if (o.mesh.uv && o.mesh.uv.length === n * 2) g.setAttribute("wbuv", new THREE.BufferAttribute(o.mesh.uv, 2));
  if (C) { const lin = new Float32Array(C.length); const tmp = new THREE.Color(); for (let i = 0; i < C.length; i += 3) { tmp.setRGB(C[i], C[i + 1], C[i + 2], SRGB); lin[i] = tmp.r; lin[i + 1] = tmp.g; lin[i + 2] = tmp.b; } g.setAttribute("color", new THREE.BufferAttribute(lin, 3)); }
  g.computeBoundingSphere(); g.computeBoundingBox();
  per.set(key, g); return g;
}
// ---- materials: the Pixel Scape presets as physically based materials
function hueCol(o, m) {
  if (!o.hue) return m.col;
  const h = o.hue / 360 * 6, s = 0.7, v = Math.max(...m.col), c = v * s, x = c * (1 - Math.abs(h % 2 - 1)), mm = v - c;
  const r = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.floor(h) % 6]; return [r[0] + mm, r[1] + mm, r[2] + mm];
}
// the Custom material (0.16): every dial is a physical property
function customMaterial(o) {
  const vc = o.type === "terrain" || (o.type === "mesh" && o.vc !== false && !!o.mesh.tc), c = hexCol(o.pcol, new THREE.Color(0.6, 0.6, 0.6)), glass = o.pglass || 0;
  const mat = new THREE.MeshPhysicalMaterial({ color: vc ? new THREE.Color(1, 1, 1) : c, vertexColors: vc, metalness: o.pmet || 0, roughness: o.prough == null ? 0.5 : o.prough, ior: Math.max(1, Math.min(2.333, o.pior || 1.5)),
    clearcoat: o.pcoat || 0, clearcoatRoughness: 0.04, sheen: o.psheen || 0, sheenRoughness: 0.4, side: o.type === "mesh" && !glass ? THREE.DoubleSide : THREE.FrontSide });
  if (o.psheen) mat.sheenColor.copy(c).lerp(new THREE.Color(1, 1, 1), 0.4);
  if (glass) {   // solid glass: clear at the surface, coloured by the distance light travels inside
    mat.transmission = glass; mat.thickness = o.s || 1; mat.color.lerp(new THREE.Color(1, 1, 1), glass); mat.attenuationColor.copy(c); mat.attenuationDistance = (o.s || 1) * 1.2;
  }
  if (o.pglow) { mat.emissive.copy(c); mat.emissiveIntensity = o.pglow; }
  return mat;
}
function material(o) {
  if (o.type === "terrain") {   // the ground is painted first, then the surface layers go over it
    const m = terrainMaterial(o); if (!SF.active(o)) return m;
    const ground = m.onBeforeCompile, key = m.customProgramCacheKey(); attachLayers(m, o); const over = m.onBeforeCompile, key2 = m.customProgramCacheKey();
    m.onBeforeCompile = (sh) => { ground(sh); over(sh); }; m.customProgramCacheKey = () => key + "|" + key2; return m;
  }
  const custom = o.mat === "Custom", m = S.MATS[o.mat] || S.MATS.Matte, vc = o.type === "terrain" || (o.type === "mesh" && o.vc !== false && !!o.mesh.tc);
  const P = { Chrome: [1, 0.06], Gold: [1, 0.2], Glossy: [0, 0.18], Matte: [0, 0.92], Stone: [0, 1], Neon: [0, 0.5], Checker: [0, 0.4] }[o.mat] || [0, 0.8];
  const mat = custom ? customMaterial(o) : new THREE.MeshPhysicalMaterial({ color: vc ? new THREE.Color(1, 1, 1) : col3(hueCol(o, m)), metalness: P[0], roughness: P[1], vertexColors: vc, side: o.type === "mesh" ? THREE.DoubleSide : THREE.FrontSide });
  if (o.mat === "Glossy") { mat.clearcoat = 1; mat.clearcoatRoughness = 0.08; }
  if (!custom && o.refl != null && o.type !== "terrain") { mat.metalness = Math.min(1, o.refl * 1.2); mat.roughness = Math.max(0.04, 1 - o.refl); }
  if (m.emit) { mat.emissive = col3(hueCol(o, m)); mat.emissiveIntensity = 1.2; }
  let map = null;
  if (o.type !== "terrain") {
    if (o.img) map = imageTexture(o.img);
    else if (o.pat && o.pat !== "None" && PATTERNS[o.pat]) map = PATTERNS[o.pat]();
    else if (m.tex === 1) map = PATTERNS.stone();
    else if (m.tex === 2) map = PATTERNS.checker();
  }
  if (map) { map = map.clone(); map.needsUpdate = true; const k = o.img ? (o.ts || 1) * o.s : m.tex === 2 && (!o.pat || o.pat === "None") ? 2 * o.s : (o.ts || 1) * 2 * o.s; map.repeat.set(k, k); mat.map = map; if (o.img) mat.color.setRGB(0.9, 0.9, 0.9); }
  mat.envMapIntensity = mat.metalness > 0.5 || mat.transmission > 0 ? 1.1 : o.mat === "Glossy" || mat.clearcoat > 0.4 ? 0.6 : 0.3;
  if (o.bump > 0) { mat.bumpMap = PATTERNS.Noise(); mat.bumpScale = o.bump * 3; }
  if (SF.active(o)) attachLayers(mat, o);   // surface layers (bitmaps over the base material)
  if (skinned(o)) {   // bytes of the plant's colours x the picture; WHITE in it means unchanged
    const k = worldHooks.skin(o.mesh.skin); if (k) { mat.map = k.map.clone(); mat.normalMap = k.normal.clone(); mat.color.multiplyScalar(k.gain); mat.alphaTest = 0.35; mat.bumpMap = null; if (o.mat === "Matte" && o.refl == null) mat.roughness = 0.72; }
  }
  if ((o.plant || mat.normalMap) && !SF.active(o) && !(custom && o.ptrans > 0)) leafy(mat, !!mat.normalMap);
  if (custom && o.ptrans > 0) translucent(mat, o);   // light that glows through
  return mat;
}
// leaves are thin: light from behind shines through them, a little yellower. The shadow map still decides what gets light at all
function leafy(mat, half) {
  mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace("#include <lights_physical_pars_fragment>", `#include <lights_physical_pars_fragment>
void RE_Direct_Leaf(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  RE_Direct_Physical(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  ${half ? "if (vMapUv.x < 0.45) " : ""}reflectedLight.directDiffuse += max(0.0, -dot(geometryNormal, directLight.direction)) * directLight.color * BRDF_Lambert(material.diffuseColor * vec3(0.95, 0.9, 0.35)); }
#undef RE_Direct
#define RE_Direct RE_Direct_Leaf`); }; mat.customProgramCacheKey = () => (half ? "leaf half" : "leaf");
}
function disposeMat(m) { if (!m) return; if (m.map) m.map.dispose(); if (m.normalMap) m.normalMap.dispose(); m.dispose(); }

// what has to change for an object's geometry / material to be rebuilt (anything else is just a transform)
function texKey(o) { return o.img ? (o.img.name + o.img.w + "x" + o.img.h + "#" + (o.img.__k || (o.img.__k = Math.random().toString(36).slice(2)))) : ""; }
function lookKey(o) { if (o.type === "terrain") return "terrain|" + layersKey(o); const textured = o.img || (o.pat && o.pat !== "None"); return [o.plant ? "leaf" : "", skinned(o) ? o.mesh.skin : "", o.mat, o.hue, o.refl, o.pat, texKey(o), o.ts, o.bump, o.vc, textured || (S.MATS[o.mat] || {}).tex ? o.s : "", layersKey(o), o.mat === "Custom" ? [o.pcol, o.pmet, o.prough, o.pglass, o.pior, o.pcoat, o.psheen, o.pglow, o.s, o.ptrans > 0].join() : ""].join("|"); }
function geoKey(o, scene) {
  if (o.type === "mesh") return o.mesh.id + "|" + o.disp + "|" + o.smooth + "|" + (o.vc !== false) + (skinned(o) ? "|skin" : "");
  return o.type;
}

// ---- sky dome: the ray tracer's sky gradient, sun glow and clouds
const SKY_VERT = `varying vec3 vDir; void main(){ vDir = normalize((modelMatrix * vec4(position, 0.0)).xyz); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`;
const SKY_FRAG = `uniform vec3 zen; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 glowC; uniform float gk; uniform float clouds; uniform vec3 cloudC; uniform int steps; uniform vec2 drift; varying vec3 vDir;
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
float fb(vec2 p){ float a = 1.0, s = 0.0, n = 0.0; for (int o = 0; o < 5; o++) { s += a * vn(p); n += a; a *= 0.5; p *= 2.03; } return s / n; }
// clouds with depth: a layer from 1 to 2 units up, walked through from the eye, and from each step a little way towards the sun
float h3(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float vn3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); vec2 e = vec2(0.0, 1.0);
  return mix(mix(mix(h3(i), h3(i+e.yxx), f.x), mix(h3(i+e.xyx), h3(i+e.yyx), f.x), f.y), mix(mix(h3(i+e.xxy), h3(i+e.yxy), f.x), mix(h3(i+e.xyy), h3(i+e.yyy), f.x), f.y), f.z); }
float puff(vec3 p, bool fine){ float h = p.y - 1.0; if (h < 0.0 || h > 1.0) return 0.0; p.xz += drift;
  float s = clamp((vn(p.xz * 0.6 + 11.0) * 0.6 + vn(p.xz * 1.6 + 5.0) * 0.4 - (0.74 - clouds * 0.62)) * 3.4, 0.0, 1.0); if (s <= 0.0) return 0.0;
  float top = 0.2 + 0.8 * s; s *= smoothstep(0.0, 0.08, h) * (1.0 - smoothstep(top * 0.45, top, h));
  float e = abs(vn3(p * 3.4) * 2.0 - 1.0) * 0.55 + abs(vn3(p * 7.9 + 3.0) * 2.0 - 1.0) * 0.3; e += fine ? abs(vn3(p * 18.0) * 2.0 - 1.0) * 0.17 : 0.07;   // round billows: creases where the noise crosses its middle
  return clamp((s - (1.0 - e) * 0.62 * (1.0 - s * 0.45)) * 1.7, 0.0, 1.0); }
vec4 march(vec3 d, float sd){ float t0 = 1.0 / d.y, t1 = min(2.0 / d.y, t0 + 9.0), dt = (t1 - t0) / float(steps), t = t0 + dt * h2(gl_FragCoord.xy), T = 1.0; vec3 L = vec3(sunDir.x, max(sunDir.y, 0.06), sunDir.z), C = vec3(0.0);
  float edge = 0.75 + 1.6 * pow(sd, 10.0); vec3 shade = mix(hor, zen, 0.45) * 0.5 + cloudC * 0.1;
  float lo = 1.0 - smoothstep(0.1, 0.4, sunDir.y); vec3 warm = glowC / max(max(glowC.r, max(glowC.g, glowC.b)), 0.001);   // low sun: dusky undersides and sun-coloured edges, not grey
  shade = mix(shade, mix(zen, warm * max(hor.r, max(hor.g, hor.b)), 0.4) * 0.42, lo * 0.85); vec3 lit = mix(cloudC, cloudC * mix(vec3(1.0), warm, 0.75), lo * (0.45 + 0.55 * pow(sd, 3.0)));
  for (int i = 0; i < steps; i++) { vec3 p = d * t; float q = puff(p, true);
    if (q > 0.003) { float a = 0.0; for (int j = 1; j <= (steps > 12 ? 4 : 2); j++) a += puff(p + L * (0.05 * float(j * j)), false) * 0.05 * float(2 * j - 1) * (steps > 12 ? 1.0 : 2.0);
      float sun = exp(-a * 9.0) * 0.8 + exp(-a * 2.2) * 0.25, w = exp(-q * dt * 11.0); C += T * (1.0 - w) * (lit * sun * edge * (0.65 + 0.35 * (1.0 - exp(-q * 9.0))) + shade * (0.55 + 0.6 * (p.y - 1.0))); T *= w; if (T < 0.02) break; }
    t += dt; }
  return vec4(C, 1.0 - T); }
void main(){ vec3 d = normalize(vDir); float y = max(d.y, 0.0), k = pow(y, 0.45); vec3 c = mix(hor, zen, k);
  if (d.y < 0.0) c *= 1.0 - min(-d.y * 4.0, 1.0) * 0.35;
  float sd = max(dot(d, sunDir), 0.0); c += glowC * (pow(sd, 12.0) * 0.35 + pow(sd, 900.0) * 2.5) * gk;
  if (clouds > 0.0 && steps > 0) { if (d.y > 0.03) { vec4 m = march(d, sd); float f = smoothstep(0.03, 0.16, d.y); c = mix(c, c * (1.0 - m.a) + m.rgb, f); } }
  else if (clouds > 0.0 && d.y > 0.02) { float t = 40.0 / d.y; vec2 q = d.xz * t * 0.025; float cl = clamp((fb(q + vec2(3.1, 7.7)) - (0.72 - clouds * 0.42)) * 3.2, 0.0, 1.0) * min(d.y * 6.0, 1.0); c = mix(c, cloudC * (0.55 + 0.45 * y) + glowC * 0.08, cl * 0.85); }
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const toLin = (a) => { const c = col3(a); return new THREE.Vector3(c.r, c.g, c.b); };

// terrain = how the mountains are drawn: "live" (best one ready, the rest is worked out in pauses), "quick" (thumbnails), 512 or 1024 (renders)
// The sun's glint on water or lacquer can be brighter than a reflection picture can hold (65504). It then counts as endless, and one such dot
// turns every metal in the picture black. 1000 is still far above white
THREE.ShaderChunk.opaque_fragment += "\ngl_FragColor.rgb = min(gl_FragColor.rgb, vec3(1000.0));\n";
export const shiny = (m) => !!(m && m.isMeshStandardMaterial && (m.metalness > 0.3 || m.clearcoat > 0.5));   // shows its surroundings
export class World {
  constructor(terrain) {
    this.terrain = terrain || "live"; this.pending = [];
    this.scene = new THREE.Scene(); this.lie = 0; settles(this.scene, () => this.lie);
    this.nodes = new Map();          // engine object -> { node, key }
    this.sun = new THREE.DirectionalLight(0xffffff, 3); this.sun.castShadow = true;
    const sc = this.sun.shadow; sc.mapSize.set(2048, 2048); sc.bias = -0.0004; sc.normalBias = 0.03; sc.camera.near = 0.5; sc.camera.far = 220;
    this.scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1); this.scene.add(this.hemi);
    this.skyMat = new THREE.ShaderMaterial({ vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { zen: { value: new THREE.Vector3() }, hor: { value: new THREE.Vector3() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, glowC: { value: new THREE.Vector3(1, 1, 1) }, gk: { value: 1 }, clouds: { value: 0 }, cloudC: { value: new THREE.Vector3() }, steps: { value: 0 }, drift: { value: new THREE.Vector2() } } });
    this.skyMat.toneMapped = true;
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), this.skyMat); this.sky.frustumCulled = false; this.sky.renderOrder = 5;   /* after the solid things, so the sky behind them costs nothing */  this.scene.add(this.sky);
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 }));
    this.ground.rotation.x = -Math.PI / 2; this.ground.receiveShadow = true; this.scene.add(this.ground);
    this.waterGeo = new THREE.PlaneGeometry(240, 240, 160, 160); this.waterGeo.rotateX(-Math.PI / 2); this.waterBase = Float32Array.from(this.waterGeo.getAttribute("position").array);
    this.waterMat = new THREE.MeshPhysicalMaterial({ color: 0x05171f, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.92, envMapIntensity: 1 }); bare(this.waterMat);
    this.water = new THREE.Mesh(this.waterGeo, this.waterMat); this.water.receiveShadow = true; this.scene.add(this.water); this.mirror = createMirror(this);
    this.skyKey = ""; this.envRT = null; this.waveT = 0; this.old = [];
  }
  // sky, sun, ambient, fog, ground and water from the scene settings
  syncEnv(sc, renderer) {
    const sk = S.skyOf(sc), sunK = (sc.sunPow == null ? 100 : sc.sunPow) / 100, ambK = (sc.ambPow == null ? 100 : sc.ambPow) / 100;
    let sunC = sk.sun; if (sc.sunCol) { const c = hexCol(sc.sunCol, null); if (c) { const lv = Math.max(...sk.sun), m = Math.max(c.r, c.g, c.b) || 1; sunC = [c.r / m * lv, c.g / m * lv, c.b / m * lv]; } }
    const az = sc.sunAz * Math.PI / 180, al = sc.sunAlt * Math.PI / 180, L = new THREE.Vector3(Math.cos(al) * Math.sin(az), Math.sin(al), Math.cos(al) * Math.cos(az));
    const u = this.skyMat.uniforms; u.zen.value.copy(toLin(sk.zen)); u.hor.value.copy(toLin(sk.hor)); u.sunDir.value.copy(L); u.glowC.value.copy(toLin(sunC)); u.gk.value = Math.min(1.6, 0.25 + sunK * 0.75); u.clouds.value = (sc.clouds || 0) / 100;
    u.steps.value = sc.cloud3d && !window.__psWeb ? (typeof this.terrain === "number" ? 64 : CLOUD_FAST) : 0;   // fine in renders, coarse while the view moves; the viewport draws a finer one when it rests
    const go = (sc.cloudGo || 0) / 100 * 0.12 * (this.waveT || 0), wa = (sc.wind || 0) * Math.PI / 180; u.drift.value.set(-Math.cos(wa) * go, -Math.sin(wa) * go);
    if (sk.own) { u.cloudC.value.copy(u.hor.value).multiplyScalar(1.35).addScalar(0.02); u.cloudC.value.clampScalar(0, 1); } else {   // white by day; a low sun colours them, and after dark only the moon or the last glow lights them
      const lit = u.zen.value.clone().lerp(u.hor.value, 0.5).multiplyScalar(0.8).add(toLin(sunC).multiplyScalar(0.6)), k = sc.sky === "Night" ? 1 : THREE.MathUtils.smoothstep(20 - (sc.sunAlt == null ? 90 : sc.sunAlt), 0, 18);
      u.cloudC.value.set(1, 0.98, 0.95).lerp(lit, k).clampScalar(0, 1);
    }
    const lv = Math.max(...sunC) || 1; this.sun.color.copy(col3([sunC[0] / lv, sunC[1] / lv, sunC[2] / lv])); this.sun.intensity = Math.PI * lv * sunK * (sc.sunAlt < 0 ? 0 : 1) * 0.95;
    const cx = sc.cam ? sc.cam.tx : 0, cz = sc.cam ? sc.cam.tz : 0;
    this.sun.target.position.set(cx, 0, cz); this.sun.position.set(cx + L.x * 90, Math.max(2, L.y * 90), cz + L.z * 90);
    const ext = Math.min(90, Math.max(18, (sc.cam ? sc.cam.dist : 20) * 1.3)), scam = this.sun.shadow.camera; scam.left = -ext; scam.right = ext; scam.top = ext; scam.bottom = -ext; scam.updateProjectionMatrix(); this.sun.shadow.normalBias = Math.max(0.03, 4 * ext / this.sun.shadow.mapSize.x);   /* two dots of the shadow picture: less leaves grain on sunlit surfaces */
    this.hemi.color.copy(col3(sk.amb)); this.hemi.groundColor.copy(col3(sk.amb.map((v) => v * 0.45))); this.hemi.intensity = Math.PI * ambK * 0.9;
    const hor = col3(sk.hor), dens = (sc.haze || 0) / 100 * 0.035 + (sc.fog || 0) / 100 * 0.05;
    this.scene.fog = dens > 0.0005 ? new THREE.FogExp2(hor, dens) : null;
    // ground plane
    this.ground.visible = !!sc.ground;
    const gm = this.ground.material, gmap = sc.sky === "Night" ? PATTERNS.night() : PATTERNS.ground();
    if (gm.map !== gmap) { gm.map = gmap.clone(); gm.map.needsUpdate = true; gm.map.repeat.set(800, 800); if (sc.sky !== "Night") gm.map.repeat.set(40, 40); gm.roughness = sc.sky === "Night" ? 0.5 : 0.95;
      if (sc.sky === "Night") gm.normalMap = null; else { gm.normalMap = PATTERNS.grit(); gm.normalMap.repeat.set(218, 218); gm.normalScale.setScalar(0.55); }   // about 7 units a tile, so it never lines up with the picture
      gm.needsUpdate = true; }
    const wet = Math.max(0, Math.min(1, (sc.wet || 0) / 100)), dry = sc.sky === "Night" ? 0.5 : 0.95; gm.roughness = dry + (0.16 - dry) * wet; gm.color.setScalar(1 - 0.45 * wet); if (gm.normalMap) gm.normalScale.setScalar(0.55 - 0.4 * wet);   // rain fills the grit, darkens the ground and makes it shine
    // water
    this.water.visible = !!sc.water; this.water.position.y = sc.waterLvl || 0;
    this.waterMat.color.copy(hexCol(sc.waterCol || "#05171F")); this.waterMat.opacity = 1 - (sc.clarity || 0) / 100 * 0.65;
    this.waterMat.envMapIntensity = (sc.waterRefl == null ? 100 : sc.waterRefl) / 100 * 1.2;
    this.waterMat.roughness = 0.03 + Math.min(0.2, (sc.ripple || 0) * 0.04);
    this.waveScene = sc; this.updateWaves(0);
    // sky reflections for metals and water
    const key = [sc.sky, sc.sunAz, sc.sunAlt, sc.sunCol, sc.sunPow, sc.clouds, sc.cloud3d, sc.skyZen, sc.skyHor].join("|");
    if (renderer && key !== this.skyKey) {
      this.skyKey = key;
      if (!this.pm) { this.pm = new THREE.PMREMGenerator(renderer); this.es = new THREE.Scene(); this.dome = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), this.skyMat); this.es.add(this.dome); }   // kept: a moving sun redraws this every frame
      const rt = this.pm.fromScene(this.es, 0.02); if (this.envRT) this.envRT.dispose(); this.envRT = rt; this.scene.environment = rt.texture; this.scene.environmentIntensity = 1;
    }
  }
  updateWaves(dt) {
    const sc = this.waveScene; if (!sc || !sc.water) return false;
    const WH = Math.max(0, sc.waveH || 0), pos = this.waterGeo.getAttribute("position"), A = pos.array, B = this.waterBase;
    if (WH <= 0) { if (this._waved) { A.set(B); pos.needsUpdate = true; this.waterGeo.computeVertexNormals(); this._waved = false; } return false; }
    this.waveT += dt; const WK = 1 / Math.max(0.2, sc.waveSize || 1), wa = (sc.wind || 0) * Math.PI / 180, WC = Math.cos(wa), WS = Math.sin(wa), T = this.waveT * 0.6;
    for (let i = 0; i < A.length; i += 3) { const x = B[i], z = B[i + 2], a = (x * WC + z * WS) * WK, c = (-x * WS + z * WC) * WK;
      A[i + 1] = WH * (Math.sin(a * 1.6 + T + vnoise(a * 0.35, c * 0.35) * 4) * 0.5 + Math.sin(a * 3.1 + c * 1.3 + T * 1.3) * 0.22 + (vnoise(a * 1.9 + 7, c * 1.9) - 0.5) * 0.6); }
    pos.needsUpdate = true; this.waterGeo.computeVertexNormals(); this._waved = true; return true;
  }
  // objects: build what is new or changed, drop what was deleted, update every transform
  syncObjects(sc) {
    setClock(this.waveT, sc); const seen = new Set(); this.pending = []; this.old.splice(0).forEach(disposeMat);
    let lights = 0;
    for (const o of sc.objs) {
      if (o.hide && !this.live) continue;   // cutting shapes: wires in the view, not in pictures
      seen.add(o);
      let rec = this.nodes.get(o);
      if (!rec) { rec = { node: this.build(o), gk: null, lk: null }; rec.node.userData.obj = o; rec.node.rotation.order = "YXZ"; this.scene.add(rec.node); this.nodes.set(o, rec); }
      const n = rec.node;
      if (o.type !== "light") {   // swap geometry / material in place, so the handles stay attached
        const hd = o.type === "terrain" ? this.mountain(o) : null, gk = hd ? hd.id + "|" + o.s + "|" + o.h : geoKey(o, sc), ghost = !!o.hide, lk = (ghost ? "hide|" : "") + lookKey(o);
        if (gk !== rec.gk) { if (n.userData.ownGeo) n.userData.ownGeo.dispose(); const g = hd ? terrainMesh(o, hd) : o.type === "mesh" ? meshGeo(o) : unitGeo(o.type); if (hd) n.raycast = raycastTerrain(n, hd, o); n.geometry = g; n.userData.ownGeo = o.type === "terrain" ? g : null; rec.gk = gk; }
        if (lk !== rec.lk || rec.gk0 !== gk) { this.old.push(n.material); /* let go at the next sync: dropping it now would throw away the compiled shader the new one shares */ n.material = ghost ? new THREE.MeshBasicMaterial({ color: 0x5effc8, wireframe: true, transparent: true, opacity: 0.16, depthWrite: false, fog: false }) : material(o); n.castShadow = n.receiveShadow = !ghost; rec.lk = lk; rec.gk0 = gk; }
      }
      const lu = n.material && n.material.userData.wbUpdate;
      n.position.set(o.x, o.y, o.z); n.rotation.set(o.type === "terrain" ? 0 : (o.rx || 0) * D2R, (o.ry || 0) * D2R, o.type === "terrain" ? 0 : (o.rz || 0) * D2R);
      if (o.type === "terrain") n.scale.set(1, 1, 1);
      else if (o.type === "light") this.syncLight(o, n, lights++);
      else n.scale.set(o.s * (o.sx || 1), o.s * (o.sy || 1), o.s * (o.sz || 1));
      if (n.material && n.material.userData.tUpdate) n.material.userData.tUpdate(o, n, sc);
      if (lu) lu(o, n);   // layer dials are uniforms: refresh every sync
      const tr = n.material && n.material.userData.trUpdate; if (tr) tr(o, n, this);
      if (o.type !== "light" && o.type !== "terrain") syncFur(this, o, n, sc);
    }
    for (const [o, rec] of this.nodes) if (!seen.has(o)) { this.drop(rec); this.nodes.delete(o); }
  }
  // settled snow stays on what moves: where did each thing stand at the start of the film?
  homes(sc) {
    const keyed = new Map(); if (this.lie > 0 && sc.motion) for (const tr of sc.motion.tracks) if (!tr.off && !tr.strips && PLACE.has(tr.p)) keyed.set(tr.on, (keyed.get(tr.on) || []).concat(tr));
    for (const [o, rec] of this.nodes) {
      const n = rec.node; if (!n.isMesh) continue; let home = null; const bent = rested(n); if (this.lie > 0) bends(n);   /* cloth, pieces and characters know where each point was */
      if (this.lie > 0 && !n.userData.sim) { const r = Object.assign({}, o), T = o.type === "terrain"; for (const tr of keyed.get(o.id) || []) { const v = MO.valueAt(tr, 0); if (tr.p === "quat") Object.assign(r, MO.quatDeg(v)); else r[tr.p] = v; }
        REST.position.set(r.x, r.y, r.z); REST.rotation.set(T ? 0 : (r.rx || 0) * D2R, (r.ry || 0) * D2R, T ? 0 : (r.rz || 0) * D2R); if (T) REST.scale.set(1, 1, 1); else REST.scale.set(r.s * (r.sx || 1), r.s * (r.sy || 1), r.s * (r.sz || 1)); REST.updateMatrix(); n.updateMatrix(); home = bent ? REST.matrix.clone() : homeOf(REST.matrix, n.matrix); }
      follow(n, home); if (n.userData.fur) follow(n.userData.fur, bent ? homeOf(REST.matrix, n.matrix) : home);
    }
  }
  moving(sc) { return sc.rain > 0 || sc.snow > 0 || sc.objs.some((o) => swaying(o) || SF.motion.anyMoving(o)) || worldHooks.moving.some((f) => f(sc)); }
  // surfaces and fur that move by themselves: bring them to this moment. -> true when something moved
  updateSurfaces(sc) {
    let any = false; setClock(this.waveT, sc);
    for (const [o, rec] of this.nodes) { const n = rec.node, sway = swaying(o); if (!sway && !SF.motion.anyMoving(o)) continue; any = true; if (n.material && n.material.userData.wbUpdate) n.material.userData.wbUpdate(o, n); if (sway) syncFur(this, o, n, sc); }
    worldHooks.tick.forEach((f) => f(this, sc)); if (any) hideOnSim(this); return any;
  }
  mountain(o) {
    if (this.terrain === "quick") return HD.ready(o, LIVE) || HD.quick(o);
    if (typeof this.terrain === "number") return HD.make(o, this.terrain);
    let hd = HD.ready(o, LIVE); if (!hd) { this.pending.push(o); hd = HD.quick(o); }
    shown.set(o, { base: S.heightmap(o), hd }); return hd;
  }
  build(o) {
    if (o.type === "light") {
      const g = new THREE.Group(); g.userData.kind = ""; return g;   // syncLight() fills it for its kind
    }
    const mesh = new THREE.Mesh(unitGeo("sphere"), new THREE.MeshBasicMaterial()); mesh.castShadow = true; mesh.receiveShadow = true; return mesh;
  }
  // a lamp: Bulb = point light + glowing ball, Spot = cone, Area = softbox. The rasteriser has no real area light with
  // shadows, so a softbox is a very wide, soft spot here; the Cinema render uses the true shape and size.
  syncLight(o, n, i) {
    const kind = LENS.LIGHT_KINDS.includes(o.kind) ? o.kind : "Bulb", u = n.userData, ball = kind === "Bulb";
    if (u.kind !== kind) {
      this.clearLight(n); u.kind = kind;
      const pl = ball ? new THREE.PointLight(0xffffff, 1, 10, 2) : new THREE.SpotLight(0xffffff, 1, 10, 0.5, 0.5, 2);
      pl.shadow.mapSize.set(ball ? 512 : 1024, ball ? 512 : 1024); pl.shadow.bias = ball ? -0.002 : -0.0006;
      if (pl.isSpotLight) { pl.position.set(0, 0, 0); pl.target.position.set(0, 0, 1); n.add(pl.target); }
      const geo = kind === "Area" ? new THREE.PlaneGeometry(1, 1) : kind === "Spot" ? new THREE.ConeGeometry(0.8, 1.6, 24, 1, true).rotateX(-Math.PI / 2) : unitGeo("bulb");
      const bulb = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, side: ball ? THREE.FrontSide : THREE.DoubleSide }));
      n.add(pl, bulb); u.pl = pl; u.bulb = bulb;
    }
    const pl = u.pl, bulb = u.bulb, c = hexCol(o.col, new THREE.Color(1, 0.9, 0.7)), R = Math.max(0.3, o.range || 6);
    pl.color.copy(c); pl.intensity = (o.pow == null ? 100 : o.pow) / 100 * 1.6 * R * R * 0.9; pl.distance = R * 3.2; pl.castShadow = o.shadow !== false && i < 4;
    if (!ball) n.rotation.x = (o.tilt == null ? 45 : o.tilt) * Math.PI / 180;
    if (kind === "Spot") { pl.angle = Math.max(1, Math.min(170, o.cone || 45)) * Math.PI / 360; pl.penumbra = Math.min(1, (o.edge == null ? 30 : o.edge) / 100); }
    if (kind === "Area") { pl.angle = Math.PI * 0.36; pl.penumbra = 1; bulb.scale.set(Math.max(0.05, o.lw || 2), Math.max(0.05, o.lh || 2), 1); }
    else bulb.scale.setScalar(Math.max(0.05, o.s || 0.25));
    bulb.material.color.copy(c); bulb.visible = o.glow !== false;
  }
  clearLight(n) {
    const u = n.userData;
    if (u.pl) { if (u.pl.target) n.remove(u.pl.target); n.remove(u.pl); u.pl.dispose(); }
    if (u.bulb) { n.remove(u.bulb); if (u.kind !== "Bulb") u.bulb.geometry.dispose(); u.bulb.material.dispose(); }
    u.pl = u.bulb = null;
  }
  drop(rec) { const n = rec.node; dropFur(n); this.scene.remove(n); if (n.userData.kind != null) this.clearLight(n); else disposeMat(n.material); if (n.userData.ownGeo) n.userData.ownGeo.dispose(); }
  sync(sc, renderer) { this.lie = lying(sc); this.syncEnv(sc, renderer); this.syncObjects(sc); worldHooks.sync.forEach((f) => f(this, sc)); hideOnSim(this); this.homes(sc); this.nearShadows(); this.metalEnv(sc, renderer); }
  // Metals and lacquer mirror the lit ground and water as well as the sky, so gold looks the same while you work as in a Final picture
  // (which mirrors the objects too, see gpurender.js: ownMirror). With the sky alone the lower half of everything shiny was blue
  metalEnv(sc, renderer) {
    if (!renderer || this.ownMirror) return; const mine = this.metalRT && this.metalRT.texture, all = []; for (const rec of this.nodes.values()) { const m = rec.node.material; if (shiny(m)) all.push(m); else if (m && mine && m.envMap === mine) { m.envMap = null; m.needsUpdate = true; } }
    if (!all.length || !(sc.ground || sc.water)) { for (const m of all) if (mine && m.envMap === mine) { m.envMap = null; m.needsUpdate = true; } return; }
    const key = Object.keys(sc).filter((k) => typeof sc[k] !== "object").map((k) => k + sc[k]).join("|");
    if (key !== this.metalKey || !mine) {
      const keep = new Set([this.sun, this.sun.target, this.hemi, this.sky, this.ground, this.water]), hid = this.scene.children.filter((n) => n.visible && !keep.has(n)), was = this.metalRT; hid.forEach((n) => { n.visible = false; }); this.mirror.off();
      // only what is in the picture is placed anew: the move handles may still hold an object that was just deleted
      const auto = this.scene.matrixWorldAutoUpdate; this.scene.matrixWorldAutoUpdate = false; keep.forEach((n) => { if (n) n.updateMatrixWorld(); });
      try { this.metalRT = this.pm.fromScene(this.scene, 0, 0.1, 1200, { position: new THREE.Vector3(0, (sc.water ? sc.waterLvl || 0 : 0) + 1.5, 0) }); this.metalKey = key; } finally { this.scene.matrixWorldAutoUpdate = auto; hid.forEach((n) => { n.visible = true; }); }
      if (was) { for (const m of all) if (m.envMap === was.texture) m.envMap = this.metalRT.texture; was.dispose(); }
    }
    for (const m of all) if (m.envMap !== this.metalRT.texture) { const first = !m.envMap; m.envMap = this.metalRT.texture; if (first) m.needsUpdate = true; }
  }
  // Shadows are drawn from the side of a solid that faces the light. Drawn from its far side (what three.js does by itself) the ground just
  // under a ball counted as inside the ball and so as lit: a bright ring between the ball and its shadow
  nearShadows() { for (const rec of this.nodes.values()) rec.node.traverse((n) => { const m = n.isMesh && n.material; if (m && m.shadowSide === null && m.side === THREE.FrontSide) m.shadowSide = THREE.FrontSide; }); }
  dispose() { this.scene.traverse((l) => { if (l.isLight && l.shadow) l.shadow.dispose(); }); this.mirror.dispose(); for (const rec of this.nodes.values()) this.drop(rec); this.nodes.clear(); this.old.splice(0).forEach(disposeMat); if (this.envRT) this.envRT.dispose(); if (this.metalRT) this.metalRT.dispose(); if (this.pm) { this.pm.dispose(); this.dome.geometry.dispose(); } this.skyMat.dispose(); this.sky.geometry.dispose(); this.ground.material.dispose(); this.waterGeo.dispose(); this.waterMat.dispose(); }
}

// add-ons that take part in every World: sync(world, scene) after its objects are placed (physics), moving(scene) -> true while the live view
// has to keep drawing, tick(world, scene) on each of those frames (plants in the wind), picture(result, data, camera) on a
// finished picture from a renderer that can't draw everything itself (smoke in Cinema)
export const worldHooks = { sync: [(w, sc) => flicker(w, sc, w.waveT)], picture: [], moving: [], tick: [], skin: null };   // lamps that flicker come first

// put a Three camera where the Pixel Scape camera is
export function placeCamera(camera, c, aspect) {
  const yw = c.yaw * Math.PI / 180, pt = c.pitch * Math.PI / 180;
  camera.position.set(c.tx + Math.sin(yw) * Math.cos(pt) * c.dist, c.ty + Math.sin(pt) * c.dist, c.tz + Math.cos(yw) * Math.cos(pt) * c.dist);
  camera.up.set(0, 1, 0); camera.lookAt(c.tx, c.ty, c.tz);
  camera.fov = c.fov; camera.aspect = aspect; camera.near = Math.max(0.05, c.dist / 400); camera.far = 2000; camera.updateProjectionMatrix();
}

// exposure and film look: the same numbers for the live view, GPU renders and Cinema renders
export function applyLook(r, sc) {
  r.toneMapping = sc.camLook === "Filmic" ? THREE.AgXToneMapping : sc.camLook === "Punchy" ? THREE.ACESFilmicToneMapping : THREE.NeutralToneMapping; r.toneMappingExposure = LENS.exposure(sc);
}
function makeRenderer(canvas, opt) {
  const r = new THREE.WebGLRenderer(Object.assign({ canvas, antialias: true, powerPreference: "high-performance" }, opt || {}));
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.0; r.outputColorSpace = SRGB;
  return r;
}

export class Viewport {
  constructor(canvas, hooks) {
    this.canvas = canvas; this.hooks = hooks || {};
    this.renderer = makeRenderer(canvas); this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.world = new World(); this.world.live = true; this.world.redraw = () => { this.dirty = true; };
    this.camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 2000);
    this.ray = new THREE.Raycaster();
    this.selBox = new THREE.BoxHelper(undefined, 0x5effc8); this.selBox.visible = false; this.selBox.material.depthTest = false; this.selBox.renderOrder = 10; this.world.scene.add(this.selBox);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x5effc8, transparent: true, opacity: 0.9, depthTest: false, fog: false }));
    this.ring.visible = false; this.ring.renderOrder = 11; this.world.scene.add(this.ring);
    this.tc = new TransformControls(this.camera, canvas); this.tc.setSize(0.9);
    this.tcHelper = this.tc.getHelper(); this.world.scene.add(this.tcHelper);
    this.tc.addEventListener("dragging-changed", (e) => { this.hooks.onGizmoDrag && this.hooks.onGizmoDrag(e.value, this.tc.object && this.tc.object.userData.obj); });
    this.tc.addEventListener("objectChange", () => { const n = this.tc.object; if (n && this.hooks.onGizmoChange) this.hooks.onGizmoChange(n.userData.obj, n, this.tc.mode); });
    this.data = null; this.sel = null; this.dirty = true; this.last = performance.now();
    const ro = new ResizeObserver(() => this.resize()); ro.observe(canvas.parentElement || canvas); this.resize();
    const loop = (t) => { const dt = Math.min(0.1, (t - this.last) / 1000); this.last = t; if (!this.paused) { const waved = this.world.updateWaves(dt); if (this.data && this.world.moving(this.data)) { if (!waved) this.world.waveT += dt; this.world.updateSurfaces(this.data); this.dirty = true; } if (waved) this.dirty = true; if (this.dirty) { this.draw(); this.drawn = t; } else if (this.coarse && t - this.drawn > 220) this.draw(true); } requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
  resize() { const p = this.canvas.parentElement, w = Math.max(50, p.clientWidth), h = Math.max(50, p.clientHeight); this.renderer.setSize(w, h, false); this.dirty = true; }
  // scene data -> Three; gizmo = "move" | "rotate" | "scale" | "sculpt"
  sync(data, sel, gizmo) {
    this.data = data; this.sel = sel; this.world.sync(data, this.renderer); this.sharpen();
    const rec = sel ? this.world.nodes.get(sel) : null;
    if (rec && gizmo !== "sculpt" && gizmo !== "edit" && !(sel.type === "light" && gizmo === "scale")) {
      if (this.tc.object !== rec.node) this.tc.attach(rec.node);
      this.tc.setMode(gizmo === "rotate" ? "rotate" : gizmo === "scale" ? "scale" : "translate");
      const flat = gizmo === "rotate" && (sel.type === "terrain" || sel.type === "light"); this.tc.showX = this.tc.showZ = !flat; this.tc.showY = true;
    } else if (this.tc.object) this.tc.detach();
    this.selBox.visible = !!rec; if (rec) this.selBox.setFromObject(rec.node);
    this.dirty = true;
  }
  // finish the mountains once the dials rest: a few milliseconds of work at a time, so the window stays smooth
  sharpen() {
    clearTimeout(this.hdTimer); this.job = null; this.hooks.onMountains && this.hooks.onMountains(this.world.pending.length); if (!this.world.pending.length) return;
    const work = () => {
      if (!this.job) { const o = this.world.pending[0]; if (!o) return; this.job = HD.build(o, LIVE); }
      const t = performance.now(); let s; do s = this.job.next(); while (!s.done && performance.now() - t < 14);
      if (s.done) { this.job = null; this.world.syncObjects(this.data); this.dirty = true; this.hooks.onMountains && this.hooks.onMountains(this.world.pending.length); if (!this.world.pending.length) return; }
      this.hdTimer = setTimeout(work, 4);
    };
    this.hdTimer = setTimeout(work, 220);
  }
  draw(rest) {   // rest = nothing moved for a moment: the clouds get their fine picture
    if (!this.data) return;
    const cs = this.world.skyMat.uniforms.steps; if (cs.value) cs.value = rest ? CLOUD_REST : CLOUD_FAST; this.coarse = cs.value === CLOUD_FAST;
    const w = this.canvas.width, h = this.canvas.height; placeCamera(this.camera, (this.hooks.camera && this.hooks.camera()) || this.data.cam, w / h);   // playback can aim or shake the camera without changing the scene's own
    if (this.selBox.visible && this.sel) { const rec = this.world.nodes.get(this.sel); if (rec) this.selBox.setFromObject(rec.node); }
    if (this.peers) this.drawPeers();
    const r = this.renderer, fx = active(this.data), tools = fx ? [this.selBox, this.ring, this.tcHelper].concat((this.peers || []).map((p) => p.box)).filter((n) => n.visible) : [];
    tools.forEach((n) => { n.visible = false; }); applyLook(r, this.data); if (!window.__psWeb) this.world.mirror.update(r, this.camera, w / 2, h / 2);   // drawing the scene twice is too much for a phone
     r.render(this.world.scene, this.camera); this.dirty = false;
    if (fx) {   // the mood goes over the scene, then the handles and outlines over the mood
      if (!this.fx) { this.fx = new Finisher(r); this.over = new THREE.Scene(); } this.fx.draw(this.world, this.data, this.camera, this.world.waveT, this.hooks.time && this.hooks.time()); tools.forEach((n) => { n.visible = true; });
      if (tools.length) { const auto = r.autoClear; this.over.children = tools; r.autoClear = false; r.render(this.over, this.camera); r.autoClear = auto; this.over.children = []; }
    }
    if (this.hooks.onDraw) this.hooks.onDraw();
  }
  ndc(cx, cy) { const r = this.canvas.getBoundingClientRect(); return new THREE.Vector2((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height) * 2 + 1); }
  // a ray in the shape the engine's helpers use ({ ox, oy, oz, dx, dy, dz })
  rayAt(cx, cy) { placeCamera(this.camera, this.data.cam, this.canvas.width / this.canvas.height); this.ray.setFromCamera(this.ndc(cx, cy), this.camera); const o = this.ray.ray.origin, d = this.ray.ray.direction; return { ox: o.x, oy: o.y, oz: o.z, dx: d.x, dy: d.y, dz: d.z }; }
  // the object under the pointer (or null)
  pick(cx, cy) {
    this.rayAt(cx, cy);
    const nodes = []; for (const rec of this.world.nodes.values()) nodes.push(rec.node);
    const hits = this.ray.intersectObjects(nodes, true);
    for (const h of hits) { let n = h.object; while (n && !(n.userData && n.userData.obj)) n = n.parent; if (n) return { obj: n.userData.obj, point: h.point }; }
    return null;
  }
  overGizmo() { return !!((this.tc.object && this.tc.axis) || (this.tc2 && this.tc2.object && this.tc2.axis)); }   // tc2: the camera path's arrows
  setRing(p, radius) { if (!p) { if (this.ring.visible) { this.ring.visible = false; this.dirty = true; } return; } this.ring.visible = true; this.ring.position.set(p.x, p.y + 0.03, p.z); this.ring.scale.setScalar(radius); this.dirty = true; }
  // screen position (client px) of a world point, for drop previews and tests
  project(x, y, z) { const v = new THREE.Vector3(x, y, z).project(this.camera), r = this.canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height, z: v.z }; }
  // building together (D4): what the others have selected, as an outline in their colour with their name over it
  setPeers(list) {
    this.peers = this.peers || [];
    while (this.peers.length > list.length) { const p = this.peers.pop(); this.world.scene.remove(p.box); p.box.geometry.dispose(); p.box.material.dispose(); p.tag.remove(); }
    while (this.peers.length < list.length) {
      const box = new THREE.BoxHelper(undefined, 0xffffff); box.material.depthTest = false; box.material.transparent = true; box.renderOrder = 9; this.world.scene.add(box);
      const tag = document.createElement("div"); tag.className = "ps-peer-tag"; (this.canvas.parentElement || document.body).appendChild(tag);
      this.peers.push({ box, tag });
    }
    list.forEach((it, i) => { const p = this.peers[i]; p.obj = it.obj; p.box.material.color.set(it.color); p.tag.textContent = it.name; p.tag.style.borderColor = it.color; p.tag.style.color = it.color; });
    this.dirty = true;
  }
  drawPeers() {
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight, b3 = new THREE.Box3(), v = new THREE.Vector3();
    for (const p of this.peers) {
      const rec = p.obj && this.world.nodes.get(p.obj);
      p.box.visible = !!rec; if (!rec) { p.tag.style.display = "none"; continue; }
      p.box.setFromObject(rec.node); b3.setFromObject(rec.node); b3.getCenter(v); v.y = b3.max.y; v.project(this.camera);
      const on = v.z < 1 && Math.abs(v.x) <= 1.1 && Math.abs(v.y) <= 1.1; p.tag.style.display = on ? "" : "none";
      if (on) p.tag.style.transform = "translate(" + ((v.x + 1) / 2 * W).toFixed(0) + "px," + ((1 - v.y) / 2 * H).toFixed(0) + "px) translate(-50%, -130%)";
    }
  }
  // a still of the viewport as a PNG data URL
  grab() { this.draw(); return this.canvas.toDataURL("image/png"); }
}

// small stills of a scene (library thumbnails and asset icons), drawn on one shared offscreen renderer
let snapR = null, snapCanvas = null;
export function snapshot(data, cam, w, h) {
  if (!snapR) { snapCanvas = document.createElement("canvas"); snapR = makeRenderer(snapCanvas, { preserveDrawingBuffer: true }); snapR.setPixelRatio(1); }
  snapR.setSize(w, h, false);
  const world = new World("quick"), camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 2000);
  world.sync(Object.assign({ cam }, data), snapR); placeCamera(camera, cam, w / h);
  snapR.render(world.scene, camera);
  const url = snapCanvas.toDataURL("image/png"); world.dispose(); return url;
}
