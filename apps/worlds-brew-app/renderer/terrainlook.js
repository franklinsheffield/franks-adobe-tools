// Pixel Scape app: mountains (0.16). Turns a detailed height field (engine/terrainhd.js) into a mesh, and paints it per pixel:
// layered rock, rubble, grass, snow and wet gullies, placed by height, steepness, water flow and rubble. The same surface code
// runs in the live view, in GPU renders and (drawn into texture maps) in the Cinema render.
import * as THREE from "three";
const S = window.require("../engine/scene.js"), HD = window.require("../engine/terrainhd.js");

// the ground types: sRGB colours, tree line (0..1 of the peak) and how clearly the rock shows its layers
export const LOOKS = {
  Alpine: { rockA: "#6b655d", rockB: "#a09789", scree: "#8d857a", low: "#3f5226", low2: "#6f7440", snow: "#eef3fb", line: 0.5, strata: 0.45, grass: 1 },
  Desert: { rockA: "#8e4527", rockB: "#d9945c", scree: "#c08a5c", low: "#c79a66", low2: "#a9764a", snow: "#f4e6d2", line: 0.45, strata: 1, grass: 0.8 },
  Volcanic: { rockA: "#1d1b1c", rockB: "#4a4240", scree: "#3a2f2c", low: "#2c2a26", low2: "#4d4a2e", snow: "#d9dbde", line: 0.4, strata: 0.3, grass: 0.7 },
  Arctic: { rockA: "#3f4752", rockB: "#7d8894", scree: "#8f9aa6", low: "#b9c6d2", low2: "#8d9aa3", snow: "#f3f8ff", line: 0.3, strata: 0.35, grass: 0.6 },
};
const lin = (h) => { const c = new THREE.Color(h); return new THREE.Vector3(c.r, c.g, c.b); };
export function uniforms(o, scene) {
  const L = LOOKS[o.tlook] || LOOKS.Alpine, custom = o.mat === "Custom" ? /^#?([0-9a-f]{6})$/i.exec(o.pcol || "") : null, m = S.MATS[o.mat] || S.MATS.Matte, t = custom ? lin("#" + custom[1]) : new THREE.Color().setRGB(...m.col, THREE.SRGBColorSpace), v = (x) => ({ value: x });
  return { tS: v(o.s), tY: v(o.y || 0), tWl: v(scene.water ? scene.waterLvl || 0 : -1e4), tTint: v(new THREE.Vector4(t.x == null ? t.r : t.x, t.y == null ? t.g : t.y, t.z == null ? t.b : t.z, o.mat === "Stone" ? 0 : 0.5)),
    tRockA: v(lin(L.rockA)), tRockB: v(lin(L.rockB)), tScree: v(lin(L.scree)), tLow: v(lin(L.low)), tLow2: v(lin(L.low2)), tSnowC: v(lin(L.snow)), tP: v(new THREE.Vector4(L.line, L.strata, L.grass, (o.snow == null ? 72 : o.snow) / 100)), tSeed: v((o.seed || 0) * 1.37) };
}
// needs: tPos (local position), tInf (height, flow, rubble). surf(N) returns the relief normal and sets the colour and roughness
export const GLSL = `
uniform float tS; uniform float tY; uniform float tWl; uniform vec4 tTint; uniform vec3 tRockA; uniform vec3 tRockB; uniform vec3 tScree; uniform vec3 tLow; uniform vec3 tLow2; uniform vec3 tSnowC; uniform vec4 tP; uniform float tSeed;
float tH(vec3 p) { p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
vec4 tN(vec3 x) { vec3 i = floor(x), w = fract(x), u = w * w * w * (w * (w * 6.0 - 15.0) + 10.0), du = 30.0 * w * w * (w * (w - 2.0) + 1.0);   // value noise and its slope
  float a = tH(i), b = tH(i + vec3(1, 0, 0)), c = tH(i + vec3(0, 1, 0)), d = tH(i + vec3(1, 1, 0)), e = tH(i + vec3(0, 0, 1)), f = tH(i + vec3(1, 0, 1)), g = tH(i + vec3(0, 1, 1)), h = tH(i + vec3(1, 1, 1));
  float k1 = b - a, k2 = c - a, k3 = e - a, k4 = a - b - c + d, k5 = a - c - e + g, k6 = a - b - e + f, k7 = -a + b + c - d + e - f - g + h;
  return vec4(a + k1 * u.x + k2 * u.y + k3 * u.z + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z,
    du * vec3(k1 + k4 * u.y + k6 * u.z + k7 * u.y * u.z, k2 + k5 * u.z + k4 * u.x + k7 * u.z * u.x, k3 + k6 * u.x + k5 * u.y + k7 * u.x * u.y)); }
// layered noise that leaves out steps too small for this pixel, so nothing flickers in the distance
vec4 tF(vec3 p, float f, int oct, float px) { vec4 s = vec4(0.0); float a = 0.5; for (int i = 0; i < oct; i++) { float k = 1.0 - smoothstep(0.35, 0.9, f * px); if (k <= 0.0) { s.x += a * 0.5; } else { vec4 n = tN(p * f + float(i) * 7.3); s.x += a * mix(0.5, n.x, k); s.yzw += a * k * n.yzw; } f *= 2.07; a *= 0.5; } return s; }
vec3 surf(vec3 pos, vec3 inf, vec3 N, out vec3 col, out float rough) {
  vec3 q = pos / tS * 10.0 + tSeed; float px = length(fwidth(q)) * 0.7, hn = inf.x, flow = inf.y, rub = inf.z, up = N.y;
  vec4 big = tF(q, 0.7, 3, px), mid = tF(q * vec3(1.0, 1.6, 1.0), 4.0, 5, px), fine = tF(q, 31.0, 4, px); float m = big.x / 0.875 - 0.5, md = mid.x - 0.48, fn = fine.x - 0.47;
  // rock: layers that follow the height, bent by the slow noise, broken up by cracks
  float ly = q.y * 3.2 + m * 3.0 + md * 1.4, band = tN(vec3(ly, 3.7, 1.9)).x * 0.65 + tN(vec3(ly * 3.7, 9.2, 4.1)).x * 0.35;
  vec4 joints = tF(q * vec3(1.0, 0.45, 1.0), 9.0, 4, px); float jn = joints.x - 0.47, crack = smoothstep(0.02, -0.24, jn + md * 0.35) * smoothstep(-0.1, 0.22, m + md * 0.5);   // cracks gather in patches, so they don't read as even spots from far away
  vec3 rock = mix(tRockA, tRockB, clamp(mix(0.5 + m * 0.8, smoothstep(0.3, 0.7, band), tP.y) + md * 0.7 + fn * 0.5, 0.0, 1.0)); rock *= 1.0 - 0.3 * crack; rock *= 0.8 + 0.5 * (fn + 0.5);
  // rubble in the runs below the cliffs, then plants on gentle ground under the tree line
  float sc = smoothstep(0.25, 0.75, rub + md * 0.6) * smoothstep(0.5, 0.72, up); vec3 scree = tScree * (0.72 + 0.6 * (fn + 0.5));
  float g = smoothstep(0.66, 0.84, up + md * 0.22 + m * 0.1) * (1.0 - smoothstep(tP.x - 0.16, tP.x + 0.12, hn + m * 0.35 + md * 0.12)) * tP.z; vec3 grass = mix(tLow, tLow2, clamp(0.45 + m * 1.5 + md - flow * 0.5, 0.0, 1.0)) * (0.7 + 0.7 * (fn + 0.5));
  col = mix(rock, scree, sc * 0.85); col = mix(col, col * vec3(0.62, 0.6, 0.6), smoothstep(0.45, 1.0, flow) * 0.6); col = mix(col, grass, g);
  // snow: above the snow line, on ledges and in gullies, not on walls
  float line = tP.w >= 1.0 ? 9.0 : tP.w, sn = smoothstep(line - 0.05, line + 0.09, hn + m * 0.28 + md * 0.12 + flow * 0.05) * smoothstep(0.42, 0.62, up + md * 0.25 + flow * 0.06 + smoothstep(line, 1.1, hn) * 0.12);
  col = mix(col, tSnowC * (0.94 + 0.1 * fn), sn);
  col = mix(col, tTint.rgb, tTint.a);
  // a beach where the ground meets the water, dark where it is wet
  float wy = pos.y + tY - tWl, bs = (1.0 - smoothstep(0.02, 0.05, wy / tS + md * 0.02)) * smoothstep(0.55, 0.8, up); vec3 sand = vec3(0.5, 0.41, 0.24) * (0.85 + 0.4 * (fn + 0.5)); col = mix(col, sand, bs); col *= mix(0.45, 1.0, smoothstep(0.0, 0.012, wy / tS + fn * 0.004));
  rough = mix(mix(0.92, 0.97, g), 0.62, sn); col = clamp(col, 0.0, 1.0);
  float amt = mix(mix(0.32, 0.2, sc), 0.12, g); amt = mix(amt, 0.05, sn); vec3 gr = mid.yzw * vec3(1.0, 1.6, 1.0) * 0.6 + joints.yzw * vec3(1.0, 0.45, 1.0) * 0.7 + fine.yzw * 0.5; gr = gr - dot(gr, N) * N; return normalize(N - gr * amt);
}
`;
const indexes = new Map();
function gridIndex(n) { if (indexes.has(n)) return indexes.get(n); const I = new Uint32Array((n - 1) * (n - 1) * 6); let q = 0; for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, d = (i + j) & 1; if (d) { I[q++] = a; I[q++] = a + n; I[q++] = a + 1; I[q++] = a + 1; I[q++] = a + n; I[q++] = a + n + 1; } else { I[q++] = a; I[q++] = a + n; I[q++] = a + n + 1; I[q++] = a; I[q++] = a + n + 1; I[q++] = a + 1; } } const b = new THREE.BufferAttribute(I, 1); indexes.set(n, b); return b; }
// the height field r as a mesh in local units (x, z = -s..s)
export function terrainMesh(o, r) {
  const n = r.n, s = o.s, H = o.h, P = new Float32Array(n * n * 3), N = new Float32Array(n * n * 3), T = new Float32Array(n * n * 3), k = 2 * s / (n - 1), h = r.h;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const p = j * n + i, q = p * 3, l = i ? p - 1 : p, e = i < n - 1 ? p + 1 : p, u = j ? p - n : p, d = j < n - 1 ? p + n : p, gx = -(h[e] - h[l]) * H / (k * (e - l)), gz = -(h[d] - h[u]) * H / (k * (d - u) / n), w = 1 / Math.sqrt(gx * gx + 1 + gz * gz);
    P[q] = i * k - s; P[q + 1] = h[p] * H; P[q + 2] = j * k - s; N[q] = gx * w; N[q + 1] = w; N[q + 2] = gz * w; T[q] = h[p]; T[q + 1] = r.flow[p]; T[q + 2] = r.sed[p];
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.BufferAttribute(N, 3)); g.setAttribute("tinfo", new THREE.BufferAttribute(T, 3)); g.setIndex(gridIndex(n));
  g.computeBoundingSphere(); g.computeBoundingBox(); return g;
}
export function terrainMaterial(o) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 }); m.envMapIntensity = 0.3;
  const U = uniforms(o, {}), rot = { value: new THREE.Matrix3() };
  m.userData.terrain = true; m.userData.tU = U; m.customProgramCacheKey = () => "pixel-scape-terrain";
  m.userData.tUpdate = (ob, node, scene) => { const f = uniforms(ob, scene); for (const k in f) U[k].value = f[k].value; node.updateMatrixWorld(); rot.value.setFromMatrix4(node.matrixWorld); };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U, { tRot: rot });
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 tinfo; varying vec3 tPos; varying vec3 tInf; varying vec3 tNo;").replace("#include <begin_vertex>", "#include <begin_vertex>\ntPos = position; tInf = tinfo; tNo = normal;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 tPos; varying vec3 tInf; varying vec3 tNo; uniform mat3 tRot;\n" + GLSL)
      .replace("#include <emissivemap_fragment>", "vec3 tCol; float tRo; vec3 tNn = surf(tPos, tInf, normalize(tNo), tCol, tRo); diffuseColor.rgb = tCol; roughnessFactor = tRo; normal = normalize((viewMatrix * vec4(tRot * tNn, 0.0)).xyz);\n#include <emissivemap_fragment>");
  };
  return m;
}
/* a straight march over the height field: 260,000 cells are too many triangles to test one by one on every mouse move */
export function raycastTerrain(node, r, o) {
  const inv = new THREE.Matrix4(), ray = new THREE.Ray(), box = new THREE.Box3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  return (rc, hits) => {
    if (!node.geometry.boundingBox) return; inv.copy(node.matrixWorld).invert(); ray.copy(rc.ray).applyMatrix4(inv); box.copy(node.geometry.boundingBox);
    if (box.containsPoint(ray.origin)) a.copy(ray.origin); else if (!ray.intersectBox(box, a)) return;
    const s = o.s, H = o.h, len = box.getSize(b).length(), n = r.n, step = len / n / 1.2, y = (t) => { b.copy(a).addScaledVector(ray.direction, t); return Math.abs(b.x) > s || Math.abs(b.z) > s ? null : b.y - HD.at(r, b.x / s * 0.5 + 0.5, b.z / s * 0.5 + 0.5) * H; };
    let was = y(0); for (let t = step; t < len + step; t += step) { const d = y(t); if (d == null) { if (t > step * 2) return; continue; }
      if (d <= 0 && was != null && was > 0) { let lo = t - step, hi = t; for (let k = 0; k < 12; k++) { const m = (lo + hi) / 2, v = y(m); if (v != null && v <= 0) hi = m; else lo = m; } y(hi); const point = b.clone().applyMatrix4(node.matrixWorld), distance = rc.ray.origin.distanceTo(point); if (distance >= rc.near && distance <= rc.far) hits.push({ distance, point, object: node }); return; }
      was = d; }
  };
}
