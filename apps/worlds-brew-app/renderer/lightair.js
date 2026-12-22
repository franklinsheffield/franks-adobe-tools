// Pixel Scape app: the lens kit and light you can see in the air. moodfx.js runs these as steps of the finishing picture.
//   Optics   flares, star bursts and wide-screen streaks from the small bright spots of the picture itself, so lamps, sun and glints all do it
//   Bokeh    blurs what is away from the focus, with out-of-focus lights in the shape of the lens opening
//   Air      walks through the air in front of every pixel and adds what lamps and sun light up there; things in the way cast shadows into it
// All of them work at a fixed picture height, so the effect has the same size in a small preview and a large render.
import * as THREE from "three";

const LIN = "vec3 lin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }";
export const FAR = 60000;   // "distance" of open sky

// ---- lens optics
// small lights only: what is much brighter than the area around it. The sun is added by hand, as a white sky can hide it
const SPARK = `varying vec2 vUv; uniform sampler2D src, wide, mask; uniform vec3 sun, sunC; uniform float aspect;
float seen(vec2 p) { return texture2D(mask, clamp(p, 0.0, 1.0)).r; }
void main() { vec3 s = texture2D(src, vUv).rgb, w = texture2D(wide, vUv).rgb; float m = max(s.r, max(s.g, s.b)); vec3 c = max(s - w * 1.7, 0.0) * smoothstep(0.15, 0.6, m);
  if (sun.z > 0.0) { vec2 e = max(abs(sun.xy - 0.5) - 0.5, 0.0) * vec2(aspect, 1.0); float v = 0.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) v += seen(sun.xy + vec2(float(x), float(y)) * 0.011);
    vec2 d = (vUv - sun.xy) * vec2(aspect, 1.0); c += sunC * (v / 9.0) * sun.z * exp(-dot(e, e) * 400.0) * exp(-dot(d, d) * 9000.0) * 1.6; }
  gl_FragColor = vec4(c, 1.0); }`;
const STAR = `varying vec2 vUv; uniform sampler2D src; uniform vec2 px;
void main() { vec3 s = vec3(0.0); for (int j = 0; j < 3; j++) { float a = 0.35 + float(j) * 1.0471976; vec2 d = vec2(cos(a), sin(a)) * px; for (int i = 1; i <= 30; i++) { float f = float(i), k = exp(-f / 8.5); s += (texture2D(src, vUv + d * f).rgb + texture2D(src, vUv - d * f).rgb) * k; } } gl_FragColor = vec4(s * 0.3, 1.0); }`;
const DISC = `varying vec2 vUv; uniform sampler2D src; uniform vec2 px;
void main() { vec3 s = vec3(0.0); for (int i = 0; i < 60; i++) { float f = float(i), a = f * 2.3999632, r = sqrt((f + 0.5) / 60.0) * 8.0, h = 0.8660254 / cos(mod(a, 1.0471976) - 0.5235988); s += texture2D(src, vUv + vec2(cos(a), sin(a)) * r * h * px).rgb * (0.55 + 0.45 * r / 8.0); } gl_FragColor = vec4(s / 16.0, 1.0); }`;
const LENS = `varying vec2 vUv; uniform sampler2D disc, star, w1, w2; uniform float flare, burst, wide, aspect;
vec3 ghost(float k, vec3 tint) { vec2 p = 0.5 + (0.5 - vUv) * k; vec2 e = smoothstep(0.5, 0.38, abs(p - 0.5)); vec2 o = (p - 0.5) * 0.012; return vec3(texture2D(disc, p - o).r, texture2D(disc, p).g, texture2D(disc, p + o).b) * tint * e.x * e.y; }
void main() { vec3 c = vec3(0.0);
  if (flare > 0.0) {
    c += (ghost(1.0, vec3(0.35, 0.8, 0.5)) * 0.4 + ghost(1.9, vec3(1.0, 0.55, 0.25)) * 0.5 + ghost(0.55, vec3(0.4, 0.6, 1.0)) * 0.3 + ghost(3.1, vec3(0.6, 0.4, 1.0)) * 0.6 + ghost(-1.7, vec3(0.3, 0.9, 0.9)) * 0.4 + ghost(-2.8, vec3(1.0, 0.7, 0.4)) * 0.3) * flare;
    vec2 d = (vUv - 0.5) * vec2(aspect, 1.0); float l = length(d) + 1e-4; vec2 n = d / l / vec2(aspect, 1.0); vec3 r = vec3(texture2D(disc, vUv - n * 0.40).r, texture2D(disc, vUv - n * 0.415).g, texture2D(disc, vUv - n * 0.43).b); c += r * 0.22 * smoothstep(0.1, 0.4, l) * flare;   // the thin rainbow ring
  }
  if (burst > 0.0) c += texture2D(star, vUv).rgb * burst;
  if (wide > 0.0) { vec3 s = texture2D(w1, vUv).rgb * 3.0 + texture2D(w2, vUv).rgb * 9.0; float l = max(s.r, max(s.g, s.b)); c += mix(s, vec3(0.16, 0.45, 1.0) * l, 0.72) * wide; }
  gl_FragColor = vec4(c, 1.0); }`;

// ---- blur away from the focus. shape(a) = how far the lens opening reaches in direction a, 0..1
// first the picture small and soft, lights lifted back to more than white (a = that lift), so few steps give a smooth disc
const SOFT = `varying vec2 vUv; uniform sampler2D src; uniform vec2 px; ${LIN} void main() { vec4 s = vec4(0.0); for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) { vec3 q = lin(texture2D(src, vUv + (vec2(float(x), float(y)) - 1.5) * 0.6 * px).rgb); float l = max(q.r, max(q.g, q.b)), k = 1.0 + 26.0 * smoothstep(0.55, 1.0, l) * l; s += vec4(q * k, k); } gl_FragColor = s / 16.0; }`;
const BOKEH = `varying vec2 vUv; uniform sampler2D src, soft, dist; uniform float focus, amount, aspect; uniform int kind; ${LIN}
float coc(float z) { return min(amount * abs(z - focus) / max(z, 0.01), min(amount * 1.15, 0.05)); }
float shape(float a) {
  if (kind == 1) return 0.8660254 / cos(mod(a, 1.0471976) - 0.5235988);
  if (kind == 2) { vec2 q = vec2(cos(a) / 0.5, sin(a)); return 1.0 / length(q); }
  if (kind == 3) { float m = abs(mod(a - 1.5707963, 1.2566371) - 0.6283185) / 0.6283185; return mix(0.42, 1.0, pow(m, 1.6)); }
  if (kind == 4) { float s = sin(a), c = abs(cos(a)); return clamp((2.0 - 2.0 * s + s * sqrt(c) / (s + 1.4)) / 3.3, 0.06, 1.25); }
  return 1.0; }
void main() {
  float z0 = texture2D(dist, vUv).r, c0 = coc(z0); vec3 s = vec3(0.0); float w = 0.0, near = 0.0, all = 0.0; const float N = 220.0; float R = min(amount * 1.15, 0.05);   // samples only as far out as a disc can reach, so its edge is clean
  for (int i = 0; i < 220; i++) {
    float f = float(i), a = f * 2.3999632, r = sqrt((f + 0.5) / N); vec2 o = -vec2(cos(a), sin(a)) * r * shape(a) * R; vec2 p = vUv + o / vec2(aspect, 1.0); if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) continue;
    float z = texture2D(dist, p).r, c = coc(z); bool front = z < z0 * 0.985; if (!front) c = min(c, c0 * 1.15 + 0.0005);   // a sharp thing keeps its edge; what is blurred in front of it spills over
    float k = smoothstep(r * R - 0.0012, r * R + 0.0012, c); if (k <= 0.0) continue; k *= min(8.0, 0.0025 / (c * c + 0.0003));   // a wide disc is as much light over more picture
    vec4 q = texture2D(soft, p); s += q.rgb * k; w += q.a * k; all += k; if (front) near += k;
  }
  vec3 sharp = lin(texture2D(src, vUv).rgb); float mixd = max(smoothstep(0.0008, 0.0035, c0), w > 0.0 ? smoothstep(0.02, 0.5, near / all) : 0.0); gl_FragColor = vec4(w > 0.0 ? s / w : sharp, mixd); }`;
const TIDY = "varying vec2 vUv; uniform sampler2D src; uniform vec2 px; void main() { vec4 s = texture2D(src, vUv) * 2.0; s += texture2D(src, vUv + px * vec2(1.0, 0.5)) + texture2D(src, vUv + px * vec2(-0.5, 1.0)) + texture2D(src, vUv + px * vec2(-1.0, -0.5)) + texture2D(src, vUv + px * vec2(0.5, -1.0)); gl_FragColor = s / 6.0; }";

// ---- light in the air
const MAX = 4, lampUniforms = "uniform vec3 lp[4], ld[4], lc[4]; uniform vec4 lk[4]; uniform mat4 lm[4]; uniform sampler2D ls0, ls1, ls2, ls3;";
const lamp = (i) => `if (count > ${i}) sum += beam(lp[${i}], ld[${i}], lc[${i}], lk[${i}], lm[${i}], ls${i}, eye, dir, zmax, j);`;
const AIR = `varying vec2 vUv; uniform sampler2D dist, sunMap; uniform mat4 toWorld, toView, sunM; uniform vec3 eye, sunL, sunC; uniform float sunK, lampK, reach; uniform int count, sunShade; ${lampUniforms}
#include <packing>
float lit(sampler2D m, vec4 q) { vec3 p = q.xyz / q.w; if (q.w <= 0.0 || p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0; return step(p.z - 0.0015, unpackRGBAToDepth(texture2D(m, p.xy))); }
// k = cos of the cone's edge, cos of where it is full, reach, casts shadows
vec3 beam(vec3 at, vec3 aim, vec3 col, vec4 k, mat4 M, sampler2D map, vec3 o, vec3 d, float zmax, float j) {
  vec3 e = o - at; float R = k.z * 2.0, b = dot(e, d), h = b * b - dot(e, e) + R * R; if (h <= 0.0) return vec3(0.0); h = sqrt(h); float t0 = max(-b - h, 0.0), t1 = min(-b + h, zmax); if (t1 <= t0) return vec3(0.0);
  // steps closer together near the lamp, where the light is
  float D = max(length(e + d * -b), k.z * 0.03), a0 = atan((t0 + b) / D), a1 = atan((t1 + b) / D), s = 0.0;
  for (int i = 0; i < 28; i++) {
    float t = D * tan(mix(a0, a1, (float(i) + j) / 28.0)) - b; vec3 p = o + d * t, v = p - at; float r2 = dot(v, v), c = dot(v, aim) / sqrt(r2 + 1e-6); float w = k.x < -1.5 ? 1.0 : smoothstep(k.x, k.y, c); if (w <= 0.0) continue;
    if (k.w > 0.5) w *= lit(map, M * vec4(p, 1.0)); float fall = 1.0 - smoothstep(0.35, 1.0, sqrt(r2) / R); s += w * fall * (D * D + (t + b) * (t + b)) / D / (r2 + 0.02 * k.z * k.z);
  }
  return col * s * (a1 - a0) / 28.0 * k.z; }
void main() {
  vec4 v = toView * vec4(vUv * 2.0 - 1.0, 0.5, 1.0); vec3 dir = normalize((toWorld * vec4(normalize(v.xyz / v.w), 0.0)).xyz), sum = vec3(0.0); float zmax = texture2D(dist, vUv).r;
  float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));   // a different start for every pixel hides the steps; the blur after it hides the noise
  if (lampK > 0.0) { ${[0, 1, 2, 3].map(lamp).join(" ")} sum *= lampK; }
  if (sunK > 0.0) {   // the air close to the camera counts for little, or it would lie over the picture like a veil
    float t1 = min(zmax, reach), s = 0.0, g = 0.62, c = dot(dir, sunL), ph = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5); for (int i = 0; i < 48; i++) { float t = t1 * (float(i) + j) / 48.0; s += (sunShade == 1 ? lit(sunMap, sunM * vec4(eye + dir * t, 1.0)) : 1.0) * smoothstep(0.2, 0.42, t / reach); } sum += sunC * s / 48.0 * t1 / reach * (0.4 + 0.24 * ph) * sunK; }
  gl_FragColor = vec4(sum, 1.0); }`;
const SHAPES = ["Round", "Hexagon", "Oval", "Star", "Heart"], v2 = (x, y) => new THREE.Vector2(x, y);

// F = the Finisher these steps belong to (its targets and its way of drawing a pass)
export class LensAir {
  constructor(F, mk) {
    this.F = F; const u = (names) => Object.fromEntries(names.split(" ").map((k) => [k, { value: null }])), arr = (f) => ({ value: Array.from({ length: MAX }, f) });
    this.spark = mk(SPARK, u("src wide mask sun sunC aspect")); this.star = mk(STAR, u("src px")); this.disc = mk(DISC, u("src px")); this.lens = mk(LENS, u("disc star w1 w2 flare burst wide aspect")); this.bokehM = mk(BOKEH, u("src soft dist focus amount aspect kind")); this.tidy = mk(TIDY, u("src px")); this.softM = mk(SOFT, u("src px"));
    this.airM = mk(AIR, Object.assign(u("dist sunMap toWorld toView sunM eye sunL sunC sunK lampK reach count sunShade ls0 ls1 ls2 ls3"), { lp: arr(() => new THREE.Vector3()), ld: arr(() => new THREE.Vector3()), lc: arr(() => new THREE.Vector3()), lk: arr(() => new THREE.Vector4()), lm: arr(() => new THREE.Matrix4()) }));
    this.all = [this.spark, this.star, this.disc, this.lens, this.bokehM, this.softM, this.tidy, this.airM]; const one = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); one.needsUpdate = true; this.one = one;
  }
  // pick = the bright parts, wide = the same far blurred, mask = open sky. Returns the light the lens adds
  optics(k, { pick, wide, mask, sun, sunC, aspect, blur, H }) {
    const F = this.F, s = F.rt("spark", H), px = v2(1 / s.width, 1 / s.height); F.pass(this.spark, { src: pick, wide, mask: mask || this.one, sun: mask ? sun : new THREE.Vector3(), sunC, aspect }, s); let star = null, w1 = null, w2 = null, disc = null;
    if (k.burst > 0) { star = F.rt("star", H); F.pass(this.star, { src: s.texture, px }, star); }
    if (k.wide > 0) { w1 = F.rt("w1", H); w2 = F.rt("w2", H); const w3 = F.rt("w3", H); blur(s, w1, 1.6 * px.x, 0); blur(w1, w3, 7 * px.x, 0); blur(w3, w2, 14 * px.x, 0); }
    if (k.flare > 0) { disc = F.rt("disc", H); F.pass(this.disc, { src: s.texture, px: v2(px.x * H / 270, px.y * H / 270) }, disc); }
    const tex = (t) => (t ? t.texture : null), out = F.rt("lens", H); F.pass(this.lens, { disc: tex(disc), star: tex(star), w1: tex(w1), w2: tex(w2), flare: k.flare, burst: k.burst, wide: k.wide, aspect }, out); return out.texture;
  }
  // rgb = the blurred picture (linear), a = how much of it to use
  bokeh(src, dist, focus, amount, kind, aspect) {
    const F = this.F, h = Math.min(540, F.h), a = F.rt("bk", h), b = F.rt("bk2", h), q = F.rt("bk0", Math.min(270, F.h)); F.pass(this.softM, { src, px: v2(1 / q.width, 1 / q.height) }, q); F.pass(this.bokehM, { src, soft: q.texture, dist, focus, amount: amount * 0.05, aspect, kind: Math.max(0, SHAPES.indexOf(kind)) }, a); F.pass(this.tidy, { src: a.texture, px: v2(1 / a.width, 1 / a.height) }, b); return b.texture;
  }
  // world = a World whose shadows have been drawn, dist = distance per pixel
  air(world, sc, camera, dist, lampK, sunK, sunC, blur) {
    const F = this.F, U = this.airM.material.uniforms, L = [], h = Math.min(360, F.h), a = F.rt("air", h), b = F.rt("air2", h); world.scene.updateMatrixWorld();
    if (lampK > 0) for (const o of sc.objs) { if (o.type !== "light" || o.hide) continue; const rec = world.nodes.get(o), pl = rec && rec.node.userData.pl; if (pl && pl.intensity > 0) L.push([o, pl]); }
    L.sort((p, q) => (q[1].isSpotLight ? 1 : 0) - (p[1].isSpotLight ? 1 : 0) || q[1].intensity - p[1].intensity); const n = Math.min(MAX, L.length);
    for (let i = 0; i < n; i++) {
      const pl = L[i][1], R = pl.distance / 3.2, spot = !!pl.isSpotLight, k = pl.intensity / (1.44 * R * R), sh = spot && pl.castShadow && pl.shadow.map; pl.getWorldPosition(U.lp.value[i]); if (spot) { pl.target.getWorldPosition(U.ld.value[i]).sub(U.lp.value[i]).normalize(); }
      U.lc.value[i].set(pl.color.r, pl.color.g, pl.color.b).multiplyScalar(k); U.lk.value[i].set(spot ? Math.cos(pl.angle) : -2, spot ? Math.cos(pl.angle * (1 - Math.max(0.08, pl.penumbra))) : -2, R, sh ? 1 : 0); if (sh) U.lm.value[i].copy(pl.shadow.matrix); U["ls" + i].value = sh ? pl.shadow.map.texture : this.one;
    }
    for (let i = n; i < MAX; i++) U["ls" + i].value = this.one; const sun = world.sun, on = sun.shadow.map && sun.intensity > 0, D = Math.PI / 180, al = sc.sunAlt * D, az = sc.sunAz * D;
    F.pass(this.airM, { dist, sunMap: on ? sun.shadow.map.texture : this.one, sunShade: on ? 1 : 0, sunM: sun.shadow.matrix, toWorld: camera.matrixWorld, toView: camera.projectionMatrixInverse, eye: camera.position, sunL: new THREE.Vector3(Math.cos(al) * Math.sin(az), Math.sin(al), Math.cos(al) * Math.cos(az)), sunC, sunK: sun.intensity > 0 ? sunK * Math.min(2.5, sun.intensity / 3) : 0, lampK: n ? lampK : 0, reach: Math.max(8, camera.position.distanceTo(new THREE.Vector3(sc.cam.tx, sc.cam.ty, sc.cam.tz)) * 2.2), count: n }, a);
    blur(a, b, 0.55 / a.width, 0); blur(b, a, 0, 0.55 / a.height); return a.texture;
  }
  dispose() { this.all.forEach((m) => m.material.dispose()); this.one.dispose(); }
}
