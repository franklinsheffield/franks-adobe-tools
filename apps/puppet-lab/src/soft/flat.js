// The 2D look: any puppet and any set, drawn as flat colour with ink lines round it, like a hand-drawn cartoon.
// The shapes stay the same. What changes is how they are painted: one plain colour and one shadow tone per part, then a line
// wherever one part meets another. The line's place and weight wander a little and change a few times a second, as drawings do.
import * as THREE from "/renderer/vendor/three/three.module.min.js";
import { SWAY } from "./skin.js";

const VERT = `#include <common>
#include <color_pars_vertex>
#include <skinning_pars_vertex>
varying vec3 vN; varying vec2 vUvs; varying vec3 vHome; varying float vZ;
#ifdef SWAY
  attribute vec2 sway; uniform vec4 wind; uniform float writhe;
#endif
void main() {
  #include <color_vertex>
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  vHome = position;
  #ifdef SWAY
    ${SWAY}
  #endif
  #include <skinning_vertex>
  #include <project_vertex>
  vN = normalize(normalMatrix * objectNormal); vUvs = uv; vZ = -mvPosition.z;
}`;
const FRAG = `#include <common>
#include <color_pars_fragment>
layout(location = 0) out vec4 paint; layout(location = 1) out vec4 about;
uniform vec3 tint; uniform float id, gloss, lit, see, far; uniform bool hasMap, hasArt; uniform sampler2D map, art; uniform vec4 spot; uniform vec3 sun; uniform bool hasHide, leaf; uniform vec3 light; uniform float blotch; uniform vec4 rim; uniform float rimAt;
float lump(vec3 p) { return sin(p.x * 2.1 + sin(p.z * 1.7 + 2.0)) * sin(p.y * 1.9 + sin(p.x * 1.3)) * sin(p.z * 2.3 + sin(p.y * 1.1 + 4.0)); }
varying vec3 vN; varying vec2 vUvs; varying vec3 vHome; varying float vZ;
vec3 screen(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main() {
  vec4 c = vec4(tint, 1.0); if (hasMap) c *= texture(map, vUvs); if (see < 1.0 && c.a < 0.45) discard;
  #ifdef USE_COLOR
    if (hasHide) { c.rgb = mix(c.rgb, light, 0.75 * step(0.5, vColor.y)); c.rgb *= 1.0 - blotch * 0.38 * step(0.2, lump(vHome * 1.55 + 1.0)); c.rgb = mix(c.rgb, vec3(0.3, 0.03, 0.03), 0.35 * step(0.55, vColor.z)); c.rgb *= 1.0 - 0.42 * step(0.46, vColor.x); }
    else c.rgb *= vColor;
  #endif
  if (hasArt && vHome.z > 0.0) { vec2 q = (vHome.xy - spot.xy) / spot.zw + 0.5; if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) { vec4 a = texture(art, q); c.rgb = mix(c.rgb, a.rgb, a.a); } }
  if (rim.a > 0.0) { float x = vUvs.x * 2.0 - 1.0; c.rgb = mix(c.rgb, rim.rgb, rim.a * step(rimAt, vUvs.y + 0.3 * x * x)); }
  if (leaf && vUvs.y > 0.5) { vec2 q = vec2(vUvs.x * 2.0 - 1.0, (vUvs.y - 0.5) * 2.0); if (dot(q, q) > 1.0) discard; }
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; vec3 s = screen(min(c.rgb, vec3(1.0)));
  s *= mix(vec3(1.0), mix(vec3(0.70, 0.63, 0.80), vec3(1.0), smoothstep(-0.012, 0.012, dot(n, sun) - 0.13)), lit);
  s = mix(s, vec3(1.0), gloss * smoothstep(0.945, 0.955, dot(n, normalize(sun + vec3(0.0, 0.0, 1.1)))));
  paint = vec4(s, 1.0); about = vec4(id, vZ - far, n.xy);
}`;
const TOP = "varying vec2 at; void main() { at = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }";
// id > 0: a part with a line round it; id + 0.5: furry, so no lines inside it; id < 0: painted on, no line at all; 0: nothing there
const INK = `precision highp float; varying vec2 at; uniform sampler2D paint, about; uniform vec2 size; uniform float wide, beat; uniform vec3 ink;
layout(location = 0) out vec4 result;
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
bool edge(vec4 a, vec4 b) {
  if ((a.x == 0.0) != (b.x == 0.0)) return true; if (a.x == 0.0 || a.x < 0.0 || b.x < 0.0) return false; if (a.x != b.x) return true;
  if (fract(a.x) > 0.25) return false; return abs(a.y - b.y) > 0.15 || dot(a.zw - b.zw, a.zw - b.zw) > 1.3;
}
void main() {
  vec4 sum = vec4(0.0); vec2 px = at * size, cell = px / (wide * 26.0), wob = (vec2(noise(cell + beat * 7.3), noise(cell + 40.0 + beat * 3.1)) - 0.5) * wide * 1.0; float press = 0.62 + 0.75 * noise(px / (wide * 34.0) + 90.0 + beat * 0.7);
  for (int s = 0; s < 4; s++) {
    vec2 u = (px + wob + (vec2(s & 1, s >> 1) - 0.5) * 0.5) / size; vec4 c = texture(paint, u), a = texture(about, u); float line = 0.0;
    for (int i = 0; i < 12; i++) { float t = float(i) * 0.5236; vec4 b = texture(about, u + vec2(cos(t), sin(t)) * wide * press * (i % 2 == 0 ? 0.5 : 0.32) / size); if (edge(a, b)) { line = 1.0; break; } }
    if (line < 0.5) for (int i = 0; i < 8; i++) { float t = float(i) * 0.7854; vec4 b = texture(about, u + vec2(cos(t), sin(t)) * wide * press * 1.0 / size); if ((a.x == 0.0) != (b.x == 0.0)) { line = 1.0; break; } }
    vec4 q = a.x == 0.0 ? vec4(0.0) : vec4(c.rgb, 1.0); sum += mix(q, vec4(ink, 1.0), line);
  }
  result = sum * 0.25;
}`;

let next = 0; // these numbers stay under 512, where a half float still holds the .5; puppets use 1 to 190 for their own parts
/** One of Three's own materials -> its flat twin. ink: parts with the same number have no line between them. */
function twin(m, mesh) {
  const drawn = m.isMeshBasicMaterial, print = m.userData.print, map = m.map && !m.map.userData.grain ? m.map : null, hide = mesh.userData.hide, sway = m.userData.sway, soft = mesh.userData.fuzzy || m.userData.one ? 0.5 : 0, glow = m.emissive && m.emissiveIntensity > 0.4 && m.emissive.r + m.emissive.g + m.emissive.b > 0.3;
  if (m.userData.one) mesh.userData.ink = m.userData.ink ??= 200 + (next++ % 300);
  const q = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, side: m.side, vertexColors: m.vertexColors, uniforms: {
    tint: { value: m.color.clone() }, id: { value: drawn || m.userData.plain ? -1 : (mesh.userData.ink ??= 200 + (next++ % 300)) + soft }, gloss: { value: (m.clearcoat || 0) > 0.55 && !drawn && !m.userData.hide ? 1 : 0 }, lit: { value: drawn || glow ? 0 : 1 }, see: { value: m.transparent || m.alphaTest > 0 || mesh.userData.leaf ? 0 : 1 }, far: { value: 0 },
    hasMap: { value: !!map }, map: { value: map }, hasArt: { value: !!print }, art: { value: print?.art.value || null }, spot: { value: print?.spot.value || new THREE.Vector4(0, 0, 1, 1) }, sun: { value: SUN },
    hasHide: { value: !!hide }, leaf: { value: !!mesh.userData.leaf }, light: { value: hide?.light || new THREE.Color() }, blotch: { value: hide?.blotch || 0 }, rim: { value: mesh.userData.rim || new THREE.Vector4(0, 0, 0, 0) }, rimAt: { value: mesh.userData.rimAt || 0.7 }, wind: sway?.wind || { value: new THREE.Vector4() }, writhe: sway?.writhe || { value: 0 } } });
  if (hide) q.uniforms.tint.value = hide.main.clone(); if (sway) q.defines.SWAY = 1;
  q.userData.flat = true; return q;
}
const SUN = new THREE.Vector3(-0.5, 0.62, 0.6).normalize();

export class Flat {
  constructor(renderer) {
    this.renderer = renderer; this.far = { value: 0 }; this.target = new THREE.WebGLRenderTarget(4, 4, { count: 2, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }); this.target.textures[1].type = THREE.HalfFloatType;
    this.top = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: TOP, fragmentShader: INK, depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: { paint: { value: this.target.textures[0] }, about: { value: this.target.textures[1] }, size: { value: new THREE.Vector2() }, wide: { value: 5 }, beat: { value: 0 }, ink: { value: new THREE.Vector3(0.095, 0.06, 0.125) } } });
    this.scene = new THREE.Scene(); const page = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.top); page.frustumCulled = false; this.scene.add(page); this.camera = new THREE.Camera(); this.sizeNow = new THREE.Vector2();
  }
  /** Swap every material that isn't flat yet. A cartoon coat's own outline is not needed here. */
  convert(scene) {
    scene.traverse((o) => { if (!o.isMesh || o.material.userData.flat) return; const m = o.material; if (m.isMeshBasicMaterial && m.side === THREE.BackSide) { o.visible = false; return; } o.material = twin(m, o); o.material.uniforms.far = this.far; o.userData.round = m; });
  }
  /** beat: a number that changes when a new drawing is due. fine: how many times the picture's size it is painted at. */
  draw(scene, camera, dist, beat = 0, fine = 2) {
    const r = this.renderer, s = r.getDrawingBufferSize(this.sizeNow); this.convert(scene); this.far.value = dist; const w = Math.round(s.x * fine), h = Math.round(s.y * fine); if (w !== this.target.width || h !== this.target.height) this.target.setSize(w, h);
    const env = scene.environment, auto = r.shadowMap.autoUpdate; scene.environment = null; r.shadowMap.autoUpdate = false; r.setRenderTarget(this.target); r.clear(); r.render(scene, camera); r.setRenderTarget(null); scene.environment = env; r.shadowMap.autoUpdate = auto;
    const u = this.top.uniforms; u.size.value.copy(s); u.wide.value = Math.max(1.6, Math.min(s.x * 1.25, s.y) * 0.0054); u.beat.value = beat % 16; r.render(this.scene, this.camera);
  }
  dispose() { this.target.dispose(); this.top.dispose(); }
}
