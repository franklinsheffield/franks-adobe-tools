// Pixel Scape particle effects in the live view and the GPU engine: the particles engine/particles.js works out, one small square each.
import * as THREE from "three";
import { worldHooks } from "./view3d.js";

const PT = window.require("../engine/particles.js"), LOOKS = ["glow", "streak", "flake", "puff", "fire", "chunk"];
let body = null, clock = null;   // body(object, time) -> how a character stands at a moment, clock(scene) -> the film's time, or null while nothing is on the timeline (char-app.js)
export const setBody = (fn, time) => { body = fn; clock = time; };
// without a timeline the view's own clock runs. A burst would then be over long ago, so it goes off again and again
function when(sc, o, t) { const f = clock ? clock(sc) : null; if (f != null) return f; const e = o.emit; return e.burst ? e.start + t % (e.life * 1.35 + 1) : t; }
const VERT = `attribute vec4 place, colour, extra; attribute vec3 vel; uniform vec2 view; uniform int look; varying vec4 vC; varying vec2 vP; varying vec3 vE; varying float vLong; varying vec2 vY;
void main(){
  vec4 p = viewMatrix * vec4(place.xyz, 1.0); vec3 v = mat3(viewMatrix) * vel; float size = place.w * (look == 0 ? 2.2 : 1.0), far = -p.z, least = far * 1.6 / (projectionMatrix[1][1] * view.y), r = max(size, least);   // never thinner than a pixel, only fainter
  vC = vec4(colour.rgb, colour.a * min(1.0, pow(size / r, 1.2)) * smoothstep(0.1, 0.6 + size * 0.5, far)); vE = extra.xyz; vP = position.xy; vLong = 0.0; vec2 q = position.xy;
  if (look == 1) { vec2 d = v.xy / 40.0; float l = length(d); vec2 n = l > 1e-5 ? d / l : vec2(1.0, 0.0); vLong = l * 0.5 / r; p.xy += n * q.x * (r + l * 0.5) + vec2(-n.y, n.x) * q.y * r; vP.x *= 1.0 + vLong; }
  else p.xy += q * r;
  vY = vec2((transpose(mat3(viewMatrix)) * p.xyz).y + cameraPosition.y, max(0.01, r * 0.45));   // height over the ground, and how softly it meets it
  gl_Position = projectionMatrix * p;
}`;
const FRAG = `uniform sampler2D cloud; uniform int look; uniform float glow, floorY; varying vec2 vY; varying vec4 vC; varying vec2 vP; varying vec3 vE; varying float vLong;
void main(){
  vec2 p = vP; float s = 0.0, b = 1.0, add = 1.0, hot = 0.0, over = max(1.0, glow), u = vE.z, seed = vE.x;
  if (look == 0) { float d = length(p); if (d >= 1.0) discard; s = pow(1.0 - d, 2.6) * 0.75 + (1.0 - smoothstep(0.12, 0.3, d)); b = 1.0 + 0.5 * (1.0 - smoothstep(0.1, 0.25, d)); }
  else if (look == 1) { p.x = max(0.0, abs(p.x) - vLong); float d = length(p); if (d >= 1.0) discard; s = pow(1.0 - d, 1.5); }
  else { float c = cos(vE.y), q = sin(vE.y), up = p.y; p = vec2(p.x * c - p.y * q, p.x * q + p.y * c); float d = length(p); if (d >= 1.0) discard;
    if (look == 2) { if (abs(p.x) + abs(p.y) * 1.5 + 0.25 * sin(p.x * 9.0 + seed * 40.0) > 0.8) discard; s = 1.0; b = 0.75 + 0.35 * seed; add = 0.0; }
    else if (look == 5) { float a = atan(p.y, p.x), r = 0.74 + 0.1 * sin(2.0 * a + seed * 40.0) + 0.06 * sin(5.0 * a + seed * 90.0), f = floor((a / 6.2831853 + seed) * 6.0); if (d > r) discard; s = 1.0; b = 0.5 + 0.7 * fract(sin(f * 12.9898 + seed * 78.233) * 43758.5453); add = 0.0; }
    else { float n = 0.62 * texture2D(cloud, p * 0.21 + seed * vec2(7.3, 3.1)).r + 0.38 * texture2D(cloud, p * 0.5 + seed * vec2(2.7, 5.9) + u * vec2(0.12, -0.2)).r, e = 1.0 - d * d;
      if (look == 4) { float h = n * 0.95 + e * 0.5 - 0.2; s = smoothstep(0.2 + u * 0.42, 0.42 + u * 0.46, h) * smoothstep(0.0, 0.35, e); hot = smoothstep(0.3 + u * 0.4, 0.85 + u * 0.5, h); b = 0.75 + 0.55 * hot + 0.2 * n; add = 0.6; }
      else { s = smoothstep(0.12, 0.62, n * 0.95 + e * 0.45 - 0.3) * smoothstep(0.0, 0.5, e); b = 0.72 + 0.75 * (up * 0.35 + n - 0.45); add = 0.0; } } }
  if ((add == 0.0 && look != 5) || look == 4) s *= smoothstep(0.0, vY.y, vY.x - floorY);
  if (add == 0.0) over = 1.0; float a = min(1.0, s * vC.a * (add > 0.0 ? min(1.0, glow) : glow)); if (a < 0.003) discard;
  gl_FragColor = vec4(pow(max(vec3(0.0), vC.rgb * b), vec3(2.2)) * over * (look == 4 ? mix(vec3(1.0, 0.3, 0.06), vec3(1.2, 1.05, 0.8), hot) : vec3(1.0)), 1.0);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a * (add > 0.0 ? add : 1.0), a * (1.0 - add));   // glowing ones add light, clouds and ash cover what is behind them
}`;
let cloudTex = null;
function cloud() { if (cloudTex) return cloudTex; const a = PT.noise(), d = new Uint8Array(a.length * 4); for (let i = 0; i < a.length; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = Math.round(a[i] * 255); d[i * 4 + 3] = 255; } cloudTex = new THREE.DataTexture(d, PT.NS, PT.NS); cloudTex.wrapS = cloudTex.wrapT = THREE.RepeatWrapping; cloudTex.magFilter = THREE.LinearFilter; cloudTex.minFilter = THREE.LinearMipmapLinearFilter; cloudTex.generateMipmaps = true; cloudTex.needsUpdate = true; return cloudTex; }
const at = new THREE.Vector4(), eye = new THREE.Vector3();
function build(n) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  for (const [k, s] of [["place", 4], ["colour", 4], ["extra", 4], ["vel", 3]]) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(n * s), s).setUsage(THREE.DynamicDrawUsage));
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, toneMapped: false, fog: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { view: { value: new THREE.Vector2(1, 1) }, look: { value: 0 }, glow: { value: 1 }, floorY: { value: 0 }, cloud: { value: cloud() } } }));
  m.frustumCulled = false; m.renderOrder = 18; m.raycast = () => {}; m.userData.room = n;
  m.onBeforeRender = (r, scene, cam) => { r.getCurrentViewport(at); m.material.uniforms.view.value.set(at.z, at.w); m.material.uniformsNeedUpdate = true; const s = m.userData.sys; if (!s || (s.look !== "puff" && s.look !== "flake" && s.look !== "chunk" && s.look !== "fire")) return; eye.setFromMatrixPosition(cam.matrixWorld); fill(m, s, eye); };   // clouds are drawn from the back to the front
  return m;
}
function fill(m, s, from) {
  const g = m.geometry, P = g.attributes.place.array, C = g.attributes.colour.array, X = g.attributes.extra.array, V = g.attributes.vel.array, order = Array.from({ length: s.n }, (_, i) => i);
  if (from) { const d = new Float32Array(s.n); for (let i = 0; i < s.n; i++) d[i] = (s.pos[i * 3] - from.x) ** 2 + (s.pos[i * 3 + 1] - from.y) ** 2 + (s.pos[i * 3 + 2] - from.z) ** 2; order.sort((a, b) => d[b] - d[a]); }
  order.forEach((i, k) => { for (let j = 0; j < 3; j++) { P[k * 4 + j] = s.pos[i * 3 + j]; C[k * 4 + j] = s.col[i * 3 + j]; V[k * 3 + j] = s.vel[i * 3 + j]; } P[k * 4 + 3] = s.size[i]; C[k * 4 + 3] = s.alpha[i]; X[k * 4] = s.seed[i]; X[k * 4 + 1] = s.spin[i]; X[k * 4 + 2] = s.age[i]; });
  for (const k of ["place", "colour", "extra", "vel"]) g.attributes[k].needsUpdate = true; g.instanceCount = s.n;
}
function drop(world, m) { world.scene.remove(m); m.geometry.dispose(); m.material.dispose(); }
function sync(world, sc) {
  const list = world.noWeather ? [] : PT.emitters(sc); if (!list.length && !world.bits) return;   // Cinema paints them over its picture
  if (!world.bits) { world.bits = new Map(); const was = world.dispose; world.dispose = function () { for (const m of this.bits.values()) drop(this, m); this.bits = null; this.dispose = was; was.call(this); }; }
  const used = new Set(); for (const o of list) {
    let m = world.bits.get(o.id); if (m && m.userData.room < o.emit.count) { drop(world, m); m = null; } if (!m) { m = build(o.emit.count); world.bits.set(o.id, m); world.scene.add(m); }
    used.add(o.id); const s = PT.system(sc, o, when(sc, o, world.waveT || 0), body), U = m.material.uniforms; m.userData.sys = s; U.look.value = LOOKS.indexOf(s.look); U.glow.value = s.glow; U.floorY.value = Math.max(-1e6, PT.floorOf(sc)); m.visible = s.n > 0; fill(m, s, null);
  }
  for (const [id, m] of world.bits) if (!used.has(id)) { drop(world, m); world.bits.delete(id); }
}
worldHooks.sync.push(sync);
worldHooks.moving.push((sc) => PT.emitters(sc).length > 0 && !(clock && clock(sc) != null));
worldHooks.tick.push((world, sc) => { const now = performance.now(); if (now < (world.bitsNext || 0)) return; sync(world, sc); world.bitsNext = now + (performance.now() - now) * 2; });
worldHooks.picture.push((res, data, cam, t) => { PT.paint(res.rgba, res.w, res.h, data, cam, t || 0, res.depth, body); });
