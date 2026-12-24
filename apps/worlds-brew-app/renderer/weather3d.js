// Pixel Scape: rain and snow in the live view and the GPU engine, the same drops engine/weather.js paints over Cinema and ray traced pictures.
// Every drop is a small upright strip worked out on the graphics card from its five fixed numbers and the time, so nothing is sent each frame.
import * as THREE from "three";
import { worldHooks } from "./view3d.js";

const WX = window.require("../engine/weather.js");
const VERT = `attribute vec4 seed; attribute float seed2; uniform vec2 box, view; uniform vec3 wind; uniform float time, fall, shutter, sway, wide, near, focus, snow, strength; varying float vA, vRad; varying vec2 vP; varying float vLen;
vec3 at(float q){ float own = 0.75 + 0.5 * seed.w, ph = seed2 * 6.283; vec3 p = vec3(seed.x * box.x + wind.x * own * q, seed.y * box.y - fall * own * q, seed.z * box.x + wind.z * own * q);
  if (snow > 0.5) p += vec3(sin(q * 1.3 + ph), sin(q * 1.7 + ph * 3.0) * 0.3, cos(q * 1.1 + ph * 2.0)) * sway; return p; }
void main(){
  vec3 size = vec3(box.x, box.y, box.x), a = at(time), b = at(time - shutter), lo = cameraPosition - size * 0.5, move = -floor((a - lo) / size) * size; a += move; b += move;
  vec3 e = abs(a - cameraPosition) / (size * 0.5); float edge = 1.0 - clamp((max(e.x, max(e.y, e.z)) - 0.8) / 0.2, 0.0, 1.0);
  vec4 va = viewMatrix * vec4(a, 1.0), vb = viewMatrix * vec4(b, 1.0); gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; vP = vec2(0.0); vRad = 1.0; vLen = 0.0;
  if (-va.z < near || -vb.z < near || edge <= 0.0) return;
  vec4 ca = projectionMatrix * va, cb = projectionMatrix * vb; vec2 pa = ca.xy / ca.w * view * 0.5, pb = cb.xy / cb.w * view * 0.5, d = pb - pa; float len = length(d); vec2 dir = len > 0.001 ? d / len : vec2(0.0, 1.0);
  float r = wide / ca.w * projectionMatrix[1][1] * view.y * 0.25, blur = max(0.0, focus - ca.w) / focus * view.y * 0.004, rad = max(0.5, r + blur), pad = rad + 1.0;   // near drops are out of focus: larger and fainter
  vec2 q = vec2(position.x * pad, mix(-pad, len + pad, position.y)); vP = q; vRad = rad; vLen = len;
  vA = edge * min(1.0, r * 2.0) * pow(r / max(r, r + blur), 1.3) * strength;
  vec4 c = position.y < 0.5 ? ca : cb; gl_Position = vec4((pa + dir * q.y + vec2(-dir.y, dir.x) * q.x) / (view * 0.5) * c.w, c.z, c.w); }`;
const FRAG = `uniform vec3 lit; varying float vA, vRad, vLen; varying vec2 vP;
void main(){ float soft = max(1.0, vRad * 0.8), d = length(vec2(vP.x, vP.y - clamp(vP.y, 0.0, vLen))), a = vA * clamp((vRad + soft * 0.5 - d) / soft, 0.0, 1.0); if (a < 0.004) discard;
  gl_FragColor = vec4(lit, a);
  #include <colorspace_fragment>
}`;

const quads = new Map();   // one geometry for each kind and layer, shared by every World
function quad(kind, li) {
  const key = kind + li; if (quads.has(key)) return quads.get(key);
  const g = new THREE.InstancedBufferGeometry(), s = new THREE.InstancedInterleavedBuffer(WX.seeds(kind, li), 5);
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute("seed", new THREE.InterleavedBufferAttribute(s, 4, 0)); g.setAttribute("seed2", new THREE.InterleavedBufferAttribute(s, 1, 4)); quads.set(key, g); return g;
}
const at = new THREE.Vector4();
function layer(kind, li) {
  const L = WX.LAYERS[kind][li], D = WX.REACH, u = (value) => ({ value });
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false,
    uniforms: { box: u(new THREE.Vector2(L.size[0] * D, L.size[1] * D)), view: u(new THREE.Vector2(1, 1)), wind: u(new THREE.Vector3()), time: u(0), fall: u(WX.FALL[kind] * D), shutter: u(WX.SHUTTER[kind]), sway: u(D * 0.014), wide: u(WX.WIDTH[kind] * D), near: u(WX.NEAR * D), focus: u(D * 0.12), snow: u(kind === "snow" ? 1 : 0), strength: u(kind === "rain" ? 0.45 : 0.95), lit: u(new THREE.Color()) } });
  // the geometry is shared, so how many drops it draws is set just before drawing
  const m = new THREE.Mesh(quad(kind, li), mat); m.frustumCulled = false; m.renderOrder = 20; m.raycast = () => {}; m.userData.weather = true;
  m.onBeforeRender = (r) => { r.getCurrentViewport(at); mat.uniforms.view.value.set(at.z, at.w); mat.uniforms.time.value = m.userData.world.waveT || 0; mat.uniformsNeedUpdate = true; m.geometry.instanceCount = m.userData.n; };
  return m;
}
function sync(world, sc) {
  const on = !world.noWeather && WX.active(sc); if (!on && !world.weather) return;
  if (!world.weather) {
    world.weather = []; for (const kind of ["rain", "snow"]) WX.LAYERS[kind].forEach((L, li) => { const m = layer(kind, li); m.userData.kindOf = kind; m.userData.world = world; world.weather.push(m); world.scene.add(m); });
    const was = world.dispose; world.dispose = function () { this.weather.forEach((m) => { this.scene.remove(m); m.material.dispose(); }); this.weather = null; world.dispose = was; was.call(this); };
  }
  const w = WX.wind(sc), c = WX.light(sc); let i = 0;
  for (const kind of ["rain", "snow"]) for (const L of WX.LAYERS[kind]) { const m = world.weather[i++], U = m.material.uniforms, k = WX.amount(sc, kind); m.visible = on && k > 0; m.userData.n = Math.round(L.n * k); U.wind.value.set(w.x, 0, w.z).multiplyScalar(w.push * WX.REACH * (kind === "rain" ? 0.3 : 0.12)); U.lit.value.setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace); }
}
worldHooks.sync.push(sync);
// the renderers that can't draw the drops themselves get them painted over the finished picture
export const overWeather = (res, data, cam, t) => { WX.paint(res.rgba, res.w, res.h, data, cam, t || 0, res.depth); };
worldHooks.picture.push(overWeather);
