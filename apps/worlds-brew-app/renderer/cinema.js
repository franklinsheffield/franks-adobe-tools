// Pixel Scape app: the Cinema renderer (0.16). A path tracer: light bounces around the scene the way it does in a room,
// so there is colour spill, soft shadows from big lamps, real glass and metal, and lens blur, with no per-effect tricks.
//   1. prepareScene()  the live view's World -> plain physical meshes (surface layers and relief are baked to texture maps)
//   2. renderCinema()  adds one light sample per pixel at a time (three-gpu-pathtracer, on the graphics card), showing progress
//   3. finish          noise filter guided by the scene's shapes, sky, haze, bloom, exposure and film look
import * as THREE from "three";
import { World, placeCamera, applyLook, worldHooks } from "./view3d.js";
import { picTexture } from "./surfaces.js";
import { glowPicture } from "./translucent.js";
import { cinemaFur } from "./furview.js";
import { GLSL as TERRAIN, uniforms as terrainUniforms } from "./terrainlook.js";
import { passBuffers } from "./gpurender.js";
import { finishPicture } from "./moodfx.js";
import { SNOW, lying, snowRays, snowColours, snowHomes, rest, rested } from "./lying.js";
import { printMeshes } from "./footsteps3d.js";
import { WebGLPathTracer, PhysicalCamera, PhysicalSpotLight, ShapedAreaLight } from "./vendor/pathtracer.js";

const LENS = window.require("../engine/lens.js"), SF = window.require("../engine/surface.js");
export const SAMPLES = { draft: 48, final: 400 };
let R = null, canvas = null;
function renderer() {
  if (R && !R.getContext().isContextLost()) return R;   // a card that gave up between two renders: start afresh
  canvas = document.createElement("canvas");
  R = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: "high-performance" });
  R.setPixelRatio(1); R.outputColorSpace = THREE.SRGBColorSpace; R.autoClear = true;
  return R;
}
// a pause for the window (a message, so the browser can't throttle it like a timer)
const breathe = () => new Promise((res) => { const ch = new MessageChannel(); ch.port1.onmessage = () => { ch.port1.close(); res(); }; ch.port2.postMessage(0); });

// ---- full-screen passes
const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quadGeo = new THREE.PlaneGeometry(2, 2);
const FS_VERT = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
const pass = (fragmentShader, uniforms, extra) => new THREE.Mesh(quadGeo, new THREE.ShaderMaterial(Object.assign({ vertexShader: FS_VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false }, extra || {})));
function draw(r, mesh, target) { const s = new THREE.Scene(); s.add(mesh); mesh.frustumCulled = false; r.setRenderTarget(target || null); r.render(s, quadCam); r.setRenderTarget(null); }
const floatRT = (w, h, o) => new THREE.WebGLRenderTarget(w, h, Object.assign({ type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }, o || {}));

// ---- 1. the scene
// per-corner data of a node's geometry in world space: position 3, normal 3, local position 3, local normal 3, uv 2, model uv 2, colour 3, thickness 1 (translucent.js), rest place 3, rest normal 3 (lying.js)
const STRIDE = 26;
function corners(node) {
  const g = node.geometry, at = (n) => g.getAttribute(n), P = at("position"), N = at("normal"), U = at("uv"), M = at("wbuv"), C = at("color"), H = at("wbth"), RP = at("wbRestP"), RN = at("wbRestN"), I = g.index, n = I ? I.count : P.count;
  const nm = new THREE.Matrix3().getNormalMatrix(node.matrixWorld), v = new THREE.Vector3(), out = new Float32Array(n * STRIDE);
  for (let k = 0; k < n; k++) {
    const i = I ? I.getX(k) : k, q = k * STRIDE;
    v.fromBufferAttribute(P, i); out[q + 6] = v.x; out[q + 7] = v.y; out[q + 8] = v.z; v.applyMatrix4(node.matrixWorld); out[q] = v.x; out[q + 1] = v.y; out[q + 2] = v.z;
    v.fromBufferAttribute(N, i); out[q + 9] = v.x; out[q + 10] = v.y; out[q + 11] = v.z; v.applyMatrix3(nm).normalize(); out[q + 3] = v.x; out[q + 4] = v.y; out[q + 5] = v.z;
    if (U) { out[q + 12] = U.getX(i); out[q + 13] = U.getY(i); }
    if (M) { out[q + 14] = M.getX(i); out[q + 15] = M.getY(i); }
    if (C) { out[q + 16] = C.getX(i); out[q + 17] = C.getY(i); out[q + 18] = C.getZ(i); } else out[q + 16] = out[q + 17] = out[q + 18] = 1;
    if (H) out[q + 19] = H.getX(i);
    if (RP) for (let e = 0; e < 3; e++) { out[q + 20 + e] = RP.getComponent(i, e); out[q + 23 + e] = RN.getComponent(i, e); }
  }
  return out;
}
// cut long triangles at their longest edge until they are of similar size, so every part of the object gets similar texture detail
export function evenOut(src, want) {
  const n = src.length / STRIDE / 3; if (n >= want) return src;
  const len2 = (t, a, b) => { const p = a * STRIDE, q = b * STRIDE; return (t[p] - t[q]) ** 2 + (t[p + 1] - t[q + 1]) ** 2 + (t[p + 2] - t[q + 2]) ** 2; };
  let area = 0; const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), tris = [];
  for (let k = 0; k < n; k++) { const t = src.subarray(k * 3 * STRIDE, (k + 1) * 3 * STRIDE); tris.push(t); e1.set(t[STRIDE] - t[0], t[STRIDE + 1] - t[1], t[STRIDE + 2] - t[2]); e2.set(t[2 * STRIDE] - t[0], t[2 * STRIDE + 1] - t[1], t[2 * STRIDE + 2] - t[2]); area += e1.cross(e2).length() / 2; }
  // in rounds, the longest first, so that running out of triangles never leaves one side of the object coarse
  const max2 = area / want * 5, longest = (t) => { const L = [len2(t, 0, 1), len2(t, 1, 2), len2(t, 2, 0)], e = L[0] >= L[1] && L[0] >= L[2] ? 0 : L[1] >= L[2] ? 1 : 2; return [e, L[e]]; };
  let out = tris, lim = 0; for (const t of tris) lim = Math.max(lim, longest(t)[1]);
  while (lim > max2 && out.length < want * 2) {
    lim = Math.max(max2, lim / 2); const todo = out; out = [];
    while (todo.length) {
      const t = todo.pop(), [a, l] = longest(t); if (l <= lim) { out.push(t); continue; }
      const b = (a + 1) % 3, mid = new Float32Array(STRIDE); for (let j = 0; j < STRIDE; j++) mid[j] = (t[a * STRIDE + j] + t[b * STRIDE + j]) / 2;
      const t1 = t.slice(), t2 = t.slice(); t1.set(mid, b * STRIDE); t2.set(mid, a * STRIDE); todo.push(t1, t2);
    }
  }
  const res = new Float32Array(out.length * 3 * STRIDE); out.forEach((t, k) => res.set(t, k * 3 * STRIDE)); return res;
}
const BAKE_VERT = `in vec2 cell; in vec3 lp; in vec3 ln; in vec3 wn; in vec3 tang; in vec2 buv; in vec2 muv; in vec3 vcol; uniform vec3 wbScale;
out vec3 wbLP; out vec3 wbLN; out vec3 wbWN; out vec2 wbUV; out vec3 vW; out vec3 vT; out vec2 vB; out vec3 vC;
void main() { wbLP = lp * wbScale; wbLN = ln / wbScale; wbWN = wn; wbUV = muv; vW = position; vT = tang; vB = buv; vC = vcol; gl_Position = vec4(cell * 2.0 - 1.0, 0.0, 1.0); }`;
/* An object with surface layers, relief or bump: draw its finished colour, shine, relief and glow into texture maps, one
   square per triangle, using the live view's own shader code. Returns { mesh, targets }. */
function bake(r, node, size, type, lit) {
  const m = node.material, src = evenOut(corners(node), 5000), n = src.length / STRIDE / 3, G = Math.ceil(Math.sqrt(n)), c = 1 / G, pad = Math.min(1.5 / size, c * 0.2), inn = c - 2 * pad, k = pad / inn;
  const geo = new THREE.BufferGeometry(), P = new Float32Array(n * 9), N = new Float32Array(n * 9), UV = new Float32Array(n * 6), T = new Float32Array(n * 12);
  const names = { position: [0, 3], wn: [3, 3], lp: [6, 3], ln: [9, 3], buv: [12, 2], muv: [14, 2], vcol: [16, 3], th: [19, 1] }, B = { cell: new Float32Array(n * 12), tang: new Float32Array(n * 18) };
  for (const q in names) B[q] = new Float32Array(n * 6 * names[q][1]);
  const ST = [[-k, -k], [1 + k, -k], [-k, 1 + k], [-k, 1 + k], [1 + k, -k], [1 + k, 1 + k]], t3 = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const x0 = (i % G) * c, y0 = Math.floor(i / G) * c, a = i * 3 * STRIDE, b = a + STRIDE, d = b + STRIDE;
    UV.set([x0 + pad, y0 + pad, x0 + pad + inn, y0 + pad, x0 + pad, y0 + pad + inn], i * 6);
    t3.set(src[b] - src[a], src[b + 1] - src[a + 1], src[b + 2] - src[a + 2]).normalize();
    for (let j = 0; j < 3; j++) { const q = a + j * STRIDE; P.set(src.subarray(q, q + 3), i * 9 + j * 3); N.set(src.subarray(q + 3, q + 6), i * 9 + j * 3); T.set([t3.x, t3.y, t3.z, 1], i * 12 + j * 4); }
    ST.forEach(([s, t], j) => {
      const v = i * 6 + j; B.cell[v * 2] = x0 + pad + s * inn; B.cell[v * 2 + 1] = y0 + pad + t * inn; B.tang.set([t3.x, t3.y, t3.z], v * 3);
      for (const q in names) { const [o, w] = names[q]; for (let e = 0; e < w; e++) B[q][v * w + e] = src[a + o + e] + s * (src[b + o + e] - src[a + o + e]) + t * (src[d + o + e] - src[a + o + e]); }
    });
  }
  geo.setAttribute("position", new THREE.BufferAttribute(P, 3)); geo.setAttribute("normal", new THREE.BufferAttribute(N, 3)); geo.setAttribute("uv", new THREE.BufferAttribute(UV, 2)); geo.setAttribute("tangent", new THREE.BufferAttribute(T, 4));
  if (rested(node)) { const A = new Float32Array(n * 9), D = new Float32Array(n * 9); for (let i = 0; i < n * 3; i++) for (let e = 0; e < 3; e++) { A[i * 3 + e] = src[i * STRIDE + 20 + e]; D[i * 3 + e] = src[i * STRIDE + 23 + e]; } rest(geo, A, D); }
  const bg = new THREE.BufferGeometry(); for (const q in B) bg.setAttribute(q, new THREE.BufferAttribute(B[q], names[q] ? names[q][1] : q === "cell" ? 2 : 3));
  // the layer code, taken from the live material by giving it a small shader with the same variable names
  const sh = { uniforms: {}, vertexShader: "", fragmentShader: "#include <common>\n//SPLIT\n#include <emissivemap_fragment>" };
  if (m.userData.wbUpdate) m.onBeforeCompile(sh);
  const [head, body] = sh.fragmentShader.split("//SPLIT"), U = Object.assign({ wbScale: { value: node.scale.clone() } }, sh.uniforms, {
    baseCol: { value: m.color }, baseMap: { value: m.map }, rep: { value: m.map ? m.map.repeat : new THREE.Vector2(1, 1) }, useMap: { value: m.map ? 1 : 0 }, rm: { value: new THREE.Vector2(m.roughness, m.metalness) },
    emi: { value: m.emissive.clone().multiplyScalar(m.emissiveIntensity) }, bumpT: { value: m.bumpMap }, bumpK: { value: m.bumpMap ? m.bumpScale : 0 } });
  const shine = lit ? glowPicture(r, lit.world, lit.camera, node, bg, size) : null; if (shine) Object.assign(U, { glowT: { value: shine.texture }, glowK: { value: Math.min(1, node.userData.obj.ptrans || 0) } });   // light that glows through (translucent.js)
  const EMI = shine && !(m.emissiveIntensity > 1 && m.emissive.getHex()) && !layersOf(node).some((L) => L.glow) ? 3 : 8;   // the brightest it can store: less means finer steps
  const relief = "vec3 bakeRelief(vec3 sp, vec3 sn, vec2 dH) { vec3 sx = dFdx(sp), sy = dFdy(sp), R1 = cross(sy, sn), R2 = cross(sn, sx); float det = dot(sx, R1); return normalize(abs(det) * sn - sign(det) * (dH.x * R1 + dH.y * R2)); }";
  const mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, depthTest: false, depthWrite: false, toneMapped: false, uniforms: U, vertexShader: BAKE_VERT,
    fragmentShader: `layout(location = 0) out vec4 oCol; layout(location = 1) out vec4 oORM; layout(location = 2) out vec4 oNrm; layout(location = 3) out vec4 oEmi;
in vec3 vW; in vec3 vT; in vec2 vB; in vec3 vC; ${m.userData.wbUpdate ? "" : "in vec3 wbWN;"}
uniform vec3 baseCol; uniform sampler2D baseMap; uniform vec2 rep; uniform float useMap; uniform vec2 rm; uniform vec3 emi; uniform sampler2D bumpT; uniform float bumpK; ${shine ? "uniform sampler2D glowT; uniform float glowK;" : ""}
${head}
${relief}
void main() {
  vec3 vViewPosition = -vW, N0 = normalize(wbWN), normal = N0, totalEmissiveRadiance = emi; float faceDirection = 1.0, roughnessFactor = rm.x, metalnessFactor = rm.y;
  vec4 diffuseColor = vec4(baseCol * vC, 1.0); if (useMap > 0.5) diffuseColor.rgb *= texture(baseMap, vB * rep).rgb;
  if (bumpK > 0.0) { float h = texture(bumpT, vB).r * bumpK; normal = bakeRelief(vW, normal, vec2(dFdx(h), dFdy(h))); }
${body}
${shine ? `  { vec3 b = max(diffuseColor.rgb, vec3(0.03)); totalEmissiveRadiance += texelFetch(glowT, ivec2(gl_FragCoord.xy), 0).rgb * mix(b, sqrt(b), 0.5); diffuseColor.rgb *= mix(1.0, 0.7, glowK); }` : ""}
  // the relief normal in the frame the path tracer rebuilds from the normal and the tangent
  vec3 T = normalize(vT), B = normalize(cross(N0, T)), To = normalize(cross(B, N0)); float t1 = max(1e-3, dot(T, To)), t2 = dot(T, N0), a = dot(normal, To) / t1;
  vec3 tn = normalize(vec3(a, dot(normal, B), max(0.05, dot(normal, N0) - a * t2)));
  oCol = vec4(clamp(diffuseColor.rgb, 0.0, 1.0), 1.0); oORM = vec4(1.0, clamp(roughnessFactor, 0.0, 1.0), clamp(metalnessFactor, 0.0, 1.0), 1.0); oNrm = vec4(tn * 0.5 + 0.5, 1.0); oEmi = vec4(clamp(totalEmissiveRadiance / ${EMI}.0 + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0 * step(1e-5, dot(totalEmissiveRadiance, vec3(1.0))), 0.0, 1.0), 1.0);
}` });
  const rt = new THREE.WebGLRenderTarget(size, size, { type: type || THREE.UnsignedByteType, count: 4, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
  rt.textures.forEach((t) => { t.source = new THREE.Source(Object.assign({}, t.image)); });   // clones share one source, and the path tracer tells pictures apart by it
  const mesh = new THREE.Mesh(bg, mat); mesh.frustumCulled = false; draw(r, mesh, rt); bg.dispose(); mat.dispose(); if (shine) shine.dispose();
  const glows = !!shine || m.emissiveIntensity > 0 && m.emissive.getHex() !== 0 || layersOf(node).some((L) => L.glow), out = m.clone(); out.onBeforeCompile = () => {}; out.userData = {};
  Object.assign(out, { map: rt.textures[0], roughnessMap: rt.textures[1], metalnessMap: rt.textures[1], normalMap: rt.textures[2], emissiveMap: glows ? rt.textures[3] : null, bumpMap: null, vertexColors: false, roughness: 1, metalness: 1, side: THREE.DoubleSide });
  out.color.setRGB(1, 1, 1); if (glows) out.emissive.setRGB(1, 1, 1); out.emissiveIntensity = glows ? EMI : 0;
  return { mesh: new THREE.Mesh(geo, out), rt };
}
// a mountain: its surface code drawn into maps, looking straight down, so one texel covers the same patch of ground everywhere
function bakeTerrain(r, node, data, size, type, lie) {   // lie = with settled snow in the pictures (files for other programs)
  const g = node.geometry, P = g.getAttribute("position"), N = g.getAttribute("normal"), o = node.userData.obj, n = P.count, uv = new Float32Array(n * 2), T = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { uv[i * 2] = P.getX(i) / o.s * 0.5 + 0.5; uv[i * 2 + 1] = P.getZ(i) / o.s * 0.5 + 0.5; const x = N.getX(i), y = N.getY(i), l = Math.hypot(x, y) || 1; T[i * 4] = y / l; T[i * 4 + 1] = -x / l; T[i * 4 + 3] = 1; }
  const geo = new THREE.BufferGeometry(); geo.setIndex(g.index); geo.setAttribute("position", P); geo.setAttribute("normal", N); geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); geo.setAttribute("tangent", new THREE.BufferAttribute(T, 4)); geo.setAttribute("tinfo", g.getAttribute("tinfo"));
  const mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, depthTest: false, depthWrite: false, toneMapped: false, uniforms: Object.assign(terrainUniforms(o, data), { lieM: { value: node.matrixWorld }, lieK: { value: lie || 0 } }),
    vertexShader: "in vec3 tinfo; in vec4 tangent; out vec3 tPos; out vec3 tInf; out vec3 tNo; out vec3 tTa; void main() { tPos = position; tInf = tinfo; tNo = normal; tTa = tangent.xyz; gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0); }",
    fragmentShader: `layout(location = 0) out vec4 oCol; layout(location = 1) out vec4 oORM; layout(location = 2) out vec4 oNrm; in vec3 tPos; in vec3 tInf; in vec3 tNo; in vec3 tTa; uniform mat4 lieM; uniform float lieK;
${TERRAIN}
${SNOW}
void main() { vec3 N = normalize(tNo), T = normalize(tTa), B = normalize(cross(N, T)), c; float ro; vec3 n = surf(tPos, tInf, N, c, ro);
  float lie = wbSnow((lieM * vec4(tPos, 1.0)).xyz, normalize(mat3(lieM) * N), lieK); c = mix(c, wbLieC, lie); ro = mix(ro, 0.85, lie); n = normalize(mix(n, N, 0.7 * lie));
  oCol = vec4(c, 1.0); oORM = vec4(1.0, ro, 0.0, 1.0); oNrm = vec4(normalize(vec3(dot(n, T), dot(n, B), max(0.05, dot(n, N)))) * 0.5 + 0.5, 1.0); }` });
  const rt = new THREE.WebGLRenderTarget(size, size, { type: type || THREE.UnsignedByteType, count: 3, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }); rt.textures.forEach((t) => { t.source = new THREE.Source(Object.assign({}, t.image)); });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; draw(r, mesh, rt); mat.dispose(); geo.deleteAttribute("tinfo");
  return { mesh: new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ map: rt.textures[0], roughnessMap: rt.textures[1], metalnessMap: rt.textures[1], normalMap: rt.textures[2], roughness: 1, metalness: 1 })), rt };
}
export { DENOISE, pass, draw, floatRT, renderer };   // the noise filter on its own, for its test
export { bake, bakeTerrain, plainPicture, pictureMesh, isTerrain, layersOf, skyEquirect };   // the studio file export (studioscene.js) uses the same baking
const isTerrain = (n) => n.isMesh && !!n.material.userData.terrain;
const layersOf = (node) => { const o = node.userData.obj; return o && o.layers && SF.active(o) ? o.layers.filter((L) => L.on && L.img) : []; };
// one full-strength picture on the model's own UVs (imported models, Terrain Lab): use it as it is, at full sharpness
const plainPicture = (node) => { const Ls = layersOf(node), L = Ls[0], o = node.userData.obj; return Ls.length === 1 && !L.pbr && L.wrap === "UV" && o.mesh && o.mesh.uv && (L.blend || "Normal") === "Normal" && (L.opacity == null || L.opacity >= 100) && (L.mask || "None") === "None" && !L.bump && !L.glow ? L : null; };
function pictureMesh(node, L) {
  const g = node.geometry.clone(), uv = node.geometry.getAttribute("wbuv"), A = new Float32Array(uv.count * 2), a = (L.rot || 0) * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a), k = L.tile || 1;
  for (let i = 0; i < uv.count; i++) { const x = uv.getX(i) - 0.5, y = uv.getY(i) - 0.5; A[i * 2] = (cs * x - sn * y) * k + 0.5 + (L.ox || 0); A[i * 2 + 1] = (sn * x + cs * y) * k + 0.5 + (L.oy || 0); }
  g.setAttribute("uv", new THREE.BufferAttribute(A, 2)); g.deleteAttribute("wbuv"); g.deleteAttribute("color");
  const m = node.material.clone(); m.onBeforeCompile = () => {}; m.userData = {}; m.map = picTexture(L.img, false); m.color.setRGB(1, 1, 1); m.vertexColors = false; m.bumpMap = null; if (L.shine) { m.roughness = L.rough == null ? 0.5 : L.rough; m.metalness = L.metal || 0; }
  return new THREE.Mesh(g, m);
}
// small seamless ripples for the water, as a normal map
let ripT = null;
function rippleMap() {
  if (ripT) return ripT;
  const n = 256, H = new Float32Array(n * n), W = []; let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < 40; i++) { const f = 2 + Math.floor(rnd() * 14), a = rnd() * 6.283; W.push([Math.round(Math.cos(a) * f), Math.round(Math.sin(a) * f), rnd() * 6.283, 1 / f]); }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let h = 0; for (const [kx, ky, p, a] of W) h += a * Math.sin((kx * x + ky * y) / n * 6.2831853 + p); H[y * n + x] = h; }
  const d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const gx = (H[y * n + (x + 1) % n] - H[y * n + (x + n - 1) % n]) * 2, gy = (H[((y + 1) % n) * n + x] - H[((y + n - 1) % n) * n + x]) * 2, l = Math.hypot(gx, gy, 1), q = (y * n + x) * 4; d[q] = (-gx / l * 0.5 + 0.5) * 255; d[q + 1] = (-gy / l * 0.5 + 0.5) * 255; d[q + 2] = (1 / l * 0.5 + 0.5) * 255; d[q + 3] = 255; }
  ripT = new THREE.DataTexture(d, n, n); ripT.wrapS = ripT.wrapT = THREE.RepeatWrapping; ripT.magFilter = ripT.minFilter = THREE.LinearFilter; ripT.needsUpdate = true; return ripT;
}
// the sky as a round-the-world picture with float values: what lights the scene and what metal and glass reflect
function skyEquirect(r, world, w) {
  const h = w / 2, sm = world.skyMat, frag = sm.fragmentShader.replace("varying vec3 vDir;", "varying vec2 vUv;").replace("vec3 d = normalize(vDir);", "float ph = (vUv.x - 0.5) * 6.2831853, th = (vUv.y - 0.5) * 3.14159265; vec3 d = vec3(cos(ph) * cos(th), sin(th), sin(ph) * cos(th));")
    .replace("#include <tonemapping_fragment>", "").replace("#include <colorspace_fragment>", "");
  const rt = floatRT(w, h, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), q = pass(frag, sm.uniforms); draw(r, q, rt); q.material.dispose();
  const d = new Float32Array(w * h * 4); r.readRenderTargetPixels(rt, 0, 0, w, h, d); rt.dispose();
  const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.FloatType); t.mapping = THREE.EquirectangularReflectionMapping; t.wrapS = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
const rgba = (c) => { const d = new Float32Array(c.count * 4); for (let i = 0; i < c.count; i++) { d[i * 4] = c.getX(i); d[i * 4 + 1] = c.getY(i); d[i * 4 + 2] = c.getZ(i); d[i * 4 + 3] = 1; } return new THREE.BufferAttribute(d, 4); };
const glows = (n) => !!(n.material.userData && n.material.userData.trUpdate);
// small changes to the path tracer's program, which has no settings for them
const rewrite = (material) => { let f = material.fragmentShader; return [(find, put) => { if (f.split(find).length !== 2) throw new Error("The path tracer has changed: no place for " + find); f = f.replace(find, () => put); }, () => { material.fragmentShader = f; material.needsUpdate = true; }]; };
// Leaves let light through, as leafy() in view3d.js does for the graphics card. The path tracer has no thin leaves, so its program gets
// them here: half the rays that meet a leaf carry on from its other side, a little yellower. Twice the weight makes up for the choice.
// The plant colours are made for the even light of the graphics card; inside a crown it is really much darker, so leaves are lighter here.
// A leaf is the left part of a plant's picture (plantskin.js), cut at LEAF_CUT: no other material is cut at that value
const LEAF_CUT = 0.07;
export function thinLeaves(material) {
  const [swap, done] = rewrite(material);
  swap("int getSurfaceRecord(", "float leafHit = 0.0;\n\tint getSurfaceRecord(");
  swap("surf.volumeParticle = false;", "surf.volumeParticle = false; leafHit = abs( material.alphaTest - " + LEAF_CUT.toFixed(2) + " ) < 0.001 && uv.x < 0.45 ? 1.0 : 0.0;");
  swap("scatterRec = bsdfSample( - ray.direction, surf );", `vec3 seen = - ray.direction;
						if ( leafHit > 0.5 ) {
							state.throughputColor *= 2.0; surf.color = min( surf.color * vec3( 0.95, 1.05, 1.1 ) * ( 1.15 + 1.1 * exp( - 12.0 * surf.color.g ) ), vec3( 0.8 ) );
							if ( rand( 17 ) < 0.5 ) {
								seen = reflect( seen, surf.normal ); surf.normal = - surf.normal; surf.faceNormal = - surf.faceNormal; surf.clearcoatNormal = - surf.clearcoatNormal;
								surf.color *= vec3( 0.75, 1.0, 0.35 ); surf.specularIntensity = 0.0;
								surf.normalBasis = getBasisFromNormal( surf.normal ); surf.normalInvBasis = inverse( surf.normalBasis ); surf.clearcoatBasis = surf.normalBasis; surf.clearcoatInvBasis = surf.normalInvBasis;
							}
						}
						scatterRec = bsdfSample( seen, surf );`);
  swap("directLightContribution( - ray.direction, surf, state, hitPoint )", "directLightContribution( seen, surf, state, hitPoint )");
  done();
}
// Clear liquid lets the rays that look for a lamp straight through, but every skin on the way still counted as one of the few bounces, so
// things inside a splash went black. Here such a skin counts as a step through glass, of which there are plenty
export function clearLiquid(material) {
  const [swap, done] = rewrite(material);
  swap("if ( ! material.castShadow && isShadowRay ) {", "if ( ! material.castShadow && isShadowRay ) { i -= sign( transmissiveTraversals ); transmissiveTraversals -= sign( transmissiveTraversals );");
  swap("if ( ! material.castShadow && state.isShadowRay ) {", "if ( ! material.castShadow && state.isShadowRay ) { i -= sign( state.transmissiveTraversals ); state.transmissiveTraversals -= sign( state.transmissiveTraversals );");
  done();
}
export function prepareScene(r, data, world, final, camera) {
  const scene = new THREE.Scene(), rts = [], geos = [], mats = [], lamps = [], nodes = [...world.nodes.values()].map((x) => x.node), P3 = (v) => v.clone();
  world.scene.updateMatrixWorld(true);
  const keep = (m) => { geos.push(m.geometry); mats.push(m.material); return m; };
  const place = (mesh, node) => { node.matrixWorld.decompose(mesh.position, mesh.quaternion, mesh.scale); scene.add(mesh); return mesh; }, home = (mesh, n) => { if (n.userData.wbHome) mesh.material.wbHome = n.userData.wbHome; };
  // all pictures share one size in the path tracer: as sharp as the number of them allows (about 1 GB at most)
  const needsBake = nodes.filter((n) => n.isMesh && (!plainPicture(n) || glows(n)) && (isTerrain(n) || layersOf(n).length || glows(n) || n.material.bumpMap)), pics = needsBake.length * 4 + nodes.filter((n) => n.isMesh && plainPicture(n)).length + nodes.filter((n) => n.isMesh && n.material.alphaTest > 0).length * 2 + 3;
  const cap = Math.min(r.capabilities.maxTextureSize, final ? 4096 : 2048); let size = 4096; while (size > 512 && (size > cap || pics * size * size * 4 > 1.1e9)) size /= 2;
  if (!needsBake.length && !nodes.some((n) => n.isMesh && plainPicture(n))) size = Math.min(size, 1024);   // only the small built-in patterns
  let glass = false, liquid = false;
  for (const n of nodes) {
    if (n.isMesh) {
      const L = glows(n) ? null : plainPicture(n);
      if (L) home(place(keep(pictureMesh(n, L)), n), n);
      else if (isTerrain(n)) { const b = bakeTerrain(r, n, data, size); keep(b.mesh); rts.push(b.rt); home(place(b.mesh, n), n); }
      else if (needsBake.includes(n)) { const b = bake(r, n, size, null, camera && glows(n) ? { world, camera } : null); keep(b.mesh); rts.push(b.rt); scene.add(b.mesh); home(b.mesh, n); }
      else { const m = n.material.clone(); m.onBeforeCompile = () => {}; m.userData = {}; if (m.alphaTest > 0) m.alphaTest = LEAF_CUT;   /* the faint rim of plantskin.js: fuller needles */
        // simulated liquid that is clear: the live view tints it as if it were half a metre thick, here light really crosses all of it. Lamps shine
        // through it (rays that aim at a lamp can't bend, so the ground under water came out black)
        if (n.material.userData.simLiquid && m.transmission > 0.5) { m.attenuationDistance *= 4; m.castShadow = false; liquid = true; }
        mats.push(m); home(place(new THREE.Mesh(n.geometry, m), n), n); }
      const fur = cinemaFur(n, world, data); if (fur) { scene.add(keep(fur)); home(fur, n); }
      if (n.material.transmission > 0) glass = true;
      continue;
    }
    const o = n.userData.obj, u = n.userData; if (!o || !u.pl) continue;
    const c = u.pl.color, cd = u.pl.intensity, pos = P3(n.position), dir = new THREE.Vector3(...LENS.lightDir(o)); let l;
    if (cd <= 0) continue;
    if (u.kind === "Area") { const w = Math.max(0.05, o.lw || 2), h = Math.max(0.05, o.lh || 2); l = new ShapedAreaLight(c, cd / (w * h), w, h); l.position.copy(pos); l.lookAt(pos.clone().add(dir)); }
    else if (u.kind === "Spot") { l = new PhysicalSpotLight(c, cd, u.pl.distance, u.pl.angle, u.pl.penumbra, 2); l.radius = Math.max(0.01, o.s || 0.25) * 0.5; l.position.copy(pos); l.target.position.copy(pos).add(dir); scene.add(l.target); }
    else {
      l = new THREE.PointLight(c, cd, u.pl.distance, 2); l.position.copy(pos); l.userData = { home: pos, rad: Math.max(0.02, o.s || 0.25) };
      if (o.glow !== false) { const ball = new THREE.Mesh(u.bulb.geometry, new THREE.MeshStandardMaterial({ color: 0, emissive: c, emissiveIntensity: 3 })); ball.material.castShadow = false; mats.push(ball.material); ball.position.copy(pos); ball.scale.setScalar(l.userData.rad); scene.add(ball); }
    }
    lamps.push(l); scene.add(l);
  }
  if (world.sun.intensity > 0) { const l = new THREE.DirectionalLight(world.sun.color, world.sun.intensity); l.target.position.copy(world.sun.target.position); const home = world.sun.position.clone().sub(world.sun.target.position).normalize().multiplyScalar(100); l.userData = { home: home.add(l.target.position), rad: 100 * Math.tan(0.265 * Math.PI / 180) * Math.max(0, data.sunSoft == null ? 1 : data.sunSoft) }; l.position.copy(l.userData.home); scene.add(l, l.target); lamps.push(l); }
  if (world.ground.visible) { const m = world.ground.material.clone(); mats.push(m); place(new THREE.Mesh(world.ground.geometry, m), world.ground); }
  if (world.water.visible) {
    const clear = (data.clarity || 0) / 100, wm = world.waterMat, m = new THREE.MeshPhysicalMaterial({ color: wm.color.clone().lerp(new THREE.Color(1, 1, 1), clear), roughness: final ? 0.03 : 0.1, metalness: 0, ior: 1.33, transmission: clear, thickness: 1, attenuationDistance: 1 + clear * 8, attenuationColor: wm.color.clone().lerp(new THREE.Color(1, 1, 1), 0.3), specularIntensity: Math.min(1, (data.waterRefl == null ? 100 : data.waterRefl) / 100), side: THREE.DoubleSide });
    if (data.ripple > 0) { m.normalMap = rippleMap().clone(); m.normalMap.repeat.set(48, 48); m.normalMap.needsUpdate = true; m.normalScale.setScalar(Math.min(1.2, data.ripple * 0.16)); }
    if (!clear) { m.thickness = 0; m.attenuationDistance = Infinity; }
    if (world.simSea) { m.vertexColors = true; m.needsUpdate = true; }   // foam travels in the sheet's own colours
    mats.push(m); place(new THREE.Mesh(world.waterGeo, m), world.water); if (clear) glass = true;
  }
  for (const m of printMeshes(world)) scene.add(keep(m));   // footprints
  // The path tracer joins every shape into one and drops colours stored as three numbers (they come out black, and see-through things
  // vanish: that is what happened to fur). Four numbers survive, so such shapes go in as a copy
  scene.traverse((m) => { const c = m.isMesh && m.geometry.getAttribute("color"); if (c && c.itemSize === 3) { m.geometry = m.geometry.clone(); m.geometry.setAttribute("color", rgba(c)); geos.push(m.geometry); } });
  const env = skyEquirect(r, world, glass && final ? 4096 : 2048); scene.environment = env; scene.environmentIntensity = SKY_LIGHT * (data.ambPow == null ? 100 : data.ambPow) / 100; scene.background = glass ? env : null;
  return { scene, lamps, glass, liquid, size, leaves: mats.some((m) => m.alphaTest === LEAF_CUT), dispose() { rts.forEach((t) => t.dispose()); geos.forEach((g) => g.dispose()); mats.forEach((m) => { if (m.normalMap && m.normalMap.source === (ripT && ripT.source)) m.normalMap.dispose(); m.dispose(); }); env.dispose(); } };
}
const SKY_LIGHT = 1;

// ---- 3. finish
// First the sky and the haze go in, so every pixel is a finished colour. Then an edge-aware blur in four growing steps: it only
// averages neighbours that are the same object, at the same depth and facing the same way, and that differ by no more than the
// noise expected at this number of samples. Surface pictures are divided out first and put back after (alb), so texture stays
// sharp. MASK says where that is safe: r = 1 in focus, 0 where the lens blurs anything over this pixel (nothing sharp to
// protect there), g = 1 on outlines, where a pixel holds two objects and must not mix with either side.
const MASK = `varying vec2 vUv; uniform sampler2D guide; uniform vec2 px; uniform vec3 lens;
float coc(vec4 g) { float z = g.g < 1.0 ? 1e4 : max(g.r, 1e-3); return lens.x * abs(z - lens.y) / z * lens.z; }
void main() { vec4 g0 = texture2D(guide, vUv); float edge = 0.0, blur = smoothstep(0.5, 2.0, coc(g0)); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) if (abs(texture2D(guide, vUv + vec2(x, y) * px).g - g0.g) > 0.5) edge = 1.0;
  if (lens.x > 0.0) for (int i = 0; i < 16; i++) for (int j = 1; j <= 8; j++) { float a = float(i) * 0.3926991 + float(j) * 0.7, R = float(j * j) * 0.75 + 1.0; vec4 g = texture2D(guide, vUv + vec2(cos(a), sin(a)) * R * px); float c = coc(g); if (g.r < g0.r + 0.01 || g0.g < 1.0) blur = max(blur, smoothstep(0.7, 1.2, c / R) * smoothstep(0.5, 2.0, c)); }
  gl_FragColor = vec4(step(blur, 0.25), edge, 0.0, 1.0); }`;
const SPLIT = `varying vec2 vUv; uniform sampler2D src; uniform sampler2D pt; uniform sampler2D sky; uniform sampler2D guide; uniform sampler2D alb; uniform sampler2D msk; uniform float back; uniform float clean; uniform vec2 px; uniform vec3 hor; uniform float dens;
vec3 full(vec2 uv) { vec4 c = max(texture2D(pt, uv), 0.0); vec4 g = texture2D(guide, uv); float a = clamp(c.a, 0.0, 1.0); vec3 s = texture2D(sky, uv).rgb; if (a < 0.002) return s;
  float d = g.g < 1.0 ? 0.0 : g.r; if (g.g < 1.0) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec4 q = texture2D(guide, uv + vec2(x, y) * px); if (q.g > 1.0) d = max(d, q.r); }
  return mix(s, mix(min(c.rgb, vec3(60.0)), hor, 1.0 - exp(-dens * dens * d * d)), a); }
void main() { vec4 g = texture2D(guide, vUv), m = texture2D(msk, vUv); float e = g.g < 1.0 ? 0.0 : m.r * (1.0 - m.g);   // 0 or 1: a part-way value would mix pixels with and without their picture
  vec3 k = mix(vec3(1.0), texture2D(alb, vUv).rgb + 0.04, e);
  if (back > 0.5) { gl_FragColor = vec4(texture2D(pt, vUv).a < 0.002 ? texture2D(sky, vUv).rgb : texture2D(src, vUv).rgb * k, 1.0); return; }
  vec3 c = full(vUv); if (clean < 0.5) { gl_FragColor = vec4(c, 1.0); return; }
  float top = 0.0, second = 0.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { if (x == 0 && y == 0) continue; vec3 q = full(vUv + vec2(x, y) * px); float l = max(q.r, max(q.g, q.b)); if (l > top) { second = top; top = l; } else second = max(second, l); }
  float me = max(c.r, max(c.g, c.b)); if (me > second * 1.25 + 0.02) c *= (second * 1.25 + 0.02) / me;   // a lone bright dot is a stray sample, not a detail
  gl_FragColor = vec4(c / k, e); }`;
// top: a sun in chrome is thousands of times brighter than the metal beside it, and even a trace of it there shows as a grid of dots
const DENOISE = `varying vec2 vUv; uniform sampler2D src; uniform sampler2D guide; uniform sampler2D nrm; uniform sampler2D msk; uniform vec2 px; uniform float stepW; uniform float sig;
float L(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
void main() { vec4 c0 = texture2D(src, vUv), g0 = texture2D(guide, vUv); vec3 n0 = texture2D(nrm, vUv).xyz * 2.0 - 1.0; float l0 = L(c0.rgb), W = 0.0; vec2 m0 = texture2D(msk, vUv).rg; float sharp = m0.r, line = m0.r * m0.g, top = 1e9; vec3 S = vec3(0.0);   // an outline in focus holds two objects (needles before the sky): it only mixes with the outline right beside it
  // measured from the middle one of the neighbours when that is brighter: a pixel that found no lamp yet, on ground in full light, must not stay black
  if (sharp > 0.5) { float v[8], mid = 0.0; int n = 0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) if (x != 0 || y != 0) { vec2 uv = vUv + vec2(x, y) * px * stepW; v[n++] = abs(texture2D(msk, uv).g - m0.g) < 0.5 && abs(texture2D(guide, uv).g - g0.g) < 0.5 ? L(texture2D(src, uv).rgb) : 0.0; }
    for (int i = 0; i < 8; i++) { int under = 0; for (int j = 0; j < 8; j++) if (v[j] < v[i] || (v[j] == v[i] && j < i)) under++; if (under == 3) mid = v[i]; }
    float b = max(l0, mid); top = stepW < 1.5 ? 3.0 * b + 0.6 : 1.6 * b + 0.2; }
  float mean = 0.0, mw = 0.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec4 c = texture2D(src, vUv + vec2(x, y) * px * stepW); float w = abs(c.a - c0.a) < 0.25 && sharp * abs(texture2D(msk, vUv + vec2(x, y) * px * stepW).g - m0.g) < 0.5 ? 1.0 : 0.0; mean += min(L(c.rgb), top) * w; mw += w; } mean /= mw;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 uv = vUv + vec2(x, y) * px * stepW; vec4 c = texture2D(src, uv), g = texture2D(guide, uv); if (abs(c.a - c0.a) > 0.25 || sharp * abs(texture2D(msk, uv).g - m0.g) > 0.5) continue; vec3 n = texture2D(nrm, uv).xyz * 2.0 - 1.0;
    float l = L(c.rgb); if (l > top) continue; float k = exp(-float(x * x + y * y) * 0.35), d = abs(l - mix(l0, mean, 0.5 - 0.4 * line)) / (0.5 * (l + mean) + 0.03) / (sig * mix(2.5, 1.0 - 0.5 * line, sharp));
    float same = g.g < 1.0 && g0.g < 1.0 ? 1.0 : (abs(g.g - g0.g) < 0.5 ? 1.0 : 0.0) * exp(-abs(g.r - g0.r) / (0.02 * g0.r + 0.01) * 0.5 / stepW) * pow(max(dot(n, n0), 0.0), 16.0);
    k *= exp(-d * d) * mix(1.0, same, sharp) + 1e-5 * float(x == 0 && y == 0); S += c.rgb * k; W += k; }
  gl_FragColor = vec4(line > 0.5 && stepW > 1.5 ? c0.rgb : S / W, c0.a); }`;
const BLUR = `varying vec2 vUv; uniform sampler2D src; uniform vec2 dir; uniform float cut; void main() { vec3 s = vec3(0.0); float w = 0.0; for (int i = -8; i <= 8; i++) { float k = exp(-float(i * i) / 24.0); vec3 c = texture2D(src, vUv + dir * float(i)).rgb; if (cut > 0.0) c *= smoothstep(cut, cut * 2.0, max(c.r, max(c.g, c.b))); s += min(c, vec3(40.0)) * k; w += k; } gl_FragColor = vec4(s / w, 1.0); }`;
const FINAL = `varying vec2 vUv; uniform sampler2D src; uniform sampler2D b1; uniform sampler2D b2; uniform float bloom;
void main() { gl_FragColor = vec4(texture2D(src, vUv).rgb + (texture2D(b1, vUv).rgb * 0.6 + texture2D(b2, vUv).rgb * 0.8) * bloom, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// the path tracer's own dispose() forgets its material, and the renderer then keeps that for good, with the scene's shapes, search tree
// and textures: a longer film stopped with "Array buffer allocation failed". So the material is emptied here. One empty one stays for
// each shader, because dropping the last would mean building the shader again for the next picture (that takes seconds)
const shells = new Map();
function freeTracer(r, pt) {
  const m = pt._pathTracer.material, drop = (x) => { if (x.setTextures) x.setTextures(r, [], x.image.width + 1, x.image.height); /* a stack of pictures only lets go when its size changes */ if (typeof x.dispose === "function") x.dispose(); };
  pt._lowResPathTracer.dispose();
  for (const u of Object.values(m.uniforms)) { const v = u.value; if (!v || typeof v !== "object") continue; drop(v); for (const x of Object.values(v)) if (x && x.isTexture) drop(x); u.value = null; }
  const p = r.properties.get(m).currentProgram, old = p && shells.get(p.id); if (!p) m.dispose(); else { shells.set(p.id, m); if (old && old !== m) old.dispose(); }
}

/* 2. data = scene, cam = camera, W x H; opt = { quality: "draft" | "final", samples, denoise (default on), t: seconds into the film (moves the water), linear (adds linear, z and cover for EXR: see compositing.js) }
   hooks = { status(text), frame(canvas, done, total), stop() -> "cancel" | "finish" | falsy }
   returns { w, h, rgba, depth, ids, ms, samples }, or null when cancelled */
export async function renderCinema(data, cam, W, H, opt, hooks) {
  opt = opt || {}; hooks = hooks || {};
  const say = (t) => hooks.status && hooks.status(t), t0 = performance.now(), r = renderer(), gl = r.getContext(), final = opt.quality === "final", total = Math.max(1, Math.round(opt.samples || SAMPLES[final ? "final" : "draft"]));
  const maxSide = Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), gl.getParameter(gl.MAX_TEXTURE_SIZE)); if (Math.max(W, H) > maxSide) throw new Error("This size is larger than the graphics card can draw (" + maxSide + " px).");
  const world = new World(final ? 1024 : 512), rts = [], quads = [], RT = (...a) => { const t = floatRT(...a); rts.push(t); return t; }, Q = (...a) => { const q = pass(...a); quads.push(q); return q; };
  let prep = null, pt = null, guide = null; const lie = lying(data);
  // a graphics card that gives up draws plain black from then on: stop with a message, and start afresh next time
  const alive = () => { if (!gl.isContextLost()) return; if (R === r) { R = null; canvas = null; } throw new Error("The graphics card stopped during this render. Try again with a smaller size or the Draft quality."); };
  try {
    say("Preparing the scene..."); await breathe();
    r.setSize(W, H, false); r.toneMapping = THREE.NoToneMapping; world.waveT = opt.t || 0; world.noWeather = world.ownMirror = true;   /* painted over the finished picture */ world.sync(data, r);
    const flat = new THREE.PerspectiveCamera(45, W / H, 0.1, 2000); placeCamera(flat, cam, W / H);
    // guides: distance + object id, surface direction, and the sky on its own
    const pb = passBuffers(r, world, data, flat, W, H); r.setSize(W, H, false);
    guide = new THREE.DataTexture(pb.f, W, H, THREE.RGBAFormat, THREE.FloatType); guide.needsUpdate = true;
    const nrm = RT(W, H, { depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), sky = RT(W, H), bulbs = [...world.nodes.values()].map((x) => x.node).filter((n) => !n.isMesh);
    const fog = world.scene.fog; world.scene.fog = null; bulbs.forEach((n) => { n.visible = false; }); world.sky.visible = false; world.scene.overrideMaterial = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
    r.setRenderTarget(nrm); r.render(world.scene, flat); world.scene.overrideMaterial.dispose(); world.scene.overrideMaterial = null;
    const only = new THREE.Scene(); only.add(world.sky); world.sky.visible = true; r.setRenderTarget(sky); r.render(only, flat); r.setRenderTarget(null);
    prep = prepareScene(r, data, world, final, flat); await breathe();
    const alb = RT(W, H, { depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), plain = [];   // base colours on their own, for the noise filter
    prep.scene.traverse((m) => { if (!m.isMesh) return; const k = m.material, bm = new THREE.MeshBasicMaterial({ color: k.color, map: k.map, vertexColors: k.vertexColors, side: k.side, alphaTest: k.alphaTest }); if (lie && k.castShadow !== false && k.ior !== 1.33) snowColours(bm, lie, k.wbHome, rested(m)); plain.push([m, k]); m.material = bm; if (k.emissiveIntensity > 0 && k.emissive.getHex() && !k.emissiveMap) bm.color = new THREE.Color(1, 1, 1); });
    const bg = prep.scene.background; prep.scene.background = null; r.setRenderTarget(alb); r.render(prep.scene, flat); r.setRenderTarget(null); prep.scene.background = bg; plain.forEach(([m, k]) => { m.material.dispose(); m.material = k; });
    // the lens
    const pc = new PhysicalCamera(45, W / H, 0.1, 2000); placeCamera(pc, cam, W / H); pc.focusDistance = LENS.focusDist(data, cam); pc.fStop = 1; const A = LENS.aperture(data, cam); pc.bokehSize = Math.max(1e-6, A * 1000); pc.apertureBlades = data.fxBokShape === "Hexagon" ? 6 : 0; pc.anamorphicRatio = data.fxBokShape === "Oval" ? 0.5 : 1;
    pt = new WebGLPathTracer(r); if (lie) snowRays(pt._pathTracer.material, lie, prep.leaves); if (prep.leaves) thinLeaves(pt._pathTracer.material); if (prep.liquid) clearLiquid(pt._pathTracer.material); pt.renderToCanvas = false; pt.renderDelay = 0; pt.minSamples = 0; pt.rasterizeScene = false; pt.dynamicLowRes = false; pt.bounces = final ? 7 : 4; pt.transmissiveBounces = prep.liquid ? 30 : 10; /* a splash is many skins behind each other */ pt.filterGlossyFactor = 0.5; pt.textureSize.set(prep.size, prep.size); pt.multipleImportanceSampling = true;
    const tiles = Math.max(1, Math.min(8, Math.ceil(Math.sqrt(W * H / 400000)))); pt.tiles.set(tiles, tiles);
    say("Building the light tree..."); await breathe(); pt._generator.bvhOptions = { maxLeafTris: undefined, maxLeafSize: 1 };   /* the new name of the same setting */ pt.setScene(prep.scene, pc); if (lie) snowHomes(pt._pathTracer.material, pt._materials, pt._generator.staticGeometryGenerator._getMeshes());
    // the finishing passes
    const comp = RT(W, H), a = RT(W, H), b = RT(W, H), w4 = Math.max(1, W >> 2), h4 = Math.max(1, H >> 2), w16 = Math.max(1, W >> 4), h16 = Math.max(1, H >> 4), s1 = RT(w4, h4), s2 = RT(w4, h4), l1 = RT(w16, h16), l2 = RT(w16, h16);
    const lensU = { value: new THREE.Vector3(A, LENS.focusDist(data, cam), H / (2 * Math.tan(cam.fov * Math.PI / 360)) / LENS.focusDist(data, cam)) };   // blur size in pixels = x * |z - y| / z * z
    const px = { value: new THREE.Vector2(1 / W, 1 / H) }, msk = RT(W, H, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); draw(r, Q(MASK, { guide: { value: guide }, px, lens: lensU }), msk);
    const qS = Q(SPLIT, { src: { value: null }, pt: { value: null }, sky: { value: sky.texture }, guide: { value: guide }, alb: { value: alb.texture }, msk: { value: msk.texture }, back: { value: 0 }, clean: { value: 1 }, px, hor: { value: fog ? fog.color.clone() : new THREE.Color(0, 0, 0) }, dens: { value: fog ? fog.density : 0 } });
    const qD = Q(DENOISE, { src: { value: null }, guide: { value: guide }, nrm: { value: nrm.texture }, msk: { value: msk.texture }, px, stepW: { value: 1 }, sig: { value: 0.2 } });
    const qB = Q(BLUR, { src: { value: null }, dir: { value: new THREE.Vector2() }, cut: { value: 0 } }), qF = Q(FINAL, { src: { value: comp.texture }, b1: { value: s1.texture }, b2: { value: l1.texture }, bloom: { value: (data.camBloom || 0) / 100 } }, { toneMapped: true });
    const blur = (from, to, x, y, cut) => { qB.material.uniforms.src.value = from.texture; qB.material.uniforms.dir.value.set(x, y); qB.material.uniforms.cut.value = cut; draw(r, qB, to); };
    const show = (n, clean) => {   // the picture so far -> the canvas
      r.toneMapping = THREE.NoToneMapping; const U = qS.material.uniforms; U.pt.value = pt.target.texture; U.back.value = 0; U.src.value = null; /* else it still points at the buffer being written */ U.clean.value = clean ? 1 : 0; draw(r, qS, clean ? b : comp);
      if (clean) { let src = b.texture;
        for (let i = 0; i < 4; i++) { const to = i % 2 ? b : a; qD.material.uniforms.src.value = src; qD.material.uniforms.stepW.value = 1 << i; qD.material.uniforms.sig.value = Math.min(0.9, 2.4 / Math.sqrt(n)) / (1 + i * 0.5); draw(r, qD, to); src = to.texture; }
        U.src.value = src; U.back.value = 1; draw(r, qS, comp); }
      if (data.camBloom > 0) { blur(comp, s2, 1.5 / w4, 0, 1); blur(s2, s1, 0, 1.5 / h4, 0); blur(s1, l2, 1.5 / w16, 0, 0); blur(l2, l1, 0, 1.5 / h16, 0); }
      applyLook(r, data); draw(r, qF, null); r.toneMapping = THREE.NoToneMapping;
    };
    // sample loop. The sun and bulbs move a little inside their own size between samples, which gives them soft shadows
    const L = pt._pathTracer.material.lights, moving = prep.lamps.filter((l) => l.userData.rad > 0), order = prep.lamps.slice().sort((x, y) => (x.uuid < y.uuid ? 1 : x.uuid > y.uuid ? -1 : 0)), v = new THREE.Vector3(), probe = new Float32Array(4); let seen = 0, last = performance.now(), stop = null;
    const jitter = (n) => { if (!moving.length) return; moving.forEach((l, i) => { const u1 = (0.5 + (n + i * 17) * 0.7548776662) % 1, u2 = (0.5 + (n + i * 31) * 0.5698402910) % 1, u3 = (0.5 + n * 0.6180339887) % 1, z = 2 * u1 - 1, q = Math.sqrt(1 - z * z); v.set(q * Math.cos(6.2831853 * u2), z, q * Math.sin(6.2831853 * u2)).multiplyScalar(l.userData.rad * Math.cbrt(u3)); l.position.copy(l.userData.home).add(v); l.updateMatrixWorld(); }); L.updateFrom(order); };
    say("Compiling (first time only)..."); jitter(0);
    while (pt.samples < total) {
      stop = hooks.stop && hooks.stop(); if (stop === "cancel") return null; if (stop === "finish" && pt.samples >= 1) break;
      alive(); pt.renderSample(); if (pt.isCompiling) { await new Promise((q) => setTimeout(q, 30)); continue; }
      r.readRenderTargetPixels(pt.target, 0, 0, 1, 1, probe);   // wait for the card, so Cancel and the window stay responsive
      if (Number.isInteger(pt.samples) && pt.samples !== seen) { seen = pt.samples; jitter(seen); const now = performance.now();
        if (hooks.frame && seen < total && (seen === 1 || now - last > 700)) { last = now; show(seen, opt.denoise !== false); hooks.frame(canvas, seen, total); }
        say(seen + " / " + total + " samples"); }
      await breathe();
    }
    const n = Math.max(1, Math.floor(pt.samples)); say("Finishing..."); show(n, opt.denoise !== false); alive();
    const out = document.createElement("canvas"); out.width = W; out.height = H; const g = out.getContext("2d", { willReadFrequently: true }); g.drawImage(canvas, 0, 0);
    let extra = null; if (opt.linear) { say("Linear light and masks..."); await breathe(); const C = await import("./compositing.js"), lit = RT(W, H); draw(r, qF, lit); extra = Object.assign({ linear: C.readLinear(r, lit, W, H) }, C.studioPasses(r, world, data, flat, W, H, final ? 16 : 8)); }
    const pic = Object.assign({ w: W, h: H, rgba: new Uint8Array(g.getImageData(0, 0, W, H).data.buffer), depth: pb.depth, ids: pb.ids, ms: performance.now() - t0, samples: n }, extra);
    worldHooks.picture.forEach((f) => f(pic, data, cam, opt.t)); return finishPicture(pic, data, flat, opt.t, A > 0);
  } finally {
    if (pt) { pt.dispose(); freeTracer(r, pt); } if (prep) prep.dispose(); if (guide) guide.dispose(); rts.forEach((t) => t.dispose()); quads.forEach((q) => q.material.dispose()); world.dispose(); r.setSize(1, 1, false);
  }
}
