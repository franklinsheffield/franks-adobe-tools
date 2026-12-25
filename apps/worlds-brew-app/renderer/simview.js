// Pixel Scape app: draws the simulations (engine/physics.js) in a World. applySim(world, scene) runs at the end of every
// World.sync, so the live view, GPU renders and Cinema renders all show the moment set with setTime(res, t):
//   solid objects   their node is moved and turned
//   pieces, cloth   their node gets the simulated surface, in world space, and keeps its own material
//   running water   its node becomes the water
//   liquid          its node becomes the liquid, see-through in GPU and Cinema renders
//   the sea         the flat water sheet is replaced by a finer one that follows the waves
//   smoke and fire  a box of cells drawn by stepping through it, lit by the sun and the sky
// Without a result everything goes back to how it was. Flames are also lamps, and smoke throws a shadow. Cinema can't trace smoke, so overSmoke() lays it over the picture.
import * as THREE from "three";
import { bare, rest } from "./lying.js";
import { World, placeCamera, applyLook } from "./view3d.js";

const PH = window.require("../engine/physics.js"), S = window.require("../engine/scene.js");
export const { setTime, bake, stale, has, snapshot, KINDS, SEA, LOOKS, clean, look } = PH;
// the collision engine: loaded and started on first use (its file is large; the web build leaves it out)
const RAPIER = "./vendor/rapier.js"; let engineP = null;
export function engine() { return engineP || (engineP = import(RAPIER).then(async (R) => { await R.init(); return R; }).catch((e) => { engineP = null; throw e; })); }
// everything a bake needs, in one call. sceneAt = motion.js's sceneAt
export async function bakeScene(scene, sceneAt, hooks) { return PH.bake(scene, { rapier: scene.objs.some((o) => { const s = PH.simOf(o); return s && (s.kind === "solid" || s.kind === "break"); }) ? await engine() : null, sceneAt }, hooks); }

const hex = (h, d) => new THREE.Color(/^#[0-9a-f]{6}$/i.test(h || "") ? h : d), tmp = new THREE.Color();
const attr = (g, name, arr, size, live) => { const a = g.getAttribute(name); if (a && a.array === arr) { a.needsUpdate = true; return a; } const b = new THREE.BufferAttribute(arr, size); if (live) b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, b); return b; };

// ---- one object
function restore(rec) { const n = rec.node, m = n.userData.sim; if (!m) return; if (n.geometry === m.geo) n.geometry = m.own; if (m.geo) m.geo.dispose(); if (m.mat && n.material === m.mat) n.material = m.mat0; if (m.mat) m.mat.dispose(); n.visible = n.castShadow = true; n.userData.sim = null; rec.gk = null; }   // gk = null: the next sync rebuilds the shape
function surface(rec, r, first) {   // first() = the same surface at the start of the film, for the snow that lay on it then
  const n = rec.node, m = n.userData.sim || (n.userData.sim = {}); if (!m.geo) m.geo = new THREE.BufferGeometry(); const g = m.geo; if (n.geometry !== g) { m.own = n.geometry; n.geometry = g; }
  attr(g, "position", r.P, 3, true); attr(g, "normal", r.N, 3, true); attr(g, "uv", r.uv, 2); if (r.muv) attr(g, "wbuv", r.muv, 2);
  if (r.col && !g.getAttribute("color")) { const c = new Float32Array(r.P.length); for (let t = 0; t < r.col.length / 3; t++) { tmp.setRGB(r.col[t * 3] / 255 * 0.92, r.col[t * 3 + 1] / 255 * 0.92, r.col[t * 3 + 2] / 255 * 0.92, THREE.SRGBColorSpace); for (let j = 0; j < 3; j++) c.set([tmp.r, tmp.g, tmp.b], t * 9 + j * 3); } attr(g, "color", c, 3); }
  if (first && !g.getAttribute("wbRestP")) { const q = first(); if (q && q.P && q.P.length === r.P.length) rest(g, q.P, q.N, q.inner); }
  g.computeBoundingSphere(); g.computeBoundingBox(); m.reuse = r; n.position.set(0, 0, 0); n.rotation.set(0, 0, 0); n.scale.set(1, 1, 1);
}
function runningWater(rec, o, r) {
  const n = rec.node, w = r.water, N = w.n, s = PH.simOf(o), m = n.userData.sim || (n.userData.sim = {}); let g = m.geo;
  if (!g) { g = m.geo = new THREE.BufferGeometry(); g.setIndex(new THREE.BufferAttribute(new Uint32Array((N - 1) * (N - 1) * 6), 1)); const uv = new Float32Array(N * N * 2); for (let q = 0; q < N * N; q++) { uv[q * 2] = (q % N) / N; uv[q * 2 + 1] = Math.floor(q / N) / N; } attr(g, "uv", uv, 2); attr(g, "color", new Float32Array(N * N * 3), 3, true); attr(g, "normal", new Float32Array(N * N * 3), 3, true); }
  if (n.geometry !== g) { m.own = n.geometry; n.geometry = g; }
  // only the wet part is drawn; unused triangles are folded away to nothing
  const I = g.index.array; let k = 0; for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const q = j * N + i; if (w.wet[q] || w.wet[q + 1] || w.wet[q + N] || w.wet[q + N + 1]) { I[k++] = q; I[k++] = q + N; I[k++] = q + 1; I[k++] = q + 1; I[k++] = q + N; I[k++] = q + N + 1; } } I.fill(0, k); g.index.needsUpdate = true;
  attr(g, "position", w.P, 3, true); const P = w.P, M = g.getAttribute("normal").array, C = g.getAttribute("color").array, base = hex(s.wcol, "#1E5A66"), h = P[3] - P[0];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const q = j * N + i, a = i ? q - 1 : q, b = i < N - 1 ? q + 1 : q, c = j ? q - N : q, d = j < N - 1 ? q + N : q, x = -(P[b * 3 + 1] - P[a * 3 + 1]) / ((b - a) * h), z = -(P[d * 3 + 1] - P[c * 3 + 1]) / ((d - c) / N * h), l = Math.hypot(x, 1, z), f = w.foam[q] * s.foam / 55; M[q * 3] = x / l; M[q * 3 + 1] = 1 / l; M[q * 3 + 2] = z / l; C[q * 3] = base.r + (0.9 - base.r) * Math.min(1, f); C[q * 3 + 1] = base.g + (0.94 - base.g) * Math.min(1, f); C[q * 3 + 2] = base.b + (0.96 - base.b) * Math.min(1, f); }
  g.getAttribute("normal").needsUpdate = g.getAttribute("color").needsUpdate = true; g.computeBoundingSphere(); g.computeBoundingBox();
  if (!m.mat) { m.mat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.06, metalness: 0, ior: 1.33, transparent: true, side: THREE.DoubleSide }); m.mat.userData.simWater = true; bare(m.mat); } if (n.material !== m.mat) { m.mat0 = n.material; n.material = m.mat; } m.mat.opacity = 1 - s.clear / 100 * 0.62;
  m.reuse = r; n.position.set(0, 0, 0); n.rotation.set(0, 0, 0); n.scale.set(1, 1, 1);
}

function liquidSkin(rec, o, r) {
  const n = rec.node, q = r.liquid, s = PH.simOf(o), m = n.userData.sim || (n.userData.sim = {}); let g = m.geo;
  if (!g || g.getAttribute("position").array !== q.P || g.index.array !== q.I) { if (g) g.dispose(); g = m.geo = new THREE.BufferGeometry(); g.setIndex(new THREE.BufferAttribute(q.I, 1)); attr(g, "position", q.P, 3, true); attr(g, "normal", q.N, 3, true); attr(g, "uv", new Float32Array(q.P.length / 3 * 2), 2); }
  if (n.geometry !== g) { if (!m.own) m.own = n.geometry; n.geometry = g; }
  q.I.fill(0, q.m); g.setDrawRange(0, q.m); g.index.needsUpdate = g.getAttribute("position").needsUpdate = g.getAttribute("normal").needsUpdate = true;
  let r2 = 0; const c = [0, 0, 0], lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < q.n * 3; i++) { const e = i % 3, v = q.P[i]; if (v < lo[e]) lo[e] = v; if (v > hi[e]) hi[e] = v; } if (q.n) for (let e = 0; e < 3; e++) { c[e] = (lo[e] + hi[e]) / 2; r2 += (hi[e] - c[e]) ** 2; } g.boundingBox = new THREE.Box3(new THREE.Vector3(...lo), new THREE.Vector3(...hi)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(...c), Math.sqrt(r2));
  if (!m.mat) { m.mat = new THREE.MeshPhysicalMaterial(); m.mat.userData.simLiquid = true; bare(m.mat); } if (n.material !== m.mat) { m.mat0 = n.material; n.material = m.mat; }
  const k = s.clear / 100, col = hex(s.wcol, "#BFE6EE"), M = m.mat; M.transmission = k; M.color.copy(col).lerp(new THREE.Color(1, 1, 1), k); M.roughness = s.rough / 100; M.ior = 1.33; M.thickness = k ? Math.min(0.5, s.area * 0.08) : 0; M.attenuationColor.copy(col); M.attenuationDistance = k ? s.area * 0.12 : Infinity; M.specularIntensity = 1; M.clearcoat = k > 0.5 ? 0 : 0.6; M.clearcoatRoughness = 0.05; n.castShadow = k < 0.5;
  m.reuse = r; n.position.set(0, 0, 0); n.rotation.set(0, 0, 0); n.scale.set(1, 1, 1);
}

// ---- the sea
const REACH = 900;   // metres from the point the camera looks at; fine in the middle, wider and wider outwards
function seaGrid(n) { const g = new THREE.PlaneGeometry(1, 1, n, n); g.rotateX(-Math.PI / 2); const P = g.getAttribute("position"), rest = new Float32Array(P.count * 2), f = (u) => { const a = Math.abs(u); return Math.sign(u) * REACH * (0.03 * a + 0.97 * Math.pow(a, 4.2)); }; for (let i = 0; i < P.count; i++) { rest[i * 2] = f(P.getX(i) * 2); rest[i * 2 + 1] = f(P.getZ(i) * 2); } P.setUsage(THREE.DynamicDrawUsage); g.getAttribute("normal").setUsage(THREE.DynamicDrawUsage); g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(P.count * 3).fill(1), 3)); return { g, rest, n }; }
function seaOff(world) { const w = world.simSea; if (!w) return; world.waterGeo = world.water.geometry = w.own; world.waterMat.vertexColors = false; world.waterMat.normalMap = null; world.waterMat.needsUpdate = true; w.g.dispose(); w.map.dispose(); delete world.updateWaves; world.simSea = null; }
function seaOn(world, sc, show) {
  const n = typeof world.terrain === "number" ? 640 : window.__psWeb ? 200 : 360; let w = world.simSea;
  if (!w) { w = world.simSea = Object.assign(seaGrid(n), { own: world.waterGeo }); w.map = new THREE.DataTexture(new Uint8Array(128 * 128 * 4), 128, 128); w.map.wrapS = w.map.wrapT = THREE.RepeatWrapping; w.map.magFilter = THREE.LinearFilter; w.map.minFilter = THREE.LinearMipmapLinearFilter; w.map.generateMipmaps = true; w.map.anisotropy = 8;
    world.waterGeo = world.water.geometry = w.g; world.waterMat.vertexColors = true; world.waterMat.normalMap = w.map; world.waterMat.needsUpdate = true; world.updateWaves = () => false; }   // the old sine waves stay out of it
  const at = PH.seaAt(show.res, show.t), cam = sc.cam || { tx: 0, tz: 0 }, X = Math.round(cam.tx), Z = Math.round(cam.tz), pos = w.g.getAttribute("position"), P = pos.array, M = w.g.getAttribute("normal").array, uv = w.g.getAttribute("uv"), C = w.g.getAttribute("color").array, o = [0, 0, 0, 0], m = w.n + 1, wc = world.waterMat.color;
  const fr = 0.85 / Math.max(0.0002, wc.r) - 1, fg = 0.9 / Math.max(0.0002, wc.g) - 1, fb = 0.92 / Math.max(0.0002, wc.b) - 1;   // colours multiply the water's own, so foam is however many times brighter white is
  for (let i = 0; i < m * m; i++) { const x = X + w.rest[i * 2], z = Z + w.rest[i * 2 + 1], far = Math.hypot(w.rest[i * 2], w.rest[i * 2 + 1]), k = far > 500 ? Math.max(0, 1 - (far - 500) / 350) : 1; at.shift(x, z, o, far); P[i * 3] = x + o[0] * k; P[i * 3 + 1] = o[1] * k; P[i * 3 + 2] = z + o[2] * k; uv.array[i * 2] = x / 240; uv.array[i * 2 + 1] = z / 240; const f = o[3] * (0.6 + 0.4 * Math.sin(x * 7.3 + Math.sin(z * 5.1) * 2)) ; C[i * 3] = 1 + fr * f; C[i * 3 + 1] = 1 + fg * f; C[i * 3 + 2] = 1 + fb * f; }
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const q = (j * m + i) * 3, a = i ? q - 3 : q, b = i < w.n ? q + 3 : q, c = j ? q - m * 3 : q, d = j < w.n ? q + m * 3 : q, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[d] - P[c], vy = P[d + 1] - P[c + 1], vz = P[d + 2] - P[c + 2]; let x = vy * uz - vz * uy, y = vz * ux - vx * uz, z = vx * uy - vy * ux; const l = Math.hypot(x, y, z) || 1; M[q] = x / l; M[q + 1] = y / l; M[q + 2] = z / l; }
  pos.needsUpdate = uv.needsUpdate = w.g.getAttribute("normal").needsUpdate = w.g.getAttribute("color").needsUpdate = true; w.g.computeBoundingSphere();
  // the smallest waves again, finer than the sheet can hold, as a bump picture
  const B = at.sea.bands[1], T = 128, H = B.H, D = w.map.image.data, tile = Math.max(1.5, B.L * 0.37), slope = T / B.L / 2; w.map.repeat.set(240 / tile, 240 / tile); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const q = y * T + x, sx = (H[y * T + (x + 1) % T] - H[y * T + (x + T - 1) % T]) * slope, sy = (H[((y + 1) % T) * T + x] - H[((y + T - 1) % T) * T + x]) * slope, l = Math.hypot(sx, sy, 1); D[q * 4] = (-sx / l * 0.5 + 0.5) * 255; D[q * 4 + 1] = (-sy / l * 0.5 + 0.5) * 255; D[q * 4 + 2] = (1 / l * 0.5 + 0.5) * 255; D[q * 4 + 3] = 255; } w.map.needsUpdate = true;
  world.waterMat.normalScale.setScalar(0.5); world.waterMat.roughness = 0.05;
}

// ---- smoke and fire
const VERT = "varying vec3 vP; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }";
const FRAG = `precision highp sampler3D; varying vec3 vP; uniform sampler3D vol; uniform sampler2D depthT; uniform vec2 res; uniform float hasDepth; uniform vec3 lo; uniform vec3 size; uniform float cell; uniform float thick; uniform vec3 tint; uniform vec3 sunDir; uniform vec3 sunC; uniform vec3 skyC; uniform vec3 gndC; uniform float off; uniform float frameN; uniform int steps; uniform vec3 lampP[4]; uniform vec3 lampC[4];
vec2 at(vec3 p) { vec3 q = (p - lo) / size, e = min(q, 1.0 - q); return texture(vol, q).rg * smoothstep(0.0, 0.1, min(e.x, min(e.z, 1.0 - q.y))); }   // thin at the sides and the top, so the box never shows
float shade(vec3 p, vec3 d, float len, float j) { float s = 0.0, h = len / 6.0; for (int i = 0; i < 6; i++) s += at(p + d * h * (float(i) + j)).r; return s * h * thick; }
vec3 flame(float f) { return vec3(1.0, 0.32, 0.06) * smoothstep(0.02, 0.35, f) * 1.6 + vec3(1.0, 0.62, 0.2) * smoothstep(0.3, 0.7, f) * 4.0 + vec3(1.0, 0.85, 0.6) * smoothstep(0.65, 1.0, f) * 6.0; }
void main() {
  if (off > 0.5) discard; vec3 ro = cameraPosition, rd = normalize(vP - ro), inv = 1.0 / rd, a = (lo - ro) * inv, b = (lo + size - ro) * inv, mn = min(a, b), mx = max(a, b); float t0 = max(max(mn.x, max(mn.y, mn.z)), 0.0), t1 = min(mx.x, min(mx.y, mx.z));
  if (hasDepth > 0.5) { float d = texture2D(depthT, gl_FragCoord.xy / res).r; if (d > 0.0) t1 = min(t1, d); } if (t1 <= t0) discard;
  float n = min(float(steps), ceil((t1 - t0) / (cell * 0.8))), h = (t1 - t0) / n, j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + frameN * 0.618), T = 1.0; vec3 L = vec3(0.0);
  float c = dot(rd, sunDir), ph = mix(1.0, 0.7 * (1.0 - 0.36) / pow(1.36 - 1.2 * c, 1.5) + 0.6, 0.55), reach = min(size.x, size.y) * 0.5;   // smoke glows when the sun is behind it
  for (float i = 0.0; i < n; i += 1.0) { vec3 p = ro + rd * (t0 + (i + j) * h); vec2 v = at(p); if (v.r + v.g < 0.004) continue; float s = v.r * thick, k = exp(-s * h);
    float tau = shade(p, sunDir, reach, j); vec3 Li = sunC * (exp(-tau) * 0.62 * ph + exp(-tau * 0.35) * 0.3 + exp(-tau * 0.1) * 0.16) * 0.42 + mix(gndC, skyC, clamp((p.y - lo.y) / size.y + 0.3, 0.0, 1.0)) * exp(-shade(p, vec3(0.0, 1.0, 0.0), reach * 0.6, j) * 0.28) * 1.25;   // light that has bounced around inside reaches deeper than light straight from the sun
    for (int q = 0; q < 4; q++) { vec3 e = lampP[q] - p; Li += lampC[q] / (dot(e, e) + 0.05) * 0.08; }
    float glow = at(p + vec3(0.0, -cell * 3.0, 0.0)).g; Li += vec3(1.0, 0.4, 0.12) * glow * 1.5;   // the fire lights its own smoke from below
    L += T * (tint * Li * (1.0 - k) + flame(v.g) * v.g * h * thick * 0.55); T *= k * exp(-v.g * h * thick * 0.12); if (T < 0.01) break; }
  float al = clamp(1.0 - T, 0.0, 1.0), m = max(al, clamp(max(L.r, max(L.g, L.b)) * 0.5, 0.0, 1.0)); if (m < 0.002) discard; gl_FragColor = vec4(L / m, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * m, al);
}`;
// distance from the camera to whatever is solid, so smoke goes behind and around things
const DV = "varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }", DF = "varying vec3 vW; void main() { gl_FragColor = vec4(distance(vW, cameraPosition), 0.0, 0.0, 1.0); }";
let distMat = null; const size2 = new THREE.Vector2();
function depthPass(world, r, scene, camera) {
  if (world.simDepthBusy) return; if (!distMat) distMat = new THREE.ShaderMaterial({ vertexShader: DV, fragmentShader: DF, side: THREE.DoubleSide, fog: false });
  const back = r.getRenderTarget(); if (back) size2.set(back.width, back.height); else r.getDrawingBufferSize(size2); let rt = world.simDepth; if (!rt || rt.width !== size2.x || rt.height !== size2.y) { if (rt) rt.dispose(); rt = world.simDepth = new THREE.WebGLRenderTarget(size2.x, size2.y, { type: THREE.FloatType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); }
  const keep = new Set([world.ground, world.water]); for (const rec of world.nodes.values()) if (rec.node.isMesh && !(rec.node.material.userData.simLiquid && rec.node.material.transmission > 0.5)) keep.add(rec.node);   // smoke and fire behind clear liquid still show
  const hid = []; for (const c of scene.children) if (c.visible && !keep.has(c)) { c.visible = false; hid.push(c); }
  const over = scene.overrideMaterial, bg = scene.background, au = r.shadowMap.autoUpdate, col = r.getClearColor(new THREE.Color()), al = r.getClearAlpha(); world.simDepthBusy = true; scene.overrideMaterial = distMat; scene.background = null; r.shadowMap.autoUpdate = false; r.setRenderTarget(rt); r.setClearColor(0, 0); r.clear(); r.render(scene, camera);
  r.setRenderTarget(back); r.setClearColor(col, al); r.shadowMap.autoUpdate = au; scene.overrideMaterial = over; scene.background = bg; hid.forEach((c) => { c.visible = true; }); world.simDepthBusy = false; return rt.texture;
}
function smokeMesh() {
  const v3 = () => ({ value: new THREE.Vector3() }), four = () => ({ value: [0, 1, 2, 3].map(() => new THREE.Vector3()) });
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false, fog: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    uniforms: { vol: { value: null }, depthT: { value: null }, res: { value: new THREE.Vector2(1, 1) }, hasDepth: { value: 0 }, lo: v3(), size: v3(), cell: { value: 1 }, thick: { value: 1 }, tint: { value: new THREE.Color() }, sunDir: v3(), sunC: { value: new THREE.Color() }, skyC: { value: new THREE.Color() }, gndC: { value: new THREE.Color() }, off: { value: 0 }, frameN: { value: 0 }, steps: { value: 110 }, lampP: four(), lampC: four() } });
  const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat); m.frustumCulled = false; m.renderOrder = 5; m.raycast = () => {}; return m;
}
// the shadow smoke throws on everything else: from each point in the picture a line to the sun is followed through the smoke
const SHV = "varying vec2 vN; void main() { vN = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }";
const SHF = `precision highp sampler3D; varying vec2 vN; uniform sampler3D vol; uniform sampler2D depthT; uniform sampler2D sunMap; uniform mat4 sunMat; uniform float hasSun; uniform float hasDepth; uniform float off; uniform mat4 pInv; uniform mat4 cam; uniform vec3 eye; uniform vec3 lo; uniform vec3 size; uniform float thick; uniform vec3 sunDir; uniform float share; uniform float flat_;
#include <packing>
vec3 spot(vec2 n, float d) { vec4 v = pInv * vec4(n, 1.0, 1.0); return eye + normalize((cam * vec4(v.xyz / v.w, 0.0)).xyz) * d; }
void main() {
  if (off > 0.5 || hasDepth < 0.5) discard; vec2 uv = vN * 0.5 + 0.5, px = 1.0 / vec2(textureSize(depthT, 0)); float d = texture2D(depthT, uv).r; if (d <= 0.0) discard; vec3 p = spot(vN, d);
  vec3 inv = 1.0 / (sunDir + 1e-6), a = (lo - p) * inv, b = (lo + size - p) * inv, mn = min(a, b), mx = max(a, b); float t0 = max(max(mn.x, max(mn.y, mn.z)), 0.0), t1 = min(mx.x, min(mx.y, mx.z)); if (t1 <= t0) discard;
  float dx = texture2D(depthT, uv + vec2(px.x, 0.0)).r, dy = texture2D(depthT, uv + vec2(0.0, px.y)).r, ex = texture2D(depthT, uv - vec2(px.x, 0.0)).r, ey = texture2D(depthT, uv - vec2(0.0, px.y)).r;
  vec3 X = abs(dx - d) < abs(ex - d) ? spot(vN + vec2(px.x, 0.0) * 2.0, dx) - p : p - spot(vN - vec2(px.x, 0.0) * 2.0, ex), Y = abs(dy - d) < abs(ey - d) ? spot(vN + vec2(0.0, px.y) * 2.0, dy) - p : p - spot(vN - vec2(0.0, px.y) * 2.0, ey); float face = dot(normalize(cross(X, Y)), sunDir);
  float lit = smoothstep(0.0, 0.15, face); if (hasSun > 0.5) { vec4 q = sunMat * vec4(p, 1.0); q.xyz /= q.w; if (all(greaterThan(q.xy, vec2(0.0))) && all(lessThan(q.xy, vec2(1.0)))) { float k = 0.0, e = 1.0 / float(textureSize(sunMap, 0).x); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) k += step(q.z - 0.0004, unpackRGBAToDepth(texture2D(sunMap, q.xy + vec2(x, y) * e))); lit *= k / 9.0; } }   // what is already in shadow gets no darker
  float s = 0.0, h = (t1 - t0) / 28.0, j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); for (float i = 0.0; i < 28.0; i += 1.0) s += texture(vol, (p + sunDir * (t0 + (i + j) * h) - lo) / size).r; float T = exp(-s * h * thick * 0.8);
  gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0 - pow(1.0 - share * lit * (1.0 - T), flat_ > 0.5 ? 1.0 : 0.4545));
}`;
function shadowMesh(like) {
  const u = like.material.uniforms, one = (v) => ({ value: v }), mat = new THREE.ShaderMaterial({ vertexShader: SHV, fragmentShader: SHF, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { vol: u.vol, depthT: u.depthT, hasDepth: u.hasDepth, off: u.off, lo: u.lo, size: u.size, thick: u.thick, sunDir: u.sunDir, sunMap: one(null), sunMat: one(new THREE.Matrix4()), hasSun: one(0), pInv: one(new THREE.Matrix4()), cam: one(new THREE.Matrix4()), eye: one(new THREE.Vector3()), share: one(0.7), flat_: one(0) } });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); m.frustumCulled = false; m.renderOrder = 4; m.raycast = () => {}; return m;
}
function shadowSet(m, world, camera) { const u = m.material.uniforms, sun = world.sun, amb = world.hemi.intensity * 0.34, k = sun.intensity / 3; u.share.value = sun.intensity > 0 ? k / (k + amb + 0.12) : 0; u.pInv.value.copy(camera.projectionMatrixInverse); u.cam.value.copy(camera.matrixWorld); u.eye.value.setFromMatrixPosition(camera.matrixWorld); const map = sun.castShadow && sun.shadow.map; u.hasSun.value = map ? 1 : 0; u.sunMap.value = map ? map.texture : null; u.sunMat.value.copy(sun.shadow.matrix); m.material.uniformsNeedUpdate = true; }
// flames as lamps: up to two, where the fire is, as strong as there is fire
function flameLamps(k, s, o) {
  if (!s.fire) return []; const { data: D, nx, ny, nz, h, min } = k, A = nx * ny; let sum = 0; const row = new Float64Array(ny); for (let q = 1, e = 0; e < nx * ny * nz; q += 2, e++) if (D[q] > 8) { row[((e / nx) | 0) % ny] += D[q]; sum += D[q]; } if (sum < 200) return [];
  let half = 0, cut = 0; while (cut < ny && half + row[cut] < sum * 0.55) half += row[cut++]; const L = [[0, 0, 0, 0], [0, 0, 0, 0]]; for (let q = 1, e = 0; e < nx * ny * nz; q += 2, e++) { const v = D[q]; if (v <= 8) continue; const j = ((e / nx) | 0) % ny, l = L[j <= cut ? 0 : 1]; l[0] += v; l[1] += v * (e % nx); l[2] += v * j; l[3] += v * ((e / A) | 0); }
  return L.filter((l) => l[0] > 60).map((l, i) => { const vol = l[0] / 255 * h * h * h, pow = Math.min(3000, 330 * Math.pow(vol, 0.62)), range = Math.max(3, s.tall * 2.2); return S.obj("light", min[0] + (l[1] / l[0] + 0.5) * h, min[1] + (l[2] / l[0] + 0.5) * h, min[2] + (l[3] / l[0] + 0.5) * h, Math.max(0.08, Math.cbrt(vol) * 0.6), "Matte", { id: "flame-" + o.id + "-" + i, col: i ? "#FF7A2E" : "#FF9A48", pow: pow / Math.max(0.2, (range / 6) ** 2), range, kind: "Bulb", glow: false, shadow: i === 0 }); });
}
function smokeSet(m, world, sc, s, k, t) {
  const u = m.material.uniforms, V = [k.nx, k.ny, k.nz], sz = V.map((n) => n * k.h); let tx = u.vol.value;
  if (!tx || tx.image.width !== V[0] || tx.image.height !== V[1] || tx.image.depth !== V[2]) { if (tx) tx.dispose(); tx = u.vol.value = new THREE.Data3DTexture(k.data, ...V); tx.format = THREE.RGFormat; tx.type = THREE.UnsignedByteType; tx.minFilter = tx.magFilter = THREE.LinearFilter; tx.unpackAlignment = 1; tx.needsUpdate = true; }
  else if (tx.image.data !== k.data) { tx.image.data = k.data; tx.needsUpdate = true; }
  u.lo.value.set(...k.min); u.size.value.set(...sz); u.cell.value = k.h; u.thick.value = 26 / Math.max(0.5, s.tall); u.tint.value.copy(hex(s.tint, "#C9CCD2")); u.frameN.value = 0; u.steps.value = typeof world.terrain === "number" ? 220 : 110;
  u.sunDir.value.copy(world.sun.position).sub(world.sun.target.position).normalize(); u.sunC.value.copy(world.sun.color).multiplyScalar(world.sun.intensity); u.skyC.value.copy(world.hemi.color).multiplyScalar(world.hemi.intensity * 0.34); u.gndC.value.copy(world.hemi.groundColor).multiplyScalar(world.hemi.intensity * 0.34);
  const lamps = sc.objs.filter((o) => o.type === "light").slice(0, 4);   // the fire itself lights its smoke in the shader for (let i = 0; i < 4; i++) { const o = lamps[i], R = o ? Math.max(0.3, o.range || 6) : 0; u.lampP.value[i].set(o ? o.x : 0, o ? o.y : 0, o ? o.z : 0); if (o) { const c = hex(o.col, "#FFE2B0"), p = (o.pow == null ? 100 : o.pow) / 100 * 1.44 * R * R; u.lampC.value[i].set(c.r * p, c.g * p, c.b * p); } else u.lampC.value[i].set(0, 0, 0); }
  m.position.set(k.min[0] + sz[0] / 2, k.min[1] + sz[1] / 2, k.min[2] + sz[2] / 2); m.scale.set(...sz);
}
function smokeOff(world, id) { const m = world.simSmoke && world.simSmoke.get(id); if (!m) return; const d = m.userData.dark; if (d) { world.scene.remove(d); d.material.dispose(); d.geometry.dispose(); } world.scene.remove(m); if (m.material.uniforms.vol.value) m.material.uniforms.vol.value.dispose(); m.material.dispose(); m.geometry.dispose(); world.simSmoke.delete(id); if (!world.simSmoke.size && world.simDepth) { world.simDepth.dispose(); world.simDepth = null; } }

// ---- the hook
export function applySim(world, sc) {
  const show = PH.showing(), smoking = new Set(), lamps = [];
  const cloud = (id, s, k) => { if (!world.simSmoke) world.simSmoke = new Map(); let m = world.simSmoke.get(id); if (!m) { m = smokeMesh(); world.simSmoke.set(id, m); const dark = m.userData.dark = shadowMesh(m); world.scene.add(m, dark);
      const before = (R, scene, camera) => { const u = m.material.uniforms; u.off.value = world.sky.visible ? 0 : 1; if (u.off.value) return; if (!world.simShared || world.simShared.f !== R.info.render.frame || world.simShared.c !== camera) { const t = depthPass(world, R, scene, camera); world.simShared = { f: R.info.render.frame, c: camera, t }; } u.depthT.value = world.simShared.t; u.hasDepth.value = 1; u.res.value.copy(size2); m.material.uniformsNeedUpdate = true; }; m.onBeforeRender = before; dark.onBeforeRender = (R, scene, camera) => { before(R, scene, camera); dark.material.uniforms.flat_.value = R.getRenderTarget() ? 1 : 0; shadowSet(dark, world, camera); }; }   // sky hidden = the depth and mask passes, which smoke stays out of
    smokeSet(m, world, sc, s, k, show.t); smoking.add(id); };
  for (const [o, rec] of world.nodes) {
    if (o.type === "light") continue; const n = rec.node, r = show && PH.simOf(o) ? PH.objectAt(show.res, o.id, show.t, n.userData.sim && n.userData.sim.reuse) : null;
    if (!r || r.pose || r.smoke) restore(rec);
    if (!r) continue;
    if (r.pose) { n.position.set(r.pose[0], r.pose[1], r.pose[2]); n.quaternion.set(r.pose[3], r.pose[4], r.pose[5], r.pose[6]); }
    else if (r.water) runningWater(rec, o, r); else if (r.liquid) liquidSkin(rec, o, r); else if (r.P) { const u = n.userData; if (u.sim && u.simOf !== show.res && u.sim.geo) for (const k of ["wbRestP", "wbRestN"]) u.sim.geo.deleteAttribute(k); u.simOf = show.res; surface(rec, r, world.lie > 0 ? () => PH.restAt(show.res, o.id) : null); }
    else if (r.smoke) { const s = PH.simOf(o); cloud(o.id, s, r.smoke); lamps.push(...flameLamps(r.smoke, s, o)); if (s.hide) { n.visible = false; n.userData.sim = {}; } }
    const d = r.P && PH.dustAt(show.res, o.id, show.t); if (d) cloud(o.id + "-dust", d.s, d.smoke);
  }
  // lamps made by flames join the scene's own, so every renderer finds them. They are made anew each time
  for (const o of world.simLamps || []) { const rec = world.nodes.get(o); if (!rec) continue; world.clearLight(rec.node); world.scene.remove(rec.node); world.nodes.delete(o); } world.simLamps = lamps;
  if (lamps.length) { let i = sc.objs.filter((o) => o.type === "light").length; for (const o of lamps) { const node = world.build(o); node.userData.obj = o; world.scene.add(node); world.nodes.set(o, { node, gk: null, lk: null }); node.position.set(o.x, o.y, o.z); world.syncLight(o, node, i++); } }
  if (world.simSmoke) for (const id of [...world.simSmoke.keys()]) if (!smoking.has(id)) smokeOff(world, id);
  if (show && show.res.sea && PH.seaOf(sc)) seaOn(world, sc, show); else seaOff(world);
  if (!world.simDispose) { const was = world.dispose; world.simDispose = true; world.dispose = function () { for (const rec of this.nodes.values()) restore(rec); if (this.simSmoke) for (const id of [...this.simSmoke.keys()]) smokeOff(this, id); if (this.simDepth) this.simDepth.dispose(); seaOff(this); was.call(this); }; }
}

/* lay the smoke over a finished picture that was made without it (Cinema, the ray tracer).
   res = { w, h, rgba, depth } from the renderer (depth: metres, top row first, -1 = sky); changes res.rgba */
export function overSmoke(res, data, cam) {
  const show = PH.showing(); if (!show || !data.objs.some((o) => { const s = PH.simOf(o); return s && (show.res.smoke.has(o.id) || PH.dustAt(show.res, o.id, show.t)); })) return res;
  const { w, h } = res, canvas = document.createElement("canvas"), r = new THREE.WebGLRenderer({ canvas, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false }), world = new World("quick"); r.setPixelRatio(1); r.outputColorSpace = THREE.SRGBColorSpace;
  try {
    r.setSize(w, h, false); applyLook(r, data); world.syncEnv(data, null); const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 2000), made = [], dark = []; placeCamera(camera, cam, w / h);
    let depth = null; if (res.depth) { const d = new Float32Array(w * h); for (let y = 0; y < h; y++) d.set(res.depth.subarray(y * w, (y + 1) * w), (h - 1 - y) * w); depth = new THREE.DataTexture(d, w, h, THREE.RedFormat, THREE.FloatType); depth.needsUpdate = true; }
    for (const o of data.objs) { const s = PH.simOf(o); if (!s) continue; const k = s.kind === "smoke" ? PH.objectAt(show.res, o.id, show.t) : PH.dustAt(show.res, o.id, show.t); if (!k || !k.smoke) continue; const m = smokeMesh(), u = m.material.uniforms; smokeSet(m, world, data, k.s || s, k.smoke, show.t); u.steps.value = 220; u.depthT.value = depth; u.hasDepth.value = depth ? 1 : 0; u.res.value.set(w, h); scene.add(m); made.push(m); const d = shadowMesh(m); camera.updateMatrixWorld(); shadowSet(d, world, camera); d.material.uniforms.hasSun.value = 0; scene.add(d); dark.push(d); }
    r.setClearColor(0, 0); r.render(scene, camera); const gl = r.getContext(), px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const q = ((h - 1 - y) * w + x) * 4, p = (y * w + x) * 4, a = 1 - px[q + 3] / 255; if (!px[q + 3] && !px[q] && !px[q + 1]) continue; for (let c = 0; c < 3; c++) res.rgba[p + c] = Math.min(255, px[q + c] + res.rgba[p + c] * a); }
    dark.forEach((d) => { d.material.dispose(); d.geometry.dispose(); }); made.forEach((m) => { m.material.uniforms.vol.value.dispose(); m.material.dispose(); m.geometry.dispose(); }); if (depth) depth.dispose();
  } finally { world.dispose(); r.dispose(); r.forceContextLoss(); }
  return res;
}
