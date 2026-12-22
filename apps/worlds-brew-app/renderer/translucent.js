// Pixel Scape app: light that glows through solid things (wax, skin, jade, leaves, milk).
//
//   translucent(mat, look)     put it on any MeshPhysicalMaterial (after attachLayers, if there are layers). look = { ptrans, pdeep, pscat, s }
//   mat.userData.trUpdate(look, node, world)   refresh the dials and the sun. Call it at every sync
//   thickness(geometry)        how solid the shape is behind each point, worked out once per geometry (the "wbth" attribute)
//   glowPicture(...)           the same light for the path tracer, as a picture
//
// Live view and GPU renders: the shadow map already knows where the light entered the object, so the distance light has travelled
// through it is this point's depth minus that depth. Thin parts let light through, thick parts swallow it, blue goes first, and
// something standing in front of the object blocks the light like it should.
import * as THREE from "three";

const { createPicker } = window.require("../engine/brush.js");
const HEX = /^#[0-9a-f]{6}$/i, SHADOW_NEAR = 0.5;   // Three's own near distance for spot and bulb shadows
const inner = (look) => { const c = new THREE.Color(HEX.test(look.pscat || "") ? look.pscat : "#FF7A4A"); for (const k of ["r", "g", "b"]) c[k] = Math.min(0.96, Math.max(0.02, c[k])); return c; };
const depth = (look) => Math.max(1e-3, (look.s || 1) * (look.pdeep == null ? 30 : Math.max(1, look.pdeep)) / 100);

const HEAD = `
uniform vec4 trC; uniform vec4 trSun; uniform float trS; varying float trTh;
vec3 trFade(float d) { return pow(trC.rgb, vec3(max(d, 0.0) / trC.w)) * exp(-0.35 * max(d, 0.0) / trC.w); }   // what is left of white light after d metres inside
vec2 trTap(int i) { float a = float(i) * 2.399963, r = sqrt((float(i) + 0.5) / 8.0); return vec2(cos(a), sin(a)) * r; }
// how much a light reaches the eye through the object: strongest where the surface is turned away from it
vec3 trLit(vec3 col, vec3 through, vec3 l, vec3 n, vec3 v) { float f = dot(n, l), ahead = pow(clamp(dot(v, -normalize(l + n * 0.35)), 0.0, 1.0), 5.0); return col * through * (mix(0.75, 0.12, smoothstep(-0.25, 0.7, f)) + ahead * 0.55); }
`;
const BODY = `
{
  vec3 trSum = vec3(0.0), trBase = max(material.diffuseColor, vec3(0.03)), trTint = mix(trBase, sqrt(trBase), 0.5); vec3 trFar = trFade(trTh);
  #if NUM_DIR_LIGHTS > 0
  {
    DirectionalLight trD;
    #pragma unroll_loop_start
    for (int i = 0; i < NUM_DIR_LIGHTS; i ++) {
      trD = directionalLights[ i ]; vec3 through = trFar;
      #if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )
      { vec3 c = vDirectionalShadowCoord[ i ].xyz / vDirectionalShadowCoord[ i ].w; float r = min(trC.w * 0.45, trTh * 0.5 + 0.02 * trS) * trSun.x;
        if (receiveShadow && c.x > 0.0 && c.x < 1.0 && c.y > 0.0 && c.y < 1.0) { through = vec3(0.0); for (int k = 0; k < 8; k++) through += trFade((c.z - unpackRGBAToDepth(texture2D(directionalShadowMap[ i ], c.xy + trTap(k) * r))) * trSun.y); through *= 0.125; } }
      #endif
      trSum += trLit(trD.color, through, trD.direction, normal, geometryViewDir);
    }
    #pragma unroll_loop_end
  }
  #endif
  #if NUM_SPOT_LIGHTS > 0
  {
    SpotLight trP; IncidentLight trI;
    #pragma unroll_loop_start
    for (int i = 0; i < NUM_SPOT_LIGHTS; i ++) {
      trP = spotLights[ i ]; getSpotLightInfo(trP, geometryPosition, trI); vec3 through = trFar;
      #if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
      if (receiveShadow && trI.visible) { vec3 c = vSpotLightCoord[ i ].xyz / vSpotLightCoord[ i ].w; float n = ${SHADOW_NEAR.toFixed(1)}, f = max(trP.distance, n * 2.0), z = -perspectiveDepthToViewZ(c.z, n, f), r = trC.w * 0.2 / max(z, 0.1); through = vec3(0.0);
        for (int k = 0; k < 8; k++) through += trFade(z + perspectiveDepthToViewZ(unpackRGBAToDepth(texture2D(spotShadowMap[ i ], c.xy + trTap(k) * r)), n, f)); through *= 0.125; }
      #endif
      if (trI.visible) trSum += trLit(trI.color, through, trI.direction, normal, geometryViewDir);
    }
    #pragma unroll_loop_end
  }
  #endif
  #if NUM_POINT_LIGHTS > 0
  {
    PointLight trB; IncidentLight trI;
    #pragma unroll_loop_start
    for (int i = 0; i < NUM_POINT_LIGHTS; i ++) {
      trB = pointLights[ i ]; getPointLightInfo(trB, geometryPosition, trI); vec3 through = trFar;
      #if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_POINT_LIGHT_SHADOWS )
      if (receiveShadow && trI.visible) { vec3 c = vPointShadowCoord[ i ].xyz; float z = length(c), n = pointLightShadows[ i ].shadowCameraNear, f = pointLightShadows[ i ].shadowCameraFar; vec3 a = normalize(cross(c, abs(c.y) < 0.9 * z ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))), b = cross(c / z, a); through = vec3(0.0); vec2 px = vec2(1.0) / (pointLightShadows[ i ].shadowMapSize * vec2(4.0, 2.0));
        for (int k = 0; k < 8; k++) { vec2 o = trTap(k) * trC.w * 0.3; through += trFade(z - (unpackRGBAToDepth(texture2D(pointShadowMap[ i ], cubeToUV(normalize(c + a * o.x + b * o.y), px.y))) * (f - n) + n)); } through *= 0.125; }
      #endif
      if (trI.visible) trSum += trLit(trI.color, through, trI.direction, normal, geometryViewDir);
    }
    #pragma unroll_loop_end
  }
  #endif
  { vec3 sky = vec3(0.0);   // the sky behind the object
    #if NUM_HEMI_LIGHTS > 0
    #pragma unroll_loop_start
    for (int i = 0; i < NUM_HEMI_LIGHTS; i ++) { sky += getHemisphereLightIrradiance(hemisphereLights[ i ], -normal); }
    #pragma unroll_loop_end
    #endif
    trSum += sky * trFar * 0.5; }
  // light that comes back out where it went in is part of the ordinary surface colour; the rest of it is what glows through
  reflectedLight.directDiffuse = reflectedLight.directDiffuse * mix(1.0, 0.7, trS > 0.0 ? trK : 0.0) + trSum * trTint * trK * RECIPROCAL_PI;
}`;

export function translucent(mat, look) {
  const U = { trC: { value: new THREE.Vector4() }, trK: { value: 0 }, trS: { value: 1 }, trSun: { value: new THREE.Vector4(1 / 40, 219.5, 0, 0) } }, before = mat.onBeforeCompile, key = mat.customProgramCacheKey;
  mat.onBeforeCompile = function (sh, r) {
    if (before) before.call(this, sh, r); Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace("#include <uv_pars_vertex>", "#include <uv_pars_vertex>\nattribute float wbth; uniform float trS; varying float trTh;").replace("#include <project_vertex>", "#include <project_vertex>\n  trTh = wbth * trS;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <shadowmap_pars_fragment>", "#include <shadowmap_pars_fragment>\nuniform float trK;" + HEAD).replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\n" + BODY);
  };
  mat.customProgramCacheKey = function () { return "tr:" + (key ? key.call(this) : ""); };
  mat.shadowSide = THREE.DoubleSide;   // the shadow map has to hold the side the light enters
  mat.userData.trUpdate = (o, node, world) => {
    const c = inner(o); U.trC.value.set(c.r, c.g, c.b, depth(o)); U.trK.value = Math.max(0, Math.min(1, o.ptrans || 0));
    if (node) { U.trS.value = (Math.abs(node.scale.x) + Math.abs(node.scale.y) + Math.abs(node.scale.z)) / 3; if (node.geometry) thickness(node.geometry); }
    if (world && world.sun) { const s = world.sun.shadow.camera; U.trSun.value.set(1 / (s.right - s.left), s.far - s.near, 0, 0); }
  };
  mat.userData.trScale = (k) => { U.trS.value = k; };
  mat.userData.trUpdate(look); return mat;
}

// distance to the far side behind every point (the mean of five rays), in the geometry's own units
const RAYS = [[0, 0, 1], [0.55, 0, 0.835], [-0.55, 0, 0.835], [0, 0.55, 0.835], [0, -0.55, 0.835]], MOST = 60000;
export function thickness(g) {
  if (g.getAttribute("wbth")) return; const P = g.getAttribute("position"), N = g.getAttribute("normal"), n = P.count, out = new Float32Array(n); g.setAttribute("wbth", new THREE.BufferAttribute(out, 1)); if (!N) return;
  const f = g.index ? g.index.array : Uint32Array.from({ length: n }, (_, i) => i), v = P.array, pick = createPicker({ v, f }); g.computeBoundingSphere(); const R = g.boundingSphere.radius, eps = R * 1e-3;
  // corners that share a place and a direction share the answer; very fine models look it up on a grid, which is plenty for something this soft
  const step = n > MOST ? R / 60 : R * 1e-4, seen = new Map(), q = (x) => Math.round(x / step);
  for (let i = 0; i < n; i++) {
    const x = v[i * 3], y = v[i * 3 + 1], z = v[i * 3 + 2], a = N.getX(i), b = N.getY(i), c = N.getZ(i), k = q(x) + "," + q(y) + "," + q(z) + "," + Math.round(a * 3) + "," + Math.round(b * 3) + "," + Math.round(c * 3); let d = seen.get(k);
    if (d === undefined) {
      const s = Math.abs(b) < 0.9 ? [c, 0, -a] : [0, -c, b], l = Math.hypot(...s) || 1, t = s.map((e) => e / l), u = [b * t[2] - c * t[1], c * t[0] - a * t[2], a * t[1] - b * t[0]]; d = 0;
      for (const [p, r, w] of RAYS) { const h = pick.hit([x - a * eps, y - b * eps, z - c * eps], [-a * w + t[0] * p + u[0] * r, -b * w + t[1] * p + u[1] * r, -c * w + t[2] * p + u[2] * r]); d += h ? h.t : 0; }
      seen.set(k, d /= RAYS.length);
    }
    out[i] = d;
  }
}

// Cinema: a path tracer can't find the sun through a solid, so the same shader works the glow out once, into a square picture laid out
// like the baked surface (geo: position + normal in world space, th = thickness, cell = place in the picture). bake() in cinema.js adds it
// to what the surface gives off. The picture is for a white surface; its own colour is multiplied in there
export function glowPicture(r, world, camera, node, geo, size) {
  const o = node.userData.obj, look = o, g = new THREE.BufferGeometry(); for (const [n, from] of [["position", "position"], ["normal", "wn"], ["wbth", "th"], ["cell", "cell"]]) g.setAttribute(n, geo.getAttribute(from));
  const m = translucent(new THREE.MeshPhysicalMaterial({ color: 0xffffff, side: THREE.DoubleSide }), look), was = m.onBeforeCompile;
  m.onBeforeCompile = function (sh, q) { was.call(this, sh, q); const i = sh.vertexShader.lastIndexOf("}");
    sh.vertexShader = "attribute vec2 cell;\n" + sh.vertexShader.slice(0, i) + "  gl_Position = vec4(cell * 2.0 - 1.0, 0.0, 1.0);\n}";
    sh.fragmentShader = sh.fragmentShader.replace("void main() {", "vec3 trOut = vec3(0.0);\nvoid main() {").replace("reflectedLight.directDiffuse = reflectedLight", "trOut = trSum * trK * RECIPROCAL_PI; reflectedLight.directDiffuse = reflectedLight")
      .replace("#include <normal_fragment_begin>", "float faceDirection = 1.0; vec3 normal = normalize(vNormal), nonPerturbedNormal = normal;").replace("#include <opaque_fragment>", "gl_FragColor = vec4(trOut, 1.0);").replace("#include <fog_fragment>", ""); };
  m.customProgramCacheKey = () => "trGlow"; m.depthTest = m.depthWrite = false; m.toneMapped = false; m.fog = false;
  const mesh = new THREE.Mesh(g, m), rt = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }), tiny = new THREE.WebGLRenderTarget(1, 1), S = r.shadowMap, old = [S.enabled, S.type, S.autoUpdate], hid = [];
  mesh.frustumCulled = false; mesh.receiveShadow = true; m.userData.trUpdate(look, null, world); m.userData.trScale((Math.abs(node.scale.x) + Math.abs(node.scale.y) + Math.abs(node.scale.z)) / 3);
  S.enabled = true; S.type = THREE.PCFSoftShadowMap; S.autoUpdate = true; r.setRenderTarget(tiny); r.render(world.scene, camera);   // the shadows, as the live view has them
  S.autoUpdate = false; world.scene.traverse((n) => { if ((n.isMesh || n.isLine || n.isPoints) && n.visible) { n.visible = false; hid.push(n); } }); world.scene.add(mesh); r.setRenderTarget(rt); r.setClearColor(0, 0); r.clear(); r.render(world.scene, camera);
  world.scene.remove(mesh); hid.forEach((n) => { n.visible = true; }); r.setRenderTarget(null); [S.enabled, S.type, S.autoUpdate] = old; S.needsUpdate = true; m.dispose(); tiny.dispose(); return rt;
}
