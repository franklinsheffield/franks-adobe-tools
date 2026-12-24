// Surfaces that are not cloth: living skin with pores and creases, scales, feathers, wet eyes, teeth and toy plastic.
import * as THREE from "/renderer/vendor/three/three.module.min.js";
const C = (c) => new THREE.Color(c);
/** How tentacles and gills writhe: weights in sway, the wind and the beat in wind. */
export const SWAY = "{ float k = sway.x * sway.x, a = wind.w * 1.5 + sway.y * 6.28 - sway.x * 2.6; transformed += k * (wind.xyz * 1.6 + writhe * vec3(sin(a), .35 * cos(a * .8), cos(a * 1.13))); }";

const NOISE = `
varying vec3 homeP; varying vec3 homeX, homeY, homeZ;
float sH(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
vec3 sH3(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float sN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(sH(i), sH(i + vec3(1,0,0)), f.x), mix(sH(i + vec3(0,1,0)), sH(i + vec3(1,1,0)), f.x), f.y), mix(mix(sH(i + vec3(0,0,1)), sH(i + vec3(1,0,1)), f.x), mix(sH(i + vec3(0,1,1)), sH(i + vec3(1,1,1)), f.x), f.y), f.z); }
float sF(vec3 p) { return sN(p) * .5 + sN(p * 2.03 + 7.) * .27 + sN(p * 4.1 + 3.) * .15 + sN(p * 8.3) * .08; }
/** Cells: distance to the nearest edge-ish thing (second minus first), and which way it grows. */
vec4 sV(vec3 p) { vec3 i = floor(p), f = fract(p), A = vec3(9.), B = vec3(9.); vec2 d = vec2(99.); for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) { vec3 g = vec3(float(x), float(y), float(z)), r = g + sH3(i + g) * .85 - f; float q = dot(r, r); if (q < d.x) { d = vec2(q, d.x); B = A; A = r; } else if (q < d.y) { d.y = q; B = r; } } d = sqrt(d); return vec4(A / max(d.x, 1e-3) - B / max(d.y, 1e-3), d.y - d.x); }
float sS(float e, float t) { t = clamp(t / e, 0., 1.); return 6. * t * (1. - t) / e; }
/** Height of the skin (w) and its slope (xyz), worked out exactly, so it stays smooth at any size on screen. */
vec4 skinH(vec3 p, float size) { vec4 a = sV(p * size), b = sV(p * size * 2.7 + 5.); return vec4(a.xyz * sS(.3, a.w) * .62 * size + b.xyz * sS(.32, b.w) * .22 * size * 2.7, smoothstep(.0, .3, a.w) * .62 + smoothstep(.0, .32, b.w) * .22 + sF(p * 3.) * .35); }
`;
/** Skin of something alive. size: how fine its cells are; bump: how deep; wet 0..1; second: the colour of its blotches. Uses vertex colours when the part has them. */
export function skinMaterial(colour, { size = 9, bump = 0.02, wet = 0.5, second = null, blotch = 0.5, blood = "#a02a1c", glow = 0.35, vertex = false, side = THREE.FrontSide, sway = null } = {}) {
  const m = new THREE.MeshPhysicalMaterial({ color: C(colour), vertexColors: vertex, roughness: 0.62 - wet * 0.25, clearcoat: 0.12 + wet * 0.75, clearcoatRoughness: 0.42 - wet * 0.28, envMapIntensity: 0.75, side });
  const U = { sk: { value: new THREE.Vector4(size, bump, blotch, glow) }, sk2: { value: C(second || colour) }, blood: { value: C(blood) }, ...(sway || {}) };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U); sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>\nvarying vec3 homeP, homeX, homeY, homeZ;${sway ? "\nattribute vec2 sway; uniform vec4 wind; uniform float writhe;" : ""}`).replace("#include <begin_vertex>", `#include <begin_vertex>\nhomeP = position; { mat3 M = normalMatrix;\n#ifdef USE_SKINNING\nM = M * mat3(skinMatrix);\n#endif\nhomeX = M[0]; homeY = M[1]; homeZ = M[2]; }${sway ? "\n" + SWAY + "" : ""}`);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec4 sk; uniform vec3 sk2, blood;" + NOISE)
      .replace("#include <color_fragment>", "#include <color_fragment>\nvec4 skg = skinH(homeP, sk.x); float skh = skg.w, skb = smoothstep(.46, .62, sF(homeP * 2.3 + 11.)); diffuseColor.rgb = mix(diffuseColor.rgb, sk2, skb * sk.z); diffuseColor.rgb *= mix(.42, 1.12, smoothstep(.15, .95, skh)) * (.86 + .28 * sN(homeP * 26.));")
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * (.75 + .6 * sF(homeP * 6.)), .08, 1.);")
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nfloat skP = length(fwidth(homeP)) * sk.x, skF = 1. / (1. + skP * skP * 6.); vec3 skG = homeX * skg.x + homeY * skg.y + homeZ * skg.z; skG -= normal * dot(skG, normal); skG *= sk.y * skF; skG /= 1. + length(skG) * .5; normal = normalize(normal - skG); float skA = min(.4, dot(skG, skG) * .1 + (1. - skF) * .2); roughnessFactor = sqrt(roughnessFactor * roughnessFactor + skA);")
      .replace("#include <clearcoat_normal_fragment_maps>", "#include <clearcoat_normal_fragment_maps>\n#ifdef USE_CLEARCOAT\nclearcoatNormal = normalize(mix(nonPerturbedNormal, normal, .4));\n#endif")
      .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoatRoughness = min(1., sqrt(material.clearcoatRoughness * material.clearcoatRoughness + skA * .6));\n#endif")
      .replace("#include <opaque_fragment>", "{ float rimK = pow(1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.), 2.6); outgoingLight += (diffuseColor.rgb * .6 + blood * .4) * rimK * sk.w * .5; }\n#include <opaque_fragment>"); };
  m.customProgramCacheKey = () => "skin" + (sway ? "w" : ""); m.userData.hide = true; if (sway) m.userData.sway = sway; return m;
}
/** Scales and feathers move with the same wind as the fur. */
export function plateMaterial(kind, wind, { shine = 0.5 } = {}) {
  const f = kind === "feather", m = new THREE.MeshPhysicalMaterial({ vertexColors: true, side: THREE.DoubleSide, envMapIntensity: f ? 0.5 : 0.9, ...(f ? { roughness: 0.62, sheen: 0.5, sheenRoughness: 0.4, map: featherMap(), alphaTest: 0.35, alphaToCoverage: true, iridescence: shine * 0.35, iridescenceIOR: 1.5 } : { roughness: 0.52 - shine * 0.25, clearcoat: 0.2 + shine * 0.7, clearcoatRoughness: 0.28, iridescence: shine * 0.45, iridescenceIOR: 1.6 }) });
  m.onBeforeCompile = (sh) => { sh.uniforms.wind = wind; sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 sway; uniform vec4 wind;").replace("#include <begin_vertex>", `vec3 transformed = position; { float k = sway.x * sway.x * ${f ? "1.0" : "0.0"}; transformed += (wind.xyz * .6 + .007 * vec3(sin(wind.w * 2.1 + sway.y * 6.28), 0., cos(wind.w * 1.7 + sway.y * 6.28))) * k; }`); if (f) sh.fragmentShader = sh.fragmentShader.replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize(vNormal); nonPerturbedNormal = normal;"); };
  m.customProgramCacheKey = () => "plate" + kind; m.userData.hide = true; return m;
}

const paper = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return [c, c.getContext("2d")]; }, dice = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
/** One feather, white: a shaft, barbs that part here and there, down at the root. */
function featherMap() {
  const W = 256, H = 512, [c, g] = paper(W, H), r = dice(11), mid = W / 2, wide = (y) => (W / 2 - 6) * Math.min(1, (y + 0.05) / 0.4) ** 0.6 * Math.max(0, 1 - Math.max(0, (y - 0.42) / 0.58) ** 2.3) ** 0.75; g.lineCap = "round";
  for (const s of [-1, 1]) { let split = 0; for (let i = 0; i < 560; i++) { const y = i / 560, py = H - y * H; if (r() < 0.012) split = 5 + r() * 6; const gap = split-- > 0 ? 0.55 : 1, L = wide(y) * (0.93 + r() * 0.07) * gap, down = y < 0.16, v = Math.round(205 + 50 * r()); g.strokeStyle = `rgba(${v},${v},${v},${down ? 0.5 : 0.95})`; g.lineWidth = down ? 0.9 : 1.7; g.beginPath(); g.moveTo(mid, py); g.quadraticCurveTo(mid + s * L * 0.55, py - L * 0.18, mid + s * L, Math.max(3, py - L * (0.62 + (down ? r() * 0.6 : 0)))); g.stroke(); } }
  const k = g.createLinearGradient(0, H, 0, 0); k.addColorStop(0, "#fff"); k.addColorStop(1, "#cfcfcf"); g.strokeStyle = k; g.lineWidth = 5; g.beginPath(); g.moveTo(mid, H); g.lineTo(mid, H * 0.06); g.stroke(); g.strokeStyle = "rgba(90,90,90,.55)"; g.lineWidth = 1.4; g.beginPath(); g.moveTo(mid + 3, H); g.lineTo(mid + 2, H * 0.08); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/** A living eyeball, drawn straight on. pupil: round, slit, goat or star. size = pupil radius, 0..1 of the iris. */
export function eyeTexture({ white = "#efe4cf", iris = "#d98a1e", pupil = "round", size = 0.4, big = 0.62, seed = 5 } = {}) {
  const S = 1024, [c, g] = paper(S, S), r = dice(seed * 977 + 3), m = S / 2, R = m * big, col = C(iris), css = (k, l = 0) => "#" + col.clone().multiplyScalar(k).lerp(C("#fff"), l).getHexString();
  { const q = g.createRadialGradient(m, m, R * 0.9, m, m, m); q.addColorStop(0, white); q.addColorStop(0.55, white); q.addColorStop(1, "#b0573f"); g.fillStyle = q; g.fillRect(0, 0, S, S); }
  g.lineCap = "round"; for (let i = 0; i < 46; i++) { let a = r() * 6.283, d = m * 0.99; g.beginPath(); g.moveTo(m + Math.cos(a) * d, m + Math.sin(a) * d); while (d > R * (1.03 + r() * 0.2)) { d -= 14 + r() * 16; a += (r() - 0.5) * 0.1; g.lineTo(m + Math.cos(a) * d, m + Math.sin(a) * d); } g.strokeStyle = `rgba(165,32,24,${0.12 + r() * 0.3})`; g.lineWidth = 1 + r() * 2.6; g.stroke(); }
  { const q = g.createRadialGradient(m, m, 0, m, m, R); q.addColorStop(0, css(1.25, 0.25)); q.addColorStop(0.5, css(1)); q.addColorStop(0.86, css(0.5)); q.addColorStop(1, css(0.08)); g.fillStyle = q; g.beginPath(); g.arc(m, m, R, 0, 7); g.fill(); }
  for (let i = 0; i < 1500; i++) { const a = r() * 6.283, d0 = R * (0.2 + r() * 0.25), d1 = R * (0.55 + r() * 0.4), bend = (r() - 0.5) * 0.12, l = r() > 0.5; g.strokeStyle = l ? css(1.5, 0.45) : css(0.28); g.globalAlpha = 0.06 + r() * 0.2; g.lineWidth = 0.8 + r() * 2.6; g.beginPath(); g.moveTo(m + Math.cos(a) * d0, m + Math.sin(a) * d0); g.quadraticCurveTo(m + Math.cos(a + bend) * (d0 + d1) / 2, m + Math.sin(a + bend) * (d0 + d1) / 2, m + Math.cos(a + bend / 2) * d1, m + Math.sin(a + bend / 2) * d1); g.stroke(); } g.globalAlpha = 1;
  const P = R * size, hole = () => { g.beginPath(); if (pupil === "slit") { g.moveTo(m, m - R * 0.9); g.quadraticCurveTo(m + P * 0.62, m, m, m + R * 0.9); g.quadraticCurveTo(m - P * 0.62, m, m, m - R * 0.9); } else if (pupil === "goat") g.roundRect(m - R * 0.78, m - P * 0.5, R * 1.56, P, P * 0.45); else if (pupil === "star") { for (let i = 0; i <= 120; i++) { const a = (i / 120) * 6.2832, q = P * (1.05 + 0.42 * Math.cos(a * 6)); g.lineTo(m + Math.cos(a) * q, m + Math.sin(a) * q); } } else g.arc(m, m, P, 0, 7); };
  g.save(); g.shadowColor = css(1.6, 0.35); g.shadowBlur = 34; g.fillStyle = "#050304"; hole(); g.fill(); g.restore(); g.fillStyle = "#030203"; hole(); g.fill(); g.strokeStyle = "rgba(20,8,6,.7)"; g.lineWidth = 12; g.beginPath(); g.arc(m, m, R, 0, 7); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
/** A ball whose picture is projected from the front (+z). */
export function eyeball(r, map) { const g = new THREE.SphereGeometry(r, 64, 48), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 + p.getX(i) / r / 2, 0.5 + p.getY(i) / r / 2); return new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({ map, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.1 })); }
export const toothMaterial = () => new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.15 });
export const wetMaterial = (colour, side = THREE.DoubleSide) => skinMaterial(colour, { size: 16, bump: 0.012, wet: 1, blotch: 0.25, second: C(colour).multiplyScalar(0.5), side });

/** Toy plastic, or a flat cartoon with an ink line. */
export function toyMaterial(colour, { cartoon = false, vertex = false, side = THREE.FrontSide } = {}) {
  const glow = (m) => { m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace("#include <opaque_fragment>", `outgoingLight += diffuseColor.rgb * ${cartoon ? "0.1" : "0.2"};\n#include <opaque_fragment>`); }; m.customProgramCacheKey = () => "toy" + cartoon; return m; }; // clear, bright colours, also on the shaded side
  if (cartoon) { const d = new Uint8Array([120, 190, 255, 255]), ramp = new THREE.DataTexture(d, 4, 1, THREE.RedFormat); ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true; return glow(new THREE.MeshToonMaterial({ color: C(colour), gradientMap: ramp, vertexColors: vertex, side })); }
  const c = C(colour), m = new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.22, sheen: 0.35, sheenRoughness: 0.4, sheenColor: c.clone().lerp(C("#fff"), 0.6), envMapIntensity: 0.7, vertexColors: vertex, side }); return glow(m);
}
export function inkMaterial(width = 0.022) { const m = new THREE.MeshBasicMaterial({ color: "#1b1020", side: THREE.BackSide }); m.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace("#include <begin_vertex>", `vec3 transformed = position + normal * ${width.toFixed(4)};`); }; m.customProgramCacheKey = () => "ink" + width; return m; }
