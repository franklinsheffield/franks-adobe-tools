// Pixel Scape water that mirrors the scene. The scene is drawn once more by a camera under the surface, and the water material shows
// that picture where it used to show only the sky, bent by the waves and by fine ripples.
//   const m = createMirror(world);   once for a World
//   m.update(renderer, camera, w, h) just before the picture; m.off() before the scene is drawn from any other place
import * as THREE from "three";

const HEAD = `
uniform sampler2D wbMir; uniform float wbMirOn, wbRip, wbTime; varying vec4 vWbMir; varying vec3 vWbAt;
float wbN(vec2 p) { return sin(p.x * 1.7 + p.y * 0.6 + sin(p.y * 1.3 + wbTime * 0.7) * 1.4 + wbTime) * sin(p.y * 1.9 - p.x * 0.5 + sin(p.x * 1.1 - wbTime * 0.5) * 1.3); }
`;
// at a flat angle a ripple stretches a reflection upwards much more than sideways, so the picture is read at five heights
const LOOKUP = `
if (wbMirOn > 0.0) {
  vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), lean = geometryNormal - up; vec2 at = vWbMir.xy / vWbMir.w;
  float far = length(vWbAt - cameraPosition), near = 1.0 / (1.0 + far * 0.06), tilt = length(lean);
  vec2 rip = vec2(wbN(vWbAt.xz * 2.3) + 0.5 * wbN(vWbAt.zx * 5.1), wbN(vWbAt.zx * 1.9 + 4.0) + 0.5 * wbN(vWbAt.xz * 4.3)) * wbRip * near;
  vec2 bend = vec2(lean.x * 0.35 + rip.x * 0.006, lean.y * 0.35 + rip.y * 0.02), smear = vec2(0.0, 0.012 * wbRip * near);
  vec3 seen = vec3(0.0); for (int i = -2; i < 3; i++) seen += min(texture2D(wbMir, clamp(at + bend + smear * float(i), 0.002, 0.998)).rgb, vec3(6.0)) * 0.2;
  radiance = mix(radiance, seen * envMapIntensity, wbMirOn * (1.0 - smoothstep(0.12, 0.6, tilt)));
}
`;

export function createMirror(world) {
  const u = { wbMir: { value: null }, wbMirOn: { value: 0 }, wbRip: { value: 1 }, wbTime: { value: 0 }, wbMirM: { value: new THREE.Matrix4() } }, eye = new THREE.PerspectiveCamera(), mat = world.waterMat;
  let rt = null;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = "uniform mat4 wbMirM; varying vec4 vWbMir; varying vec3 vWbAt;\n" + sh.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\nvWbAt = (modelMatrix * vec4(transformed, 1.0)).xyz; vWbMir = wbMirM * vec4(vWbAt.x, (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).y, vWbAt.z, 1.0);");
    sh.fragmentShader = HEAD + sh.fragmentShader.replace("#include <lights_fragment_maps>", "#include <lights_fragment_maps>\n" + LOOKUP);
  };
  mat.customProgramCacheKey = () => "wbmirror";

  // the camera's place and view, turned over at the water's surface, with everything below the surface cut away
  function aim(camera, y) {
    camera.updateMatrixWorld(); const p = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld), rot = new THREE.Matrix4().extractRotation(camera.matrixWorld), look = new THREE.Vector3(0, 0, -1).applyMatrix4(rot).add(p), up = new THREE.Vector3(0, 1, 0).applyMatrix4(rot);
    eye.position.set(p.x, 2 * y - p.y, p.z); eye.up.set(up.x, -up.y, up.z); eye.lookAt(look.x, 2 * y - look.y, look.z); eye.near = camera.near; eye.far = camera.far; eye.updateMatrixWorld(); eye.projectionMatrix.copy(camera.projectionMatrix);
    u.wbMirM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
    // the near plane laid into the water (E. Lengyel, Oblique View Frustum Depth Projection and Clipping)
    const cut = new THREE.Plane(new THREE.Vector3(0, 1, 0), -y + 0.02).applyMatrix4(eye.matrixWorldInverse), c = new THREE.Vector4(cut.normal.x, cut.normal.y, cut.normal.z, cut.constant), e = eye.projectionMatrix.elements;
    const q = new THREE.Vector4((Math.sign(c.x) + e[8]) / e[0], (Math.sign(c.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); c.multiplyScalar(2 / c.dot(q)); e[2] = c.x; e[6] = c.y; e[10] = c.z + 1; e[14] = c.w; eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
  }
  return {
    get on() { return u.wbMirOn.value > 0; },
    off() { u.wbMirOn.value = 0; },
    update(r, camera, w, h) {
      const water = world.water, sc = world.waveScene, y = water.position.y; u.wbMirOn.value = 0;
      if (!water.visible || !sc || camera.position.y <= y + 0.02) return;   // from below there is nothing to mirror
      if (!rt) rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }); w = Math.max(4, Math.round(w)); h = Math.max(4, Math.round(h)); if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
      aim(camera, y); const hide = [water, world.ground, ...(world.weather || [])].filter((n) => n.visible), was = r.getRenderTarget();
      hide.forEach((n) => { n.visible = false; }); r.setRenderTarget(rt); r.clear(); r.render(world.scene, eye); r.setRenderTarget(was); hide.forEach((n) => { n.visible = true; });
      u.wbMir.value = rt.texture; u.wbRip.value = 0.25 + (sc.ripple == null ? 1 : sc.ripple); u.wbTime.value = (world.waveT || 0) * 0.9; u.wbMirOn.value = 1;
    },
    dispose() { if (rt) rt.dispose(); rt = null; }
  };
}
