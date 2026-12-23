// Pixel Scape app: the mood effects (engine/mood.js "fx..." settings) drawn over a finished picture, and lamps that flicker.
// The live view, GPU stills and films run it on the picture still on the graphics card (Finisher.draw). Cinema and the ray
// tracer hand over their finished pixels instead (finishPicture). Both use the same shaders, so a mood looks the same everywhere.
// Blurs and rays work at a fixed height, so an effect has the same size in a small preview and a large render.
import * as THREE from "three";
import { LensAir, FAR } from "./lightair.js";
import { World } from "./view3d.js";

const MOOD = window.require("../engine/mood.js"), S = window.require("../engine/scene.js"), LENS = window.require("../engine/lens.js");
export const active = MOOD.active;
const VERT = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
const LIN = "vec3 lin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); } vec3 enc(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }";
// the bright parts, small. 4 x 4 taps, so single bright pixels don't sparkle from frame to frame
const PICK = "varying vec2 vUv; uniform sampler2D src; uniform vec2 px;" + LIN + "void main() { vec3 s = vec3(0.0); for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) s += lin(texture2D(src, vUv + (vec2(float(x), float(y)) - 1.5) * 0.25 * px).rgb); s /= 16.0; float l = max(s.r, max(s.g, s.b)); gl_FragColor = vec4(s * smoothstep(0.12, 0.75, l), 1.0); }";
const BLUR = "varying vec2 vUv; uniform sampler2D src; uniform vec2 dir; void main() { vec3 s = vec3(0.0); float w = 0.0; for (int i = -8; i <= 8; i++) { float k = exp(-float(i * i) / 24.0); s += texture2D(src, vUv + dir * float(i)).rgb * k; w += k; } gl_FragColor = vec4(s / w, 1.0); }";
// sun rays: open sky near the sun is light, everything in front of it is dark, smeared away from the sun
const MASK = "varying vec2 vUv; uniform sampler2D src; uniform vec3 sun; uniform float aspect; void main() { vec2 d = (vUv - sun.xy) * vec2(aspect, 1.0); float v = clamp(texture2D(src, vUv).r / 60000.0, 0.0, 1.0); gl_FragColor = vec4(vec3(v * (exp(-dot(d, d) * 14.0) + 0.22 * exp(-length(d) * 3.2))), 1.0); }";
const SKY = "varying vec2 vUv; uniform sampler2D src; void main() { gl_FragColor = vec4(vec3(clamp(texture2D(src, vUv).r / 60000.0, 0.0, 1.0)), 1.0); }", COPY = "varying vec2 vUv; uniform sampler2D src; void main() { gl_FragColor = texture2D(src, vUv); }";
const SMEAR = "varying vec2 vUv; uniform sampler2D src; uniform vec3 sun; uniform float len; void main() { vec2 d = (sun.xy - vUv) * len / 24.0, p = vUv; float s = 0.0, w = 0.0, k = 1.0; for (int i = 0; i < 24; i++) { vec2 q = clamp(p, 0.0, 1.0); s += texture2D(src, q).r * k; w += k; k *= 0.97; p += d; } gl_FragColor = vec4(vec3(s / w), 1.0); }";
const FINISH = `varying vec2 vUv;
uniform sampler2D src, g1, g2, rays, bok, air, lens; uniform vec3 more; uniform float gain, hue; uniform vec3 sunC, shadowC, highC, sun; uniform float aspect, rayK, glow, halo, warm, tint, con, sat, fade, split, leak, vig, grain, fringe, seed, tall;
${LIN}
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float soft(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y); }
vec3 screen(vec3 a, vec3 b) { return a + b - min(a, 1.0) * min(b, 1.0); }
void main() {
  vec2 mid = vUv - 0.5; float r2 = dot(mid * vec2(aspect, 1.0), mid * vec2(aspect, 1.0)) / (0.25 * (aspect * aspect + 1.0));
  vec3 c;
  if (fringe > 0.0) { vec2 o = mid * r2 * fringe * 0.022; c = vec3(texture2D(src, vUv - o).r, texture2D(src, vUv).g, texture2D(src, vUv + o).b); } else c = texture2D(src, vUv).rgb;
  c = lin(c);
  if (more.x > 0.0) { vec4 b = texture2D(bok, vUv); c = mix(c, b.rgb, b.a); }
  if (gain != 1.0) c *= gain;
  if (more.y > 0.0) { vec3 a = texture2D(air, vUv).rgb; a += max(a.r, max(a.g, a.b)) * 0.05; c = screen(c, 1.0 - exp(-a)); }   // the hottest part goes towards white, as on film
  if (rayK > 0.0) c = screen(c, sunC * texture2D(rays, vUv).r * rayK);
  if (glow > 0.0) { vec3 g = texture2D(g1, vUv).rgb * 0.55 + texture2D(g2, vUv).rgb * 0.75; c = mix(c, screen(c, g), glow); }
  if (halo > 0.0) { vec3 g = texture2D(g1, vUv).rgb; float h = max(g.r, max(g.g, g.b)); c = screen(c, vec3(1.0, 0.2, 0.06) * h * halo * 0.8); }
  if (more.z > 0.0) c = screen(c, texture2D(lens, vUv).rgb);
  const vec3 W = vec3(0.2126, 0.7152, 0.0722);
  if (warm != 0.0 || tint != 0.0) { vec3 k = exp2(vec3(warm * 0.42 + tint * 0.16, -tint * 0.3, -warm * 0.62 + tint * 0.16)); vec3 q = c * k; c = q * (dot(c, W) + 1e-5) / (dot(q, W) + 1e-5); }
  c = enc(min(c, 1.0));
  if (hue != 0.0) { float a = hue * 6.2831853, g = dot(c, vec3(0.3333)), k = cos(a); c = max(c * k + cross(vec3(0.57735), c) * sin(a) + vec3(g) * (1.0 - k), 0.0); }   // turned round the colour wheel
  if (con != 0.0) { vec3 s = c * c * (3.0 - 2.0 * c); c = con > 0.0 ? mix(c, mix(s, s * s * (3.0 - 2.0 * s), 0.35), con) : mix(c, 0.5 + (c - 0.5) * 0.45, -con); }
  float l = dot(c, W); c = max(mix(vec3(l), c, 1.0 + sat), 0.0);
  if (split > 0.0) { l = dot(c, W); vec3 lo = shadowC - dot(shadowC, W), hi = highC - dot(highC, W); c += (lo * (1.0 - smoothstep(0.0, 0.62, l)) * (0.25 + l) + hi * smoothstep(0.3, 1.0, l) * (1.12 - l)) * split * 0.95; }
  if (fade > 0.0) c = mix(c, 0.13 + c * 0.8, fade);
  if (leak > 0.0) {   // after the colour work, so it stays orange in a faded picture: light through a badly closed camera back: warm patches from the edges
    float a = soft(vec2(vUv.y * 1.7 + 3.1, 1.3)), b = soft(vec2(vUv.y * 2.3 + 8.7, 5.9));
    float e = (1.0 - smoothstep(0.0, 0.42 + 0.3 * a, vUv.x)) * a + smoothstep(0.75 - 0.25 * b, 1.05, vUv.x) * b * 0.8;
    c = screen(c, mix(vec3(1.0, 0.16, 0.03), vec3(1.0, 0.62, 0.2), clamp(e * 1.4, 0.0, 1.0)) * e * leak * 1.3);
  }
  if (vig > 0.0) c *= mix(1.0, 1.0 - smoothstep(0.12, 1.15, r2), vig * 0.92);
  if (grain > 0.0) { vec2 p = vUv * vec2(aspect, 1.0) * tall; float n = soft(p + seed * 17.13) + 0.6 * soft(p * 1.9 + seed * 31.7) - 0.8; l = clamp(dot(c, W), 0.0, 1.0); c += n * grain * 0.26 * (0.35 + 0.65 * (1.0 - abs(2.0 * l - 1.0))); }
  gl_FragColor = vec4(clamp(c, 0.0, 1.0) + (hash(gl_FragCoord.xy + seed) - 0.5) / 255.0, 1.0);   // a touch of noise, so smooth skies don't show steps
}`;
const SMALL = 270, TINY = 68, far = new THREE.ShaderMaterial({ vertexShader: "varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }", fragmentShader: "varying vec3 vW; void main() { gl_FragColor = vec4(distance(vW, cameraPosition), 0.0, 0.0, 1.0); }", fog: false, side: THREE.DoubleSide });
const rgb = (h, d) => new THREE.Vector3(...(MOOD.isHex(h) ? MOOD.rgb(h) : d));

export function sunColour(sc) { const c = MOOD.isHex(sc.sunCol) ? MOOD.rgb(sc.sunCol) : S.skyOf(sc).sun, m = Math.max(...c) || 1; return new THREE.Vector3(...c.map((v) => Math.pow(v / m, 2.2))); }
// where the sun is in the picture (0..1, may be outside), and how much it faces the camera (0 = behind it)
function sunAt(sc, camera) {
  const D = Math.PI / 180, al = sc.sunAlt * D, az = sc.sunAz * D, L = new THREE.Vector3(Math.cos(al) * Math.sin(az), Math.sin(al), Math.cos(al) * Math.cos(az)), f = new THREE.Vector3();
  camera.updateMatrixWorld(); camera.getWorldDirection(f); const face = f.dot(L); if (face <= 0.05 || sc.sunAlt < -2) return new THREE.Vector3(0.5, 0.5, 0);
  const p = L.multiplyScalar(1000).add(camera.position).project(camera); return new THREE.Vector3(p.x / 2 + 0.5, p.y / 2 + 0.5, THREE.MathUtils.smoothstep(face, 0.05, 0.45));
}

export class Finisher {
  constructor(r) {
    this.r = r; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.geo = new THREE.PlaneGeometry(2, 2); this.w = this.h = 0; this.rts = {}; this.zero = new THREE.Vector2(); this.scene = new THREE.Scene();
    const v = (value) => ({ value }), mk = (fragmentShader, uniforms) => { const m = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false })); m.frustumCulled = false; return m; };
    this.pick = mk(PICK, { src: v(null), px: v(new THREE.Vector2()) }); this.blur = mk(BLUR, { src: v(null), dir: v(new THREE.Vector2()) }); this.mask = mk(MASK, { src: v(null), sun: v(null), aspect: v(1) }); this.smear = mk(SMEAR, { src: v(null), sun: v(null), len: v(1) });
    this.last = mk(FINISH, Object.fromEntries("src g1 g2 rays bok air lens more gain hue sunC shadowC highC sun aspect rayK glow halo warm tint con sat fade split leak vig grain fringe seed tall".split(" ").map((k) => [k, v(0)]))); ["src", "g1", "g2", "rays", "bok", "air", "lens"].forEach((k) => { this.last.material.uniforms[k].value = null; }); this.sky = mk(SKY, { src: v(null) }); this.copy = mk(COPY, { src: v(null) }); this.mk = mk;
  }
  rt(name, h, depth, exact) {
    const w = Math.max(1, Math.round(h * this.w / this.h)); let t = this.rts[name];
    if (!t) t = this.rts[name] = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: !!depth, minFilter: exact ? THREE.NearestFilter : THREE.LinearFilter, magFilter: exact ? THREE.NearestFilter : THREE.LinearFilter }); else if (t.width !== w || t.height !== h) t.setSize(w, h); return t;
  }
  pass(mesh, set, to) { const U = mesh.material.uniforms; for (const k in set) U[k].value = set[k]; this.scene.children.length = 0; this.scene.add(mesh); this.r.setRenderTarget(to || null); this.r.render(this.scene, this.cam); }
  // src = the picture as a texture, open(target) draws how far away everything is (FAR = open sky), world() = a World with its shadows drawn.
  // The result goes to the canvas. at = where the film is, for the music
  run(src, sc, camera, t, open, world, at) {
    sc = MOOD.heard(sc, at == null ? t : at); const r = this.r, k = (n) => (sc[n] || 0) / 100, aspect = this.w / this.h, sun = sunAt(sc, camera), rays = k("fxRays") * sun.z, bright = k("fxGlow") > 0 || k("fxHalo") > 0, opt = { flare: k("fxFlare"), burst: k("fxStar"), wide: k("fxWide") }, optics = opt.flare + opt.burst + opt.wide > 0, soft = bright || optics, blurK = sc.camDof && this.realLens ? 0 : k("fxBokeh"), lampK = k("fxBeams"), shaftK = k("fxShafts"), keep = [r.toneMapping, r.shadowMap.autoUpdate, r.autoClear]; let g1 = null, g2 = null, ray = null, bok = null, air = null, lens = null, mask = null;
    r.toneMapping = THREE.NoToneMapping; r.shadowMap.autoUpdate = false; r.autoClear = true;
    const blur = (from, to, x, y) => this.pass(this.blur, { src: from.texture, dir: new THREE.Vector2(x, y) }, to), kit = () => this.kit || (this.kit = new LensAir(this, this.mk));
    if (lampK > 0 || shaftK > 0) { const w = world(); r.toneMapping = THREE.NoToneMapping; r.autoClear = true; const d = this.rt("dAir", Math.min(360, this.h), true, true); open(d); air = kit().air(w, sc, camera, d.texture, lampK * 0.9, shaftK * 1.3, sunColour(sc), blur, t); }
    if (blurK > 0) { const d = this.rt("dBok", Math.min(540, this.h), true, true); open(d); const c = sc.cam, f = sc.camFocus > 0 ? sc.camFocus : camera.position.distanceTo(new THREE.Vector3(c.tx, c.ty, c.tz)); bok = kit().bokeh(src, d.texture, f, blurK, sc.fxBokShape, aspect); }
    if (optics && sun.z > 0) { const a = this.rt("a", SMALL, true); open(a); mask = this.rt("m", SMALL); this.pass(this.sky, { src: a.texture }, mask); }
    if (rays > 0) {
      const a = this.rt("a", SMALL, true), b = this.rt("b", SMALL); open(a); this.pass(this.mask, { src: a.texture, sun, aspect }, b);
      const c = this.rt("c", SMALL); this.pass(this.smear, { src: b.texture, sun, len: 0.9 }, c); this.pass(this.smear, { src: c.texture, sun, len: 0.9 / 24 }, b); ray = b.texture;
    }
    if (soft) {
      const a = this.rt("g1", SMALL), b = this.rt("g1b", SMALL), c = this.rt("g2", TINY), d = this.rt("g2b", TINY);
      this.pass(this.pick, { src, px: new THREE.Vector2(1 / a.width, 1 / a.height) }, a); let pick = null; if (optics) { pick = this.rt("pk", SMALL); this.pass(this.copy, { src: a.texture }, pick); } blur(a, b, 1.2 / a.width, 0); blur(b, a, 0, 1.2 / a.height); blur(a, d, 1.3 / c.width, 0); blur(d, c, 0, 1.3 / c.height); g1 = a.texture; g2 = c.texture;
      if (optics) lens = kit().optics(opt, { pick: pick.texture, wide: g2, mask: mask && mask.texture, sun, sunC: sunColour(sc), aspect, blur, H: SMALL });
    }
    const mid = [0.5, 0.5, 0.5];
    this.pass(this.last, { src, g1, g2, rays: ray, bok, air, lens, more: new THREE.Vector3(bok ? 1 : 0, air ? 1 : 0, lens ? 1 : 0), gain: sc.gain || 1, hue: sc.hue || 0, sun, aspect, rayK: ray ? rays * 1.25 : 0, sunC: sunColour(sc), shadowC: rgb(sc.fxShadow, mid), highC: rgb(sc.fxHigh, mid), glow: g1 ? k("fxGlow") : 0, halo: g1 ? k("fxHalo") : 0, warm: k("fxWarm"), tint: k("fxTint"), con: k("fxContrast"), sat: k("fxSat"),
      fade: k("fxFade"), split: k("fxSplit"), leak: k("fxLeak"), vig: k("fxVig"), grain: k("fxGrain"), fringe: k("fxFringe"), seed: Math.floor((t || 0) * 24) % 997 / 10, tall: Math.min(620, this.h * 0.62) }, null);
    [r.toneMapping, r.shadowMap.autoUpdate, r.autoClear] = keep;
  }
  // over the picture this renderer has just drawn on its canvas
  draw(world, sc, camera, t, at) {
    const r = this.r, size = r.getDrawingBufferSize(new THREE.Vector2()); this.w = size.x; this.h = size.y;
    if (!this.snap || this.snap.image.width !== size.x || this.snap.image.height !== size.y) { if (this.snap) this.snap.dispose(); this.snap = new THREE.FramebufferTexture(size.x, size.y); this.snap.minFilter = this.snap.magFilter = THREE.LinearFilter; }
    r.setRenderTarget(null); r.copyFramebufferToTexture(this.snap, this.zero);
    this.run(this.snap, sc, camera, t, (to) => {   // how far away everything is
      const s = world.scene, hid = s.children.filter((c) => c.visible && (c === world.sky || c.isLight || c.isLine || (c.userData && c.userData.kind != null) || (c.material && c.material.transparent && c !== world.water))), was = [s.overrideMaterial, s.fog, r.getClearColor(new THREE.Color()), r.getClearAlpha()];
      hid.forEach((c) => { c.visible = false; }); s.overrideMaterial = far; s.fog = null; r.setClearColor(new THREE.Color(FAR, 0, 0), 1);
      try { r.setRenderTarget(to); r.clear(); r.render(s, camera); } finally { hid.forEach((c) => { c.visible = true; }); s.overrideMaterial = was[0]; s.fog = was[1]; r.setClearColor(was[2], was[3]); }
    }, () => world, at);
  }
  // over finished pixels: res = { w, h, rgba, ids } (top row first), changed in place
  over(res, sc, camera, t) {
    const { w, h } = res, r = this.r, row = w * 4, up = new Uint8Array(w * h * 4); this.w = w; this.h = h; r.setPixelRatio(1); r.setSize(w, h, false);
    for (let y = 0; y < h; y++) up.set(res.rgba.subarray((h - 1 - y) * row, (h - y) * row), y * row);
    const tex = (d, f, exact) => { const x = new THREE.DataTexture(d, w, h, f, exact ? THREE.FloatType : THREE.UnsignedByteType); x.minFilter = x.magFilter = exact ? THREE.NearestFilter : THREE.LinearFilter; x.unpackAlignment = 1; x.needsUpdate = true; return x; }, src = tex(up, THREE.RGBAFormat); let mask = null;
    try {
      this.run(src, sc, camera, t, (to) => {
        if (!mask) { const m = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = y * w + x, far = res.depth ? res.depth[p] < 0 : !res.ids || res.ids[p] === -1; m[(h - 1 - y) * w + x] = far ? FAR : res.depth ? res.depth[p] : 1; } mask = tex(m, THREE.RedFormat, true); }
        this.pass(this.copy, { src: mask }, to);
      }, () => this.shadows(sc, camera, t));
      const gl = r.getContext(), out = new Uint8Array(w * h * 4); r.setRenderTarget(null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, out); for (let y = 0; y < h; y++) res.rgba.set(out.subarray((h - 1 - y) * row, (h - y) * row), y * row);
    } finally { src.dispose(); if (mask) mask.dispose(); }
    return res;
  }
  // a World of its own for finished pixels: only its shadows are used, to know where the air is lit. Kept from frame to frame
  shadows(sc, camera, t) {
    const r = this.r, w = this.world || (this.world = new World(512)), to = this.rt("tiny", 2, true), auto = r.shadowMap.autoUpdate; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.shadowMap.autoUpdate = true;
    w.waveT = t || 0; w.sync(sc, r); r.setRenderTarget(to); r.render(w.scene, camera); r.shadowMap.autoUpdate = auto; return w;
  }
  dispose() { Object.values(this.rts).forEach((t) => t.dispose()); if (this.snap) this.snap.dispose(); if (this.kit) this.kit.dispose(); if (this.world) this.world.dispose(); [this.pick, this.blur, this.mask, this.smear, this.last, this.sky, this.copy].forEach((m) => m.material.dispose()); this.geo.dispose(); }
}

// for the renderers that finish on the processor or in their own passes. camera = a Three camera where the picture was taken
let own = null;
// realLens = the picture already has the lens blur of the camera's own settings
export function finishPicture(res, sc, camera, t, realLens) {
  if (!active(sc)) return res;
  if (!own || own.r.getContext().isContextLost()) { const canvas = document.createElement("canvas"), r = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true }); r.outputColorSpace = THREE.SRGBColorSpace; own = new Finisher(r); }
  own.realLens = !!realLens; own.over(res, sc, camera, t); own.r.setSize(1, 1, false); return res;
}

// lamps that change over time, after the world has placed them. A World calls it at every sync; the live view also between syncs
// at = where the film is, for lamps that follow the music (t runs on while it stands still)
export function flicker(world, sc, t, again, at) {
  const music = MOOD.track(sc);
  for (const o of sc.objs) {
    if (o.type !== "light" || !o.fl || o.fl === "Steady") continue; const rec = world.nodes.get(o), u = rec && rec.node.userData; if (!u || !u.pl) continue;
    if (!again || u.full == null) u.full = u.pl.intensity;
    const q = MOOD.lampAt(o, t, music, at); u.pl.intensity = u.full * q.k; if (u.pl.color && q.hue) u.pl.color.set(MOOD.turnHue(o.col, q.hue)); if (u.bulb) u.bulb.material.color.copy(u.pl.color).multiplyScalar(Math.min(1.2, 0.12 + 0.88 * q.k));
  }
}
