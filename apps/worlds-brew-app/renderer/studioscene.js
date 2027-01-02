// Pixel Scape app: a scene -> the plain "exchange scene" the USD, FBX and GLB writers take (format: engine/exchange.js).
// Uses the live view's own world, so shapes match what is on screen. Things only Pixel Scape can draw (mountain paint, surface
// layers, relief) are drawn into ordinary pictures: colour, roughness, metal, normal and glow, with the Cinema render's baking.
import * as THREE from "three";
import { World, placeCamera } from "./view3d.js";
import { bake, bakeTerrain, plainPicture, pictureMesh, isTerrain, layersOf, skyEquirect } from "./cinema.js";
import { lying } from "./lying.js";
import { trodSnow } from "./footsteps3d.js";
import { filmTime } from "./char-app.js";
import { snowShape, snowGround, closed, WHITE, ROUGH } from "./snowshape.js";

const load = window.require;   // desktop only: the web build bundles what "req" asks for
const req = window.require, X = req("../engine/exchange.js"), LENS = req("../engine/lens.js"), EXR = req("../engine/exr.js"), MO = req("../engine/motion.js");
const breathe = () => new Promise((res) => setTimeout(res, 0)), D2R = Math.PI / 180;
const title = (o) => { const n = o.name || (o.type === "mesh" ? String((o.mesh && o.mesh.name) || "Model").replace(/\.(glb|gltf|obj|stl|fbx|usd[acz]?)$/i, "") : o.type === "light" ? (o.kind || "Bulb") + " light" : o.type === "terrain" ? "Mountain" : o.type); return n.charAt(0).toUpperCase() + n.slice(1); };
// one unique name per object, the same in USD, FBX and the EXR masks
export function objectNames(data) { const used = new Set(["Ground", "Water", "Sun", "Sky", "Camera"]); return new Map(data.objs.map((o) => [o, X.unique(title(o), used)])); }

// ---- pictures: draw a texture into plain bytes (top row first), then PNG
const VERT = "varying vec2 vUv; void main() { vUv = vec2(uv.x, 1.0 - uv.y); gl_Position = vec4(position.xy, 0.0, 1.0); }";
const FRAG = `varying vec2 vUv; uniform sampler2D src; uniform float mode;
void main() { vec4 c = texture2D(src, vUv); vec3 o = clamp(c.rgb, 0.0, 1.0);
  if (mode < 0.5) o = mix(o * 12.92, 1.055 * pow(max(o, vec3(1e-6)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, o));   // colour: linear light -> sRGB
  else if (mode < 1.5) o = o.ggg; else if (mode < 2.5) o = o.bbb; else if (mode > 3.5) o.g = 1.0 - o.g;
  gl_FragColor = vec4(o, 1.0); }`;
const MODE = { colour: 0, rough: 1, metal: 2, normal: 3, normalFlip: 4, orm: 3 };   // orm = as it is
const quad = new THREE.PlaneGeometry(2, 2), flatCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
function pixels(r, tex, how, max) {
  const k = Math.min(1, max / Math.max(tex.image.width, tex.image.height)), w = Math.max(1, Math.round(tex.image.width * k)), h = Math.max(1, Math.round(tex.image.height * k));
  const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { src: { value: tex }, mode: { value: MODE[how] } }, depthTest: false, depthWrite: false, toneMapped: false }), mesh = new THREE.Mesh(quad, m), s = new THREE.Scene(), rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false }); s.add(mesh); mesh.frustumCulled = false;
  r.setRenderTarget(rt); r.render(s, flatCam); r.setRenderTarget(null); const d = new Uint8Array(w * h * 4); r.readRenderTargetPixels(rt, 0, 0, w, h, d); rt.dispose(); m.dispose(); return { w, h, d };
}
const flatPic = ({ d }) => { for (let i = 4; i < d.length; i += 4) if (Math.abs(d[i] - d[0]) > 1 || Math.abs(d[i + 1] - d[1]) > 1 || Math.abs(d[i + 2] - d[2]) > 1) return false; return true; };
async function png(p) { const c = new OffscreenCanvas(p.w, p.h); c.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(p.d.buffer), p.w, p.h), 0, 0); return new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer()); }
// .glb pictures: JPEG where nothing shows through (a tenth of the size), else a PNG that keeps the colour under see-through edges
async function small(p) { let clear = false; for (let i = 3; i < p.d.length && !clear; i += 4) clear = p.d[i] < 255; if (clear) return { bytes: new Uint8Array(load("../engine/kit/png.js").encodePNG(p.d, p.w, p.h, 4)), mime: "image/png" };
  const c = new OffscreenCanvas(p.w, p.h); c.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(p.d.buffer), p.w, p.h), 0, 0); return { bytes: new Uint8Array(await (await c.convertToBlob({ type: "image/jpeg", quality: 0.92 })).arrayBuffer()), mime: "image/jpeg" }; }
const upright = (d, w, h) => { const o = new Uint8Array(d.length), n = w * 4; for (let y = 0; y < h; y++) o.set(d.subarray((h - 1 - y) * n, (h - y) * n), y * n); return o; };
const lin1 = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));

// the colours of a model's triangles as a few shades: the widest group is split in two until there are enough. at = shade of each triangle
function shades(C, want) {
  const at = new Uint8Array(C.count / 3), v = (t, c) => Math.sqrt(C.array[t * 9 + c]), groups = [Uint32Array.from({ length: at.length }, (_, t) => t)], span = (G) => { let best = [0, -1]; for (let c = 0; c < 3; c++) { let a = 9, b = -9; for (const t of G) { const q = v(t, c); if (q < a) a = q; if (q > b) b = q; } if (b - a > best[1]) best = [c, b - a, (a + b) / 2]; } return best; };
  const S = [span(groups[0])]; while (groups.length < want) { let k = 0; S.forEach((s, i) => { if (s[1] * Math.sqrt(groups[i].length) > S[k][1] * Math.sqrt(groups[k].length)) k = i; }); if (S[k][1] < 0.004) break; const [c, , mid] = S[k], G = groups[k], a = G.filter((t) => v(t, c) <= mid), b = G.filter((t) => v(t, c) > mid); if (!a.length || !b.length) { S[k][1] = 0; continue; } groups[k] = a; S[k] = span(a); groups.push(b); S.push(span(b)); }
  return { at, list: groups.map((G, i) => { const m = [0, 0, 0]; for (const t of G) { at[t] = i; for (let c = 0; c < 3; c++) m[c] += C.array[t * 9 + c] / G.length; } return m; }) };
}

// ---- the sky as a round-the-world EXR, turned to the direction USD and OpenEXR expect
function skyPicture(r, world, w) {
  const t = skyEquirect(r, world, w), h = w / 2, src = t.image.data, out = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {   // ours: u = atan2(z, x) / 2pi + 0.5, bottom row first. Theirs: centre = +Z, left quarter = +X, top row first
    const lon = (0.5 - (x + 0.5) / w) * 2 * Math.PI, u = (((Math.atan2(Math.cos(lon), Math.sin(lon)) / (2 * Math.PI) + 0.5) % 1) + 1) % 1, s = ((h - 1 - y) * w + Math.min(w - 1, Math.floor(u * w))) * 4, p = (y * w + x) * 4; out[p] = src[s]; out[p + 1] = src[s + 1]; out[p + 2] = src[s + 2]; out[p + 3] = 1; }
  t.dispose(); const ch = (name, off) => ({ name, type: "half", data: out, step: 4, off }); return EXR.encode(w, h, [ch("R", 0), ch("G", 1), ch("B", 2)], { software: "Pixel Scape" });
}

// the sky for a game: an ordinary picture, top row first, u = atan2(z, x) / 2pi + 0.5 (three.js's own layout). Its brightest parts are scaled into range: power undoes that
function skyPlain(r, world, w) {
  const t = skyEquirect(r, world, w), h = w / 2, src = t.image.data, d = new Uint8Array(w * h * 4), v = []; for (let i = 0; i < src.length; i += 4 * 37) v.push(Math.max(src[i], src[i + 1], src[i + 2])); v.sort((a, b) => a - b); const k = Math.min(6, Math.max(1, v[Math.floor(v.length * 0.995)])), enc = (x) => (x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = ((h - 1 - y) * w + x) * 4, p = (y * w + x) * 4, n = ((x * 73 + y * 151) % 17 / 17 - 0.5); for (let c = 0; c < 3; c++) d[p + c] = Math.max(0, Math.min(255, Math.round(255 * enc(Math.max(0, src[s + c]) / k) + n))); d[p + 3] = 255; }
  t.dispose(); return { w, h, d, power: k };
}

/* opt = { looks: true (bake paint and layers into pictures; false = plain materials, untouched triangles), mountains: 256 | 512 | 1024,
           pictures: 2048 (longest side), ground: true, sky: true, lights: true, camera: true, motion: true, repeat: true (false = no repeated pictures, for FBX), aspect: 16 / 9,
           gltf: false (true = the shape engine/glb.js takes: joined pictures, real glass, corner colours, bones), game: false (true = with a character to play) }
   hooks = { status(text), stop() -> true to cancel }. Returns the exchange scene, or null when cancelled */
export async function buildScene(data0, cam0, opt, hooks) {
  opt = Object.assign({ looks: true, mountains: 512, pictures: 2048, ground: true, sky: true, lights: true, camera: true, motion: true, repeat: true, aspect: 16 / 9 }, opt); hooks = hooks || {};
  const say = (t) => hooks.status && hooks.status(t), film = opt.motion && data0.motion && MO.moves(data0) ? data0.motion : null, whole = film ? MO.sceneAt(data0, 0) : data0, herd = opt.gltf ? beasts(data0, whole, opt) : new Map(), data = herd.size ? Object.assign({}, whole, { objs: whole.objs.map((o) => (herd.has(o.id) ? Object.assign({}, o, { rig: undefined }) : o)) }) : whole, cam = film ? MO.cameraAt(data, 0) : cam0 || data0.cam;
  const G = !!opt.gltf, GAME = G ? load("../engine/game.js") : null, names = objectNames(data), canvas = document.createElement("canvas"), r = new THREE.WebGLRenderer({ canvas, antialias: false }), world = new World(opt.mountains), trash = [];
  r.setPixelRatio(1); r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.SRGBColorSpace;
  const sc = { name: data0.name || "Pixel Scape scene", app: "Pixel Scape", meshes: [], materials: [], pictures: [], lights: [], camera: null, sky: null, ids: {} }, folk = G ? cast(data0, data, opt) : new Map(), picNames = new Set(), size = Math.min(opt.pictures, r.capabilities.maxTextureSize), seen = new Map();
  const addPicture = async (name, p, srgb) => { if (G) { sc.pictures.push(Object.assign({ name: X.unique(name, picNames, true) + ".img", srgb: !!srgb }, srgb ? await small(p) : { bytes: await png(p) })); return sc.pictures.length - 1; } sc.pictures.push({ name: X.unique(name, picNames, true) + ".png", bytes: await png(p), srgb: !!srgb }); return sc.pictures.length - 1; };
  // a Three.js material -> plain numbers and pictures. baked = its maps came from the baking
  const material = async (name, m, baked) => {
    const out = { name, base: m.color.toArray(), metal: m.metalness || 0, rough: m.roughness == null ? 1 : m.roughness, ior: m.ior || 1.5, coat: m.clearcoat || 0, coatRough: m.clearcoatRoughness || 0, opacity: m.transmission > 0 ? 1 - 0.85 * m.transmission : m.transparent ? m.opacity : 1, emissive: m.emissive ? m.emissive.toArray() : [0, 0, 0], glow: m.emissiveIntensity == null ? 1 : m.emissiveIntensity, maps: {} };
    if (G) { Object.assign(out, { opacity: m.transparent && !(m.transmission > 0) ? m.opacity : 1, glass: m.transmission || 0, thickness: m.thickness || 0, double: m.side === THREE.DoubleSide, cut: m.alphaTest || 0 }); if (m.alphaTest > 0) out.opacity = 1; }
    if (m.transmission > 0 && m.attenuationColor) out.base = m.attenuationColor.toArray();   // tinted glass: apps without real glass need the tint as its colour
    const take = async (key, tex, how, flat) => { if (!tex) return; const id = tex.uuid + how + (baked ? "" : (tex.source && tex.source.uuid)), was = !baked && seen.get((tex.source ? tex.source.uuid : tex.uuid) + how); if (was != null && was !== false) { out.maps[key] = was; return; }
      const p = pixels(r, tex, how, size); if (flatPic(p)) { flat([p.d[0] / 255, p.d[1] / 255, p.d[2] / 255]); return; } out.maps[key] = await addPicture(name + "_" + key, p, how === "colour"); if (!baked && tex.source) seen.set(tex.source.uuid + how, out.maps[key]); };
    const tint = out.base.slice(); if (!G && m.map && tint.some((v) => v < 0.995)) await tinted(name, m.map, tint, out); else await take("base", m.map, "colour", (v) => { out.base = G ? v.map((x, i) => lin1(x) * tint[i]) : v.map(lin1); });
    if (G) { if (baked) await take("orm", m.roughnessMap, "orm", (v) => { out.rough = v[1]; out.metal = v[2]; }); if (m.normalMap) { await take("normal", m.normalMap, baked === "terrain" ? "normalFlip" : "normal", () => {}); out.normalScale = m.normalScale ? m.normalScale.x : 1; if (!baked && m.map) out.reliefTile = m.normalMap.repeat.x / m.map.repeat.x; } if (m.emissiveMap) await take("emissive", m.emissiveMap, "colour", (v) => { out.emissive = v.map(lin1); }); }
    else if (baked) { await take("rough", m.roughnessMap, "rough", (v) => { out.rough = v[0]; }); await take("metal", m.metalnessMap, "metal", (v) => { out.metal = v[0]; }); await take("normal", m.normalMap, baked === "terrain" ? "normalFlip" : "normal", () => {}); await take("emissive", m.emissiveMap, "colour", (v) => { out.emissive = v.map(lin1); }); }
    sc.materials.push(out); return sc.materials.length - 1;
  };
  // colour x picture: not every app multiplies the two, so the picture gets the colour in it
  const tinted = async (name, tex, tint, out) => { const p = pixels(r, tex, "colour", size), enc = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055), T = tint.map((k) => Uint8Array.from({ length: 256 }, (_, i) => Math.round(255 * Math.min(1, enc(lin1(i / 255) * k))))); for (let i = 0; i < p.d.length; i += 4) for (let c = 0; c < 3; c++) p.d[i + c] = T[c][p.d[i + c]]; out.maps.base = await addPicture(name + "_base", p, true); out.base = [1, 1, 1]; };
  // the colours of a model's triangles as a small picture: one 4 x 4 square per colour, every triangle points at its own
  const palette = async (name, g) => {
    const C = g.getAttribute("color"), n = C.count, at = new Map(), uv = new Float32Array(n * 2), slot = new Uint32Array(n / 3), enc = (v) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
    let step = 1, key; const pick = () => { at.clear(); for (let t = 0; t < n; t += 3) { key = [C.getX(t), C.getY(t), C.getZ(t)].map((v) => Math.min(255, Math.round(enc(v) / step) * step)); const k = (key[0] << 16) | (key[1] << 8) | key[2]; if (!at.has(k)) at.set(k, at.size); slot[t / 3] = at.get(k); } };
    pick(); while (at.size > 65536) { step *= 2; pick(); }
    const G = Math.ceil(Math.sqrt(at.size)), w = G * 4, d = new Uint8Array(w * w * 4).fill(255); for (const [k, i] of at) for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const p = ((Math.floor(i / G) * 4 + y) * w + (i % G) * 4 + x) * 4; d[p] = k >> 16; d[p + 1] = (k >> 8) & 255; d[p + 2] = k & 255; }
    for (let t = 0; t < n; t++) { const i = slot[Math.floor(t / 3)]; uv[t * 2] = ((i % G) + 0.5) / G; uv[t * 2 + 1] = 1 - (Math.floor(i / G) + 0.5) / G; }
    return { uv, pic: await addPicture(name + "_colours", { w, h: w, d }, true) };
  };
  // a plant (0.21): its leaf and bark picture once for each of 16 shades of its colours, side by side in one picture that also cuts
  // the leaves out. The relief is one picture, repeated under every shade
  const GRID = 4, plant = async (name, o, m, g) => {
    const SK = load("../engine/plantskin.js"), k = SK.skin(o.mesh.skin), C = g.getAttribute("color"), U = g.getAttribute("uv"), n = C.count, enc = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055), tints = shades(C, GRID * GRID), W = Math.min(size * 2, k.w * GRID, r.capabilities.maxTextureSize), step = Math.max(1, Math.round(k.w * GRID / W)), w = k.w / step, h = k.h / step, d = new Uint8Array(w * GRID * h * GRID * 4), uv = new Float32Array(n * 2), base = m.color.toArray();
    const small = (src) => { if (step === 1) return src; const q = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) { let t = 0; for (let b = 0; b < step; b++) for (let a = 0; a < step; a++) t += src[((y * step + b) * k.w + x * step + a) * 4 + c]; q[(y * w + x) * 4 + c] = Math.round(t / step / step); } return q; }, pic = small(k.rgba), rel = small(k.normal);
    tints.list.forEach((t, i) => { const T = [0, 1, 2].map((c) => Uint8Array.from({ length: 256 }, (_, v) => Math.round(255 * Math.min(1, enc(lin1(v / 255) * t[c] * base[c]))))), gx = i % GRID * w, gy = Math.floor(i / GRID) * h; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = (y * w + x) * 4, b = ((h * GRID - 1 - gy - y) * w * GRID + gx + x) * 4; d[b] = T[0][pic[a]]; d[b + 1] = T[1][pic[a + 1]]; d[b + 2] = T[2][pic[a + 2]]; d[b + 3] = pic[a + 3]; } });
    for (let i = 0; i < n; i++) { const t = tints.at[Math.floor(i / 3)]; uv[i * 2] = (t % GRID + (U.getX(i) * (w - 2) + 1) / w) / GRID; uv[i * 2 + 1] = (Math.floor(t / GRID) + (U.getY(i) * (h - 2) + 1) / h) / GRID; }
    const i = await material(name, new THREE.MeshStandardMaterial({ roughness: m.roughness, metalness: m.metalness })), out = sc.materials[i], key = o.mesh.skin + step; out.maps.base = await addPicture(name + "_leaves", { w: w * GRID, h: h * GRID, d }, true); out.cut = m.alphaTest; if (opt.repeat) out.reliefTile = GRID;
    if (!seen.has(key)) {   // FBX programs disagree on what "repeated 4 times" means, so there the picture holds the copies itself, at half the detail
      const c = opt.repeat ? 1 : GRID, z = opt.repeat ? 1 : 2, a = w / z, b = h / z, f = new Uint8Array(a * c * b * c * 4); for (let y = 0; y < b * c; y++) for (let x = 0; x < a * c; x++) { const s = ((b * c - 1 - y) % b * z * w + x % a * z) * 4, q = (y * a * c + x) * 4; f[q] = rel[s]; f[q + 1] = rel[s + 1]; f[q + 2] = rel[s + 2]; f[q + 3] = 255; }
      seen.set(key, await addPicture(o.mesh.skin + "_relief", { w: a * c, h: b * c, d: f }, false)); } out.maps.normal = seen.get(key); return { i, uv };
  };
  // a plant for .glb: its leaf and bark picture as it is, coloured by the corners
  const leaves = async (name, o, m) => {
    const k = load("../engine/plantskin.js").skin(o.mesh.skin), key = o.mesh.skin + " glb"; if (!seen.has(key)) seen.set(key, [await addPicture(o.mesh.skin + "_leaves", { w: k.w, h: k.h, d: upright(k.rgba, k.w, k.h) }, true), await addPicture(o.mesh.skin + "_relief", { w: k.w, h: k.h, d: upright(k.normal, k.w, k.h) }, false)]);
    const i = await material(name, new THREE.MeshStandardMaterial({ color: m.color, roughness: m.roughness, metalness: m.metalness, side: THREE.DoubleSide })), out = sc.materials[i]; [out.maps.base, out.maps.normal] = seen.get(key); out.cut = m.alphaTest; return i;
  };
  const T = new THREE.Vector3(), Q = new THREE.Quaternion(), Z = new THREE.Vector3(), V = new THREE.Vector3();
  // geometry in the node's own space -> size put into the points, place and turn kept apart (what studios call frozen scale)
  const mesh = (name, node, g, uvs, mat, inWorld) => {
    if (G) {   // the size stays on the object, so copies can share one shape
      const c = sc.materials[mat], C = c && c.corner ? g.getAttribute("color") : null, col = C ? new Float32Array(C.count * 3) : null; if (C) for (let i = 0; i < C.count; i++) { col[i * 3] = C.getX(i); col[i * 3 + 1] = C.getY(i); col[i * 3 + 2] = C.getZ(i); }
      node.matrixWorld.decompose(T, Q, Z); const raw = (a) => (a.isInterleavedBufferAttribute || a.array.length !== a.count * 3 ? Float32Array.from({ length: a.count * 3 }, (_, i) => a.getComponent(Math.floor(i / 3), i % 3)) : a.array.slice()), n = g.index ? g.index.count : g.getAttribute("position").count; if (!n) return null;
      const m = { name, t: inWorld ? [0, 0, 0] : T.toArray(), q: inWorld ? [0, 0, 0, 1] : Q.toArray(), s: inWorld ? [1, 1, 1] : Z.toArray(), points: raw(g.getAttribute("position")), normals: raw(g.getAttribute("normal")), uvs, colors: col, index: g.index ? g.index.array : null, mat };
      if (inWorld) { const inv = Q.clone().invert(), z = Z.clone(), P = m.points, N = m.normals; m.t = T.toArray(); m.q = Q.toArray(); m.s = z.toArray(); for (let i = 0; i < P.length; i += 3) { V.fromArray(P, i).sub(T).applyQuaternion(inv).divide(z).toArray(P, i); V.fromArray(N, i).applyQuaternion(inv).multiply(z).normalize().toArray(N, i); } }
      sc.meshes.push(m); return m;
    }
    node.matrixWorld.decompose(T, Q, Z); const inv = Q.clone().invert(), P = g.getAttribute("position"), N = g.getAttribute("normal"), p = new Float32Array(P.count * 3), nn = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) { V.fromBufferAttribute(P, i); if (inWorld) V.sub(T).applyQuaternion(inv); else V.multiply(Z); V.toArray(p, i * 3); V.fromBufferAttribute(N, i); if (inWorld) V.applyQuaternion(inv); else V.divide(Z); V.normalize().toArray(nn, i * 3); }
    const w = X.weld(p, nn, uvs, g.index ? g.index.array : null); if (w.index.length) sc.meshes.push(Object.assign({ name, t: T.toArray(), q: Q.toArray(), mat }, w)); return w.index.length ? sc.meshes[sc.meshes.length - 1] : null;
  };
  const uvOf = (g, map) => { const U = g.getAttribute("uv"); if (!U) return null; const a = new Float32Array(U.count * 2), rx = map ? map.repeat.x : 1, ry = map ? map.repeat.y : 1; for (let i = 0; i < U.count; i++) { a[i * 2] = U.getX(i) * rx; a[i * 2 + 1] = U.getY(i) * ry; } return a; };
  const made = new Map();
  // settled snow: painted into mountains and the ground, a thin shape of its own on everything else. A game draws it with the app's own shader
  const lie = G && opt.game ? 0 : lying(data), used = new Set([...names.values(), "Ground", "Water", "Sun", "Sky", "Camera"]), covers = []; let white = null;
  const plainSnow = async () => (white == null ? (white = await material("Snow", new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...WHITE), roughness: ROUGH }))) : white);
  // on a character with bones the snow is cut from how it stands at the start, only where it faces up in all of its moves, and tied to the same bones
  const dusting = async (name, x, o, rig, who) => {
    const F = o.mesh.f, n = F.length, M = new THREE.Matrix4().compose(new THREE.Vector3(...x.t), new THREE.Quaternion(...x.q), new THREE.Vector3(...x.s)), S = who.strips, g = new THREE.BufferGeometry(), P = new Float32Array(n * 3), N = new Float32Array(n * 3), low = new Float32Array(n).fill(1), NM = new THREE.Matrix3().getNormalMatrix(M).elements, moment = (st, t, keep) => { const r = rig.poseAt(st, t); if (keep) for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { P[i * 3 + k] = r.positions[F[i] * 3 + k]; N[i * 3 + k] = r.normals[F[i] * 3 + k]; } for (let i = 0; i < n; i++) { const v = F[i] * 3, a = r.normals[v], b = r.normals[v + 1], c = r.normals[v + 2]; low[i] = Math.min(low[i], (NM[1] * a + NM[4] * b + NM[7] * c) / (Math.hypot(NM[0] * a + NM[3] * b + NM[6] * c, NM[1] * a + NM[4] * b + NM[7] * c, NM[2] * a + NM[5] * b + NM[8] * c) || 1)); } };
    moment(S, 0, true); if (film && S.length) for (let i = 1; i <= 12; i++) moment(S, film.dur * i / 12);
    if (who.hero || who.foe) for (const id of rig.creature ? ["creature:idle", "creature:walk", "creature:run", ...load("../engine/game.js").beastMoves(who.foe ? "Enemy" : "Player", load("../engine/game.js").settings(data0.game).set).map((q) => "creature:" + q[1][0])] : bagOf(who, data0).map((q) => q[1])) { const q = (rig.creature ? load("../engine/creature.js").movesFor(rig.rig) : load("../engine/charmotion.js").allMoves()).find((m) => m.id === id); if (q) for (let i = 0; i < 6; i++) moment([{ clip: id, start: 0, length: q.length + 1, from: 0, speed: 1, blend: 0 }], q.length * i / 6); }
    g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.BufferAttribute(N, 3)); const snow = snowShape({ geometry: g, matrixWorld: M, userData: {} }, lie, { least: low, track: true }); if (!snow) return null;
    const { mats, J, K, map, skin } = rig.skinAt(S, 0), A = snow.getAttribute("position").array, D = snow.getAttribute("normal").array, share = snow.getAttribute("share").array, from = snow.getAttribute("from").array, c = from.length, joints = new Uint16Array(c * 4), weights = new Float32Array(c * 4), back = M.clone().invert(), B = new THREE.Matrix4(), p = new THREE.Vector3(), d = new THREE.Vector3(), sum = new Map();
    for (let i = 0; i < c; i++) {   // the shares of its triangle's corners, the four largest; then back to where the skin was tied to the bones
      sum.clear(); for (let j = 0; j < 3; j++) { const v = F[from[i] * 3 + j], at = (map ? map[v] : v) * 4; for (let e = 0; e < 4; e++) { const w = K[at + e] * share[i * 3 + j]; if (w > 0) sum.set(J[at + e], (sum.get(J[at + e]) || 0) + w); } }
      const top = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4), all = top.reduce((s, q) => s + q[1], 0) || 1, E = B.elements.fill(0); top.forEach(([j, w], e) => { joints[i * 4 + e] = j; weights[i * 4 + e] = w / all; for (let k = 0; k < 16; k++) E[k] += mats[j][k] * w / all; });
      d.fromArray(D, i * 3).add(p.fromArray(A, i * 3)).applyMatrix4(back); p.applyMatrix4(back); if (rig.half) for (const q of [p, d]) { q.multiplyScalar(rig.half); q.x += rig.centre[0]; q.y += rig.centre[1]; q.z += rig.centre[2]; }
      B.invert(); p.applyMatrix4(B); d.applyMatrix4(B).sub(p).normalize(); p.toArray(A, i * 3); d.toArray(D, i * 3);
    }
    g.dispose(); snow.dispose(); return { name: X.unique(name + "_snow", used), points: A, normals: D, uvs: null, index: null, mat: await plainSnow(), skin: { joints, weights }, of: skin };
  };
  const cover = async (name, n, res, o) => {
    const m = n.material; if (m.defines && "WB_BARE" in m.defines) return; if (res.skin) { const c = herd.get(o.id); res.wear = await dusting(name, res, o, c.c, c); return; } const cut = m.alphaTest > 0 && !!(o.mesh && o.mesh.skin), g = snowShape(n, lie, { cut, flip: !!(n.userData.sim && n.material.side === THREE.DoubleSide) }); if (!g) return; let i = white;
    if (cut) { const key = o.mesh.skin + " snow"; if (!seen.has(key)) { const k = load("../engine/plantskin.js").skin(o.mesh.skin), d = upright(k.rgba, k.w, k.h), c = WHITE.map((v) => Math.round(255 * (1.055 * Math.pow(v, 1 / 2.4) - 0.055))); for (let p = 0; p < d.length; p += 4) d.set(c, p); const at = await material("Snow_" + o.mesh.skin, new THREE.MeshStandardMaterial({ roughness: ROUGH, side: THREE.DoubleSide })), out = sc.materials[at]; out.maps.base = await addPicture(o.mesh.skin + "_snow", { w: k.w, h: k.h, d }, true); out.cut = m.alphaTest; seen.set(key, at); } i = seen.get(key); }
    else i = await plainSnow();
    const s = mesh(X.unique(name + "_snow", used), n, g, cut ? g.getAttribute("uv").array : null, i, true); g.dispose(); if (!s) return; if (G) s.extras = { role: "Walk through" }; covers.push([res, s]);
  };
  // the ground: white all over, or patches in a picture that repeats every 40 m
  const snowyGround = async () => {
    const g = world.ground.geometry, was = world.ground.material, m = was.clone(); trash.push(m); m.roughness += (ROUGH - m.roughness) * Math.min(1, lie * 1.4);
    if (closed(lie)) { m.map = m.normalMap = null; m.color.setRGB(...WHITE); return mesh("Ground", world.ground, g, null, await material("Ground", m)); }
    const p = pixels(r, was.map, "colour", size), tint = was.color.toArray(), enc = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055), T = tint.map((k) => Uint8Array.from({ length: 256 }, (_, i) => Math.round(255 * enc(lin1(i / 255) * k)))); for (let i = 0; i < p.d.length; i += 4) for (let c = 0; c < 3; c++) p.d[i + c] = T[c][p.d[i + c]];
    m.map = null; m.color.setRGB(1, 1, 1); const i = await material("Ground", m), out = sc.materials[i], rep = { repeat: { x: 40, y: 40 } }; out.maps.base = await addPicture("Ground_base", snowGround(lie, p, Math.round(was.map.repeat.x / 40), Math.min(2048, size)), true); if (out.maps.normal != null) out.reliefTile = m.normalMap.repeat.x / 40;
    return mesh("Ground", world.ground, g, uvOf(g, rep), i);
  };
  try {
    say("Preparing the scene..."); await breathe(); world.sync(data, r); world.scene.updateMatrixWorld(true);
    let k = 0; for (const o of data.objs) {
      if (hooks.stop && hooks.stop()) return null; const rec = world.nodes.get(o), n = rec && rec.node, name = names.get(o); if (!n || (G && !n.visible)) continue; say(name + " (" + ++k + " / " + data.objs.length + ")"); await breathe();
      if (o.type === "light") {
        if (!opt.lights) continue; const u = n.userData, pl = u.pl; if (!pl || !(pl.intensity > 0)) continue;
        const l = { name, kind: u.kind, t: n.position.toArray(), q: [0, 0, 0, 1], color: pl.color.toArray(), power: pl.intensity, percent: o.pow == null ? 100 : o.pow, radius: u.kind === "Spot" ? Math.max(0.01, o.s || 0.25) * 0.5 : Math.max(0.02, o.s || 0.25), shadow: o.shadow !== false };
        if (u.kind !== "Bulb") l.q = aim(o); if (u.kind === "Spot") { l.angle = 2 * pl.angle / D2R; l.soft = pl.penumbra; } if (u.kind === "Area") { if (G) { l.angle = 2 * pl.angle / D2R; l.soft = pl.penumbra; } l.w = Math.max(0.05, o.lw || 2); l.h = Math.max(0.05, o.lh || 2); }
        l.range = pl.distance; if (G) l.extras = sparks(o); sc.lights.push(l); made.set(o.id, l); continue;
      }
      const who = folk.get(o); if (who) { n.matrixWorld.decompose(T, Q, Z); Object.assign(who, { name, t: T.toArray(), q: Q.toArray(), s: Z.toArray(), extras: Object.assign(GAME.extras(o), sparks(o)) }); made.set(o.id, who); if (lie > 0) who.wear = await dusting(name, who, o, who.rig, who); continue; }
      const m = n.material, g = n.geometry, L = plainPicture(n), colours = m.vertexColors && !!g.getAttribute("color"); let res;
      if (G && !isTerrain(n) && !L && !layersOf(n).length && !m.bumpMap) {   // glTF knows colours on the corners, so nothing has to be drawn into a picture
        let i; if (m.alphaTest > 0 && o.mesh && o.mesh.skin) i = await leaves(name, o, m); else i = await material(name, m); sc.materials[i].corner = colours; res = mesh(name, n, g, uvOf(g, m.map), i); }
      else if (m.alphaTest > 0 && m.normalMap && o.mesh && o.mesh.skin && colours) { const p = await plant(name, o, m, g); res = mesh(name, n, g, p.uv, p.i); }
      else if (isTerrain(n)) {
        if (opt.looks) { const b = bakeTerrain(r, n, data, size, THREE.HalfFloatType, lie); trash.push(b.rt, b.mesh.material); res = mesh(name, n, b.mesh.geometry, uvOf(b.mesh.geometry), await material(name, b.mesh.material, "terrain")); }
        else res = mesh(name, n, g, null, await material(name, new THREE.MeshStandardMaterial({ color: 0x8a8178, roughness: 0.95 })));
      } else if (L) { const q = pictureMesh(n, L); trash.push(q.geometry, q.material); res = mesh(name, n, q.geometry, uvOf(q.geometry), await material(name, q.material)); }
      else if (opt.looks && (layersOf(n).length || m.bumpMap || (m.map && colours))) { const b = bake(r, n, size, THREE.HalfFloatType); trash.push(b.rt, b.mesh.geometry, b.mesh.material); res = mesh(name, n, b.mesh.geometry, uvOf(b.mesh.geometry), await material(name, b.mesh.material, "layers"), true); }
      else if (colours && !m.map) { const p = await palette(name, g), i = await material(name, m); sc.materials[i].maps.base = p.pic; res = mesh(name, n, g, p.uv, i); }
      else res = mesh(name, n, g, uvOf(g, m.map), await material(name, m));
      if (res) { if (G) { res.extras = Object.assign(GAME.extras(o), sparks(o)); if (herd.has(o.id)) dress(res, herd.get(o.id), o); } made.set(o.id, res); sc.ids[res.name] = o.id; if (lie > 0 && !(isTerrain(n) && opt.looks)) await cover(name, n, res, o); }
    }
    // footprints in the snow: in a film each one is a shape of its own that is there from the moment the foot comes down
    const marks = []; if (lying(data) > 0) for (const o of data0.objs) {
      const L = trodSnow(world, data, o, data0.motion).filter((p) => film || p.t <= (filmTime(data0) || 0)); if (!L.length) continue; const at = new THREE.Object3D(), each = Math.ceil(L.length / 240), name = (names.get(data.objs.find((q) => q.id === o.id)) || o.name || "Character") + "_step";
      for (let i = 0; i < L.length; i += each) for (const p of L.slice(i, i + each)) { at.position.set(p.x, p.y, p.z); at.updateMatrixWorld(); const s = mesh(X.unique(name, used), at, p.g, null, await plainSnow(), true); p.g.dispose(); if (!s) continue; if (G) s.extras = { role: "Walk through" }; marks.push([s, L[i].t]); }
    }
    if (opt.ground && world.ground.visible && lie > 0) await snowyGround(); else if (opt.ground && world.ground.visible) mesh("Ground", world.ground, world.ground.geometry, uvOf(world.ground.geometry, world.ground.material.map), await material("Ground", world.ground.material));
    if (opt.ground && world.water.visible) mesh("Water", world.water, world.waterGeo, null, await material("Water", world.waterMat));
    if (opt.lights && world.sun.intensity > 0) { const d = world.sun.target.position.clone().sub(world.sun.position).normalize(); sc.lights.push({ name: "Sun", kind: "Sun", t: [0, 0, 0], q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), d, Math.abs(d.y) > 0.999 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0))).toArray(), color: world.sun.color.toArray(), power: world.sun.intensity, percent: 100 * world.sun.intensity / Math.PI, angle: 0.53 * (data.sunSoft == null ? 1 : data.sunSoft), shadow: true }); }
    if (G) {
      for (const m of sc.meshes) if (m.name === "Ground" || m.name === "Water") if (!Object.values(sc.ids).length || !sc.ids[m.name]) m.extras = { role: m.name };
      const f = world.scene.fog, h = world.hemi, e = sc.env = { version: 1, name: sc.name, look: data.camLook || "Natural", exposure: LENS.exposure(data), fog: f ? { color: f.color.toArray(), density: f.density } : null, ambient: { sky: h.color.toArray(), ground: h.groundColor.toArray(), power: h.intensity }, water: data.water ? { level: data.waterLvl || 0, ripple: data.ripple == null ? 1 : data.ripple } : null, game: GAME.settings(data0.game) }; if (opt.game && lying(data) > 0) e.snowOn = lying(data);
      if (data.objs.some((o) => sparks(o))) { const WX = load("../engine/weather.js"); e.air = { water: !!data.water, waterLvl: data.waterLvl || 0, ground: !!data.ground, air: { wind: WX.wind(data), light: WX.light(data) }, objs: data.objs.filter((o) => o.type === "light" && !o.hide).map((o) => ({ type: "light", x: o.x, y: o.y, z: o.z, pow: o.pow, range: o.range, col: o.col })) }; }   // what the particles need to know
      if (opt.sky) { say("Sky..."); await breathe(); const p = skyPlain(r, world, 2048), at = await addPicture("sky", p, true); e.sky = { picture: at, power: p.power, layout: "equirectangular" }; }
    } else if (opt.sky) { say("Sky..."); await breathe(); sc.pictures.push({ name: X.unique("sky", picNames, true) + ".exr", bytes: skyPicture(r, world, 2048), srgb: false }); sc.sky = { picture: sc.pictures.length - 1, power: (data.ambPow == null ? 100 : data.ambPow) / 100 }; }
    const shot = (scene, c) => { const pc = new THREE.PerspectiveCamera(); placeCamera(pc, c, opt.aspect); const filmH = 2 * LENS.fovToMM(c.fov, scene.camSensor) * Math.tan(c.fov * D2R / 2), mini = Math.max(0.1, scene.camMini || 1); return { name: "Camera", t: pc.position.toArray(), q: pc.quaternion.toArray(), mm: LENS.fovToMM(c.fov, scene.camSensor), filmH, filmW: filmH * opt.aspect, near: pc.near, far: pc.far, fStop: scene.camDof ? Math.max(0.5, scene.camF || 2.8) / mini : 0, focus: LENS.focusDist(scene, c) }; };
    if (opt.camera) sc.camera = shot(data, cam);
    if (film) { say("Motion..."); await breathe(); animate(sc, data0, film, made, shot); for (const [res, s] of covers) if (res.anim) s.anim = res.anim; for (const [s, t] of marks) if (t > 0) s.anim = { s: Float64Array.from({ length: sc.frames * 3 }, (_, i) => (Math.floor(i / 3) / sc.fps + 1e-6 >= t ? 1 : 0.001)) }; }
    if (folk.size || herd.size || (opt.game && opt.hero)) perform(sc, data0, film, folk, opt, herd);
    return sc;
  } finally { trash.forEach((t) => t.dispose()); world.dispose(); r.dispose(); r.forceContextLoss(); }
}
// ---- .glb: characters keep their bones when they have moves to play or are the one you play. The others go in as ordinary models
// what those in a game can do: engine/game.js has the lists. "fights" = there is somebody to be hurt by
const fighting = (data) => data.objs.some((o) => o.type !== "light" && load("../engine/game.js").role(o) === "Enemy");
const bagOf = (who, data) => { const GAME = load("../engine/game.js"); return GAME.movesOf(who.foe ? "Enemy" : "Player", GAME.settings(data.game).set, who.foe ? GAME.foe(who.o).arms : "", fighting(data)); };
function cast(data0, data, opt) {
  const out = new Map(), CM = load("../engine/charmotion.js"), GAME = load("../engine/game.js"); let hero = null;
  data.objs.forEach((o) => {
    const role = o.type === "light" ? "" : GAME.role(o), strips = data0.motion && opt.motion ? MO.strips(data0.motion, o.id) : [], me = role === "Player" && !hero, foe = role === "Enemy"; if (me) hero = o; if (o.type !== "mesh" || !o.rig || (o.sim && o.sim.on !== false) || !(me || foe || strips.length)) return;
    let c = null; try { c = CM.loadCharacter(o.rig.glb); } catch (e) { return; } if (!c.humanoid || c.count * 3 !== o.mesh.v.length) return; const rest = c.poseAt([], 0).positions; for (let i = 0; i < rest.length; i++) if (Math.abs(rest[i] - o.mesh.v[i]) > 1e-3) return;   // sculpted since: its own shape matters more than its bones
    out.set(o, { glb: o.rig.glb, centre: c.centre, half: c.half, rig: c, strips, o, hero: me, foe });
  });
  return out;
}
function perform(sc, data0, film, folk, opt, herd) {
  const B = load("../engine/glb.js"); sc.characters = []; sc.clips = [];
  for (const c of folk.values()) { if (!c.t) continue; sc.characters.push(c); if (c.hero || c.foe) moves(sc, c, B, bagOf(c, data0)); else if (film) act(sc, c, c.rig, c.strips, c.o, B); }
  for (const c of herd.values()) { const m = c.mesh; if (!m || !m.skin) continue; if (c.hero || c.foe) prowl(sc, c, B, data0); else if (film && c.strips.length) act(sc, m, c.rig, c.strips, c.o, B); }
  if (opt.game && opt.hero && ![...folk.values()].some((c) => c.hero) && !data0.objs.some((o) => o.type !== "light" && load("../engine/game.js").role(o) === "Player")) {   // nobody chosen: the sample character
    const c = load("../engine/charmotion.js").loadCharacter(opt.hero), who = { name: "Player", t: [0, 0.9, 0], q: [0, 0, 0, 1], s: [0.9, 0.9, 0.9], glb: opt.hero, centre: c.centre, half: c.half, rig: c, extras: { role: "Player", extra: true } }; sc.characters.push(who); moves(sc, who, B, bagOf(who, data0));
  }
}
function act(sc, x, rig, strips, o, B) {   // the moves on the timeline as bone keys. A walk carries its character forward
  x.clip = B.bake(rig, strips, (sc.frames - 1) / sc.fps, sc.fps); const { travel, side } = x.clip; if (o.stay || !(travel.some((v) => Math.abs(v) > 1e-6) || side.some((v) => Math.abs(v) > 1e-6))) return;
  const a = x.anim = x.anim || {}, n = sc.frames, was = a.t, V = new THREE.Vector3(), Q = new THREE.Quaternion(), t = new Float64Array(n * 3);
  for (let f = 0; f < n; f++) { if (a.q) Q.fromArray(a.q, f * 4); else Q.fromArray(x.q); V.set(side[f] * x.s[0] * (a.s ? a.s[f * 3] : 1), 0, travel[f] * x.s[2] * (a.s ? a.s[f * 3 + 2] : 1)).applyQuaternion(Q); for (let k = 0; k < 3; k++) t[f * 3 + k] = (was ? was[f * 3 + k] : x.t[k]) + V.getComponent(k); } a.t = t;
}
// each move as a clip of its own. extras: speed = how fast it goes forward by itself, hit = when a blow lands (seconds). Where the body runs
// ahead of an even speed (a roll) or leaves the ground (a jump), drift and lift say by how much, so a game can move it instead
function moves(sc, c, B, list) {
  const all = load("../engine/charmotion.js").allMoves(), role = (r) => { const j = ((c.rig.target || {}).joints || []).find((q) => q.role === r); return j ? j.name : null; }, hand = role("rightHand") || role("rightLowerArm");
  for (const [name, id, hit] of list) {
    const m = all.find((q) => q.id === id); if (!m) continue; const strip = [{ clip: id, start: 0, length: m.length + 1, from: 0, speed: 1, blend: 0 }], k = B.bake(c.rig, strip, m.length, 30), x = { move: name, speed: m.speed * c.rig.scale / c.half }; if (hit) x.hit = +(m.length * hit).toFixed(3); if (name === "sword" && hand) x.hand = hand;
    if (name === "roll" || name === "jump") { const at = (t) => c.rig.bonesAt(strip, t).bones, low = (b) => Math.min(...b.map((q) => q.m[13])), root = (b) => (b.find((q) => !q.parent) || b[0]).m, a = at(0), n = 24, row = Array.from({ length: n + 1 }, (_, i) => { const b = at(m.length * i / n); return +((name === "roll" ? root(b)[14] - root(a)[14] : Math.max(0, low(b) - low(a))) / c.half).toFixed(4); }); x[name === "roll" ? "drift" : "lift"] = row; }
    sc.clips.push({ name: (c.foe ? c.name : "Player") + " " + name, character: c, times: k.times, bones: k.bones, extras: x });
  }
}

// ---- .glb: creatures (0.24). Their bones were made here, so there is no file to put in: the skin and bones are written from the rig
function beasts(data0, data, opt) {
  const out = new Map(), GAME = load("../engine/game.js"), CR = load("../engine/creature.js"); let hero = null;
  data.objs.forEach((o) => {
    const me = o.type !== "light" && !hero && GAME.role(o) === "Player", foe = o.type !== "light" && GAME.role(o) === "Enemy", strips = data0.motion && opt.motion ? MO.strips(data0.motion, o.id) : []; if (me) hero = o; if (o.type !== "mesh" || !o.rig || !o.rig.creature || (o.sim && o.sim.on !== false) || !(me || foe || strips.length || (sparks(o) && o.emit.from === "Limb"))) return;
    let c = null; try { c = CR.creatureOf(o.mesh, o.rig.creature); } catch (e) { return; } const Q = new THREE.Quaternion(), P = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    const bonesAt = (S, t) => { const r = c.bonesAt(S, t), M = r.lines.map((l) => new THREE.Matrix4().compose(P.fromArray(l.a), Q.fromArray(l.turn), one).elements); return { travel: r.travel, bones: c.bones.map((b, k) => ({ node: k, m: M[k], parent: b.up < 0 ? null : M[b.up] })) }; };
    out.set(o.id, { c, o, strips, hero: me, foe, rig: { half: 1, bonesAt } });
  });
  return out;
}
function dress(m, who, o) {
  const { c } = who, F = o.mesh.f, n = F.length, sub = (a, b) => a.map((v, i) => v - b[i]); if (m.index || m.points.length !== n * 3) return;   // its corners were rearranged: it goes in as an ordinary model
  const joints = new Uint16Array(n * 4), weights = new Float32Array(n * 4), { J, K } = c.weights; for (let i = 0; i < n; i++) { const g = c.map[F[i]] * 4; for (let e = 0; e < 4; e++) { joints[i * 4 + e] = J[g + e]; weights[i * 4 + e] = K[g + e]; } }
  m.skin = { joints, weights, mounts: [], bones: c.bones.map((b) => ({ name: m.name + " " + (b.limb < 0 ? "spine" : c.rig.limbs[b.limb].role + " " + (b.limb + 1)) + " bone " + (b.j + 1), up: b.up, t: b.up < 0 ? Array.from(b.a) : sub(b.a, c.bones[b.up].a) })) };
  const e = m.extras.emit, q = e && e.from === "Limb" ? load("../engine/creature.js").limbAt(c, [], 0, e.limb) : null; if (q) { const L = c.rig.limbs[e.limb], l = c.limbs[L.role === "jaw" && L.on != null ? L.on : e.limb], k = l.first + l.n - 1; m.skin.mounts.push({ name: m.name + " " + e.kind, bone: k, t: sub(q.at, c.bones[k].a), q: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...q.dir).normalize()).toArray(), extras: { emitter: true } }); }
  m.extras.creature = true; who.mesh = m;
}
function prowl(sc, who, B, data0) {   // a creature you play or fight: its own ways to stand, walk and run, and its blows
  const m = who.mesh, can = new Map(load("../engine/creature.js").movesFor(who.c.rig).map((q) => [q.id.slice(9), q])), side = who.c.rig.side, fade = 0.4;
  for (const [name, list] of [["idle", ["idle"]], ["walk", side ? ["sidle", "walk", "slither"] : ["walk", "slither"]], ["run", side ? ["scuttle", "run"] : ["run"]]]) {
    const id = list.find((k) => can.has(k)); if (!id) continue; const L = can.get(id).length, long = B.bake(who.rig, [{ clip: "creature:" + id, start: 0, length: L + fade + 1, from: 0, speed: 1, blend: 0 }], L + Math.min(fade, L * 0.4), 30), n = Math.round(L * 30), x = long.side[n], z = long.travel[n], k = B.round(long, n / 30);
    if (name === "walk") m.extras.face = Math.atan2(x, z); sc.clips.push({ name: (who.foe ? m.name : "Player") + " " + name, character: m, times: k.times, bones: k.bones, extras: { move: name, speed: Math.hypot(x, z) / (n / 30) } });
  }
  const GAME = load("../engine/game.js"); for (const [name, list, hit] of GAME.beastMoves(who.foe ? "Enemy" : "Player", GAME.settings(data0.game).set)) {
    const id = list.find((k) => can.has(k)); if (!id) continue; const L = can.get(id).length, k = B.bake(who.rig, [{ clip: "creature:" + id, start: 0, length: L + 1, from: 0, speed: 1, blend: 0 }], L, 30); sc.clips.push({ name: (who.foe ? m.name : "Player") + " " + name, character: m, times: k.times, bones: k.bones, extras: Object.assign({ move: name, speed: 0 }, hit ? { hit } : {}) });
  }
}
// ---- .glb: what comes off a thing, for the game: engine/particles.js runs there too. null = nothing
function sparks(o) { const e = o.emit && o.emit.on !== false ? load("../engine/particles.js").clean(o.emit) : null; if (!e) return null; if (e.from === "Surface" && (o.type !== "mesh" || !o.mesh || o.mesh.bad)) e.from = "Middle"; return { emit: e }; }

// a lamp's turn: it shines along its own -Z
function aim(o) { const d = new THREE.Vector3(...LENS.lightDir(o)), up = Math.abs(d.y) > 0.999 ? new THREE.Vector3(Math.sin((o.ry || 0) * D2R), 0, Math.cos((o.ry || 0) * D2R)) : new THREE.Vector3(0, 1, 0); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), d, up)).toArray(); }
// every frame of the film as place, turn and size, so keyframes, baked physics and camera moves all come across the same way
function animate(sc, data0, film, made, shot) {
  const n = MO.frames(film) + 1, rec = new Map(), track = () => ({ t: new Float64Array(n * 3), q: new Float64Array(n * 4), s: new Float64Array(n * 3).fill(1) }); let first = null; const size = (o) => (o.type === "terrain" ? [o.s, o.h, o.s] : [o.s * (o.sx || 1), o.s * (o.sy || 1), o.s * (o.sz || 1)]), cam = sc.camera ? Object.assign(track(), { mm: new Float64Array(n), focus: new Float64Array(n) }) : null;
  for (let f = 0; f < n; f++) {
    const at = f / film.fps, p = MO.sceneAt(data0, at); if (!first) first = new Map(p.objs.map((o) => [o.id, size(o)]));
    for (const o of p.objs) { const x = made.get(o.id); if (!x) continue; let a = rec.get(x); if (!a) rec.set(x, a = track()); a.t.set([o.x, o.y, o.z], f * 3); a.q.set(o.type === "light" ? (x.kind === "Bulb" ? [0, 0, 0, 1] : aim(o)) : o.type === "terrain" ? [0, Math.sin((o.ry || 0) * D2R / 2), 0, Math.cos((o.ry || 0) * D2R / 2)] : MO.degQuat(o), f * 4); if (o.type !== "light") { const s = size(o), b = first.get(o.id); a.s.set(s.map((v, i) => (b[i] ? v / b[i] : 1)), f * 3); } }
    if (cam) { const c = shot(p, MO.cameraAt(p, at)); cam.t.set(c.t, f * 3); cam.q.set(c.q, f * 4); cam.mm[f] = c.mm; cam.focus[f] = c.focus; }
  }
  if (cam) rec.set(sc.camera, cam); sc.fps = film.fps; sc.frames = n;
  const still = (A, w) => { for (let i = w; i < A.length; i++) if (Math.abs(A[i] - A[i % w]) > 1e-6) return false; return true; };
  for (const [x, a] of rec) { const anim = {}; for (let f = 1; f < n; f++) { let d = 0; for (let c = 0; c < 4; c++) d += a.q[f * 4 + c] * a.q[f * 4 - 4 + c]; if (d < 0) for (let c = 0; c < 4; c++) a.q[f * 4 + c] *= -1; } for (const [k, w] of [["t", 3], ["q", 4], ["s", 3], ["mm", 1], ["focus", 1]]) if (a[k] && !still(a[k], w)) anim[k] = a[k]; if (Object.keys(anim).length) x.anim = anim; }
}
